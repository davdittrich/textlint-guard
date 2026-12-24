// The commands of /textlint-guard:prose: node cli.mjs <command> ...
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { isLimit, isList, LIMITS, refusal } from "./prose/engine.js";
import { createProse, GROUPS } from "./prose.mjs";
import { changeSettings, loadSettings, readEntries, storeOf, writeWhole } from "./settings.mjs";
import { admit, checkFiles, isOff, PROSE_SETTINGS as SETTINGS, report, userDir } from "./textlint.mjs";

const STATE_DIR = userDir("XDG_STATE_HOME", ".local/state");
const UNDO = STATE_DIR && join(STATE_DIR, "undo.json");
const KEPT = 20;
const AROUND = 20; // characters beside a fix, which tell its place later
const fail = (message) => {
  throw new Error(message);
};
const say = (...lines) => console.log(report(lines));

/** Checks files that the user named, also their unchanged lines. */
async function find(names, picks) {
  if (!names.length) fail("name a file");
  if (isOff()) fail('checking is off; "on" turns it on');
  const { files, notes } = admit(names.map((name) => resolve(name)));
  const result = await checkFiles(files, { all: true, picks });
  if (!files.size && !notes.length) notes.push("no prose file to check: it does not exist, or the hook skips it");
  return { ...result, files, notes: [...notes, ...result.notes] };
}
/** The findings of Prose for a command that acts on them, which must not act on half of them. */
async function findAll(names, picks) {
  const { blocking, advisory, notes } = await find(names, picks);
  const broken = blocking.filter((f) => f.rule === "hook");
  if (broken.length) fail(broken.map((f) => f.line).join("; "));
  return { found: [...blocking, ...advisory], notes };
}
const show = ({ blocking, advisory, notes, languages }) =>
  say(
    `${blocking.length} to fix, ${advisory.length} advice`,
    ...blocking.map((f) => `fix     ${f.line}`),
    ...advisory.map((f) => `advice  ${f.line}`),
    ...[...languages].filter(([, l]) => l === null).map(([file]) => `language undecided, so only the rules for all languages ran; "language <file> en|de" sets it: ${file}`),
    ...notes,
  );

/** "a.md:3:7" as file and place. */
function placeOf(text = "") {
  const [, name, at] = /^(.+):(\d+:\d+)$/.exec(text) ?? fail("name a place, such as a.md:3:7");
  return { name, at };
}

// Undo entries: the places of one `fix`, each with the text before and after.
function readUndo() {
  try {
    return JSON.parse(readFileSync(UNDO, "utf8"));
  } catch (e) {
    return e.code === "ENOENT" ? [] : fail(`${UNDO}: ${e.message}`);
  }
}
const saveUndo = (list) => writeWhole(UNDO ?? fail("no home folder for the undo list"), JSON.stringify(list.slice(-KEPT)));

/** The text of a file, or an error if writing it back would change other bytes. */
function readExact(file) {
  const bytes = readFileSync(file);
  const text = bytes.toString("utf8");
  return Buffer.from(text).equals(bytes) ? text : fail(`${file} is not valid UTF-8`);
}

async function fix(names, { rule, at, with: choice }) {
  if (at && names.length !== 1) fail("--at needs one file");
  if (choice !== undefined && !at) fail("--with needs --at");
  const files = [...admit(names.map((name) => resolve(name))).files];
  const before = new Map(files.map((file) => [file, readExact(file)]));
  // The checker reads the text without a byte order mark, so its places start after it.
  const start = (text) => Number(text.startsWith("\ufeff"));
  const picks = ({ finding, clear, replacements, range }) => {
    if (rule && rule !== finding.ruleId && rule !== finding.categoryId) return null;
    if (!at) return clear ? replacements[0] : null;
    const text = before.get(finding.recordId);
    const head = text.slice(start(text), start(text) + range[0]).split("\n");
    if (at !== `${head.length}:${head.at(-1).length + 1}`) return null;
    if (choice !== undefined) return replacements.includes(choice) ? choice : null;
    return clear ? replacements[0] : null;
  };
  const { found, notes } = await findAll(names, picks);
  let fixed = 0;
  for (const file of files) {
    const text = before.get(file);
    const edits = found.filter((f) => f.file === file && f.prose.edit).map((f) => f.prose.edit).sort((a, b) => a.range[0] - b.range[0]);
    if (!edits.length) continue;
    let [next, from] = ["", 0];
    const places = edits.map(({ range, text: put }) => {
      const [a, b] = range.map((n) => n + start(text));
      next += text.slice(from, a);
      const at = next.length;
      next += put;
      from = b;
      return { at, before: text.slice(a, b), after: put };
    });
    next += text.slice(from);
    const undo = readUndo();
    saveUndo([...undo, { file, places, text: next }]); // first the way back
    try {
      if (readExact(file) !== text) fail(`${file} changed during the check; nothing was written there`);
      writeWhole(file, next);
    } catch (e) {
      saveUndo(undo);
      throw e;
    }
    fixed += edits.length;
  }
  const rest = found.filter((f) => f.prose.clear && !f.prose.edit && (!rule || [f.prose.finding.ruleId, f.prose.finding.categoryId].includes(rule))).length;
  if (at && !fixed) notes.push(`no fix for ${at}: there is no finding, it has a choice (use --with), or markup stands inside it`);
  say(`${fixed} fixed${at ? "" : `, ${rest} left`}`, ...(!at && rest && fixed ? ["Fixes that touch each other need a second run. Others cross markup or a line break."] : []), ...notes);
}

