// textlint-guard, a Claude Code PostToolUse hook: lint the prose a tool call wrote.
// stdin: hook JSON. Exit 2 + stderr: fix these. Exit 0 + additionalContext: advice only.
// Never loads repo JavaScript: repo config is parsed as JSON5 and may only name installed rules.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, extname, delimiter, isAbsolute, join, resolve, sep } from "node:path";

const INSTALL = import.meta.dirname;
const PROSE = new Set([".md", ".markdown", ".qmd", ".rmd", ".txt"]);
const ADVISORY = ["rousseau", "write-good"]; // default of hook.advisory
const XDG = process.env.XDG_CONFIG_HOME ?? "";
const USER_CONFIG = join(isAbsolute(XDG) ? XDG : join(homedir(), ".config"), "textlint-guard", "textlintrc.json");
// Repo configs may also name these, which ship with textlint.
const EXTRA = { rules: [], filters: ["comments"], plugins: ["@textlint/text"] };
const MAX_BYTES = 200_000; // ~25 s of linting: 28 kB takes 3.6 s
const HEADER = "textlint: fix only prose you wrote; leave quoted, generated or third-party text.";

// Repo-supplied files: refuse devices, pipes and huge files before reading.
function readSmall(path) {
  const s = statSync(path);
  if (!s.isFile() || s.size > 100_000) throw new Error(`${path} is not a regular file under 100 kB`);
  return readFileSync(path, "utf8");
}
const mtime = (path) => {
  try {
    return statSync(path).mtimeMs;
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
  !/^(requirements|constraints).*\.txt$/i.test(basename(p)) &&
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
    .filter((p) => isProse(p) && mtime(p) >= since);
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
  if (tryGit(root, "ls-files", "--error-unmatch", "--", file) === null) return null;
  const flags = ["--no-ext-diff", "--no-textconv", "--ignore-submodules=all", "-M", "HEAD"];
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
const asObject = (v) => (Array.isArray(v) ? Object.fromEntries(v.map((name) => [name, true])) : (v ?? {}));

const shortName = (name) => name.replace(/^(@[^/]+\/)?textlint-(?:filter-rule|rule|plugin)-/, "$1");
// terminology `terms` and stop-words `words` read a file when given a string.
const readsFile = (v) =>
  isObject(v) && Object.entries(v).some(([k, o]) => ((k === "terms" || k === "words") && typeof o === "string") || readsFile(o));

// The later config wins per rule. `true` keeps the earlier options; `extensions` lists are combined.
// A repo config (`allowed` set) may name only those, and may not make a rule read a file.
function mergeSection(base, over, shipped, allowed) {
  const out = { ...asObject(base) };
  for (const [given, value] of Object.entries(asObject(over))) {
    const name = shortName(given);
    if (allowed) {
      if (/^[/.]|\.\./.test(given)) throw new Error(`path-like name "${given}" is not allowed`);
      if (!allowed.has(name)) throw new Error(`"${given}" is not a shipped rule, filter or plugin`);
      if (readsFile(value)) throw new Error(`"terms" and "words" must be a list in a repo config (${given})`);
    }
    if (value === true) {
      if (!isObject(out[name])) out[name] = asObject(shipped)[name] ?? true;
    } else if (isObject(value) && isObject(out[name])) {
      const merged = { ...out[name], ...value };
      if (value.extensions) merged.extensions = [...new Set([...(out[name].extensions ?? []), ...value.extensions])];
      out[name] = merged;
    } else out[name] = value;
  }
  return out;
}

async function overlay(base, file, shipped, restricted) {
  try {
    if (/\.ya?ml$/.test(file)) throw new Error("YAML config is not supported; use JSON");
    const { default: JSON5 } = await import("json5");
    const text = readSmall(file);
    let over;
    try {
      over = JSON5.parse(text);
    } catch {
      // No parser message: it quotes the file, which a symlink may point anywhere.
      throw new Error("not valid JSON (YAML is not supported)");
    }
    const config = { hook: { ...base.hook, ...over.hook } };
    const { advisory } = config.hook;
    if (advisory !== undefined && !(Array.isArray(advisory) && advisory.every((n) => typeof n === "string"))) {
      throw new Error("hook.advisory must be a list of rule names");
    }
    for (const key of ["rules", "filters", "plugins"]) {
      const allowed = restricted && new Set([...Object.keys(asObject(shipped[key])), ...EXTRA[key]]);
      config[key] = mergeSection(base[key], over[key], shipped[key], allowed);
    }
    return config;
  } catch (e) {
    e.config = file;
    throw e;
  }
}

// Shipped default, then the user's file, then the repo's.
async function loadConfig(repoFile) {
  const shipped = JSON.parse(readFileSync(join(INSTALL, "textlintrc.json"), "utf8"));
  let config = shipped;
  if (existsSync(USER_CONFIG)) config = await overlay(config, USER_CONFIG, shipped, false);
  if (repoFile) config = await overlay(config, repoFile, shipped, true);
  return config;
}

const advises = (ruleId, list) =>
  list.map(shortName).some((n) => ruleId === n || ruleId.startsWith(`${n.replace(/^preset-/, "")}/`));

async function loadDescriptor(config) {
  const { loadTextlintrc } = await import("textlint");
  const temp = mkdtempSync(join(tmpdir(), "textlint-hook-"));
  try {
    const { hook, ...textlintrc } = config;
    const configFilePath = join(temp, ".textlintrc.json");
    writeFileSync(configFilePath, JSON.stringify(textlintrc));
    // No node_modulesDir: with it, config-loader fails to load any rule. Modules resolve from the install.
    const descriptor = await loadTextlintrc({ configFilePath });
    // textlint returns an empty rule set, not an error, when any module fails to load.
    if (descriptor.rule.allDescriptors.length === 0) {
      throw new Error(`textlint could not load the config: a rule, filter or plugin is not installed in ${INSTALL}`);
    }
    return descriptor;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

async function main() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 13)) throw new Error(`Node 22.13 or later is needed, found ${process.versions.node}`);
  const input = JSON.parse(readFileSync(0, "utf8"));
  const blocking = [];
  const advisory = [];
  const notes = [];
  const files = new Set();
  for (const p of targets(input)) {
    if (!existsSync(p)) continue;
    const real = realpathSync(p);
    if (!isProse(real) || !statSync(real).isFile()) continue;
    // A repo must not point the linter, and so the agent, at a file outside itself.
    if (repoDirs(dirname(p)).some((repo) => !real.startsWith(realpathSync(repo) + sep))) {
      notes.push(`textlint skipped (link leaves the repository): ${p}`);
    } else files.add(real);
  }
  const descriptors = new Map();
  let bytes = 0;

  for (const file of files) {
    let repoFile;
    try {
      const root = rootOf(dirname(file));
      repoFile = findRepoConfig(dirname(file), root);
      const config = await loadConfig(repoFile);
      const ranges = config.hook?.report === "all" ? null : changedRanges(file, root);
      if (ranges?.length === 0) continue;
      if (Object.values(config.rules).every((v) => v === false)) {
        notes.push(`textlint: every rule is off in ${repoFile ?? USER_CONFIG}; not linted: ${file}`);
        continue;
      }
      if (!descriptors.has(repoFile)) descriptors.set(repoFile, await loadDescriptor(config));
      const { createLinter } = await import("textlint");
      const ignore = root && join(root, ".textlintignore");
      const ignoreFilePath = ignore && existsSync(ignore) ? ignore : undefined;
      if (ignoreFilePath) readSmall(ignoreFilePath);
      const linter = createLinter({ descriptor: descriptors.get(repoFile) });
      // lintText does not apply the ignore file. The public scanFilePath reads "[id].md" as a
      // pattern and misses it, so use the internal search with the path escaped (version pinned).
      if (ignoreFilePath) {
        const { searchFiles } = await import("./node_modules/textlint/lib/src/util/find-util.js");
        const found = await searchFiles([file.replace(/[*?()[\]{}]/g, "[$&]")], { cwd: root, ignoreFilePath });
        if (found.ok && found.items.length === 0) {
          notes.push(`textlint skipped by .textlintignore: ${file}`);
          continue;
        }
      }
      const size = statSync(file).size;
      if (bytes + size > MAX_BYTES) {
        notes.push(`textlint skipped (over ${MAX_BYTES / 1000} kB per run): ${file}`);
        continue;
      }
      bytes += size;
      // The markdown plugin matches extensions case-sensitively.
      const ext = extname(file).toLowerCase();
      const lintAs = file.slice(0, -ext.length) + (ext === ".rmd" ? ".Rmd" : ext);
      const { messages } = await linter.lintText(readFileSync(file, "utf8"), lintAs);
      for (const m of messages) {
        const { start, end } = m.loc;
        if (ranges && !ranges.some(([a, b]) => start.line <= b && end.line >= a)) continue;
        const text = m.message.split("\n")[0];
        (advises(m.ruleId, config.hook?.advisory ?? ADVISORY) ? advisory : blocking).push({
          rule: m.ruleId,
          line: `${file}:${m.line}:${m.column} ${m.ruleId}: ${text}`,
        });
      }
    } catch (e) {
      const message =
        e.code === "ERR_MODULE_NOT_FOUND" ? `dependencies are missing: run "npm ci --ignore-scripts" in ${INSTALL}` : e.message;
      blocking.push({ rule: "hook", line: `${e.config ?? repoFile ?? file}: ${message}` });
    }
  }

  const advice = [];
  if (advisory.length) {
    const counts = Object.entries(Object.groupBy(advisory, (f) => f.rule)).map(([rule, found]) => `${rule} ${found.length}`);
    advice.push(
      `textlint advice (no fix required): ${counts.join(", ")}`,
      ...advisory.slice(0, 10).map((f) => f.line),
    );
  }
  if (blocking.length) {
    process.stderr.write([HEADER, ...blocking.map((f) => f.line), ...advice, ...notes].join("\n") + "\n");
    process.exitCode = 2;
  } else if (advice.length || notes.length) {
    const additionalContext = [...advice, ...notes].join("\n");
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: input.hook_event_name ?? "PostToolUse", additionalContext } }));
  }
}

main().catch((e) => {
  process.stderr.write(`textlint hook failed: ${e.message}\n`);
  process.exitCode = 2;
});
