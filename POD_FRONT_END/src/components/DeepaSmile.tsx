"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SessionUser } from "@/lib/types";

// A little surprise for Deepa: after she signs in, her princess sticker covers the screen
// until she types the name of the book she wrote. Shown on every sign-in and every page refresh.
const BOOK = "saambal siragu";
const PHONE = "6379665268";
// Where each floating heart starts (percent across the sticker), when it sets off, its size and sideways drift.
const HEARTS = [
  { x: 18, delay: 0, size: 1.1, drift: -14 },
  { x: 30, delay: 0.5, size: 0.8, drift: 10 },
  { x: 44, delay: 0.2, size: 1.3, drift: -8 },
  { x: 58, delay: 0.8, size: 0.9, drift: 12 },
  { x: 70, delay: 0.35, size: 1.2, drift: -10 },
  { x: 80, delay: 1.1, size: 0.8, drift: 8 },
];
// A short, sparkly "aww" chime made in the browser (no sound file): rising bell notes with a soft fade.
// Browsers only allow sound after the page has had a click or key press; she has typed her password by now.
let audio: AudioContext | null = null;
const playBlush = () => {
  try {
    audio = audio || new AudioContext();
    if (audio.state === "suspended") audio.resume();
    const start = audio.currentTime;
    [1046.5, 1318.5, 1568, 2093].forEach((freq, i) => {
      const at = start + i * 0.09;
      const osc = audio!.createOscillator();
      const gain = audio!.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, at);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.12, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.6);
      osc.connect(gain).connect(audio!.destination);
      osc.start(at);
      osc.stop(at + 0.65);
    });
  } catch { /* no sound support: the blush still shows */ }
};
// Confetti for the right answer: random spot, colour, delay, spin and size per piece.
const CONFETTI_COLOURS = ["#ff4f7b", "#ffc93c", "#6bcB77", "#4d96ff", "#c77dff", "#ff8c42"];
const makeConfetti = () =>
  Array.from({ length: 120 }, (_, i) => ({
    x: Math.random() * 100,
    delay: Math.random() * 0.6,
    duration: 1.8 + Math.random() * 1.4,
    spin: (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 720),
    drift: (Math.random() - 0.5) * 160,
    w: 6 + Math.random() * 6,
    colour: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
  }));
const CELEBRATE_MS = 2800;
// Her chill song, played in YouTube's own player (embedded, looping). It loads after her first hover.
const SONG_ID = "OGO1XPi8CJg";
// youtube.com, not youtube-nocookie.com: the nocookie player shows "This video is unavailable" for this track when autoplay + loop are on.
const SONG_URL = `https://www.youtube.com/embed/${SONG_ID}?autoplay=1&loop=1&playlist=${SONG_ID}&rel=0&enablejsapi=1`;
// The chill quote, told as a little poem.
const POEM = [
  "You're not a queen with a kingdom to bear,",
  "you're a princess 👸, so enjoy life like a garl, without a care 💕",
  "Dear princess 👸, still lost in your screen,",
  "from morning light to midnight's sheen;",
  "task after task, you never stop,",
  "one more order, one more crop…",
  "You've worked so toooooooooooooo hardddd, garl 😩,",
  "set down your tiara, give rest a twirl;",
  "breathe in slow, let the music play,",
  "the work can wait another day 🌴",
]
// The confetti sound: a few party-popper "pops" (short noise bursts) and a bright rising fanfare.
const playCelebrate = () => {
  try {
    audio = audio || new AudioContext();
    if (audio.state === "suspended") audio.resume();
    const ctx = audio;
    const start = ctx.currentTime;
    [0, 0.12, 0.3].forEach((offset) => {
      const length = Math.floor(ctx.sampleRate * 0.08);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
      const noise = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      noise.buffer = buffer;
      filter.type = "bandpass";
      filter.frequency.value = 1800;
      gain.gain.value = 0.5;
      noise.connect(filter).connect(gain).connect(ctx.destination);
      noise.start(start + offset);
    });
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => {
      const at = start + 0.15 + i * 0.11;
      const last = i === 4;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, at);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.16, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + (last ? 1.2 : 0.35));
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + (last ? 1.25 : 0.4));
    });
  } catch { /* no sound support: the confetti still falls */ }
};
// The white flower at her ear.
const WhiteFlower = () => (
  <svg viewBox="0 0 40 40" width="100%" height="100%">
    {[0, 72, 144, 216, 288].map((turn) => <ellipse key={turn} cx="20" cy="10.5" rx="6.5" ry="9.5" fill="#fff" stroke="#e3ddd2" strokeWidth="1" transform={`rotate(${turn} 20 20)`} />)}
    <circle cx="20" cy="20" r="4.5" fill="#f6c945" stroke="#e0a92a" strokeWidth="1" />
  </svg>
);
// A white heart with a soft pink edge and a little shine, so it shows against the dark backdrop.
const WhiteHeart = () => (
  <svg viewBox="0 0 48 44" width="100%" height="100%">
    <path d="M24 41 C10 31 2 23 2 13 C2 6.5 7 2 13 2 C18 2 21.5 5 24 9 C26.5 5 30 2 35 2 C41 2 46 6.5 46 13 C46 23 38 31 24 41 Z" fill="#fff" stroke="#ffd1dc" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M11 9 C8 11 7 14 7.5 17" stroke="#ffd1dc" strokeWidth="2" strokeLinecap="round" fill="none" />
  </svg>
);
// White hearts drifting down the screen while her song plays, forever.
const makeShower = () =>
  Array.from({ length: 22 }, () => ({
    x: Math.random() * 100,
    duration: 7 + Math.random() * 6,
    delay: -Math.random() * 12, // already mid-fall when it starts, so the screen fills at once
    size: 20 + Math.random() * 22,
    sway: (Math.random() - 0.5) * 160,
    tilt: (Math.random() - 0.5) * 60,
  }));
