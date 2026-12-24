// node_modules/thymer-languagetool/src/text.js
var PROSE_TYPES = /* @__PURE__ */ new Set(["text", "task", "heading", "quote", "olist", "ulist", "table-cell"]);
var isContainer = (l) => l.type === "table" || l.type === "table-row" || l.type === "block" && l.blockStyle !== null;
function proseLines(lines) {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const parent = (l) => l.parentId ? byId.get(l.parentId) : void 0;
  return lines.filter((l) => {
    if (!PROSE_TYPES.has(l.type)) return false;
    for (let up = parent(l); up; up = parent(up)) {
      if (!PROSE_TYPES.has(up.type) && !isContainer(up)) return false;
    }
    return true;
  });
}
var NEUTRAL_TOKEN = "X";
var BOUNDARY = { markup: "\n\n", interpretAs: "\n\n" };
var EMPTY_SIZE = JSON.stringify({ annotation: [] }).length;
var BOUNDARY_SIZE = JSON.stringify(BOUNDARY).length + 1;
var TEXT_SEGMENTS = /* @__PURE__ */ new Set(["text", "bold", "italic"]);
var SEGMENT_MARK = "<seg/>";
var entryOf = (s) => TEXT_SEGMENTS.has(s.type) ? { text: s.text } : { markup: SEGMENT_MARK, interpretAs: NEUTRAL_TOKEN };
var TITLE = "title";
var hasProse = (p) => p.segments.some((s) => TEXT_SEGMENTS.has(s.type) && typeof s.text === "string" && /\S/.test(s.text));
var parts = (input) => [{ id: TITLE, segments: [{ type: "text", text: input.title }] }, ...proseLines(input.lines)].filter(hasProse);
function buildChunks(parts2, maxSize) {
  const chunks = [];
  const oversized = [];
  let chunk = null;
  for (const l of parts2) {
    const entries = l.segments.map(entryOf);
    const size = entries.reduce((n, e) => n + JSON.stringify(e).length + 1, 0);
    if (EMPTY_SIZE + size - 1 > maxSize) {
      oversized.push(l.id);
      continue;
    }
    if (!chunk || chunk.size + BOUNDARY_SIZE + size > maxSize) {
      chunk = { data: { annotation: [] }, plainText: "", size: EMPTY_SIZE - 1, spans: [] };
      chunks.push(chunk);
    } else {
      add(chunk, BOUNDARY, { target: "markup", lineId: null, segmentIndex: null });
    }
    entries.forEach((e, i) => add(
      /** @type {Chunk} */
      chunk,
      e,
      l.id === TITLE ? { target: "title", lineId: null, segmentIndex: null } : { target: "text" in e ? "line" : "markup", lineId: l.id, segmentIndex: i }
    ));
  }
  return { chunks, oversized };
}
function add(chunk, entry, where) {
  const piece = "text" in entry ? entry.text : entry.markup;
  chunk.data.annotation.push(entry);
  chunk.spans.push({ start: chunk.plainText.length, end: chunk.plainText.length + piece.length, ...where });
  chunk.plainText += piece;
  chunk.size += JSON.stringify(entry).length + 1;
}
function matchOffsets(text, word) {
  const out = [];
  for (let at = text.indexOf(word); word && at >= 0; at = text.indexOf(word, at + word.length)) out.push(at);
  return out;
}
function mapMatches(chunk, matches, recordId, titleEditable) {
  const out = [];
  const lineTexts = /* @__PURE__ */ new Map();
  for (const m of matches) {
    const end = m.offset + Math.max(m.length, 1);
    const hit = chunk.spans.filter((s) => s.start < end && m.offset < s.end);
    const first = hit.find((s) => s.target !== "markup");
    if (!first) continue;
    const { lineId } = first;
    const isTitle = first.target === "title";
    const own = chunk.spans.filter((s) => isTitle ? s.target === "title" : s.lineId === lineId);
    const start = Math.max(m.offset, own[0].start);
    const stop = Math.min(
      m.offset + m.length,
      /** @type {Span} */
      own.at(-1).end
    );
    const inOne = first.start <= start && stop <= first.end;
    const segmentIndex = inOne ? first.segmentIndex : null;
    const offset = start - (inOne ? first : own[0]).start;
    const length = stop - start;
    const head = chunk.plainText.slice(m.offset, start);
    const tail = chunk.plainText.slice(stop, m.offset + m.length);
    const holdsText = (from, to) => chunk.spans.some((s) => s.target !== "markup" && s.start < to && from < s.end);
    const strictHead = holdsText(m.offset, start);
    const strictTail = holdsText(stop, m.offset + m.length);
    const cut = (r) => {
      let v = r;
      if (head) {
        if (v.startsWith(head)) v = v.slice(head.length);
        else if (strictHead) return [];
      }
      if (tail) {
        if (v.endsWith(tail)) v = v.slice(0, v.length - tail.length);
        else if (strictTail) return [];
      }
      return [v];
    };
    const matchedText = chunk.plainText.slice(start, stop);
    const prose2 = own.filter((s) => s.target === "line").map((s) => ({ s, at: matchOffsets(chunk.plainText.slice(s.start, s.end), matchedText) }));
    const mine = prose2.findIndex((p) => p.s === first);
    const index = inOne && !isTitle ? prose2[mine].at.indexOf(offset) : -1;
    const occurrence = index < 0 ? null : prose2.slice(0, mine).reduce((n, p) => n + p.at.length, 0) + index;
    if (occurrence !== null && !lineTexts.has(lineId)) lineTexts.set(lineId, prose2.map((p) => chunk.plainText.slice(p.s.start, p.s.end)).join(""));
    const ruleId = m.rule?.id ?? "UNKNOWN";
    const categoryId = m.rule?.category?.id ?? "UNKNOWN";
    out.push({
      id: `${recordId}:${lineId ?? TITLE}:${segmentIndex ?? "-"}:${ruleId}:${offset}:${length}`,
      recordId,
      target: isTitle ? "title" : "line",
      lineId,
      ruleId,
      categoryId,
      categoryName: m.rule?.category?.name ?? "",
      message: m.message,
      shortMessage: m.shortMessage ?? "",
      matchedText,
      segmentIndex,
      offset,
      length,
      occurrence,
      lineText: occurrence === null ? null : (
        /** @type {string} */
        lineTexts.get(lineId)
      ),
      replacements: m.replacements.flatMap((r) => typeof r.value === "string" ? cut(r.value) : []).slice(0, 8),
      urls: (m.rule?.urls ?? []).flatMap((u) => typeof u.value === "string" && u.value.startsWith("https:") ? [u.value] : []),
      // Premium spelling rules reply issueType 'grammar' but name ORTHOGRAPHY; a duplicate word replies 'misspelling' in CASING.
      spelling: categoryId !== "CASING" && (m.rule?.issueType === "misspelling" || categoryId === "TYPOS" || ruleId.includes("ORTHOGRAPHY")),
      fixable: isTitle ? titleEditable : inOne
    });
  }
  return out;
}
function applyFix(issue, replacement, segments) {
  const { segmentIndex: i, offset, length, matchedText } = issue;
  const seg = i === null ? void 0 : segments[i];
  if (!seg || !TEXT_SEGMENTS.has(seg.type) || typeof seg.text !== "string") return null;
  if (seg.text.slice(offset, offset + length) !== matchedText) return null;
  const next = [...segments];
  next[
    /** @type {number} */
    i
  ] = { ...seg, text: seg.text.slice(0, offset) + replacement + seg.text.slice(offset + length) };
  return next;
}
function segmentsEqual(a, b) {
  return a.length === b.length && a.every((s, i) => s.type === b[i].type && JSON.stringify(s.text) === JSON.stringify(b[i].text));
}

