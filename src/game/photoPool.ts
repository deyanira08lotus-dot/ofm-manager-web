/**
 * src/game/photoPool.ts
 * Banco de 144 retratos anime (/public/portraits/p_NNN.png). Cada jugador recibe una
 * foto DETERMINISTA según su `seed`, su nacionalidad y su edad:
 *  - las fotos están clasificadas por rasgos (FACE_GROUPS) y cada país solo
 *    usa los grupos que le corresponden;
 *  - los juveniles solo usan rostros sin barba ni tatuajes;
 *  - dentro de una plantilla registrada (registerSquadFaces) no se repite
 *    ninguna cara.
 */
import { hashSeed } from "./rng";
import { FACE_GROUPS, FACE_OLDER } from "./data/faceGroups";

export const PHOTO_POOL_SIZE = 144;
export const YOUTH_MAX_AGE = 19;

type G = "A" | "J" | "L" | "E" | "X";

/** Pesos por país (suman 100). */
const MIX: Record<string, Partial<Record<G, number>>> = {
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
const DEFAULT_MIX: Partial<Record<G, number>> = { E: 40, X: 30, L: 20, A: 10 };

/** Juveniles: sin barba, bigote ni tatuajes */
const OLDER = new Set(FACE_OLDER);
const CLEAN_POOLS: Record<G, number[]> = {
  A: FACE_GROUPS.A.filter((n) => !OLDER.has(n)),
  J: FACE_GROUPS.J.filter((n) => !OLDER.has(n)),
  L: FACE_GROUPS.L.filter((n) => !OLDER.has(n)),
  E: FACE_GROUPS.E.filter((n) => !OLDER.has(n)),
  X: FACE_GROUPS.X.filter((n) => !OLDER.has(n)),
};

function pickGroup(nationality: string, h: number): G {
  const mix = MIX[nationality] ?? DEFAULT_MIX;
  let r = h % 100;
  for (const g of ["A", "J", "L", "E", "X"] as G[]) {
    const w = mix[g] ?? 0;
    if (r < w) return g;
    r -= w;
  }
  return "E";
}

function poolFor(seed: string, nationality: string | undefined, age: number | undefined): number[] | null {
  if (!nationality) return null;
  const g = pickGroup(nationality, hashSeed(`${seed}:grp`));
  if (age !== undefined && age <= YOUTH_MAX_AGE) {
    const clean = CLEAN_POOLS[g];
    if (clean.length >= 3) return clean;
  }
  return FACE_GROUPS[g];
}

/** Cara preferida (sin comprobar repeticiones) */
export function photoIndexForSeed(seed: string, nationality?: string, age?: number): number {
  const h = hashSeed(`${seed}:photo`);
  const pool = poolFor(seed, nationality, age);
  if (!pool) return (h % PHOTO_POOL_SIZE) + 1;
  return pool[h % pool.length];
}

/** Asignaciones únicas por plantilla: seed -> nº de foto */
const assigned = new Map<string, number>();

export interface FaceSubject {
  seed: string;
  nationality: string;
  age: number;
}

/**
 * Reparte caras sin repetir dentro de una plantilla. Es determinista: el
 * orden de prioridad depende solo de la semilla de cada jugador.
 */
export function registerSquadFaces(players: FaceSubject[]): void {
  const used = new Set<number>();
  const ordered = players.slice().sort((a, b) => (a.seed < b.seed ? -1 : a.seed > b.seed ? 1 : 0));
  for (const p of ordered) {
    const pool = poolFor(p.seed, p.nationality, p.age) ?? FACE_GROUPS.E;
    const start = hashSeed(`${p.seed}:photo`) % pool.length;
    let pick = pool[start];
    for (let i = 0; i < pool.length; i++) {
      const cand = pool[(start + i) % pool.length];
      if (!used.has(cand)) { pick = cand; break; }
    }
    used.add(pick);
    assigned.set(p.seed, pick);
  }
}

export function photoUrl(seed: string, nationality?: string, age?: number): string {
  const idx = assigned.get(seed) ?? photoIndexForSeed(seed, nationality, age);
  return `/portraits/p_${String(idx).padStart(3, "0")}.png`;
}

/** Variante espejo: duplica la variedad aparente entre clubes sin repetir el mismo gesto */
export function photoMirrored(seed: string): boolean {
  return hashSeed(`${seed}:mirror`) % 2 === 1;
}
