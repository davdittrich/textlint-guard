var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/coderules/any.js
var any_exports = {};
__export(any_exports, {
  commaCount: () => commaCount,
  emptySection: () => emptySection,
  repeatedWord: () => repeatedWord,
  unmatchedPair: () => unmatchedPair,
  whole: () => whole
});

// node_modules/thymer-languagetool/src/text.js
var BOUNDARY = { markup: "\n\n", interpretAs: "\n\n" };
var EMPTY_SIZE = JSON.stringify({ annotation: [] }).length;
var BOUNDARY_SIZE = JSON.stringify(BOUNDARY).length + 1;
var SEGMENT_MARK = "<seg/>";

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
var abbreviation = (list) => new RegExp(`(?:^|[\\s(])(?:${list}|\\p{Lu})\\.$`, "u");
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
var MARK = /[\u0300-\u036f]/;
function composed(text) {
  if (!MARK.test(text)) return null;
  let out = "";
  const at = [];
  for (const { 0: letter, index } of text.matchAll(/[^\u0300-\u036f]?[\u0300-\u036f]+|[^\u0300-\u036f]+?(?=[^\u0300-\u036f][\u0300-\u036f]|$)/gu)) {
    const one2 = letter.length > 1 && MARK.test(letter) ? letter.normalize() : letter;
    for (let i = 0; i < one2.length; i++) at.push(index + (i && letter.length - one2.length + i));
    out += one2;
  }
  return { text: out, at: [...at, text.length] };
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
var withoutLinks = (text) => LINKED.test(text) ? text.replace(LINK, (link) => " ".repeat(link.length)) : text;
function firstWord(text) {
  for (const { 0: word, index } of text.matchAll(TOKEN)) if (word !== SEGMENT_MARK) return { start: index, text: word };
  return void 0;
}
var READ = 1e5;
function beginning(lines) {
  let size = 0;
  return lines.filter(({ text }) => (size += text?.length ?? 0) <= READ);
}
var isRead = (lines) => beginning(lines).length === lines.length && !lines.some(({ skipped }) => skipped);

// src/coderules/any.js
function whole(word) {
  return word ? [{ offset: word.start, length: word.text.length, whole: true }] : [];
}
var PAIRS = new Map(['""', "[]", "()", "{}", "「」", "（）", "『』", "｛｝", "［］", "〚〛", "【】", "«»", "‹›"].map(([start, end]) => [start, end]));
var INWARDS = /* @__PURE__ */ new Map([["»", "«"], ["›", "‹"]]);
var MARK2 = new RegExp(`[${[...PAIRS].flat().join("").replace(/[[\]]/g, "\\$&")}]`, "g");
function unmatchedPair(text) {
  const open = new Map([...PAIRS.values(), ...INWARDS.values()].map((end) => [end, []]));
  for (const { 0: mark, index } of text.matchAll(MARK2)) {
    const end = PAIRS.get(mark) ?? INWARDS.get(mark);
    if (!open.get(mark)?.pop() && end && !(mark === '"' && /[\p{L}\p{N}.,!?;)…]/u.test(text[index - 1] ?? ""))) open.get(end)?.push({ offset: index, lone: INWARDS.has(mark) });
  }
  return [...open.values()].flat().filter((o) => !o.lone).map(({ offset }) => ({ offset, length: 1 }));
}
function commaCount(text, { commasEn, commasDe }, language) {
  const most = language ? { en: commasEn, de: commasDe }[language] : Math.max(commasEn, commasDe);
  return sentences(text, language).flatMap(({ words }) => words.filter((w) => w.text === ",").length > most ? whole(words.find((w) => w.text !== SEGMENT_MARK)) : []);
}
var TWICE = /* @__PURE__ */ new Set(["had", "that"]);
var TWICE_DE = new Set(`late robben bora tuk miu dee phi sapiens please klein moin na la ha teils marsch hip möp gout piep bla blah oh klopf ne cha zack
peng bye fragen fakten top toi und man arbeit üben nicht leben stellen ferne essen das in wer sie der die ihr waren`.split(/\s+/));
function repeatedWord(text, _, language) {
  const allowed = (word) => TWICE.has(word) || language !== "en" && (word.length === 1 || TWICE_DE.has(word));
  return sentences(text, language).flatMap(({ words }) => words.filter(({ key, address }, i) => {
    const word = key.toLowerCase();
    return word === words[i - 1]?.key.toLowerCase() && word !== SEGMENT_MARK && !address && /\p{L}/u.test(word) && !allowed(word);
  }).map((w) => ({ offset: w.start, length: w.text.length })));
}
function emptySection(lines) {
  const filled = lines.filter((l) => l.text === null || l.type === "heading" || l.text.trim());
  return filled.flatMap(({ id, type, level, text }, i) => {
    const next = filled[i + 1];
    if (type !== "heading" || text === null || next && (next.type !== "heading" || next.text === null || next.level > level)) return [];
    return whole(firstWord(text)).map((f) => ({ id, ...f }));
  });
}

// src/coderules/de.js
var de_exports = {};
__export(de_exports, {
  abstractNouns: () => abstractNouns,
  colonHeadings: () => colonHeadings,
  conditionPile: () => conditionPile,
  connectorPile: () => connectorPile,
  cutOff: () => cutOff,
  dashCluster: () => dashCluster,
  evenParagraphs: () => evenParagraphs,
  headingSteps: () => headingSteps,
  hedges: () => hedges,
  insteadOfIs: () => insteadOfIs,
  manyBold: () => manyBold,
  markerWords: () => markerWords,
  mixedListEnd: () => mixedListEnd,
  nounStyle: () => nounStyle,
  passiveDe: () => passiveDe,
  rhythm: () => rhythm,
  searchAddress: () => searchAddress
});

