"use client";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BASE, speak, speakAsync } from "@/lib/dict";
import { addCards, createList, loadLists } from "@/lib/store";
import Pinyin from "@/components/Pinyin";
import Icon from "@/components/Icon";
import StrokeOrder from "@/components/StrokeOrder";
import WriteQuiz from "@/components/WriteQuiz";
import Pronounce from "@/components/Pronounce";
import VoicePicker from "@/components/VoicePicker";

type Word = [w: string, p: string, pos: string, vi: string, hv?: string];
type Line = [zh: string, p: string, vi: string];
type Point = { title: string; pattern: string; note: string; examples: Line[] };
type Lesson = { id: string; name: string; title: string; vocab: Word[]; grammar: Point[]; dialog: [who: string, zh: string, p: string, vi: string][]; translate: [vi: string, zh: string, p: string][]; ask: Line[] };
type Chapter = { n: number; title: string; lessons: Lesson[] };

const DONE = "hsk-course-done-v1";
const readDone = (): string[] => { try { return JSON.parse(localStorage.getItem(DONE) || "[]"); } catch { return []; } };
const writeDone = (d: string[]) => { try { localStorage.setItem(DONE, JSON.stringify(d)); } catch {} };

let cache: Promise<Chapter[]> | null = null;
const loadCourse = () => (cache ??= fetch(`${BASE}/data/course.json`).then((r) => r.json()).then((d) => d.chapters as Chapter[]));

const isHan = (c: string) => /\p{Script=Han}/u.test(c);
const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const tagClass = (pos: string) => (/^động/i.test(pos) ? "tag-v" : /^danh/i.test(pos) ? "tag-n" : "tag-o");

/** Big listen button plus a slow one, for words and sentences. */
function Say({ text }: { text: string }) {
  return (
    <span className="say">
      <button className="say-btn" onClick={() => speak(text)} aria-label={`Nghe: ${text}`} title="Nghe phát âm"><Icon name="sound" size={20} /></button>
      <button className="say-slow" onClick={() => speak(text, 0.6)} aria-label={`Nghe chậm: ${text}`} title="Nghe chậm">Chậm</button>
    </span>
  );
}

