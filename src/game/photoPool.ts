/**
 * src/game/photoPool.ts
 * Banco de 1300 fotos (/public/faces/face_NNN.png). Cada jugador recibe una
 * foto DETERMINISTA según su `seed` Y su nacionalidad: las fotos están
 * clasificadas por rasgos (FACE_GROUPS) y cada país solo usa los grupos que
 * le corresponden (p. ej. Japón solo rasgos asiáticos, Chile nunca rostros
 * africanos). Sin guardar nada extra en Firestore.
 */
import { hashSeed } from "./rng";
import { FACE_GROUPS } from "./data/faceGroups";

export const PHOTO_POOL_SIZE = 1300;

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

export function photoIndexForSeed(seed: string, nationality?: string): number {
  const h = hashSeed(`${seed}:photo`);
  if (!nationality) return (h % PHOTO_POOL_SIZE) + 1;
  const g = pickGroup(nationality, hashSeed(`${seed}:grp`));
  const pool = FACE_GROUPS[g];
  return pool[h % pool.length];
}

export function photoUrl(seed: string, nationality?: string): string {
  const idx = photoIndexForSeed(seed, nationality);
  return `/faces/face_${String(idx).padStart(3, "0")}.png`;
}
