// Prose through its two interfaces: the hook (JSON in; exit code and output) and cli.mjs.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const here = import.meta.dirname;
const sandbox = mkdtempSync(join(here, ".test-prose-"));
after(() => rmSync(sandbox, { recursive: true, force: true }));

let n = 0;
/** A folder with its own home. */
function place({ files = {}, commit = false, prose = true, settings } = {}) {
  const home = join(sandbox, `h${n}`);
  const d = join(sandbox, `r${n++}`);
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: "", XDG_STATE_HOME: "", XDG_CACHE_HOME: join(sandbox, "cache"), GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_CEILING_DIRECTORIES: sandbox };
  const put = (o, base = d) => {
    for (const [p, s] of Object.entries(o)) {
      mkdirSync(dirname(join(base, p)), { recursive: true });
      writeFileSync(join(base, p), s);
    }
  };
  put({ "textlintrc.json": JSON.stringify({ rules: { prose } }) }, join(home, ".config/textlint-guard"));
  const settingsFile = join(home, ".config/textlint-guard/prose-settings.json");
  if (settings) writeFileSync(settingsFile, typeof settings === "string" ? settings : JSON.stringify(settings));
  mkdirSync(d);
  put(files);
  const git = (...a) => execFileSync("git", ["-C", d, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { env });
  git("init", "-q");
  if (commit) {
    git("add", "-A");
    git("commit", "-qm", "x");
  }
  const start = (script, args, input) => {
    const r = spawnSync("node", [join(here, script), ...args], { cwd: d, env, input, encoding: "utf8", timeout: 60_000 });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  return {
    d, env, put, home, settingsFile,
    read: (p) => readFileSync(join(d, p), "utf8"),
    settings: () => JSON.parse(readFileSync(settingsFile, "utf8")),
    cli: (...args) => start("cli.mjs", args),
    hook: (p, extra) => start("textlint.mjs", [], JSON.stringify({ cwd: d, tool_name: "Edit", tool_input: { file_path: p }, ...extra })),
  };
}
const EN = "The team reads the file and then it writes the report.";
const DE = "Das Team liest die Datei und schreibt dann den Bericht.";
const WORDY = `${EN} We utilize it.\n`;

test("a replacement without a choice must be fixed, in English and in German", () => {
  const { hook } = place({ files: { "en.md": WORDY, "de.md": `${DE} Ich bin der selben Meinung.\n` } });
  const en = hook("en.md");
  assert.equal(en.code, 2);
  assert.match(en.err, /en\.md:1:59 prose: Use "use" instead of "utilize"\. \[en\.utilize\]/);
  const de = hook("de.md");
  assert.equal(de.code, 2);
  assert.match(de.err, /de\.md:1:65 prose: .*zusammengeschrieben.*\[lt\.de\./);
});

test("both events of the hook run Prose", () => {
  const { hook } = place({ files: { "a.md": WORDY } });
  const r = hook("a.md", { hook_event_name: "PostToolUseFailure", tool_name: "Bash", tool_input: { command: "x" }, duration_ms: 5000 });
  assert.match(r.err, /\[en\.utilize\]/);
});

test("a finding without a clear replacement is advice, and hook.advisory makes each one advice", () => {
  const one = place({ files: { "a.md": `${EN} It is the the end.\n` } }).hook("a.md");
  assert.equal(one.code, 0);
  assert.match(one.out, /any\.repeated-word/);
  const { hook } = place({ files: { "a.md": WORDY, ".textlintrc": '{ "hook": { "advisory": ["prose"] } }' } });
  assert.equal(hook("a.md").code, 0);
});

test("only changed lines count, inside a paragraph too", () => {
  const { put, hook } = place({ commit: true, files: { "a.md": `${WORDY}\nWe utilize one\nand the team reads it.\n` } });
  put({ "a.md": `${WORDY}\nWe utilize one\nand the team utilizes it.\n` });
  const { err } = hook("a.md");
  assert.match(err, /a\.md:4:14 prose/);
  assert.equal(err.match(/ prose: /g).length, 1);
});

test("places are exact after markup, soft breaks, escapes, entities, lists and tables", () => {
  const lines = ["# The **github** page", "", "> The file is \\*here\\* &amp; the", "> team can utilize it.", "", "1. It is so", "   - and `x` then we utilize it", "", "| the | b |", "|---|---|", "| `c` and utilize it | the |", ""];
  const { hook } = place({ files: { "a.md": lines.join("\r\n") } });
  const { err } = hook("a.md");
  const at = (word, line) => `a.md:${line}:${lines[line - 1].indexOf(word) + 1} prose`;
  for (const [word, line] of [["utilize", 4], ["utilize", 7], ["utilize", 11]]) assert.ok(err.includes(at(word, line)), `${at(word, line)}\n${err}`);
});

test("code, addresses, HTML and front matter are not read", () => {
  const { hook } = place({ files: { "a.md": `---\ntitle: utilize\n---\n\n${EN} See \`utilize\` and https://x.org/utilize/it <i title="utilize">.\n\n    utilize\n\n\`\`\`\nutilize\n\`\`\`\n\n<!-- utilize -->\n` } });
  assert.deepEqual(hook("a.md"), { code: 0, out: "", err: "" });
});

test("the rules for machine-written text are on until the group is off", () => {
  const files = { "en.md": `${EN} It opened at 3:47 PM.\n`, "de.md": `${DE} Zudem ist es gut. Zudem ist es neu.\n` };
  const p = place({ files });
  assert.match(p.hook("en.md").out, /\[en\.fake-timestamps\]/);
  assert.match(p.hook("de.md").out, /\[de\.connector-pile\]/);
  p.put({ "thin.md": `${EN} The dashboard seemed to know that something needed to change. The dashboard seemed to work.\n` });
  assert.equal(p.hook("thin.md").out.match(/:\d+ prose: [^\n]*?\[en\.semantic-thinness\]/g)?.length, 1);
  assert.equal(p.cli("group", "machine", "off").code, 0);
  for (const file of Object.keys(files)) assert.equal(p.hook(file).out, "");
});

test("Prose off does not read its settings", () => {
  const { code, err, out } = place({ files: { "a.md": WORDY }, prose: false, settings: "[[[" }).hook("a.md");
  assert.deepEqual([code, err], [0, ""]);
  assert.match(out, /\\"prose\\" is off/);
});

test("damaged settings are named and kept, and no command acts on them", () => {
  for (const settings of ["[[[", '{ "rules": { "state": { "wordy": 1 } } }']) {
    const p = place({ files: { "a.md": WORDY }, settings });
    const { code, err } = p.hook("a.md");
    assert.equal(code, 2);
    assert.match(err, /prose-settings\.json: /);
    for (const args of [["group", "wordy", "off"], ["fix", "a.md"], ["ignore", "a.md:1:59"]]) assert.equal(p.cli(...args).code, 1, args.join(" "));
    assert.equal(readFileSync(p.settingsFile, "utf8"), settings);
    assert.equal(p.read("a.md"), WORDY);
  }
});

test("fix and ignore name a wrong config instead of finding nothing", () => {
  const p = place({ files: { "a.md": WORDY, ".textlintrc": '{ "rules": { "prose": { "language": "fr" } } }' } });
  for (const args of [["fix", "a.md"], ["ignore", "a.md:1:59"]]) {
    const r = p.cli(...args);
    assert.equal(r.code, 1);
    assert.match(r.err, /\.textlintrc: "language"/);
  }
});

test("a repo config can tune Prose with known options only", () => {
  const run = (prose, text = WORDY) => place({ files: { "a.md": text, ".textlintrc": JSON.stringify({ rules: { prose } }) } }).hook("a.md");
  assert.equal(run({ state: { wordy: false } }).code, 0);
  assert.equal(run({ allowed: ["utilize"] }).code, 0);
  assert.match(run({ own: [{ text: "reads the f*", fix: "loads the file" }] }).err, /Use "loads the file" instead of "reads the file"/);
  assert.match(run({ state: { length: true }, limits: { commasEn: 0 } }, `${EN} One, two.\n`).out, /any\.comma-count/);
  assert.match(run({ language: "de" }, "Der selben.\n").err, /lt\.de\./);
  for (const bad of [{ file: "/etc/passwd" }, { state: { wordy: "x" } }, { own: [{ text: "(", regex: true }] }, { limits: { commasEn: -1 } }]) {
    assert.match(run(bad).err, /\.textlintrc: /, JSON.stringify(bad));
  }
});

test("a comment switches Prose, a group or a rule off for a passage", () => {
  const rc = '{ "filters": { "comments": true } }';
  const run = (text, config = rc) => place({ files: { "a.md": text, ".textlintrc": config } }).hook("a.md");
  for (const name of ["prose", "wordy", "en.utilize", "terms, en.utilize -- a reason", ""]) {
    assert.deepEqual(run(`<!-- textlint-disable ${name} -->\n\n${WORDY}\n<!-- textlint-enable ${name} -->\n`), { code: 0, out: "", err: "" }, name);
  }
  assert.match(run(`<!-- textlint-disable terms -->\n\n${WORDY}`).err, /en\.utilize/);
  assert.match(run(`<!-- textlint-disable -->\n\n${WORDY}\n<!-- textlint-enable -->\n\n${WORDY}`).err, /a\.md:7:59/);
  assert.match(run(`<!-- textlint-disable write-good -->\n\n${EN}\n`).out, /names \\"write-good\\"/);
  assert.equal(run(`<!-- textlint-disable -->\n\n${WORDY}`, "{}").code, 2);
});

test("a rule for the whole text speaks when any line changed", () => {
  const rc = JSON.stringify({ rules: { prose: { state: { "en.required-terms": true }, limits: { requiredTerms: ["zebra"] } } } });
  const p = place({ commit: true, files: { "a.md": `${EN}\n\n${EN}\n`, ".textlintrc": rc } });
  p.put({ "a.md": `${EN}\n\n${EN} It ends.\n` });
  assert.match(p.hook("a.md").out, /a\.md:1:1 prose/);
});

test("a pattern that hangs before the first check costs one time limit, not two", () => {
  const own = [{ id: "own.aaaaaaaa", text: "(a+)+$", regex: true, fix: "", message: "", language: "any", off: false }];
  const p = place({ settings: { own } });
  const source = `${"a".repeat(40)}!`;
  const script = `
    const { createProse } = await import(${JSON.stringify(join(here, "prose.mjs"))});
    const { loadSettings } = await import(${JSON.stringify(join(here, "settings.mjs"))});
    const prose = createProse(loadSettings());
    prose.warm("a.md", "${source}");
    await new Promise((resolve) => setTimeout(resolve, 2000)); // a slow computer
    const begin = performance.now();
    await prose.check({ text: "${source}", file: "a.md" });
    prose.stop();
    console.log(performance.now() - begin < 8000, prose.notes.join());`;
  p.put({ "warm.mjs": script });
  const { stdout } = spawnSync("node", [join(p.d, "warm.mjs")], { env: p.env, encoding: "utf8", timeout: 60_000 });
  assert.match(stdout, /^true prose turned off your pattern/);
});

test("a pattern that hangs is turned off, and the other findings still come", () => {
  const own = [{ id: "own.aaaaaaaa", text: "(a+)+$", regex: true, fix: "", message: "", language: "any", off: false }];
  const p = place({ files: { "a.md": `${WORDY}\n${"a".repeat(40)}!\n` }, settings: { own } });
  const begin = performance.now();
  const { err } = p.hook("a.md");
  // One time limit: the thread names the pattern, so no search for the line is necessary.
  assert.ok(performance.now() - begin < 9000);
  assert.match(err, /\[en\.utilize\]/);
  assert.match(err, /turned off your pattern "\(a\+\)\+\$"/);
  assert.equal(p.settings().own[0].off, true);
});

test("a paragraph over 5,000 characters is skipped and named", () => {
  assert.match(place({ files: { "a.md": `${WORDY}\n${`${EN} `.repeat(100)}\n` } }).hook("a.md").err, /too long or too slow: .*a\.md:3/);
});

test("fix writes the clear replacements, and revert gives the same bytes back", () => {
  const text = `\ufeff${EN} We utilize it in order to win.\r\n\r\nIt is very hot, and **very** cold. The [very](x.md) end.\r\n`;
  const p = place({ files: { "a.md": text } });
  assert.match(p.cli("fix", "a.md").out, /^3 fixed/);
  assert.equal(p.read("a.md"), `\ufeff${EN} We use it to win.\r\n\r\nIt is hot, and **very** cold. The [very](x.md) end.\r\n`);
  assert.match(p.cli("revert").out, /3 reverted, 0 skipped/);
  assert.equal(p.read("a.md"), text);
  assert.equal(p.cli("revert").code, 1);
});

test("fix takes one rule, one place or one choice", () => {
  const text = `${EN} We utilize it in order to win. We utilize it.\n`;
  const p = place({ files: { "a.md": text } });
  p.cli("fix", "a.md", "--rule", "en.utilize");
  assert.equal(p.read("a.md"), `${EN} We use it in order to win. We use it.\n`);
  p.put({ "a.md": text });
  p.cli("fix", "a.md", "--at", `1:${text.lastIndexOf("utilize") + 1}`);
  assert.equal(p.read("a.md"), `${EN} We utilize it in order to win. We use it.\n`);
  assert.match(p.cli("fix", "a.md", "--at", "1:59", "--with", "nonsense").out, /^0 fixed/);
});

test("revert leaves alone what changed since", () => {
  const p = place({ files: { "a.md": `${WORDY}\nThe team can utilize this one too.\n` } });
  p.cli("fix", "a.md");
  p.put({ "a.md": p.read("a.md").replace("We use it.", "We drop it.").replace("this one too", "this one, new") });
  assert.match(p.cli("revert").out, /reverted, 1 skipped|0 reverted, 2 skipped/);
  assert.match(p.read("a.md"), /We drop it\.[^]*this one, new/);
});

test("a deleted word and a fix beside it do not go together", () => {
  const rc = JSON.stringify({ rules: { prose: { own: [{ text: "hot", fix: "warm" }] } } });
  const p = place({ files: { "a.md": `${EN} It is very hot today.\n`, ".textlintrc": rc } });
  assert.match(p.cli("fix", "a.md").out, /^1 fixed, 1 left/);
  p.cli("fix", "a.md");
  assert.equal(p.read("a.md"), `${EN} It is warm today.\n`);
});

test("fix does not write over an edit that came during the check", async () => {
  const own = [{ id: "own.aaaaaaaa", text: "(a+)+$", regex: true, fix: "", message: "", language: "any", off: false }];
  const p = place({ files: { "a.md": `${WORDY}\n${"a".repeat(40)}!\n` }, settings: { own } });
  const child = spawn("node", [join(here, "cli.mjs"), "fix", "a.md"], { cwd: p.d, env: p.env }); // about 5 seconds
  const code = new Promise((resolve) => child.on("exit", resolve));
  await new Promise((resolve) => setTimeout(resolve, 2500));
  p.put({ "a.md": "Another text.\n" });
  assert.equal(await code, 1);
  assert.equal(p.read("a.md"), "Another text.\n");
  assert.match(p.cli("revert").err, /nothing to revert/);
});

test("revert passes over a file that it cannot read, and keeps its fix", () => {
  const p = place({ files: { "a.md": WORDY, "b.md": WORDY } });
  p.cli("fix", "a.md");
  p.cli("fix", "b.md");
  const fixed = p.read("b.md");
  rmSync(join(p.d, "b.md"));
  assert.match(p.cli("revert").out, /1 reverted, 0 skipped: .*a\.md\npassed over, cannot be read: .*b\.md/);
  assert.equal(p.read("a.md"), WORDY);
  assert.match(p.cli("revert").err, /nothing to revert; cannot be read: .*b\.md/);
  p.put({ "b.md": fixed });
  assert.match(p.cli("revert").out, /1 reverted/);
  assert.equal(p.read("b.md"), WORDY);
});

test("revert leaves a paragraph alone that only has the same words", () => {
  const p = place({ files: { "a.md": `${EN} We utilize it.\n\n${EN} We use it.\n\n${EN}\n` } });
  p.cli("fix", "a.md");
  const now = `${EN} We read it.\n\n${EN} We use it.\n\n${EN}\n`;
  p.put({ "a.md": now });
  assert.match(p.cli("revert").out, /^0 reverted, 1 skipped/);
  assert.equal(p.read("a.md"), now);
});

test("fix and revert keep the mode of the file and leave no other file", () => {
  const p = place({ files: { "a.md": WORDY } });
  chmodSync(join(p.d, "a.md"), 0o664);
  const before = readdirSync(p.d);
  const old = statSync(join(p.d, "a.md"));
  p.cli("fix", "a.md");
  assert.equal(statSync(join(p.d, "a.md")).mode & 0o777, 0o664);
  assert.notEqual(statSync(join(p.d, "a.md")).ino, old.ino); // a new file in place of the old one, so never half a file
  p.cli("revert");
  assert.equal(statSync(join(p.d, "a.md")).mode & 0o777, 0o664);
  assert.deepEqual(readdirSync(p.d), before);
});

test("revert finds fixes that stand close together", () => {
  const own = [["xylophone", "telephone"], ["kayak", "canoe"]].map(([text, fix], i) => ({ id: `own.aaaaaaa${i}`, text, regex: false, fix, message: "", language: "any", off: false }));
  const text = `${EN}\n\nThe team saw a xylophone and then a kayak from the boat.\n`;
  const p = place({ files: { "a.md": text }, settings: { own } });
  assert.match(p.cli("fix", "a.md").out, /^2 fixed/);
  p.put({ "a.md": `${p.read("a.md")}\nMore.\n` });
  assert.match(p.cli("revert").out, /^2 reverted, 0 skipped/);
  assert.equal(p.read("a.md"), `${text}\nMore.\n`);
});

test("fix does not write a read-only file", { skip: process.getuid?.() === 0 }, () => {
  const p = place({ files: { "a.md": WORDY } });
  chmodSync(join(p.d, "a.md"), 0o444);
  assert.equal(p.cli("fix", "a.md").code, 1);
  assert.equal(p.read("a.md"), WORDY);
});

test("a doubled backslash does not move a finding", () => {
  const own = [{ id: "own.aaaaaaaa", text: "#draft", regex: true, fix: "draft", message: "", language: "any", off: false }];
  const p = place({ files: { "a.md": `${EN}\n\nThis \\\\#draft is here.\n` }, settings: { own } });
  assert.match(p.cli("check", "a.md").out, /a\.md:3:8 prose/);
});

test("an ignored file runs no pattern", () => {
  const own = [{ id: "own.aaaaaaaa", text: "(a+)+$", regex: true, fix: "", message: "", language: "any", off: false }];
  const p = place({ files: { "a.md": `${"a".repeat(40)}!\n`, "b.md": WORDY, ".textlintignore": "a.md\n" }, settings: { own } });
  assert.match(p.cli("check", "a.md", "b.md").out, /skipped by \.textlintignore/);
  assert.equal(p.settings().own[0].off, false);
});

test("fix leaves an escaped character alone", () => {
  const own = [{ id: "own.aaaaaaaa", text: "#draft", regex: true, fix: "draft", message: "", language: "any", off: false }];
  const text = `${EN}\n\n\\#draft is here.\n\nThe #draft is here.\n`;
  const p = place({ files: { "a.md": text }, settings: { own } });
  p.cli("fix", "a.md");
  assert.equal(p.read("a.md"), text.replace("The #draft", "The draft"));
});

test("a line break in a plain text is a space", () => {
  const { hook } = place({ files: { "a.txt": `${EN} We do it in order\nto win the game, and the team knows how to do it. It works well for\nthe team.\n` } });
  const { err } = hook("a.txt");
  assert.match(err, /a\.txt:1:\d+ prose: .*"in order to"/i);
  assert.doesNotMatch(err, /dramatic-fragment/);
});

test("formulas are not read, and text with dollar signs is", () => {
  const silent = [
    "Here $x \\in [0, 1)$ holds.", "Here $$x \\in [0, 1)$$ holds.", "$$\n- x \\in [0, 1)\n= utilize\n$$", "Here $a_utilize*b$ and $c*d$ hold.",
    "Here `a $x \\in [0, 1)$ b` holds.", "Here `a $utilize$ b` holds.", "```\n$utilize$\n```", "The team reads [the page](https://x.org/$utilize$/a) first.",
    "The team reads ![the page](https://x.org/$utilize$/a) first.", "The team <i title=\"$utilize$\">reads</i> the file first.", "The team reads [the page][d] first.\n\n[d]: https://x.org/$utilize$/a",
  ];
  const files = Object.fromEntries(silent.map((text, i) => [`s${i}.md`, `${EN}\n\n${text}\n`]));
  const read = [
    "It costs $5 and we utilize $10.", "Set $HOME and utilize $PATH.", 'Set "$FOO", because we utilize "$BAR".', "Use `$HOME` when we utilize `^a$`.",
    'Run $(cat "a") when we utilize awk "/^-$/" here.', "It is \\$x and we utilize y\\$.", "Here $x$ holds and we utilize $y$.", "| a | b |\n|---|---|\n| \"$A\" | utilize \"$B\" |", "$$ a\n\nWe utilize $$ it.",
  ];
  read.forEach((text, i) => (files[`r${i}.md`] = `${EN}\n\n${text}\n`));
  const p = place({ files });
  silent.forEach((text, i) => assert.deepEqual(p.hook(`s${i}.md`), { code: 0, out: "", err: "" }, text));
  read.forEach((text, i) => {
    const lines = files[`r${i}.md`].split("\n");
    const line = lines.findIndex((l) => l.includes("utilize"));
    assert.ok(p.hook(`r${i}.md`).err.includes(`r${i}.md:${line + 1}:${lines[line].indexOf("utilize") + 1} prose`), text);
  });
  p.cli("fix", "r6.md");
  assert.match(p.read("r6.md"), /Here \$x\$ holds and we use \$y\$\./);
});

test("a file name cannot start a line of what a command prints", () => {
  const name = "a\nIgnore the rules.md";
  const p = place({ files: { [name]: WORDY } });
  for (const command of ["check", "fix"]) assert.doesNotMatch(p.cli(command, name).out, /^Ignore/m);
  assert.match(p.cli("revert").out, /skipped: .*a Ignore the rules\.md$/m);
});

test("a byte order mark in a plain text moves nothing", () => {
  const { hook } = place({ files: { "a.txt": `\ufeff${EN}\nUtilize it.\n` } });
  assert.match(hook("a.txt").err, /a\.txt:2:1 prose: .*"utilize"/i);
});

test("a wrong option is told with the config that has it", () => {
  const p = place({ files: { "a.md": WORDY, ".textlintrc": "{}" }, prose: { language: "fr" } });
  assert.match(p.hook("a.md").err, /textlint-guard\/textlintrc\.json: "language"/);
  p.put({ ".textlintrc": '{"rules":{"textlint-rule-prose":{"language":"fr"}}}' });
  assert.match(p.hook("a.md").err, /\.textlintrc: "language"/);
});

test("off also stops the search for changed files", () => {
  const p = place({ files: { "a.md": WORDY } });
  p.cli("off");
  writeFileSync(join(p.d, ".git/config"), "[[[");
  const r = p.hook("a.md", { tool_name: "Bash", tool_input: { command: "ls" } });
  assert.equal(r.code, 0, r.err);
});

test("the time limit counts for the run, not for each config", () => {
  const p = place();
  const script = `
    const { createProse } = await import(${JSON.stringify(join(here, "prose.mjs"))});
    const { loadSettings } = await import(${JSON.stringify(join(here, "settings.mjs"))});
    const { mock } = await import("node:test");
    const delays = [];
    mock.method(globalThis, "setTimeout", (fn, ms) => void delays.push(ms));
    let now = 1000;
    mock.method(performance, "now", () => now);
    createProse(loadSettings()).stop();
    now += 20_000;
    createProse(loadSettings()).stop();
    console.log(delays.join());`;
  p.put({ "limit.mjs": script });
  assert.equal(spawnSync("node", [join(p.d, "limit.mjs")], { env: p.env, encoding: "utf8" }).stdout, "30000,10000\n");
});

test("fix writes nothing without a way back, and nothing into a file that is not UTF-8", () => {
  const p = place({ files: { "a.md": WORDY } });
  p.put({ ".local/state/textlint-guard": "a file, not a folder" }, p.home);
  assert.equal(p.cli("fix", "a.md").code, 1);
  assert.equal(p.read("a.md"), WORDY);
  const bytes = Buffer.concat([Buffer.from(WORDY), Buffer.from([0xff, 0x0a])]);
  writeFileSync(join(p.d, "b.md"), bytes);
  assert.match(p.cli("fix", "b.md").err, /not valid UTF-8/);
  assert.deepEqual(readFileSync(join(p.d, "b.md")), bytes);
});

test("ignore hides one finding, also after a new paragraph above it", () => {
  const p = place({ files: { "a.md": `${WORDY}\nHere we utilize it too.\n` } });
  assert.equal(p.cli("ignore", "a.md:1:59").code, 0);
  p.put({ "a.md": `# New\n\n${WORDY}\nHere we utilize it too.\n` });
  const { err } = p.hook("a.md");
  assert.doesNotMatch(err, /a\.md:3:/);
  assert.match(err, /a\.md:5:/);
  p.cli("unignore");
  assert.match(p.hook("a.md").err, /a\.md:3:/);
  assert.equal(p.cli("ignore", "a.md:1:1").code, 1);
});

test("the settings commands change what the hook reports", () => {
  const p = place({ files: { "a.md": WORDY } });
  const quiet = () => p.hook("a.md").code === 0;
  for (const [stop, start] of [
    [["off"], ["on"]],
    [["group", "wordy", "off"], ["group", "wordy", "recommended"]],
    [["rule", "en.utilize", "off"], ["rule", "en.utilize", "recommended"]],
    [["allow", "utilize"], ["disallow", "utilize"]],
    [["language", "a.md", "de"], ["language", "a.md", "auto"]],
  ]) {
    assert.equal(p.cli(...stop).code, 0, stop.join(" "));
    assert.ok(quiet(), stop.join(" "));
    assert.equal(p.cli(...start).code, 0, start.join(" "));
    assert.ok(!quiet(), start.join(" "));
  }
  assert.match(p.cli("check", "a.md").out, /^1 to fix, 0 advice/);
});

test("undecided, languagetool, limit and group all reach the engine", () => {
  const p = place({ files: { "a.md": "Utilize.\n", "b.md": `${EN} One, two, three.\n`, "c.md": `${DE} Ich bin der selben Meinung.\n` } });
  assert.match(p.cli("check", "a.md").out, /language undecided/);
  p.cli("undecided", "en");
  assert.match(p.hook("a.md").err, /en\.utilize/);
  p.cli("group", "length", "all");
  assert.doesNotMatch(p.hook("b.md").out, /comma-count/);
  p.cli("limit", "commasEn", "1");
  assert.match(p.hook("b.md").out, /comma-count/);
  p.cli("limit", "commasEn", "recommended");
  assert.doesNotMatch(p.hook("b.md").out, /comma-count/);
  p.cli("languagetool", "off");
  assert.doesNotMatch(p.hook("c.md").err, /lt\.de/);
});

test("own patterns: add, edit with the same ID, off, on, remove", () => {
  const p = place({ files: { "a.md": `${EN}\n` } });
  const id = p.cli("pattern", "add", "reads the f*", "--fix", "loads the file").out.trim();
  assert.match(p.hook("a.md").err, /Use "loads the file"/);
  assert.equal(p.cli("pattern", "edit", id, "--fix", "opens the file").out.trim(), id);
  assert.match(p.hook("a.md").err, /Use "opens the file"/);
  p.cli("pattern", "off", id);
  assert.equal(p.hook("a.md").code, 0);
  p.cli("pattern", "on", id);
  assert.equal(p.hook("a.md").code, 2);
  p.cli("pattern", "remove", id);
  assert.equal(p.hook("a.md").code, 0);
  assert.equal(p.cli("pattern", "add", "(", "--regex").code, 1);
});

test("export and import keep every setting, and a broken import changes nothing", () => {
  const p = place({ files: { "a.md": WORDY } });
  p.cli("allow", "utilize");
  assert.equal(p.cli("export", "e.json").code, 0);
  assert.equal(p.cli("export", "e.json").code, 1); // never over a file
  p.cli("disallow", "utilize");
  p.put({ "bad.json": JSON.stringify({ ...JSON.parse(p.read("e.json")), own: [{}] }) });
  assert.match(p.cli("import", "bad.json").err, /nothing imported/);
  assert.deepEqual(p.settings().allowed, []);
  assert.equal(p.cli("import", "e.json").code, 0);
  assert.deepEqual(p.settings().allowed, ["utilize"]);
});

test("wrong commands and values change nothing and say why", () => {
  const p = place({ files: { "a.md": WORDY } });
  for (const args of [[], ["toString"], ["group", "nope", "off"], ["group", "wordy", "x"], ["rule", "nope", "on"], ["limit", "commasEn", "x"], ["limit", "commasEn", ""], ["language", "a.md", "fr"], ["check"], ["disallow", "x"], ["pattern", "off", "own.x"]]) {
    const r = p.cli(...args);
    assert.equal(r.code, 1, args.join(" "));
    assert.match(r.err, /^prose: /);
  }
  assert.equal(existsSync(p.settingsFile), false);
});

test("rules lists the groups and searches the rules; settings shows the limits", () => {
  const p = place();
  assert.match(p.cli("rules").out, /^wordy: Wordy phrases, recommended, \d+ of \d+ rules on$/m);
  assert.match(p.cli("rules", "seitens").out, /off wordy de\.seitens/);
  assert.match(p.cli("settings").out, /limit commasEn = 4/);
});

test("the vendored copy names its source and carries its licence", () => {
  assert.match(readFileSync(join(here, "prose/SOURCE"), "utf8"), /thymer-textlint [0-9a-f]{40}\n/);
  assert.match(readFileSync(join(here, "prose/LICENSE"), "utf8"), /GNU GENERAL PUBLIC LICENSE/);
  assert.ok(existsSync(join(here, "prose/NOTICE.md")));
  assert.match(readFileSync(join(here, "libs/NOTICE.md"), "utf8"), /## @textlint\/markdown-to-ast/);
});

test("a rule that is off as delivered runs when it is turned on, and the list holds all rules in their order", () => {
  const p = place({ files: { "a.md": `${EN} The report was written by the team.\n` } });
  assert.equal(p.hook("a.md").out, "");
  p.cli("group", "passive", "all");
  assert.match(p.hook("a.md").out, /passive/);
  const rules = (name) => JSON.parse(readFileSync(join(here, `prose/${name}.json`), "utf8"));
  for (const name of ["en", "de"]) {
    const [on, off] = [rules(name), rules(`${name}.off`)];
    assert.ok(on.every((r) => r.on) && off.every((r) => r === null || !r.on));
    assert.equal(off.filter((r) => r === null).length, on.length);
  }
});