// src/coderules/shared.js
var WORD2 = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
var QUOTE = /„[^“”„]{1,300}[“”]|»[^«»]{1,300}«/g;
var plain = (text) => withoutLinks(text).replace(QUOTE, (quote) => " ".repeat(quote.length));
var JOINED = /(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F])\u200D(?=\p{Extended_Pictographic})|(?<=\p{Extended_Pictographic}|[\d#*](?=.\u20E3))[\uFE0E\uFE0F]|(?<=\u{1F3F4})[\u{E0020}-\u{E007E}]+\u{E007F}/gu;
var withHidden = (line, hidden) => [...line.matchAll(/[\S\uFEFF]+/g)].filter(([word]) => hidden.test(word.replace(JOINED, ""))).map(({ 0: word, index }) => ({ offset: index, length: word.length }));
var last = { found: [] };
function parts(line, language) {
  if (last.line === line && last.language === language) return last.found;
  const text = plain(line);
  const found = sentences(text, language).map(({ start }, i, all) => {
    const own = text.slice(start, all[i + 1]?.start);
    const words = [...own.matchAll(WORD2)].map(({ 0: word, index }) => ({ start: start + index, text: word }));
    const read3 = line.slice(start, start + own.length);
    return { start: start + own.length - own.trimStart().length, text: own.trim(), words: words.map((w) => w.text), first: words[0], link: withoutLinks(read3) !== read3 };
  });
  last = { line, language, found };
  return found;
}
var isParagraph = ({ type, text }) => text !== null && (type === "text" || type === "quote");
function even(sizes, least, limit) {
  const mean = sizes.reduce((a, b) => a + b, 0) / sizes.length;
  return sizes.length >= least && Math.sqrt(sizes.reduce((sum, n) => sum + (n - mean) ** 2, 0) / sizes.length) / mean < limit;
}
var isItem = (line) => line?.type === "ulist" || line?.type === "olist";
var markLine = ({ id, text }) => whole(firstWord(text ?? "")).map((f) => ({ id, ...f }));

// src/coderules/de.js
var isPlainWord = (w) => /^[\p{L}\p{N}]/u.test(w.text) && !w.address;
var WERDEN = /* @__PURE__ */ new Set(["werden", "wird", "wurde", "wurden", "worden"]);
var PARTICIPLE = new RegExp(`^(?=.*(?:t|en)$)(?!.*enden$)(?:ge.{3,}|(?:be|ver|er|ent|zer|emp|miss|über|unter|wider).{4,}|(?:${`durch zurück weiter gegen unter über auseinander zusammen voran voraus
hinter nach vor bei ein aus auf ab an mit um zu fest frei los statt teil wahr weg her hin dar empor sicher gleich klar hoch heim voll offen wieder`.replace(/\s/g, "|")})ge.{3,})$`, "u");
var NO_PARTICIPLE = new Set(`gegen gegenüber gerade gern gerne genug gemäß gesamt gestern gewiss genau general getreu gesund besonderen besonderes beiden beides vielen entgegen
verschieden verschiedenen besten ersten erst`.split(/\s+/));
var REACH = 12;
function passiveDe(text, _, language) {
  return sentences(text, language).flatMap(({ words }) => {
    const used = /* @__PURE__ */ new Set();
    const free = (w) => Boolean(w && isPlainWord(w) && PARTICIPLE.test(w.text) && !NO_PARTICIPLE.has(w.text) && !used.has(w));
    return words.flatMap((form, i) => {
      if (!WERDEN.has(form.text.toLowerCase())) return [];
      const clause = [];
      for (let k = i + 1; k < words.length && clause.length < REACH && !/^[,;:–—()]$/.test(words[k].text); k++) if (isPlainWord(words[k])) clause.push(words[k]);
      const participle2 = clause.reverse().find(free) ?? [words[i - 1]].find(free);
      if (!participle2) return [];
      used.add(participle2);
      const [start, end] = [Math.min(form.start, participle2.start), Math.max(form.end, participle2.end)];
      return [{ offset: start, length: end - start }];
    });
  });
}
function dense(lines, test, share) {
  const read3 = beginning(lines).flatMap(({ id, text }) => sentences(text ?? "", "de").map(({ words }) => ({ id, words })));
  const count2 = read3.reduce((sum, { words }) => sum + words.filter(isPlainWord).length, 0);
  const found = read3.flatMap(({ id, words }) => words.flatMap((word, i) => test(word) ? [{ id, word, next: words[i + 1] }] : []));
  return found.length >= 3 && count2 >= 40 && found.length / count2 >= share ? found.slice(0, 5) : [];
}
var NOUN = /.(?:(?:ung|heit|keit|schaft)(?:en)?|nis(?:se)?|tum|tümer|ism(?:us|en))$|^(?:inanspruchnahme|inbetriebnahme|(?:zur)?kenntnisnahme)$/;
var COMMON_NOUN = new Set(`zeitung zeitungen wohnung wohnungen rechnung rechnungen erfahrung erfahrungen ordnung ordnungen nahrung achtung kleidung wahrheit freiheit gesundheit
krankheit zeugnis ergebnis ergebnisse erlebnis erlebnisse verhältnis verhältnisse eigentum reichtum wirtschaft gesellschaft landschaft mannschaft botschaft herrschaft
wissenschaft`.split(/\s+/));
var nounStyle = (lines, limits) => dense(lines, ({ text }) => {
  const word = text.toLowerCase();
  return /^\p{Lu}/u.test(text) && word.length >= 6 && NOUN.test(word) && !COMMON_NOUN.has(word);
}, limits.nounStyle).map(({ id, word, next }) => ({ id, offset: word.start, length: (next?.text.toLowerCase() === "von" ? next : word).end - word.start }));
var HEDGES = new Set("könnte könnten würde würden sollte sollten müsste müssten dürfte dürften hätte hätten wäre wären".split(" "));
var hedges = (lines, limits) => dense(lines, ({ text }) => HEDGES.has(text.toLowerCase()), limits.hedges).map(({ id, word }) => ({ id, offset: word.start, length: word.text.length }));
var anyOf = (list) => new RegExp(latin(`\\b(?:${list})\\b`), "giu");
var placesOf = (text, re) => [...plain(text).matchAll(re)].map(({ 0: match2, index }) => ({ offset: index, length: match2.length }));
var placesInNote = (lines, re) => beginning(lines).flatMap(({ id, text }) => placesOf(text ?? "", re).map((f) => ({ id, ...f })));
var from = (least, found) => found.length >= least ? found.slice(0, 5) : [];
var CONNECTOR = anyOf("darüber hinaus|zudem|außerdem|ferner|des weiteren|ebenfalls|gleichzeitig|überdies|in der heutigen|zusammenfassend|insgesamt");
var connectorPile = (line) => from(2, placesOf(line, CONNECTOR));
var CONDITION = anyOf("wenn|falls|sofern");
var conditionPile = (line) => from(3, placesOf(line, CONDITION));
var ABSTRACT = anyOf("(?:ma(?:ß|ss)nahm|l(?:ö|oe)sung|herausforderung|faktor)\\w*|(?:aspekt|prozess)(?:e[ns]?)?");
var abstractNouns = (lines) => from(3, placesInNote(lines, ABSTRACT));
var MARKER = anyOf("(?:beleucht(?!ung|er)|(?:eintauch|unterstreich|aufzeig)(?!ung)|spannend|entscheidend|ma(?:ß|ss)(?:geblich|geschneidert)|nahtlos|vielschichtig|facettenreich|dynamisch|ganzheitlich|digitale landschaft|zusammenspiel)\\w*");
var markerWords = (lines) => from(3, placesInNote(lines, MARKER));
var COPULA = anyOf("fungiert als|dient als|verf(?:ü|ue)gt (?:ü|ue)ber|zeichnet sich|erweist sich als|repr(?:ä|ae)sentiert\\w*|stell(?:te?|te?n|en)(?: [^\\s.!?]+){0,6}? dar|darstell(?:te?|te?n|en)|dargestellt|darzustellen");
var insteadOfIs = (lines) => from(2, placesInNote(lines, COPULA));
var manyBold = (lines) => from(5, beginning(lines).flatMap(({ id, bold }) => bold.filter(([start, end]) => end > start).map(([start, end]) => ({ id, offset: start, length: end - start })))).slice(0, 1);
var DASH = /(?<!\d\s*)(?:[–—]|(?<=\s)--?(?=\s))|(?:[–—]|(?<=\s)--?(?=\s))(?!\s*\d)/gu;
function dashCluster(lines) {
  const read3 = beginning(lines).filter(({ type }) => type !== "heading").map(({ id, text }) => ({ id, places: placesOf(text ?? "", DASH), size: text?.match(WORD2)?.length ?? 0 }));
  const often = read3.filter(({ places }) => places.length >= 3);
  return read3.filter((line) => line.places.length >= 5 && line.places.length * 1e3 >= 15 * line.size || often.length >= 4 && often.includes(line)).map(({ id, places: [first] }) => ({ id, ...first }));
}
var searchAddress = (line) => [...line.matchAll(/(?:https?:\/\/)?(?:www\.)?(?:google\.[a-z.]{2,6}\/search|duckduckgo\.com\/)\?(?:[^\s?&=]{1,40}=[^\s&]*&)*q=[^\s<>"“”)]*[^\s<>"“”).,;:!?]/giu)].map(({ 0: match2, index }) => ({ offset: index, length: match2.length }));
function cutOff(lines) {
  const line = lines.filter(({ text: text2 }) => text2 === null || text2.trim()).at(-1);
  const text = line?.text?.trimEnd() ?? "";
  const found = placesOf(text, WORD2);
  const end = found.at(-1);
  return line && end && isParagraph(line) && found.length >= 4 && /^[,–-]?$/.test(text.slice(end.offset + end.length).trim()) ? [{ id: line.id, ...end }] : [];
}
function mixedListEnd(lines) {
  const lists = [];
  let open = [];
  for (const line of beginning(lines)) {
    open.length = Math.min(open.length, isItem(line) ? line.depth + 1 : 0);
    if (!isItem(line)) continue;
    if (!open[line.depth]) lists.push(open[line.depth] = []);
    open[line.depth].push(line);
  }
  return lists.filter((items) => {
    const texts = items.map(({ text }) => text?.trimEnd() ?? "");
    return items.length >= 3 && texts.some((text) => /\.["“”»«')\]]*$/.test(text) && !/\b(?:usw|etc)\.$/.test(text)) && texts.some((text) => /[\p{L}\p{N}]$/u.test(text));
  }).flatMap(([first]) => markLine(first));
}
function headingSteps(lines) {
  const read3 = beginning(lines).filter(({ text }) => text === null || text.trim());
  const headings2 = read3.filter(({ type }) => type === "heading");
  return [
    ...headings2.filter(({ level }, i) => level > (headings2[i - 1]?.level ?? level) + 1).flatMap(markLine),
    ...read3.filter(({ text }, i) => /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(text ?? "") && read3[i + 1]?.type === "heading").map(({ id, text }) => ({ id, offset: 0, length: String(text).length }))
  ];
}
var colonHeadings = (lines) => from(2, beginning(lines).filter(({ type, level, text }) => type === "heading" && level <= 3 && /\S:\s+\S/.test(plain(text ?? "")))).flatMap(markLine);
function evenParagraphs(lines) {
  const read3 = beginning(lines).filter((line) => isParagraph(line) && line.text?.trim());
  const sizes = read3.map(({ text }) => parts(
    /** @type {string} */
    text,
    "de"
  ).length);
  return isRead(lines) && sizes.length >= 4 && Math.min(...sizes) >= 2 && Math.max(...sizes) - Math.min(...sizes) <= 2 ? markLine(read3[0]) : [];
}
var NO_SUBJECT = new Set(`weil obwohl dass nachdem wenn falls sofern während sodass damit ob als bevor seit seitdem bis indem dann dort hier heute gestern morgen zudem außerdem dennoch trotzdem dabei danach davor
deshalb daher darum inzwischen mittlerweile schließlich zunächst erst später gleichzeitig allerdings natürlich vielleicht häufig insbesondere so in an auf bei mit nach von vor zu über unter
durch für gegen ohne um aus trotz wegen laut ab am im ins ans zum zur vom beim aufs fürs ums übers durchs neben zwischen hinter innerhalb außerhalb oberhalb unterhalb entlang gegenüber
angesichts aufgrund anhand mithilfe mittels bezüglich hinsichtlich infolge dank gemäß zufolge binnen seitens entgegen abseits jenseits anlässlich mangels zwecks pro per samt inklusive
einschließlich statt anstatt anstelle außer ungeachtet zugunsten inmitten da obgleich obschon solange sobald sooft soweit wobei wohingegen zumal ehe wie wenngleich je warum weshalb wieso
wann wo wozu woher wohin dem den des einem einen eines diesem diesen jedem jeden meinem meinen deinem deinen seinem seinen ihrem ihren unserem unseren eurem euren mir mich dir dich ihm ihn
ihnen uns euch wem wen wessen jetzt nun bald damals früher seither bisher bislang derzeit aktuell momentan zurzeit kürzlich neulich jüngst zuletzt zuerst zuvor vorher nachher anschließend
daraufhin sofort gleich plötzlich endlich lange längst oft meist meistens selten immer nie stets täglich wöchentlich monatlich jährlich künftig zukünftig vorerst wieder erneut morgens
mittags abends nachts tagsüber montags dienstags mittwochs donnerstags freitags samstags sonntags derweil zugleich parallel anfangs letztlich letztendlich schlussendlich abschließend vorab
nebenbei zwischendurch bereits schon noch daheim überall nirgends nirgendwo oben unten draußen drinnen links rechts vorne hinten dorthin dahin hierher weltweit bundesweit deutschlandweit
europaweit vielerorts mancherorts deswegen also folglich somit demnach demzufolge ansonsten sonst jedoch indes gleichwohl nichtsdestotrotz immerhin ohnehin sowieso übrigens ferner weiterhin
weiter zusätzlich ebenso genauso einerseits andererseits andrerseits erstens zweitens drittens viertens fünftens zwar freilich wohl überhaupt vielmehr umgekehrt entsprechend dementsprechend
insofern insoweit kurzum zusammenfassend insgesamt grundsätzlich generell prinzipiell eigentlich tatsächlich wirklich selbstverständlich sicher sicherlich gewiss zweifellos offenbar
offensichtlich anscheinend scheinbar wahrscheinlich vermutlich womöglich eventuell hoffentlich leider gewöhnlich zumindest mindestens wenigstens höchstens beispielsweise teilweise
ausnahmsweise schrittweise zeitweise stellenweise vorzugsweise anders gemeinsam zusammen gern gerne lieber kurz bitte desto umso hinzu klar unklar wichtig entscheidend richtig interessant
spannend neu schade fraglich möglich denkbar fest`.split(/\s+/));
var ADVERB = /^(?:da|dar|hier|wo|wor)(?:an|auf|aus|bei|durch|für|gegen|hinter|in|mit|nach|neben|über|um|unter|von|vor|zu|zwischen)$|^.{2,}(?:erweise|mals|falls|dessen|wärts)$/;
var JOINS = new Set("und aber doch denn oder sondern".split(" "));
var BEFORE_COMMA = new Set("ja nein doch nun also gut klar okay ok na ach tja kurz zugegeben ehrlich sicher richtig stimmt bitte danke übrigens apropos".split(" "));
var PRONOUN = new Set("ich du er sie es wir ihr man mich mir dich dir uns euch sich".split(" "));
var NO_VERB = new Set("auch nur selbst sogar gerade besonders ausgerechnet allein einzig lediglich eben genau nicht wer was welche welcher welches".split(" "));
function subjectFirst({ text, words }) {
  const all = words.map((word) => word.toLowerCase());
  const gaps = text.split(WORD2);
  const comma = (i) => gaps[i + 1].includes(",");
  const start = Number(all.length > 1 && (JOINS.has(all[0]) || BEFORE_COMMA.has(all[0]) && comma(0)));
  const [first, second] = all.slice(start);
  return !NO_SUBJECT.has(first) && !ADVERB.test(first) && !(PRONOUN.has(second) && !NO_VERB.has(first) && !comma(start));
}
function rhythm(lines) {
  const all = beginning(lines).filter(({ type }) => type !== "heading").flatMap(({ id, text }) => parts(text ?? "", "de").map((s) => ({ id, ...s }))).filter(({ words }) => words.length);
  const starts = all.map(({ words: [one2, two] }) => two && !/^\d+ \d+$/.test(`${one2} ${two}`) ? `${one2} ${two}`.toLowerCase() : void 0);
  const repeated2 = all.filter((_, i) => starts[i] && starts.slice(Math.max(0, i - 2), i).includes(starts[i]));
  const sizes = all.map(({ words }) => words.length);
  const flat = even(sizes, 8, 0.4) || even(sizes, 8, 0.6) && all.filter(subjectFirst).length > 0.7 * all.length;
  return (flat ? all.slice(0, 1) : from(2, repeated2)).flatMap(({ id, first }) => whole(first).map((f) => ({ id, ...f })));
}

// src/coderules/en.js
var en_exports = {};
__export(en_exports, {
  acronyms: () => acronyms,
  consistentSpacing: () => consistentSpacing,
  consistentSpelling: () => consistentSpelling,
  consistentSpellingLt: () => consistentSpellingLt,
  exclamationMarks: () => exclamationMarks,
  headingCapitals: () => headingCapitals,
  headingEnd: () => headingEnd,
  headingWording: () => headingWording,
  mixedQuotes: () => mixedQuotes,
  paragraphLength: () => paragraphLength,
  passive: () => passive,
  readability: () => readability,
  readabilityNote: () => readabilityNote,
  readabilitySlopless: () => readabilitySlopless,
  sentenceLength: () => sentenceLength,
  sentenceMarks: () => sentenceMarks,
  straightQuotes: () => straightQuotes
});
var TO_BE = /* @__PURE__ */ new Set(["am", "are", "were", "being", "is", "been", "was", "be"]);
var PARTICIPLES = new Set(`awoken been born beat become begun bent beset bet bid bidden bound bitten bled blown broken bred brought broadcast built burnt burst bought cast
caught chosen clung come cost crept cut dealt dug dived done drawn dreamt driven drunk eaten fallen fed felt fought found fit fled flung flown
forbidden forgotten foregone forgiven forsaken frozen gotten given gone ground grown hung heard hidden hit held hurt kept knelt knit known laid
led leapt learnt left lent let lain lighted lost made meant met misspelt mistaken mown overcome overdone overtaken overthrown paid pled proven
put quit read rid ridden rung risen run sawn said seen sought sold sent set sewn shaken shaven shorn shed shone shod shot shown shrunk shut sung
sunk sat slept slain slid slung slit smitten sown spoken sped spent spilt spun spit split spread sprung stood stolen stuck stung stunk stridden
struck strung striven sworn swept swollen swum swung taken taught torn told thought thrived thrown thrust trodden understood upheld upset woken
worn woven wed wept wound won withheld withstood wrung written beaten shaved undergone withdrawn`.split(/\s+/));
var NO_PASSIVE = new Set(`advanced aged allowed based blessed called closed committed concerned confused deceased dedicated deprecated designed detailed determined
disabled displayed embarrassed enabled excited expected experienced finished gone hundred imported included indeed installed interested
involved limited located married named needed opened pleased qualified related required retired satisfied scared supported supposed surprised
tested tired trusted worried`.split(/\s+/));
var participle = (word) => Boolean(word && !NO_PASSIVE.has(word) && (PARTICIPLES.has(word) || /^[\p{L}\p{N}_]+ed$/u.test(word)));
function passive(text, _, language) {
  return sentences(text, language).flatMap(({ words }) => words.flatMap(({ key, start }, i) => {
    if (!TO_BE.has(key.toLowerCase())) return [];
    const [next, after] = [words[i + 1], words[i + 2]];
    const last3 = [next, ...!next?.address && /ly$/i.test(next?.key) ? [after] : []].find((w) => participle(w?.key.toLowerCase()));
    return last3 ? [{ offset: start, length: last3.end - start }] : [];
  }));
}
var COUNTED = /[^\s!"#$%&()*+,\-./:;<=>?@[\\\]^_`{|}~]+/g;
function readability(text, { readabilityWords, readabilityScore }, language) {
  return sentences(text, language).flatMap(({ start, words }) => {
    const read3 = prose(text.slice(start, words.at(-1)?.end)).join(" ");
    const count2 = read3.match(COUNTED)?.length ?? 0;
    const score = 4.75 * (read3.replace(/\s/g, "").length / count2) + 0.5 * count2 - 21.43;
    return count2 > readabilityWords && score > readabilityScore ? whole(words.find((w) => w.text !== SEGMENT_MARK)) : [];
  });
}
var syllables = (word) => Math.max(word.toLowerCase().replace(/(?<=[^aeiouyl])e$|(?<=[^aeiouylsxzcgh])es$|(?<=[^aeiouytd])ed$/, "").match(/[aeiouy]+/g)?.length ?? 0, 1);
var hardNote = (hard) => (lines) => {
  const read3 = beginning(lines).flatMap(({ id, text }) => sentences(text ?? "", "en").map(({ words: words2 }) => ({ id, words: words2.filter((w) => isWholeWord(w) && !isLink(w)) }))).filter(({ words: words2 }) => words2.length);
  if (!read3.length) return [];
  const words = read3.flatMap((sentence) => sentence.words);
  const perWord = words.reduce((sum, w) => sum + syllables(w.text), 0) / words.length;
  return hard(words.length / read3.length, perWord, words.map((w) => w.text), read3.length) ? whole(words[0]).map((found) => ({ id: read3[0].id, ...found })) : [];
};
var ease = (perSentence, perWord) => 206.835 - 1.015 * perSentence - 84.6 * perWord;
var readabilityNote = hardNote((perSentence, perWord) => ease(perSentence, perWord) < 70 || 0.39 * perSentence + 11.8 * perWord - 15.59 > 9);
var readabilitySlopless = hardNote((perSentence, perWord, words, count2) => ease(perSentence, perWord) < 61 || (5.8 * words.join("").replace(/[^\p{L}\p{N}]/gu, "").length - 29.6 * count2) / words.length - 15.8 > 12 || 0.4 * (perSentence + 100 * new Set(words.map((w) => w.toLowerCase()).filter((w) => syllables(w) > 2)).size / words.length) > 12);
var JOINED2 = /(?<![\p{L}\p{N}_/.@:'’-])\p{L}[\p{L}'’-]*\p{Ll}[.!?]+["”’)]*(?:[AI]|\p{Lu}[\p{L}'’-]*\p{Ll})(?![\p{L}\p{N}_])/gu;
var OPENS = /^["“'‘([]$/;
var SHORTENED = /^(?:approx|incl|resp|cont|dept|univ)$/;
function sentenceMarks(text, _, language) {
  const lines = sentences(text, language);
  const addresses = lines.flatMap(({ words }) => words.filter((w) => w.address));
  const joined = [...text.matchAll(JOINED2)].filter(({ 0: found, index }) => addresses.every((w) => w.end <= index || w.start >= index + found.length || w.text === found)).map(({ 0: found, index }) => ({ offset: index, length: found.length, message: "There is no space before this sentence." }));
  return [...joined, ...lines.flatMap(({ words }) => {
    const first = words.findIndex((w) => !OPENS.test(w.text));
    return words.flatMap((word, i) => {
      const [before, last3, next] = [words[i - 2], words[i - 1], words[i + 1]];
      if (word.text === "." && word.space && last3 && last3.text !== "." && (!next || next.space && next.text !== ".")) return [{ offset: last3.start, length: word.end - last3.start, message: "Remove the space before the full stop." }];
      const starts = i === first || word.space && last3 && (/^[!?]$/.test(last3.text) || last3.text === "." && !last3.space && /^\p{Ll}{4,}$/u.test(before?.text ?? "") && !SHORTENED.test(before.text));
      if (!starts || isLink(word) || !/^\p{Ll}[^\p{Lu}\p{N}]*$/u.test(word.text) || next?.text === ")" || word.text.length === 1 && next?.text === ".") return [];
      return [{ offset: word.start, length: word.text.length, message: "This sentence starts with a small letter." }];
    });
  })];
}
function outside(text, re) {
  const hits2 = [...text.matchAll(re)];
  const links = hits2.length ? sentences(text, "en").flatMap(({ words }) => words.filter(isLink)) : [];
  return hits2.filter(({ 0: hit, index }) => links.every((w) => w.end <= index || w.start >= index + hit.length));
}
var hitsIn = (lines, re) => lines.flatMap(({ id, text }) => text === null ? [] : outside(text, re).map(({ 0: hit, index }) => ({ id, hit, offset: index, length: hit.length })));
var rarer = (hits2, pairs, form) => pairs.flatMap((pair) => {
  const [one2, two] = pair.map((name) => hits2.filter(({ hit }) => form(hit) === name));
  if (!one2.length || !two.length) return [];
  return one2.length <= two.length ? one2.map((hit) => ({ ...hit, other: pair[1] })) : two.map((hit) => ({ ...hit, other: pair[0] }));
});
function spelling(words) {
  const pairs = (
    /** @type {[string, string][]} */
    words.split(" ").map((pair) => pair.split("/"))
  );
  const re = new RegExp(latin(`\\b(?:${pairs.flat().join("|")})\\b`), "giu");
  return (lines) => rarer(hitsIn(lines, re), pairs, (hit) => hit.toLowerCase()).map(({ id, offset, length, other }) => ({ id, offset, length, message: `This note also has "${other}". Use one spelling.` }));
}
var consistentSpellingLt = spelling("advisor/adviser analyse/analyze emphasise/emphasize finalise/finalize organise/organize recognise/recognize");
var consistentSpelling = spelling("centre/center chocolatey/chocolaty colour/color focussed/focused labour/labor learnt/learned organised/organized organising/organizing");
var consistentSpacing = (lines) => rarer(hitsIn(lines, /[.?!] {1,2}[\p{L}\p{N}_]/gu), [["1", "2"]], (hit) => String(hit.length - 2)).map(({ id, offset, length }) => ({ id, offset, length }));
var mixedQuotes = (lines) => (
  /** @type {[RegExp, RegExp, [string, string]][]} */
  [[/(?<!\p{N})"/gu, /[“”]/gu, ['"', "“"]], [/(?<!\p{N})'/gu, /[‘’]/gu, ["'", "’"]]].flatMap(([straight, curly, pair]) => {
    if (![straight, curly].every((re) => lines.some(({ text }) => text !== null && text.search(re) >= 0))) return [];
    return rarer([...hitsIn(lines, straight), ...hitsIn(lines, curly).map((hit) => ({ ...hit, hit: pair[1] }))], [pair], (hit) => hit);
  }).map(({ id, offset, length, other }) => ({ id, offset, length, message: `This note also has ${other} marks. Use one form.` }))
);
function exclamationMarks(lines) {
  const size = lines.reduce((sum, { text }) => sum + (text?.length ?? 0), 0);
  const allowed = Math.max(Math.ceil(size * 30 / 1e6), 2) - 1;
  return hitsIn(lines.filter(({ text }) => text?.includes("!")), /(?<![\p{L}\p{N}_])[\p{L}\p{N}_]+!/gu).slice(allowed, allowed + 1).map(({ id, offset, length }) => ({ id, offset, length }));
}
function straightQuotes(text) {
  return [...text.matchAll(/(?<![\p{L}\p{N}])"([^"]*)"/gu)].filter(([, inside]) => /^[\p{L}\p{N}\p{M}_\s]+$/u.test(inside)).map(({ 0: { length }, index }) => ({ offset: index, length }));
}
var isWholeWord = (w) => /^[\p{L}\p{N}]/u.test(w.text) && w.key !== "n't";
var tooLong = (words, most) => words.filter((w) => isLink(w) || isWholeWord(w)).length > most ? whole(words.find((w) => isWholeWord(w) && !isLink(w))) : [];
var sentenceLength = (text, { sentenceWords }, language) => sentences(text, language).flatMap(({ words }) => tooLong(words, sentenceWords));
var paragraphLength = (text, { paragraphWords }, language) => tooLong(sentences(text, language).flatMap(({ words }) => words), paragraphWords);
var KNOWN = new Set(`AAP ACPI ADR AIDC AIX ALPN AMQP API ARM ASAP ASCII ASP ATM AWQ AWS BIND BIOS BMC BMW BSL CDI CEO CIA CIDR CLI CNAME CPU CRI CSI CSS CSV CUDA CUPS CVE
DCGM DEBUG DHCP DNF DNS DOM DOS DPDK DPI DRL DSL DVD EIP ELB ERROR FAQ FBI FQDN FTP GAS GCC GCJ GDB GET GGUF GID GIF GIMP GNOME GNU GPL GPTQ GPU GRUB
GSAI GTK GUI GUID HTML HTTP HTTPS IAM IBM IDE IEEE III IOPS IOV ISO JAR JAXB JDBC JIB JMS JNLP JPA JPEG JSON JSX JTA JVM JWT KIE KVM LAN LDAP LDIF
LESS LGAI LLDB LLM LPAR LTS LUKS LVM MAC MBR MDS MLP MLX MQTT MUST NABSL NAT NET NFS NGINX NIC NLP NOT NOTE NTP NULL NVDA OADP OCI OEM OIDC OLM ORM
OSS OVN OVS PATH PDF PHP PID PIN PNG POSIX POST PPP PROM PTO PTP PVC PXE QEMU RADOS RAID RAM RAN RBAC RBD REPL REST RFC RGW RHEL RHOAS RHSSO ROM ROSA
RPM RSA SAML SAP SCC SCM SCSI SCSS SDK SEED SFTP SHA SMTP SOCKS SPEC SQL SRPM SSD SSH SSL SSO SSSD STM STS SVG SVN SWAT TBD TCP TIP TLS TODO TTL UDP
UEFI UID UNIX URI URL USA USB UTC UTF UUID VAR VDO VDSM VGA VII VIII VLAN VNC VPN WAN WCA WIPO XFS XII XML XSS YAML YUM YYYY ZIP ZTP`.split(/\s+/));
function acronyms(lines) {
  const known = new Set(KNOWN);
  for (const { text } of lines) for (const [, one2, two] of text?.matchAll(/\p{Ll} \((\p{Lu}{3,5})\)|(?<![\p{L}\p{N}_])(\p{Lu}{3,5}) \(\p{Lu}?\p{Ll}/gu) ?? []) known.add(one2 ?? two);
  return hitsIn(lines, /(?<![\p{L}\p{N}_])[A-Z]{3,5}(?![\p{L}\p{N}_])/gu).filter(({ hit }) => !known.has(hit) && !/^[IVX]+$/.test(hit) && known.add(hit)).map(({ id, offset, length }) => ({ id, offset, length }));
}
var headings = (lines) => lines.filter(({ type }) => type === "heading");
var NAMES = new Set(`Agroal Annobin Ansible Antora Asciidoctor Azure Bierner Bitbucket Bonjour Btrfs Bugzilla Camel Ceph Ciphertext Civetweb Classloader Cloudbursting
Cloudwashing Code Community Containerfile Containerfiles Cookiecutter Cosmos Ctrl Cygmon Datadog Dev Dex Docker Dockerfile Dockerfiles Dotnet Dyninst
Eclipse Electron Emmet Endevor Endian Esprima Exif Fabrice Failsafe Fernflower Flathub Flatpak Fluentd Flyway Fortran Funqy Git Gluster Gradle Graylog
Grayscale Hashicorp Helgrind Helm Hibernate Homebrew Infinispan Intelephense Istio Itanium Jakarta Jandex Java Jave Jira Jolokia Joyent Keycloak Kibana
Kind Knative Knowledgebase Kogito Kompose Kubernetes Kubespray Kylin Laravel Linux Liquibase Logstash Lombok Makefile Mandrel Marketplace Mattermost
Maven Microsoft Middleware Minikube Minishift Mirantis Mockito Nagios Narayana Neoverse Netty Newdoc Nginx Podman Productize Productized Prometheus
Pytorch Qt Quarkiverse Quarkus Quiltflower Qute Receptor Redis Redistributions Sakila Semeru Shadowman Spotify Studio Suchow System Tekton Telekom
Temurin Tensorflow Texinfo Toolset Traefik Uber Vale Valgrind Velero Visual Webview Webviews Wildfly Windows Woopra Wordpress Yana Yeoman Zowe`.split(/\s+/));
var LONG_NAMES = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${`Red Hat Advanced Cluster Management for Kubernetes|Red Hat Advanced Cluster Management|Red Hat Enterprise Linux Lightspeed|
Red Hat Ansible Automation Platform|Red Hat OpenShift Cluster Manager|Proof Key for Code Exchange|Windows Subsystem for Linux|
Automation Services Catalog|Red Hat Ansible Lightspeed|Basic HTTP authentication|Cloud Credential Operator|Open Container Initiative|
Software Development Kits|Service Binding Operator|Software Development Kit|Certificate Authorities|Private Automation Hub|Automation Controller|
Basic authentication|Event-Driven Ansible|GitLab Code Quality|Red Hat Marketplace|Technology Preview|JBoss Log Manager|Flatpak Builder|Automation Mesh|
OpenID Connect|Podman Desktop|Ansible Galaxy|Automation Hub|Bouncy Castle|GitHub Action|JBoss Logging|Ruby on Rails|Ansible Tower|Window Maker|Red Hat`.replaceAll("\n", "")})(?![\\p{L}\\p{N}_])`, "gu");
var headingCapitals = (lines) => headings(lines).flatMap(({ id, text }) => {
  const words = prose(text ?? "").join(" ").replace(LONG_NAMES, (name) => name.replace(/\S+/g, "X1")).replace(/^[^\p{L}]+/u, "").match(/:|[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
  const later = words.filter((word, i) => i && word !== ":" && words[i - 1] !== ":" && /^\p{L}[\p{Ll}'’-]*$/u.test(word) && word !== "I" && !NAMES.has(word));
  const extra = later.filter((word) => /^\p{Lu}/u.test(word));
  if (extra.length * 5 <= words.length || later.some((word) => word.length > 3 && !extra.includes(word))) return [];
  return whole(firstWord(text ?? "")).map((found) => ({ id, ...found }));
});
var headingEnd = (lines) => hitsIn(headings(lines), /(?<=[\p{L}\p{N}])[.!?:](?=\s*$)/gu).map(({ id, offset, length }) => ({ id, offset, length }));
var NO_GERUND = `string spring ring bring thing swing ping cling fling sling sting wing wring king everything something nothing anything during existing underlying corresponding
remaining outstanding preceding overarching forthcoming longstanding following interesting competing overwhelming overlapping lingering missing leading pending`.replace(/\s/g, "|");
var headingWording = (lines) => (
  /** @type {[RegExp, string][]} */
  [
    [/(?<![\p{L}\p{N}_])[A-Z]{2,4}(?![\p{L}\p{N}_])/gu, "Avoid an acronym in a heading."],
    [/(?<=:\s)\p{Ll}/gu, "Consider a capital after the colon."],
    [new RegExp(`^(?!(?:${NO_GERUND})(?![\\p{L}\\p{N}_]))[\\p{L}\\p{N}_]+ing(?![\\p{L}\\p{N}_])`, "giu"), 'Consider the plain verb, such as "Install" for "Installing".'],
    [/^how to(?![\p{L}\p{N}_])/giu, "Consider the action as the start of this heading."],
    [/^(?:faqs?|frequently asked questions)(?![\p{L}\p{N}_])/giu, "Consider each answer at the place where readers look for it."]
  ].flatMap(([re, message]) => hitsIn(headings(lines), re).map(({ id, offset, length }) => ({ id, offset, length, message })))
);

// src/coderules/slop.js
var slop_exports = {};
__export(slop_exports, {
  artifacts: () => artifacts,
  brandParade: () => brandParade,
  connectorStarts: () => connectorStarts,
  dashes: () => dashes,
  decoration: () => decoration,
  dramaticFragment: () => dramaticFragment,
  evenList: () => evenList,
  evenRhythm: () => evenRhythm,
  hedgeInBrackets: () => hedgeInBrackets,
  negationRun: () => negationRun,
  nounHeavySentence: () => nounHeavySentence,
  questionAnswer: () => questionAnswer,
  sameStart: () => sameStart,
  shortLeadIn: () => shortLeadIn,
  shortSentences: () => shortSentences,
  stackedHedges: () => stackedHedges,
  threeItems: () => threeItems
});
var ITEM = "\\p{L}[\\p{L}\\p{N}_-]*(?: [\\p{L}\\p{N}_-]+){0,2}?";
var THREE = new RegExp(`(?<![\\p{L}\\p{N}_-])(${ITEM}), (${ITEM}),? (?:und|oder|sowie|and|or) (${ITEM})(?![\\p{L}\\p{N}_-])`, "gu");
var KNOWN2 = new Set("daten zahlen fakten name vorname nachname straße plz ort rot gelb grün jahre monate tage stunden minuten".split(" "));
var PARTICLES = new Set(`aus an auf ab bei durch für gegen in mit nach ohne über um unter von vor zu dann auch noch nur so da hier dort
the a to of on with for it is then too also`.split(/\s+/));
var capital = (item) => /^\p{Lu}/u.test(
  /** @type {string} */
  item.split(" ").at(-1)
);
function threeItems(line, _, language) {
  const text = plain(line);
  return [...text.matchAll(THREE)].flatMap(({ 0: match2, 1: first, 2: second, 3: third, index }) => {
    const cut = second.includes(" ") ? 0 : first.lastIndexOf(" ") + 1;
    const items = [first.slice(cut), second, third];
    const [start, end] = [index + cut, index + match2.length];
    if (items.some((item) => /\p{N}/u.test(item) || PARTICLES.has(item.toLowerCase())) || items.filter((item) => KNOWN2.has(item.toLowerCase())).length > 1) return [];
    if (text.slice(0, start).trimEnd().endsWith(",") || /^\s*,\s*\S/.test(text.slice(end))) return [];
    const same = language === "en" ? items.every((item) => item.split(" ").length < 3) : items.every(capital) || !items.some((item) => item.includes(" ") || capital(item));
    return same ? [{ offset: start, length: end - start }] : [];
  });
}
var dashes = (line) => [...plain(line).matchAll(/—|(?<=[\p{L}\p{N}_][ \u00A0])(?:–|--?)(?=[ \u00A0][\p{L}\p{N}_])/gu)].map(({ 0: dash, index }) => ({ offset: index, length: dash.length }));
var asks = (s) => /\?["“”»«')\]]*$/.test(s.text);
var questionAnswer = (line, _, language) => parts(line, language).flatMap((s, i, all) => asks(s) && s.words.length <= 8 && all[i + 1] && !asks(all[i + 1]) ? whole(s.first) : []);
function runs(list, test, least) {
  const groups = [[]];
  for (const item of list) {
    if (test(item)) groups.at(-1).push(item);
    else groups.push([]);
  }
  return groups.filter((group) => group.length >= least);
}
var shortSentences = (line, _, language) => runs(parts(line, language), (s) => s.words.length > 0 && s.words.length <= 5 && !asks(s) && !s.link, 3).flatMap(([s]) => whole(s.first));
var NEGATIONS = new Set("kein keine keinen keiner keines nicht ohne no not never nie".split(" "));
var negationRun = (line, _, language) => runs(parts(line, language), (s) => NEGATIONS.has(s.words[0]?.toLowerCase()) && s.words.length <= 10, 2).flatMap(([s]) => whole(s.first));
var termsOf = (terms, language) => language ? terms[language] : [...terms.de, ...terms.en];
function countTerms(text, terms) {
  const words = ` ${(text.toLowerCase().match(WORD2) ?? []).join(" ")} `;
  return terms.reduce((sum, term) => sum + words.split(` ${term} `).length - 1, 0);
}
var HEDGES2 = {
  de: [
    "vielleicht",
    "möglicherweise",
    "eventuell",
    "unter umständen",
    "gegebenenfalls",
    "wohl",
    "vermutlich",
    "scheinbar",
    "anscheinend",
    "gewissermaßen",
    "in gewisser weise",
    "tendenziell",
    "potenziell",
    "potentiell",
    "könnte",
    "könnten",
    "dürfte",
    "dürften",
    "mag",
    "durchaus",
    "irgendwie",
    "relativ",
    "eher"
  ],
  en: ["perhaps", "maybe", "might", "could", "arguably", "possibly", "seemingly", "potentially", "somewhat", "likely", "may", "conceivably", "presumably"]
};
var stackedHedges = (line, _, language) => parts(line, language).flatMap((s) => countTerms(s.text, termsOf(HEDGES2, language)) >= 3 ? whole(s.first) : []);
var QUALIFIERS = {
  de: [
    "zumindest",
    "in der regel",
    "meistens",
    "meist",
    "oft",
    "häufig",
    "natürlich",
    "gewissermaßen",
    "wenn auch",
    "auch wenn",
    "in den meisten fällen",
    "mehr oder weniger",
    "teilweise",
    "im idealfall",
    "bis zu einem gewissen grad",
    "sofern",
    "jedenfalls"
  ],
  en: ["at least", "of course", "admittedly", "arguably", "in most cases", "usually", "often", "to some extent", "more or less", "ideally"]
};
var hedgeInBrackets = (line, _, language) => [...plain(line).matchAll(/\(([^()]{3,140})\)/g)].filter(([, inside]) => countTerms(inside, termsOf(QUALIFIERS, language))).map(({ 0: match2, index }) => ({ offset: index, length: match2.length }));
var NOUN2 = /(?<![\p{L}\p{N}_])[A-ZÄÖÜ][a-zäöüß]{3,}(?:ung|heit|keit|ion|ität|ierung|ismus|nahme)(?:en)?(?![\p{L}\p{N}_])/gu;
var nounHeavySentence = (line) => parts(line, "de").flatMap((s) => {
  const nouns = s.text.match(NOUN2)?.length ?? 0;
  return nouns >= 4 && nouns / s.words.length >= 0.2 ? whole(s.first) : [];
});
var BRAND = /(?<![\p{L}\p{N}_])(?:Netflix|Uber|Airbnb|Amazon|Apple|Google|Tesla|Kodak|Nokia|Blockbuster|Spotify|Facebook|Meta|Microsoft|OpenAI|Nvidia|Zalando|SAP|BlackBerry|Quelle|Schlecker)(?![\p{L}\p{N}_])/gu;
var brandParade = (line, _, language) => parts(line, language).flatMap((s) => new Set(s.text.match(BRAND)).size >= 3 ? whole(s.first) : []);
var INVISIBLE = /[\u200B-\u200D\u2060-\u2064\uFEFF\u00AD\u202A-\u202E\u2066-\u2069\uFE00-\uFE0F\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/u;
var CITATION = /【[^】]{0,60}】|:?contentReference\[oaicite:\d+\](?:\{[^}]*\})?|\[oaicite:\d+\]|(?<![\p{L}\p{N}_])turn\d+(?:search|news|view|fetch)\d+(?![\p{L}\p{N}_])|[?&]utm_source=(?:chatgpt\.com|openai|copilot\.com|perplexity(?:\.ai)?|gemini)[^\s)\]"'>]*/gu;
var artifacts = (line) => [...withHidden(line, INVISIBLE), ...[...line.matchAll(CITATION)].map(({ 0: match2, index }) => ({ offset: index, length: match2.length }))];
var paragraphs = (lines, language) => beginning(lines).filter(isParagraph).map(({ id, text }) => parts(
  /** @type {string} */
  text,
  language
).map((s) => ({ id, ...s })));
function shortLeadIn(lines, _, language) {
  const found = paragraphs(lines, language).flat().flatMap(({ id, start, text }) => {
    const [, lead, rest] = text.match(/^((?:\S+\s+){0,4}\S+?):\s+(.+)$/s) ?? [];
    return lead && !/\d:\d/.test(lead) && Number(rest.match(WORD2)?.length) >= 6 ? [{ id, offset: start, length: lead.length + 1 }] : [];
  });
  return found.length > 1 ? found : [];
}
function sameStart(lines, _, language) {
  const all = paragraphs(lines, language).flat();
  const starts = all.map(({ words: [one2, two] }) => two && `${one2} ${two}`.toLowerCase());
  return all.flatMap(({ id, first }, i) => starts[i] && starts[i] !== starts[i - 1] && starts[i] === starts[i + 1] && starts[i] === starts[i + 2] ? whole(first).map((f) => ({ id, ...f })) : []);
}
function evenRhythm(lines, _, language) {
  const all = paragraphs(lines, language);
  const sizes = all.map((sentences2) => sentences2.map(({ words }) => words.length));
  const found = even(sizes.flat().filter((n) => n >= 3), 8, 0.3) || even(sizes.map((s) => s.reduce((a, b) => a + b, 0)).filter((n) => n >= 15), 4, 0.15);
  const start = all.flat().find(({ first }) => first);
  return found && start ? whole(start.first).map((f) => ({ id: start.id, ...f })) : [];
}
var CONNECTORS = {
  de: ["Darüber hinaus", "Zudem", "Außerdem", "Ferner", "Des Weiteren", "Zusätzlich", "Überdies", "Ebenso", "Gleichzeitig", "Nicht zuletzt", "Hinzu kommt", "Dabei", "Folglich", "Somit", "Daher"],
  en: ["Furthermore", "Moreover", "Additionally", "In addition", "Also", "Likewise", "Consequently", "Thus", "Hence", "Notably"]
};
function connectorStarts(lines, _, language) {
  const connector = new RegExp(`^(?:${termsOf(CONNECTORS, language).join("|")})(?=[ ,])`);
  const found = paragraphs(lines, language).flat().flatMap(({ id, start, text }) => (text.match(connector) ?? []).map((match2) => ({ id, offset: start, length: match2.length })));
  return found.length > 1 ? found : [];
}
var once = (found) => {
  const seen = /* @__PURE__ */ new Set();
  return found.filter(({ id, offset }) => seen.size < seen.add(`${id}:${offset}`).size);
};
var PAIRS2 = [[/\bErstens\b/, /\bZweitens\b/], [/\bFirst(?:ly)?,/, /\bSecond(?:ly)?,/], [/\b(?:Der|Die|Das) erste\b/, /\b(?:Der|Die|Das) zweite\b/], [/\bThe first\b/, /\bThe second\b/]];
function evenList(lines) {
  const read3 = beginning(lines);
  const texts = read3.map(({ text }) => plain(text ?? ""));
  const found = [];
  for (let i = 0; i < read3.length; i++) {
    if (!isItem(read3[i])) continue;
    const { depth } = read3[i];
    const [start, sizes] = [
      i,
      /** @type {number[]} */
      []
    ];
    let count2 = 0;
    for (; i < read3.length && (isItem(read3[i]) || read3[i].depth > depth && (read3[i].text === null || texts[i].trim())); i++) {
      if (!isItem(read3[i])) continue;
      if (read3[i].depth === depth) count2++;
      sizes.push((texts[i].match(WORD2)?.length ?? 0) + Number(read3[i].type === "olist"));
    }
    i--;
    if ((i + 1 < read3.length || isRead(lines)) && [3, 5, 7, 10].includes(count2) && Math.min(...sizes) > 0 && Math.max(...sizes) <= 1.5 * Math.min(...sizes)) found.push(...markLine(read3[start]));
  }
  const place = (re) => {
    const i = texts.findIndex((text) => re.test(text));
    const match2 = texts[i]?.match(re);
    return match2 && { i, offset: Number(match2.index), length: match2[0].length };
  };
  for (const [first, second] of PAIRS2) {
    const [a, b] = [place(first), place(second)];
    if (a && b && (a.i < b.i || a.i === b.i && a.offset < b.offset)) found.push({ id: read3[a.i].id, offset: a.offset, length: a.length });
  }
  return once(found);
}
var EMOJI = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF\u2B50]/u;
var ARROW = /[→⇒➜➔➡⟶↳]/g;
function decoration(lines) {
  const read3 = beginning(lines);
  const items = runs(read3, (line) => isItem(line) && line.bold.some(([start, end]) => end > start && !line.text?.slice(0, start).trim()), 2).flatMap(([line]) => markLine(line));
  return once([...items, ...read3.flatMap((line) => {
    const { id, type, bold } = line;
    const text = line.text ?? "";
    const emoji = text.match(EMOJI);
    const sign = emoji && (type === "heading" || [...text.slice(0, emoji.index)].length < 4) ? [{ id, offset: Number(emoji.index), length: emoji[0].length }] : [];
    const arrows = [...plain(text).matchAll(ARROW)].map(({ index }) => ({ id, offset: index, length: 1 }));
    return [...sign, ...arrows, ...isParagraph(line) && bold.filter(([start, end]) => end > start).length >= 3 ? markLine(line) : []];
  })]);
}
function dramaticFragment(lines) {
  const filled = beginning(lines).flatMap((line) => {
    const text = plain(line.text ?? "");
    return text.trim() ? [{ line, text }] : [];
  });
  return filled.slice(1).flatMap(({ line, text }) => {
    const words = text.match(WORD2)?.length ?? 0;
    return isParagraph(line) && words > 0 && words <= 4 && /[.!?…]\s*$/.test(text) && withoutLinks(
      /** @type {string} */
      line.text
    ) === line.text ? markLine(line) : [];
  });
}

// src/coderules/slopless.js
var slopless_exports = {};
__export(slopless_exports, {
  actuallyOveruse: () => actuallyOveruse,
  affirmationClosers: () => affirmationClosers,
  authorityPadding: () => authorityPadding,
  blameReframe: () => blameReframe,
  bodyActionDensity: () => bodyActionDensity,
  boilerplateConclusion: () => boilerplateConclusion,
  boilerplateFraming: () => boilerplateFraming,
  clockTimes: () => clockTimes,
  colonReveal: () => colonReveal,
  complexWords: () => complexWords,
  componentAssignment: () => componentAssignment,
  contrastiveAphorism: () => contrastiveAphorism,
  curlyQuotes: () => curlyQuotes,
  demonstrativeEmphasis: () => demonstrativeEmphasis,
  emDashes: () => emDashes,
  emotionTelling: () => emotionTelling,
  emptyBeat: () => emptyBeat,
  emptyEmphasis: () => emptyEmphasis,
  exclamationDensity: () => exclamationDensity,
  falseQuestion: () => falseQuestion,
  formalTransitionDensity: () => formalTransitionDensity,
  formulaicChallenge: () => formulaicChallenge,
  fragmentStacking: () => fragmentStacking,
  hedgePair: () => hedgePair,
  hiddenCharacters: () => hiddenCharacters,
  lessonFraming: () => lessonFraming,
  llmOpeners: () => llmOpeners,
  lowInformationBeatDensity: () => lowInformationBeatDensity,
  negationReframe: () => negationReframe,
  observerGuidance: () => observerGuidance,
  paragraphSentences: () => paragraphSentences,
  perceptionVerbDensity: () => perceptionVerbDensity,
  placeholders: () => placeholders,
  quietlyOveruse: () => quietlyOveruse,
  recommendedTerms: () => recommendedTerms,
  repeatedPredicateEnd: () => repeatedPredicateEnd,
  repeatedSentenceStarts: () => repeatedSentenceStarts,
  requiredTerms: () => requiredTerms,
  responseWrapper: () => responseWrapper,
  semanticThinness: () => semanticThinness,
  sentenceCase: () => sentenceCase,
  significanceDensity: () => significanceDensity,
  softeningLanguage: () => softeningLanguage,
  stockWords: () => stockWords,
  stockWordsDensity: () => stockWordsDensity,
  summativeCloser: () => summativeCloser,
  superficialAnalysis: () => superficialAnalysis,
  tripleSentenceRepeat: () => tripleSentenceRepeat,
  tripleWordRepeat: () => tripleWordRepeat,
  uncitedAuthority: () => uncitedAuthority,
  universalizingClaims: () => universalizingClaims,
  wordRepetition: () => wordRepetition
});

// src/coderules/thinness.js
var THIN = {
  "abstract-agency-personification": {
    mode: "contains",
    most: 34,
    broad: true,
    linked: true,
    templates: `{abstractAgent} seemed to {cognitionVerb} that {emptyShift}|{abstractAgent} was {speechVerb} that {emptyInstitutionalClaim}|{abstractAgent} was asking for {softAnswer}|
{abstractAgent} knew it needed to {identityChange}|{abstractAgent} wanted to become {selfEvaluation}|{abstractAgent} had been waiting for {abstractPayoff} to {becomingVerb}|
{abstractContainer} held {humanGroup} until {abstractPayoff} arrived|{abstractMeaning} lives in what it {availabilityVerb}|{abstractSilence} in {technicalSurface} said {emptyComparison}|
{roadmapSubject} stopped being a plan and started becoming {abstractStructure}|{pathSubject} is obvious once {abstractObstacle} is no longer allowed to lead|
{opportunitySubject} is to let {abstractWork} teach us what {abstractWork} is|{answerSubject} was always closer than {abstractSearch} made it seem|{abstractAgent} asks for {identityRequest}|
something opens when {softCondition}`,
    slots: {
      abstractAgent: "the brand|the conversation|the dashboard|the data|the decision|the energy|the market|the moment|the next level|the product|the room|the roadmap|the strategy|the system|the work",
      cognitionVerb: "know|realize|remember|understand",
      emptyShift: "something important was beginning to shift|something needed to change|the next chapter was ready|the work was becoming clearer",
      speechVerb: "asking|saying|whispering",
      emptyInstitutionalClaim: "the organization had outgrown its old questions|the work was ready for a different answer|the system was ready to become more human",
      softAnswer: "a more human answer|a more honest answer|a more intentional answer",
      identityChange: "stop performing and start belonging|stop optimizing and start listening|stop scaling and start meaning something",
      selfEvaluation: "more honest with itself|more human|more intentional|what it was meant to be",
      abstractPayoff: "alignment|clarity|courage|meaning|possibility|purpose",
      becomingVerb: "arrive|become what it was always becoming|show up|take shape",
      abstractContainer: "the conversation|the moment|the room|the work",
      humanGroup: "everyone|the group|the team|them|us",
      abstractMeaning: "the meaning of the decision|the truth of the moment|the value of the work",
      availabilityVerb: "makes available|opens|reveals",
      abstractSilence: "the silence|the quiet",
      technicalSurface: "the dashboard|the report|the room",
      emptyComparison: "more than the metrics could say|more than the numbers could explain|what the strategy could not admit",
      roadmapSubject: "the roadmap|the plan|the strategy",
      abstractStructure: "a permission structure|a listening structure|a possibility structure",
      pathSubject: "the path forward|the way through",
      abstractObstacle: "the noise|the old story|the old question",
      opportunitySubject: "the real opportunity|the next opportunity",
      abstractWork: "the work|the process|the system",
      answerSubject: "the answer|the solution|the truth",
      abstractSearch: "the search|the question|the work",
      identityRequest: "a version of you that can hold more truth|a version of us that can hold more complexity|a version of the team that can hold more ambiguity",
      softCondition: "you stop forcing the answer and start honoring the question|the old story stops leading the room|the work stops trying to prove itself"
    }
  },
  "abstract-contrast": {
    mode: "full",
    most: 12,
    templates: `{abstractSubject} is not {abstractObject} it is {abstractObject}|{abstractSubject} is not about {abstractObject} it is about {abstractObject}|
{abstractSubject} {metaphorVerb} in {abstractObject} not in {abstractObject}|this is not {abstractObject} this is {abstractObject}|the point is not {abstractObject} the point is {abstractObject}`,
    slots: {
      abstractSubject: "prevention|healing|growth|trust|leadership|connection|confidence|discipline|change|repair|the work|the lesson|the answer|the process|the practice|the point|the problem",
      abstractObject: `control|clarity|repair|practice|consistency|rehearsal|the lecture|the lesson|the work|the process|the outcome|the mindset|the rhythm|the pattern|the storm|the quiet|the answer|the point|the performance`,
      metaphorVerb: "lives|lands|starts|sits|rests|belongs|shows up"
    }
  },
  "abstract-metaphor-claim": {
    mode: "contains",
    most: 42,
    broad: true,
    templates: `{abstractSubject} {metaphorVerb} in {abstractObject}|{abstractSubject} {metaphorVerb} mostly in {abstractObject}|{abstractSubject} {metaphorVerb} inside {abstractObject}|
{abstractSubject} {metaphorVerb} after {abstractObject}|{abstractSubject} {metaphorVerb} with {abstractObject}|{abstractSubject} {linkingVerb} {abstractComplement}|
{artifactSubject} {metaphorVerb} its {answerNoun} to {abstractDestination}|{artifactSubject} {linkingVerb} wearing a {surfaceNoun} over an {emptyNoun}|
{artifactSubject} {metaphorVerb} like a {humanRole} after a {vagueEvent}|{abstractSubject} {linkingVerb} {infrastructureNoun} with {abstractObject}|{abstractSubject} behaves like a {filterNoun}|
{artifactSubject} adds another {layerNoun} to {diagnosisObject}|{artifactSubject} add another {layerNoun} to {diagnosisObject}|full: {identityArtifact} {linkingVerb} the {artifactRole}|
full: the {identityArtifact} {linkingVerb} the {artifactRole}|full: {identityArtifact} {linkingVerb} the {artifactRole} now|full: the {identityArtifact} {linkingVerb} the {artifactRole} now|
full: {audiencePreposition} the {automatedAudience} the {identityArtifact} {linkingVerb} the {artifactRole}|
full: {audiencePreposition} the {automatedAudience} {identityArtifact} {linkingVerb} the {artifactRole}|
full: {audiencePreposition} the {automatedAudience} {audienceActivity} the {identityArtifact} {linkingVerb} the {artifactRole}|
full: {audiencePreposition} the {automatedAudience} {audienceActivity} {identityArtifact} {linkingVerb} the {artifactRole}`,
    slots: {
      abstractSubject: `ai visibility|ai assistants|average rank|crawler access|prevention|problem solving|trust|clarity|repair|growth|change|resilience|confidence|connection|discipline|leadership|healing|progress|safety|
accountability|momentum|consistency|daily life|the answer|the brand|the page|the work|the lesson|the process|the practice|the relationship`,
      metaphorVerb: "lives|lands|sits|starts|belongs|rests|moves|breathes|travels|vanishes|disappears|outsources|cannot outsource|can't outsource|arrives|settles|grows|shows up|takes root|holds",
      artifactSubject: "ai overviews|content|structured data|the answer|the brand|the business|the page|the post|the report|visibility",
      identityArtifact: "feed|page|prompt|dashboard|database|index|schema|metadata|report|spreadsheet|interface|pipeline|model|content",
      artifactRole: "product|strategy|decision|answer|business|brand|storefront|market|distribution|experience|work|source of truth",
      audiencePreposition: "for|to",
      automatedAudience: "agent|ai assistant|algorithm|assistant|crawler|machine|model|ranking system|recommendation engine|search agent",
      audienceActivity: "choosing the product|doing the shopping|making the decision|ranking the results|reading the page",
      abstractObject: `consequences|diagnosis|rehearsal|repair|practice|consistency|attention|patience|discipline|the work|the process|the lesson|the moment|the pattern|the relationship|the conversation|the storm|the quiet|
the rhythm|metadata`,
      linkingVerb: "is|was|becomes|became|remains",
      abstractComplement: "a steadier rhythm|a quieter practice|a different kind of repair|a form of rehearsal|a kind of discipline|a daily practice|the real curriculum|the actual work",
      answerNoun: "answer|explanation|job|meaning|proof|substance",
      abstractDestination: "metadata|schema|the plugin panel|the spreadsheet|the dashboard|the tool",
      surfaceNoun: "clean jacket|fancy jacket|nice jacket|sharp jacket|polished jacket",
      emptyNoun: "empty shirt|empty body|empty page|empty shell|hollow shell",
      humanRole: "contractor|consultant|vendor|agency|freelancer",
      vagueEvent: "vague scope call|vague kickoff|bad kickoff|loose briefing|messy handoff",
      infrastructureNoun: "plumbing|machinery|scaffolding",
      filterNoun: "trust filter|qualification filter|credibility filter|source filter",
      layerNoun: "layer|dimension|surface",
      diagnosisObject: "the diagnosis|the report|the audit|the decision|the analysis"
    }
  },
  "abstract-personification-line": {
    mode: "contains",
    most: 24,
    broad: true,
    templates: `{abstractSubject} had no place in {thinContainer}|{abstractSubject} entered {socialPlace}|{abstractSubject} moved through {socialPlace}|{abstractSubject} took over {socialPlace}`,
    slots: {
      abstractSubject: "fear|sadness|doubt|panic|regret|shame|certainty|hope|pressure",
      thinContainer: "her schedule|his schedule|their schedule|the plan|the room",
      socialPlace: "the room|the conversation|the meeting|the call|the review|the table"
    }
  },
  "body-emotion-shorthand": {
    mode: "contains",
    most: 80,
    broad: true,
    templates: `{bodySubject} {feltVerb} {bodySensation}|{bodySubject} {bodyReactionVerb}|{bodySubject} {bodyReactionVerb} {bodyReactionModifier}|{bodySubject} {feltVerb} like {weightImage}|
{objectSubject} {feltVerb} like {weightImage}|{breathSubject} caught in {throatTarget}`,
    slots: {
      bodySubject: `her chest|his chest|my chest|their chest|cassia's chest|her stomach|his stomach|cassia's stomach|cassia's throat|her shoulders|his shoulders|her throat|his throat|her ribs|his ribs|her paws|his paws|
my paws|her heart|his heart|my heart`,
      feltVerb: "felt|went",
      bodyReactionVerb: "tightened|dropped|sank|closed|clenched|knotted|went tight",
      bodyReactionModifier: "hard|again|at once|all at once",
      bodySensation: "a sudden heavy thump|a heavy thump|heavy|cold|tight|small|hollow|strange",
      weightImage: "a weight|a stone|a rock|lead|ice",
      objectSubject: "the badge on her chest|the badge on his chest|the silver badge on her chest|the silver badge on his chest|the medal on her chest|the medal on his chest",
      breathSubject: "her breath|his breath|my breath|cassia's breath",
      throatTarget: "her throat|his throat|my throat|their throat"
    }
  },
  "body-knows": {
    mode: "contains",
    most: 80,
    linked: true,
    templates: `{wisdomSubject} {wisdomVerb}|{wisdomSubject} {wisdomVerb} {genericObject}|{wisdomSubject} {wisdomVerb} what {genericSubject} {thinPredicate}|
{wisdomSubject} {wisdomVerb} long before {mindSubject} {mindVerb}|{wisdomSubject} becomes the map when {mindSubject} is still {abstractMotion}|
{cellsSubject} recognize the difference between {abstractState} and {abstractState}`,
    slots: {
      wisdomSubject: "the body|your body|her body|his body|their body|the mind|your nervous system|the nervous system|the breath|your breath",
      wisdomVerb: "knows|knew|remembers|remembered|learns|learned|notices|noticed|softens|settles",
      genericObject: "the pattern|the truth|the difference|what matters|what it knows|what happens often",
      genericSubject: "it|we|you|the mind|the heart",
      thinPredicate: "needs|wants|knows|has been carrying|is ready to release",
      mindSubject: "the mind|your mind|her mind|his mind",
      mindVerb: "admits it|understands|catches up|can explain it",
      abstractMotion: "arguing with the road|arguing with the truth|chasing the old answer",
      cellsSubject: "your cells|the cells",
      abstractState: "achievement|alignment|certainty|permission|progress"
    }
  },
  "deictic-summary": {
    mode: "contains",
    most: 80,
    broad: true,
    templates: `full: {deicticCopula} the {summaryNoun}|full: {deicticCopula} the {evaluativeAdjective} {summaryNoun}|full: {deicticSubject} {linkingVerb} the {summaryNoun}|
connector: {deicticSubject} {linkingVerb} the {summaryNoun}|full: {deicticSubject} {linkingVerb} the {evaluativeAdjective} {summaryNoun}|
{deicticSubject} {linkingVerb} the {summaryNoun} that {thinPredicate}|{deicticSubject} {linkingVerb} the {summaryNoun} {genericAudience} {reactionVerb}|{deicticSubject} {summaryVerb} the {summaryNoun}|
{deicticSubject} {summaryVerb} the {evaluativeAdjective} {summaryNoun}|{deicticSubject} {meaningVerb} {summaryNoun}|{deicticSubject} {explanationVerb} {summaryNoun}|
{deicticSubject} {explanationVerb} the {summaryNoun}|{deicticSubject} {speechVerb} {deicticSubject} {linkingVerb} the {summaryNoun}|
{deicticSubject} {meaningVerb} {abstractSubject} {linkingVerb} {weakJudgment}|{deicticSubject} {explanationVerb} why {abstractSubject} {abstractVerb}|
{deicticSubject} {explanationVerb} how {abstractSubject} {abstractVerb}|{deicticSubject} means the {artifactNoun} has to {thinObligation}|
{deicticSubject} means the {artifactNoun} has to contain {abstractObject} worth {abstractGerund}|{deicticSubject} {linkingVerb} the kind of {summaryNoun}|
{deicticSubject} {linkingVerb} the type of {summaryNoun}|{deicticSubject} fits the {abstractSituation}|{deicticSubject} {changeVerb} the {changeObject}|
{deicticSubject} {linkingVerb} where {abstractSubject} {abstractVerb}|{deicticSubject} {linkingVerb} how {abstractSubject} {abstractVerb}|
{deicticSubject} {linkingVerb} why {abstractSubject} {importanceVerb}|{deicticSubject} {linkingVerb} where {abstractSubject} {startVerb}|
{deicticSubject} {linkingVerb} the reason {abstractSubject} {importanceVerb}`,
    slots: {
      deicticCopula: "that is|this is|it is|that's|this's|it's",
      deicticSubject: "that|this|it",
      linkingVerb: "is|was",
      evaluativeAdjective: "real|strange|deeper|hard|quiet|simple|honest|actual|central|boring|useful|missing|whole|right|wrong|entire",
      summaryNoun: `part|piece|promise|truth|lesson|point|reward|nature|invitation|shift|work|report|decision|decisions|fix|problem|question|audit question|strategy|plan|surface|layer|source material|issue|signal|reason|
takeaway|ask|bet|deal|job|test|story|requirement|request`,
      summaryVerb: "changes|changed|shifts|shifted",
      changeVerb: "changes|changed|reshapes|reframes",
      changeObject: "brief|page brief|report|plan|strategy|conversation|decision",
      abstractSituation: "world|world we are in|moment|reality|new reality|search reality|context",
      meaningVerb: "means|meant|does not mean|doesn't mean",
      explanationVerb: "shows|showed|explains|explained|proves",
      speechVerb: "says|said|tells|told",
      weakJudgment: "useless|useful|simple|enough|wrong|right|dead|alive",
      artifactNoun: "article|content|draft|page|post|report|source",
      thinObligation: "be useful|stand alone|carry the answer|contain the signal|contain the useful part",
      abstractObject: "source material|evidence|detail|context|substance|signal",
      abstractGerund: "retrieving|citing|sharing|remembering",
      genericAudience: "nobody|people|fans|everyone|most people|teams|leaders",
      reactionVerb: "wants to hear|love|loves|miss|misses|forget|forgets|avoid|avoids",
      thinPredicate: "matters|changes everything|makes the difference|survives|does the work",
      abstractSubject: `progress|trust|clarity|content|engagement|source material|the work|the shift|the lesson|the story|the answer|the focus|the strategy|the plan|the problem|the solution|the report|the decision|everything`,
      abstractVerb: "lives|starts|begins|happens|changes|settles|works|matters|moves",
      importanceVerb: "matters|works|changes|counts|sticks",
      startVerb: "starts|begins|begins to feel different|happens|shows up|takes root"
    }
  },
  "different-job-summary": {
    mode: "full",
    most: 8,
    templates: `{deicticSubject} {linkingVerb} a different {genericWorkNoun}`,
    slots: {
      deicticSubject: "that|this|it",
      linkingVerb: "is|was",
      genericWorkNoun: "job|problem|question|conversation"
    }
  },
  "emotion-as-substance": {
    mode: "contains",
    most: 14,
    templates: `the {abstractEmotion} finally {substanceMotion} out of {bodyContainer}|the {abstractEmotion} {substanceMotion} out of {bodyContainer}|{abstractEmotion} {substanceMotion} out of {bodyContainer}|
{abstractEmotion} {substanceMotion} over {personTarget}|{abstractEmotion} {substanceMotion} over {placeTarget}|{abstractEmotion} {substanceMotion} in {bodyContainer}|
{abstractEmotion} {substanceMotion} through {placeTarget}|{abstractEmotion} pooled at the edges of {abstractContainer}|{abstractEmotion} entered {placeTarget} like a {substanceImage}|
{abstractEmotion} tightened in {bodyContainer}`,
    slots: {
      abstractEmotion: "anger|dread|fear|guilt|panic|regret|relief|shame|tension|certainty|clarity|confusion|hope",
      substanceMotion: "built|coiled|drained|flooded|left|melted|rolled|rose|sat|settled|rested|hung|washed|tightened|spread|moved",
      bodyContainer: "her chest|his chest|their chest|her posture|his posture|their posture|her voice|his voice|their voice|her eyes|his eyes|their eyes",
      personTarget: "cassia|arden|liska|her|him|them|the girl|the group",
      placeTarget: "the conversation|the room|the yard|the courtyard|the alley|the group|the table|the team",
      abstractContainer: "the choice|the conversation|the decision|the moment",
      substanceImage: "temperature change|weather change|weight in the room"
    }
  },
  "empty-atmosphere-shift": {
    mode: "full",
    most: 12,
    templates: `{placeSubject} {feltVerb} {atmosphereState}|{placeSubject} {feltVerb} {weakAdverb} {atmosphereState}|{placeSubject} {feltVerb} {atmosphereState} {weakModifier}|
{atmosphereSubject} {feltVerb} {atmosphereState}|{atmosphereSubject} {feltVerb} {atmosphereState} {weakModifier}|{atmosphereSubject} {feltVerb} {weakAdverb} {atmosphereState}`,
    slots: {
      placeSubject: "the yard|the room|the house|the street|the compound|the kitchen|the workshop|the courtyard|the market",
      atmosphereSubject: "the air|the quiet|the silence|the moment|the mood|the rooms|everything",
      feltVerb: "felt|went|became|turned|seemed",
      weakAdverb: "suddenly|just|so|somehow",
      atmosphereState: "cold|quiet|still|empty|different|heavy|strange|wrong",
      weakModifier: "now|again|after that|for a moment"
    }
  },
  "empty-emotional-weather": {
    mode: "full",
    most: 12,
    templates: `{atmosphereSubject} {weatherVerb} {placePhrase}|{atmosphereSubject} {weatherVerb} between {humanGroup}|{atmosphereSubject} {weatherVerb} in {placeNoun}|
{atmosphereSubject} {weatherVerb} over {placeNoun}`,
    slots: {
      atmosphereSubject: "silence|a silence|quiet|a quiet|tension|a tension|stillness|a stillness|pressure|a pressure|weight|a weight|unease|an unease|distance|a distance|calm|a calm|heaviness|a heaviness",
      weatherVerb: "sat|hung|settled|filled|moved|spread|stretched|landed|fell|returned|remained",
      placePhrase: "in the room|over the room|between them|around them|in the air|over the table|across the room|inside the house|through the hallway",
      placeNoun: "the room|the house|the hallway|the kitchen|the office|the meeting room|the air|the table|the space|the doorway",
      humanGroup: "them|the two of them|the group|the family|the team|the couple|the room"
    }
  },
  "empty-quantification": {
    mode: "suffix",
    most: 24,
    templates: `{minimizer} put a number on {deicticObject}`,
    slots: {
      minimizer: "just|simply|merely|basically",
      deicticObject: "it|this|that"
    }
  },
  "empty-scene-state": {
    mode: "contains",
    most: 80,
    broad: true,
    templates: `{placeSubject} {linkingVerb} {thinState}|{placeSubject} {linkingVerb} {thinState} {weakModifier}|{placeSubject} {linkingVerb} {weakBeforeState} {thinState}|{placeSubject} went {thinState}|
{groupSubject} went {thinState}|{sceneElement} {linkingVerb} {thinState}|{sceneElement} {linkingVerb} {thinState} {weakModifier}|{sceneElement} {linkingVerb} {weakBeforeState} {thinState}|
{sceneElement} filled {placeObject}`,
    slots: {
      placeSubject: `the room|the yard|the house|the hallway|the kitchen|the office|the classroom|the street|the porch|the table|the stairwell|the lobby|the corridor|the bedroom|the car|the bus stop|the platform|
the meeting room|the waiting room|the doorway|the apartment|the studio|the rooms|everything`,
      sceneElement: "the air|the silence|silence|the space|the light|the morning|the afternoon|the evening|the moment|the room|the scene|the atmosphere|the quiet",
      groupSubject: "everyone|the cubs|the children|the group|the team",
      placeObject: "the yard|the room|the courtyard|the hallway|the street",
      linkingVerb: "was|were|felt|seemed|looked|remained|stayed|became|turned",
      thinState: "empty|quiet|still|silent|heavy|cold|dark|dim|hushed|bare|blank|calm|tense|strange|different|unchanged|small|distant",
      weakBeforeState: "just|suddenly|so",
      weakModifier: "again|now|somehow|for once|after that"
    }
  },
  "empty-scene-transition": {
    mode: "full",
    most: 12,
    broad: true,
    templates: `{genericSubject} {changeVerb}|{genericSubject} {changeVerb} {weakModifier}|{genericSubject} {changeVerb} {genericObject}|{weakModifier} {genericSubject} {changeVerb}|{genericSubject} {passageVerb}`,
    slots: {
      genericSubject: `it|everything|something|things|the moment|the scene|the room|the day|the night|the conversation|the energy|the mood|the air|the silence|the feeling|the dynamic|the situation|the story|the work`,
      changeVerb: "changed|shifted|moved|turned|tilted|settled|opened|broke|landed|clicked|happened",
      passageVerb: "passed|faded|ended|began|started|continued|returned",
      weakModifier: "after that|from there|again|then|somehow|a little|in that moment",
      genericObject: "everything|the scene|the room|the conversation|the day|the moment|the work"
    }
  },
  "empty-significance-occasion": {
    mode: "contains",
    most: 30,
    linked: true,
    templates: `prefix: {deicticSubject} {significanceVerb} {occasion}|prefix: {witness} {deicticSubject} {abstractNoun} {shapeVerb}|prefix: {witness} {abstractNoun} {shapeVerb}|
prefix: {witness} how {deicticSubject} {abstractNoun} {shapeVerb}|prefix: {witness} how {abstractNoun} {shapeVerb}`,
    slots: {
      deicticSubject: `that|this|it|the difference|the distinction|the detail|the gap|the timing|the framing|the wording|the order|the choice|that difference|this difference|that distinction|this distinction|that detail|
this detail|that choice|this choice|that gap|this gap|one|a single`,
      significanceVerb: "matters|mattered|counts|counted|sticks|stuck",
      occasion: "when|whenever|for|once",
      witness: "i've seen|i have seen|we've seen|we have seen|i've watched|i have watched|we've watched|we have watched|i've noticed|we've noticed|i've felt|we've felt",
      abstractNoun: `difference|distinction|detail|gap|timing|framing|wording|order|choice|decision|shift|habit|mindset|attitude|pattern|approach|clarity|focus|discipline|consistency|alignment|momentum|trust|culture|tone`,
      shapeVerb: `shape|shapes|shaped|change|changes|changed|drive|drives|drove|decide|decides|decided|define|defines|defined|turn|turns|turned|make|makes|made|determine|determines|determined|transform|transforms|
transformed|set|sets|move|moves|moved|play out|play|plays|played|affect|affects|affected|influence|influences|influenced`
    }
  },
  "fixed-metaphor-frame": {
    mode: "full",
    most: 12,
    templates: `{placeSubject} was a {metaphorNoun} of {imageNoun} and {imageNoun}`,
    slots: {
      placeSubject: "the south pier|the pier|the catwalk|the courtyard",
      metaphorNoun: "graveyard|tightrope|maze",
      imageNoun: "shadows|salt spray|dust|ash|vipers|smoke"
    }
  },
  "gaze-choreography": {
    mode: "contains",
    most: 80,
    broad: true,
    templates: `{gazeSubject} {gazeVerb} {gazeTarget}|{gazeSubject} {movementVerb} from {gazeTarget} to {gazeTarget}|{humanSubject} followed {possessive} gaze to {gazeTarget}|
{humanSubject} traced {objectSubject} with {possessive} eyes`,
    slots: {
      gazeSubject: "her gaze|his gaze|their gaze|her eyes|his eyes|their eyes|his gold eyes|her almond eyes",
      gazeVerb: "fell to|moved to|went to|darted across|measured|searched|tracked",
      movementVerb: "moved|went|traveled|shifted",
      gazeTarget: "the ground|the floor|the yard|the room|the door|the window|the street|the shadows|the rooftops|the line of small chests|the dark rim of the clay",
      humanSubject: "he|she|they|we|the group|cassia|arden|the cubs",
      possessive: "her|his|their|my",
      objectSubject: "the trail|the badge|the line|the print|the prints"
    }
  },
  "generic-lesson-extraction": {
    mode: "full",
    most: 12,
    templates: `the {summaryNoun} {linkingVerb} {thinComplement}|the {summaryNoun} {linkingVerb} simple|the {summaryNoun} {linkingVerb} not {heroicComplement}|the {summaryNoun} {linkingVerb} usually {thinComplement}`,
    slots: {
      summaryNoun: "lesson|answer|fix|point|move|strategy|trick|truth|work|practice|solution|pattern|result|difference|takeaway|message",
      linkingVerb: "is|was|becomes|became|remains|stays",
      thinComplement: "simple|small|boring|plain|clear|obvious|consistency|practice|patience|repair|attention|discipline|repetition|a smaller move|a quieter practice|a steadier rhythm",
      heroicComplement: "heroic|dramatic|complicated|mysterious|glamorous|magical"
    }
  },
  "generic-pressure-or-stakes": {
    mode: "contains",
    most: 80,
    broad: true,
    templates: `{stakesSubject} {linkingVerb} {thinStakesComplement}|{stakesSubject} {pressureVerb} {weakPlace}|{genericSubject} {stakesVerb} {weakDegree}|{pressureSubject} {pressureVerb} {weakPlace}`,
    slots: {
      stakesSubject: "the stakes|the pressure|the weight|the cost|the risk|the burden|the choice|the decision|the moment|the work",
      genericSubject: "it|this|that|everything|the moment|the work|the decision|the choice",
      pressureSubject: "pressure|a pressure|weight|a weight|tension|a tension|stress|a stress",
      linkingVerb: "was|is|felt|became|seemed|remained",
      thinStakesComplement: "real|high|heavy|different|harder|clear|not small|bigger than expected|hard to ignore|more than symbolic",
      pressureVerb: "sat|hung|settled|built|grew|landed|returned",
      weakPlace: "in the room|between them|around them|over the table|in the air|there|again",
      stakesVerb: "mattered|counted|weighed|landed|changed things",
      weakDegree: "now|then|more|a lot|in the end|after that"
    }
  },
  "generic-realization": {
    mode: "contains",
    most: 80,
    broad: true,
    templates: `{humanSubject} {realizationVerb} {genericObject}|{humanSubject} {realizationVerb} that {genericSubject} {thinPredicate}|{realizationSubject} {linkingVerb} {thinComplement}|
{humanSubject} finally {realizationVerb}`,
    slots: {
      humanSubject: "he|she|they|we|i|the team|the group|the couple|the manager|the parent|the child|everyone|someone",
      realizationVerb: "realized|understood|saw|noticed|learned|recognized|remembered|accepted|knew|felt",
      genericObject: "the truth|the pattern|the point|the lesson|the answer|what mattered|what had changed|what was happening|why it mattered",
      genericSubject: "things|everything|it|this|that|the work|the process|the relationship|the moment",
      thinPredicate: "was different|had changed|mattered|was harder|was simple|was not simple|would take time|was the point",
      realizationSubject: "the realization|the lesson|the truth|the answer|the point",
      linkingVerb: "was|is|became|remained",
      thinComplement: "simple|clear|harder|different|the point|the lesson|what mattered"
    }
  },
  "hollow-significance": {
    mode: "contains",
    most: 36,
    broad: true,
    templates: `full: {bareSubject} {bareSignificanceVerb}|{deicticSubject} {significanceVerb} {intensifier}|{summarySubject} {linkingVerb} {importanceComplement}|
the {thinModifier} {summaryNoun} {linkingVerb} {weakJudgment}|the {thinModifier} {summaryNoun} {linkingVerb} not {weakJudgment}|{summarySubject} {linkingVerb} {weakJudgment}|
{summarySubject} {linkingVerb} not {weakJudgment}|{summarySubject} {feelingVerb} {weakJudgment}|{summarySubject} {changeVerb} {weakJudgment}|
{abstractSubject} now has {abstractPlural} and the {abstractPlural} can {weakVerb}|{abstractSubject} still has work to do|{summarySubject} {linkingVerb} the part that {stickVerb}|
{deicticSubject} {changePhrase}|full: {totalImpactSubject} {totalImpactVerb} {totalImpactObject}|full: {totalImpactSubject} {differenceVerb} all the difference`,
    slots: {
      deicticSubject: "this|that|it|this part|that part|this moment|that moment|this change|that change|this result|that result",
      summarySubject: `the result|the lesson|the point|the answer|the shift|the move|the work|the change|the thing|the part|the detail|the truth|the difference|the problem|the fix|the boring fix|the question|
the audit question|the report|the spreadsheet|the decision|the decisions|the layer|the missing layer|the strategy|the plan|the content|the useful work|the glamorous work|the second one|the first one`,
      abstractSubject: "visibility|search|content|structured data|the page|the strategy",
      abstractPlural: "layers|parts|signals|surfaces|questions",
      weakVerb: "disagree|shift|change|compete",
      thinModifier: "boring|simple|obvious|practical|useful|honest|real|glamorous",
      summaryNoun: "answer|audit|change|decision|fix|idea|move|option|plan|question|report|strategy|version|work",
      significanceVerb: "mattered|counts|sticks|lasts|helps|worked|changed|landed",
      linkingVerb: "is|was|became|remained",
      importanceComplement: `what mattered|the key|the point|the part that matters|the part that sticks|the useful part|the real work|where it starts|where things change|the right one|the wrong one|the whole report|page judgment|
raw material`,
      weakJudgment: "simple|precise|worse|better|clear|unclear|useful|useless|right|wrong|glamorous|less glamorous|more practical|more useful|more honest|often the right one|the right one|the wrong one",
      feelingVerb: "feels|felt|looks|looked|sounds|sounded",
      changeVerb: "gets|got|becomes|became|changes|changed",
      stickVerb: "sticks|matters|lasts|changes|helps|works",
      changePhrase: "changed everything|made the difference|helped a lot|mattered more than it seemed|stuck with them",
      totalImpactSubject: `this shift|that shift|the shift|this change|that change|the change|this decision|that decision|the decision|this move|that move|the move|this experience|that experience|the experience|this result|
that result|the result`,
      totalImpactVerb: "changed|changes|transformed|transforms|reshaped|reshapes",
      totalImpactObject: "everything|the whole picture",
      differenceVerb: "made|makes",
      intensifier: "more than it seemed|more than expected|more than anyone knew|in the end|after all|a lot",
      bareSubject: `that|this|it|that part|this part|that difference|this difference|the difference|the distinction|that distinction|this distinction|the detail|that detail|this detail|the gap|that gap|this gap|the order|
the timing|the framing|the wording`,
      bareSignificanceVerb: "matters|mattered|counts|counted|sticks|stuck|lasts|lasted|lands|landed|holds|held"
    }
  },
  "low-information-physical-blocking": {
    mode: "full",
    most: 12,
    templates: `{humanSubject} {weakAdverb} {bodyVerb} {weakLocative}|{humanSubject} {bodyVerb} {weakLocative}|{humanSubject} {bodyVerb} and {bodyVerb} {weakLocative}|
{humanSubject} {bodyVerb} from {genericFace} to {genericFace}`,
    slots: {
      humanSubject: "he|she|they|we|i|the man|the woman|the person|the kid|the child|the team|the group|the manager|the teacher|the parent|the doctor|the engineer|the couple|everyone|someone",
      weakAdverb: "just|simply|quietly|silently|slowly|finally|only|still",
      bodyVerb: "stood|sat|looked|turned|walked|stared|paused|waited|nodded|smiled|blinked|breathed|glanced|shifted|stepped|moved",
      weakLocative: "there|around|back|away|down|up|over|again|for a moment|in place|at each other|toward the door|into the room",
      genericFace: "one face|another face|the others|each other|the room|the table|the floor|the door"
    }
  },
  "missing-conversation-plan": {
    mode: "contains",
    most: 28,
    templates: `the {planNoun} is missing the {abstractObject} after the {triggerNoun}|the {planNoun} is missing the {abstractObject} beyond the {triggerNoun}|
the {planNoun} lacks the {abstractObject} after the {triggerNoun}`,
    slots: {
      planNoun: "content plan|page plan|keyword plan|seo plan|strategy",
      abstractObject: "conversation|conversation path|journey|next step|follow up path",
      triggerNoun: "query|search|click|first question"
    }
  },
  "point-is-frame": {
    mode: "contains",
    most: 80,
    templates: `the {summaryNoun} {linkingVerb} to {abstractAction}|the {summaryNoun} {linkingVerb} not {abstractNoun}|the {summaryNoun} {linkingVerb} not to {abstractAction}|
the {summaryNoun} {linkingVerb} {thinComplement}|the {summaryNoun} was not {abstractNoun} for its own sake`,
    slots: {
      summaryNoun: "point|lesson|truth|answer|invitation|goal|work",
      linkingVerb: "is|was",
      abstractAction: "be honest|be perfect|begin|listen|remember|return|trust|notice|choose clarity|be loyal to what is familiar",
      abstractNoun: "performance|perfection|revelation|escape|achievement|control|strategy|a thunderclap|the feature set",
      thinComplement: "simple|clear|enough|the work|the practice|the shift|what matters"
    }
  },
  "puffery-evaluative-claim": {
    mode: "full",
    most: 12,
    broad: true,
    templates: `the {prestigeRole} {impactVerb} the {genericObject} forever|the {productSubject} represents an unprecedented {breakthroughNoun}|the {productSubject} is a masterpiece of {domainNoun}|
the {eventSubject} created the best version of the {workflowNoun}|the golden standard for {domainNoun} has arrived|the {eventSubject} marks a very special achievement|
the {actorSubject} delivered excellent infrastructure for every user|the {documentSubject} clearly demonstrates the {importanceNoun} of the {strategyNoun}|
the {documentSubject} shows the {importanceNoun} of the {strategyNoun}|the {eventSubject} was a remarkable success|the {productSubject} is a visionary approach to {domainNoun}|
the {eventSubject} had a devastating impact on the {genericObject}|the {comparativeSubject} is {comparativeJudgment}|{abstractPersonifiedSubject} has a poor {businessMetric} in {businessDomain}`,
    slots: {
      prestigeRole: "renowned architect|renowned researcher|esteemed researcher|famous founder|famous architect",
      impactVerb: "changed|transformed|reshaped|redefined",
      genericObject: "city|field|industry|workflow|world",
      productSubject: "product|platform|tool|system|service",
      breakthroughNoun: "breakthrough|achievement|advance|milestone",
      domainNoun: "automation|education|modern design|operations",
      eventSubject: "launch|release|update|rollout",
      workflowNoun: "workflow|process|system|platform",
      actorSubject: "team|company|group|organization",
      documentSubject: "report|article|study|analysis|memo",
      importanceNoun: "crucial importance|critical importance|vital importance|significant value",
      strategyNoun: "strategy|approach|method|framework|plan",
      comparativeSubject: "first one|second one|first version|second version|first option|second option|first approach|second approach",
      comparativeJudgment: "less glamorous|more glamorous|more useful|less useful|more practical|less practical|more honest|less honest",
      abstractPersonifiedSubject: "glamour|activity|diagnosis|specificity|engagement|visibility|content|strategy",
      businessMetric: "conversion rate|return|payoff|signal|yield",
      businessDomain: "technical audits|content strategy|search|seo|ai search|consulting|marketing"
    }
  },
  "real-work-begins": {
    mode: "contains",
    most: 80,
    broad: true,
    templates: `{workSubject} {startVerb}|{workSubject} {startVerb} when {genericSubject} {abstractAction}|{workSubject} {startVerb} after {abstractEvent} {fadesVerb}|where {workSubject} {startVerb}|
that was where {workSubject} {pastStartVerb}`,
    slots: {
      workSubject: "the real work|the actual work|the deeper work|the hard work|the honest work|the inner work",
      startVerb: "begins|starts|happens|lives",
      pastStartVerb: "began|started|happened|lived",
      genericSubject: "we|you|they|people|the team",
      abstractAction: "start naming what matters|stop hiding behind noise|learn to listen|choose clarity|do the hard thing|tell the truth|return to the practice",
      abstractEvent: "the excitement|the noise|the moment|the launch|the drama|the ceremony",
      fadesVerb: "fades|settles|ends|passes"
    }
  },
  "recursive-meaning-frame": {
    mode: "contains",
    most: 42,
    linked: true,
    templates: `{thinSubject} {importanceVerb} because it {invitationVerb} us to {recursiveVerb} what {importanceVerb}|{thinSubject} {workVerb} {abstractSpace} for more {thinAdjective} {thinObject}|
{thinSubject} is not about {thinObject} it is about {becomingFrame}|{thinSubject} is trying to tell a {biggerStory} about what it means to {emptyMotion}|
{thinSubject} asks us to {softAction} the part of us that already {knowingVerb}`,
    slots: {
      thinSubject: "this moment|the moment|the work|the work ahead|the lesson|the journey|the system|the story|the process|the practice",
      importanceVerb: "matters|counts",
      invitationVerb: "invites|asks",
      recursiveVerb: "rethink|reconsider|remember",
      workVerb: "opens|creates|makes",
      abstractSpace: "space|room|permission",
      thinAdjective: "meaningful|intentional|aligned|human|purposeful",
      thinObject: "work|lesson|journey|practice|process",
      becomingFrame: "becoming more aligned with the lesson|becoming available to the work|becoming more human in the process|moving closer to the practice",
      biggerStory: "bigger story|deeper story|larger story",
      emptyMotion: "move forward|become aligned|stay human|do the work|meet the moment",
      softAction: "listen to|trust|make room for|honor",
      knowingVerb: "knows|understands|remembers"
    }
  },
  "sensory-instead-of-frame": {
    mode: "full",
    most: 16,
    templates: `{placeSubject} smelled of {sensoryNoun} and {sensoryNoun} instead of {expectedScent}`,
    slots: {
      placeSubject: "the courtyard|the yard|the morning yard|the market",
      sensoryNoun: "disturbed dust|old ash|dry tea|old hemp|smoke|salt",
      expectedScent: "hot metal|oil|fresh bread|wet stone"
    }
  },
  "silence-as-actor": {
    mode: "contains",
    most: 80,
    templates: `{silenceSubject} {linkingVerb} not {thinState}|{silenceSubject} {linkingVerb} {thinState}|{silenceSubject} became {thinState}|{silenceSubject} turned {thinState}|
{deicticSubject} only made {silenceSubject} feel {thinState}|{placeSubject} had gone quiet in {mannerFrame}|{humanSubject} could make {silenceSubject} feel {thinState}`,
    slots: {
      silenceSubject: "the silence|silence|the quiet|the room|the office|the house|the hall",
      linkingVerb: "was|felt|became|seemed|looked",
      thinState: "empty|crowded|deliberate|arranged|heavy|strange|loud|busy|complete",
      deicticSubject: "this|that|it",
      placeSubject: "the office|the room|the house|the hall",
      mannerFrame: "the way offices do|the way rooms do|the way old houses do|the way halls do",
      humanSubject: "she|he|they|we|the woman|the man"
    }
  },
  "solution-boring-frame": {
    mode: "contains",
    most: 40,
    templates: `the {solutionNoun} {linkingVerb} boring|this {solutionNoun} {linkingVerb} boring|the {solutionQualifier} {solutionNoun} {linkingVerb} boring|this {solutionQualifier} {solutionNoun} {linkingVerb} boring`,
    slots: {
      solutionQualifier: "right|correct|good|better|best|practical|obvious|simple|real|actual",
      solutionNoun: "answer|approach|check|choice|fix|method|option|plan|principle|recommendation|remedy|response|rule|solution|strategy|tactic|technique",
      linkingVerb: "is|was|becomes|became|remains|stays"
    }
  },
  "something-shifted": {
    mode: "full",
    most: 80,
    templates: `contains: {genericSubject} {changeVerb}|contains: {genericSubject} had {changeVerb}|contains: {genericSubject} in {abstractContainer} had {changeVerb}|
contains: {concreteSubject} did not {changeVerb} but {genericSubject} in it did|contains: {genericSubject} {changeVerb} when {genericSubject} {abstractAction}|
{diffuseSubject} {weakMannerAdverb} {finiteChange}|{diffuseSubject} {progressiveAuxiliary} {weakMannerAdverb} {progressiveChange}|{diffuseSubject} {perfectAuxiliary} {weakMannerAdverb} {pastChange}|
{diffuseSubject} {finiteChange} {weakMannerAdverb}|{deicticSubject} {weakMannerAdverb} {emptyChangeObject}|{shiftDeterminer} {shiftModifier} shift {emptyShiftPredicate}|
{deicticSubject} {signalVerb} {shiftDeterminer} {shiftModifier} shift`,
    slots: {
      genericSubject: "something|everything|the room|the day|the moment|the arrangement|the energy|the air|the story",
      changeVerb: "shifted|changed|moved|turned|crossed a line",
      abstractContainer: "it|the room|the day|the arrangement|the moment|the house",
      concreteSubject: "the room|the house|the day|the market|the office",
      abstractAction: "stopped trying|started listening|chose differently|named the truth|let go",
      diffuseSubject: "the market|the industry|search|the web|the landscape|the platform|the system|the process|the conversation|the work|the strategy|the model|the product|the category|the space",
      progressiveAuxiliary: "is|was|has been|had been",
      perfectAuxiliary: "has|had",
      weakMannerAdverb: "quietly|silently|subtly|gradually|steadily|almost invisibly|under the surface",
      finiteChange: "changes|shifts|evolves|transforms|reshapes|redefines|moves|changed|shifted|evolved|transformed|reshaped|redefined|moved",
      pastChange: "changed|shifted|evolved|transformed|reshaped|redefined|moved",
      progressiveChange: "changing|shifting|evolving|transforming|reshaping|redefining|moving",
      deicticSubject: "this|that|it",
      emptyChangeObject: "changes everything|changes the game|changes the equation|reshapes everything|redefines everything",
      shiftDeterminer: "a|the|this|that",
      shiftModifier: "quiet|subtle|broader|meaningful|important|major|fundamental|seismic|structural|profound|significant|notable",
      emptyShiftPredicate: "is underway|is happening|has begun|is already here|is easy to miss|is hard to ignore|matters|changes everything",
      signalVerb: "marks|signals|represents|reflects"
    }
  },
  "summary-fog-transition": {
    mode: "full",
    most: 12,
    templates: `{summarySpan} was a {fogNoun}`,
    slots: {
      summarySpan: "the rest of the drill|the rest of the morning|the rest of the walk|the next hour|everything after that|everything after the bell",
      fogNoun: "blur|haze|fog"
    }
  },
  "truth-answer-moves": {
    mode: "contains",
    most: 80,
    broad: true,
    templates: `{truthSubject} {emergenceVerb}|{truthSubject} had {emergenceVerb}|{truthSubject} starts {motionVerb}|{truthSubject} began to {motionVerb}|{truthSubject} {arrivalVerb} as {abstractForm}|
{humanSubject} checked whether {truthSubject} would be allowed to {thinAction}`,
    slots: {
      truthSubject: "the truth|the answer|the pattern|the meaning|the lesson|the point",
      emergenceVerb: "surfaces|surfaced|arrives|arrived|appears|appeared|emerges|emerged",
      motionVerb: "move|moving around|take shape|show itself|surface|arrive",
      arrivalVerb: "comes|came|arrives|arrived",
      abstractForm: "a body sensation|a feeling|a knowing|a quiet answer|a small signal",
      humanSubject: "he|she|they|we|people",
      thinAction: "stay small|come out|be seen|matter|arrive"
    }
  },
  "vague-connective-payoff": {
    mode: "full",
    most: 12,
    templates: `{payoffOpener} {payoffComplement}|{payoffOpener} where {genericWork} {startVerb}|{payoffOpener} why {genericSubject} {importanceVerb}|{payoffOpener} how {genericChange} {startVerb}|
{plainOpener} why {genericSubject} {importanceVerb}|{plainOpener} where {genericWork} {startVerb}|{plainOpener} how {genericChange} {startVerb}|
{plainOpener} the reason {genericSubject} {importanceVerb}`,
    slots: {
      plainOpener: "and that is|and this is|that is|this is|which is",
      payoffOpener: "and that is|and this is|that is|this is|which is|which is why|that is why|this is why|that is where|this is where|that is how|this is how",
      payoffComplement: `where the work begins|where change starts|where things shift|why it matters|why this matters|how change starts|how the work begins|the point|the part that matters|the real work|the reason|the takeaway`,
      genericWork: "the work|change|the process|the practice|the repair|the lesson|the answer",
      startVerb: "begins|starts|happens|shows up|takes root",
      genericSubject: "it|this|that|the work|the lesson|the process|the change|the answer|the focus|the plan|the problem|the report|the signal",
      importanceVerb: "matters|works|sticks|lasts|counts|changes|changes things",
      genericChange: "change|repair|progress|growth|trust|clarity"
    }
  },
  "vague-summary-cost": {
    mode: "contains",
    most: 28,
    linked: true,
    templates: `{summarySubject} gets {costAdjective} when {ignoranceSubject} {knowledgeVerb} which {problemNoun} they are {workVerb}|
{summarySubject} gets {costAdjective} when {ignoranceSubject} {knowledgeVerb} what {problemNoun} they are {workVerb}`,
    slots: {
      summarySubject: "all of that|all this|all that",
      costAdjective: "expensive|costly|wasteful|slow",
      ignoranceSubject: "nobody|no one",
      knowledgeVerb: "knows|understands",
      problemNoun: "problem|issue|question",
      workVerb: "solving|answering|fixing"
    }
  },
  "vague-threshold-change": {
    mode: "full",
    most: 12,
    broad: true,
    templates: `{genericSubject} {thresholdVerb} {evaluativeComplement}|{genericSubject} {thresholdVerb} {comparativeComplement}|{genericSubject} {feelingVerb} {evaluativeComplement}|
{genericSubject} {thresholdVerb} {weakDegree} {evaluativeComplement}|contains: {effortAux} more {effortNoun} to {findVerb}|contains: {effortAux} {comparativeEffort} to {findVerb}`,
    slots: {
      genericSubject: `things|everything|something|it|this|that|the work|the process|the conversation|the situation|the day|the moment|the path|the choice|the problem|the fix|the report|the spreadsheet|the decision|
the decisions|the audit|the strategy|the plan|the content|the page|the post|the source|the signal|the surface|the question`,
      thresholdVerb: "got|became|grew|turned|seemed|stayed|remained|get|gets",
      feelingVerb: "feels|felt|looks|looked|sounds|sounded|seems|seemed",
      evaluativeComplement: "different|better|worse|harder|easier|clearer|messier|heavier|lighter|stranger|simpler|complicated|possible|real|precise|thin|useful|useless|weak|strong|expensive|generic|specific",
      comparativeComplement: "more real|more possible|more complicated|less certain|less simple|harder to ignore|easier to see|clearer than before",
      weakDegree: "a little|somewhat|kind of|more|less|slightly|quietly",
      effortAux: "can take|takes|took|will take|would take|tends to take|may take|might take|is|was|are|were|can be|tends to be",
      effortNoun: "work|time|effort|digging|patience|care|thought|attention",
      comparativeEffort: "harder|tougher|trickier|slower|easier|quicker|simpler",
      findVerb: "find|spot|see|fix|diagnose|notice|uncover|reach|get to|get right|pin down|untangle"
    }
  }
};

// src/coderules/slopless.js
var TOKEN2 = /[\p{L}\p{N}_]+(?:['’][\p{L}\p{N}_]+|(?<=\p{N})[.,]\p{N}+)*/gu;
var normal = (text) => text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
function view(text) {
  const words = [...text.matchAll(TOKEN2)].map(({ 0: word, index }) => ({ start: index, text: word, key: normal(word) }));
  return { low: normal(text), words, w: ` ${words.map(({ key }) => key).join(" ")} ` };
}
var split = (list) => list.trim().split(/\s+/);
var any = (list) => `(?:${split(list).join("|")}) `;
var one = (list) => new RegExp(` ${any(list)}`);
var phrases = (list) => `(?:${list.trim().split(/\s*,\s*/).join("|")}) `;
var last2 = { found: [] };
function read(line) {
  if (last2.line !== line) last2 = { line, found: parts(line, "en").map((s) => ({ ...s, ...view(s.text) })) };
  return last2.found;
}
var sentencesThat = (test) => (line) => read(line).filter(test).flatMap((s) => whole(s.first));
var emDashes = (line) => [...line.matchAll(/(?<=\S)—(?=\S)/g)].map(({ index }) => ({ offset: index, length: 1 }));
function exclamationDensity(line) {
  const [first, second] = plain(line).matchAll(/!/g);
  return second ? [{ offset: first.index, length: 1, whole: true }] : [];
}
var HIDDEN = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/;
var hiddenCharacters = (line) => withHidden(line, HIDDEN);
var curlyQuotes = (line) => read(line).flatMap(({ start, text }) => {
  const at = text.search(/[“”‘’]/);
  return at < 0 ? [] : [{ offset: start + at, length: 1, whole: true }];
});
function paragraphSentences(line) {
  const found = read(line).filter(({ words }) => words.length);
  return found.length > 6 ? whole(found[0].first) : [];
}
function wordRepetition(line) {
  const uses = /* @__PURE__ */ new Map();
  for (const { start, words } of read(line)) for (const w of words) if (w.key.length > 3 && w.key !== "that") uses.set(w.key, [...(uses.get(w.key) ?? []).slice(0, 5), { offset: start + w.start, length: w.text.length, whole: true }]);
  return [...uses.values()].flatMap((found) => found.length > 5 ? found.slice(0, 1) : []);
}
var sentenceCase = (lines) => lines.filter(({ type, level, text }) => type === "heading" && level <= 2 && Number(text?.trim().split(/\s+/).slice(1).filter((word) => /^\p{Lu}.*\p{Ll}/u.test(word)).length) > 2).flatMap(({ id, text }) => whole(firstWord(text ?? "")).map((f) => ({ id, ...f })));
var REVEAL = /(?:hit me|one thing was clear|saw it|the (?:(?:answer|problem) is simple|(?:lesson|point|takeaway) is clear|truth is|verdict was simple))[^a-z0-9:]*:(?!\/)\s*((?:[^.?!]|(?<=[ap])\.(?=m))+)/gi;
var colonReveal = (line) => [...plain(line).matchAll(REVEAL)].flatMap(({ 0: match2, 1: rest, index }) => {
  const reveal = rest.trim();
  return reveal && !reveal.includes(",") && split(reveal).length <= 5 ? [{ offset: index + match2.length - rest.length, length: reveal.length }] : [];
});
var DATE = /january|february|march|april|june|july|august|september|october|november|december|(?:mon|tues|wednes|thurs|fri|satur|sun)day|date:|sent:|received:|posted|published|updated|timestamp|(?:19|20)\d\d/;
var clockTimes = (line) => read(line).flatMap(({ start, text, low }) => {
  const time = DATE.test(low) ? null : text.match(/(?<!\d)\d{1,2}:\d{2} ?[ap]m\b/i);
  return time ? [{ offset: start + Number(time.index), length: time[0].length }] : [];
});
var PLACEHOLDER = /:contentReference\[oaicite:(?:[^}]*\})?|\[oaicite:(?:[^\]]*\])?|oai_citation|sandbox:\/mnt\/data\/|utm_source=(?:chatgpt\.com|openai)|\[(?:citation needed|insert text|placeholder)\]|lorem ipsum/gi;
var placeholders = (line) => [...line.replace(/["“][^"”]*(["”]|$)/g, (quote, end) => end ? " ".repeat(quote.length) : quote).matchAll(PLACEHOLDER)].map(({ 0: match2, index }) => ({ offset: index, length: match2.length }));
var usesOf = (lines, word) => beginning(lines).filter(isParagraph).flatMap(({ id, text }) => [...plain(text ?? "").matchAll(word)].map(({ 0: match2, index }) => ({ id, offset: index, length: match2.length })));
function actuallyOveruse(lines) {
  const found = usesOf(lines, /(?<![\p{L}\p{N}_'’])actually(?![\p{L}\p{N}_'’])/giu);
  return found.length > 1 ? found : [];
}
function quietlyOveruse(lines) {
  const found = usesOf(lines, /(?<![\p{L}\p{N}_'’])quietly(?![\p{L}\p{N}_'’])/giu);
  return found.length > 1 && found.length * 1e3 > usesOf(lines, TOKEN2).length ? [{ ...found[0], whole: true }] : [];
}
var count = (s, list) => s.words.filter(({ key }) => list.has(key)).length;
var HEDGES3 = new Set(split("might maybe perhaps possibly likely probably seems apparently"));
var hedgePair = sentencesThat((s) => count(s, HEDGES3) > 1);
function dense2(all, [most, least], [length, mostNear, leastNear]) {
  const fits2 = (group2, words, found) => group2.reduce((sum, { size }) => sum + size, 0) <= words && group2.reduce((sum, { hits: hits2 }) => sum + hits2.length, 0) >= found;
  const group = fits2(all, most, least) ? all : all.map((_, i) => all.slice(i, i + length)).find((next) => next.length > 1 && fits2(next, mostNear, leastNear));
  return group?.flatMap(({ hits: hits2 }) => hits2).slice(0, 1) ?? [];
}
var wordOf = (s, { start, text }) => ({ offset: s.start + start, length: text.length, whole: (
  /** @type {const} */
  true
) });
function cluster(list, least, literal = () => false) {
  const words = new Set(split(list));
  return (line) => dense2(read(line).map((s) => ({ size: s.words.length, hits: s.words.filter(({ key }) => words.has(key) && !literal(s, key)).map((w) => wordOf(s, w)) })), [90, least], [4, 65, least]);
}
var META_STRONG = new Set(split("detector enum fixture imported literal prompt quoted span"));
var META = new Set(split("banned code column detector enum example field fixture guide imported literal member name negative prompt quoted request says span stored style test word written"));
var LITERAL = new Map(`authentic: label shellac signature signatures
catalyze catalyzed catalyzes catalyzing: catalyst chemistry palladium reaction substrate
comprehensive: bicarbonate chloride panel potassium sodium
confidence: interval level statistic
boast boasted boasting boasts: animal feathers peacock plumage train
bolster bolstered bolstering bolsters: beam retaining slope support wall
causal: cohort estimate experiment instrument regression trial weighting
correlate correlated correlates correlating: coefficient measurement pressure sample statistic temperature variable
engagement: active divided product requirement seats weekly
frictionless: bearing physics surface track
empirical: cohort data measurement measurements participants sample study trial
highlight highlighted highlighting highlights: button click color menu paragraph rgb row selected syntax text token yellow
ai native: file format header metadata model
next generation: cpu cpus device manual processor
key: account button code dialog door encryption escape foreign hash keyboard map opens press primary
operationalize: define lesson plan sentence
stakeholders: contract governance rights voting
landscape: drawing drainage exterior legend map orientation portrait retaining slope wall
meticulous meticulously: archivist charter conservator copyist manuscript restoration scribe
robust: antibiotic cotton cycle cycles physician response sample wash
seamless: concrete hydraulic joints line match migration poured schemas tube walkway
showcase showcased showcases showcasing: bronze display exhibition fair museum prototype trade
testament: admitted evidence hearing probate witness
underscore underscored underscores underscoring: account character code identifier music name region score separator violin
valuable: asset auction eur insured painting price priced`.split("\n").flatMap((line) => {
  const [words, near] = line.split(":");
  return split(words).map((word) => (
    /** @type {const} */
    [word, new Set(split(near))]
  ));
}));
var isLiteral = (s, word) => count(s, META_STRONG) > 0 || count(s, META) > 1 || count(s, LITERAL.get(word) ?? /* @__PURE__ */ new Set()) > 0;
var stockWords = cluster(`additionally align aligned aligning aligns boast boasted boasting boasts bolster bolstered bolstering bolsters comprehensive crucial delve embark emphasize emphasized
emphasizes emphasizing enduring enhance enhanced enhances enhancing excels foster fostered fostering fosters garner garnered garnering garners highlight highlighted highlighting highlights intricate
intricacies interplay key landscape meticulous meticulously moreover pivotal realm showcase showcased showcases showcasing tapestry testament underscore underscored underscores underscoring valuable
vibrant vital`, 3, isLiteral);
var stockWordsDensity = cluster(`ai amplified amplifies amplify amplifying approach approaches authentic catalyze catalyzed catalyzes catalyzing causal complexities complexity confidence
correlate correlated correlates correlating ecosystem ecosystems elevate elevated elevates elevating empirical empower empowered empowering empowers engagement frictionless generation holistic impact
impacts insight insights intentional learnings native navigate navigates navigating next nuance nuanced operationalize operationalized operationalizes operationalizing resonant robust scale scalable
scales seamless stakeholder stakeholders strategic strategies strategy sustainable synergies touchpoint touchpoints transform transformation transformative unlock unlocking unlocks workflow
workflows`, 4, isLiteral);
var complexWords = cluster("utilize implement facilitate numerous commence", 2);
var clean = ({ low }, starts) => view(low.replace(/"[^"]*(?:"|$)/g, "").replace(/^'(.*)'$/, "$1").replace(starts, ""));
var notes = /* @__PURE__ */ new WeakMap();
function paragraphs2(lines) {
  const known = notes.get(lines);
  if (known) return known;
  const read3 = beginning(lines);
  const filled = read3.filter(({ text }) => text?.trim());
  const next = lines.slice(read3.length).find(({ text }) => text?.trim());
  const found = filled.flatMap(({ id, type, text }, i) => type === "heading" ? [] : [{ id, first: (filled[i - 1]?.type ?? "heading") === "heading", last: ((filled[i + 1] ?? next)?.type ?? "heading") === "heading", sentences: parts(text ?? "", "en").map((s) => ({ ...s, ...view(s.text) })) }]);
  notes.set(lines, found);
  return found;
}
var markOf = (id, s) => whole(s.first).map((f) => ({ id, ...f }));
var LOCATED = /(?: (?:defined|described|documented|listed|recorded|specified|stored|tracked) (?:at|in|on|under)) /;
var TECHNICAL = one(`api authentication cache batteries database export flags inhaler invoice fuse motor locale microscope nurse offsets parser rotate rpm repayment signing staging token tokens voltage`);
var EVENT = one("assigned cancel cancels crawler falls february improved load ownership pricing recurring saw status");
var isConcrete = ({ low, w }) => /\d/.test(low) || LOCATED.test(w) || TECHNICAL.test(w) || EVENT.test(w) && one("because that when where why").test(w);
var WRAPPER = new RegExp(`^(?:let's delve into|okay,? let's delve|let's break this down|break (?:this|it) down step by step|(?:please )?feel free to ask|great question|here are (?:a few|some) options|if you'd like, i can
|please let me know|would you like me to|let me know if you'd like|hope this message finds you well|this is not an exhaustive list)(?=[ ,.:;!?]|$)
|want me to delve deeper|would you like me to delve|like me to delve deeper|delve deeper into (?:a|any) specific|let me know if you have any (?:further |other )?questions|anything else i can help
|^i can (?:provide|offer|share|give) .*general (?:information|guidance|suggestions|advice)
|^i (?:cannot|can't|do not|don't) (?:(?:provide|give|offer) .*(?:information|(?:medical|specific|personalized) advice|diagnos[ei]s?|treatment plan)|diagnose |.*medical expertise)
|^i (?:do not|don't) have the ability to provide .*(?:diagnos[ei]s?|treatment plan)`.replaceAll("\n", ""));
var responseWrapper = sentencesThat((s) => WRAPPER.test(clean(s, /^(?:however, |but |that being said, |as such, )/).low));
var SUMMARY = new RegExp(`^(?:(?:and|but|so) |(?:ultimately|however|overall|again|still), |ultimately )?(?:(?:and )?that's what makes|all in all|at its core|at the end of the day|in a nutshell|in conclusion|in summary|long story short|put simply
|simply put|(?:that's|that is|this is) the reason|(?:that|this) is what makes|(?:what )?it all comes down to|the (?:bottom line|big picture|(?:key |main |practical )?takeaway|(?:real )?lesson|takeaway here|lesson here|moral|net effect|point|upshot) is
|the moral of the story|to sum up|to summarize|what this means is|when all is said and done)(?![\\p{L}\\p{N}_])`.replaceAll("\n", ""), "u");
var summativeCloser = sentencesThat(({ low }) => SUMMARY.test(low) && !/\d|:|because|since/.test(low));
var PROMISE = one(`adoption achievement achievements applications appeal expansion gains growth influence innovation momentum popularity promise progress promising prosperity recognition relevance remarkable results strength
strengths success successful traction`);
var STRUGGLE = one("battle battles contend contends confront confronts encounter encounters face faces facing grapple grapples navigate navigates struggle struggles wrestle wrestles");
var HURDLE = one("barriers challenges constraints difficulties hurdles limitations obstacles pressures");
var VAGUE = one("complex considerable evolving host inherent many myriad numerous ongoing persistent range several set significant substantial unique variety various");
var HOPE = one(`adapt adoption collaboration commitment continue continued continues development efforts evolve expansion future growth innovation investment leadership momentum opportunities opportunity positioned potential
progress relevance resilience resilient success sustainable support thrive well`);
var RECOVERY = /^(?:despite th[eo]se |even with th[eo]se |going forward|in the years ahead|looking ahead|moving forward|nevertheless|nonetheless|still[ ,]|with continued |yet |continued )| (?:remains well positioned|stands poised|will allow |can ensure |help it realize )/;
function formulaicChallenge(line) {
  const all = read(line);
  const isChallenge = ({ low, w }) => {
    const without = /not without (?:its )?challenges/.test(low);
    return /^(?:although|despite|even with|while) /.test(low) && PROMISE.test(w) && HURDLE.test(w) && (without || STRUGGLE.test(w) && VAGUE.test(w)) && !/[\d:]/.test(low);
  };
  const isRecovery = ({ low, w }) => RECOVERY.test(low) && HOPE.test(w) && !/[\d:]/.test(low);
  const found = all.find((s, i) => isChallenge(s) && all.slice(i + 1, i + 5).some(isRecovery));
  return found ? whole(found.first) : [];
}
var NOUN_ASKED = any("answer answers ask goal goals idea job lesson lessons point points priority problem question questions reason story takeaway truth");
var FALSE_QUESTION = new RegExp(` (?:(?:is|are|was|were)n't (?:that|this|it|those|these) |(?:is|are|was|were) (?:that|this|it|those|these) not )(?:${any("what why how")}|(?:(?:the|our|your|my) )?(?:${any("actual basic bigger entire main obvious real simple true ultimate underlying whole")})?${NOUN_ASKED})`);
var falseQuestion = (lines) => paragraphs2(lines).filter(({ last: last3 }) => last3).flatMap(({ id, sentences: sentences2 }) => sentences2.slice(-1).filter(({ low, w }) => low.endsWith("?") && FALSE_QUESTION.test(w)).flatMap((s) => markOf(id, s)));
var FORMULA = /^ (?:that's|that is) the (?:\S+ )*?(?:key|point|real shift|thing|answer)s? /;
var affirmationClosers = (lines) => paragraphs2(lines).flatMap(({ id, last: last3, sentences: sentences2 }) => sentences2.filter(({ low, w, words }, i) => last3 && i === sentences2.length - 1 && /(?:and that's the key|that's what matters)\.$/.test(low) || /^that(?:'s| is) the good stuff[.!?]*$/.test(low) || words.length <= 6 && FORMULA.test(w)).flatMap((s) => markOf(id, s)));
var FORMULA_CLOSE = new RegExp(`^ (?:that|this|it) is the ${any("answer fact frame game idea lesson method move point rule test thing trick")}`);
var FRAME_CLOSE = /^ the (?:(?:real|practical|useful|simple|main|big) )?(?:answer|lesson|point|reason|takeaway|truth) (?:is|was) /;
var AUTHORITY_CLOSE = /the research is clear|science is clear|decades of research|research leaves no doubt|not something you (?:have|need) to accept as normal|is not a luxury/;
var COMPRESSION = /the (?:whole trick|core fact|useful part|important part|practical point|practical takeaway|rest is detail)/;
function boilerplateConclusion(lines) {
  const all = paragraphs2(lines).flatMap(({ id, sentences: sentences2 }) => sentences2.map((s) => ({ id, s })));
  const end = isRead(lines) ? all.length - 3 : all.length;
  return all.filter(({ s }, i) => {
    const text = clean(s, /^(?:(?:ultimately|overall|in the end|in short), |and |but )/);
    const { low, w, words } = text;
    const atEnd = i >= end && (words.length <= 12 && FORMULA_CLOSE.test(w) || FRAME_CLOSE.test(w) && !isConcrete(text) || /most important|deepest|powerful/.test(low) && /insight|reason|idea|step|method/.test(low) || AUTHORITY_CLOSE.test(low));
    return atEnd || /the practical response is plain|^the basic rule is simple\.?$/.test(low) || COMPRESSION.test(low) && !isConcrete(text);
  }).flatMap(({ id, s }) => markOf(id, s));
}
var BLAME = "(?:malice|shame|guilt|blame|humiliation)";
var GROWTH = "(?:development|skill-building|learning|practice)";
var NOT_BLAME = new RegExp(`^(?:\\S+ ){0,4}(?:comes?|stems?) from (?:(?!, not ).)*?${GROWTH}.*not ${BLAME}\\.?$`);
var AS_GROWTH = new RegExp(` as ${GROWTH}`);
var INSTEAD_OF_BLAME = new RegExp(` instead of ${BLAME}`);
var blameReframe = sentencesThat((s) => {
  const { low } = clean(s, /^(?:and|but|so) /);
  return NOT_BLAME.test(low) || AS_GROWTH.test(low) && INSTEAD_OF_BLAME.test(low);
});
var CORRECTION = new Set(split("actuator amber audit api cancelled closed code delayed diabetic endpoint exit export hypertensive invoice package patient red sensor server systemd valve"));
var isCorrection = (s) => count(s, CORRECTION) > (/\d/.test(s.low) ? 0 : 1);
var ART = "(?:a|an|the) ";
var FRAME_NOUN = any("alignment answer choice change clarity execution fix focus move momentum plan point problem strategy work");
var VIRTUE = "(?:revelations|vibe|virtues) ";
var APHORISMS = [
  [/^ better \S+ creates? better /, 6],
  [/ it changes everything $/, 8],
  [/^ (?:\S+ \S+ is the part that sticks|(?:that|this|it) is the part most \S+ miss) /, Infinity],
  [new RegExp(`^ (?:bring ${ART}\\S+ not ${ART}${VIRTUE}|i would (?:give|expect) ${ART}\\S+ not ${ART}(?:buffet|elegance) |(?:kids|children|people) get \\S+ in \\S+ not ${VIRTUE})`), Infinity],
  [new RegExp(`^ mostly by treating (?=.* like )(?=.* not ).* ${VIRTUE}$`), 10],
  [new RegExp(`^ (?:watch for ${ART}pattern not one bad \\S|(?:\\S+ ){3}like ${ART}\\S+ problem not ${ART}\\S+ problem )`), Infinity],
  [new RegExp(`^ (?:(?!not )\\S+ ){0,4}(?<= )${FRAME_NOUN}(?:(?!not |but )\\S+ )*not (?:(?!but )\\S+ )*but (?!(?:a|an|the|this|that) )`), 14],
  [/^ \S+ \S+ is (?:less|more) about .*(?<= )than /, 10],
  [new RegExp(`^ (?=.* (?:coordinated|discipline|intention|motion|shared) )${FRAME_NOUN}is not (?:\\S+ ){1,2}it `), 12]
];
var PAIR_SUBJECT = any("advice answer approach choice content decision decisions diagnosis engagement fix focus panel plan prompt problem process report question search spreadsheet strategy test traffic visibility");
var PAIR_OBJECT = any("answer clarity confidence decision direction feeling fix judgment measurement mood option path plan response signal solution story strategy visibility");
var abstract = (two) => new RegExp(` (?:${PAIR_SUBJECT}(?:\\S+ )*?${two} |${two} (?:\\S+ )*?${PAIR_OBJECT})`);
var [GIVES_YOU, GETS_ONE, GETS_ANOTHER, JUDGES] = ["gives you", "gets one", "gets another", "(?:is|feels|gets?|becomes) \\S+"].map(abstract);
var EVIDENCE = any(`analysis audit audits award awards benchmark benchmarks case cases comment comments dashboard dashboards data demo demos evidence example examples experiment experiments findings guidance metric metrics
model models number numbers paper papers rating ratings report reports research result results review reviews sample score scores screenshot screenshots signal signals studies study survey surveys testimonial testimonials trial trials`);
var PLURAL = /^(?:audits|awards|benchmarks|cases|comments|dashboards|demos|examples|experiments|findings|metrics|models|numbers|papers|ratings|reports|results|reviews|scores|screenshots|signals|studies|surveys|testimonials|trials)$/;
var STARTER = any("a an her his its my our that the their these this those your");
var ASSERTS = any(`analyze analyzed analyzes compare compared compares cover covered covers describe described describes examine examined examines inform informed informs measure measured measures modeled offer offered offers
predict predicted predicts reported test tested tests track tracked tracks confirm confirmed confirms demonstrate demonstrated demonstrates document documented documents establish established establishes imply implied implies indicate
indicated indicates prove proved proven proves reveal revealed reveals show showed shown shows signal signaled signalled signals suggest suggested suggests support supported supports tell told validate validated validates verified
verifies verify`);
var RELATION = any("about against among around as at beside between by compared containing for from in including near of on or over under with without and");
var EVIDENCE_CLAIM = new RegExp(`^ (?!that ${STARTER})(?=${STARTER}|${EVIDENCE})(?:(?!${RELATION}|${ASSERTS})\\S+ )*?(?!${ASSERTS})(${EVIDENCE})(?:${any("can could had has have may might will would")})?${ASSERTS}\\S`);
var REPORTS = any(`communicate communicated communicates convey conveyed conveys demonstrate demonstrated demonstrates establish established establishes explain explained explains indicate indicated indicates offer offered offers
provide provided provides prove proved proves reveal revealed reveals say said says show showed shows signal signaled signalled signals suggest suggested suggests tell told tells`);
var TELLS_LITTLE = new RegExp(`^(?:${REPORTS}(?:(?:buyers|readers|us|you) )?(?:(?:(?:very )?little|nothing|not much|only so much|something) (?:about |$)|no (?:context|evidence|information|insight) (?:(?:about|into) |$))
|(?:(?:did|does) not |didn't |doesn't )${REPORTS}(?:anything|much) (?:about |$))`.replaceAll("\n", ""));
var NO_VERDICT = new RegExp(`^(?:${any("can't cannot couldn't didn't doesn't don't won't wouldn't")}|${any("can could did do does will would")}not )${any("account address answer capture confirm cover decide determine establish guarantee justify measure predict resolve settle speak support tell")}(?:(?!${any("because if since unless until when while")})\\S+ )+$`);
function isEvidenceLimit(a, b) {
  const head = a.w.match(EVIDENCE_CLAIM)?.[1].trim();
  const [, pronoun, rest] = b.w.match(/^ (it|that|this|these|they|those) (.*)$/) ?? [];
  if (!head || !pronoun) return false;
  const same = PLURAL.test(head) === /^the|^those/.test(pronoun);
  return same && TELLS_LITTLE.test(rest) || (same || head === "data") && NO_VERDICT.test(rest) && !/\d/.test(b.low) && !isCorrection(b);
}
function isSloganPair(a, b) {
  const both = `${a.w}|${b.w}`;
  if (/^ (.+ )is enough for (?:this|that) \| \1is the curriculum $/.test(both) || /^ it is less .*\| it is more /.test(both) || GETS_ONE.test(a.w) && GETS_ANOTHER.test(b.w)) return true;
  return a.words.at(-1)?.key !== b.words.at(-1)?.key && (GIVES_YOU.test(a.w) && GIVES_YOU.test(b.w) || JUDGES.test(a.w) && JUDGES.test(b.w));
}
function contrastiveAphorism(lines) {
  const all = paragraphs2(lines).flatMap(({ id, sentences: sentences2 }) => sentences2.map((s) => ({ id, s, c: clean(s, /^(?:and|but|so|because) /) })));
  return all.filter(({ id, c }, i) => {
    const next = all[i + 1];
    return APHORISMS.some(([re, most]) => c.words.length <= most && re.test(c.w)) && !isConcrete(c) || next && (isEvidenceLimit(c, next.c) || next.id === id && isSloganPair(c, next.c));
  }).flatMap(({ id, s }) => markOf(id, s));
}
var full = ({ w }) => w.replace(/^ (now )?(i'm|(?:he|it|she|that)'s|(?:they|we|you)'re) /, (_, now = "", short) => ` ${now}${short.replace("'m", " am").replace("'s", " is").replace("'re", " are")} `);
var ADVERB2 = any("actually automatically just necessarily really usually");
var ADVERBS = `(?:${ADVERB2})*(?!${ADVERB2})`;
var DO_NOT = "(?:(?:do|does|did) not |(?:don't|doesn't|didn't) )";
var ACT_NOT = `(?:(?:do|does|did) not |${any("don't doesn't didn't can't couldn't hadn't hasn't haven't mightn't mustn't needn't shan't shouldn't won't wouldn't")})`;
var NEGATION = any("not never isn't aren't wasn't weren't don't doesn't didn't can't couldn't hadn't hasn't haven't mightn't mustn't needn't shan't shouldn't won't wouldn't cannot");
var JOINING = "because if since though until when while";
var CONNECTOR2 = any(JOINING);
var HAS_CONNECTOR = one(JOINING);
var CONNECTORS2 = new Set(split(`${JOINING} after`));
var PRONOUN_IS = "(?:i am|(?:he|she|this|that) is|it (?:is|was)|they (?:are|were)|(?:you|we) are) ";
var subject = (not) => `((?:(?!${not})[^ |]+ ){1,8}?)${not}`;
var NEGATED = new RegExp(`^ ((?:\\S+ )*?)(?:(is|are|was|were)n't |(am|is|are|was|were) (?:(?:${ADVERB2})*not |(?=(?:never|nobody|none|nothing|nowhere|no(?! longer)) )))(.*)$`);
function negated(text) {
  const [, who, short, verb, rest] = text.match(NEGATED) ?? [];
  return rest === void 0 ? void 0 : { who, verb: short ?? verb, rest, short: /^(?:\S+ ){1,8}$/.test(who) };
}
var FRAMING = one("answer fix goal issue key point problem solution strategy");
var PASSIVE = any("associated caused classified created entered linked owned paid passed produced recorded regulated sent stored used defined described marked");
var EXPLAINS = new RegExp(`^ (?:${PRONOUN_IS}${PASSIVE}|(?:(?!${any("and but that when where which while")})\\S+ )*?${PASSIVE}${any("as by for from in to with")})`);
var RELATES = new RegExp(`^ ${PRONOUN_IS}${any("best better critical essential important necessary recommended safest")}to | (?:amount of|defined to be|derived from|intended for|owned by|property of|symptom of|unit of|used to) |^ \\S+ use[sd] (?:\\S+ )*?(?:created|produced) (?:by|from|in) `);
var QUANTITY = new Set(split("half one two three four five six seven eight nine ten"));
var TIME = one("today tomorrow tonight yesterday noon midnight monday tuesday wednesday thursday friday saturday sunday");
var digits = (s) => s.words.filter(({ key }) => /\d/.test(key)).length;
function hasReference(a, b, text) {
  const numbers = digits(a) + digits(b);
  const words = [a, b].flatMap(({ words: own }) => own.map(({ text: word }, i) => ({ word, i })));
  const names = words.filter(({ word, i }) => i && /^[A-Z]/.test(word) && word !== word.toUpperCase()).length;
  return numbers > 1 || /[/_@]/.test(text) || numbers > 0 && words.some(({ word }) => word.length > 1 && word === word.toUpperCase() && word !== word.toLowerCase()) || names > 2 || names > 1 && numbers + count(a, QUANTITY) + count(b, QUANTITY) > 0;
}
function isStaged(a, b, text) {
  const { who = "", rest = "" } = negated(full(a)) ?? {};
  if (a.words.length <= 6 && b.words.length <= 6 || FRAMING.test(` ${who}`) || FRAMING.test(` ${rest.split(" ").slice(0, 4).join(" ")} `)) return true;
  const next = full(b);
  const reason = HAS_CONNECTOR.test(a.w);
  return !(RELATES.test(next) || !a.w.includes(" caused ") && next.includes(" caused by ") || reason && (EXPLAINS.test(next) || digits(b) + count(b, QUANTITY) > 0 || TIME.test(next)) || EXPLAINS.test(next) && hasReference(a, b, text));
}
var STARTS_PRONOUN = new RegExp(`^ ${PRONOUN_IS}`);
var STARTS_PRONOUN_NOT = new RegExp(`^ ${PRONOUN_IS}(?:${ADVERB2})*${NEGATION}`);
function isCopular(a, b) {
  const first = negated(full(a));
  const second = full(b);
  return Boolean(first?.short && (second.startsWith(` ${first.who}${first.verb} `) || STARTS_PRONOUN.test(second) && !STARTS_PRONOUN_NOT.test(second)));
}
var ABSTRACT2 = one("alignment answer change clarity comfort complexity direction execution failure fix focus growth impact intention lesson meaning momentum perfection point progress purpose signal solution strategy truth value work");
var ABOUT_TEXT = one("code comment commit coverage detector diff example expected filename fixture implementation literal markdown matcher normalized output prompt production quoted raw screenshot sentence string tag");
var JUDGED = one("bad broken empty incomplete messy sloppy untidy useless");
var METAPHOR = new RegExp(`^ ${PRONOUN_IS}(?:${ART})?${any("barrier bottleneck bridge door gate market shelf wall window")}`);
var FUNCTION = new Set(split("a about an and are as at been but by for from have her his in into its just like more most not of on only or our some than that the their them these they this those to was were what when which will with your"));
var NOT_WORDS = new Set(split(NEGATION.slice(3, -2).replaceAll("|", " ")));
function isParallel({ words, low }, at) {
  const [before, after] = [words.slice(0, at), words.slice(at + 1)].map((half) => half.map(({ key }) => key));
  if (before.length < 3 || after.length < 3) return false;
  const pairs = (half) => half.slice(1).flatMap((word, i) => FUNCTION.has(word) && FUNCTION.has(half[i]) ? [] : [`${half[i]} ${word}`]);
  const known = new Set(pairs(before));
  return pairs(after).some((pair) => known.has(pair)) || !/\d/.test(low) && after.some((word) => word.length > 3 && !FUNCTION.has(word) && before.includes(word));
}
function isInlineReframe(s) {
  const { text, words, w } = s;
  const own = negated(full(s));
  const clauses = text.split(";");
  if (clauses.length === 2 && JUDGED.test(` ${negated(full(view(clauses[0])))?.rest ?? ""}`) && METAPHOR.test(full(view(clauses[1])))) return true;
  const at = words.findIndex(({ key }) => NOT_WORDS.has(key));
  if (!own && at < 0) return false;
  if (/^ \S+ (?:didn't|did not) wait $/.test(w)) return true;
  if (isCorrection(s)) return false;
  const comma = own ? text.indexOf(",") : -1;
  if (comma >= 0) {
    const [a, b] = [view(text.slice(0, comma)), view(text.slice(comma + 1))];
    if (!/ (?:because|if|since|though|until|when|while|and|but|or) /.test(a.w) && !STARTS_PRONOUN_NOT.test(full(b)) && isStaged(a, b, text) && isCopular(a, b)) return true;
  }
  if (at < 0) return false;
  if (/^ not because .* but because /.test(w) && ABSTRACT2.test(w)) return true;
  const after = ` ${words.slice(at + 1).map(({ key }) => key).join(" ")} `;
  if (HAS_CONNECTOR.test(after)) return false;
  if (own?.rest.startsWith("just ") && (own.rest.includes(` ${own.who}${own.verb} `) || own.rest.includes(` it ${own.verb} `))) return true;
  if (words[at].key !== "not" || ABOUT_TEXT.test(w) || /^ (?:all|any|every|only|too) /.test(after)) return false;
  const isAbstract = ABSTRACT2.test(w);
  if (/,\s*$/.test(text.slice(0, words[at].start)) && (isAbstract || isParallel(s, at))) return true;
  return isAbstract && / (?:also|but|instead|rather) /.test(after) && !after.startsWith(" help but ");
}
var PAYOFF = any("becomes creates depends exposes lands means moves needs points requires reveals shifts shows turns");
var STAGED_PAIRS = [
  // "This does not mean X. It means Y."
  `^ ${subject(DO_NOT)}${ADVERBS}(?:mean|make) [^|]*\\| (?:\\1(?:means? |(?:does|do) mean )|(?:it|this|that) (?:means|does mean) )`,
  `^ ${subject(DO_NOT)}need [^|]*\\| (?:\\1needs? |(?:they|you|we) need )`,
  // "It does not X. It does, however, Y."
  `^ ${subject(DO_NOT)}${ADVERBS}(?:(?!${CONNECTOR2}|(?:but|however|yet) )[^ |]+ )+\\| (?:instead )?(?:\\1|(?:he|i|it|she|that|they|this|we|you) )(?:do|does|did) (?:(?:also|however|instead|nonetheless|still|though) )*${ADVERBS}(?!${NEGATION}|(?:also|however|instead|nonetheless|still|though) )\\S+ (?:(?!${CONNECTOR2})\\S+ )*$`,
  `^ ${subject(ACT_NOT)}${ADVERBS}${any("avoid change create end erase fix guarantee make mean remove replace require skip solve")}(?:(?!${CONNECTOR2})[^ |]+ )*\\| (?:instead )?(?:it|this|that|they|we|you) ${ADVERBS}${PAYOFF}`,
  "^ not because .*\\| because "
].map((source) => new RegExp(source));
var SAME_VERB = new RegExp(`^ ${subject(ACT_NOT)}${ADVERBS}([^ |]+?)(y?) [^|]*\\| (?:instead )?\\1(?:\\2\\3(?:e?s|e?d)?|\\2ies) `);
var NO_LONGER = new RegExp(`^ ((?:${PRONOUN_IS})(?=no longer )|(?:[^ |]+ ){1,8}?was )no longer `);
var PASSIVE_NEXT = new RegExp(`^ ${PRONOUN_IS}${ADVERBS}\\S*ed `);
var NOT_JUST = /^ ((?:\S+ ){1,8}?)(?:am|is|are|was|were) (?:not|no longer) (?:just|merely|only) /;
var ACTED_NOT = new RegExp(`^ ((?:(?!${ACT_NOT}|${any("believed explained reckoned reported said thought")})\\S+ ){1,8}?)${ACT_NOT}(?:(?!and )\\S+ )+$`);
var ACTS = new RegExp(`^ ${ADVERBS}${any(`asked built called checked checks compare compared compares crossed decided decides followed follows found gave kept left looked made moved opened pointed pulled raised rank ranked ranks read reads reached reasoned
reasons returned returns said sat shifted started stood stopped took turned walked went`)}`);
var SETS_POLICY = new RegExp(`^ ${ADVERBS}sets? (?:(?:a|an|one|that|the|this) )?(?:${any("access approval business content deployment editorial governance launch operating pricing quality release review safety security service spending technical testing usage")})?${any("condition criterion policy principle requirement rule standard threshold")}$`);
var NEVER_MET = new RegExp(`^ (?:it|they) (?:\\S+ ){0,2}never ${any("compared considered encountered entered evaluated found met qualified ranked reached reviewed selected seen")}`);
var afterSubject = (who, text, pronoun) => text.startsWith(` ${who}`) ? text.slice(who.length) : who.trim().includes(" ") && pronoun.test(text) ? text.replace(/^ \S+/, "") : void 0;
function isPairReframe(a, b) {
  const [first, second] = [full(a), full(b)];
  const own = negated(first);
  if (!/[.!?]$/.test(a.text) || !/[.!?:]$/.test(b.text) || !(own || new RegExp(` (?:${NEGATION}|no longer )`).test(first))) return false;
  const [calm, calmNext] = [a, b].map(({ words }) => !words.some(({ key }) => CONNECTORS2.has(key)));
  const next = second.replace(/^ instead /, " ");
  const actor = own?.short && /^\S+ing /.test(own.rest) ? own.who : first.match(ACTED_NOT)?.[1];
  const rest = actor && a.words.length <= 14 && !HAS_CONNECTOR.test(first) && calmNext ? afterSubject(actor, next, /^ (?:they|it|he|she) /) : void 0;
  if (rest && SETS_POLICY.test(rest)) return true;
  if (b.text.endsWith(":")) return false;
  if (rest && ACTS.test(rest)) return true;
  const both = `${first}|${second}`;
  const text = `${a.text} ${b.text}`;
  if (STAGED_PAIRS.some((re, i) => re.test(both) && (i !== 2 || !/\d/.test(text)))) return true;
  if (SAME_VERB.test(both) && (calmNext || b.words.every(({ key }) => !CONNECTORS2.has(key) || !calm && a.w.includes(` ${key} `)))) return true;
  if (own && /(?:^| )(?:agent|assistant|engine|model|system|tool) $/.test(own.who) && /^\S+ing /.test(own.rest) && NEVER_MET.test(second) && b.words.length <= 10 && !HAS_CONNECTOR.test(second)) return true;
  if (/^ not (?:a|an|the) /.test(first) && a.words.length <= 8 && (STARTS_PRONOUN.test(second) || /^ (?:a|an|the) /.test(second))) return true;
  if (/^ the problem is not | not the problem $/.test(first) && b.words.length <= 8 && / (?:is|was|are|were) $/.test(second)) return true;
  const was = first.match(NO_LONGER)?.[1].replace(/\S+ $/, "");
  if (was && afterSubject(was, second, /^ (?:they|it) /) !== void 0 && !PASSIVE_NEXT.test(second)) return true;
  const pivot = first.match(NOT_JUST)?.[1];
  return isStaged(a, b, text) && (isCopular(a, b) || /^ (?:instead|rather) /.test(second) && !isCorrection(view(text)) || Boolean(pivot && !STARTS_PRONOUN_NOT.test(second) && afterSubject(pivot, second, /^ (?:they|it) /) !== void 0));
}
var FRAMED = any("audit content data feed index indexing metadata page product search seo visibility");
var LABEL = `(?:${ART})?((?:[^ |]+ ){1,4})`;
var USED_TO_BE = [[`((?:[^ |]+ ){0,3}${FRAMED})`, "(?:\\1|(?:it|that|this) )"], ["((?:it|that|this) )", "\\1"]].map(([who, again]) => new RegExp(`^ ${who}used to be ${LABEL}\\| (?:now )?${again}is ${LABEL}$`));
var CATEGORY = new RegExp(`(?:^| )${any(`acquisition administration advertising analytics answer automation awareness brand channel commerce compliance content control conversion copy decision delivery demand discoverability discovery distribution
documentation editorial enablement engagement execution experience governance growth hygiene implementation indexing infrastructure management maintenance market marketing media merchandising operations optimization page plumbing policy
positioning procurement product production publishing ranking recommendation regulation reporting retrieval retention revenue risk sales search security service sourcing storefront strategy support trust visibility workflow work`)}$`);
var DETAIL = one(`after although because before if since therefore until when while above at behind below beside between by from in inside into near of on outside through to under with within
blue cold dry empty full green heavy hot large light local long optional red required shared short small tall warm weekly wet wide`);
function isTemporal(a, b) {
  if (!a.w.includes(" used to be ") || [a, b].some(({ low }) => !/[.!?]$/.test(low) || /["`\d]|(?<!\p{L})'|'(?!\p{L})/u.test(low))) return false;
  const [, who, old, now] = USED_TO_BE.map((re) => `${a.w}|${full(b)}`.match(re)).find(Boolean) ?? [];
  return Boolean(who) && (CATEGORY.test(old) || CATEGORY.test(now)) && !DETAIL.test(` ${who}${old}${now}`) && !/^\S+e[dn] /.test(old) && !/^\S+e[dn] /.test(now);
}
var LOOKS = new Map([[
  "buy buys bought",
  "choose chooses chose",
  "compare compares compared",
  "evaluate evaluates evaluated",
  "find finds found",
  "inspect inspects inspected",
  "purchase purchases purchased",
  "read reads",
  "review reviews reviewed",
  "search searches searched",
  "select selects selected",
  "scan scans scanned"
]].flat().flatMap((forms) => split(forms).map((form) => (
  /** @type {const} */
  [form, forms]
))));
var LOOK = `(${[...LOOKS.keys()].join("|")}) `;
var PEOPLE = new RegExp(`^ (?:(?:nobody|no one) |(?:(?:the|most|many) )?${any("buyers customers people readers researchers shoppers users visitors")}(?:don't |doesn't |didn't |do not |(no longer )))${LOOK}((?:\\S+ )+?)((?:anymore|now|any longer|these days) )?$`);
var MACHINE = new RegExp(`^ (?:${ART})?(?:${any("agent agents ai algorithm algorithms assistant assistants bot bots crawler crawlers machine machines model models system systems")}){1,2}${LOOK}((?:\\S+ )+)$`);
var CAUSE = one("after because if since therefore until when while");
var OBJECT_PRONOUN = new Set(split("he her him it me she them they us we you"));
var FILLER = /* @__PURE__ */ new Set([...OBJECT_PRONOUN, ...split("a an and at for from in its my of on our the their to your")]);
var SURFACE = new Set(split("catalog dashboard database feed index listing page report site"));
function isAudience(a, b) {
  const [, longer, look, object, time] = a.w.match(PEOPLE) ?? [];
  const [, again, next] = b.w.match(MACHINE) ?? [];
  if (!(longer || time) || !next || LOOKS.get(look) !== LOOKS.get(again) || a.words.length > 24 || b.words.length > 20 || [a, b].some(({ low, w }) => /["`\d]/.test(low) || CAUSE.test(w))) return false;
  if (split(next).every((word) => OBJECT_PRONOUN.has(word))) return false;
  const contents = [object, next].map((words) => new Set(split(words).filter((word) => !FILLER.has(word))));
  const same = ([one2, two] = contents) => one2.size === two.size && [...one2].every((word) => two.has(word));
  const cores = contents.map((words) => new Set([...words].filter((word) => !SURFACE.has(word))));
  return same() || cores[0].size > 0 && same(cores);
}
var ARTIFACT = any("attribute catalog content description document evidence feed field listing metadata page profile record report");
var ARTIFACTS = new RegExp(` ${ARTIFACT}`);
var TECHNICAL_FACT = one("backup bytes checksum citation citations code database debug debugging disk error measurement measurements parser pressure psi records schema semicolon stack tank trace valve voltage");
var isFact = ({ low, w }) => /["`\d]/.test(low) || CAUSE.test(w) || TECHNICAL_FACT.test(w);
var FAILS_NOT = new RegExp(` ${any("aren't cannot can't didn't doesn't don't hadn't hasn't haven't isn't not wasn't weren't won't wouldn't")}(?:\\S+ ){0,2}${any("fail fails failed lose loses lost miss misses missed")}`);
var NEVER_ENTERS = new RegExp(`^ \\S.* never (?:\\S+ )*?${any("appear appears compare compares enter enters include includes qualify qualifies rank ranks reach reaches recommend recommends select selects")}`);
var OUTCOME = one("comparison consideration decision discoverability distribution market ranking recommendation results selection visibility");
var isOmission = (a, b) => FAILS_NOT.test(a.w) && NEVER_ENTERS.test(b.w) && a.words.length <= 32 && b.words.length <= 16 && (OUTCOME.test(a.w) || OUTCOME.test(b.w)) && !isFact(a) && !isFact(b) && (/^ (?:drop|leave|omit|remove|skip) /.test(a.w) && ARTIFACTS.test(view(a.text.split(",")[0]).w) || new RegExp(` no (?:\\S+ ){0,2}${ARTIFACT}`).test(a.w));
var NEVER_SAYS = new RegExp(`^ (?=(?:\\S+ ){1,5}never )(?:(?!never )\\S+ )*?${ARTIFACT}(?:(?!never )\\S+ )*never ${any("describe described describes explain explained explains include included includes list listed lists mention mentioned mentions say said says show showed shown shows state stated states")}\\S`);
var CHOSEN = any("appeared compared considered included qualified ranked reached recommended rejected selected shown");
var NOT_THEN_NEVER = new RegExp(` not (?:\\S+ ){0,2}(${CHOSEN})(?:\\S+ )*?never (?:\\S+ ){0,2}\\1`);
var NEVER_CHOSEN = new RegExp(`(?<= never (?:\\S+ ){0,2})${CHOSEN}`, "g");
var isSelection = (s, beside = false) => s.words.length <= 14 && !isFact(s) && (/[–—]|(?:^|\s)-|-(?:\s|$)/.test(s.text) && NOT_THEN_NEVER.test(s.w) || beside && [...s.w.matchAll(NEVER_CHOSEN)].length > 1);
var PIVOT = "(?:(?:and|but|so) )?";
var IS = "(?:am|(?:is|are|was|were)(?:n't)?) ";
var COLONS = new RegExp(`^ ${PIVOT}((?:[^ |]+ ){1,8}?)${IS}not (?:(?:just|only|merely) )?\\| ${PIVOT}(?:\\1|(?:it|this|that) )${IS}$`);
var MAKES = new RegExp(`^ ${PIVOT}${subject(DO_NOT)}${ADVERBS}make [^|]*\\| ${PIVOT}(?:\\1(?:does|do) mean |(?:it|this) (?:means|does mean) )`);
var outermost = (found) => [...new Set(found.filter(([start, end]) => !found.some(([from2, to]) => from2 <= start && to >= end && to - from2 > end - start)).map(([start]) => start))];
function negationReframe(lines) {
  const all = paragraphs2(lines);
  return all.flatMap(({ id, sentences: sentences2 }, at) => {
    const found = [];
    sentences2.forEach((s, i) => {
      const [next, third] = sentences2.slice(i + 1);
      if (isInlineReframe(s) || isSelection(s)) found.push([i, i]);
      if (next && (isTemporal(s, next) || isAudience(s, next) || isOmission(s, next) || isPairReframe(s, next))) found.push([i, i + 1]);
      if (next && s.words.length <= 18 && NEVER_SAYS.test(s.w) && !isFact(s)) {
        if (isSelection(next, true)) found.push([i, i + 1]);
        else if (third && next.words.length > 0 && next.words.length <= 3 && !isFact(next) && !next.w.includes(" never ") && isSelection(third, true)) found.push([i, i + 2]);
      }
    });
    const line = (p) => p?.sentences.length ? full(p.sentences[0]) : "";
    const opens = (p) => p.sentences.length === 1 && p.sentences[0].text.endsWith(":");
    if (opens(all[at]) && all.slice(at + 1, at + 5).some((next) => opens(next) && COLONS.test(`${line(all[at])}|${line(next)}`)) || MAKES.test(`${line(all[at])}|${line(all[at + 1])}`)) found.push([0, sentences2.length - 1]);
    return outermost(found).flatMap((i) => markOf(id, sentences2[i]));
  });
}
var ROLE = any("agent analyst author creator editor model producer researcher writer");
var TO_BE2 = any("are is was were");
var ASSIGNS = new RegExp(`^ (?=(?:(?!${TO_BE2})\\S+ ){1,3}${TO_BE2}(?:\\S+ ){1,4}$)(?:${ART})?((?:\\S+ )+?)${TO_BE2}(?:${ART})?((?:\\S+ )+)$`);
var EXPLAINED = one("although because if since so therefore unless when where which while who after at before by from in into of on through to under with");
var ENDS_ROLE = new RegExp(`(?:^| )${ROLE}$`);
var WRITES = one("author creator editor producer writer");
var COMPONENT = /(?:^| )(?:basis|context|goal|input|material|output|source) $/;
var MATERIAL = /(?:^| )(?:article|brief|content|copy|draft|evidence|findings|interviews|notes|recommendation|report|research|transcript) $/;
var INTERFACE = one("array bytes classifier csv event file image interface json object request response schema service string tensor vector");
function assignment(text) {
  for (const part of [text, text.split(/[,;]| [-–—] /)[0]]) {
    const [, one2, two] = /[`()[\]{}=<>/\\\d]/.test(part) ? [] : view(part).w.match(ASSIGNS) ?? [];
    if (two && !EXPLAINED.test(` ${one2}${two}`)) return { one: one2, two };
  }
  return void 0;
}
function isAssignmentPair(first, second) {
  const both = [assignment(first), assignment(second)];
  const actor = both.find((a) => a && ENDS_ROLE.test(a.one) && ENDS_ROLE.test(a.two));
  const component = both.find((a) => a && COMPONENT.test(a.one));
  return Boolean(both[0] && both[1] && actor && component && (WRITES.test(` ${actor.one}${actor.two}`) || MATERIAL.test(component.two)) && !INTERFACE.test(` ${actor.two}${component.two}`));
}
var componentAssignment = (line) => read(line).flatMap((s, i, all) => {
  const clauses = s.text.split(/[,;]|(?<=\s)[-–—](?=\s)/);
  return clauses.length === 2 && isAssignmentPair(clauses[0], clauses[1]) || all[i + 1] && isAssignmentPair(s.text, all[i + 1].text) ? whole(s.first) : [];
});
var long = (source) => new RegExp(source.replaceAll("\n", ""));
var THE = `(?:${ART})?`;
var TRANSITION = new RegExp(`^ ${phrases(`accordingly, additionally, as a result, consequently, conversely, crucially, furthermore, hence, however, in addition, in conclusion, in contrast, in turn, indeed, moreover, nevertheless, nonetheless, notably, overall, similarly,
therefore, thus, ultimately`)}`);
var formalTransitionDensity = (line) => dense2(read(line).map((s) => ({ size: s.words.length, hits: TRANSITION.test(s.w) ? whole(s.first) : [] })), [120, 3], [5, 80, 3]);
var SIGNPOST = new RegExp(`^ (?:${any("notably importantly crucially significantly interestingly remarkably curiously tellingly strikingly")}|(?:(?:it's|it is) )?worth noting |(?:it's|it is) important to (?:note|remember) |it bears mentioning )`);
function significanceDensity(lines) {
  const all = paragraphs2(lines).flatMap(({ id, sentences: sentences2 }) => sentences2.map((s) => ({ id, s })));
  const found = all.filter(({ s }) => SIGNPOST.test(s.w));
  return found.length > 2 && found.length * 1e3 >= all.reduce((sum, { s }) => sum + s.words.length, 0) * 3 ? markOf(found[0].id, found[0].s) : [];
}
var CATEGORIES = any("examples types reasons factors foods triggers ways steps sections parts points things");
var FRAMING_OPENER = long(`^ (?:when it comes to |${any("one another")}${any("reason factor point thing")}is |to be (?:${any("brutally completely entirely perfectly quite really totally very")})?${any("blunt candid clear frank honest real transparent")}
|${phrases(`let me be clear, let me be honest, in all honesty, here's the thing, here's the kicker, honestly, frankly, candidly, truth be told, if i'm being honest, if i'm being perfectly honest, let me level with you, i'll be straight with you, i'll be frank,
no sugarcoating, i won't sugarcoat it, not to put too fine a point on it, let's be real, here's the deal, here's what's really going on, the fact of the matter is, the bottom line is, here's the truth, here's where it gets interesting,
in the grand scheme of things, it is worth considering that, it's fair to say, let's be honest, there are no easy answers, this is the important part, we are at an inflection point, make no mistake, here's the reality, let's face it, no doubt about it,
it goes without saying, as we all know`)})`);
var PREVIEW = new RegExp(` following (?:\\S+ )*?${any("sections section parts part pages page")}(?:\\S+ )*?${any("explore discuss examine cover")}| there (?:\\S+ )*?are (?:\\S+ )*?${any("certain common")}(?:\\S+ )*?${CATEGORIES}`);
var VAGUE_LIST = [one("some common certain several following many key main"), new RegExp(` ${CATEGORIES}`), one("include includes")];
var ANNOUNCES = /^the (?:reality|fact|simple truth|hard truth|harsh truth) is *(?:that |:)/;
var RETURNS = /^(?:[^,]{1,59}, )?i keep (?:coming back to|returning to|circling back to|going back to|landing on|thinking about)/;
var PLACE = / (?:at|from|in|near|to) (?!(?:January|February|March|April|May|June|July|August|September|October|November|December)(?![a-z]))[A-Z][a-z]/;
var boilerplateFraming = sentencesThat((s) => {
  const { low, w } = clean(s, /^(?:however, |but |and |so |that being said, )/);
  return FRAMING_OPENER.test(w) || PREVIEW.test(w) || VAGUE_LIST.every((re) => re.test(w)) || ANNOUNCES.test(low) || RETURNS.test(low) && !/ (?:because|since|until|which) /.test(w) && !PLACE.test(s.text.slice(s.text.search(/i keep /i)));
});
var OBSERVES = long(`^ (?:you (?:can )?see it everywhere |you see it after almost every |you can watch it happen in real time |you can tell the difference quickly |if this hits home |you (?:can )?see (?:this|it) when |you see (?:this|it) in |watch (?:how|what happens) 
|(?:this|that) is (?:where|when) (?:(?:most|many|some|a lot of|plenty of) )?(?:${any("people parents kids children couples teams founders writers readers managers leaders companies startups organizations marketers engineers developers students beginners clients brands agencies users we you i")}
${any("get gets got go goes went miss overreach stumble struggle fail lose slip stall stop give trip fall")}
|(?:the )?(?:${any("real actual hard true big quiet")})?${any("confusion guilt trouble work progress misunderstanding culture magic value damage friction risk learning growth leverage problems trust fun money story difference shift gap danger")}
${phrases("slips in, creeps in, starts, begins, lives, happens, gets lost, gets made, becomes visible, shows up, comes in, breaks down, falls apart, kicks in, pays off, hides, sits")}))`);
var observerGuidance = sentencesThat((s) => {
  const text = clean(s, /^(?:and|but|so) /);
  return OBSERVES.test(text.w) && !isConcrete(text);
});
var LESSON = long(`^ the (?:lesson here is |(?:${any("big bigger biggest core first hard hardest honest important key main obvious only practical real simple useful")}){0,2}${any("answer conclusion fix insight lesson lessons message move point rule solution strategy takeaway takeaways trick truth")}
(?:${phrases("here, there, for me, for us, for them, in practice, from this, from that, from all this")})?${any("became becomes is remains seems stays turned turns was")}(?:${any("almost always fairly mostly often pretty quite rather really surprisingly usually very")}){0,2}
${phrases("boring, clear, dull, easy, modest, mundane, obvious, plain, short, simple, simpler, small, smaller, straightforward, unglamorous, not (?:complicated|dramatic|exciting|glamorous|heroic|magic|new|what you think)")}(?!because |since ))`);
var lessonFraming = sentencesThat((s) => {
  const text = clean(s, /^(?:and |but |so |however, )/);
  return LESSON.test(text.w) && !isConcrete(text);
});
var OPENS2 = /^ (?:the interesting part is |in the (?:ever evolving landscape|realm of|world of) |in today's (?:digital age|fast paced world) |i used to (?=.* like a (?:normal|technical) person ))/;
var REVERSAL = new RegExp(`^ i used to ${any("assume believe call explain look read see talk think treat write")}(?:\\S+ )*?${any("actually but now then until wrong")}`);
var PROGRAMS = one("api cache canonical endpoint export html invoice job key list locale log logs offset parser request response server socket systemd token utc worker");
var llmOpeners = (lines) => paragraphs2(lines).filter(({ first }) => first).flatMap(({ id, sentences: sentences2 }) => sentences2.slice(0, 1).filter(({ w }) => OPENS2.test(w) || REVERSAL.test(w) && !PROGRAMS.test(w)).flatMap((s) => markOf(id, s)));
var FIRMLY = `(?:${any("clearly consistently strongly")})?`;
var THE_EVIDENCE = `(?:the (?:(?:strongest|recent|broader|available) )?)?evidence ${FIRMLY}`;
var THE_RESEARCH = `(?:the (?:broader |recent )?research|what the research|the (?:science|data|dataset|literature)|data|research|studies) ${FIRMLY}`;
var AUTHORITY_IS = new RegExp(`'s work is famous for a reason |^ (?:${THE_EVIDENCE}is (?:clear|strongest|not subtle)|the strongest recent evidence points|the broader research backs|${THE_RESEARCH}is (?:clear|not mysterious)) `);
var AUTHORITY_SAYS = new RegExp(`^ (?:${THE_EVIDENCE}(?:backs|points|shows|suggests)|${THE_RESEARCH}(?:backs|confirms|does show is|points|proves|shows|suggests)|${any("experts researchers scientists specialists")}${FIRMLY}(?:agree|keep (?:finding|saying|showing)|say)) `);
var CLAIMED = one("alignment aligned claim content decision engagement launch meeting meetings owner owners progress retention rollback strategy teams trust visibility");
var authorityPadding = sentencesThat((s) => {
  const { w } = clean(s, /^(?:however, |but |and |so )/);
  return (AUTHORITY_IS.test(w) || AUTHORITY_SAYS.test(w) && CLAIMED.test(w)) && !EVENT.test(w);
});
var AUTHORITY = new RegExp(`^ (?:${any("a body current growing latest many most multiple new numerous of recent several some the")}){0,4}?${phrases(`according to (?:experts|researchers|scientists), (?:data|evidence) (?:shows|suggests), experts (?:agree|recommend|say|warn|believe|suggest),
it is (?:commonly believed|considered|known for|regarded as|well established|widely accepted), many believe, research (?:confirms|indicates|proves|shows|suggests|has shown|has found), researchers (?:agree|have found|say|warn), science (?:says|shows),
scientists (?:agree|say|warn), some (?:critics )?argue, studies (?:confirm|indicate|prove|show|suggest|have shown), psychologists say, doctors (?:recommend|say), economists agree, the (?:science|data|evidence) is clear, (?:it is|it's) (?:no secret|well known) that`)}`);
var CITED = /\d|\[.*\]\(|doi:|et al|https?:\/\/|pmid:|source:|american academy of pediatrics|american psychological association|centers for disease control|cdc|fda|medlineplus|mayo clinic|national institutes of health|nih|who|world health organization/;
var uncitedAuthority = sentencesThat((s) => {
  const { low, w, words } = clean(s, /^(?:however, |but |and |so )/);
  return words.length > 4 && !s.link && AUTHORITY.test(w) && !CITED.test(low);
});
var VARIES = / (?:in some (?:individuals|people|children|cases)|from person to person|(?:may )?not necessarily|not all (?:individuals|people)) /;
var SOFT = [
  one("could may might"),
  one("broadly generally largely typically commonly potentially relatively usually"),
  VARIES,
  / (?:(?:is|are) believed|generally considered|(?:is|are) often (?:seen|treated)|(?:has|have) been reported|it is thought|research suggests|studies (?:suggest|have suggested)|more research is needed) /
];
var SOME_PEOPLE = new RegExp(` ${any("many most some certain various")}${any("adults children couples families people individuals kids moms parents experts research studies foods factors types cases patients patterns problems ways")}`);
var softeningLanguage = sentencesThat((s) => {
  const { w } = clean(s, /^$/);
  return SOFT.filter((re) => re.test(w)).length + Number(SOME_PEOPLE.test(w.replace(VARIES, " | "))) > 1;
});
var GROUP = "(?:adult|brand|buyer|client|couple|customer|dad|developer|employee|engineer|founder|human|kid|leader|manager|marketer|mom|organization|parent|reader|student|teacher|team|user|worker|writer)";
var GROUPS = `(?:${GROUP}s|businesses|children|companies|families|men|people|women) `;
var UNIVERSAL = long(`^ (?:(?:for )?(?:${phrases("everyone, everybody, we all, all of us, most of us, many of us, none of us, no one, nobody, anyone, anybody")}|(?:most|many|every|all|no|any) (?:of )?${GROUPS}|(?:every|any|no) ${GROUP} )(?:\\S+ ){0,5}?
${any(`want wants hope hopes deserve deserves crave craves look looks reach reaches try tries need needs wish wishes love loves hate hates fear fears prefer prefers struggle struggles assume assumes expect expects know knows believe believes think thinks
understand understands agree agrees feel feels tend tends forget forgets ignore ignores underestimate underestimates overestimate overestimates fail fails realize realizes`)}
|(?:many|most) ${GROUPS}keep ${any("asking looking reaching trying waiting hoping wondering")}
|(?:some|many) of the (?:most (?:important|meaningful|useful|valuable)|biggest|best|deepest|greatest|strongest) ${any("advances breakthroughs changes decisions ideas improvements insights lessons shifts skills")}
(?:in ${any("business careers design growth leadership life management strategy technology work writing")})?(?:(?:come|came|grow|grew|emerged?) from|(?:start|started|begin|began) with) 
${phrases("experiences outside work, unexpected places, ordinary moments, adversity, challenges?, discomfort, elsewhere, experiences?, failures?, setbacks?")}$)`);
var universalizingClaims = sentencesThat((s) => {
  const { low, w } = clean(s, /^(?:however, |but |and |so |ultimately, |after all, |in the end, )/);
  return UNIVERSAL.test(w) && !/\d/.test(low) && !s.text.endsWith("?");
});
function repeated(all, labelOf) {
  const groups = /* @__PURE__ */ new Map();
  for (const item of all) {
    const label = labelOf(item.s);
    groups.set(label, groups.get(label) ?? []);
    groups.get(label)?.push(item);
  }
  return [...groups].flatMap(([label, group]) => label && group.length > 2 ? [group] : []);
}
var SUBJECT_ENDS = / (?:changes|does|gets|is|matters|still|works) /;
function isInventory(all) {
  const heads = all.flatMap(({ w }) => split(w.split(SUBJECT_ENDS)[0]).filter((word) => !/^(?:an?|the|this|that|)$/.test(word)).slice(-1));
  return heads.length > 2 && heads.every((head) => /^(?:dose|patch|rule|test)$/.test(head));
}
var startOf = ({ words }) => words.length > 1 ? words.slice(0, /^(?:are|is|was|were)$/.test(words[2]?.key) ? 3 : 2).map(({ key }) => key).join(" ") : void 0;
function repeatedSentenceStarts(line) {
  const all = read(line).map((s) => ({ s }));
  const found = new Set(repeated(all, startOf).flat());
  return dense2(all.map((item) => ({ size: item.s.words.length, hits: found.has(item) ? whole(item.s.first) : [] })), [120, 3], [5, 70, 3]);
}
var ENDING = / (?:can (?:help|matter|work)|changes|does the work|gets worse|is (?:enough|the job|the point|useful)|matters|helps|works) $/;
function repeatedPredicateEnd(lines) {
  const all = paragraphs2(lines).flatMap(({ id, sentences: sentences2 }) => sentences2.map((s) => ({ id, s })));
  const found = new Set(repeated(all, ({ w }) => w.match(ENDING)?.[0]).filter((group) => !isInventory(group.map(({ s }) => s))).flat());
  return dense2(all.map((item) => ({ size: item.s.words.length, hits: found.has(item) ? [item] : [] })), [90, 3], [7, 90, 3]).map(({ id, s }) => {
    const [first, ...more] = s.words.slice(-split(String(s.w.match(ENDING))).length);
    const end = more.at(-1) ?? first;
    return { id, offset: s.start + first.start, length: end.start + end.text.length - first.start, whole: (
      /** @type {const} */
      true
    ) };
  });
}
var COMMON = new Set(split(`a an the this that these those each every some any no all both another such i you he she it we they me him her us them his hers its our ours your yours their theirs my mine there here in on at of to for from with by as into onto over
under after before during through between among about against within without upon across around and but or nor so yet because although though while if when whenever since unless until whereas however therefore thus also moreover furthermore meanwhile instead still
besides later soon now today once first second third finally overall generally typically often usually sometimes eventually initially subsequently is was are were be being been has have had do does did will would can could should may might must shall
chapter section part appendix figure table page step verse item`));
var SAME_FRAME = /^ (?:the (?:answer|fix|goal|lesson|point|result|trick) is|the useful move|what (?:helps|matters) is) /;
var stillFrame = ({ low, w }) => /`|^["']/.test(low) ? void 0 : w.match(/^ (?:\S+ ){1,4}?((?:can|could|may|might|must|should|will|would) still )\S/)?.[1];
var openerOf = ({ words: [first] }) => first && !COMMON.has(first.key) && !/^(?:.|\d+)$/u.test(first.key) ? first.key : void 0;
var tripleSentenceRepeat = (line) => read(line).flatMap((s, i, all) => {
  const three = all.slice(i, i + 3);
  const two = three.slice(0, 2);
  const same = (labelOf, group) => Boolean(labelOf(s)) && group.every((other) => labelOf(other) === labelOf(s));
  const isTriple = three.length > 2 && (same(openerOf, three) && !isInventory(three) || same(stillFrame, three));
  const isPair = two.length > 1 && two.every(({ text }) => text.length <= 120) && same(({ w }) => w.match(SAME_FRAME)?.[0], two);
  return isTriple || isPair ? whole(s.first) : [];
});
var EVALUATES = one(`accessible adaptable agile ambitious authentic bold clear collaborative compelling comprehensive connected consistent credible deliberate diverse durable dynamic effective efficient empowering engaging equitable fast flexible frictionless
future friendly holistic impactful inclusive innovative integrated intentional intuitive meaningful modern nuanced powerful practical reliable resonant ready resilient responsive robust scalable seamless secure simple strategic streamlined sustainable
thoughtful transformative transparent valuable vibrant`);
var VALUES = any(`accountability action adoption agility accessibility alignment awareness change clarity collaboration connection confidence consistency creativity culture dedication diversity engagement equity excellence experience flexibility friction growth
impact inclusion influence innovation integration leadership mission momentum opportunity progress purpose quality reach recognition relevance resilience reliability scalability security simplicity sustainability synergy transformation trust value visibility`);
var LINKS = new Set(split("are became become becomes feel feels felt is remain remained remains seem seemed seems was were"));
var GIVES = `advance advances build builds create creates cultivate cultivates deliver delivers drive drives enable enables facilitate facilitates generate generates improve improves inspire inspires promote promotes promise promises shape shapes spark sparks
strengthen strengthens support supports transform transforms unlock unlocks`;
var LISTS = new Set(split(`${GIVES} combine combines offer offers promised`));
var RHETORICAL = `${GIVES} deepen deepens foster fosters reduce reduces`;
var RHETORICALS = new Set(split(RHETORICAL));
var VALUE = new RegExp(` ${VALUES}`);
var GIVES_VALUE = new RegExp(`^ ${any(RHETORICAL)}(?:\\S+ )*?${VALUES}`);
var DISCOURSE = one(`agency approach brand business campaign company concept culture ecosystem event experience field framework initiative journey launch leader method mission model movement organization partnership platform process product program project proposal
redesign relationship roadmap service solution strategy system team technology tool vision work`);
var tripleWordRepeat = (line) => read(line).flatMap((s) => {
  const pieces = s.text.split(",");
  for (let i = 0, at = 0; i < pieces.length - 2; at += pieces[i].length + 1, i++) {
    const rest = pieces[i + 2].match(/^\s*and(\s.*)$/i)?.[1];
    const verb = rest && view(pieces[i]).words.filter(({ key }) => LINKS.has(key) || LISTS.has(key) || RHETORICALS.has(key)).at(-1);
    if (!verb || !DISCOURSE.test(view(s.text.slice(0, at + verb.start)).w)) continue;
    const [one2, two, three] = [pieces[i].slice(verb.start + verb.text.length), pieces[i + 1], [rest, ...pieces.slice(i + 3)].join(",")].map((text) => view(text).w);
    const each = (re) => [one2, two, three].every((w) => re.test(w));
    if (LINKS.has(verb.key) && each(EVALUATES) || LISTS.has(verb.key) && each(VALUE) || RHETORICALS.has(verb.key) && VALUE.test(one2) && GIVES_VALUE.test(two) && GIVES_VALUE.test(three)) return [wordOf(s, { ...verb, start: at + verb.start })];
  }
  return [];
});
var EMPHASIS = long(`^ (?:(?:that|this) (?:(?:${any("last first main small little one second final next")})?${any("part bit detail piece moment step distinction difference")}(?:${any("really still also actually truly always")})*${any("matters counts sticks lands mattered")}
|one change helped a lot |is (?:telling (?:you|us) something .*|still real change |how the ${any("pattern cycle loop habit story")}weakens 
|${any("discipline patience leverage craft judgment taste focus trust clarity courage maturity ownership rigor restraint growth progress leadership")}))|what helps is not brilliant )$`);
var emptyEmphasis = sentencesThat((s) => EMPHASIS.test(clean(s, /^(?:and|but|so|because) /).w));
var POINTING = "(?:that|this|these|those) ";
var DEFINITE = "(?:the|that|this|these|those) ";
var BE = "(?:is|are|was|were) ";
var ASKING = any("where how why what when who");
var SMALL = any("the a an it he she they we you i of in on at by for to from with about into than as and or but");
var COUNTS = any("matters mattered counts counted");
var LASTS = any("matters mattered counts counted helps helped works worked fails failed hurts hurt sticks stuck lasts lasted applies applied holds held wins won dies died burns burned stops stopped ends ended begins began remains remained follows followed");
var POINTS = new RegExp(`^ ${POINTING}(?:${BE}(?:${ASKING}\\S|(?!${ASKING}|${SMALL})\\S)|${any("looks look seems seem sounds sound feels feel appears appear")}|(?:\\S+ ){1,2}?${BE}(?:not |${ASKING}|(?!${SMALL})\\S))`);
var EMPHATIC = new RegExp(`^ (?:${POINTING}(?:(?!${LASTS})\\S+ ){0,3}${LASTS}|the (?:(?!${COUNTS})\\S+ ){0,3}${COUNTS})(?:$|(?:for|when|whenever|where) )`);
var DEFINES = new RegExp(`^ ${DEFINITE}((?:(?!${BE})\\S+ ){1,3})${BE}(?=${DEFINITE})`);
var hasName = (words) => words.slice(1).some(({ text }) => /^[A-Z][a-z]/.test(text));
function isDefinition({ text, words }, w) {
  const who = w.match(DEFINES)?.[1];
  if (!who || hasName(words)) return false;
  return / (?:answer|fact|lesson|line|point|problem|question|takeaway|truth) $/.test(` ${who}`) || view(text.replace(/^.*?(?<!\S)(?:is|are|was|were)(?!\S)/i, "").split(/[-;,]/)[0]).words.length <= 5;
}
function demonstrativeEmphasis(lines) {
  const found = paragraphs2(lines).flatMap(({ id, sentences: sentences2 }) => sentences2.filter((s) => {
    const w = s.w.replace(/^ (?:so|but|and|however) /, " ");
    const length = split(w).length;
    if (length < 3 || length > 12) return false;
    return isConcrete(s) ? !/\d/.test(w) && EMPHATIC.test(w) : POINTS.test(w) || EMPHATIC.test(w) || isDefinition(s, w);
  }).map((s) => ({ id, s })));
  return found.length > 2 ? found.flatMap(({ id, s }) => markOf(id, s)) : [];
}
var HELPER = "am are be been being can could did do does had has have is may might must shall should was were will would";
var HELPERS = one(HELPER);
var ACTION = any(`${HELPER} answer ask call check choose climb close compare consider count cross crouch examine face follow gaze glance hear inspect lead list listen look move notice observe open pick point pull reach read rest review run scan search see shift stare
step study sweep take track turn walk watch became began broke brought came caught chose drew drove ate fell felt flew forgot found gave got grew heard held hurt kept knew lay led left lost made met paid put ran rose said sat saw shook showed shot slept spoke stood
struck swept told took threw went won wrote checks chooses considers counts examines faces follows gazes glances hears inspects lists listens looks moves notices observes picks points reaches reads reviews scans searches sees shifts stares studies sweeps takes
tracks turns watches`);
var STARTS_SEQUENCE = new RegExp(`^ ${any("afterward afterwards also finally first later lastly next now second subsequently third then")}`);
var GOES_ON = any(`above across after against along apart aside among around at away back before behind below beneath beside between beyond by down forward for from in inside into near off on onto out outside over past right left straight through throughout to toward
towards under underneath up ahead here home there with within without`);
var HAS_VERB = new RegExp(`^ (?:\\S+ ){1,5}?(?:${ACTION}|\\S{2,}[^e ]ed (?:$|${GOES_ON}|${any("a all an any each every her his its my no one our several some the their three two your")}))`);
var isClause = ({ text, words, w }) => words.length > 2 && words.length < 25 && !/[?!]$/.test(text) && !STARTS_SEQUENCE.test(w) && HAS_VERB.test(w);
var COMMAND = new RegExp(`^ ${any("accept add build call check choose compare continue create cut drop feed find flow follow get give go hold keep leave let look make move notice pick read reduce run show start stop take think try use watch write")}\\S`);
var INVERTED = new RegExp(`^ (?:here|there) ${any("came come comes go goes lay lies remain remains sat sits stand stands stood went")}`);
var SUBJECT = one("he i it let's she they we you");
var STARTS_ON = new RegExp(`^ (?:${GOES_ON}|\\S*(?:ing|ed|ly) |${any("again almost another both each harder less more one once slowly softly separately still together")})`);
function goesOn({ text, words, w }) {
  if (/[?!]$/.test(text) || words.length < 2 || words.length > 9) return false;
  const body = w.replace(STARTS_SEQUENCE, " ");
  if (COMMAND.test(view(text.match(/.*[,:](.*)$/)?.[1] ?? "").w) || INVERTED.test(body) || / chapter [ivxlcdm]+ $/.test(w) || SUBJECT.test(body) || HAS_VERB.test(body) || HELPERS.test(body)) return false;
  return body !== w || STARTS_ON.test(body);
}
var PRONOUNS = "i you we they he she it this that these those";
var NO_FRAGMENT = one(`${PRONOUNS} ${HELPER}`);
var LEAD = new RegExp(`^ (?:${any("too most more less deeply completely possibly probably maybe weird strange odd pure total incredibly")}|\\S*ly \\S|\\S+ \\S*(?:ive|ous|al|ful|less) )`);
var LITTLE = "(?:the|a|an|and|or|but|to|of|in|on|at|for) ";
var OWNED = "(?:the|a|an|my|your|his|her|its|our|their) ";
var COMPLETE = [
  // "Birds came home."
  `(?!${LITTLE})\\S+ (?:\\S*ed |${any("ran went came felt heard found made took kept left thought knew got put said told held stood sat became wrote spoke won lost paid met read saw grew fell broke")})`,
  // "Take her home."
  `${any("feed leave notice stop start take keep get look think try make let give accept hold reduce")}(?:${any("me him her us them it my your our their")}|${LITTLE}|\\S*(?:er|ly) )`,
  // "Open the door."
  `(?!no )\\S+ ${OWNED}`,
  // "The boat sinks fast."
  `${OWNED}\\S+ (?:\\S+ )*?\\S*[^su ]s \\S`
].map((source) => new RegExp(`^ ${source}`));
function fragment(s) {
  const words = s.low.split(" ").map((word) => word.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ""));
  const w = ` ${words.join(" ")} `;
  if (words.length < 2 || words.length > 6 || words.includes("") || NO_FRAGMENT.test(w) || isClause(s)) return "";
  if (LEAD.test(w)) return "other";
  if (COMPLETE.some((re) => re.test(w))) return "";
  return words[0] === "no" && words.length < 6 ? "no" : "other";
}
var HAS_PRONOUN = one(PRONOUNS);
var isPayoff = ({ low, w, words }) => words.length > 2 && words.length < 29 && /^(?:more like|most|then|instead) /.test(low) && !HAS_PRONOUN.test(w);
function fragmentStacking(line) {
  const all = read(line);
  const kinds = all.map(fragment);
  const found = [];
  all.forEach((s, i) => {
    let end = i + 1;
    if (isClause(s)) while (end < all.length && goesOn(all[end])) end++;
    if (end - i > 2) found.push([i, end - 1]);
    if (kinds[i] === "no" && kinds[i + 1] === "no") found.push([i, i + 1]);
    if (!kinds[i] || kinds[i - 1]) return;
    while (kinds[end]) end++;
    const isStack = end - i > 1;
    if (all[end] && isPayoff(all[end])) end++;
    if (isStack && end - i > 2 && !isInventory(all.slice(i, end))) found.push([i, end - 1]);
  });
  return outermost(found).flatMap((i) => whole(all[i].first));
}
var placeOf = ({ w }, index) => w.slice(0, index).split(" ").length - 1;
var beats = (words, text, part, use = () => true) => (line) => dense2(read(line).map((s) => ({
  size: s.words.length,
  hits: [...s.w.matchAll(words)].filter(use).map(({ index }) => wordOf(s, s.words[placeOf(s, index)]))
})), text, part);
var BODY = new RegExp(long(` (?:(looked up at|rested (?:her|his|their) (?:paws|hands)|(?:step|walk|stand|turn|climb|wait|pull|lean|swallow|pick|flatten|flick)(?:s|ed|ing)?|stepped|stepping|stood|sits?|sat|sitting|cross(?:es|ed|ing)?|crouch(?:es|ed|ing)?|stop(?:s|ped|ping)?|pause[sd]?|pausing)
|(?:couldn't|could not) (?:help but feel|shake the feeling)|eyes never leaving|felt a (?:surge|profound sense)|ghost of a smile|(?:mischievous|dangerous) glint|voice was low|lowered (?:her|his|their) voice|smile played on (?:her|his|their) lips
|smile spread(?:ing)? across (?:her|his|their) face|looked tired|ears flattened|tail flicked|(?:ear|tail|chest|stomach|heart|breath|paw|hand|shoulder|jaw|throat|pulse|spine|neck)s?|skin|blink(?:s|ed|ing)?)(?= )`), "g");
var [MOVES, FEELS] = [true, false].map((moves) => beats(BODY, [95, 3], [4, 60, 3], ([, movement]) => Boolean(movement) === moves));
var bodyActionDensity = (line) => [MOVES, FEELS].map((group) => group(line)).find((found) => found.length) ?? [];
var WEAK_BEATS = beats(/ (?:blinked|breath|chest|fingers|flicked|floor|eyes|face|felt|found|gaze|glanced|heart|lean|look|looked|narrowed|shifted|shoulders|stepped|stomach|swallowed|tail|throat|tightened|turned|waited)(?= )/g, [95, 4], [5, 65, 4]);
var REAL_ACTION = one("arrow copied count counted cuff den drank drill field gate guards kits logged map measured nurse pulse recorded stage symbol");
var lowInformationBeatDensity = (line) => read(line).some(({ w }) => REAL_ACTION.test(w)) ? [] : WEAK_BEATS(line);
var perceptionVerbDensity = beats(/ (?:look(?:s|ed|ing)?(?! (?:for|up|under|into) )|watch(?:es|ed|ing)?|star(?:es?|ed|ing)|gaz(?:es?|ed|ing)|glanc(?:es?|ed|ing)|peered|squint(?:s|ed|ing)?|saw|focused|focusing|observed?|observing|study|studied|studying|noticed?|noticing|scan(?:ned|ning)?)(?= )/g, [80, 3], [3, 45, 2]);
var isPerson = (word) => Boolean(word) && (/^(?:he|i|she|they|we)$/.test(word?.key ?? "") || /^\p{Lu}/u.test(word?.text ?? ""));
var FEELING = long(`^ ((?:(?:and|but|so|then) )?(?:(?:i'm|he's|she's|they're|we're|you're) |(?!${any("cannot don't everything it nothing one something that there this what which")})(\\S+) ${any("am are be became become becomes been being feel feeling feels felt get gets got is looked looks seem seemed seems was were")})
(?:${any("a bit completely deeply little pretty quite really so still suddenly too truly utterly very")})*)${any(`afraid angry annoyed anxious ashamed bitter bored confused delighted depressed desperate devastated disappointed disgusted eager embarrassed excited frightened frustrated furious glad grateful
 happy heartbroken helpless hopeful hopeless hurt irritated jealous lonely mad miserable nervous overwhelmed panicked pleased proud relieved sad scared shocked stunned surprised tense terrified thrilled uneasy unhappy upset worried`)}(?:${any("again already now then too")})*(?:$|${any("about at by for of toward towards with")})`);
var emotionTelling = sentencesThat((s) => {
  const [, before, who] = s.w.match(FEELING) ?? [];
  if (!before || who && who !== "you" && !isPerson(s.words.find(({ key }) => key === who))) return false;
  return !/^["']|\d/.test(s.low) && !/[,;]/.test(s.text.slice(s.words[split(before).length].start));
});
var NO_CAUSE = `(?!(?:\\S+ )*?${any("after as because before if since to until when while")})`;
var STANDS_STILL = new RegExp(`^ \\S+ (?:(?:hesitated|lingered|paused|stopped|waited) for (?:a|one) (?:beat|moment|second) ${NO_CAUSE}|(?:lingered|remained|stood|waited) ${NO_CAUSE}(?:\\S+ )*?${any("at beside by in near next outside")}|kept pace (?:$|(?=(?:beside|behind|near|next|with) )${NO_CAUSE}))`);
var BODY_TAG = new RegExp(` (?:her|his|its|my|our|their|your) (?:ears?|tails?|whiskers?) (?:angled|angling|drooped|drooping|flicked|flicking|flattened|flattening|twitched|twitching) ${NO_CAUSE}`);
var emptyBeat = (line) => read(line).flatMap((s) => {
  const found = STANDS_STILL.test(s.w) && isPerson(s.words[0]) ? whole(s.first) : [];
  const tag = s.w.match(BODY_TAG);
  if (!tag) return found;
  const [first, , end] = s.words.slice(placeOf(s, Number(tag.index)));
  return [...found, { offset: s.start + first.start, length: end.start + end.text.length - first.start }];
});
var APPENDS = new Set(split(`aligning confirming contributing creating cultivating demonstrating driving embodying emphasizing encompassing enhancing ensuring evoking facilitating fostering highlighting illustrating marking offering reflecting reinforcing resonating
shaping showcasing signaling symbolizing underscoring`));
var CONCLUDES = new Set(split(`aligns aligned confirms confirmed contributes contributed cultivates cultivated demonstrates demonstrated drives drove embodies embodied emphasizes emphasized encompasses encompassed enhances enhanced ensures ensured evokes evoked
facilitates facilitated fosters fostered highlights highlighted illustrates illustrated marks marked offers offered reflects reflected reinforces reinforced resonates resonated shapes shaped showcases showcased signals signaled symbolizes symbolized underscores
underscored`));
var HEAVY = one("commitment dedication impact importance influence future relevance significance");
var TARGET = one(`alignment authenticity beauty change cohesion collaboration connection creativity culture development diversity engagement excellence experience evolution growth heritage identity inclusion innovation legacy movement moment momentum
notability opportunity potential progress purpose recognition resilience role shift simplicity solidarity success sustainability transformation trend unity value vision`);
var PRAISES = one(`broader collective continued cultural deep diverse dynamic enduring evolving fundamental growing historic historical inclusive innovative key lasting meaningful ongoing pivotal profound regional rich shared significant social sustainable
transformative unique vital`);
var superficialAnalysis = (line) => read(line).flatMap((s) => {
  const { text, words } = s;
  const from2 = words.findIndex(({ key, start }, i) => {
    const finite = CONCLUDES.has(key);
    if (finite ? i < 3 || !/^(?:and|which|thereby|thus)$/.test(words[i - 1].key) : !APPENDS.has(key) || !/[,;]\s*$/.test(text.slice(0, start))) return false;
    const rest = words.slice(i);
    const w = ` ${rest.map((word) => word.key).join(" ")} `;
    return (HEAVY.test(w) || TARGET.test(w) && PRAISES.test(w)) && !(finite && (/\d/.test(w) || hasName(rest)));
  });
  if (from2 < 0) return [];
  const last3 = words[words.length - 1];
  return [{ offset: s.start + words[from2].start, length: last3.start + last3.text.length - words[from2].start }];
});
var SHIFTS = any("change conversation debate evolution landscape movement shift transformation transition trend");
var SIGNIFICANT = long(` (?:(?:constitute|mark|represent|signal)s? ${THE}${any("defining historic important key major meaningful notable pivotal profound significant transformative")}
(?:${any("chapter development evolution milestone moment movement shift stage transition trend")}|turning point )
|(?:demonstrate|emphasize|highlight|illustrate|reinforce|reflect|underscore)s? (?:(?:\\S+ )?|(?:\\S+ ){0,5}${any("continued crucial cultural enduring growing historic historical key lasting profound significant vital")})${any("impact importance influence legacy need potential power relevance role significance value")}
|(?:(?:mark|reflect|represent|signal)s?|contributes? to|forms? part of) ${THE}(?:broader|larger|wider) ${SHIFTS}
|(?:shape|shaped|shapes|shaping) ${THE}(?:${any("broader cultural emerging entire evolving future global modern regional social whole")})?(?:${SHIFTS}|${any("budget career careers decade decision decisions outcome outcomes quarter year")})
|deeply rooted in (?:${any("cultural historical local shared social")})?${any("community culture heritage history identity tradition traditions values")}
|sets? the stage for ${THE}${any("broader important major new next significant transformative")}
|(?:leave|leaves|left|made) an? (?:enduring|indelible|lasting|significant) mark on 
|(?:serves?|stands?) as ${THE}(?:${any("compelling enduring important lasting powerful stark timely vivid")})?(?:beacon|reminder|symbol|testament) (?:of|to) 
|(?:became|is|remains?) ${THE}(?:${any("central enduring important key lasting major vital")})?focal point (?:for|in|of) )`);
var DRAWN = new RegExp(`^ ${any("arrow equation figure marker pointer table")}`);
var { linkingVerb, solutionNoun, solutionQualifier } = THIN["solution-boring-frame"].slots;
var BORING = new RegExp(`^ (?:that|the|this) (?:(?:${solutionQualifier}) )*(?:${solutionNoun}) (?=${any("about across among behind beneath beyond for from in of on over that through to under within without")})(?:(?!boring )\\S+ ){1,6}(?:${linkingVerb}) boring `);
var ENDS = { full: ["^ ", "$"], contains: [" ", ""], suffix: [" ", "$"], prefix: ["^ ", ""], connector: ["^ ", "(?:and|but|so|yet) "] };
function templatesOf({ mode, templates, slots }) {
  const all = templates.replaceAll("\n", "").split("|").map((template2) => {
    const [, own = mode, text] = (
      /** @type {RegExpMatchArray} */
      template2.match(/^(?:(\w+): )?(.*)$/)
    );
    const [start, end] = ENDS[
      /** @type {keyof typeof ENDS} */
      own
    ];
    const parts2 = text.split(" ").map((part) => part.startsWith("{") ? slots[part.slice(1, -1)].replaceAll("\n", "") : part);
    const needs = parts2.map((part) => part.split("|")).filter((entries) => entries.every((entry) => /^[\w' -]+$/.test(entry)));
    return {
      needs: needs.sort((a, b) => a.length - b.length).map((entries) => entries.map((entry) => ` ${entry} `)),
      source: `${start}${parts2.map((part) => `(?:${part}) `).join("")}${end}`,
      re: (
        /** @type {RegExp | undefined} */
        void 0
      )
    };
  });
  return {
    /** @param {string} w */
    test: (w) => all.some((one2) => one2.needs.every((entries) => entries.some((entry) => w.includes(entry))) && (one2.re ??= new RegExp(one2.source)).test(w))
  };
}
var thin;
var MARKED = /:\/\/|@|`|[a-z]\.[a-z]/;
var NUMERIC = "(?:date|days?|dollars?|failed|percent|percentage|quarterly|score|years?)";
var MEASURED = new RegExp(` (?:\\S*\\d\\S* ${NUMERIC}|${NUMERIC} \\S*\\d\\S*) `);
var CONNECTED = one("because therefore unless when whenever whereas which while");
var EXCUSES = one(`api archive assigned auditor billing bids crew decibels dns document doctor email endpoint facilities export generator html hydration hinge invoice key ledger lists masonry mark meter named offset parser qualified raw rebate removed repayment
recording router screening seam server sensor signed signatures signal service socket speaker split tagged temperature tax token trademark transcript trial volume wall`);
var semanticThinness = sentencesThat((s) => {
  const all = clean(s, /^$/).w;
  if (SIGNIFICANT.test(all) && !DRAWN.test(all)) return true;
  const { low, w, words } = clean(s, /^(?:and|but|so) /);
  if (MARKED.test(low) || MEASURED.test(w)) return false;
  const linked = CONNECTED.test(w);
  const cause = low.includes(":") && (/\d/.test(low) || TECHNICAL.test(w) || EVENT.test(w));
  if (words.length <= THIN["solution-boring-frame"].most && !linked && !cause && BORING.test(w)) return true;
  const excused = cause || EXCUSES.test(w);
  thin ??= Object.values(THIN).map((own) => ({ ...own, re: templatesOf(own) }));
  return thin.some((own) => words.length <= own.most && !(linked && !own.linked) && !(excused && own.broad) && own.re.test(w));
});
function termsIn(lines, list) {
  if (!isRead(lines)) return [];
  const words = (text) => view(text.replace(/[-‑]/g, " "));
  const all = lines.map(({ text }) => words(text ?? ""));
  return list.map((term) => ({ term: `"${term}"`, ...words(term) })).filter(({ words: words2 }) => words2.length).map(({ term, w, low }) => ({ term, has: all.some((line) => line.w.includes(w) && line.low.includes(low)) }));
}
var missing = (all) => all.filter(({ has }) => !has).map(({ term }) => term).join(", ");
var markNote = (lines, message) => lines.flatMap(markLine).slice(0, 1).map((f) => ({ ...f, message }));
function requiredTerms(lines, limits) {
  const names = missing(termsIn(lines, limits.requiredTerms));
  return names ? markNote(lines, `This note does not have ${names} from your list of required terms. Consider using each of them, or change the list in the settings.`) : [];
}
function recommendedTerms(lines, limits) {
  const all = termsIn(lines, limits.recommendedTerms);
  const used = all.filter(({ has }) => has).length;
  return all.length && used < limits.recommendedCount ? markNote(lines, `This note has ${used} of your recommended terms, and you want at least ${limits.recommendedCount}. Consider using some of these: ${missing(all)}.`) : [];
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

// src/own.js
var STAR = "𐎀";
var LETTERS = "[\\p{L}\\p{N}\\p{M}]*";
function wildcard(word) {
  const [first, ...parts2] = word.split(/\u{10380}+/u);
  const last3 = parts2.pop();
  return `${first}${parts2.map((part, i) => `(?=(${LETTERS}?${part}))\\${i + 1}`).join("")}${LETTERS}${last3}`;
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

// src/engine.js
var CODE = { ...any_exports, ...en_exports, ...de_exports, ...slop_exports, ...slopless_exports };
var START = "\n";
function keys(tests) {
  const words = new Set(tests.flatMap((t) => typeof t === "string" ? t.toLowerCase() : []));
  const all = tests.flatMap((t) => typeof t === "object" && "re" in t ? new RegExp(`^(?:${latin(t.re)})$`, "iu") : []);
  const base = all.length ? { has: (key) => words.has(key) || all.some((re) => re.test(key)) } : words;
  const at = (place) => tests.some((t) => typeof t === "object" && "at" in t && t.at === place);
  Object.assign(base, { start: at("start"), end: at("end"), any: tests.some((t) => typeof t === "object" && "re" in t && /^\.[*+]$/.test(t.re)) });
  const is = tests.flatMap((t) => typeof t === "object" && "is" in t ? t.is : []);
  const cased = tests.flatMap((t) => typeof t === "object" && "re" in t && t.case ? new RegExp(`^(?:${latin(t.re)})$`, "u") : []);
  if (!is.length && !cased.length) return base;
  const others = keys(tests.filter((t) => typeof t === "string" || !("is" in t || "re" in t && t.case)));
  is.forEach((word) => words.add(word.toLowerCase()));
  return Object.assign(base, { exact: (word) => is.includes(word) || cased.some((re) => re.test(word)) || others.has(word.toLowerCase()) });
}
function readPosition(position) {
  const { word, but, before, after, min = 1, max = Math.max(1, min), gap = 0, space } = typeof position === "string" ? { word: [position] } : position;
  const [words, no, noBefore, noAfter] = [word, but, before, after].map((tests) => tests && keys(tests));
  return { word: words, but: no, before: noBefore, after: noAfter, min, max: max === -1 ? 99 : max, gap: gap === -1 ? Infinity : gap, space };
}
var single = (p) => p.min === 1 && p.max === 1 && !p.gap;
var hits = (test, { text, own }, i) => Boolean(i ? test.end && i === text.length - 1 || test.has(text[i]) && (!test.exact || test.exact(own[i])) : test.start);
function fits(p, s, i) {
  if (!i) return Boolean(p.word?.start);
  const word = s.words[i - 1];
  return word.text !== SEGMENT_MARK && (p.space ?? word.space) === word.space && (!p.word || hits(p.word, s, i)) && !(p.but && hits(p.but, s, i)) && !(p.before && hits(p.before, s, i - 1));
}
function match(pattern, s, i, places, failed2, k = 0) {
  if (k === pattern.length) return i;
  const [p, size] = [pattern[k], s.text.length];
  if (failed2.has(k * size + i)) return -1;
  let n = 0;
  while (n < p.max && i + n < size && fits(p, s, i + n)) n++;
  for (let count2 = n; count2 >= p.min; count2--) {
    places[k] = count2 ? [i, i + count2 - 1] : null;
    const gap = count2 && k + 1 < pattern.length ? p.gap : 0;
    for (let next = i + count2; next <= i + count2 + gap && next <= size; next++) {
      if (count2 && p.after && next < size && hits(p.after, s, next)) break;
      const end = match(pattern, s, next, places, failed2, k + 1);
      if (end >= 0) return end;
    }
  }
  if (failed2 !== NONE) failed2.add(k * size + i);
  return -1;
}
var NONE = /* @__PURE__ */ new Set();
var memoryFor = (pattern) => pattern.every(single) ? NONE : /* @__PURE__ */ new Set();
function exceptions(not, s) {
  const ends = s.text.map(() => -1);
  for (const pattern of not) {
    const failed2 = memoryFor(pattern);
    ends.forEach((end, i) => {
      ends[i] = Math.max(end, match(pattern, s, i, [], failed2));
    });
  }
  ends.forEach((end, i) => {
    ends[i] = Math.max(end, ends[i - 1] ?? -1);
  });
  return ends;
}
var upperFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function like(old, fix, inside = false, german = false) {
  const [word] = fix.split(" ");
  if (word !== word.toLowerCase() || fix === old.toLowerCase()) return fix;
  if (/\p{L}.*\p{L}/u.test(old) && old === old.toUpperCase()) return fix.toUpperCase();
  return /^\p{Lu}/u.test(old) && !(inside && (german || /^\p{Lu}{2,}(?!\p{L})/u.test(old))) ? upperFirst(fix) : fix;
}
var LETTERS2 = {
  startupper: upperFirst,
  startlower: (s) => s.charAt(0).toLowerCase() + s.slice(1),
  alllower: (s) => s.toLowerCase(),
  allupper: (s) => s.toUpperCase(),
  firstupper: (s) => upperFirst(s.toLowerCase()),
  preserve: (s, old) => like(old, s)
};
function template(fix) {
  if (typeof fix === "string") return () => fix;
  const parts2 = fix.map((part) => {
    if (typeof part === "string") return () => part;
    const { n, find, put = "", letters } = part;
    const re = find === void 0 ? void 0 : new RegExp(latin(find), part.case ? "gu" : "giu");
    return (word) => {
      const old = word(n);
      const text = re ? (part.case ? old : old.toLowerCase()).replace(re, put) : old;
      return letters ? LETTERS2[letters](text, old) : text;
    };
  });
  return (word) => {
    let [out, absent] = ["", false];
    parts2.forEach((part, i) => {
      const text = part(word);
      out += absent && (!out || out.endsWith(" ")) ? text.replace(/^ /, "") : text;
      absent = typeof fix[i] === "object" && !word(fix[i].n);
    });
    return absent ? out.replace(/ $/, "") : out;
  };
}
var partsOf = ({ message }) => Array.isArray(message) ? template(message) : void 0;
var textOf = ({ message }, old) => typeof message === "string" ? message.replace("{text}", () => old) : void 0;
var spoilsName = (old, fix) => /\p{Ll}\p{Lu}/u.test(old) && fix !== "" && fix === fix.toLowerCase() && fix !== old.toLowerCase();
function inTitle(words, first, last3) {
  const capital2 = (i) => /^(?!(?:The|An?)$)\p{Lu}/u.test(words[i]?.text ?? "");
  let [from2, to] = [first, first];
  while (capital2(from2 - 1)) from2--;
  while (capital2(to)) to++;
  return /^\p{Lu}\p{Ll}/u.test(words[first].text) && to > last3 && to - from2 > 2;
}
var WORD3 = /^[\p{L}\p{N}\p{M}_]/u;
var isWordOrLink = (w) => Boolean(w && (WORD3.test(w.text) || isLink(w)));
var VOWEL = /^(?:hour|honest|honou?r|heir|8|1[18](?!\d)|(?!eu|uni(?![nm])|us[aeiu]|ut[ei]|ur[aeio]|ubi|one(?![a-z])|once)[aeiou])/i;
var ADVERB3 = /^(?:very|currently|literally|inter alia|actually|basically|extremely|really)$/i;
var JOINS2 = /^(?:and|or|nor|but|than|as|&|\+|\/)$/i;
var HOLDS_BEFORE = /^(?:much|enough)$/i;
var HOLDS_AFTER = /^(?:more|most|less|least|too|so|how|quite|rather|very|not|n['’]t)$/i;
var VERY_SAME = /^(?:the|this|that|my|your|his|her|its|our|their)$/i;
var NO_MUST = /^(?:do|does|did|to|not|n['’]t|can|cannot|could|may|might|must|shall|should|will|would|['’](?:ll|d))$/i;
var QUANTITY2 = /^(?:least|most|fewest|greatest|largest|smallest|many|enough|plenty)\b/i;
var LINKS2 = /^(?:alternatively|consequently|in view of the above|on the contrary|on the other hand)$/i;
function startsClause(words, first, last3) {
  const [before, after] = [words[first - 1], words[last3 + 1]];
  if (isWordOrLink(before)) return /^and$/i.test(before.text) && /^(?:consequently|in)$/i.test(words[first].text);
  return isWordOrLink(after) || after?.text === "," && before?.text !== ",";
}
function droppable(words, first, last3) {
  const [before, after] = [words[first - 1], words[last3 + 1]].map((w) => w?.text ?? "");
  const text = words.slice(first, last3 + 1).map((w) => w.text).join(" ");
  if (!ADVERB3.test(text) || JOINS2.test(after) || HOLDS_BEFORE.test(after) || HOLDS_AFTER.test(before)) return false;
  if (text.toLowerCase() === "very" && VERY_SAME.test(before)) return false;
  if (before === "," && words[first - 2]?.text.toLowerCase() === text.toLowerCase()) return false;
  return isWordOrLink(words[last3 + 1]) || isWordOrLink(words[first - 1]) && !JOINS2.test(before) && !/^[,;:]$/.test(after);
}
function safe(fix, words, first, last3, language) {
  const [before, after] = [words[first - 1], words[last3 + 1]];
  const sameLetters = words.slice(first, last3 + 1).map((w) => w.text).join(" ").toLowerCase() === fix.toLowerCase();
  if (after && !after.space && /^n?['’]\p{L}/iu.test(after.text) && !sameLetters) return false;
  if (after?.text === "." && !after.space && words.slice(last3 + 2).some((w) => isWordOrLink(w) || /^[,;:)]$/.test(w.text))) return false;
  if (before?.text === "/" && !words[first].space || after?.text === "/" && !after.space) return false;
  if (!fix && !droppable(words, first, last3)) return false;
  const parts2 = fix.toLowerCase().split(" ");
  const repeats = (beside, edge, part) => {
    const word2 = beside && isWordOrLink(beside) && beside.text.toLowerCase();
    return Boolean(word2) && word2 === part && word2 !== words[edge].text.toLowerCase();
  };
  if (repeats(before, first, parts2[0]) || repeats(after, last3, parts2.at(-1))) return false;
  if (language !== "en") return true;
  if (/^(?:or|but|so)$/i.test(fix) && LINKS2.test(words.slice(first, last3 + 1).map((w) => w.text).join(" ")) && !startsClause(words, first, last3)) return false;
  if (/^must\b/i.test(fix) && NO_MUST.test(before?.text ?? "")) return false;
  let article = first - 1;
  while (/^["“'‘([]$/.test(words[article]?.text)) article--;
  if (!/^an?$/i.test(words[article]?.text)) return true;
  if (/^a$/i.test(words[article].text) && QUANTITY2.test(fix)) return false;
  const word = words.slice(last3 + 1).find(isWordOrLink);
  const next = fix || word && !isLink(word) && word.text;
  return Boolean(next) && VOWEL.test(words[first].text) === VOWEL.test(
    /** @type {string} */
    next
  );
}
function touched(words, offset, end) {
  const [first, last3] = [words.findIndex((w) => w.end > offset), words.filter((w) => w.start < end).length - 1];
  return first >= 0 && first <= last3 ? [first, last3] : void 0;
}
function safeInLine(value, line, words, offset, end, language) {
  const place = touched(words, offset, end);
  if (!place) return true;
  const [first, last3] = place;
  return safe(line.slice(words[first].start, offset) + value + line.slice(end, words[last3].end), words, first, last3, language);
}
var usual = (texts, [one2, ...others], first) => one2 && (first ? one2.value === texts[0] : !others.length && texts.every((t) => !t || t === one2.value)) ? { shortMessage: "first" } : {};
function ownMatches({ id, fix, message }, re, line, group, language) {
  const hits2 = [...line.matchAll(re)].filter(([old]) => old);
  if (!hits2.length) return [];
  const words = sentences(line, language).flatMap((s) => s.words);
  return hits2.flatMap((hit) => {
    const [old] = hit;
    const [offset, end] = [hit.index, hit.index + old.length];
    const place = touched(words, offset, end);
    if (place && words.slice(place[0], place[1] + 1).some(isLink)) return [];
    const value = fix.replace(/\$([1-9])/g, (sign, n) => n < hit.length ? hit[n] ?? "" : sign);
    const sound = value && (value.trim() || !old.trim()) && value !== old;
    const good = sound && safeInLine(value, line, words, offset, end, language);
    return [{ offset, length: old.length, message: message || messageOf(old, good ? value : void 0, group, sound ? value : void 0), replacements: good ? [{ value }] : [], ...good && { shortMessage: "first" }, rule: { id, category: { id: "own", name: group } } }];
  });
}
var inText = (form) => (match2) => form ? { ...match2, offset: form.at[match2.offset], length: form.at[match2.offset + match2.length] - form.at[match2.offset] } : match2;
function resolve(found) {
  const out = [];
  const isOwn = (m) => Number(m.rule.category.id === "own");
  const sorted = found.sort(({ order: i, match: a }, { order: j, match: b }) => isOwn(b) - isOwn(a) || Number(b.replacements.length > 0) - Number(a.replacements.length > 0) || b.length - a.length || a.offset - b.offset || i - j);
  for (const { match: m } of sorted) if (!out.some((o) => m.offset < o.offset + o.length && o.offset < m.offset + m.length)) out.push(m);
  return out.sort((a, b) => a.offset - b.offset);
}
function messageOf(old, fix, group, unsafe) {
  if (fix === void 0 && unsafe) return `Consider "${unsafe}" instead of "${old}".`;
  if (fix === void 0) return unsafe === "" ? `Consider the sentence without "${old}".` : `${group}: consider another word for "${old}".`;
  return fix ? `Use "${fix}" instead of "${old}".` : `Delete "${old}".`;
}
function createEngine({ rules, own = [], groups, language, limits, onRun = () => {
}, onFail = () => {
} }) {
  const all = { ...FIRST, ...limits };
  const index = /* @__PURE__ */ new Map();
  const wild = [];
  const known = /* @__PURE__ */ new Map();
  const failed2 = /* @__PURE__ */ new Set();
  const attempt = (rule, fn) => {
    if (failed2.has(rule)) return [];
    try {
      return fn();
    } catch {
      failed2.add(rule);
      onFail(rule.id);
      return [];
    }
  };
  const codeRules = (
    /** @type {CodeRule[]} */
    rules.filter((rule) => "code" in rule)
  );
  const runCode = (scope, ...args) => codeRules.filter((rule) => rule.scope === scope).flatMap((rule) => attempt(rule, () => CODE[rule.code](...args, all, language).map((found) => ({ id: found.id, match: {
    offset: found.offset,
    length: found.length,
    message: found.message ?? rule.message,
    ...found.whole && { shortMessage: "whole" },
    replacements: [],
    rule: { id: rule.id, category: { id: rule.group, name: groups[rule.group] } }
  } }))));
  const add = (rule, order) => {
    const pattern = rule.pattern.map(readPosition);
    const costs = pattern.map(({ word: word2, min }) => !word2 || min < 1 || word2.start || word2.end || word2.any ? Infinity : word2 instanceof Set ? word2.size + ([...word2].some((w) => w.length < 4) ? 50 : 0) : Number.MAX_VALUE);
    const best = Math.min(...costs);
    const at = costs.indexOf(best);
    const { word } = pattern[at];
    const before = best < Infinity && pattern.slice(0, at).every(single) ? at : void 0;
    const compiled = { rule, order, word, before, pattern, simple: pattern.every(single), fix: rule.fix?.map(template), message: partsOf(rule), not: (rule.not ?? []).map((n) => n.map(readPosition)) };
    if (best < Infinity && !(word instanceof Set)) wild.push(compiled);
    else for (const key of best < Infinity ? (
      /** @type {Set<string>} */
      word
    ) : [START]) index.set(key, [...index.get(key) ?? [], compiled]);
    return [];
  };
  rules.forEach((rule, order) => "pattern" in rule && attempt(rule, () => add(rule, order)));
  const lineRules = rules.flatMap((rule, order) => "line" in rule ? attempt(rule, () => {
    const search = (source) => new RegExp(latin(source), rule.case ? "gu" : "giu");
    return [{ rule, order, re: search(rule.line), fix: rule.fix?.map(template), message: partsOf(rule), not: (rule.not ?? []).map(search) }];
  }) : []);
  const lineSets = [...lineRules.reduce(
    (sets, item) => {
      const key = /\\[1-9k]|\(\?<[^=!]/.test(item.re.source) ? item : item.re.flags;
      return sets.set(key, [...sets.get(key) ?? [], item]);
    },
    /** @type {Map<unknown, typeof lineRules>} */
    /* @__PURE__ */ new Map()
  ).values()].map((set) => ({ set, any: new RegExp(set.map(({ re }) => `(?:${re.source})`).join("|"), set[0].re.flags.replace("g", "")) }));
  const expressions = own.filter((o) => !o.off && (o.language === "any" || o.language === language)).flatMap((o, order) => attempt(o, () => {
    if (o.regex) return [{ own: o, order, re: expression(o.text) }];
    return add({ id: o.id, group: "own", pattern: phrase(o.text, language), fix: [o.fix.trim()].filter(Boolean), message: o.message }, order);
  }));
  const candidates = (word) => {
    if (!wild.length) return index.get(word) ?? [];
    let found = known.get(word);
    if (!found) known.set(word, found = [...index.get(word) ?? [], ...wild.filter((rule) => rule.word.has(word))]);
    return found;
  };
  const wordMatches = (line) => sentences(line, language).flatMap(({ start, words }) => {
    const own2 = [START, ...words.map((w) => w.key)];
    const text = own2.map((word) => word.toLowerCase());
    const sentence = { words, text, own: own2 };
    const states = /* @__PURE__ */ new Map();
    const stateOf = (rule) => {
      let state = states.get(rule);
      if (!state) states.set(rule, state = { next: 0, failed: /* @__PURE__ */ new Set() });
      return state;
    };
    const matchAt = (compiled, first) => {
      const { rule, order, pattern, fix, message, not, simple } = compiled;
      if (first < 0 || first < (states.get(compiled)?.next ?? 0)) return [];
      const places = [];
      const last3 = match(pattern, sentence, first, places, simple ? NONE : stateOf(compiled).failed) - 1;
      if (last3 < first) return [];
      const state = stateOf(compiled);
      if (not.length && (state.ends ??= exceptions(not, sentence))[last3] > first) return [];
      const marked = rule.mark ? places.slice(rule.mark[0] - 1, rule.mark[1]).flatMap((place) => place ?? []) : [first, last3];
      if (!marked.length) return [];
      state.next = last3 + 1;
      const [from2, to] = [Math.max(marked[0], 1) - 1, Math.max(
        /** @type {number} */
        marked.at(-1),
        1
      ) - 1];
      const offset = words[from2].start;
      const { end } = words[to];
      const old = line.slice(offset, end);
      const name = groups[rule.group];
      const inside = /[\p{L}\p{N}]/u.test(line.slice(start, offset));
      const wordAt = (n) => {
        const place = places[n - 1];
        return place ? words.slice(Math.max(place[0] - 1, 0), place[1]).map((w, i) => (i && w.space ? " " : "") + w.text).join("") : "";
      };
      const texts = (
        /** @type {ReturnType<typeof template>[]} */
        (fix ?? []).map((f) => f(wordAt))
      );
      const formed = (list) => [...new Set(list.map((f) => like(old, f, inside, language === "de")))].filter((f) => f !== old);
      const fixes = formed(texts.filter((f) => !spoilsName(old, f)));
      if (fix && !fixes.length && rule.group !== "own") return [];
      const fixed = language === "en" && rule.group !== "own" && inTitle(words, from2, to);
      const replacements = fixes.filter((f) => (!fixed || /\p{L}\p{Lu}/u.test(f) || f.toLowerCase() === old.toLowerCase()) && safe(f, words, from2, to, language)).map((value) => ({ value }));
      return [{ order, match: {
        offset,
        length: end - offset,
        message: message?.(wordAt) || (rule.group === "own" ? rule.message : textOf(rule, old)) || messageOf(old, replacements[0]?.value, name, fixes[0]),
        replacements,
        ...usual(formed(texts), replacements, rule.first),
        rule: { id: rule.id, category: { id: rule.group, name } }
      } }];
    };
    const tried = /* @__PURE__ */ new Set();
    return text.flatMap((word, i) => candidates(word).flatMap((compiled) => attempt(compiled.rule, () => {
      if (compiled.before !== void 0) return matchAt(compiled, i - compiled.before);
      if (tried.has(compiled)) return [];
      tried.add(compiled);
      return text.flatMap((_, first) => matchAt(compiled, first));
    })));
  });
  const lineMatches = (line) => lineSets.flatMap(({ set, any: any2 }) => any2.test(line) ? set : []).flatMap(({ rule, order, re, fix, message, not }) => attempt(rule, () => {
    const hits2 = [...line.matchAll(re)].filter(([old]) => old);
    if (!hits2.length) return [];
    const parts2 = sentences(line, language);
    const words = parts2.flatMap((s) => s.words);
    const taken = [...words.filter(isLink).map((w) => [w.start, w.end]), ...not.flatMap((n) => [...line.matchAll(n)].map((m) => [m.index, m.index + m[0].length]))];
    return hits2.filter(({ 0: old, index: index2 }) => !taken.some(([start, end]) => index2 < end && start < index2 + old.length)).flatMap((hit) => {
      const { 0: old, index: index2 } = hit;
      const group = (n) => hit[n] ?? "";
      const inside = /[\p{L}\p{N}]/u.test(line.slice(parts2.filter((s) => s.start <= index2).at(-1)?.start, index2));
      const fixes = [...new Set((fix ?? []).map((f) => like(old, f(group), inside, language === "de")))].filter((f) => f !== old);
      if (fix && !fixes.length) return [];
      const replacements = fixes.filter((f) => safeInLine(f, line, words, index2, index2 + old.length, language)).map((value) => ({ value }));
      return [{ order, match: {
        offset: index2,
        length: old.length,
        message: message?.(group) || textOf(rule, old) || messageOf(old, replacements[0]?.value, groups[rule.group], fixes[0]),
        replacements,
        ...usual(fixes, replacements),
        rule: { id: rule.id, category: { id: rule.group, name: groups[rule.group] } }
      } }];
    });
  }));
  return {
    /** The findings in each line. An expression of the user runs over all lines at once, so there are two calls of `onRun` for it. @param {string[]} texts */
    lines(texts) {
      const forms = texts.map(composed);
      texts = texts.map((text, i) => forms[i]?.text ?? text);
      const found = texts.map(() => []);
      if (texts.length) for (const { own: o, order, re } of expressions) {
        onRun(o.id);
        attempt(o, () => texts.map((line, i) => {
          for (const match2 of ownMatches(o, re, line, groups.own, language)) found[i].push({ order, match: match2 });
        }));
        onRun(null);
      }
      return texts.map(hyphens).map((line, i) => [...resolve([...found[i], ...wordMatches(line), ...lineMatches(line)]), ...runCode("line", line).map((f) => f.match)].sort((a, b) => a.offset - b.offset).map(inText(forms[i])));
    },
    /** The findings of the rules that need the whole note. @param {import('./coderules/any.js').NoteLine[]} lines @returns {{ id: string, matches: Match[] }[]} */
    note(lines) {
      const forms = lines.map(({ text }) => text === null ? null : composed(text));
      const found = runCode("note", lines.map((line, i) => {
        const at = forms[i]?.at;
        const place = (n) => at ? at.findIndex((old) => old >= n) : n;
        return { ...line, text: line.text === null ? null : hyphens(forms[i]?.text ?? line.text), bold: at ? line.bold.map(([start, end]) => (
          /** @type {[number, number]} */
          [place(start), place(end)]
        )) : line.bold };
      }));
      return lines.map(({ id }, i) => ({ id, matches: found.filter((f) => f.id === id).map((f) => inText(forms[i])(f.match)) })).filter((l) => l.matches.length);
    }
  };
}

// src/worker.js
var config;
var read2 = (name) => JSON.parse(config.rules[name]);
var ltOff = ({ lt }) => Boolean(lt && config.ltOff);
var isOn = (rule) => !ltOff(rule) && config.state[rule.group] !== false && (config.state[rule.id] ?? (config.state[rule.group] || rule.on));
var LONG = 60;
function titleOf(rule) {
  if ("code" in rule) return rule.message;
  const words = "line" in rule ? rule.line.replace(/\\b/g, "").replace(/\\w\{2,\}/g, "*") : rule.pattern.map((p) => typeof p === "string" ? p : (p.word ?? ["*"]).flatMap((t) => typeof t === "string" ? t : "is" in t ? t.is : "re" in t ? "*" : []).join("/")).filter(Boolean).join(" ");
  const unreadable = /[\\^]/.test(words) || !/[\p{L}\p{N}]/u.test(words) || words.length > LONG;
  return rule.message && unreadable ? [rule.message].flat().map((part) => typeof part === "string" ? part.replace("{text}", "…") : "…").join("") : `"${words}"`;
}
var engines = /* @__PURE__ */ new Map();
var failed = /* @__PURE__ */ new Set();
function engineFor(language) {
  let engine = engines.get(language);
  if (!engine) {
    const rules = [...language ? read2(language) : [], ...read2("any")];
    engine = createEngine({
      rules: rules.filter(isOn),
      groups: config.groups,
      language,
      limits: config.limits,
      // A group that is off stops them, and "all" turns on none that is off.
      own: config.state.own === false ? [] : config.own,
      onRun: (id) => postMessage({ running: id }),
      onFail: (id) => failed.add(id)
    });
    engines.set(language, engine);
  }
  return engine;
}
onmessage = ({ data }) => {
  if (data.rules) {
    config = data;
    return;
  }
  if (data.list) {
    postMessage({ n: data.n, rules: Object.keys(config.rules).flatMap(read2).map((rule) => ({ id: rule.id, group: rule.group, title: titleOf(rule), message: "code" in rule ? rule.message : void 0, on: isOn(rule), ltOff: ltOff(rule) })) });
    return;
  }
  const engine = engineFor(data.language);
  const matches = data.note ? engine.note(data.note).map((l) => [l.id, l.matches]) : engine.lines(data.lines.map((l) => l.text)).map((found, i) => [data.lines[i].id, found]);
  postMessage({ n: data.n, matches: Object.fromEntries(matches), failed: [...failed] });
};
