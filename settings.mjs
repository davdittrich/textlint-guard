// The settings of Prose: one JSON file in the format that Prose for Thymer exports.
import { createHash } from "node:crypto";
import { accessSync, chmodSync, constants, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createStore, refusal } from "./prose/engine.js";
import { PROSE_SETTINGS as SETTINGS } from "./textlint.mjs";

const NAMES = ["general", "languages", "rules", "own", "allowed", "dismissed"];
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Writes a file in one step, so a full disk or a reader never leaves or sees half of it. A link and the mode stay. */
export function writeWhole(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  let [target, mode] = [path, 0o600];
  if (existsSync(path)) {
    target = realpathSync(path);
    accessSync(target, constants.W_OK); // a rename would also replace a read-only file
    mode = statSync(target).mode & 0o7777;
  }
  const temp = `${target}.${process.pid}.tmp`;
  try {
    writeFileSync(temp, text, { mode: 0o600 });
    chmodSync(temp, mode);
    renameSync(temp, target);
  } catch (e) {
    rmSync(temp, { force: true });
    throw e;
  }
}

const named = (error, file) => Object.assign(error, { config: file });

export function readEntries() {
  let text;
  try {
    text = SETTINGS ? readFileSync(SETTINGS, "utf8") : "{}";
  } catch (e) {
    if (e.code === "ENOENT") return {};
    throw named(e, SETTINGS);
  }
  try {
    const entries = JSON.parse(text);
    if (isObject(entries)) return entries;
  } catch {}
  throw named(new Error("not valid JSON; correct or delete the file"), SETTINGS);
}

/** A store over `entries` in memory. Throws, with the name of `file`, if an entry is damaged. */
export function storeOf(entries, file) {
  const at = (key) => key.slice(key.lastIndexOf(":") + 1);
  const store = createStore(
    {
      getItem: (key) => (Object.hasOwn(entries, at(key)) ? JSON.stringify(entries[at(key)]) : null),
      setItem: (key, value) => void (entries[at(key)] = JSON.parse(value)),
      removeItem: (key) => void delete entries[at(key)],
    },
    "file",
    (name) => {
      throw named(new Error(`"${name}" is damaged`), file);
    },
  );
  NAMES.forEach(store.get);
  return store;
}

/** Applies `change` to a fresh copy of the settings and saves them if they are valid. shortcut: no lock, so of two commands in the same moment one wins; add one if commands ever run in parallel. */
export function changeSettings(change) {
  if (!SETTINGS) throw new Error("no home folder for the settings");
  const entries = readEntries();
  const store = storeOf(entries, SETTINGS);
  const result = change(store);
  writeWhole(SETTINGS, `${JSON.stringify(JSON.parse(storeOf(entries, SETTINGS).exportAll()), null, 2)}\n`);
  return result;
}

const OPTIONS = ["language", "state", "limits", "own", "allowed"];
const own = (item, i) => {
  if (!isObject(item) || typeof item.text !== "string") throw new Error(`"own" number ${i + 1} needs a "text"`);
  const full = { regex: false, fix: "", message: "", language: "any", off: false, ...item };
  const reason = refusal(full);
  if (reason) throw new Error(`"own" number ${i + 1}: ${reason}`);
  return { ...full, id: `own.${createHash("sha1").update(`${i}:${JSON.stringify(item)}`).digest("hex").slice(0, 8)}` };
};

/** The saved settings with the `prose` options of a config over them. The options are never saved. */
export function loadSettings(options, file) {
  const saved = storeOf(readEntries(), SETTINGS);
  const entries = Object.fromEntries(NAMES.map((name) => [name, saved.get(name)]));
  if (!isObject(options)) return entries;
  try {
    const unknown = Object.keys(options).find((key) => !OPTIONS.includes(key));
    if (unknown) throw new Error(`"prose" has no option "${unknown}"; it has ${OPTIONS.join(", ")}`);
    const { language, state = {}, limits = {}, own: patterns = [], allowed = [] } = options;
    if (language !== undefined && language !== "en" && language !== "de") throw new Error('"language" must be "en" or "de"');
    if (!isObject(state) || !isObject(limits)) throw new Error('"state" and "limits" must be objects');
    if (!Array.isArray(patterns) || !Array.isArray(allowed)) throw new Error('"own" and "allowed" must be lists');
    const { rules } = entries;
    const merged = storeOf({
      ...entries,
      rules: { state: { ...rules.state, ...state }, limits: { ...rules.limits, ...limits } },
      own: [...entries.own, ...patterns.map(own)],
      allowed: [...entries.allowed, ...allowed],
    }, file);
    return { ...Object.fromEntries(NAMES.map((name) => [name, merged.get(name)])), language };
  } catch (e) {
    throw named(e, file);
  }
}
