import { useEffect, useMemo, useState } from "react";
import { Analytics } from "@vercel/analytics/react";
import { QUOTES, STORY, NOVEL } from "./content.js";
import "./styles.css";

const KEY = "moonly:v1";
const DAY = 864e5;
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const add = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const diff = (a, b) => Math.round((parse(a) - parse(b)) / DAY);
const nice = (s) => parse(s).toLocaleDateString(undefined, { day: "numeric", month: "short" });

// Average of the last 4 gaps between logged period starts; falls back to the setting.
function avgCycle(starts, fallback) {
  const s = [...starts].sort();
  if (s.length < 2) return fallback;
  const gaps = s.slice(1).map((x, i) => diff(x, s[i])).slice(-4);
  return Math.round(gaps.reduce((a, b) => a + b) / gaps.length);
}

// Maps each date to period / fertile / ovulation, for logged and predicted cycles.
function buildMap(starts, cycle, period) {
  const s = [...starts].sort(), map = {};
  if (!s.length) return map;
  const last = s[s.length - 1];
  const all = s.map((x) => ({ x, p: false }));
  for (let i = 1; i <= 8; i++) all.push({ x: add(last, cycle * i), p: true });
  all.forEach(({ x, p }) => {
    for (let i = 0; i < period; i++) map[add(x, i)] = { t: "period", p };
    const ov = add(x, cycle - 14);
    for (let i = -5; i <= 1; i++) {
      const k = add(ov, i);
      if (!map[k]) map[k] = { t: i === 0 ? "ovulation" : "fertile", p };
    }
  });
  return map;
}

function Setup({ onDone }) {
  const [date, setDate] = useState(iso(new Date()));
  const [cycle, setCycle] = useState(28);
  const [period, setPeriod] = useState(5);
  return (
    <main className="setup">
      <h1>Moonly</h1>
      <p className="lead">Know when your period is coming, and have something kind to read while it's here.</p>
      <label>First day of your last period
        <input type="date" max={iso(new Date())} value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label>Usual cycle length (days)
        <input type="number" min="21" max="45" value={cycle} onChange={(e) => setCycle(+e.target.value)} />
      </label>
      <label>Usual period length (days)
        <input type="number" min="2" max="10" value={period} onChange={(e) => setPeriod(+e.target.value)} />
      </label>
      <button className="primary" onClick={() => onDone({ starts: [date], cycle, period, remind: false, lead: 2, notified: null })}>
        Start tracking
      </button>
      <p className="fine">Your data stays on this device. Predictions are estimates, not medical advice.</p>
      <Analytics />
    </main>
  );
}