const norm = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
// Deepa if any one matches: username "deepa", name "Deepa" (both ignoring case and extra spaces), or her phone number.
export const isDeepa = (user: SessionUser | null) =>
  Boolean(user) &&
  (norm(user!.userName || "") === "deepa" || norm(user!.name || "") === "deepa" || String(user!.phone || "").replace(/\D/g, "").slice(-10) === PHONE);

export default function DeepaSmile({ user }: { user: SessionUser | null }) {
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState("");
  const [wrong, setWrong] = useState(false);
  const [blushing, setBlushing] = useState(false);
  const [hovered, setHovered] = useState(false); // the question appears only after her first hover
  const [songPlaying, setSongPlaying] = useState(false);
  const [shower] = useState(makeShower);
  const player = useRef<HTMLIFrameElement>(null);
  const [confetti, setConfetti] = useState<ReturnType<typeof makeConfetti> | null>(null);
  const lastSound = useRef(0);

  useEffect(() => {
    // For testing on a dev server only: add ?smile to any admin URL to show it for whoever is signed in.
    const preview = process.env.NODE_ENV !== "production" && new URLSearchParams(window.location.search).has("smile");
    // Every page load (sign-in or refresh); moving between admin pages keeps it closed once she has answered.
    setOpen(Boolean(user) && (preview || isDeepa(user)));
  }, [user]);

  // YouTube tells the page when the song plays or pauses (state 1 = playing), once we ask it to.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!/youtube(-nocookie)?\.com$/.test(new URL(e.origin).hostname)) return;
      try {
        const data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        const state = data?.event === "onStateChange" ? data.info : data?.event === "infoDelivery" ? data.info?.playerState : undefined;
        if (typeof state === "number") setSongPlaying(state === 1);
      } catch { /* not a player message */ }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  useEffect(() => { if (!open) setSongPlaying(false); }, [open]);

  if (!open) return null;

  const listenToSong = () => player.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: "deepa-song", channel: "widget" }), "*");

  // Blush on hover, focus or tap; the chime plays at most once a second so a wobbly mouse doesn't spam it.
  const blush = () => {
    setBlushing(true);
    setHovered(true);
    if (Date.now() - lastSound.current > 1000) { lastSound.current = Date.now(); playBlush(); }
  };
  const calm = () => setBlushing(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (norm(answer) === BOOK) {
      // Right answer: confetti rains for a moment, then the sticker goes away.
      if (confetti) return;
      setConfetti(makeConfetti());
      playCelebrate();
      setTimeout(() => { setOpen(false); setConfetti(null); }, CELEBRATE_MS);
      return;
    }
    setWrong(true);
  };

  return (
    <div className="deepa-smile" role="dialog" aria-modal="true" aria-labelledby="deepa-smile-title">
      {songPlaying && (
        <div className="deepa-shower" aria-hidden="true">
          {shower.map((f, i) => (
            <i key={i} style={{ left: `${f.x}%`, width: f.size, height: f.size * 0.92, animationDuration: `${f.duration}s`, animationDelay: `${f.delay}s`, ["--sway" as string]: `${f.sway}px`, ["--tilt" as string]: `${f.tilt}deg` }}>
              <WhiteHeart />
            </i>
          ))}
        </div>
      )}
      <form className="deepa-smile-card" onSubmit={submit}>
        {/* Hover (or tap) the princess and she blushes: two soft cheeks fade in over the sticker's own. */}
        <p className={`deepa-smile-hint${blushing ? " on" : ""}`} aria-live="polite">{confetti ? "Yaaay! Correct, princess 🎉" : blushing ? "Aww, look who's blushing 💕" : hovered ? "Hover again, she likes it 😉" : "Psst… hover over the princess to stop this 👀"}</p>
        <span className={`deepa-smile-art${blushing ? " blushing" : ""}`} tabIndex={0} aria-label="Deepa, the princess (hover to make her blush)"
          onMouseEnter={blush} onMouseLeave={calm} onFocus={blush} onBlur={calm} onTouchStart={blush} onTouchEnd={calm}>
          <img src="/fun/deepa-queen.png" alt="" />
          <i className="deepa-blush left" aria-hidden="true" />
          <i className="deepa-blush right" aria-hidden="true" />
          {/* A white flower tucked at her own left ear (on the right as you look at her), swaying gently. */}
          <i className="deepa-flower ear" aria-hidden="true">
            <WhiteFlower />
          </i>
          {/* A pretend mouse pointer that glides onto her until she hovers for the first time. */}
          {!hovered && (
            <i className="deepa-cursor" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="34" height="34"><path d="M4 2l15 11.5-6.6 1 3.9 7.3-3 1.5-3.8-7.4L4 20z" fill="#fff" stroke="#1f2a22" strokeWidth="1.5" strokeLinejoin="round" /></svg>
            </i>
          )}
          {/* Hearts that float up from around her while she blushes. */}
          {HEARTS.map((h, i) => (
            <i key={i} className="deepa-heart" aria-hidden="true" style={{ left: `${h.x}%`, animationDelay: `${h.delay}s`, fontSize: `${h.size}rem`, ["--drift" as string]: `${h.drift}px` }}>♥</i>
          ))}
        </span>
        <h2 id="deepa-smile-title">Smile gaaarllllll.....!</h2>
        <blockquote className="deepa-smile-quote">
          {POEM.map((line) => <span key={line}>{line}</span>)}
        </blockquote>
        {/* Her song: appears (and starts) with her first hover; YouTube's controls pause it. */}
        {hovered && (
          <iframe ref={player} className="deepa-song" src={SONG_URL} onLoad={listenToSong} title="Punchiri" allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" />
        )}
        {hovered && (
          <div className="deepa-smile-ask">
            <label htmlFor="deepa-book">Tell me the name of the book you wrote to stop this, Deepa</label>
            <input id="deepa-book" value={answer} autoComplete="off" disabled={Boolean(confetti)} onChange={(e) => { setAnswer(e.target.value); setWrong(false); }} placeholder="Book name" />
            {wrong && <p className="deepa-smile-wrong" role="alert">Nope! Try again, princess 👸</p>}
            <button type="submit" className="btn btn-primary btn-pill" disabled={Boolean(confetti)}>Stop this</button>
          </div>
        )}
      </form>
      {confetti && (
        <div className="deepa-confetti" aria-hidden="true">
          {confetti.map((c, i) => (
            <i key={i} style={{ left: `${c.x}%`, width: c.w, height: c.w * 0.45, background: c.colour, animationDelay: `${c.delay}s`, animationDuration: `${c.duration}s`, ["--spin" as string]: `${c.spin}deg`, ["--drift" as string]: `${c.drift}px` }} />
          ))}
        </div>
      )}
    </div>
  );
}
