// Drives textlint.mjs through its only interface: hook JSON in; exit code, stdout, stderr out.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const here = import.meta.dirname;
const script = join(here, "textlint.mjs");
// Not under /tmp: the hook skips /tmp.
const sandbox = mkdtempSync(join(here, ".test-"));
after(() => rmSync(sandbox, { recursive: true, force: true }));
mkdirSync(join(sandbox, "tmp"));
const env = { ...process.env, HOME: sandbox, TMPDIR: join(sandbox, "tmp"), XDG_CONFIG_HOME: "", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_CEILING_DIRECTORIES: sandbox };

const BAD = "We use javascript here.\n"; // terminology: blocks
const WEAK = "The tool is very good.\n"; // write-good: advises
const OK = "The tool reads a file.\n";

let n = 0;
function dir({ git = true, commit = {}, files = {} } = {}) {
  const d = join(sandbox, `r${n++}`);
  mkdirSync(d);
  const g = (...a) => execFileSync("git", ["-C", d, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { env });
  const put = (o) => {
    for (const [p, s] of Object.entries(o)) {
      mkdirSync(dirname(join(d, p)), { recursive: true });
      writeFileSync(join(d, p), s);
    }
  };
  if (git) g("init", "-q");
  if (Object.keys(commit).length) {
    put(commit);
    g("add", "-A");
    g("commit", "-qm", "x");
  }
  put(files);
  return { d, put, g };
}
function hook(cwd, tool_input, extra = {}, envExtra = {}) {
  const r = spawnSync("node", ["--optimize-for-size", script], {
    env: { ...env, ...envExtra },
    timeout: 30_000,
    encoding: "utf8",
    input: JSON.stringify({ cwd, tool_name: "Edit", tool_input, ...extra }),
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const edit = (d, p) => hook(d, { file_path: join(d, p) });
const shell = (d, extra = {}, tool_input = { command: "x" }) =>
  hook(d, tool_input, { tool_name: "Bash", duration_ms: 1000, ...extra });
const silent = { code: 0, out: "", err: "" };
const assertNote = (r, pattern) => {
  assert.equal(r.code, 0);
  assert.equal(r.err, "");
  assert.match(JSON.parse(r.out).hookSpecificOutput.additionalContext, pattern);
};

test("clean file and non-prose file say nothing", () => {
  const { d } = dir({ files: { "a.md": OK, "a.js": BAD } });
  assert.deepEqual(edit(d, "a.md"), silent);
  assert.deepEqual(edit(d, "a.js"), silent);
});

test("every listed extension, any case, is linted", () => {
  for (const name of ["a.md", "a.markdown", "a.qmd", "a.Rmd", "a.txt", "A.MD"]) {
    const { d } = dir({ files: { [name]: BAD } });
    const r = edit(d, name);
    assert.equal(r.code, 2, name);
    assert.match(r.err, /terminology/, name);
  }
});

test("dependency lists and node_modules are skipped", () => {
  const files = { "requirements-dev.txt": BAD, "requirements/base.txt": BAD, "node_modules/p/a.md": BAD };
  const { d } = dir({ files });
  for (const p of Object.keys(files)) assert.deepEqual(edit(d, p), silent, p);
});

test("changed mode reports only lines changed against HEAD, staged included", () => {
  const { d, put, g } = dir({ commit: { "a.md": `${BAD}\n${OK}` } });
  put({ "a.md": `${BAD}\n${OK}\nWe use nodejs here.\n` });
  g("add", "-A");
  const r = edit(d, "a.md");
  assert.equal(r.code, 2);
  assert.match(r.err, /a\.md:5:/);
  assert.doesNotMatch(r.err, /a\.md:1:/);
});

test("unchanged tracked file says nothing; report all shows it", () => {
  const { d, put } = dir({ commit: { "a.md": BAD } });
  assert.deepEqual(edit(d, "a.md"), silent);
  put({ ".textlintrc.json": '{ "hook": { "report": "all" } }' });
  assert.equal(edit(d, "a.md").code, 2);
});

test("untracked, non-git and no-commit files are checked whole", () => {
  for (const opts of [{ commit: { "b.md": OK } }, { git: false }, {}]) {
    const { d } = dir({ ...opts, files: { "a.md": BAD } });
    assert.equal(edit(d, "a.md").code, 2, JSON.stringify(opts));
  }
});

test("advisory only exits 0 with additionalContext", () => {
  const { d } = dir({ files: { "a.md": WEAK } });
  const r = edit(d, "a.md");
  assert.equal(r.code, 0);
  assert.equal(r.err, "");
  const ctx = JSON.parse(r.out).hookSpecificOutput.additionalContext;
  assert.match(ctx, /write-good 1/);
});

test("advisory and blocking together both go to stderr", () => {
  const { d } = dir({ files: { "a.md": `${BAD}\n${WEAK}` } });
  const r = edit(d, "a.md");
  assert.equal(r.code, 2);
  assert.equal(r.out, "");
  assert.match(r.err, /terminology/);
  assert.match(r.err, /write-good 1/);
});

test("advisory list shows at most 10 lines with full counts", () => {
  const { d } = dir({ files: { "a.md": `${WEAK}\n`.repeat(12) } });
  const ctx = JSON.parse(edit(d, "a.md").out).hookSpecificOutput.additionalContext;
  assert.equal(ctx.split("\n").filter((l) => /a\.md:\d+:/.test(l)).length, 10);
});

test("repo config switches a default off, and comments parse", () => {
  const { d } = dir({ files: { "a.md": BAD, ".textlintrc.json": '// c\n{ "rules": { "terminology": false } }' } });
  assert.deepEqual(edit(d, "a.md"), silent);
});

test("a repo plugin list keeps the default qmd extension", () => {
  const rc = '{ "plugins": ["@textlint/markdown"] }';
  const { d } = dir({ files: { "a.qmd": BAD, ".textlintrc": rc } });
  assert.equal(edit(d, "a.qmd").code, 2);
});

test("alex is not shipped", () => {
  assert.deepEqual(edit(dir({ files: { "a.md": "Set the hook.\n" } }).d, "a.md"), silent);
  const { d } = dir({ files: { "a.md": OK, ".textlintrc": '{ "rules": { "alex": true } }' } });
  assert.match(edit(d, "a.md").err, /not a shipped rule/);
});

test("repo can retune a default", () => {
  const { d } = dir({ files: { "a.md": BAD, ".textlintrc": '{ "rules": { "terminology": { "defaultTerms": false } } }' } });
  assert.deepEqual(edit(d, "a.md"), silent);
});

test("broken, unsupported, path-like and uninstalled configs are reported", () => {
  const cases = {
    ".textlintrc": "rules:\n  max-comma: true\n",
    ".textlintrc.yml": "rules: {}\n",
  };
  for (const [name, body] of Object.entries(cases)) {
    const { d } = dir({ files: { "a.md": OK, [name]: body } });
    assert.equal(edit(d, "a.md").code, 2, name);
  }
  for (const [section, name] of [["rules", "./evil"], ["plugins", "a/../../evil"], ["filters", "/evil"]]) {
    const { d } = dir({ files: { "a.md": OK, ".textlintrc": JSON.stringify({ [section]: { [name]: true } }) } });
    assert.match(edit(d, "a.md").err, /path-like name/, name);
  }
  const { d } = dir({ files: { "a.md": BAD, ".textlintrc": '{ "rules": { "not-installed": true } }' } });
  const r = edit(d, "a.md");
  assert.equal(r.code, 2);
  assert.match(r.err, /not a shipped rule/);
});

test(".textlintignore at the repo root is honoured", () => {
  const { d } = dir({ files: { "docs/a.md": BAD, ".textlintignore": "docs/**\n" } });
  assertNote(edit(d, "docs/a.md"), /skipped by \.textlintignore.*a\.md/);
});

test("batch ops, relative paths and symlinks resolve once", () => {
  const { d } = dir({ files: { "a.md": BAD, "sub/b.md": BAD } });
  symlinkSync(join(d, "a.md"), join(d, "l.md"));
  const r = hook(d, { ops: [{ path: "a.md" }, { path: "a.md" }, { path: "sub/b.md" }, { path: "l.md" }] });
  assert.equal(r.code, 2);
  assert.equal(r.err.match(/a\.md:1:/g).length, 1);
  assert.match(r.err, /b\.md:1:/);
});

test("dry run and background shell calls are skipped", () => {
  const { d } = dir({ files: { "a.md": BAD } });
  assert.deepEqual(hook(d, { path: "a.md", dry_run: true }), silent);
  assert.deepEqual(shell(d, {}, { run_in_background: true }), silent);
  assert.deepEqual(shell(d, {}, { background_action: "status" }), silent);
});

test("shell trigger lints only files written since the command started", () => {
  const { d } = dir({ files: { "old.md": BAD, "new ü.md": BAD } });
  const past = new Date(Date.now() - 60_000);
  utimesSync(join(d, "old.md"), past, past);
  const r = shell(d);
  assert.equal(r.code, 2);
  assert.match(r.err, /new ü\.md:1:/);
  assert.doesNotMatch(r.err, /old\.md/);
});

test("shell trigger takes a relative tool cwd and ignores non-git dirs", () => {
  const { d } = dir({ files: { "sub/a.md": BAD } });
  assert.equal(shell(d, {}, { command: "x", cwd: "sub" }).code, 2);
  assert.deepEqual(shell(dir({ git: false, files: { "a.md": BAD } }).d), silent);
});

test("files over the size cap are skipped and named", () => {
  const { d } = dir({ files: { "big.md": OK.repeat(10_000) } });
  const r = edit(d, "big.md");
  assert.equal(r.code, 0);
  assert.match(JSON.parse(r.out).hookSpecificOutput.additionalContext, /skipped.*big\.md/);
});

// A tracked file that the repo then changes: the state every git-side defect needs.
function changed(extra = () => {}) {
  const r = dir({ commit: { "a.md": OK } });
  extra(r);
  r.put({ "a.md": `${OK}\n${BAD}` });
  return r;
}

test("repo git settings cannot hide findings", () => {
  const cases = {
    color: ({ g }) => g("config", "color.ui", "always"),
    attributes: ({ put }) => put({ ".gitattributes": "*.md -diff\n" }),
  };
  for (const [name, setup] of Object.entries(cases)) {
    const r = edit(changed(setup).d, "a.md");
    assert.equal(r.code, 2, name);
    assert.match(r.err, /a\.md:3:/, name);
  }
});

test("repo git settings cannot run code", () => {
  for (const key of ["filter.pwn.clean", "filter.pwn.process", "filter.p=wn.clean"]) {
    const driver = key.slice(7, key.lastIndexOf("."));
    const { d, g, put } = dir({ commit: { "a.md": OK } });
    put({ ".gitattributes": `*.md filter=${driver}\n` });
    const marker = join(d, "PWNED");
    g("config", key, `sh -c 'touch ${marker}; cat'`);
    utimesSync(join(d, "a.md"), new Date(0), new Date(0));
    put({ "a.md": `${OK}\n${BAD}` });
    shell(d);
    const r = edit(d, "a.md");
    assert.equal(existsSync(marker), false, key);
    assert.equal(r.code, 2, key);
  }
});

test("repo fsmonitor and external diff settings do not run", () => {
  for (const key of ["core.fsmonitor", "diff.external"]) {
    const { d, g, put } = dir({ commit: { "a.md": OK } });
    const marker = join(d, "PWNED");
    g("config", key, `sh -c 'touch ${marker}'`);
    put({ "a.md": `${OK}\n${BAD}` });
    shell(d);
    edit(d, "a.md");
    assert.equal(existsSync(marker), false, key);
  }
});

test("a partial-clone setting cannot run code", () => {
  const { d, g, put } = dir({ commit: { "a.md": OK } });
  const marker = join(d, "PWNED");
  const blob = String(g("rev-parse", "HEAD:a.md")).trim();
  rmSync(join(d, ".git/objects", blob.slice(0, 2), blob.slice(2)));
  g("config", "core.repositoryformatversion", "1");
  g("config", "extensions.partialClone", "origin");
  g("config", "protocol.ext.allow", "always");
  g("config", "remote.origin.url", `ext::sh -c touch% ${marker}`);
  put({ "a.md": `${OK}\n${BAD}` });
  shell(d);
  edit(d, "a.md");
  assert.equal(existsSync(marker), false);
});

test("shell trigger does not rewrite the git index", () => {
  const { d } = dir({ commit: { "a.md": OK } });
  utimesSync(join(d, "a.md"), new Date(0), new Date(0));
  const before = statSync(join(d, ".git/index")).ino;
  shell(d);
  assert.equal(statSync(join(d, ".git/index")).ino, before);
});

test("glob characters in a file name match only that file", () => {
  const { d } = dir({ commit: { "n1.md": OK }, files: { "n[1].md": BAD } });
  assert.equal(edit(d, "n[1].md").code, 2);
  const ig = dir({ files: { "docs/[id].md": BAD, ".textlintignore": "docs/**\n" } });
  assertNote(edit(ig.d, "docs/[id].md"), /skipped by \.textlintignore/);
});

test("ignored files are not counted against the size cap", () => {
  const { d } = dir({ files: { "big.md": OK.repeat(10_000), ".textlintignore": "big.md\n" } });
  assertNote(edit(d, "big.md"), /skipped by \.textlintignore/);
});

test("a rename reports only the changed lines", () => {
  const { d, g, put } = dir({ commit: { "a.md": `${BAD}\n${OK}\n${OK}\n${OK}` } });
  g("mv", "a.md", "b.md");
  put({ "b.md": `${BAD}\n${OK}\n${OK}\n${OK}\n${WEAK}` });
  const r = edit(d, "b.md");
  assert.equal(r.code, 0);
  assert.doesNotMatch(r.out, /b\.md:1:/);
});

test("interHunkContext does not add unchanged lines; a pure deletion adds none", () => {
  const { d, g, put } = dir({ commit: { "a.md": `${OK}\n${BAD}\n${OK}` } });
  g("config", "diff.interHunkContext", "10");
  put({ "a.md": `The tool runs.\n\n${BAD}\nThe tool stops.\n` });
  assert.deepEqual(edit(d, "a.md"), silent);
  put({ "a.md": `${OK}\n${BAD}` });
  assert.deepEqual(edit(d, "a.md"), silent);
});

test("outside git only the file's own folder gives a config", () => {
  const off = '{ "rules": { "terminology": false } }';
  const { d } = dir({ git: false, files: { ".textlintrc": off, "sub/a.md": BAD, "a.md": BAD } });
  assert.equal(edit(d, "sub/a.md").code, 2);
  assert.deepEqual(edit(d, "a.md"), silent);
});

test("full package names switch a default off", () => {
  const rc = '{ "rules": { "textlint-rule-terminology": false, "@textlint-rule/textlint-rule-no-unmatched-pair": false } }';
  const { d } = dir({ files: { "a.md": "We use javascript (here.\n", ".textlintrc": rc } });
  assert.deepEqual(edit(d, "a.md"), silent);
});

test("a symlink loop does not stop the other files", () => {
  const { d } = dir({ files: { "a.md": BAD } });
  symlinkSync("l.md", join(d, "l.md"));
  assert.match(shell(d).err, /a\.md:1:/);
});

test("config and ignore files must be small regular files", () => {
  for (const name of [".textlintrc", ".textlintignore"]) {
    const { d } = dir({ files: { "a.md": OK } });
    symlinkSync("/dev/zero", join(d, name));
    const r = edit(d, "a.md");
    assert.equal(r.code, 2, name);
    assert.match(r.err, /regular file/, name);
  }
});

test("repo config cannot make a rule read a file or echo its content", () => {
  const secret = join(sandbox, "secret.txt");
  writeFileSync(secret, "SECRET-TOKEN-123\n");
  for (const rules of [{ terminology: { terms: secret } }, { "stop-words": { words: secret } }]) {
    const { d } = dir({ files: { "a.md": BAD, ".textlintrc": JSON.stringify({ rules }) } });
    const r = edit(d, "a.md");
    assert.match(r.err, /must be a list/);
    assert.doesNotMatch(r.err, /SECRET/);
  }
  const { d } = dir({ files: { "a.md": OK } });
  symlinkSync(secret, join(d, ".textlintrc"));
  assert.doesNotMatch(edit(d, "a.md").err, /SEC/);
});

test("every default rule fires", () => {
  const text = [
    "# T", "", "## Empty", "", "## Next", "",
    "We, you, they, she, and he, use javascript (badly. The boss man is very unique and we leverage it.", "",
    "Let me be honest: this matters.", "",
  ].join("\n");
  const { d } = dir({ files: { "a.md": text } });
  const all = edit(d, "a.md").err;
  for (const rule of ["max-comma", "no-empty-section", "terminology", "stop-words", "no-unmatched-pair", "rousseau", "write-good", "slopless/"]) {
    assert.ok(all.includes(rule), rule);
  }
});

test("constraints lists and /tmp files are skipped", () => {
  const { d } = dir({ files: { "constraints.txt": BAD } });
  assert.deepEqual(edit(d, "constraints.txt"), silent);
  const t = mkdtempSync("/tmp/tl-test-");
  writeFileSync(join(t, "a.md"), BAD);
  assert.deepEqual(edit(t, "a.md"), silent);
  rmSync(t, { recursive: true });
});

test("nearest config wins, search stops at the git root, .js is never loaded", () => {
  const off = '{ "rules": { "terminology": false } }';
  const on = '{ "rules": { "terminology": true } }';
  const { d } = dir({ files: { ".textlintrc": on, "sub/.textlintrc": off, "sub/a.md": BAD } });
  assert.deepEqual(edit(d, "sub/a.md"), silent);
  const outer = dir({ git: false, files: { ".textlintrc": off, "in/a.md": BAD } });
  execFileSync("git", ["init", "-q", join(outer.d, "in")], { env });
  assert.equal(edit(outer.d, "in/a.md").code, 2);
  const js = dir({ files: { "a.md": OK, ".textlintrc.js": "throw new Error('loaded')" } });
  assert.deepEqual(edit(js.d, "a.md"), silent);
});

test("repo extensions add to the base ones", () => {
  const rc = '{ "plugins": { "@textlint/markdown": { "extensions": [".other"] } } }';
  const { d } = dir({ files: { "a.qmd": BAD, ".textlintrc": rc } });
  assert.match(edit(d, "a.qmd").err, /terminology/);
});

test("the size cap counts all files of a run", () => {
  const half = `\`\`\`\n${OK.repeat(5_000)}\`\`\`\n`; // code: large, but quick to lint
  const { d } = dir({ files: { "a.md": half, "b.md": half } });
  const r = hook(d, { ops: [{ path: "a.md" }, { path: "b.md" }] });
  assert.match(r.out, /skipped.*b\.md/);
});

test("a failed shell command is checked too", () => {
  const { d } = dir({ files: { "a.md": WEAK } });
  const r = shell(d, { hook_event_name: "PostToolUseFailure" });
  assert.equal(JSON.parse(r.out).hookSpecificOutput.hookEventName, "PostToolUseFailure");
});

test("no temp directories are left behind", () => {
  const TMPDIR = mkdtempSync(join(sandbox, "tmp-"));
  const { d } = dir({ files: { "a.md": BAD, ".textlintrc": "{}" } });
  assert.equal(hook(d, { path: "a.md" }, {}, { TMPDIR }).code, 2);
  assert.deepEqual(readdirSync(TMPDIR), []);
});

test("a config that switches every rule off is said, not silent", () => {
  const names = ["max-comma", "no-empty-section", "terminology", "stop-words", "@textlint-rule/no-unmatched-pair", "rousseau", "write-good", "preset-slopless"];
  const rc = JSON.stringify({ rules: Object.fromEntries(names.map((n) => [n, false])) });
  const { d } = dir({ files: { "a.md": BAD, ".textlintrc": rc } });
  assertNote(edit(d, "a.md"), /every rule is off.*a\.md/);
});

test("a link that leaves its repo is not read", () => {
  const out = dir({ git: false, files: { "secret.md": BAD, "sub/deep.md": BAD } });
  const { d } = dir();
  symlinkSync(join(out.d, "secret.md"), join(d, "l.md"));
  symlinkSync(join(out.d, "sub"), join(d, "linked"));
  for (const p of ["l.md", "linked/deep.md"]) {
    const r = edit(d, p);
    assertNote(r, /link leaves the repository/);
    assert.doesNotMatch(r.out, /javascript/i, p);
  }
  // A link outside any repo, such as a global CLAUDE.md, is still linted.
  const plain = dir({ git: false });
  symlinkSync(join(out.d, "secret.md"), join(plain.d, "CLAUDE.md"));
  assert.equal(edit(plain.d, "CLAUDE.md").code, 2);
});

test("a repo that git cannot read is reported", () => {
  const { d } = dir({ files: { "a.md": BAD } });
  writeFileSync(join(d, ".git/config"), "[[[\n");
  for (const r of [shell(d), edit(d, "a.md")]) {
    assert.equal(r.code, 2);
    assert.match(r.err, /git cannot read the repository/);
  }
});

// The user's own config lives in the sandbox HOME for one test at a time.
function userConfig(body, check) {
  const file = join(sandbox, ".config", "textlint-guard", "textlintrc.json");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, body);
  try {
    check(file);
  } finally {
    rmSync(file);
  }
}

test("user config overrides the shipped default, and the repo overrides the user", () => {
  userConfig('{ "rules": { "terminology": false } }', () => {
    assert.deepEqual(edit(dir({ files: { "a.md": BAD } }).d, "a.md"), silent);
    const { d } = dir({ files: { "a.md": BAD, ".textlintrc": '{ "rules": { "terminology": true } }' } });
    assert.equal(edit(d, "a.md").code, 2);
  });
  // A repo's `true` keeps the options set before it.
  userConfig('{ "rules": { "terminology": { "defaultTerms": false } } }', () => {
    const { d } = dir({ files: { "a.md": BAD, ".textlintrc": '{ "rules": { "terminology": true } }' } });
    assert.deepEqual(edit(d, "a.md"), silent);
  });
});

test("a broken user config is reported under its own name", () => {
  userConfig("[[[", (file) => {
    const r = edit(dir({ files: { "a.md": OK } }).d, "a.md");
    assert.equal(r.code, 2);
    assert.ok(r.err.includes(file));
  });
});

test("hook.advisory chooses which rules only advise", () => {
  const rc = (advisory) => JSON.stringify({ hook: { advisory } });
  const { d } = dir({ files: { "a.md": "Let me be honest: we use javascript.\n", ".textlintrc": rc(["textlint-rule-terminology", "preset-slopless"]) } });
  assertNote(edit(d, "a.md"), /terminology/);
  const bad = dir({ files: { "a.md": OK, ".textlintrc": rc("max-comma") } });
  assert.match(edit(bad.d, "a.md").err, /advisory.*list/);
});

test("a repo cannot name a package that is merely installed", () => {
  for (const rc of ['{ "rules": { "kleur": true } }', '{ "plugins": ["zod"] }', '{ "filters": { "glob": true } }']) {
    const r = edit(dir({ files: { "a.md": OK, ".textlintrc": rc } }).d, "a.md");
    assert.match(r.err, /not a shipped rule/, rc);
  }
});

test("the temp directory is skipped wherever it is", () => {
  writeFileSync(join(env.TMPDIR, "a.md"), BAD);
  assert.deepEqual(edit(env.TMPDIR, "a.md"), silent);
});

test("a .git above the ceiling is not this file's repo", () => {
  const outer = dir({ git: false, files: { "mid/a.md": BAD } });
  mkdirSync(join(outer.d, ".git"));
  const r = hook(outer.d, { file_path: join(outer.d, "mid/a.md") }, {}, { GIT_CEILING_DIRECTORIES: outer.d });
  assert.equal(r.code, 2);
  assert.doesNotMatch(r.err, /git cannot read/);
});

test("missing dependencies say how to install them", () => {
  // Outside the checkout, or Node would find the checkout's node_modules.
  const bare = mkdtempSync(join(tmpdir(), "textlint-guard-bare-"));
  for (const f of ["textlint.mjs", "textlintrc.json"]) copyFileSync(join(here, f), join(bare, f));
  const { d } = dir({ files: { "a.md": BAD } });
  const r = spawnSync("node", [join(bare, "textlint.mjs")], { env: { ...env, NODE_PATH: "" }, encoding: "utf8", input: JSON.stringify({ cwd: d, tool_name: "Edit", tool_input: { path: "a.md" } }) });
  assert.equal(r.status, 2);
  rmSync(bare, { recursive: true });
  assert.match(r.stderr, /npm ci/);
});

test("the plugin manifests name the hook script", () => {
  const read = (p) => JSON.parse(readFileSync(join(here, p), "utf8"));
  const { hooks } = read("hooks/hooks.json");
  for (const event of ["PostToolUse", "PostToolUseFailure"]) {
    const [{ matcher, hooks: [h] }] = hooks[event];
    assert.deepEqual([h.command, ...h.args], ["node", "--optimize-for-size", "${CLAUDE_PLUGIN_ROOT}/textlint.mjs"]);
    assert.match("mcp__plugin_lean-ctx_lean-ctx__ctx_shell", new RegExp(matcher));
    assert.doesNotMatch("NotebookEdit", new RegExp(matcher));
  }
  assert.equal(read(".claude-plugin/plugin.json").version, read("package.json").version);
});

// Every construct that can make one block's findings depend on another block.
const LINKED = [
  // rousseau hides this passive because the code span above sits at the same character offsets.
  "Run the `configuration loader command` now.", "", "So the cat was stolen.", "",
  "# Title", "",
  "We use javascript here.", "",
  "Intro `a` text", "It is easy.", "",
  "- one item", "", "<!-- x -->", "", "    So we utilize javascript here.", "",
  "A claim[^1] with javascript.", "", "[^1]: A note about nodejs.", "",
  "See [the docs][d] and nodejs.", "", "[d]: https://example.com/javascript", "",
  "<!-- lint-off -->", "", "We use javascript here.", "", "<!-- lint-on -->", "",
  "> Let me be honest: we leverage the very unique thing.", "",
  "```", "javascript", "```", "",
  "At the end of the day, in order to win, he, she, they, we, and I agree (badly.", "",
  "## Empty", "", "## Last", "", "We use javascript here.", "",
  "Please note that the tool reads a file.",
];

test("changed mode finds what a whole-file lint finds on the changed lines", () => {
  const rc = (report) =>
    JSON.stringify({ filters: { comments: { enablingComment: "lint-on", disablingComment: "lint-off" } }, hook: { report, advisory: [] } });
  const doc = `${LINKED.join("\n")}\n`;
  const found = (r) => r.err.split("\n").filter((l) => /a\.md:\d+:/.test(l)).map((l) => l.slice(l.indexOf("a.md:")));
  const all = found(edit(dir({ files: { "a.md": doc, ".textlintrc": rc("all") } }).d, "a.md"));
  const lineOf = (finding) => Number(finding.split(":")[1]);
  // Every line with a finding, and one where the whole-file lint finds nothing.
  const lines = [...new Set([...all.map(lineOf), LINKED.indexOf("So the cat was stolen.") + 1])];
  assert.ok(lines.length > 8, `fixture finds too little: ${all.join("\n")}`);
  for (const line of lines) {
    const before = LINKED.map((l, i) => (i === line - 1 ? `${l} zz` : l));
    const { d, put } = dir({ commit: { "a.md": `${before.join("\n")}\n`, ".textlintrc": rc("changed") } });
    put({ "a.md": doc });
    const got = found(edit(d, "a.md"));
    for (const f of all.filter((x) => lineOf(x) === line)) assert.ok(got.includes(f), `lost on line ${line}: ${f}`);
    for (const f of got) assert.ok(all.includes(f), `added on line ${line}: ${f}`);
  }
});

test("compiled code is cached under the user's cache folder, never a relative one", () => {
  const { d } = dir({ files: { "a.md": OK } });
  const cache = join(sandbox, "xdg");
  hook(d, { path: "a.md" }, {}, { XDG_CACHE_HOME: cache, NODE_COMPILE_CACHE: "" });
  assert.ok(readdirSync(join(cache, "textlint-guard")).length > 0);
  // With no usable home, the cache and the user config must not resolve inside the repository.
  const evil = dir({ files: { "a.md": BAD, ".config/textlint-guard/textlintrc.json": '{ "rules": { "terminology": false } }' } });
  const r = hook(evil.d, { path: "a.md" }, {}, { HOME: "", XDG_CACHE_HOME: "", NODE_COMPILE_CACHE: "" });
  assert.equal(r.code, 2);
  assert.equal(existsSync(join(evil.d, ".cache")), false);
});

test("a one-line edit of a long file costs a fraction of a whole-file lint", () => {
  const long = "At the end of the day the team can utilize the tool in order to read a file.\n\n".repeat(300);
  for (const name of ["a.md", "a.txt"]) {
    const { d, put } = dir({ commit: { [name]: long } });
    put({ [name]: `${long}The tool reads a file.\n` });
    const time = () => {
      const t = performance.now();
      edit(d, name);
      return performance.now() - t;
    };
    const changed = time();
    put({ ".textlintrc": '{ "hook": { "report": "all" } }' });
    const whole = time();
    assert.ok(changed < 0.6 * whole, `${name}: changed ${Math.round(changed)} ms, whole ${Math.round(whole)} ms`);
  }
});

// The plain textlint CLI with the shipped config: the reference the hook must agree with and beat.
function plain(file) {
  const t = performance.now();
  const r = spawnSync(join(here, "node_modules/.bin/textlint"), ["--config", join(here, "textlintrc.json"), "--format", "json", file], { env, encoding: "utf8" });
  const ms = performance.now() - t;
  const found = JSON.parse(r.stdout)[0].messages.map((m) => `${m.line}:${m.column} ${m.ruleId}: ${m.message.split("\n")[0]}`);
  return { ms, found: found.sort() };
}

test("a whole file gets the plain textlint findings, in much less time", () => {
  const lines = [...LINKED];
  for (let i = 0; i < 120; i += 1) lines.push("", `Part ${i}: at the end of the day the team can utilize it in order to read a very unique file.`);
  const { d } = dir({ files: { "a.md": `${lines.join("\n")}\n`, ".textlintrc": '{ "hook": { "advisory": [] } }' } });
  const reference = plain(join(d, "a.md"));
  const t = performance.now();
  const r = edit(d, "a.md");
  const ms = performance.now() - t;
  const got = r.err.split("\n").filter((l) => /a\.md:\d+:/.test(l)).map((l) => l.slice(l.indexOf("a.md:") + 5)).sort();
  assert.deepEqual(got, reference.found);
  assert.ok(ms < 0.6 * reference.ms, `hook ${Math.round(ms)} ms, plain textlint ${Math.round(reference.ms)} ms`);
});

test("the cached library functions still exist", () => {
  for (const [path, name] of [
    ["slopless/dist/shared/text/tokens.js", "wordTokens"],
    ["slopless/dist/shared/text/normalize.js", "normalizeForMatch"],
    ["textlint-rule-stop-words/out/index.js", "getRegExp"],
  ]) {
    assert.ok(readFileSync(join(here, "node_modules", path), "utf8").includes(`export function ${name}(`), name);
  }
});

test("a finding that ends at a line break belongs to its own line only", () => {
  const { d, put } = dir({ commit: { "a.txt": "It opens a brace {\nThe tool reads.\n" } });
  put({ "a.txt": "It opens a brace {\nThe tool runs.\n" });
  assert.deepEqual(edit(d, "a.txt"), silent);
  put({ "a.txt": "It opens a new brace {\nThe tool reads.\n" });
  assert.match(edit(d, "a.txt").err, /no-unmatched-pair/);
});
