"use client";
import { useEffect, useRef, useState } from "react";
import HanziWriter from "hanzi-writer";
import { BASE } from "@/lib/dict";

const isHan = (c: string) => /\p{Script=Han}/u.test(c);

/**
 * Write a word from memory, one character at a time, in stroke order.
 * Calls onDone with the number of wrong strokes once every character is written.
 */
export default function WriteQuiz({ word, outline, onDone }: { word: string; outline: boolean; onDone?: (mistakes: number) => void }) {
  const chars = [...word].filter(isHan);
  const [i, setI] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [state, setState] = useState<"loading" | "ok" | "missing">("loading");
  const [finished, setFinished] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const writer = useRef<HanziWriter | null>(null);
  const total = useRef(0);
  const startRef = useRef<() => void>(() => {});
  const outlineRef = useRef(outline);
  outlineRef.current = outline;

  useEffect(() => { setI(0); setMistakes(0); total.current = 0; setFinished(false); }, [word]);

  useEffect(() => {
    const el = ref.current;
    const ch = chars[i];
    if (!el || !ch) return;
    el.innerHTML = "";
    setState("loading");
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const size = Math.min(240, el.parentElement?.clientWidth || 240);
    const w = HanziWriter.create(el, ch, {
      width: size, height: size, padding: 10, showCharacter: false, showOutline: outlineRef.current,
      strokeColor: dark ? "#ece9f8" : "#2a2540", outlineColor: dark ? "#3d3766" : "#ddd6f3",
      drawingColor: dark ? "#fbbf24" : "#b45309", highlightColor: dark ? "#b3a6ff" : "#5b4bc4",
      drawingWidth: 22, showHintAfterMisses: 2, strokeAnimationSpeed: 1.2, delayBetweenStrokes: 200,
      charDataLoader: (c, done, fail) => {
        const get = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(r.status)));
        get(`${BASE}/hanzi/${encodeURIComponent(c)}.json`)
          .catch(() => get(`https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0/${encodeURIComponent(c)}.json`))
          .then(done, fail);
      },
      onLoadCharDataSuccess: () => { setState("ok"); start(); },
      onLoadCharDataError: () => setState("missing"),
    });
    writer.current = w;
    startRef.current = start;
    function start() {
      w.quiz({
        onComplete: (s) => {
          total.current += s.totalMistakes;
          setMistakes(total.current);
          setTimeout(() => {
            if (i + 1 < chars.length) setI(i + 1);
            else { setFinished(true); onDone?.(total.current); }
          }, 500);
        },
      });
    }
    return () => { el.innerHTML = ""; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [word, i]);

  useEffect(() => {
    if (!writer.current || state !== "ok") return;
    if (outline) writer.current.showOutline(); else writer.current.hideOutline();
  }, [outline, state]);

  const show = () => {
    const w = writer.current;
    if (!w) return;
    w.cancelQuiz();
    w.hideCharacter();
    w.animateCharacter({
      onComplete: () => {
        setTimeout(() => { w.hideCharacter(); startRef.current(); }, 400);
      },
    });
  };

  return (
    <div style={{ textAlign: "center" }}>
      <div className="row" style={{ justifyContent: "center", gap: 6, marginBottom: 8 }}>
        {chars.map((c, k) => (
          <span key={k} className="han" style={{ fontSize: "1.6rem", minWidth: 34, borderBottom: `3px solid ${k === i && !finished ? "var(--accent)" : "transparent"}` }}>
            {k < i || finished ? c : "＿"}
          </span>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "center" }}>
        <div ref={ref} className="write-box" style={{ touchAction: "none" }} />
      </div>
      {state === "missing" && <p className="muted">Chưa có dữ liệu nét cho chữ này.</p>}
      <div className="row" style={{ justifyContent: "center", marginTop: 8 }}>
        <button onClick={show} disabled={state !== "ok" || finished}>Xem cách viết</button>
      </div>
      <p className="muted" style={{ minHeight: "1.4em" }}>
        {finished ? (mistakes ? `Xong! Sai ${mistakes} nét.` : "Chính xác, không sai nét nào!") : mistakes ? `Sai ${mistakes} nét` : ""}
      </p>
    </div>
  );
}