/** Puts the old text back where the new one still stands between the same words. */
function revert() {
  const list = readUndo();
  // One file that is gone or damaged must not block the others. It can come back, so its fix stays.
  const place = list.findLastIndex(({ file }) => {
    try {
      readExact(file);
      return true;
    } catch {
      return false;
    }
  });
  const passed = [...new Set(list.slice(place + 1).map(({ file }) => file))].join(", ");
  if (place < 0) fail(`nothing to revert${passed && `; cannot be read: ${passed}`}`);
  const [last] = list.splice(place, 1);
  const now = readExact(last.file);
  const once = (text, words) => text.includes(words) && text.indexOf(words) === text.lastIndexOf(words);
  const found = last.places.flatMap(({ at, before, after }) => {
    if (now === last.text) return { at, before, after };
    // Words that stood twice after the fix do not tell which place is meant.
    const from = Math.max(0, at - AROUND);
    const words = last.text.slice(from, at + after.length + AROUND);
    return once(last.text, words) && once(now, words) ? { at: now.indexOf(words) + at - from, before, after } : [];
  });
  let text = now;
  for (const { at, before, after } of found.sort((a, b) => b.at - a.at)) text = text.slice(0, at) + before + text.slice(at + after.length);
  const done = found.length;
  if (done) writeWhole(last.file, text);
  saveUndo(list);
  say(`${done} reverted, ${last.places.length - done} skipped: ${last.file}`, ...(passed ? [`passed over, cannot be read: ${passed}`] : []));
}

const set = (name, change) => changeSettings((store) => void store.set(name, change));
const oneOf = (value, ...values) => (values.includes(value) ? value : fail(`use one of: ${values.join(", ")}`));
const general = (change) => set("general", (old) => ({ ...old, ...change }));
/** An absent state is as delivered. */
const setState = (id, on) =>
  set("rules", ({ state: { [id]: _, ...others }, ...more }) => ({ ...more, state: on === undefined ? others : { ...others, [id]: on } }));

async function allRules() {
  const prose = createProse(loadSettings());
  try {
    const rules = await prose.rules();
    return rules.length ? rules : fail("the rules did not load");
  } finally {
    prose.stop();
  }
}

function pattern([command, ...words], { regex, fix: put, message, language }) {
  const own = storeOf(readEntries(), SETTINGS).get("own");
  const known = (id) => own.find((o) => o.id === id) ?? fail(`no pattern "${id}"; "settings" lists them`);
  if (command === "remove") {
    known(words[0]);
    return set("own", (old) => old.filter((o) => o.id !== words[0]));
  }
  if (command === "on" || command === "off") {
    known(words[0]);
    return set("own", (old) => old.map((o) => (o.id === words[0] ? { ...o, off: command === "off" } : o)));
  }
  oneOf(command, "add", "edit", "remove", "on", "off");
  const old = command === "edit" ? known(words.shift()) : { id: `own.${randomBytes(4).toString("hex")}`, regex: false, fix: "", message: "", language: "any", off: false };
  const given = Object.fromEntries(Object.entries({ regex, fix: put, message, language, text: words.join(" ") || undefined }).filter(([, value]) => value !== undefined));
  const item = { text: "", ...old, ...given };
  const reason = refusal(item);
  if (reason) fail(reason);
  set("own", (list) => (command === "edit" ? list.map((o) => (o.id === item.id ? item : o)) : [...list, item]));
  say(item.id);
}