// src/words.js
var W = "\\p{L}\\p{N}\\p{M}_";
var PATH = `-${W}.\\\\@+~%`;
var SIGNS = [
  `[${W}+.-]+://`,
  // https://...
  `[${PATH}/]*(?:[${W}]{2}\\.|[${W}]\\.(?=[${W}]{2})|[@\\\\])[${W}]`,
  // interface.js, example.com, name@example.com, C:\notes
  `[${PATH}]*/[${PATH}]*/`,
  // src/old/interface
  `[.~]{0,2}/[${W}]|\\.[${W}]{2}`
  // /usr, ./src, ~/notes, .env
];
var ADDRESS = `(?<![${PATH}/])(?=[${PATH}/]*\\p{L})(?=${SIGNS.join("|")})(?:[${PATH}/?#&=;,:!$*|]|['’](?!(?:s|re|ll|ve|d|m|t)?(?![${W}]))|\\([^\\s()<>"]*\\)|\\[[^\\s[\\]<>"]*\\]|\\{[^\\s{}<>"]*\\})+(?<![.,;:!?*|])`;
var LINK = new RegExp(`${SEGMENT_MARK}|${ADDRESS}`, "gu");
var WORD = `[${W}]+(?:[-‑][${W}]+)*|[^\\s]`;
var TOKEN = new RegExp(`${SEGMENT_MARK}|(${ADDRESS})|${WORD}`, "gu");
var PLAIN = new RegExp(WORD, "gu");
var LINKED = new RegExp(`[/@\\\\]|\\.[${W}]`, "u");
var SENTENCE_END = /[.!?…]+["“”»')\]]*\s+(?=[\p{Lu}"„“«([\d])/gu;
var EN = "e\\.g|i\\.e|vs|cf|Dr|Mr|Mrs|Ms|Prof|St|No|Fig|approx";
var DE = "z\\.\\s?B|d\\.\\s?h|u\\.\\s?a|z|d|u|o|i|bzw|ca|ggf|evtl|inkl|vgl|Dr|Prof|Nr|Str|Hr|Fr|St|Abs|Art|Mio|Mrd|\\d{1,2}";
var abbreviation = (list2) => new RegExp(`(?:^|[\\s(])(?:${list2}|\\p{Lu})\\.$`, "u");
var NO_END = { en: abbreviation(EN), de: abbreviation(DE), both: abbreviation(`${EN}|${DE}`) };
function splitContractions(words) {
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const [a, mark, c] = words.slice(i, i + 3);
    const joined = c && mark.key === "'" && !mark.space && !c.space && /\p{L}$/u.test(a.text);
    const not = joined && /^t$/i.test(c.text) && /.n$/i.test(a.text);
    if (!not && !(joined && /^(?:s|m|re|ll|ve|d)$/i.test(c.text))) {
      out.push(a);
      continue;
    }
    const cut = a.text.length - (not ? 1 : 0);
    const [head, tail] = [a.text.slice(0, cut), a.text.slice(cut)];
    out.push(
      { ...a, text: head, key: head, end: a.start + cut },
      { text: tail + mark.text + c.text, key: tail + mark.key + c.key, start: a.start + cut, end: c.end, space: false }
    );
    i += 2;
  }
  return out;
}
function sentences(text, language) {
  const noEnd = NO_END[language ?? "both"];
  const starts = [0];
  const token = LINKED.test(text) ? TOKEN : PLAIN;
  for (const { 0: found, index } of text.matchAll(SENTENCE_END)) {
    if (!noEnd.test(text.slice(Math.max(
      /** @type {number} */
      starts.at(-1),
      index - 8
    ), index + 1))) starts.push(index + found.length);
  }
  return starts.map((start, i) => {
    const words = [];
    for (const { 0: word, 1: address, index } of text.slice(start, starts[i + 1]).matchAll(token)) {
      const at = start + index;
      words.push({ text: word, key: word === "’" ? "'" : word, start: at, end: at + word.length, space: at > start && /\s/.test(text[at - 1]), ...address && { address: true } });
    }
    return { start, words: language === "en" ? splitContractions(words) : words };
  });
}
var hyphens = (text) => text.replaceAll("‑", "-");
var isLink = (w) => Boolean(w.address || w.text === SEGMENT_MARK);
var LATIN = "A-Za-z0-9_À-ÖØ-öø-ɏ";
var SHORT = { "\\b": `(?:(?<=[${LATIN}])(?![${LATIN}])|(?<![${LATIN}])(?=[${LATIN}]))`, "\\w": `[${LATIN}]`, "\\W": `[^${LATIN}]` };
function latin(source) {
  let inside = false;
  return source.replace(/\\?./gsu, (sign) => {
    if (sign === "[") inside = true;
    if (sign === "]") inside = false;
    if (inside && sign === "\\W") throw new SyntaxError("\\W inside brackets is not possible here.");
    if (inside && sign === "\\b") return sign;
    return inside && sign === "\\w" ? LATIN : SHORT[
      /** @type {keyof typeof SHORT} */
      sign
    ] ?? sign;
  });
}
var prose = (text) => LINKED.test(text) ? text.split(LINK) : [text];

