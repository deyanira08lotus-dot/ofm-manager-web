/**
 * src/game/schedule.ts — Horario de los partidos oficiales.
 * Un partido empieza a la hora programada y se juega en tiempo real, con la misma
 * cadencia para todos: cada minuto de juego dura MIN_MS y hay un descanso en el
 * entretiempo. Quien no está conectado ve después el resultado, ya jugado.
 */
import { gameToRealMs } from "./time";

export const MIN_MS = 4000;
export const BREAK_MS = 30000;
/** Duración total del partido (90 minutos + descanso) */
export const MATCH_TOTAL_MS = 90 * MIN_MS + BREAK_MS;

export function kickoffOf(fixtureDateISO: string): number {
  return gameToRealMs(fixtureDateISO);
}

/** Minuto que marca el reloj del partido en un instante dado (0–90) */
export function scheduledMinute(kickoffMs: number, nowMs: number = Date.now()): number {
  const e = nowMs - kickoffMs;
  if (e <= 0) return 0;
  if (e < 45 * MIN_MS) return Math.floor(e / MIN_MS);
  if (e < 45 * MIN_MS + BREAK_MS) return 45;
  return Math.min(90, 45 + Math.floor((e - 45 * MIN_MS - BREAK_MS) / MIN_MS));
}

/** Fin del descanso (instante real) */
export function breakEndsAt(kickoffMs: number): number {
  return kickoffMs + 45 * MIN_MS + BREAK_MS;
}

export type MatchPhase = "pendiente" | "en_juego" | "terminado";

export function phaseOf(kickoffMs: number, nowMs: number = Date.now()): MatchPhase {
  if (nowMs < kickoffMs) return "pendiente";
  if (nowMs < kickoffMs + MATCH_TOTAL_MS) return "en_juego";
  return "terminado";
}

export function kickoffLabel(kickoffMs: number): string {
  return new Intl.DateTimeFormat("es-CL", {
    timeZone: "America/Santiago", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  }).format(new Date(kickoffMs));
}
