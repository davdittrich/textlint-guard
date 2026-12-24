// Builds prose/ from a commit of thymer-textlint, and libs/ from npm packages: node vendor/build.mjs <checkout> <commit>
// The checkout and this folder need their node_modules (npm ci), in the locked versions. The plugin
// itself has no lockfile, or Claude Code would install all of this for each user.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

const [checkout, commit] = [resolve(process.argv[2]), process.argv[3]];
const git = (...args) => execFileSync("git", ["-C", checkout, ...args], { maxBuffer: 1 << 28 });
const sha = String(git("rev-parse", "--verify", `${commit}^{commit}`)).trim();
const root = join(import.meta.dirname, "..");
const out = join(root, "prose");
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const temp = mkdtempSync(join(tmpdir(), "textlint-guard-vendor-"));
try {
  execFileSync("tar", ["-x", "-C", temp], { input: git("archive", sha) });
  const [locked, installed] = [join(temp, "package-lock.json"), join(checkout, "node_modules/.package-lock.json")].map((p) => json(p).packages);
  for (const name of ["node_modules/esbuild", "node_modules/thymer-languagetool"]) {
    if (locked[name].resolved !== installed[name]?.resolved) throw new Error(`${name} is not the locked version: run npm ci in ${checkout}`);
  }
  const own = json(join(import.meta.dirname, "package-lock.json")).packages;
  symlinkSync(join(checkout, "node_modules"), join(temp, "node_modules"));
  const { buildSync } = createRequire(join(checkout, "package.json"))("esbuild");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out);
  const bundle = (outfile, input) =>
    buildSync({ absWorkingDir: temp, preserveSymlinks: true, bundle: true, format: "esm", charset: "utf8", outfile: join(out, outfile), ...input });
  bundle("worker.js", { entryPoints: ["src/worker.js"] });
  bundle("engine.js", {
    stdin: {
      resolveDir: temp,
      contents: `
        export { createChecker, dismissalKey, hasFix } from "./src/checker.js";
        export { createWorkerClient } from "./src/worker-client.js";
        export { createStore } from "./src/store.js";
        export { LIMITS, isLimit, isList } from "./src/limits.js";
        export { refusal } from "./src/own.js";
        export { detect } from "./src/language.js";`,
    },
  });
  // As the build of thymer-textlint: the sources of a rule are not needed to run it. One rule per line.
  const write = (name, rules) => writeFileSync(join(out, `${name}.json`), `[\n${rules.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
  // Thymer delivers the rules for machine-written text off. Here a machine writes the text, so they are on.
  for (const name of ["any", "en", "de"]) {
    const rules = json(join(temp, `rules/built/${name}.json`)).map(({ from, ...rule }) => ({ ...rule, on: rule.on || rule.group === "machine" }));
    if (name === "any") write(name, rules);
    else {
      // Most runs need only the rules that are on. The others keep their place, because the order counts.
      write(name, rules.filter((r) => r.on));
      write(`${name}.off`, rules.map((r) => (r.on ? null : r)));
    }
  }
  writeFileSync(join(out, "groups.json"), `${JSON.stringify(json(join(temp, "rules/decisions.json")).groups, null, 2)}\n`);
  for (const name of ["LICENSE", "NOTICE.md"]) copyFileSync(join(temp, name), join(out, name));
  writeLibs(buildSync, own);
  writeFileSync(join(out, "SOURCE"), `https://github.com/davdittrich/thymer-textlint ${sha}\nvendor/build.mjs turns the rules of the group "machine" on.\n`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}

/** One file with the npm packages that the hook needs. Each one is evaluated at its first call. */
function writeLibs(buildSync, locked) {
  const libs = join(root, "libs");
  rmSync(libs, { recursive: true, force: true });
  mkdirSync(libs);
  const { metafile } = buildSync({
    absWorkingDir: import.meta.dirname,
    stdin: {
      resolveDir: import.meta.dirname,
      contents: `
        exports.parseMarkdown = (text) => require("@textlint/markdown-to-ast").parse(text);
        exports.parseJson5 = (text) => require("json5").parse(text);`,
    },
    bundle: true, format: "cjs", platform: "node", target: "node22", charset: "utf8", metafile: true, outfile: join(libs, "index.cjs"),
  });
  const packages = new Set(Object.keys(metafile.inputs).flatMap((path) => /^.*node_modules\/(?:@[^/]+\/)?[^/]+/.exec(path)?.[0] ?? []));
  const notices = [...packages].sort().map((path) => {
    const dir = join(import.meta.dirname, path);
    const { name, version, license, licenses, author, homepage } = json(join(dir, "package.json"));
    if (locked[path]?.version !== version) throw new Error(`${path} is not the locked version: run npm ci --ignore-scripts in vendor`);
    const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
    const text = file ? readFileSync(join(dir, file), "utf8").trim() : `No licence file. Author: ${author?.name ?? author ?? "not named"}. ${typeof homepage === "string" ? homepage : ""}`;
    return `## ${name} ${version}\n\nLicence: ${license ?? licenses.map((l) => l.type).join(", ")}\n\n${text.replace(/^/gm, "    ").replace(/ +$/gm, "")}\n`;
  });
  writeFileSync(join(libs, "NOTICE.md"), `# Notices for ${relative(root, join(libs, "index.cjs"))}\n\nThis file holds code of these npm packages, without changes.\n\n${notices.join("\n")}`);
}