function Course() {
  const id = useSearchParams().get("l");
  const [chapters, setChapters] = useState<Chapter[] | null>(null);
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => { loadCourse().then(setChapters); setDone(readDone()); }, []);
  if (!chapters) return <p className="muted">Đang tải…</p>;
  const all = chapters.flatMap((c) => c.lessons.map((l) => ({ ...l, chapter: c })));
  const at = all.findIndex((l) => l.id === id);
  if (id && at >= 0) {
    const toggle = () => {
      const d = done.includes(id) ? done.filter((x) => x !== id) : [...done, id];
      setDone(d); writeDone(d);
    };
    return <LessonView key={id} lesson={all[at]} chapter={all[at].chapter} prev={all[at - 1]} next={all[at + 1]} done={done.includes(id)} onToggleDone={toggle} />;
  }
  const words = all.reduce((n, l) => n + l.vocab.length, 0);
  return (
    <>
      <h1>Khóa học</h1>
      <p className="muted">
        Soạn theo tài liệu các buổi học trên lớp của bạn: {all.length} bài, {words} từ. Mỗi bài có từ vựng (xem và tập viết nét), ngữ pháp, câu ví dụ để đọc, nghe, luyện nói và bài kiểm tra nhanh.
      </p>
      <div className="bar" style={{ margin: "12px 0 4px" }}><i style={{ width: `${(done.length / all.length) * 100}%` }} /></div>
      <div style={{ margin: "8px 0" }}><VoicePicker /></div>
      <p className="muted" style={{ fontSize: "0.8rem" }}>Đã học {done.filter((d) => all.some((l) => l.id === d)).length}/{all.length} bài</p>
      {chapters.map((c) => (
        <div key={c.n}>
          <h2>Chặng {c.n} · {c.title}</h2>
          <div className="list card">
            {c.lessons.map((l) => (
              <Link key={l.id} href={`/course/?l=${l.id}`} className="word-row" style={{ color: "inherit" }}>
                <span className="lesson-dot" data-done={done.includes(l.id) || undefined}>{done.includes(l.id) ? "✓" : ""}</span>
                <span className="word-text" style={{ flex: 1 }}>
                  <strong>{l.name}</strong>
                  <span className="han" style={{ fontSize: "1.05rem" }}>{l.title}</span>
                  <span className="mean" style={{ fontSize: "0.8rem" }}>
                    {[l.vocab.length && `${l.vocab.length} từ`, l.grammar.length && `${l.grammar.length} điểm ngữ pháp`, l.dialog.length && (l.dialog.every((d) => d[0] === "Đọc") ? "bài đọc" : "hội thoại"), l.translate.length && `${l.translate.length} câu dịch`].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="muted">›</span>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

const TABS = [["vocab", "Từ vựng"], ["write", "Luyện viết"], ["grammar", "Ngữ pháp"], ["read", "Đọc & nghe"], ["practice", "Dịch & nói"], ["test", "Kiểm tra"]] as const;
type Tab = (typeof TABS)[number][0];
type Nav = (Lesson & { chapter: Chapter }) | undefined;

function LessonView({ lesson: l, chapter, prev, next, done, onToggleDone }: { lesson: Lesson; chapter: Chapter; prev: Nav; next: Nav; done: boolean; onToggleDone: () => void }) {
  const tabs = TABS.filter(([t]) =>
    t === "grammar" ? l.grammar.length : t === "read" ? l.grammar.length || l.dialog.length : t === "practice" ? l.translate.length || l.ask.length : l.vocab.length);
  const [tab, setTab] = useState<Tab>(tabs[0][0]);
  useEffect(() => { window.scrollTo(0, 0); return () => window.speechSynthesis?.cancel(); }, []);
  return (
    <>
      <Link href="/course/" className="row muted" style={{ gap: 4, marginBottom: 6 }}><Icon name="back" size={16} /> Khóa học · Chặng {chapter.n}</Link>
      <h1 style={{ marginBottom: 2 }}>{l.name}</h1>
      <p className="han" style={{ fontSize: "1.2rem", margin: "0 0 14px" }}>{l.title}</p>
      <div style={{ marginBottom: 10 }}><VoicePicker /></div>
      <div className="levels" style={{ marginBottom: 16 }}>
        {tabs.map(([t, label]) => <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{label}</button>)}
      </div>
      {tab === "vocab" && <VocabTab lesson={l} />}
      {tab === "write" && <WriteTab words={l.vocab} />}
      {tab === "grammar" && <GrammarTab points={l.grammar} />}
      {tab === "read" && <ReadTab lesson={l} />}
      {tab === "practice" && <PracticeTab lesson={l} />}
      {tab === "test" && <TestTab words={l.vocab} />}
      <div className="spread" style={{ marginTop: 28 }}>
        <button className={done ? "" : "primary"} onClick={onToggleDone}>{done ? "✓ Đã học xong" : "Đánh dấu đã học"}</button>
        <div className="row">
          {prev && <Link href={`/course/?l=${prev.id}`} className="chip-link">‹ {prev.name}</Link>}
          {next && <Link href={`/course/?l=${next.id}`} className="chip-link">{next.name} ›</Link>}
        </div>
      </div>
    </>
  );
}

function VocabTab({ lesson: l }: { lesson: Lesson }) {
  const [open, setOpen] = useState<string | null>(null);
  const [hide, setHide] = useState(false);
  const [msg, setMsg] = useState("");
  const [playing, setPlaying] = useState(false);
  const stop = useRef(false);
  const toDeck = () => {
    const name = `Khóa học · ${l.name}`;
    let list = loadLists().find((x) => x.name === name);
    if (!list) list = createList(name).find((x) => x.name === name)!;
    addCards(l.vocab.map((v) => v[0]).filter((w) => [...w].every(isHan)), list.id);
    setMsg(`Đã thêm vào bộ thẻ "${name}". Mở mục Bộ thẻ để ôn tập.`);
  };
  const playAll = async () => {
    if (playing) { stop.current = true; window.speechSynthesis.cancel(); setPlaying(false); return; }
    stop.current = false; setPlaying(true);
    for (const v of l.vocab) {
      if (stop.current) break;
      setOpen(null);
      await speakAsync(v[0]);
      await new Promise((r) => setTimeout(r, 600));
    }
    setPlaying(false);
  };
  return (
    <>
      <div className="row" style={{ marginBottom: 6 }}>
        <button onClick={playAll}>{playing ? "■ Dừng" : "▶ Nghe tất cả"}</button>
        <button onClick={() => setHide(!hide)}>{hide ? "Hiện nghĩa" : "Ẩn nghĩa để tự kiểm tra"}</button>
        <button onClick={toDeck}>+ Thêm vào bộ thẻ</button>
      </div>
      {msg && <p className="muted">{msg}</p>}
      <p className="muted" style={{ fontSize: "0.82rem" }}>Bấm vào một từ để xem thứ tự nét và tập viết.</p>
      <div className="list card">
        {l.vocab.map((v, k) => {
          const key = `${k}-${v[0]}`;
          const chars = [...v[0]].filter(isHan);
          return (
            <div key={key}>
              <div className="word-row">
                <button className="plain word-main" onClick={() => setOpen(open === key ? null : key)} aria-expanded={open === key}>
                  <span className="han word-han">{v[0]}</span>
                  <span className="word-text">
                    <Pinyin text={v[1]} />
                    <span className="mean" style={{ visibility: hide ? "hidden" : "visible" }}>
                      {v[3]}{v[2] && <span className={`tag ${tagClass(v[2])}`}>{v[2].toLowerCase()}</span>}
                      {v[4] && <span className="lvl hv">· {v[4]}</span>}
                    </span>
                  </span>
                </button>
                <span className="word-actions">
                  <Say text={v[0]} />
                  {chars.length > 0 && <button className="icon-btn" onClick={() => setOpen(open === key ? null : key)} aria-label="Viết"><Icon name="edit" size={18} /></button>}
                </span>
              </div>
              {open === key && (
                <div style={{ padding: "6px 0 14px" }}>
                  <div className="strokes" style={{ justifyContent: "center" }}>
                    {chars.map((c, i) => <div key={i}><StrokeOrder ch={c} /></div>)}
                  </div>
                  <p style={{ textAlign: "center", margin: "8px 0 0" }}>
                    <Link href={`/word/?w=${encodeURIComponent(v[0])}`}>Xem trong từ điển ›</Link>
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function WriteTab({ words }: { words: Word[] }) {
  const list = useMemo(() => words.filter((v) => [...v[0]].some(isHan)), [words]);
  const [order, setOrder] = useState(list);
  const [i, setI] = useState(0);
  const [outline, setOutline] = useState(true);
  const [showWord, setShowWord] = useState(false);
  const [score, setScore] = useState<Record<number, number>>({});
  const v = order[i];
  useEffect(() => { setShowWord(false); if (v) speak(v[0]); }, [i, order]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v) return null;
  const perfect = Object.values(score).filter((m) => m === 0).length;
  return (
    <>
      <p className="muted">Nhìn nghĩa và pinyin, viết lại chữ Hán theo đúng thứ tự nét. Viết sai 2 lần app sẽ gợi ý nét tiếp theo.</p>
      <div className="row" style={{ marginBottom: 10 }}>
        <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={outline} onChange={(e) => setOutline(e.target.checked)} style={{ width: "auto" }} /> Hiện chữ mờ</label>
        <button onClick={() => { setOrder(shuffle(list)); setI(0); setScore({}); }}>Trộn thứ tự</button>
      </div>
      <div className="card" style={{ textAlign: "center" }}>
        <div className="muted" style={{ fontSize: "0.8rem" }}>Từ {i + 1}/{order.length} · viết đúng hết {perfect} từ</div>
        <div style={{ fontSize: "1.15rem", fontWeight: 700, margin: "6px 0 2px" }}>{v[3]}</div>
        <div className="row" style={{ justifyContent: "center", gap: 4 }}>
          <Pinyin text={v[1]} className="pin-lg" />
          <Say text={v[0]} />
        </div>
        <div style={{ marginTop: 10 }}>
          <WriteQuiz key={`${i}-${v[0]}`} word={v[0]} outline={outline} onDone={(m) => { setScore((s) => ({ ...s, [i]: m })); setShowWord(true); }} />
        </div>
        {showWord && <div className="han big">{v[0]}</div>}
        <div className="row" style={{ justifyContent: "center", marginTop: 10 }}>
          <button onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0}>‹ Trước</button>
          <button className="primary" onClick={() => setI((i + 1) % order.length)}>{i + 1 < order.length ? "Từ tiếp ›" : "Làm lại từ đầu"}</button>
        </div>
      </div>
    </>
  );
}

function Sentence({ x, who, active, showPy, showVi, hideZh }: { x: Line; who?: string; active?: boolean; showPy: boolean; showVi: boolean; hideZh?: boolean }) {
  const [reveal, setReveal] = useState(false);
  const [speakOpen, setSpeakOpen] = useState(false);
  const hidden = hideZh && !reveal;
  return (
    <div className={`word-row sentence${active ? " now" : ""}`} style={{ alignItems: "flex-start" }}>
      {who && who !== "Đọc" && <span className="badge" style={{ marginTop: 6 }}>{who}</span>}
      <div className="word-text" style={{ flex: 1 }}>
        {hidden ? (
          <button className="plain muted" onClick={() => setReveal(true)} style={{ padding: "4px 0" }}>Nghe rồi bấm để xem câu</button>
        ) : (
          <>
            <span className="han" style={{ fontSize: "1.25rem" }}>{x[0]}</span>
            {showPy && <Pinyin text={x[1]} />}
            {showVi && <span className="mean">{x[2]}</span>}
          </>
        )}
        {speakOpen && <div style={{ marginTop: 6 }}><Pronounce word={x[0]} /></div>}
      </div>
      <span className="word-actions">
        <Say text={x[0]} />
        <button className="icon-btn" onClick={() => setSpeakOpen(!speakOpen)} aria-label="Luyện nói" title="Luyện nói"><Icon name="practice" size={18} /></button>
      </span>
    </div>
  );
}

function GrammarTab({ points }: { points: Point[] }) {
  return (
    <div className="list">
      {points.map((g, k) => (
        <div key={k} className="card">
          <div><strong>{k + 1}. {g.title}</strong></div>
          <div className="badge han" style={{ whiteSpace: "normal", borderRadius: 12, margin: "8px 0", fontSize: "0.95rem", padding: "6px 12px" }}>{g.pattern}</div>
          {g.note && <p style={{ margin: "4px 0 6px" }}>{g.note}</p>}
          {g.examples.map((x) => <Sentence key={x[0]} x={x} showPy showVi />)}
        </div>
      ))}
    </div>
  );
}

function ReadTab({ lesson: l }: { lesson: Lesson }) {
  const dialog: [string, Line][] = l.dialog.map((d) => [d[0], [d[1], d[2], d[3]]]);
  const examples: Line[] = l.grammar.flatMap((g) => g.examples);
  const items: [string | undefined, Line][] = [...dialog, ...examples.map((x) => [undefined, x] as [undefined, Line])];
  const [showPy, setShowPy] = useState(true);
  const [showVi, setShowVi] = useState(true);
  const [listen, setListen] = useState(false);
  const [rate, setRate] = useState(1);
  const [now, setNow] = useState(-1);
  const stop = useRef(false);
  const playing = now >= 0;
  const play = async (from = 0) => {
    if (playing) { stop.current = true; window.speechSynthesis.cancel(); setNow(-1); return; }
    stop.current = false;
    for (let k = from; k < items.length && !stop.current; k++) {
      setNow(k);
      document.getElementById(`s-${k}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      await speakAsync(items[k][1][0], rate);
      await new Promise((r) => setTimeout(r, 500));
    }
    setNow(-1);
  };
  const row = (k: number) => (
    <div id={`s-${k}`} key={k}>
      <Sentence x={items[k][1]} who={items[k][0]} active={now === k} showPy={showPy} showVi={showVi} hideZh={listen} />
    </div>
  );
  return (
    <>
      <div className="card player">
        <div className="row">
          <button className="primary" onClick={() => play()}>{playing ? "■ Dừng" : "▶ Đọc tất cả"}</button>
          <select value={rate} onChange={(e) => setRate(+e.target.value)} aria-label="Tốc độ">
            <option value={0.65}>Chậm</option><option value={0.8}>Hơi chậm</option><option value={1}>Bình thường</option>
          </select>
        </div>
        <div className="row" style={{ marginTop: 10, fontSize: "0.9rem" }}>
          {([["Pinyin", showPy, setShowPy], ["Nghĩa", showVi, setShowVi], ["Luyện nghe (ẩn chữ)", listen, setListen]] as const).map(([label, on, set]) => (
            <label key={label} className="row" style={{ gap: 6 }}><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} style={{ width: "auto" }} /> {label}</label>
          ))}
        </div>
      </div>
      {dialog.length > 0 && <><h2>{dialog.every((d) => d[0] === "Đọc") ? "Bài đọc" : "Hội thoại"}</h2><div className="list card">{dialog.map((_, k) => row(k))}</div></>}
      {examples.length > 0 && <><h2>Câu ví dụ trong bài</h2><div className="list card">{examples.map((_, k) => row(dialog.length + k))}</div></>}
      <p className="muted" style={{ fontSize: "0.8rem" }}>Bấm loa để nghe, "Chậm" để nghe chậm, biểu tượng tai nghe để tự đọc câu và được chấm điểm phát âm.</p>
    </>
  );
}

function Translate({ t, n }: { t: [string, string, string]; n: number }) {
  const [show, setShow] = useState(false);
  return (
    <div className="word-row" style={{ alignItems: "flex-start" }}>
      <span className="badge" style={{ marginTop: 2 }}>{n}</span>
      <div className="word-text" style={{ flex: 1 }}>
        <span>{t[0]}</span>
        {show ? (
          <>
            <span className="han" style={{ fontSize: "1.25rem", marginTop: 4 }}>{t[1]}</span>
            <Pinyin text={t[2]} />
          </>
        ) : (
          <button className="plain" style={{ color: "var(--accent)", marginTop: 4, fontWeight: 600 }} onClick={() => setShow(true)}>Tự dịch rồi bấm để xem đáp án</button>
        )}
      </div>
      {show && <Say text={t[1]} />}
    </div>
  );
}

function PracticeTab({ lesson: l }: { lesson: Lesson }) {
  return (
    <>
      {l.translate.length > 0 && (
        <>
          <h2 style={{ marginTop: 0 }}>Dịch sang tiếng Trung</h2>
          <p className="muted">Đọc câu tiếng Việt, tự nói hoặc viết câu tiếng Trung ra giấy, rồi bấm để so với đáp án và nghe.</p>
          <div className="list card">{l.translate.map((t, k) => <Translate key={k} t={t} n={k + 1} />)}</div>
        </>
      )}
      {l.ask.length > 0 && (
        <>
          <h2>Luyện nói: trả lời câu hỏi</h2>
          <p className="muted">Nghe câu hỏi rồi tự trả lời thành tiếng bằng tiếng Trung. Bấm tai nghe để luyện đọc câu hỏi và được chấm phát âm.</p>
          <div className="list card">{l.ask.map((x) => <Sentence key={x[0]} x={x} showPy showVi />)}</div>
        </>
      )}
    </>
  );
}

type Q = { kind: "mean" | "hear" | "write"; v: Word; opts: Word[] };
function makeQuiz(words: Word[]): Q[] {
  const seen = new Set<string>();
  const pool = words.filter((v) => [...v[0]].some(isHan) && !seen.has(v[0]) && !!seen.add(v[0]));
  return shuffle(pool).slice(0, 10).map((v, k) => {
    const others = shuffle(pool.filter((o) => o[0] !== v[0] && o[3] !== v[3] && o[1] !== v[1])).slice(0, 3);
    return { kind: (["mean", "hear", "write"] as const)[k % 3], v, opts: shuffle([v, ...others]) };
  });
}

function TestTab({ words }: { words: Word[] }) {
  const [qs, setQs] = useState(() => makeQuiz(words));
  const [i, setI] = useState(0);
  const [pick, setPick] = useState<string | null>(null);
  const [right, setRight] = useState(0);
  const q = qs[i];
  useEffect(() => { if (q?.kind === "hear") speak(q.v[0]); }, [i, qs]); // eslint-disable-line react-hooks/exhaustive-deps
  if (qs.length < 2) return <p className="muted">Bài này ít từ quá để làm kiểm tra.</p>;
  if (!q) {
    return (
      <div className="card flash">
        <div className="big">{right}/{qs.length}</div>
        <p>{right === qs.length ? "Tuyệt vời, đúng hết!" : right >= qs.length * 0.7 ? "Khá lắm! Ôn lại vài từ sai nhé." : "Hãy xem lại phần từ vựng rồi làm lại nhé."}</p>
        <button className="primary" onClick={() => { setQs(makeQuiz(words)); setI(0); setRight(0); setPick(null); }}>Làm bài mới</button>
      </div>
    );
  }
  const answer = (o: Word) => { if (pick) return; setPick(o[0]); if (o[0] === q.v[0]) setRight(right + 1); speak(q.v[0]); };
  return (
    <div className="card flash" style={{ textAlign: "left" }}>
      <div className="muted" style={{ fontSize: "0.8rem" }}>Câu {i + 1}/{qs.length} · đúng {right}</div>
      <div style={{ textAlign: "center", margin: "14px 0" }}>
        {q.kind === "mean" && <><div className="muted">Từ này nghĩa là gì?</div><div className="han big">{q.v[0]}</div></>}
        {q.kind === "hear" && <><div className="muted">Nghe và chọn chữ đúng</div><button className="icon-btn" style={{ margin: 10 }} onClick={() => speak(q.v[0])} aria-label="Nghe lại"><Icon name="sound" size={40} /></button></>}
        {q.kind === "write" && <><div className="muted">Chữ Hán nào có nghĩa là</div><div style={{ fontSize: "1.3rem", fontWeight: 700 }}>{q.v[3]}</div></>}
      </div>
      <div className="opts">
        {q.opts.map((o) => {
          const cls = pick ? (o[0] === q.v[0] ? "right" : o[0] === pick ? "wrong" : "") : "";
          return (
            <button key={o[0]} className={cls} onClick={() => answer(o)}>
              {q.kind === "mean" ? o[3] : <span className="han" style={{ fontSize: "1.4rem" }}>{o[0]}</span>}
              {pick && q.kind !== "mean" && <span className="muted"> · {o[1]} · {o[3]}</span>}
            </button>
          );
        })}
      </div>
      {pick && (
        <div style={{ textAlign: "center", marginTop: 14 }}>
          <div><span className="han" style={{ fontSize: "1.4rem" }}>{q.v[0]}</span> <Pinyin text={q.v[1]} /> · {q.v[3]}</div>
          <button className="primary" style={{ marginTop: 10 }} onClick={() => { setPick(null); setI(i + 1); }}>Câu tiếp ›</button>
        </div>
      )}
    </div>
  );
}

export default function CoursePage() {
  return <Suspense fallback={<p className="muted">Đang tải…</p>}><Course /></Suspense>;
}
