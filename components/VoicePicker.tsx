"use client";
import { useEffect, useState } from "react";
import { speak } from "@/lib/dict";
import { currentVoice, loadVoiceSettings, mandarinVoices, onVoicesChanged, saveVoiceSettings } from "@/lib/voice";
import Icon from "./Icon";

const SAMPLE = "你好！我们一起学习汉语吧。";

/** Choose the Mandarin voice and reading speed used everywhere in the app. */
export default function VoicePicker() {
  const [open, setOpen] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [name, setName] = useState("");
  const [rate, setRate] = useState(0.85);
  useEffect(() => {
    const refresh = () => { setVoices(mandarinVoices()); setName(currentVoice()?.name || ""); };
    refresh();
    setRate(loadVoiceSettings().rate);
    return onVoicesChanged(refresh);
  }, []);
  const save = (n: string, r: number) => { setName(n); setRate(r); saveVoiceSettings({ name: n || undefined, rate: r }); };
  const best = voices[0]?.name;
  return (
    <>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="row" style={{ gap: 6, display: "inline-flex" }}>
        <Icon name="sound" size={18} /> Giọng đọc
      </button>
      {open && (
        <div className="card" style={{ margin: "10px 0" }}>
          {voices.length ? (
            <>
              <label className="muted" htmlFor="voice">Giọng tiếng Trung trên máy này</label>
              <select id="voice" value={name} onChange={(e) => { save(e.target.value, rate); setTimeout(() => speak(SAMPLE), 50); }} style={{ width: "100%", marginTop: 4 }}>
                {voices.map((v) => <option key={v.name} value={v.name}>{v.name}{v.name === best ? " (tốt nhất)" : ""}</option>)}
              </select>
            </>
          ) : (
            <p className="muted" style={{ marginTop: 0 }}>Máy này chưa có giọng đọc tiếng Trung, hoặc trình duyệt chưa tải xong. Xem hướng dẫn bên dưới.</p>
          )}
          <label className="muted" htmlFor="rate" style={{ display: "block", marginTop: 12 }}>Tốc độ đọc: {Math.round(rate * 100)}%</label>
          <input id="rate" type="range" min={0.5} max={1.2} step={0.05} value={rate} onChange={(e) => save(name, +e.target.value)} style={{ width: "100%", padding: 0 }} />
          <div className="row" style={{ marginTop: 10 }}>
            <button className="primary" onClick={() => speak(SAMPLE)}>▶ Nghe thử</button>
          </div>
          <p className="muted" style={{ fontSize: "0.8rem", marginBottom: 0 }}>
            Giọng chuẩn và tự nhiên nhất là giọng có chữ "Natural" hoặc "Online" (ví dụ Xiaoxiao) trên trình duyệt Microsoft Edge, hoặc giọng Google 普通话 trên Chrome. App tự chọn giọng tốt nhất có trên máy. Nếu không có giọng tiếng Trung: trên iPhone vào Cài đặt › Trợ năng › Nội dung được đọc › Giọng nói › Tiếng Trung; trên Android cài "Dịch vụ chuyển văn bản thành lời nói của Google" và tải giọng tiếng Trung; trên Windows vào Cài đặt › Thời gian và ngôn ngữ › Giọng nói › thêm tiếng Trung (Giản thể).
          </p>
        </div>
      )}
    </>
  );
}
