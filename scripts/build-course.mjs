// Builds public/data/course.json from data/course.txt, the learner's own class
// course (Khóa học), and copies stroke data for any character it uses that is
// not in public/hanzi yet.
//
// data/course.txt, one item per line:
//   === n | chapter title                 starts a chapter
//   ## id | lesson name | lesson title     starts a lesson
//   @ word | pinyin | word type | meaning   a vocabulary word
//   # point title | pattern                starts a grammar point; the plain
//                                          lines after it are its explanation,
//                                          lines "zh | pinyin | vi" its examples
//   > speaker | zh | pinyin | vi           a line of the reading dialogue
//                                          (speaker "Đọc": a reading passage)
//   ? vi | zh | pinyin                     a sentence to translate into Chinese
//   % zh | pinyin | vi                     a question to answer aloud
import fs from "node:fs";
import { createRequire } from "node:module";

const lines = fs.readFileSync("data/course.txt", "utf8").split("\n");
const chapters = [];
let lesson = null, point = null;
const fail = (n, why) => { throw new Error(`course.txt:${n + 1}: ${why}`); };
const cells = (s) => s.split("|").map((x) => x.trim());

lines.forEach((raw, n) => {
  const line = raw.trim();
  if (!line) return;
  if (line.startsWith("=== ")) {
    const [num, title] = cells(line.slice(4));
    if (!title || +num !== chapters.length + 1) fail(n, "bad chapter");
    chapters.push({ n: +num, title, lessons: [] });
    lesson = point = null;
  } else if (line.startsWith("## ")) {
    const [id, name, title] = cells(line.slice(3));
    if (!chapters.length || !id || !name || !title) fail(n, "bad lesson");
    lesson = { id, name, title, vocab: [], grammar: [], dialog: [], translate: [], ask: [] };
    chapters.at(-1).lessons.push(lesson);
    point = null;
  } else if (!lesson) {
    fail(n, "text outside a lesson");
  } else if (line.startsWith("@ ")) {
    const v = cells(line.slice(2));
    if (v.length !== 4 || !v[0] || !v[1] || !v[3]) fail(n, "bad word");
    lesson.vocab.push(v);
    point = null;
  } else if (line.startsWith("# ")) {
    const [title, pattern] = cells(line.slice(2));
    if (!title || !pattern) fail(n, "bad grammar point");
    point = { title, pattern, note: "", examples: [] };
    lesson.grammar.push(point);
  } else if (line.startsWith("> ")) {
    const d = cells(line.slice(2));
    if (d.length !== 4 || d.some((x) => !x)) fail(n, "bad dialogue line");
    lesson.dialog.push(d);
    point = null;
  } else if (line.startsWith("? ") || line.startsWith("% ")) {
    const x = cells(line.slice(2));
    if (x.length !== 3 || x.some((c) => !c)) fail(n, "bad exercise");
    lesson[line[0] === "?" ? "translate" : "ask"].push(x);
    point = null;
  } else if (point) {
    if (line.includes(" | ")) {
      const x = cells(line);
      if (x.length !== 3 || x.some((c) => !c)) fail(n, "bad example");
      point.examples.push(x);
    } else {
      if (point.examples.length) fail(n, "explanation after examples");
      point.note += (point.note ? " " : "") + line;
    }
  } else {
    fail(n, "unexpected line");
  }
});

for (const c of chapters)
  for (const l of c.lessons) {
    if (!l.vocab.length && !l.dialog.length && !l.translate.length) throw new Error(`course.txt: lesson ${l.id} is empty`);
    for (const g of l.grammar) if (!g.examples.length) throw new Error(`course.txt: "${g.title}" has no example`);
  }
const ids = chapters.flatMap((c) => c.lessons.map((l) => l.id));
if (new Set(ids).size !== ids.length) throw new Error("course.txt: duplicate lesson id");

