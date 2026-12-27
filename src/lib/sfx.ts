/**
 * src/lib/sfx.ts — Efectos de sonido y vibración de la app (sin archivos de audio:
 * se sintetizan con WebAudio). Se activan/desactivan en Ajustes y se guardan en
 * el dispositivo. El ambiente del estadio del partido en vivo es aparte.
 */
type Sfx = "goal" | "whistle" | "coin" | "ding";

const KS = "gp_sfx_sound";
const KV = "gp_sfx_vibrate";

function read(key: string): boolean {
  try { return localStorage.getItem(key) !== "0"; } catch { return true; }
}
function write(key: string, on: boolean) {
  try { localStorage.setItem(key, on ? "1" : "0"); } catch { /* sin almacenamiento */ }
}

export const sfxEnabled = () => read(KS);
export const vibrationEnabled = () => read(KV);
export const setSfxEnabled = (on: boolean) => write(KS, on);
export const setVibrationEnabled = (on: boolean) => write(KV, on);

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch { return null; }
}

function tone(c: AudioContext, freq: number, start: number, dur: number, type: OscillatorType = "sine", vol = 0.12) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime + start);
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(vol, c.currentTime + start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + dur + 0.05);
}

export function playSfx(name: Sfx): void {
  if (!sfxEnabled()) return;
  const c = audio();
  if (!c) return;
  switch (name) {
    case "goal": // fanfarria corta ascendente
      [523, 659, 784, 1047].forEach((f, i) => tone(c, f, i * 0.11, 0.28, "triangle", 0.14));
      break;
    case "whistle":
      tone(c, 2900, 0, 0.18, "square", 0.05);
      tone(c, 2900, 0.24, 0.42, "square", 0.05);
      break;
    case "coin": // monedas
      tone(c, 988, 0, 0.1, "square", 0.07);
      tone(c, 1319, 0.09, 0.28, "square", 0.07);
      break;
    case "ding":
      tone(c, 880, 0, 0.35, "sine", 0.12);
      tone(c, 1320, 0.12, 0.45, "sine", 0.09);
      break;
  }
}

export function vibrate(pattern: number | number[]): void {
  if (!vibrationEnabled()) return;
  try { navigator.vibrate?.(pattern); } catch { /* no soportado */ }
}

/** Atajos con sonido + vibración */
export const feedback = {
  goal: () => { playSfx("goal"); vibrate([120, 60, 120, 60, 320]); },
  concededGoal: () => vibrate([300]),
  whistle: () => { playSfx("whistle"); vibrate([200, 80, 200]); },
  coin: () => { playSfx("coin"); vibrate(40); },
  alert: () => { playSfx("ding"); vibrate([80, 40, 80]); },
};