export default function App() {
  const [d, setD] = useState(() => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } });
  const [view, setView] = useState(() => new Date());
  const [tab, setTab] = useState("words");
  const [logDate, setLogDate] = useState(iso(new Date()));
  const today = iso(new Date());

  useEffect(() => {
    try { d ? localStorage.setItem(KEY, JSON.stringify(d)) : localStorage.removeItem(KEY); } catch {}
  }, [d]);

  const cycle = d ? avgCycle(d.starts, d.cycle) : 28;
  const map = useMemo(() => (d ? buildMap(d.starts, cycle, d.period) : {}), [d, cycle]);

  let periodDay = null, nextStart = null;
  if (d) {
    const last = [...d.starts].sort().pop();
    const since = diff(today, last);
    if (since < 0) nextStart = last;
    else {
      const k = Math.floor(since / cycle);
      const dd = diff(today, add(last, k * cycle));
      if (dd < d.period) periodDay = dd + 1;
      nextStart = add(last, (k + 1) * cycle);
    }
  }
  const daysLeft = nextStart ? diff(nextStart, today) : null;

  // Reminder: fires when the app is opened inside the reminder window.
  useEffect(() => {
    if (!d?.remind || !nextStart || !("Notification" in window) || Notification.permission !== "granted") return;
    if (daysLeft >= 0 && daysLeft <= d.lead && d.notified !== nextStart) {
      new Notification("Moonly", {
        body: daysLeft === 0 ? "Your period is expected today." : `Your period is expected in ${daysLeft} day${daysLeft > 1 ? "s" : ""}.`,
      });
      setD((x) => ({ ...x, notified: nextStart }));
    }
  }, [d?.remind, d?.lead, nextStart, daysLeft]);

  if (!d) return <Setup onDone={setD} />;

  const toggleRemind = async () => {
    if (!d.remind) {
      if (!("Notification" in window)) return alert("This browser doesn't support notifications.");
      if (Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted")
        return alert("Allow notifications in your browser settings to get reminders.");
    }
    setD({ ...d, remind: !d.remind });
  };
  const logStart = () => !d.starts.includes(logDate) && setD({ ...d, starts: [...d.starts, logDate].sort(), notified: null });
  const removeStart = (s) => d.starts.length > 1 && setD({ ...d, starts: d.starts.filter((x) => x !== s) });

  const y = view.getFullYear(), m = view.getMonth();
  const blanks = new Date(y, m, 1).getDay();
  const dim = new Date(y, m + 1, 0).getDate();
  const day = periodDay || 1;
  const ch = NOVEL.chapters[(day - 1) % NOVEL.chapters.length];

  return (
    <main>
      <header className="status" data-period={!!periodDay}>
        <p className="small">{periodDay ? `Day ${periodDay} of your period` : "Next period"}</p>
        <h1>
          {periodDay ? "Go gently today." : daysLeft === 0 ? "Expected today" : `In ${daysLeft} day${daysLeft === 1 ? "" : "s"}`}
        </h1>
        <p className="small">
          {periodDay ? `Your next one is around ${nice(nextStart)}.` : `Expected around ${nice(nextStart)} · cycle ${cycle} days`}
        </p>
        <button className="primary" onClick={() => setD({ ...d, starts: [...new Set([...d.starts, today])].sort(), notified: null })}>
          My period started today
        </button>
      </header>

      <section aria-label="Calendar">
        <div className="bar">
          <button aria-label="Previous month" onClick={() => setView(new Date(y, m - 1, 1))}>‹</button>
          <h2>{MONTHS[m]} {y}</h2>
          <button aria-label="Next month" onClick={() => setView(new Date(y, m + 1, 1))}>›</button>
        </div>
        <div className="grid">
          {["S","M","T","W","T","F","S"].map((x, i) => <span key={i} className="dow">{x}</span>)}
          {Array.from({ length: blanks }, (_, i) => <span key={"b" + i} />)}
          {Array.from({ length: dim }, (_, i) => {
            const k = iso(new Date(y, m, i + 1)), c = map[k];
            return (
              <span key={k} className={`cell ${c ? c.t : ""} ${c?.p ? "pred" : ""} ${k === today ? "today" : ""}`}
                title={c ? `${c.t}${c.p ? " (predicted)" : ""}` : ""}>{i + 1}</span>
            );
          })}
        </div>
        <ul className="legend">
          <li><i className="dot period" />Period</li>
          <li><i className="dot fertile" />Fertile window</li>
          <li><i className="dot ovulation" />Ovulation</li>
          <li><i className="dot pred" />Predicted</li>
        </ul>
      </section>

      <section aria-label="Reading" className="read">
        <h2>{periodDay ? "For today" : "Keep for your next period"}</h2>
        <div className="tabs" role="tablist">
          {[["words", "Words"], ["story", "Short story"], ["novel", "Serial novel"]].map(([id, l]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{l}</button>
          ))}
        </div>
        {tab === "words" && QUOTES.slice(0, 3).map((_, i) => (
          <blockquote key={i}>{QUOTES[(day - 1 + i) % QUOTES.length]}</blockquote>
        ))}
        {tab === "story" && <article><h3>{STORY.title}</h3>{STORY.text.map((p, i) => <p key={i}>{p}</p>)}</article>}
        {tab === "novel" && (
          <article>
            <h3>{NOVEL.title} · Chapter {((day - 1) % NOVEL.chapters.length) + 1}</h3>
            <p>{ch}</p>
            <p className="small">{NOVEL.note}</p>
          </article>
        )}
      </section>

      <section aria-label="Settings">
        <h2>Reminders & history</h2>
        <label className="row">
          <input type="checkbox" checked={d.remind} onChange={toggleRemind} />
          Remind me
          <select value={d.lead} onChange={(e) => setD({ ...d, lead: +e.target.value, notified: null })}>
            {[1, 2, 3, 5].map((n) => <option key={n} value={n}>{n} day{n > 1 ? "s" : ""} before</option>)}
          </select>
        </label>
        <div className="row">
          <input type="date" max={today} value={logDate} onChange={(e) => setLogDate(e.target.value)} />
          <button onClick={logStart}>Log a past period</button>
        </div>
        <ul className="history">
          {[...d.starts].reverse().map((s) => (
            <li key={s}>{parse(s).toDateString()}<button aria-label={`Remove ${s}`} onClick={() => removeStart(s)}>×</button></li>
          ))}
        </ul>
        <button className="link" onClick={() => confirm("Delete all your data?") && setD(null)}>Reset everything</button>
        <p className="fine">Moonly gives estimates only and isn't a medical device or contraception.</p>
      </section>
      <Analytics />
    </main>
  );
}
