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
