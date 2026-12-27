/**
 * src/game/medical.ts — Enfermería: tratamiento intensivo y alta anticipada.
 */
import type { LeagueState, PlayerCondition } from "./league";

export const RELAPSE_CHANCE = 0.35;

export function isSanction(name?: string): boolean {
  return !!name && /sanci/i.test(name);
}

export function isInjured(c?: PlayerCondition): boolean {
  return !!c && (c.injuryDays ?? 0) > 0 && !isSanction(c.injuryName);
}

export function canTreat(c?: PlayerCondition): boolean {
  return isInjured(c) && !c!.treated && (c!.injuryDays ?? 0) >= 4;
}

export function canDischarge(c?: PlayerCondition): boolean {
  return isInjured(c) && (c!.injuryDays ?? 0) <= 10;
}

export function treatCost(days: number, medicalLevel: number): number {
  const disc = 1 - Math.min(0.3, Math.max(0, medicalLevel - 1) * 0.03);
  return Math.round(((15000 + days * 7000) * disc) / 1000) * 1000;
}

/** Días que se ahorran con el tratamiento */
export function treatSaves(days: number, medicalLevel: number): number {
  const cut = 0.3 + Math.min(0.2, Math.max(0, medicalLevel - 1) * 0.02);
  return Math.max(1, Math.round(days * cut));
}

export function applyTreatment(league: LeagueState, playerId: string, medicalLevel: number): LeagueState {
  const c = league.conditions[playerId];
  if (!canTreat(c)) return league;
  const days = c.injuryDays ?? 0;
  const left = Math.max(1, days - treatSaves(days, medicalLevel));
  return { ...league, conditions: { ...league.conditions, [playerId]: { ...c, injuryDays: left, treated: true } }, updatedAt: Date.now() };
}

export function applyDischarge(league: LeagueState, playerId: string): LeagueState {
  const c = league.conditions[playerId];
  if (!canDischarge(c)) return league;
  return {
    ...league,
    conditions: { ...league.conditions, [playerId]: { ...c, injuryDays: undefined, injuryName: undefined, treated: undefined, relapse: true, fitness: Math.min(c.fitness, 55) } },
    updatedAt: Date.now(),
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

/** ¿Recae un jugador dado de alta anticipadamente tras jugar? (determinista por partido) */
export function rollRelapse(matchId: string, playerId: string): number | null {
  if (hash(`${matchId}:${playerId}:relapse`) >= RELAPSE_CHANCE) return null;
  return 14 + Math.floor(hash(`${matchId}:${playerId}:days`) * 22);
}