const COMMANDS = {
  check: async (names) => show(await find(names)),
  fix,
  revert,
  on: () => general({ checking: true }),
  off: () => general({ checking: false }),
  undecided: ([value]) => general({ undecided: oneOf(value, "ask", "en", "de") }),
  languagetool: ([value]) => general({ languageTool: oneOf(value, "auto", "on", "off") }),
  group([id, value]) {
    if (!Object.hasOwn(GROUPS, id ?? "")) fail(`use one of: ${Object.keys(GROUPS).join(", ")}`);
    setState(id, { off: false, all: true, recommended: undefined }[oneOf(value, "off", "recommended", "all")]);
  },
  async rule([id, value]) {
    const on = { on: true, off: false, recommended: undefined }[oneOf(value, "on", "off", "recommended")];
    if (!(await allRules()).some((rule) => rule.id === id)) fail(`no rule "${id}"; "rules <text>" searches them`);
    setState(id, on);
  },
  limit([name, ...words]) {
    if (!Object.hasOwn(LIMITS, name ?? "")) fail(`use one of: ${Object.keys(LIMITS).join(", ")}`);
    const text = words.join(" ");
    if (!text) fail('give a value, or "recommended"');
    const value = isList(name) ? text.split(",").map((s) => s.trim()).filter(Boolean) : Number(text);
    if (text !== "recommended" && !isLimit(name, value)) fail(`"${text}" is no value for ${name}`);
    set("rules", ({ limits: { [name]: _, ...others } = {}, ...more }) => ({ ...more, limits: text === "recommended" ? others : { ...others, [name]: value } }));
  },
  language([name, value]) {
    oneOf(value, "en", "de", "auto");
    const [file] = admit([resolve(name)]).files;
    if (!file) fail(`${name} is no prose file`);
    set("languages", ({ [file]: _, ...others }) => (value === "auto" ? others : { ...others, [file]: value }));
  },
  async ignore([place]) {
    const { name, at } = placeOf(place);
    const { found } = await findAll([name]);
    const keys = found.filter((f) => f.at === at).map((f) => f.prose.key);
    if (!keys.length) fail(`no finding of Prose at ${place}`);
    set("dismissed", (old) => [...old.filter((key) => !keys.includes(key)), ...keys]);
  },
  unignore: () => set("dismissed", () => []),
  allow: (words) => set("allowed", (old) => [...new Set([...old, words.join(" ") || fail("name a word")])]),
  disallow: (words) => set("allowed", (old) => (old.includes(words.join(" ")) ? old.filter((w) => w !== words.join(" ")) : fail(`"${words.join(" ")}" is not allowed now`))),
  pattern,
  async rules(words) {
    const rules = await allRules();
    const text = words.join(" ").toLowerCase();
    if (!text) {
      const state = loadSettings().rules.state;
      return say(...Object.entries(GROUPS).filter(([id]) => id !== "own").map(([id, title]) => {
        const all = rules.filter((r) => r.group === id);
        const kind = { true: "all", false: "off" }[state[id]] ?? "recommended";
        return `${id}: ${title}, ${kind}, ${all.filter((r) => r.on).length} of ${all.length} rules on`;
      }));
    }
    const hits = rules.filter((r) => [r.id, r.group, r.title, r.message ?? ""].some((s) => s.toLowerCase().includes(text)));
    say(`${hits.length} rules`, ...hits.slice(0, 50).map((r) => `${r.on ? "on " : "off"} ${r.group} ${r.id}: ${r.title}`));
  },
  settings() {
    const { general: g, rules, own, allowed, languages, dismissed } = loadSettings();
    const limits = Object.entries(LIMITS).map(([name, { label, first }]) => `limit ${name} = ${rules.limits?.[name] ?? first}: ${label}`);
    say(
      `file: ${SETTINGS}`,
      `checking ${g.checking ? "on" : "off"}, undecided ${g.undecided}, languagetool ${g.languageTool}, ${dismissed.length} ignored findings`,
      ...Object.entries(rules.state).map(([id, on]) => `${Object.hasOwn(GROUPS, id) ? "group" : "rule"} ${id}: ${Object.hasOwn(GROUPS, id) && on ? "all" : on ? "on" : "off"}`),
      ...limits,
      ...own.map((o) => `pattern ${o.id} ${o.off ? "off" : "on"} ${o.language} ${o.regex ? "expression" : "phrase"} "${o.text}"${o.fix && ` -> "${o.fix}"`}`),
      ...allowed.map((word) => `allowed "${word}"`),
      ...Object.entries(languages).map(([file, language]) => `language ${language} ${file}`),
    );
  },
  export([name]) {
    writeFileSync(resolve(name ?? fail("name a new file")), storeOf(readEntries(), SETTINGS).exportAll(), { flag: "wx" });
  },
  import([name]) {
    const text = readFileSync(resolve(name ?? fail("name a file")), "utf8");
    changeSettings((store) => {
      const { error } = store.importAll(text);
      if (error) fail(`nothing imported${error.name ? `, "${error.name}"` : ""}: ${error.text}`);
    });
  },
};

try {
  const { values, positionals: [command, ...words] } = parseArgs({
    allowPositionals: true,
    options: Object.fromEntries([...["rule", "at", "with", "fix", "message", "language"].map((name) => [name, { type: "string" }]), ["regex", { type: "boolean" }]]),
  });
  if (!Object.hasOwn(COMMANDS, command ?? "")) fail(`use one of: ${Object.keys(COMMANDS).join(", ")}`);
  await COMMANDS[command](words, values);
} catch (e) {
  console.error(report([`prose: ${e.config ? `${e.config}: ` : ""}${e.message}`]));
  process.exitCode = 1;
}
