// textlint-guard, a Claude Code PostToolUse hook: lint the prose a tool call wrote.
// stdin: hook JSON. Exit 2 + stderr: fix these. Exit 0 + additionalContext: advice only.
// Never loads repo JavaScript: repo config is parsed as JSON5, and only the known options are read.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import * as nodeModule from "node:module";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, extname, delimiter, isAbsolute, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const PROSE = new Set([".md", ".markdown", ".qmd", ".rmd", ".txt"]);
// A relative base (HOME="", or a relative XDG variable) would point into the repository being linted.
export function userDir(variable, fallback) {
  const base = [process.env[variable], join(homedir(), fallback)].find((d) => d && isAbsolute(d));
  return base && join(base, "textlint-guard");
}
const CONFIG_DIR = userDir("XDG_CONFIG_HOME", ".config");
const USER_CONFIG = CONFIG_DIR && join(CONFIG_DIR, "textlintrc.json");
export const PROSE_SETTINGS = CONFIG_DIR && join(CONFIG_DIR, "prose-settings.json");
const CACHE_DIR = userDir("XDG_CACHE_HOME", ".cache");
const MAX_BYTES = 200_000; // in one run, well inside the 120 s hook timeout
const HEADER = "textlint-guard: fix only prose you wrote; leave quoted, generated or third-party text.";

// The npm packages are one file, which only a run that needs it reads.
const libs = () => nodeModule.createRequire(import.meta.url)("./libs/index.cjs");

/** Joins lines for the output. A name or a config of a repository cannot start a line of its own in it. */
export const report = (lines) => lines.map((line) => line.replace(/[\p{Cc}\u2028\u2029]+/gu, " ")).join("\n");

// Repo-supplied files: refuse devices, pipes and huge files before reading.
function readSmall(path) {
  const s = statSync(path);
  if (!s.isFile() || s.size > 100_000) throw new Error(`${path} is not a regular file under 100 kB`);
  return readFileSync(path, "utf8");
}
// When a file was written, moved here or renamed. A move keeps mtime.
const changedAt = (path) => {
  try {
    return statSync(path).ctimeMs;
  } catch {
    return 0; // gone, or a symlink loop
  }
};

const realOr = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};
// Scratch space is not prose. macOS puts TMPDIR under /private/var/folders.
const TEMP = ["/tmp", "/private/tmp", tmpdir(), realOr(tmpdir())].filter((d) => d !== "/").map((d) => d + sep);

const isProse = (p) =>
  PROSE.has(extname(p).toLowerCase()) &&
  !/^((requirements|constraints).*|CMakeLists)\.txt$/i.test(basename(p)) &&
  !/\/(\.git|node_modules|requirements)\//.test(p) &&
  !TEMP.some((d) => p.startsWith(d));

const GIT_SAFE = ["--literal-pathspecs", "--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null"];
const run = (dir, args, env = process.env) =>
  execFileSync("git", ["-C", dir, ...GIT_SAFE, ...args], {
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 32 << 20,
  });

// status and diff run the repo's filter drivers, so blank every one. Environment keys, unlike -c,
// survive a driver name that holds "=".
const filterEnvs = new Map();
function noFilters(dir) {
  if (!filterEnvs.has(dir)) {
    let keys = "";
    try {
      keys = run(dir, ["config", "-z", "--name-only", "--get-regexp", "^filter\\..*\\.(clean|process|required)$"]);
    } catch {} // exit 1: no filter is configured
    const drivers = new Set(keys.split("\0").filter(Boolean).map((k) => k.slice(0, k.lastIndexOf("."))));
    const blank = [...drivers].flatMap((d) => [[`${d}.clean`, ""], [`${d}.process`, ""], [`${d}.required`, "false"]]);
    // A partial-clone setting would make diff fetch a missing blob through a repo-chosen command.
    const env = { ...process.env, GIT_NO_LAZY_FETCH: "1" };
    const offset = Number(env.GIT_CONFIG_COUNT ?? 0);
    blank.forEach(([key, value], i) => {
      env[`GIT_CONFIG_KEY_${offset + i}`] = key;
      env[`GIT_CONFIG_VALUE_${offset + i}`] = value;
    });
    env.GIT_CONFIG_COUNT = String(offset + blank.length);
    filterEnvs.set(dir, env);
  }
  return filterEnvs.get(dir);
}
const git = (dir, ...args) => run(dir, args, noFilters(dir));
const tryGit = (dir, ...args) => {
  try {
    return git(dir, ...args);
  } catch {
    return null;
  }
};
// The folders above `dir` that hold a .git, by name: links are not followed. Stops where git would.
function repoDirs(dir) {
  const ceilings = (process.env.GIT_CEILING_DIRECTORIES ?? "").split(delimiter);
  const found = [];
  for (let d = dir; !ceilings.includes(d); d = dirname(d)) {
    if (existsSync(join(d, ".git"))) found.push(d);
    if (d === dirname(d)) break;
  }
  return found;
}
// null means "not in a repo". A repo that git cannot read must not pass as that.
function rootOf(dir) {
  const root = tryGit(dir, "rev-parse", "--show-toplevel")?.trimEnd();
  if (!root && repoDirs(dir).length) throw new Error(`git cannot read the repository at ${dir}`);
  return root ?? null;
}