// src/language.js
var list = (words) => new Set(words.trim().split(/\s+/));
var WORDS = {
  de: list(`der die das den dem des ein eine einen einem einer und oder aber auch noch nur nicht ist sind sein ihre haben hatte
wird wurde werden mit von zu zum zur auf für aus bei nach über unter vor durch gegen ohne um im beim vom als dass weil
wenn dann sich ich er sie es wir uns ihr mir mich kann können muss sehr wie wo hier dort diese dieser dieses jede alle
alles heute immer wieder zwischen bis dabei damit dazu doch schon seit sowie
kein keine keinen keinem keiner während wegen außer seine seinen seiner seinem ihren ihrem ihrer unser unsere mein meine
meinen jeder jedes jeden jedem welche welcher welches ob obwohl bevor nachdem falls jedoch wurden würde würden soll sollte
sollen müssen darf dürfen könnte könnten möchte mehr nichts etwas ins mehrere diesem diesen deren dessen eines anderen andere`),
  en: list(`the of and to a is it that for on are as with be at this have from or by not but what all were we when there can which
how out about many then them some would like into has more see people than been who find down did come made over only
very after our just think where much before too any same well must because here why my you your his her him she its
they i if could should does cannot being while during without within these those each every between both other their
until through again against since such off whether although nothing something`)
};
var OTHERS = list(`het een niet voor zijn naar wordt deze geen bij aan och att inte som av ett og ikke til af et le la les une est pas du
el los las que para con del il di che della uma em tai että ole kun voi jos tämä se sen jest się`);
var FOREIGN = /[^a-zäöüß]/;
var PERCENT = 10;
function detect(texts) {
  const words = texts.flatMap(prose).flatMap((text) => text.normalize().toLowerCase().match(/\p{L}+/gu) ?? []);
  const [de, en] = [WORDS.de, WORDS.en].map((common) => words.filter((word) => common.has(word)).length);
  const others = words.filter((word) => OTHERS.has(word) || FOREIGN.test(word)).length;
  if (de === en || (Math.max(de, en) - others) * 100 < PERCENT * words.length) return null;
  return de > en ? "de" : "en";
}

