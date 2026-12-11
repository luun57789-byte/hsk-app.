export type Entry = {
  s: string; // simplified
  t: string; // traditional
  p: string; // pinyin with tone marks
  m: string[]; // Vietnamese meanings (CVDICT)
  en: string[]; // English meanings (CC-CEDICT), HSK words only
  vi?: string; // short hand-written Vietnamese meaning when available
  h3: number; // HSK 3.0 level, 7 = 7-9, 0 = none
  h2: number; // HSK 2.0 level, 0 = none
  f: number; // frequency rank
  pos: string; // word type in Vietnamese, "" when unknown
  key: string; // pinyin without tones/spaces, for search
  pm: string; // meanings without diacritics, for search
  o?: { p: string; vi?: string }; // dictionary values, kept while the learner's own note replaces them
};

export const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

export const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/ü/g, "v")
    .toLowerCase();

let cache: Promise<Entry[]> | null = null;
let extraCache: Promise<Entry[]> | null = null;
let byWord: Map<string, Entry> | null = null;

const POS: Record<string, string> = {
  v: "động từ", vn: "động từ", n: "danh từ", nr: "tên riêng", ns: "địa danh", nz: "tên riêng", nt: "danh từ",
  a: "tính từ", an: "tính từ", ad: "tính từ", z: "tính từ", b: "tính từ", d: "phó từ", r: "đại từ", p: "giới từ",
  c: "liên từ", cc: "liên từ", u: "trợ từ", y: "trợ từ", m: "số từ", q: "lượng từ", qv: "lượng từ", qt: "lượng từ",
  mq: "lượng từ", t: "từ chỉ thời gian", tg: "từ chỉ thời gian", f: "phương vị từ", s: "từ chỉ nơi chốn",
  e: "thán từ", o: "từ tượng thanh", l: "cụm từ",
};

const make = (r: any[], vi?: string): Entry => ({
  pos: POS[r[8]] || "",
  s: r[0], t: r[1], p: r[2], m: r[3], h3: r[4] || 0, h2: r[5] || 0, f: r[6] || 0, en: r[7] || [],
  vi,
  key: plain(r[2]).replace(/[^a-z]/g, ""),
  // "|meaning one|meaning two|", split on / and ;
  pm: "|" + plain((vi ? vi + ";" : "") + r[3].join(";")).split(/\s*[;/]\s*/).filter(Boolean).join("|") + "|",
});

/** HSK words (small, loaded first). */
export function loadDict(): Promise<Entry[]> {
  if (!cache) {
    cache = Promise.all([
      fetch(`${BASE}/data/dict.json`).then((r) => r.json()),
      fetch(`${BASE}/data/vi.json`)
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({})),
    ]).then(([rows, vi]: [any[], Record<string, string>]) => {
      const list = rows.map((r) => make(r, vi[r[0]]));
      byWord = new Map(list.map((e) => [e.s, e]));
      applyNotes(storedNotes());
      return list;
    });
  }
  return cache;
}

/** All other dictionary words (large, loaded in the background). */
export function loadExtra(): Promise<Entry[]> {
  if (!extraCache) {
    extraCache = loadDict().then(() =>
      fetch(`${BASE}/data/cedict.json`)
        .then((r) => r.json())
        .then((rows: any[]) => {
          const list = rows.map((r, i) => make([r[0], r[1], r[2], r[3], 0, 0, 100000 + i]));
          for (const e of list) byWord!.set(e.s, e);
          applyNotes(storedNotes());
          return list;
        }),
    );
  }
  return extraCache;
}

export async function getWord(w: string): Promise<Entry | undefined> {
  await loadDict();
  if (byWord!.has(w)) return byWord!.get(w);
  await loadExtra().catch(() => {});
  return byWord!.get(w);
}

/** Show the learner's own pinyin/meaning (see lib/store notes) in place of the dictionary's. */
export function applyNotes(notes: Record<string, { p?: string; vi?: string }>) {
  if (!byWord) return;
  for (const e of byWord.values()) {
    const n = notes[e.s];
    if (!n && !e.o) continue;
    if (!e.o) e.o = { p: e.p, vi: e.vi };
    e.p = n?.p || e.o.p;
    e.vi = n?.vi || e.o.vi;
    if (!n) delete e.o;
  }
}
const storedNotes = () => {
  try { return JSON.parse(localStorage.getItem("hsk-notes-v1") || "{}"); } catch { return {}; }
};

/** Short meaning for lists and quizzes. */
export const gloss = (e: Entry) => e.vi || e.m.slice(0, 3).join("; ") || e.en.slice(0, 3).join("; ");

const HAN = /[㐀-鿿]/;

