/**
 * src/game/missions.ts — Misiones diarias con premio en dinero.
 * Motor puro: el progreso se calcula comparando contadores del club
 * (partidos, victorias, goles) y el historial de mercado con una base
 * guardada al crear cada misión.
 */
import type { Club, DailyMissions, Mission, MissionKind } from "@/types";
import type { MarketState } from "./market";
import { uid } from "./rng";
import { gameNow } from "./time";

/** Clave del día real (según la hora local del dispositivo) */
export function todayKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

const DEFS: Record<MissionKind, { label: string; target: number; reward: number }> = {
  play: { label: "Juega 1 partido", target: 1, reward: 120_000 },
  play2: { label: "Juega 2 partidos", target: 2, reward: 220_000 },
  win: { label: "Gana 1 partido", target: 1, reward: 250_000 },
  goals: { label: "Marca 3 goles", target: 3, reward: 180_000 },
  sign: { label: "Ficha a 1 jugador (compra, libre o cesión)", target: 1, reward: 200_000 },
  sell: { label: "Vende a 1 jugador", target: 1, reward: 200_000 },
};

export const DAY_BONUS = 300_000;

function scaled(base: number, club: Club): number {
  return Math.round((base * (1 + club.reputation / 80)) / 5000) * 5000;
}

function counterOf(kind: MissionKind, club: Club): number {
  if (kind === "play" || kind === "play2") return club.record.played;
  if (kind === "win") return club.record.won;
  if (kind === "goals") return club.record.gf;
  return 0;
}

export function createMissions(club: Club, day: string = todayKey()): DailyMissions {
  const h = hash(`${club.id}:${day}`);
  const a: MissionKind[] = ["play", "win"];
  const b: MissionKind[] = ["goals", "play2"];
  const c: MissionKind[] = ["sign", "sell"];
  const kinds = [a[h % 2], b[(h >>> 3) % 2], c[(h >>> 5) % 2]];
  // play y play2 miden lo mismo: no repetir
  if (kinds[0] === "play" && kinds[1] === "play2") kinds[1] = "goals";
  const since = gameNow().toISOString();
  const list: Mission[] = kinds.map((kind) => ({
    id: uid("ms"),
    kind,
    label: DEFS[kind].label,
    target: DEFS[kind].target,
    base: counterOf(kind, club),
    since,
    reward: scaled(DEFS[kind].reward, club),
    claimed: false,
  }));
  return { day, list };
}

/** Devuelve las misiones de hoy (nuevas si cambió el día o no existían) */
export function ensureMissions(club: Club): { missions: DailyMissions; changed: boolean } {
  const day = todayKey();
  if (club.missions && club.missions.day === day) return { missions: club.missions, changed: false };
  return { missions: createMissions(club, day), changed: true };
}

export function missionProgress(m: Mission, club: Club, market: MarketState | null): number {
  if (m.kind === "sign" || m.kind === "sell") {
    const types = m.kind === "sign" ? ["compra", "libre", "cesion_in"] : ["venta"];
    const n = (market?.history ?? []).filter((h) => types.includes(h.type) && h.date >= m.since).length;
    return Math.min(m.target, n);
  }
  const cur = counterOf(m.kind, club);
  // si cambió la temporada el contador se reinició
  const base = cur < m.base ? 0 : m.base;
  return Math.min(m.target, Math.max(0, cur - base));
}

export function claimMission(
  club: Club,
  market: MarketState | null,
  missionId: string
): { club: Club; reward: number; bonus: number; error?: string } {
  const ms = club.missions;
  const m = ms?.list.find((x) => x.id === missionId);
  if (!ms || !m) return { club, reward: 0, bonus: 0, error: "Misión no encontrada." };
  if (m.claimed) return { club, reward: 0, bonus: 0, error: "Ya cobraste esta misión." };
  if (missionProgress(m, club, market) < m.target) return { club, reward: 0, bonus: 0, error: "Todavía no la completaste." };

  const list = ms.list.map((x) => (x.id === missionId ? { ...x, claimed: true } : x));
  const all = list.every((x) => x.claimed);
  const bonus = all && !ms.bonusClaimed ? scaled(DAY_BONUS, club) : 0;
  const total = m.reward + bonus;
  const now = gameNow().toISOString();
  const next: Club = JSON.parse(JSON.stringify(club));
  next.missions = { day: ms.day, list, bonusClaimed: ms.bonusClaimed || bonus > 0 };
  next.finances.balance += total;
  next.finances.ledger = [
    ...(bonus > 0 ? [{ date: now, concept: "Bonus: todas las misiones del día", amount: bonus, type: "in" as const }] : []),
    { date: now, concept: `Misión: ${m.label}`, amount: m.reward, type: "in" as const },
    ...next.finances.ledger,
  ].slice(0, 40);
  next.updatedAt = Date.now();
  return { club: next, reward: m.reward, bonus };
}