// Prose files of the cwd repo that are changed or untracked and written since `since`.
function shellTargets(cwd, since) {
  const root = rootOf(cwd);
  if (!root) return [];
  const status = tryGit(root, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames", "--ignore-submodules=all") ?? "";
  return status
    .split("\0")
    .filter((e) => e && !e.slice(0, 2).includes("D"))
    .map((e) => join(root, e.slice(3)))
    .filter((p) => isProse(p) && changedAt(p) >= since);
}

function targets(input) {
  const t = input.tool_input ?? {};
  if (t.dry_run || t.run_in_background || t.background_action) return [];
  const cwd = input.cwd ?? process.cwd();
  if (/^Bash$|ctx_shell$/.test(input.tool_name)) {
    const since = Date.now() - (input.duration_ms ?? 60_000) - 500;
    return shellTargets(resolve(cwd, t.cwd ?? "."), since);
  }
  return [t.file_path, t.path, ...(t.ops ?? []).map((o) => o.path)].filter(Boolean).map((p) => resolve(cwd, p));
}

// Line ranges changed against HEAD; null means the whole file is new.
function changedRanges(file, root) {
  if (!root || tryGit(root, "rev-parse", "--verify", "-q", "HEAD") === null) return null;
  const flags = ["--no-ext-diff", "--no-textconv", "--ignore-submodules=all", "-M", "HEAD"];
  if (tryGit(root, "ls-files", "--error-unmatch", "--", file) === null) {
    // `mv` without Git: the text of a file that is gone is not new.
    const gone = git(root, "diff", "--raw", "--no-abbrev", "--diff-filter=D", ...flags);
    return gone.includes(` ${git(root, "hash-object", "--", file).trimEnd()} `) ? [] : null;
  }
  // A rename needs both names, or the whole new file counts as added.
  const names = git(root, "diff", "--name-status", "-z", ...flags).split("\0");
  const paths = [file];
  for (let i = 0; i < names.length - 1; i += /^[RC]/.test(names[i]) ? 3 : 2) {
    if (/^[RC]/.test(names[i]) && join(root, names[i + 2]) === file) paths.unshift(join(root, names[i + 1]));
  }
  // The flags after -U0 stop repo settings from changing the hunk headers.
  const diff = git(root, "diff", "-U0", "--no-color", "--text", "--inter-hunk-context=0", ...flags, "--", ...paths);
  return [...diff.matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)]
    .map(([, start, count = "1"]) => [Number(start), Number(start) + Number(count) - 1])
    .filter(([a, b]) => b >= a);
}

