/**
 * src/game/weather.ts — Clima de cada partido. Sale de la semilla del partido y
 * de la estación del año (hemisferio sur: invierno de junio a agosto), así que
 * el pronóstico es el mismo antes y durante el partido.
 */
import { Rng } from "./rng";

export type WeatherKind = "soleado" | "nublado" | "lluvia" | "calor" | "viento" | "frio";

export interface WeatherInfo {
  kind: WeatherKind;
  icon: string;
  label: string;
  desc: string;
  /** Multiplicador de ocasiones de ambos equipos */
  rate: number;
  /** Multiplicador del desgaste físico */
  fatigue: number;
}

export const WEATHER: Record<WeatherKind, WeatherInfo> = {
  soleado: { kind: "soleado", icon: "☀️", label: "Soleado", desc: "Día perfecto para jugar.", rate: 1, fatigue: 1 },
  nublado: { kind: "nublado", icon: "⛅", label: "Nublado", desc: "Condiciones normales.", rate: 1, fatigue: 1 },
  lluvia: { kind: "lluvia", icon: "🌧️", label: "Lluvia", desc: "Cancha resbalosa: menos ocasiones y pases más imprecisos.", rate: 0.95, fatigue: 1.04 },
  calor: { kind: "calor", icon: "🥵", label: "Calor", desc: "Los jugadores se cansan más rápido: los cambios valen oro.", rate: 1, fatigue: 1.25 },
  viento: { kind: "viento", icon: "💨", label: "Viento", desc: "Los balones largos se complican: menos remates.", rate: 0.97, fatigue: 1.02 },
  frio: { kind: "frio", icon: "🥶", label: "Frío", desc: "Cuesta entrar en calor, pero el desgaste es menor.", rate: 0.99, fatigue: 0.92 },
};

/** Pesos por estación: [soleado, nublado, lluvia, calor, viento, frio] */
function weights(month: number): number[] {
  if (month >= 5 && month <= 7) return [14, 26, 30, 0, 8, 22];   // jun-ago: invierno
  if (month >= 8 && month <= 10) return [30, 28, 16, 6, 14, 6];   // primavera
  if (month === 11 || month <= 1) return [34, 14, 4, 34, 12, 2];  // verano
  return [26, 30, 18, 6, 10, 10];                                  // otoño
}

export function weatherFor(seed: string, dateISO: string): WeatherInfo {
  const month = new Date(dateISO).getUTCMonth();
  const w = weights(Number.isFinite(month) ? month : 0);
  const kinds: WeatherKind[] = ["soleado", "nublado", "lluvia", "calor", "viento", "frio"];
  const total = w.reduce((a, b) => a + b, 0);
  let r = new Rng(`weather:${seed}`).next() * total;
  for (let i = 0; i < kinds.length; i++) {
    r -= w[i];
    if (r <= 0) return WEATHER[kinds[i]];
  }
  return WEATHER.nublado;
}

/** Ánimo de la hinchada local (-1 silbidos … +1 eufórica) según el marcador y el minuto */
export function crowdMoodOf(goalsHome: number, goalsAway: number, minute: number, support: number): number {
  const diff = goalsHome - goalsAway;
  let base: number;
  if (diff > 0) base = 0.4 + 0.15 * Math.min(diff, 3);
  else if (diff === 0) base = minute < 30 ? 0.3 : minute < 70 ? 0.1 : -0.1;
  else base = minute < 55 ? 0.2 : -0.35 - 0.1 * Math.min(-diff - 1, 2);
  const s = Math.max(0, Math.min(100, support)) / 100;
  return Math.max(-1, Math.min(1, base * (0.5 + s)));
}

export function crowdLabel(mood: number): { icon: string; text: string } {
  if (mood >= 0.6) return { icon: "🔥", text: "Hinchada eufórica" };
  if (mood >= 0.25) return { icon: "👏", text: "La hinchada empuja" };
  if (mood > -0.15) return { icon: "😐", text: "Estadio expectante" };
  if (mood > -0.45) return { icon: "😬", text: "La hinchada se impacienta" };
  return { icon: "🗣️", text: "¡Silbidos en las tribunas!" };
}
