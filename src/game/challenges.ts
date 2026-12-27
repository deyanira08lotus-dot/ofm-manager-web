/**
 * src/game/challenges.ts — Reto semanal: un desafío por semana real, con premio grande.
 * El progreso se mide con los contadores del club desde que empezó la semana.
 */
import type { Club, WeeklyChallenge } from "@/types";

export function weekKey(d: Date = new Date()): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const wk = Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(wk).padStart(2, "0")}`;
}

const KINDS: Record<WeeklyChallenge["kind"], { label: string; target: number; reward: number }> = {
  wins: { label: "Gana 3 partidos esta semana", target: 3, reward: 1_200_000 },
  goals: { label: "Marca 8 goles esta semana", target: 8, reward: 1_000_000 },
  points: { label: "Suma 7 puntos esta semana", target: 7, reward: 1_100_000 },
  play: { label: "Juega 5 partidos esta semana", target: 5, reward: 900_000 },
};

function counter(kind: WeeklyChallenge["kind"], club: Club): number {
  if (kind === "wins") return club.record.won;
  if (kind === "goals") return club.record.gf;
  if (kind === "points") return club.record.points;
  return club.record.played;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Devuelve el reto de la semana (el mismo tipo para todos los managers) */
export function ensureChallenge(club: Club): { challenge: WeeklyChallenge; changed: boolean } {
  const wk = weekKey();
  if (club.challenge && club.challenge.week === wk) return { challenge: club.challenge, changed: false };
  const kinds = Object.keys(KINDS) as WeeklyChallenge["kind"][];
  const kind = kinds[hash(wk) % kinds.length];
  const def = KINDS[kind];
  const reward = Math.round((def.reward * (1 + club.reputation / 100)) / 10000) * 10000;
  return {
    challenge: { week: wk, kind, label: def.label, target: def.target, reward, base: counter(kind, club), claimed: false },
    changed: true,
  };
}

export function challengeProgress(c: WeeklyChallenge, club: Club): number {
  return Math.max(0, Math.min(c.target, counter(c.kind, club) - c.base));
}

export function claimChallenge(club: Club): { club: Club; reward: number; error?: string } {
  const c = club.challenge;
  if (!c) return { club, reward: 0, error: "No hay reto." };
  if (c.claimed) return { club, reward: 0, error: "Ya cobraste este reto." };
  if (challengeProgress(c, club) < c.target) return { club, reward: 0, error: "Aún no cumples el reto." };
  const next: Club = JSON.parse(JSON.stringify(club));
  next.challenge!.claimed = true;
  next.finances.balance += c.reward;
  next.finances.ledger = [
    { date: new Date().toISOString(), concept: "Reto semanal cumplido", amount: c.reward, type: "in" as const },
    ...next.finances.ledger,
  ].slice(0, 40);
  next.updatedAt = Date.now();
  return { club: next, reward: c.reward };
}