// Hán Việt reading of each word (5th field), from its traditional form and pinyin.
const hv = JSON.parse(fs.readFileSync("public/data/hanviet.json", "utf8"));
const trad = new Map();
for (const f of ["public/data/dict.json", "public/data/cedict.json"])
  for (const r of JSON.parse(fs.readFileSync(f, "utf8"))) {
    const k = r[0] + "|" + r[2].toLowerCase().replace(/\s+/g, "");
    if (!trad.has(k)) trad.set(k, r[1]);
    if (!trad.has(r[0])) trad.set(r[0], r[1]);
  }
const TONES = [[/[āēīōūǖ]/, "1"], [/[áéíóúǘ]/, "2"], [/[ǎěǐǒǔǚ]/, "3"], [/[àèìòùǜ]/, "4"]];
const numeric = (syl) => {
  const t = syl.toLowerCase();
  return t.normalize("NFD").replace(/ü/g, "v").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "") + (TONES.find(([re]) => re.test(t))?.[1] ?? "5");
};
// split pinyin into syllables ("zhōngguó" -> zhōng guó)
const sylls = (p) => p.toLowerCase().replace(/[^a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü' ]/g, " ")
  .match(/(?:[bpmfdtnlgkhjqxrzcsyw]|zh|ch|sh)?[aāáǎàeēéěèiīíǐìoōóǒòuūúǔùüǖǘǚǜ]+(?:ng|n(?![aāáǎàeēéěèiīíǐìoōóǒòuūúǔùüǖǘǚǜ])|r(?![aāáǎàeēéěèiīíǐìoōóǒòuūúǔùüǖǘǚǜ]))?/g) || [];
function hanViet(w, p) {
  const chars = [...w];
  if (!chars.every((c) => /\p{Script=Han}/u.test(c))) return "";
  const t = [...(trad.get(w + "|" + p.toLowerCase().replace(/\s+/g, "")) || trad.get(w) || chars.map((c) => trad.get(c) || c).join(""))];
  const syl = sylls(p).map(numeric);
  const out = [];
  for (let i = 0; i < chars.length; i++) {
    const row = hv[t[i]] || hv[chars[i]];
    if (!row) return "";
    const opts = row.split(";").map((x) => x.split("="));
    const want = syl.length === chars.length ? syl[i] : "";
    const hit = opts.find(([k]) => k === want) || opts.find(([k]) => want && k.slice(0, -1) === want.slice(0, -1)) || opts.find(([k]) => k === "*") || opts[0];
    out.push(hit[1]);
  }
  return out.join(" ");
}
for (const c of chapters) for (const l of c.lessons) for (const v of l.vocab) v.push(hanViet(v[0], v[1]));

fs.writeFileSync("public/data/course.json", JSON.stringify({ chapters }));

// Stroke data for every character of the vocabulary.
const require = createRequire(import.meta.url);
let dataDir = null;
try { dataDir = require.resolve("hanzi-writer-data/package.json").replace(/package\.json$/, ""); } catch {}
const chars = new Set(chapters.flatMap((c) => c.lessons.flatMap((l) => l.vocab.flatMap((v) => [...v[0]]))));
let copied = 0, missing = [];
for (const ch of chars) {
  if (!/\p{Script=Han}/u.test(ch) || fs.existsSync(`public/hanzi/${ch}.json`)) continue;
  const src = dataDir && `${dataDir}${ch}.json`;
  if (src && fs.existsSync(src)) { fs.copyFileSync(src, `public/hanzi/${ch}.json`); copied++; }
  else missing.push(ch);
}
const count = (k) => chapters.reduce((n, c) => n + c.lessons.reduce((m, l) => m + l[k].length, 0), 0);
console.log(`course: ${chapters.length} chapters, ${ids.length} lessons, ${count("vocab")} words, ${count("grammar")} grammar points, ${count("dialog")} dialogue lines; stroke files copied: ${copied}${missing.length ? ", no stroke data: " + missing.join("") : ""}`);
