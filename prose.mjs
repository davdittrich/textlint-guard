// Runs Prose (thymer-textlint) on a file: the blocks of the document become the lines of a note.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createChecker, createWorkerClient, detect, dismissalKey, hasFix, LIMITS } from "./prose/engine.js";
import { startWorker } from "./prose-worker.mjs";
import { changeSettings, readEntries } from "./settings.mjs";

const { parseMarkdown } = createRequire(import.meta.url)("./libs/index.cjs");
export const GROUPS = JSON.parse(readFileSync(new URL("prose/groups.json", import.meta.url), "utf8"));
/** A group or a rule. The ID of a rule has a dot. */
const isSwitch = (name) => name.includes(".") || Object.hasOwn(GROUPS, name);
/** What a comment or `hook.advisory` can name: also all of Prose. */
const isName = (name) => name === "prose" || isSwitch(name);
/** The names in a config that mean nothing here. */
export const unknownNames = ({ advisory, state, limits }) =>
  [...advisory.filter((n) => !isName(n)), ...state.filter((n) => !isSwitch(n)), ...limits.filter((n) => !Object.hasOwn(LIMITS, n))];
export const names = (list, { ruleId, categoryId }) => list.some((name) => name === "prose" || name === ruleId || name === categoryId);
const MARK = "<seg/>"; // what the engine reads in place of code, an image or HTML
const BUDGET_MS = 30_000; // of the 120 s that the hook may take
const WARM_LINES = 50;
const clock = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (id) => clearTimeout(id) };

const isText = (segment) => segment.type !== "mark";
const lengthOf = (segment) => (isText(segment) ? segment.text.length : MARK.length);

