/**
 * src/game/photoPool.ts
 * Retratos de los jugadores, asignados de forma DETERMINISTA según `seed`, nacionalidad y edad:
 *  - ADULTOS: banco de 1300 fotos (/public/faces/face_NNN.png) clasificadas por rasgos.
 *  - JUVENILES (<= YOUTH_MAX_AGE): 144 retratos estilo anime (/public/portraits/p_NNN.png),
 *    sin barba ni tatuajes, también clasificados por rasgos de cada país.
 *  - dentro de una plantilla registrada (registerSquadFaces) no se repite ninguna cara.
 */
import { hashSeed } from "./rng";
import { FACE_GROUPS } from "./data/faceGroups";
import { YOUTH_GROUPS, YOUTH_OLDER } from "./data/youthFaces";

export const PHOTO_POOL_SIZE = 1300;
export const YOUTH_MAX_AGE = 19;

type G = "A" | "J" | "L" | "E" | "X";

/** Pesos por país (suman 100). */
const MIX_ADULT: Record<string, Partial<Record<G, number>>> = {
  NGA: { A: 100 },
  JPN: { J: 100 },
  BRA: { A: 25, L: 20, X: 25, E: 30 },
  MEX: { L: 55, X: 25, E: 20 },
  CHI: { L: 45, E: 55 },
  ARG: { E: 65, L: 35 },
  ESP: { E: 85, L: 15 },
  ITA: { E: 85, L: 15 },
  POR: { E: 85, L: 15 },
  FRA: { E: 65, A: 20, X: 15 },
  ENG: { E: 82, A: 18 },
  GER: { E: 95, A: 5 },
  NED: { E: 88, A: 12 },
};
const DEFAULT_MIX_ADULT: Partial<Record<G, number>> = { E: 70, L: 20, A: 10 };

/** Pesos por país (suman 100). */
const MIX_YOUTH: Record<string, Partial<Record<G, number>>> = {
  NGA: { A: 100 },
  JPN: { J: 75, X: 25 },
  BRA: { A: 25, L: 45, X: 15, E: 15 },
  MEX: { L: 75, X: 15, E: 10 },
  CHI: { L: 70, X: 15, E: 15 },
  ARG: { L: 35, E: 30, X: 35 },
  ESP: { E: 40, X: 35, L: 25 },
  ITA: { E: 40, X: 40, L: 20 },
  POR: { E: 40, X: 35, L: 25 },
  FRA: { E: 35, A: 25, X: 25, L: 15 },
  ENG: { E: 55, A: 20, X: 25 },
  GER: { E: 55, X: 35, A: 10 },
  NED: { E: 55, X: 30, A: 15 },
};
const DEFAULT_MIX_YOUTH: Partial<Record<G, number>> = { E: 40, X: 30, L: 20, A: 10 };

const OLDER = new Set(YOUTH_OLDER);
const YOUTH_POOLS: Record<G, number[]> = {
  A: YOUTH_GROUPS.A.filter((n) => !OLDER.has(n)),
  J: YOUTH_GROUPS.J.filter((n) => !OLDER.has(n)),
  L: YOUTH_GROUPS.L.filter((n) => !OLDER.has(n)),
  E: YOUTH_GROUPS.E.filter((n) => !OLDER.has(n)),
  X: YOUTH_GROUPS.X.filter((n) => !OLDER.has(n)),
};

const isYouth = (age: number | undefined) => age !== undefined && age <= YOUTH_MAX_AGE;

function pickGroup(nationality: string, h: number, youth: boolean): G {
  const mix = (youth ? MIX_YOUTH[nationality] ?? DEFAULT_MIX_YOUTH : MIX_ADULT[nationality] ?? DEFAULT_MIX_ADULT);
  let r = h % 100;
  for (const g of ["A", "J", "L", "E", "X"] as G[]) {
    const w = mix[g] ?? 0;
    if (r < w) return g;
    r -= w;
  }
  return "E";
}

interface Pool { youth: boolean; ids: number[] }

function poolFor(seed: string, nationality: string | undefined, age: number | undefined): Pool | null {
  if (!nationality) return null;
  const youth = isYouth(age);
  const g = pickGroup(nationality, hashSeed(`${seed}:grp`), youth);
  return youth ? { youth: true, ids: YOUTH_POOLS[g] } : { youth: false, ids: FACE_GROUPS[g] };
}

const urlOf = (youth: boolean, idx: number) =>
  youth ? `/portraits/p_${String(idx).padStart(3, "0")}.png` : `/faces/face_${String(idx).padStart(3, "0")}.png`;

/** Cara preferida (sin comprobar repeticiones) */
export function photoIndexForSeed(seed: string, nationality?: string, age?: number): number {
  const h = hashSeed(`${seed}:photo`);
  const pool = poolFor(seed, nationality, age);
  if (!pool) return (h % PHOTO_POOL_SIZE) + 1;
  return pool.ids[h % pool.ids.length];
}

/** Asignaciones únicas por plantilla: seed -> url */
const assigned = new Map<string, string>();

export interface FaceSubject {
  seed: string;
  nationality: string;
  age: number;
}

/**
 * Reparte caras sin repetir dentro de una plantilla (adultos y juveniles por separado).
 * Es determinista: el orden de prioridad depende solo de la semilla de cada jugador.
 */
export function registerSquadFaces(players: FaceSubject[]): void {
  const used = new Set<string>();
  const ordered = players.slice().sort((a, b) => (a.seed < b.seed ? -1 : a.seed > b.seed ? 1 : 0));
  for (const p of ordered) {
    const pool = poolFor(p.seed, p.nationality, p.age) ?? { youth: false, ids: FACE_GROUPS.E };
    const start = hashSeed(`${p.seed}:photo`) % pool.ids.length;
    let pick = urlOf(pool.youth, pool.ids[start]);
    for (let i = 0; i < pool.ids.length; i++) {
      const cand = urlOf(pool.youth, pool.ids[(start + i) % pool.ids.length]);
      if (!used.has(cand)) { pick = cand; break; }
    }
    used.add(pick);
    assigned.set(p.seed, pick);
  }
}

export function photoUrl(seed: string, nationality?: string, age?: number): string {
  const a = assigned.get(seed);
  if (a) return a;
  const pool = poolFor(seed, nationality, age);
  const idx = photoIndexForSeed(seed, nationality, age);
  return urlOf(pool ? pool.youth : false, idx);
}

/** Variante espejo: duplica la variedad aparente entre clubes sin repetir el mismo gesto */
export function photoMirrored(seed: string): boolean {
  return hashSeed(`${seed}:mirror`) % 2 === 1;
}