export function search(list: Entry[], query: string, limit = 50): Entry[] {
  const q = query.trim();
  if (!q) return [];
  const scored: [number, Entry][] = [];
  if (HAN.test(q)) {
    for (const e of list) {
      let sc = -1;
      if (e.s === q || e.t === q) sc = 0;
      else if (e.s.startsWith(q) || e.t.startsWith(q)) sc = 1;
      else if (e.s.includes(q) || e.t.includes(q)) sc = 2;
      if (sc >= 0) scored.push([sc * 1e6 + e.f, e]);
      else if (q.length > 1) {
        // words inside a pasted or photographed sentence: by position, longer first
        const at = q.indexOf(e.s);
        if (at >= 0) scored.push([3e6 + at * 100 - [...e.s].length, e]);
      }
    }
  } else {
    const pq = plain(q);
    const pk = pq.replace(/[^a-z]/g, "");
    const word = new RegExp(`(^|[^a-z])${pq.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
    for (const e of list) {
      let sc = -1;
      if (e.pm.includes(`|${pq}|`)) sc = 0; // a meaning is exactly the query
      else if (pk && e.key === pk) sc = 1;
      else if (word.test(e.pm)) sc = 2;
      else if (pk && e.key.startsWith(pk)) sc = 3;
      else if (e.en.some((m) => word.test(m.toLowerCase()))) sc = 4;
      if (sc >= 0) scored.push([sc * 1e6 + e.f, e]);
    }
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, limit).map((x) => x[1]);
}

export const levelLabel = (e: Entry) =>
  [
    e.h3 ? `HSK 3.0: ${e.h3 === 7 ? "7-9" : e.h3}` : "",
    e.h2 ? `HSK 2.0: ${e.h2}` : "",
  ].filter(Boolean);

// Picks the Mandarin voice used to read words and sentences aloud.
// Browsers ship different voices; the natural / online ones (Microsoft Edge
// "Xiaoxiao Online (Natural)", Google "普通话", Apple "Tingting" / "Lili") sound far
// better than the default robot voice, so the best one available is chosen
// unless the learner picked another. The choice is kept in this browser.
const KEY = "hsk-voice-v1";

export type VoiceSettings = { name?: string; rate: number };

export function loadVoiceSettings(): VoiceSettings {
  try {
    return { rate: 0.85, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { rate: 0.85 };
  }
}
export function saveVoiceSettings(s: VoiceSettings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
}

const isMandarin = (v: SpeechSynthesisVoice) => {
  const lang = v.lang.toLowerCase().replace("_", "-");
  if (/yue|hk|cantonese|粤|粵/i.test(lang + v.name)) return false;
  return lang.startsWith("zh") || lang.startsWith("cmn");
};

/** Higher is better. */
export function voiceScore(v: SpeechSynthesisVoice): number {
  const lang = v.lang.toLowerCase().replace("_", "-");
  let s = 0;
  if (lang === "zh-cn" || lang.startsWith("cmn-hans") || lang === "cmn-cn") s += 40;
  else if (lang.startsWith("zh-tw")) s += 5;
  else s += 20;
  if (/natural|neural|online/i.test(v.name)) s += 50;
  if (/premium|enhanced|高品质/i.test(v.name)) s += 40;
  if (/xiaoxiao|xiaoyi|yunxi|yunjian|xiaochen|xiaohan/i.test(v.name)) s += 20;
  if (/google/i.test(v.name)) s += 30;
  if (/tingting|lili|meijia|yu-shu|shasha/i.test(v.name)) s += 15;
  if (!v.localService) s += 5;
  return s;
}

export function mandarinVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  return window.speechSynthesis.getVoices().filter(isMandarin).sort((a, b) => voiceScore(b) - voiceScore(a));
}

/** The learner's chosen voice, or the best Mandarin voice of this browser. */
export function currentVoice(): SpeechSynthesisVoice | undefined {
  const list = mandarinVoices();
  const { name } = loadVoiceSettings();
  return (name && list.find((v) => v.name === name)) || list[0];
}

/** Voices load late in Chrome; call back when the list changes. */
export function onVoicesChanged(cb: () => void): () => void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return () => {};
  const s = window.speechSynthesis;
  s.addEventListener?.("voiceschanged", cb);
  return () => s.removeEventListener?.("voiceschanged", cb);
}

if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.getVoices();

function utterance(text: string, slow: number) {
  const u = new SpeechSynthesisUtterance(text);
  const v = currentVoice();
  if (v) u.voice = v;
  u.lang = v?.lang || "zh-CN";
  u.rate = loadVoiceSettings().rate * slow;
  return u;
}

/** Read Chinese aloud with the best (or the learner's chosen) Mandarin voice. slow < 1 reads slower. */
export function speak(text: string, slow = 1) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance(text, slow));
}

/** Speak and wait until done (for reading several sentences in a row). Resolves early if speech is unavailable. */
export function speakAsync(text: string, slow = 1): Promise<void> {
  return new Promise((done) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return done();
    const u = utterance(text, slow);
    u.onend = () => done();
    u.onerror = () => done();
    window.speechSynthesis.speak(u);
  });
}

export type Example = [zh: string, pinyin: string, vi: string];
let exCache: Promise<Example[]> | null = null;
/** Example sentences that contain the word, shortest first. */
export function examplesFor(w: string, limit = 3): Promise<Example[]> {
  if (!exCache)
    exCache = fetch(`${BASE}/data/examples.json`).then((r) => (r.ok ? r.json() : [])).catch(() => []);
  return exCache.then((all) =>
    all.filter((x) => x[0].includes(w)).sort((a, b) => a[0].length - b[0].length).slice(0, limit),
  );
}