// A line break with the indentation and quote marks after it, a backslash escape, an entity.
const SPECIAL = /\r?\n[ \t>]*|\\[!-/:-@[-`{-~]|&(?:#\d+|#x[\da-f]+|[a-z]\w*);/gi;

/** The text of a node as segments. Each one keeps its place in the source. */
function segmentsOf(node, source, type = "text") {
  const [start, end] = node.range;
  if (node.type === "Str") {
    const out = [];
    let from = start;
    const text = (to) => to > from && out.push({ type, text: source.slice(from, to), range: [from, to] });
    for (const { 0: sign, index } of source.slice(start, end).matchAll(SPECIAL)) {
      const at = start + index;
      text(at);
      from = at + sign.length;
      if (sign[0] === "\\") out.push({ type, text: sign[1], range: [at, from] });
      else out.push(sign[0] === "&" ? { type: "mark", text: "", range: [at, from] } : { type, text: " ", range: [at, from] });
    }
    text(end);
    return out;
  }
  if (node.type === "Break") return [{ type, text: " ", range: [start, end] }];
  if (/^(?:Strong|Emphasis|Delete|Link|LinkReference)$/.test(node.type)) {
    const inner = { Strong: "bold", Emphasis: "italic" }[node.type] ?? type;
    return node.children.flatMap((child) => segmentsOf(child, source, inner));
  }
  if (node.type === "Html" && source.startsWith("<!--", start)) return [];
  return [{ type: "mark", text: "", range: [start, end] }];
}

// $x$ on one line, or $$x$$ without an empty line in it. No word touches the outer signs and no quote stands inside, so prices and shell code stay text.
const FORMULA = /(?<![\p{L}\p{N}_\\$`])(?:\$\$(?:(?!\n[ \t>]*\r?\n)[^$`"])+\$\$|\$(?![\s$])[^$\n`"]*(?<![\s\\])\$)(?![\p{L}\p{N}_$`])/gu;

/** The document of a source. Markdown has no formulas, so the parser reads code of the same length in their place. */
function parse(source) {
  const document = parseMarkdown(source);
  if (source.search(FORMULA) < 0) return document;
  let text = source;
  const walk = (node) => {
    const [from, to] = node.range;
    if (/^Code/.test(node.type)) text = text.slice(0, from) + "`".repeat(to - from) + text.slice(to);
    node.children?.forEach(walk);
  };
  walk(document);
  let masked = source;
  for (const { 0: { length }, index } of text.matchAll(FORMULA)) masked = `${masked.slice(0, index)}\`${"x".repeat(length - 2)}\`${masked.slice(index + length)}`;
  return masked === source ? document : parseMarkdown(masked);
}

/** Turns offsets into lines and columns, as Git and editors count them, and back. */
function placesOf(source) {
  const starts = [0, ...[...source.matchAll(/\n/g)].map(({ index }) => index + 1)];
  return {
    place(offset) {
      const line = starts.findLastIndex((start) => start <= offset);
      return { line: line + 1, column: offset - starts[line] + 1 };
    },
    startOf: (line) => starts[line - 1] ?? source.length,
  };
}

/** The passages between a disabling and an enabling comment, with the names that the comment gives. */
function hiddenParts(document, source) {
  const parts = [];
  const read = (words, at) => {
    const word = /textlint-(?:en|dis)able/.exec(words)?.[0];
    if (!word) return;
    const given = words.replace(word, "").split("--")[0].split(",").map((name) => name.trim()).filter(Boolean);
    if (word === "textlint-disable") return void (given.length ? given : ["prose"]).forEach((name) => parts.push({ name, from: at, to: Infinity }));
    const open = parts.filter((part) => part.to === Infinity);
    for (const part of given.length ? given.map((name) => open.findLast((o) => o.name === name)) : open) if (part) part.to = at;
  };
  const walk = (node) => {
    if (node.type === "Html") for (const [, words] of source.slice(...node.range).matchAll(/<!--([^]*?)-->/g)) read(words, node.range[0]);
    node.children?.forEach(walk);
  };
  walk(document);
  return parts;
}

/** The lines of a document, in the form that Prose reads a note of Thymer. */
function linesOf(document, source) {
  const lines = [];
  const seen = new Map();
  const add = (node, type, depth, segments, level = 0) => {
    const key = createHash("sha1").update(JSON.stringify(segments.map((s) => [s.type, s.text]))).digest("hex").slice(0, 8);
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    // Only equal blocks need a number, so an ignored finding survives a new block above it.
    lines.push({ id: count > 1 ? `${key}-${count}` : key, parentId: null, type, blockStyle: null, level, depth, segments, node });
  };
  const inline = (node) => (node.children ?? []).flatMap((child) => segmentsOf(child, source));
  const walk = (node, type, depth) => {
    if (node.type === "Header") add(node, "heading", depth, inline(node), node.depth);
    else if (node.type === "Paragraph") add(node, type, depth, inline(node));
    else if (node.type === "TableCell") add(node, "table-cell", depth, inline(node));
    else if (node.type === "HorizontalRule") add(node, "text", depth, [{ type: "text", text: "---", range: node.range }]);
    else if (node.type === "BlockQuote") node.children.forEach((child) => walk(child, "quote", depth));
    else if (node.type === "List") {
      for (const item of node.children) {
        const kind = typeof item.checked === "boolean" ? "task" : node.ordered ? "olist" : "ulist";
        item.children.forEach((child, i) => (i || child.type !== "Paragraph" ? walk(child, "text", depth + 1) : walk(child, kind, depth)));
      }
    } else if (node.children) node.children.forEach((child) => walk(child, type, depth));
    else if (/^(?:CodeBlock|Html|Image)$/.test(node.type) && !source.startsWith("<!--", node.range[0])) add(node, "block", depth, []);
  };
  walk(document, "text", 0);
  return lines;
}

/** The place in the source of a stretch of the line. */
function sourceRange({ segments }, start, end) {
  let at = 0;
  const range = [];
  for (const segment of segments) {
    const next = at + lengthOf(segment);
    if (start >= at && start < next) range[0] = segment.range[0] + (isText(segment) ? start - at : 0);
    if (end > at && end <= next) range[1] = end === next ? segment.range[1] : isText(segment) ? segment.range[0] + end - at : segment.range[1];
    at = next;
  }
  return range;
}

const plain = (segments) => segments.map((s) => (isText(s) ? s.text : MARK)).join("");

/** The edit of the source that makes a change of the checker, or null if markup stands inside it. */
function editOf(line, change, start, end) {
  const [old, next] = [plain(line.segments), plain(change.next)];
  let [a, b] = [0, 0];
  while (a < start && old[a] === next[a]) a++;
  while (b < old.length - end && b < next.length - a && old.at(-1 - b) === next.at(-1 - b)) b++;
  const to = old.length - b;
  let at = 0;
  const touched = line.segments.filter((s) => {
    const from = at;
    at += lengthOf(s);
    return from < to && a < at;
  });
  if (!touched.every((s, i) => isText(s) && (!i || touched[i - 1].range[1] === s.range[0]))) return null;
  return { range: sourceRange(line, a, to), text: next.slice(a, next.length - b) };
}

let deadline; // one for all configs of a run

/** One worker for all files of a run that have the same settings. thread: one that already runs. */
export function createProse(settings, thread) {
  const notes = [];
  const { general, languages, rules, own, allowed, dismissed, language } = settings;
  const config = { rules: {}, groups: GROUPS, state: rules.state, limits: rules.limits, own, ltOff: general.languageTool === "off" };
  let warmed = null;
  const client = createWorkerClient({
    start() {
      const worker = warmed ?? startWorker();
      if (warmed) queueMicrotask(warmed.flush); // the client sets its handlers first
      warmed = null;
      return worker;
    },
    clock,
    onOff(id, reason) {
      const { text } = own.find((o) => o.id === id);
      const why = reason === "hung" ? "it needed more than 5 seconds" : "it cannot be read";
      const saved = readEntries().own?.some((o) => o.id === id);
      if (saved) changeSettings((store) => store.set("own", (old) => old.map((o) => (o.id === id ? { ...o, off: true } : o))));
      notes.push(`prose turned off your pattern "${text}"${saved ? "" : " for this run"}: ${why}`);
    },
  });
  client.configure(config);
  let late = false;
  deadline ??= performance.now() + BUDGET_MS;
  const budget = setTimeout(() => {
    late = true;
    client.stop();
  }, deadline - performance.now());

  /**
   * The findings of a text, in its order. changed: only those on these ranges of lines. comments: whether
   * comments in the text can switch Prose off. picks: gives the replacement to write for a finding, or null. Those that go
   * together get an `edit`.
   */
  async function check({ text: source, file, changed: ranges, comments, picks }) {
    const document = parse(source);
    const { place, startOf } = placesOf(source);
    const places = ranges?.map(([a, b]) => [startOf(a), startOf(b + 1)]);
    const isChanged = ([from, to]) => !places || places.some(([a, b]) => from < b && to > a);
    const hidden = comments ? hiddenParts(document, source) : [];
    const lines = linesOf(document, source);
    const byId = new Map(lines.map((line) => [line.id, line]));
    const changed = new Set(lines.filter((line) => isChanged(line.node.range)).map((line) => line.id));
    let failed = [];
    let found = [];
    const state = await new Promise((resolve) => {
      const checker = createChecker({
        clock,
        read: async () => ({ recordId: file, title: "", titleEditable: false, lines }),
        async check(request) {
          let sent = request;
          if (request.lines?.length) {
            sent = { ...request, lines: request.lines.filter((l) => changed.has(l.id)) };
            if (!sent.lines.length) return { n: 0, matches: {}, failed };
          }
          const answer = await client.check(sent);
          if (answer) ({ failed } = answer);
          return answer;
        },
        settings: () => ({ checking: true, undecided: general.undecided, languages: language ? { [file]: language, ...languages } : languages, allowed, dismissed }),
        onFindings: (_, findings) => (found = findings),
        onState: (_, now) => now.kind !== "checking" && resolve({ ...now, checker }),
      });
      checker.touch(file, { now: true });
    });
    const at = (id) => place(byId.get(id).node.range[0]).line;
    const { detail } = state;
    const skipped = detail.skipped.filter((id) => changed.has(id)).map(at);
    if (skipped.length) notes.push(`prose skipped a text that is too long or too slow: ${file}:${skipped.join(", ")}`);
    if (detail.failedRules.length) notes.push(`prose rules that failed: ${detail.failedRules.join(", ")}`);
    if (detail.noteRulesOff) notes.push(`prose skipped its rules for whole files: ${file}`);
    if (state.kind === "error") notes.push(`prose did not finish ${file}: ${late ? `it needed more than ${BUDGET_MS / 1000} seconds` : detail.error}`);

    const all = found.map((finding) => {
      const line = byId.get(finding.lineId);
      const from = line.segments.slice(0, finding.segmentIndex ?? 0).reduce((n, s) => n + lengthOf(s), 0) + finding.offset;
      const others = finding.replacements.slice(1).map((r) => ` or "${r}"`).join("");
      const range = sourceRange(line, from, from + finding.length);
      return {
        finding, block: line, from, to: from + finding.length, range, ...place(range[0]),
        message: `${finding.message}${others && ` Other choices:${others.slice(3)}.`} [${finding.ruleId}]`,
        text: finding.matchedText,
        replacements: finding.replacements,
        // The rule leaves no choice.
        clear: finding.replacements.length > 0 && finding.shortMessage === "first",
        // Only a rule for the whole text reads an unchanged block. On the first one it speaks about the whole text.
        wide: !changed.has(line.id) && line === lines.find((l) => l.type !== "block"),
        key: dismissalKey(finding),
      };
    });
    const findings = all
      .filter(({ range, wide, finding }) => wide || isChanged(range) ? !hidden.some((h) => h.from <= range[0] && range[1] <= h.to && names([h.name], finding)) : false)
      .sort((a, b) => a.range[0] - b.range[0]);
    const unknown = [...new Set(hidden.map((h) => h.name))].filter((name) => !isName(name));
    for (const f of picks ? pick(findings, picks, state.checker) : []) f.found.edit = f.edit;
    return { findings, unknown, language: state.language };
  }

  /** The edits that go together. The checker knows which fixes do not. */
  function pick(findings, choose, checker) {
    const out = [];
    const taken = new Map();
    for (const found of findings) {
      const replacement = hasFix(found.finding) ? choose(found) : null;
      if (typeof replacement !== "string") continue;
      const one = { finding: found.finding, replacement };
      const before = taken.get(found.block) ?? [];
      if (checker.plan([...before, one]).skipped) continue;
      const [change] = checker.plan([one]).changes;
      const edit = editOf(found.block, change, found.from, found.to);
      if (!edit || out.some((o) => edit.range[0] < o.edit.range[1] && o.edit.range[0] < edit.range[1])) continue;
      taken.set(found.block, [...before, one]);
      out.push({ found, edit });
    }
    return out;
  }

  return {
    check,
    notes,
    rules: async () => (await client.check({ list: true }))?.rules ?? [],
    // The thread reads the rules and compiles them while this one parses the text. The client ignores the answer.
    warm(file, text) {
      const lines = text.split("\n");
      warmed = thread ?? startWorker();
      thread = null;
      warmed.postMessage(config);
      const some = lines.filter((line) => line.length < 1000).slice(0, WARM_LINES);
      warmed.postMessage({ n: 0, language: languages[file] ?? language ?? detect(lines), lines: some.map((text, id) => ({ id, text })) });
    },
    stop() {
      clearTimeout(budget);
      warmed?.terminate();
      client.stop();
    },
  };
}