function findRepoConfig(dir, root) {
  for (let d = dir; ; d = dirname(d)) {
    for (const name of [".textlintrc", ".textlintrc.json", ".textlintrc.yml", ".textlintrc.yaml"]) {
      if (existsSync(join(d, name))) return join(d, name);
    }
    if (!root || d === root || d === dirname(d)) return null;
  }
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const shortName = (name) => name.replace(/^(@[^/]+\/)?textlint-(?:filter-rule|rule|plugin)-/, "$1");
// Rules of version 0.2.0, and the groups of Prose that hold them now.
const NOW = {
  "max-comma": "length",
  "no-empty-section": "sections",
  "@textlint-rule/no-unmatched-pair": "pairs",
  terminology: "terms",
  "stop-words": "weak, cliche and wordy",
  rousseau: "weak, wordy and passive",
  "write-good": "weak, wordy, cliche and passive",
  "preset-slopless": "machine, cliche, usage and wordy",
};
const DEFAULTS = { prose: true, comments: false, hook: {}, proseIn: [], unused: [] };

// The later config wins. `true` keeps the options of the earlier one.
const merge = (old, value) => {
  if (value === undefined || (value === true && isObject(old))) return old;
  return isObject(old) && isObject(value) ? { ...old, ...value } : value;
};
const section = (v) => {
  const entries = Array.isArray(v) ? v.map((name) => [String(name), true]) : Object.entries(isObject(v) ? v : {});
  return new Map(entries.map(([name, value]) => [shortName(name), value]));
};

function overlay(base, file) {
  try {
    if (/\.ya?ml$/.test(file)) throw new Error("YAML config is not supported; use JSON");
    const text = readSmall(file);
    let over;
    try {
      over = libs().parseJson5(text);
    } catch {}
    // No parser message: it quotes the file, which a symlink may point anywhere.
    if (!isObject(over)) throw new Error("not valid JSON (YAML is not supported)");
    const [rules, filters] = [section(over.rules), section(over.filters)];
    const { advisory, report: scope = "changed", ...others } = over.hook ?? {};
    if (advisory !== undefined && !(Array.isArray(advisory) && advisory.every((n) => typeof n === "string"))) {
      throw new Error("hook.advisory must be a list of rule names");
    }
    if (scope !== "changed" && scope !== "all") throw new Error('hook.report must be "changed" or "all"');
    const [prose, comments] = [rules.get("prose"), filters.get("comments")];
    const keys = (v) => (isObject(v) ? Object.keys(v) : []);
    const besides = (names, ...known) => [...names].filter((name) => !known.includes(name));
    const unused = {
      file,
      found: [
        ...besides(Object.keys(over), "rules", "filters", "hook", "plugins", "$schema"),
        ...besides(rules.keys(), "prose"), ...besides(filters.keys(), "comments"), ...keys(comments), ...keys(others),
      ],
      // The engine knows these names.
      advisory: advisory?.map(shortName) ?? [], state: keys(prose?.state), limits: keys(prose?.limits),
    };
    return {
      prose: merge(base.prose, prose),
      comments: comments ?? base.comments,
      hook: { ...base.hook, ...over.hook, ...(advisory && { advisory: advisory.map(shortName) }) },
      proseIn: isObject(prose) ? [...base.proseIn, file] : base.proseIn,
      unused: [...base.unused, unused],
    };
  } catch (e) {
    e.config = file;
    throw e;
  }
}

// The defaults, then the user's file, then the repo's.
const loadConfig = (repoFile) => [existsSync(USER_CONFIG) && USER_CONFIG, repoFile].filter(Boolean).reduce(overlay, DEFAULTS);

/** Says which names have no effect. A name comes from a file that may be anybody's, so its length and signs are limited. */
function unusedNote(file, found) {
  const shown = [...new Set(found)].slice(0, 5).map((name) => `"${name.replace(/[^\w@/.-]/g, "").slice(0, 60)}"${Object.hasOwn(NOW, name) ? ` (now in the ${NOW[name]} rules of prose)` : ""}`);
  const more = new Set(found).size - shown.length;
  return `textlint-guard: ${file} names ${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}, which has no effect. Correct or remove it. The place for rules and groups is "prose": { "state": { "<group>": true or false } }.`;
}

// Git matches the patterns, so the file has the syntax of .gitignore.
function ignores(root, file) {
  const list = join(root, ".textlintignore");
  if (!existsSync(list)) return false;
  readSmall(list); // only its checks
  return git(root, "ls-files", "-z", "--cached", "--others", "--ignored", `--exclude-from=${list}`, "--", file) !== "";
}

// Whether the user turned all checks off. A damaged file is reported by loadSettings.
export function isOff() {
  try {
    return JSON.parse(readFileSync(PROSE_SETTINGS, "utf8")).general.checking === false;
  } catch {
    return false;
  }
}

// The prose files among `paths`, by their real path, and a note for each one that must not be read.
export function admit(paths) {
  const files = new Set();
  const notes = [];
  for (const p of paths) {
    if (!existsSync(p)) continue;
    const real = realpathSync(p);
    if (!isProse(real) || !statSync(real).isFile()) continue;
    // A repo must not point the linter, and so the agent, at a file outside itself.
    if (repoDirs(dirname(p)).some((repo) => !real.startsWith(realpathSync(repo) + sep))) {
      notes.push(`textlint-guard skipped (link leaves the repository): ${p}`);
    } else files.add(real);
  }
  return { files, notes };
}

// The findings of admitted files. all: also those on unchanged lines. picks: see createProse.
export async function checkFiles(files, { all = false, picks } = {}) {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 13)) throw new Error(`Node 22.13 or later is needed, found ${process.versions.node}`);
  const blocking = [];
  const advisory = [];
  const notes = [];
  const languages = new Map(); // null: undecided
  // Keeps V8's compiled code; only runs that lint pay for it.
  if (CACHE_DIR) nodeModule.enableCompileCache(CACHE_DIR);
  // It loads while Git runs and this thread reads the config.
  let thread = files.size ? (await import("./prose-worker.mjs")).startWorker(CACHE_DIR) : null;
  const first = thread;
  const sessions = new Map();
  let engine;
  // null: its settings are damaged, which is one finding for all files.
  const sessionFor = async (options, repoFile, from) => {
    if (!sessions.has(repoFile)) {
      sessions.set(repoFile, null);
      try {
        engine ??= Object.assign({}, ...(await Promise.all([import("./prose.mjs"), import("./settings.mjs")])));
        sessions.set(repoFile, engine.createProse(engine.loadSettings(options, from.join(" or ")), thread));
        thread = null;
      } catch (e) {
        blocking.push({ rule: "hook", line: `${e.config ?? "prose"}: ${e.message}` });
      }
    }
    return sessions.get(repoFile);
  };
  let bytes = 0;

  for (const file of files) {
    let repoFile;
    try {
      const root = rootOf(dirname(file));
      repoFile = findRepoConfig(dirname(file), root);
      const config = loadConfig(repoFile);
      const ranges = all || config.hook.report === "all" ? undefined : (changedRanges(file, root) ?? undefined);
      if (ranges?.length === 0) continue;
      if (config.prose === false) {
        notes.push(`textlint-guard: "prose" is off in ${repoFile ?? USER_CONFIG}; not checked: ${file}`);
        continue;
      }
      if (root && ignores(root, file)) {
        notes.push(`textlint-guard skipped by .textlintignore: ${file}`);
        continue;
      }
      const size = statSync(file).size;
      if (bytes + size > MAX_BYTES) {
        notes.push(`textlint-guard skipped (over ${MAX_BYTES / 1000} kB per run): ${file}`);
        continue;
      }
      bytes += size;
      const isFirst = !sessions.has(repoFile);
      const session = await sessionFor(config.prose, repoFile, config.proseIn);
      if (!session) continue;
      const text = readFileSync(file, "utf8").replace(/^\ufeff/, "");
      if (isFirst) {
        session.warm(file, text);
        for (const names of config.unused) {
          const without = [...names.found, ...engine.unknownNames(names)];
          if (without.length) notes.push(unusedNote(names.file, without));
        }
      }
      const { findings, unknown, language } = await session.check({ text, file, changed: ranges, comments: Boolean(config.comments), picks });
      if (unknown.length) notes.push(unusedNote(file, unknown));
      languages.set(file, language);
      for (const f of findings) {
        const at = `${f.line}:${f.column}`;
        const advice = !f.clear || engine.names(config.hook.advisory ?? [], f.finding);
        (advice ? advisory : blocking).push({ rule: f.finding.ruleId, file, at, prose: f, line: `${file}:${at} prose: ${f.message.split("\n")[0]}` });
      }
    } catch (e) {
      blocking.push({ rule: "hook", line: `${e.config ?? repoFile ?? file}: ${e.message}` });
    }
  }

  first?.terminate();
  for (const session of sessions.values()) {
    session?.stop();
    notes.push(...(session?.notes ?? []));
  }
  return { blocking, advisory, notes: [...new Set(notes)], languages };
}

