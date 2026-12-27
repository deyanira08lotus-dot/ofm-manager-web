/**
 * src/game/time.ts
 * Reloj del mundo. Es determinista: cualquier cliente y las Cloud Functions
 * calculan la misma fecha de juego a partir del tiempo real -> el juego avanza
 * aunque el usuario esté desconectado.
 */
import { GAME_CONFIG } from "./config";

/**
 * TIEMPO REAL (hora de Chile). La fecha del juego es la fecha real de Santiago de Chile:
 * se devuelve un Date cuyos campos UTC (año, mes, día, hora) coinciden con la hora de pared de Chile.
 * Así todo el código que usa getUTC* muestra la fecha chilena sin cambios.
 */
const RATE = GAME_CONFIG.gameDaysPerRealDay;
const TZ = "America/Santiago";

const fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
});

/** Diferencia (ms) entre la hora de pared de Chile y UTC en un instante real */
export function chileOffsetMs(realMs: number): number {
  const parts = fmt.formatToParts(new Date(realMs));
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const wall = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return wall - Math.floor(realMs / 1000) * 1000;
}

export function gameNow(realMs: number = Date.now()): Date {
  return new Date(realMs + chileOffsetMs(realMs));
}

/** Próximos horarios oficiales de liga: miércoles y domingo a las 20:00 (hora de Chile) */
export function leagueSlots(n: number, from: Date = gameNow()): Date[] {
  const out: Date[] = [];
  const base = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  for (let d = 0; out.length < n && d < 800; d++) {
    const day = new Date(base + d * 86400000);
    const dow = day.getUTCDay();
    if (dow !== 3 && dow !== 0) continue;
    const slot = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 20, 0, 0));
    if (slot.getTime() > from.getTime() + 20 * 60000) out.push(slot);
  }
  return out;
}

/** Lleva una fecha a las 20:00 del mismo día (hora de Chile) */
export function evening(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 20, 0, 0));
}

export function gameNowISO(): string {
  return gameNow().toISOString();
}

export function addDays(date: Date | string, days: number): Date {
  const d = typeof date === "string" ? new Date(date) : new Date(date.getTime());
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

export function addYears(date: Date | string, years: number): Date {
  const d = typeof date === "string" ? new Date(date) : new Date(date.getTime());
  d.setUTCFullYear(d.getUTCFullYear() + years);
  return d;
}

export function daysBetween(a: Date | string, b: Date | string): number {
  const da = typeof a === "string" ? Date.parse(a) : a.getTime();
  const db = typeof b === "string" ? Date.parse(b) : b.getTime();
  return Math.round((db - da) / 86400000);
}

export function ageAt(birthISO: string, at: Date = gameNow()): number {
  const b = new Date(birthISO);
  let age = at.getUTCFullYear() - b.getUTCFullYear();
  const m = at.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && at.getUTCDate() < b.getUTCDate())) age--;
  return age;
}

/** Temporada 1 julio -> 30 junio. Devuelve "2026-27" */
export function seasonIdOf(date: Date = gameNow()): string {
  const y = date.getUTCFullYear();
  const startYear = date.getUTCMonth() >= GAME_CONFIG.seasonStartMonth ? y : y - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

const MONTHS = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];

export function formatGameDate(d: Date | string, opts: { long?: boolean } = {}): string {
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "—";
  const day = date.getUTCDate();
  const month = MONTHS[date.getUTCMonth()];
  const year = date.getUTCFullYear();
  return opts.long ? `${day} de ${month}. de ${year}` : `${day} ${month} ${year}`;
}

/** Tiempo real que falta hasta una fecha del juego */
export function realTimeUntil(gameISO: string): string {
  const diffGameMs = Date.parse(gameISO) - gameNow().getTime();
  if (diffGameMs <= 0) return "listo";
  const realMs = diffGameMs / RATE;
  const h = Math.floor(realMs / 3600000);
  const m = Math.floor((realMs % 3600000) / 60000);
  if (h >= 24) return `${Math.floor(h / 24)} d ${h % 24} h`;
  if (h >= 1) return `${h} h ${m} min`;
  return `${Math.max(1, m)} min`;
}

/** Instante real (ms) en que ocurre una fecha del juego (hora de pared de Chile) */
export function gameToRealMs(gameISO: string): number {
  const wall = Date.parse(gameISO);
  let real = wall - chileOffsetMs(wall - 3 * 3600000);
  real = wall - chileOffsetMs(real);
  return real;
}
