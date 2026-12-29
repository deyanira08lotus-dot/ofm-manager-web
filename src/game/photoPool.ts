/**
 * src/game/photoPool.ts
 * Banco de 1300 fotos (/public/faces/face_NNN.png). Cada jugador recibe una
 * foto DETERMINISTA según su `seed`, su nacionalidad y su edad:
 *  - las fotos están clasificadas por rasgos (FACE_GROUPS) y cada país solo
 *    usa los grupos que le corresponden;
 *  - los juveniles (15-18 años) solo usan rostros sin barba (FACE_CLEAN);
 *  - dentro de una plantilla registrada (registerSquadFaces) no se repite
 *    ninguna cara.
 */
import { hashSeed } from "./rng";
import { FACE_GROUPS, FACE_CLEAN } from "./data/faceGroups";

export const PHOTO_POOL_SIZE = 1300;
export const YOUTH_MAX_AGE = 19;

type G = "A" | "J" | "L" | "E" | "X";

/** Pesos por país (suman 100). */
const MIX: Record<string, Partial<Record<G, number>>> = {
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
const DEFAULT_MIX: Partial<Record<G, number>> = { E: 70, L: 20, A: 10 };

/**
 * Rostros que se ven JÓVENES (piel lisa, sin barba ni calvicie), elegidos a mano entre los
 * rostros sin barba. Los juveniles solo usan estos, para que no parezcan veteranos.
 */
const YOUNG_FACES = new Set([
  1, 2, 3, 4, 5, 7, 11, 13, 16, 17, 21, 22, 23, 25, 27, 28, 29, 31, 34, 35, 38, 39, 47, 48, 50, 60, 70, 72, 75, 82,
  88, 93, 94, 97, 101, 102, 105, 111, 112, 113, 114, 122, 123, 128, 129, 139, 141, 142, 143, 146, 147, 159, 168,
  171, 174, 175, 182, 187, 197, 201, 203, 206, 211, 226, 229, 239, 241, 242, 246, 247, 251, 252, 259, 267, 268,
  270, 271, 276, 283, 286, 292, 301, 302, 401, 408, 412, 414, 418, 421, 429, 431, 458, 464, 465, 472, 484, 493, 499,
]);
const CLEAN = new Set(FACE_CLEAN.filter((n) => YOUNG_FACES.has(n)));
const CLEAN_POOLS: Record<G, number[]> = {
  A: FACE_GROUPS.A.filter((n) => CLEAN.has(n)),
  J: FACE_GROUPS.J.filter((n) => CLEAN.has(n)),
  E: FACE_GROUPS.E.filter((n) => CLEAN.has(n)),
  X: FACE_GROUPS.X.filter((n) => CLEAN.has(n)),
  L: [],
};
// Latinos sin barba: hay pocos, se repiten en el sorteo (peso x6) y se completan con europeos/mediterráneos
const LATINO_CLEAN = FACE_GROUPS.L.filter((n) => CLEAN.has(n));
CLEAN_POOLS.L = [...LATINO_CLEAN, ...LATINO_CLEAN, ...LATINO_CLEAN, ...LATINO_CLEAN, ...LATINO_CLEAN, ...LATINO_CLEAN, ...CLEAN_POOLS.E];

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
  return `/faces/face_${String(idx).padStart(3, "0")}.png`;
}

/** Variante espejo: duplica la variedad aparente entre clubes sin repetir el mismo gesto */
export function photoMirrored(seed: string): boolean {
  return hashSeed(`${seed}:mirror`) % 2 === 1;
}