async function main() {
  const input = JSON.parse(readFileSync(0, "utf8"));
  if (isOff()) return;
  const { files, notes: skipped } = admit(targets(input));
  const { blocking, advisory, notes } = files.size ? await checkFiles(files) : { blocking: [], advisory: [], notes: [] };
  notes.unshift(...skipped);

  const advice = [];
  if (advisory.length) {
    const counts = Object.entries(Object.groupBy(advisory, (f) => f.rule)).map(([rule, found]) => `${rule} ${found.length}`);
    advice.push(
      `textlint-guard advice (no fix required): ${counts.join(", ")}`,
      ...advisory.slice(0, 10).map((f) => f.line),
    );
  }
  if (blocking.length) {
    process.stderr.write(`${report([HEADER, ...blocking.map((f) => f.line), ...advice, ...notes])}\n`);
    process.exitCode = 2;
  } else if (advice.length || notes.length) {
    const additionalContext = report([...advice, ...notes]);
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: input.hook_event_name ?? "PostToolUse", additionalContext } }));
  }
}

if (process.argv[1] && realOr(process.argv[1]) === realOr(fileURLToPath(import.meta.url))) {
  main().catch((e) => {
    process.stderr.write(`${report([`textlint-guard failed: ${e.message}`])}\n`);
    process.exitCode = 2;
  });
}