// src/checker.js
var OPENED_MS = 300;
var EDITED_MS = 1e3;
var FIRST_LINES = 20;
var LINES = 200;
var BATCH_LENGTH = 1e5;
var BATCH_MS = 2e3;
var MAX_LENGTH = 5e3;
var MAX_HUNG = 3;
var KEEP_LENGTH = 80;
var AROUND = 40;
var equal = (a, b) => a.id === b.id && a.matchedText === b.matchedText && a.lineText === b.lineText && a.message === b.message && a.shortMessage === b.shortMessage && a.around.join("\n") === b.around.join("\n") && a.replacements.length === b.replacements.length && a.replacements.every((r, i) => r === b.replacements[i]);
var hasFix = (f) => f.fixable && f.replacements.length > 0;
var isWhole = (f) => f.shortMessage === "whole";
var dismissalKey = (f) => `${f.recordId}:${f.lineId ?? TITLE}:${f.ruleId}:${f.matchedText}`;
var editable = (s) => Boolean(s && /^(?:text|bold|italic)$/.test(s.type) && typeof s.text === "string");
function stored(segments) {
  const out = [];
  for (const s of segments) {
    const last = out.at(-1);
    if (editable(s) && editable(last) && last.type === s.type) out[out.length - 1] = { ...last, text: last.text + s.text };
    else if (!editable(s) || s.text !== "") out.push(s);
  }
  return out;
}
var placeOf = ({ chunk }, { segmentIndex, offset }) => chunk.spans[
  /** @type {number} */
  segmentIndex
].start + offset;
function around({ chunk: { plainText, spans } }, { segmentIndex, offset, length }) {
  const start = (segmentIndex === null ? 0 : spans[segmentIndex].start) + offset;
  const [before, after] = [plainText.slice(0, start), plainText.slice(start + length)].map((text) => text.replaceAll("<seg/>", "…"));
  return [before.length > AROUND ? `…${before.slice(-AROUND).replace(/^\S*\s+/, "")}` : before, after.length > AROUND ? `${after.slice(0, AROUND).replace(/\s+\S*$/, "")}…` : after];
}
function fixed(segments, line, finding, replacement, language) {
  const next = applyFix(finding, replacement, segments);
  if (!next || replacement) return next;
  const i = (
    /** @type {number} */
    finding.segmentIndex
  );
  let at = finding.offset;
  const cut = (k, from, text2 = "") => {
    next[k] = { ...next[k], text: next[k].text.slice(0, from) + text2 + next[k].text.slice(from + 1) };
  };
  const { text } = next[i];
  const [before, after] = [next[i - 1], next[i + 1]];
  if (text[at - 1] === " ") cut(i, --at);
  else if (text[at] === " ") cut(i, at);
  else if (at === 0 && editable(before) && before.text.endsWith(" ")) cut(i - 1, before.text.length - 1);
  else if (at === text.length && editable(after) && after.text.startsWith(" ")) cut(i + 1, 0);
  const place = placeOf(line, finding);
  const starts = sentences(line.chunk.plainText, language).some(({ words }) => words.find((w) => !/^["“”„«»'‘’([]$/.test(w.text))?.start === place);
  if (!starts || !/^\p{Lu}/u.test(finding.matchedText)) return next;
  for (let k = i; k < next.length; k++, at = 0) {
    if (!editable(next[k])) return null;
    const word = /\S+/.exec(next[k].text.slice(at));
    if (!word) continue;
    if (word[0] === word[0].toLowerCase() && prose(word[0])[0] && !word[0].includes("/")) cut(k, at + word.index, word[0][0].toUpperCase());
    break;
  }
  return next;
}
function changeOf(line, picks, language) {
  let next = line.segments;
  let fixes = 0;
  let after = null;
  for (const { finding, replacement } of [...picks].sort((a, b) => placeOf(line, b.finding) - placeOf(line, a.finding))) {
    const start = placeOf(line, finding);
    const end = start + finding.length;
    if (after && (end > after.start || (!replacement || !after.replacement) && !/[\p{L}\p{N}]/u.test(line.chunk.plainText.slice(end, after.start)))) continue;
    const made = fixed(next, line, finding, replacement, language);
    if (!made) continue;
    next = made;
    after = { start, replacement };
    fixes++;
  }
  return fixes ? { noteId: picks[0].finding.recordId, lineId: line.id, base: line.segments, next: stored(next), fixes } : null;
}
function createChecker({ read, check: check2, wake = () => {
}, settings, clock, now = () => Date.now(), onFindings, onState }) {
  const notes = /* @__PURE__ */ new Map();
  const hung = /* @__PURE__ */ new Set();
  const hungNotes = /* @__PURE__ */ new Set();
  const skipText = (text) => text.length > MAX_LENGTH || hung.has(text);
  const skip = (l) => skipText(l.chunk.plainText);
  let failedRules = [];
  let most = BATCH_LENGTH;
  function update(note, input) {
    const before = note.lines;
    note.raw = input.lines;
    note.lines = new Map(parts(input).map((part) => {
      const old = before.get(part.id);
      if (old && segmentsEqual(old.segments, part.segments)) return [part.id, old];
      return [part.id, { ...part, chunk: buildChunks([part], Infinity).chunks[0], checked: false, findings: old?.findings ?? [], whole: old?.whole ?? [] }];
    }));
  }
  function wholeNote(raw) {
    const prose2 = new Set(proseLines(raw));
    return raw.map((line) => {
      const { id, type, level, depth, segments } = line;
      if (type !== "empty" && !prose2.has(line)) return { id, type, level, depth, text: null, bold: [] };
      const { plainText, spans } = buildChunks([{ id, segments: type === "empty" ? [] : segments }], Infinity).chunks[0];
      if (skipText(plainText)) return { id, type, level, depth, text: null, bold: [], skipped: true };
      return { id, type, level, depth, text: plainText, bold: spans.filter((_, i) => segments[i].type === "bold").map(({ start, end }) => [start, end]) };
    });
  }
  function decide(noteId, note) {
    const { languages, undecided } = settings();
    if (languages[noteId]) return languages[noteId];
    if (note.kept) return note.kept;
    const texts = [...note.lines.values()].filter((l) => l.id !== TITLE).map((l) => l.chunk.plainText);
    const found = detect(texts);
    if (texts.flatMap(prose).join("").length >= KEEP_LENGTH) note.kept = found;
    return found ?? (undecided === "ask" ? null : undecided);
  }
  function pass(noteId, note) {
    const { allowed, dismissed } = settings();
    const form = (text) => hyphens(text.normalize());
    const [words, keys] = [new Set(allowed.map(form)), new Set(dismissed)];
    const all = [...note.lines.values()].flatMap((l) => skip(l) ? [] : [...l.findings, ...l.whole]).filter((f) => (isWhole(f) || !(words.size && words.has(form(f.matchedText)))) && !(keys.size && keys.has(dismissalKey(f))));
    onFindings(noteId, [...all.filter(hasFix), ...all.filter((f) => !hasFix(f))]);
  }
  async function run(noteId, note) {
    const mine = note.run = {};
    const old = () => note.run !== mine;
    const show = () => pass(noteId, note);
    const state = (kind, error = "") => {
      note.done = kind === "done";
      onState(noteId, {
        kind,
        language: note.language,
        detail: { skipped: [...note.lines.values()].filter(skip).map((l) => l.id), failedRules, noteRulesOff: hungNotes.has(noteId), empty: ![...note.lines.keys()].some((id) => id !== TITLE), ...error && { error } }
      });
    };
    const send = async (lines) => {
      const start = now();
      const answer = await check2({ language: note.language, lines: lines.map((l) => ({ id: l.id, text: l.chunk.plainText })) });
      const length = lines.reduce((n, l) => n + l.chunk.plainText.length, 0);
      if (length) most = Math.min(BATCH_LENGTH, Math.max(MAX_LENGTH, length * BATCH_MS / (now() - start)));
      if (old() || !answer) return false;
      failedRules = answer.failed;
      for (const line of lines) {
        line.findings = found(line, answer, line.findings);
        line.checked = true;
      }
      return true;
    };
    const found = (line, answer, before) => mapMatches(line.chunk, answer.matches[line.id] ?? [], noteId, false).map((issue) => {
      const f = { ...issue, around: around(line, issue) };
      return before.find((o) => equal(o, f)) ?? f;
    });
    const works = async () => {
      state("checking");
      if (!await send([]) && !old()) throw new Error('The checker did not answer. The next edit or "Check this note" tries again.');
    };
    const checkWhole = async () => {
      if (hungNotes.has(noteId)) return;
      const answer = await check2({ language: note.language, note: wholeNote(note.raw) });
      if (old()) return;
      if (answer) failedRules = answer.failed;
      else {
        await works();
        if (old()) return;
        hungNotes.add(noteId);
      }
      let changed = false;
      for (const line of note.lines.values()) {
        const whole = answer ? found(line, answer, line.whole) : [];
        changed ||= whole.length !== line.whole.length || whole.some((f, i) => f !== line.whole[i]);
        line.whole = whole;
      }
      if (changed) show();
    };
    const search = async (batch) => {
      await works();
      if (old()) return;
      for (const line of batch) {
        if (skip(line)) continue;
        const answered = await send([line]);
        if (old()) return;
        if (!answered) {
          hung.add(line.chunk.plainText);
          if (++count === MAX_HUNG) throw new Error("The check stopped after three lines without an answer. The next edit checks the other lines.");
        }
        show();
      }
    };
    clock.clearTimeout(note.timer);
    note.timer = null;
    let count = 0;
    try {
      note.changed = true;
      let size = FIRST_LINES;
      let todo = [];
      for (; ; ) {
        if (note.changed) {
          note.changed = false;
          let input;
          try {
            input = await read(noteId);
            if (old()) return;
            if (input) update(note, input);
          } catch (error) {
            note.changed = true;
            console.warn(`Prose could not read a note: ${/** @type {Error | null} */
            error?.name}`);
            throw new Error("Thymer did not give the note. Try again.");
          }
          if (!input) {
            note.lines.clear();
            show();
            return state("off");
          }
          const language = decide(noteId, note);
          if (language !== note.language) {
            note.language = language;
            const lines = [...note.lines.values()];
            const shown = lines.some((l) => l.findings.length || l.whole.length);
            for (const line of lines) Object.assign(line, { checked: false, findings: [], whole: [] });
            if (shown) show();
          }
          todo = [...note.lines.values()].filter((l) => !l.checked && !skip(l));
          if (!todo.length) show();
          else if (!note.done || todo.length > FIRST_LINES || todo.length === note.lines.size) state("checking");
        }
        let [count2, length] = [0, 0];
        while (count2 < Math.min(size, todo.length) && (length += todo[count2].chunk.plainText.length) <= most) count2++;
        const batch = todo.splice(0, count2).filter((l) => !skip(l));
        if (!batch.length) {
          if (todo.length) continue;
          await checkWhole();
          if (old()) return;
          if (note.changed) continue;
          break;
        }
        size = LINES;
        const answered = await send(batch);
        if (old()) return;
        if (answered) show();
        else await search(batch);
        if (old()) return;
      }
      state("done");
    } catch (error) {
      if (!old()) state(
        "error",
        /** @type {Error} */
        error.message
      );
    } finally {
      if (!old()) {
        note.run = null;
        if (note.changed) touch(noteId);
      }
    }
  }
  function touch(noteId, { now: now2 = false } = {}) {
    const known = notes.get(noteId);
    const note = known ?? { timer: null, raw: [], lines: /* @__PURE__ */ new Map(), language: null, kept: null, run: null, changed: false, done: false };
    notes.set(noteId, note);
    if (!known) onState(noteId, { kind: settings().checking ? "checking" : "off", language: null, detail: { skipped: [], failedRules: [], noteRulesOff: false, empty: true } });
    if (note.run) note.changed = true;
    else if (now2) run(noteId, note);
    else if (note.timer === null) {
      note.timer = clock.setTimeout(() => run(noteId, note), known ? EDITED_MS : OPENED_MS);
      wake();
    }
  }
  const drop = (noteId) => {
    const note = notes.get(noteId);
    if (!note) return;
    clock.clearTimeout(note.timer);
    note.run = null;
    notes.delete(noteId);
  };
  return {
    touch,
    /** The note was closed. */
    drop,
    /**
     * The changes that make these fixes, one for each line, from the segments of the last check. The writer compares them with the line.
     * skipped: the number of findings without a safe fix, or whose text changed, or whose fix does not go together with another one.
     * @param {BulkPick[]} picks
     */
    plan(picks) {
      const lines = /* @__PURE__ */ new Map();
      for (const { finding, replacement } of picks) {
        const note = notes.get(finding.recordId);
        const line = note?.lines.get(finding.lineId ?? TITLE);
        if (replacement === null || !note || !line?.checked || !line.findings.includes(finding) || !hasFix(finding)) continue;
        const known = lines.get(line);
        if (known) known.picks.push({ finding, replacement });
        else lines.set(line, { language: note.language, picks: [{ finding, replacement }] });
      }
      const changes = [...lines].flatMap(([line, { language, picks: picks2 }]) => changeOf(line, picks2, language) ?? []);
      return { changes, skipped: picks.length - changes.reduce((n, c) => n + c.fixes, 0) };
    },
    /** Checks all lines of the open notes at once, also the skipped ones, and decides their languages again. */
    refresh() {
      hung.clear();
      hungNotes.clear();
      for (const [noteId, note] of notes) {
        note.kept = null;
        for (const line of note.lines.values()) line.checked = false;
        run(noteId, note);
      }
    },
    /** A dismissal or an allowed word changed: passes the findings of the last check again. */
    filter() {
      for (const [noteId, note] of notes) pass(noteId, note);
    },
    stop() {
      for (const noteId of notes.keys()) drop(noteId);
    }
  };
}

// src/worker-client.js
var LIMIT_MS = 5e3;
var REST_MS = 3e5;
function createWorkerClient({ start, clock, onOff }) {
  let config;
  let worker = null;
  let job = null;
  let running = null;
  const told = /* @__PURE__ */ new Set();
  let rest = null;
  let asleep = false;
  let language = null;
  let broken = false;
  let count = 0;
  let stopped = false;
  let last = Promise.resolve();
  const settle = (answer) => {
    clock.clearTimeout(job?.timer);
    job?.resolve(answer);
    job = null;
    if (worker && !broken) rest = clock.setTimeout(() => {
      terminate();
      asleep = true;
    }, REST_MS);
  };
  const terminate = () => {
    clock.clearTimeout(rest);
    worker?.terminate();
    worker = null;
    running = null;
    asleep = broken = false;
  };
  const end = () => {
    terminate();
    settle(null);
  };
  const report = (id, reason) => {
    if (told.has(id)) return;
    told.add(id);
    onOff(id, reason);
  };
  const fail = () => {
    const id = running;
    if (!id || !job) return end();
    terminate();
    clock.clearTimeout(job.timer);
    config = { ...config, own: config.own.filter((o) => o.id !== id) };
    post(job);
    report(id, "hung");
  };
  const receive = (data) => {
    if ("running" in data) running = data.running;
    if (data.n !== job?.n) return;
    const failed = data.failed ?? [];
    broken ||= failed.length > 0;
    const own = failed.filter((id) => config.own.some((o) => o.id === id));
    settle(data.failed ? { ...data, failed: failed.filter((id) => !own.includes(id)) } : data);
    for (const id of own) report(id, "unreadable");
  };
  const post = (open) => {
    clock.clearTimeout(rest);
    asleep = false;
    if ("language" in open.request) ({ language } = /** @type {Request} */
    open.request);
    open.n = ++count;
    open.timer = clock.setTimeout(fail, LIMIT_MS);
    try {
      if (!worker) {
        const mine = worker = start();
        worker.onmessage = ({ data }) => {
          if (worker === mine) receive(data);
        };
        worker.onerror = () => {
          if (worker === mine) fail();
        };
        worker.postMessage(config);
      }
      worker.postMessage({ ...open.request, n: open.n });
    } catch {
      end();
    }
  };
  const send = (request) => new Promise((resolve) => {
    if (stopped) return resolve(null);
    job = { n: 0, timer: null, request, resolve };
    post(job);
  });
  const check2 = (request) => {
    const answer = last.then(() => send(request));
    last = answer;
    return answer;
  };
  return {
    check: check2,
    /** A check comes soon. A worker that ended without work starts now, because this takes longest on a slow computer. */
    wake() {
      if (asleep) check2({ language, lines: [] });
      asleep = false;
    },
    /** Ends the worker, and the open request gets null. The next request starts a worker with `next`. @param {Config} next */
    configure(next) {
      config = next;
      told.clear();
      end();
    },
    stop() {
      stopped = true;
      end();
    }
  };
}

// src/limits.js
var LIMITS = {
  commasEn: { label: "Commas in an English sentence", first: 4 },
  commasDe: { label: "Commas in a German sentence", first: 6 },
  sentenceWords: { label: "Words in an English sentence", first: 25 },
  paragraphWords: { label: "Words in an English paragraph", first: 150 },
  readabilityWords: { label: "Words that an English sentence may have before it counts as hard to read", first: 14 },
  readabilityScore: { label: "Reading score that an English sentence may have", first: 12 },
  nounStyle: { label: 'Share of nouns such as "Durchführung" that is too high in a German note', first: 0.06, share: true },
  hedges: { label: 'Share of words such as "könnte" that is too high in a German note', first: 0.025, share: true },
  requiredTerms: { label: "Terms that each English note needs, with commas between them", first: (
    /** @type {string[]} */
    []
  ) },
  recommendedTerms: { label: "Terms that are good in an English note, with commas between them", first: (
    /** @type {string[]} */
    []
  ) },
  recommendedCount: { label: "Number of these good terms that an English note needs", first: 1 }
};
var FIRST = (
  /** @type {Limits} */
  Object.fromEntries(Object.entries(LIMITS).map(([name, { first }]) => [name, first]))
);
var isShare = (name) => "share" in LIMITS[
  /** @type {keyof typeof LIMITS} */
  name
];
var isList = (name) => Array.isArray(LIMITS[
  /** @type {keyof typeof LIMITS} */
  name
].first);
var isLimit = (name, value) => isList(name) ? Array.isArray(value) && value.every((item) => typeof item === "string") : (isShare(name) ? Number.isFinite(value) && Number(value) <= 1 : Number.isSafeInteger(value)) && Number(value) >= 0;

// src/own.js
var STAR = "𐎀";
var LETTERS = "[\\p{L}\\p{N}\\p{M}]*";
function wildcard(word) {
  const [first, ...parts2] = word.split(/\u{10380}+/u);
  const last = parts2.pop();
  return `${first}${parts2.map((part, i) => `(?=(${LETTERS}?${part}))\\${i + 1}`).join("")}${LETTERS}${last}`;
}
function phrase(text, language) {
  const [{ words }, more] = sentences(hyphens(text.normalize()).trim().replaceAll("*", STAR), language);
  if (!words.length) throw new Error("Type a phrase first.");
  if (more) throw new Error("A phrase cannot go over the end of a sentence.");
  if (words.some(isLink)) throw new Error("Prose does not check links, addresses and paths, such as node.js.");
  return words.map(({ key }) => {
    if (!key.replaceAll(STAR, "")) throw new Error("* stands for letters inside a word, so it cannot stand alone.");
    return key.includes(STAR) ? { word: [{ re: wildcard(key) }] } : key;
  });
}
var expression = (text) => new RegExp(latin(text.normalize()), "giu");
function refusal({ text, regex, language }) {
  try {
    if (!regex) for (const l of language === "any" ? (
      /** @type {const} */
      [null, "en", "de"]
    ) : [language]) phrase(text, l);
    else if (!text.trim()) return "Type an expression first.";
    else {
      RegExp(text, "giu");
      expression(text);
    }
    return "";
  } catch (error) {
    const { message } = (
      /** @type {Error} */
      error
    );
    return regex && !message.startsWith("\\W") ? `JavaScript cannot read this expression: ${message.split(": ").at(-1)}` : message;
  }
}

// src/store.js
var LT_CHOICES = { auto: "Automatic", on: "Always on", off: "Always off" };
var FIRST2 = { general: { checking: true, undecided: "ask", updateNotice: false, languageTool: "auto", underline: "#1a73e8" }, languages: {}, rules: { state: {} }, own: [], allowed: [], dismissed: [] };
var NAMES = (
  /** @type {(keyof Entries)[]} */
  Object.keys(FIRST2)
);
var DISMISSALS = 5e3;
var isMap = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
var isOwn = (item, i, list2) => isMap(item) && /^own\.\w{8}$/.test(item.id) && ["text", "fix", "message"].every((name) => typeof item[name] === "string" && !/[\r\n]/.test(item[name])) && ["regex", "off"].every((name) => typeof item[name] === "boolean") && ["en", "de", "any"].includes(item.language) && !list2.slice(0, i).some((other) => other?.id === item.id);
var short = (text) => text.length > 80 ? `${text.slice(0, 80)}…` : text;
function damaged(value, isGood) {
  if (!Array.isArray(value)) return named(Object.keys(value).find((key) => !isGood(value[key], key, value)));
  const i = value.findIndex((item, n) => !isGood(item, n, value));
  return i < 0 ? null : `number ${i + 1}`;
}
var named = (key) => key === void 0 ? null : `"${key}"`;
var isText = (value) => typeof value === "string";
var isColour = (value) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
var CHOICES = { undecided: ["ask", "en", "de"], languageTool: Object.keys(LT_CHOICES) };
var DAMAGE = {
  general: ({ checking, undecided, updateNotice, languageTool, underline }) => damaged({ checking, undecided, updateNotice, languageTool }, (value, key) => (CHOICES[key] ?? [true, false]).includes(value)) ?? damaged({ underline }, isColour),
  languages: (value) => damaged(value, (language) => language === "en" || language === "de"),
  rules: ({ state, limits = {} }) => damaged({ state, limits }, isMap) ?? damaged(state, (on) => typeof on === "boolean") ?? damaged(limits, (value, name) => !Object.hasOwn(LIMITS, name) || isLimit(name, value)),
  own: (value) => damaged(value, isOwn),
  allowed: (value) => damaged(value, isText),
  dismissed: (value) => damaged(value, isText)
};
var limited = (name, value) => name === "dismissed" ? (
  /** @type {typeof value} */
  /** @type {string[]} */
  value.slice(-DISMISSALS)
) : value;
function check(name, stored2) {
  const list2 = Array.isArray(FIRST2[name]);
  if (!stored2 || typeof stored2 !== "object" || Array.isArray(stored2) !== list2) return { item: "" };
  const value = list2 ? stored2 : { ...FIRST2[name], ...stored2 };
  const item = DAMAGE[name](value);
  return item === null ? { value, item } : { item };
}
function createStore(storage, workspaceId, onReset) {
  const unsaved = {};
  const key = (name) => `thymer-prose:${workspaceId}:${name}`;
  const save = (name, value) => {
    try {
      storage.setItem(key(name), JSON.stringify(value));
      delete unsaved[name];
      return true;
    } catch {
      unsaved[name] = value;
      return false;
    }
  };
  const get = (name) => {
    const kept = unsaved[name];
    if (kept) return kept;
    let first = FIRST2[name];
    try {
      const text = storage.getItem(key(name));
      if (text === null) return first;
      const stored2 = JSON.parse(text);
      const result = check(name, stored2);
      if (result.item === null) return result.value;
      if (name === "own" && Array.isArray(stored2)) first = /** @type {typeof first} */
      stored2.filter(isOwn);
    } catch {
    }
    save(name, first);
    onReset(name);
    return first;
  };
  return {
    get,
    /**
     * Reads the entry again before the change, so a second tab loses nothing. Returns false if the browser does not save it.
     * @template {keyof Entries} K @param {K} name @param {(old: Entries[K]) => Entries[K]} change
     */
    set(name, change) {
      return save(name, limited(name, change(get(name))));
    },
    /** All entries as JSON. */
    exportAll: () => JSON.stringify(Object.fromEntries(NAMES.map((name) => [name, get(name)]))),
    /**
     * Replaces all entries, or none. The file can come from anybody.
     * @param {string} text from `exportAll` @returns {{ ok: true } | { error: { name?: keyof Entries, left?: (keyof Entries)[], text: string } }} name: the entry with the error. left: the entries that keep the value of the file
     */
    importAll(text) {
      let file;
      try {
        file = JSON.parse(text);
      } catch {
      }
      if (!isMap(file)) return { error: { text: "this is no export of Prose." } };
      const values = [];
      for (const name of NAMES) {
        if (!Object.hasOwn(file, name)) return { error: { name, text: "they are missing in the file." } };
        const result = check(name, file[name]);
        if (result.item !== null) return { error: { name, text: `${short(result.item || "the whole entry")} is damaged.` } };
        values.push([name, result.value]);
      }
      const more = Object.keys(file).find((name) => !Object.hasOwn(FIRST2, name));
      if (more !== void 0) return { error: { text: `this version of Prose does not know the part "${short(more)}" of the file.` } };
      for (const [i, own] of file.own.entries()) {
        const reason = refusal(own);
        if (reason) return { error: { name: "own", text: `number ${i + 1}, "${short(own.text)}": ${reason}` } };
      }
      const done = [];
      try {
        for (const [name, value] of values) {
          const old = storage.getItem(key(name));
          storage.setItem(key(name), JSON.stringify(limited(name, value)));
          done.unshift([name, old]);
        }
      } catch {
        const left = done.flatMap(([name, old]) => {
          try {
            old === null ? storage.removeItem(key(name)) : storage.setItem(key(name), old);
            return [];
          } catch {
            return [name];
          }
        });
        return { error: { text: "this browser did not save the new settings.", ...left.length && { left } } };
      }
      for (const name of NAMES) delete unsaved[name];
      return { ok: true };
    }
  };
}
export {
  LIMITS,
  createChecker,
  createStore,
  createWorkerClient,
  detect,
  dismissalKey,
  hasFix,
  isLimit,
  isList,
  refusal
};
