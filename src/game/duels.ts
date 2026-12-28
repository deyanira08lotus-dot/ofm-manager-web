/**
 * src/game/duels.ts — Altura, peso y duelos individuales.
 * La altura y el peso salen de la semilla del jugador (siempre los mismos, sin guardar nada)
 * y se ajustan un poco según sus atributos. Los duelos (velocidad, regate, juego aéreo)
 * hacen que los atributos pesen de verdad dentro del partido.
 */
import type { Player } from "@/types";
import { Rng } from "./rng";

const HEIGHT_BY_POS: Record<string, [number, number]> = {
  GK: [189, 4.5], CB: [187, 4.5], LB: [177, 4.5], RB: [177, 4.5], DM: [181, 5],
  CM: [178, 5], AM: [175, 5], LW: [174, 5], RW: [174, 5], ST: [181, 6],
};

const memoH = new Map<string, number>();

/** Altura en cm (160–205) */
export function heightOf(p: Player): number {
  const key = `${p.seed}:${p.position}:${Math.round(p.attributes.jumping / 5)}:${Math.round(p.attributes.pace / 5)}`;
  const hit = memoH.get(key);
  if (hit !== undefined) return hit;
  const [mean, sd] = HEIGHT_BY_POS[p.position] ?? [179, 5];
  const base = new Rng(`h:${p.seed}`).gauss(mean, sd, mean - 2.2 * sd, mean + 2.2 * sd);
  const a = p.attributes;
  // Los muy rápidos tienden a ser algo más bajos; los fuertes y rematadores de cabeza, algo más altos
  const adj = (a.strength - 60) * 0.04 + (a.heading - 60) * 0.03 - (a.pace + a.agility - 120) * 0.03;
  const h = Math.round(Math.max(160, Math.min(205, base + adj)));
  if (memoH.size > 4000) memoH.clear();
  memoH.set(key, h);
  return h;
}

/** Peso en kg, coherente con la altura y la fuerza */
export function weightOf(p: Player): number {
  const h = heightOf(p);
  const jitter = new Rng(`w:${p.seed}`).gauss(0, 2.5);
  return Math.round(Math.max(55, Math.min(105, (h - 100) * 0.9 + (p.attributes.strength - 60) * 0.12 + jitter)));
}

export function heightLabel(p: Player): string {
  return `${(heightOf(p) / 100).toFixed(2).replace(".", ",")} m`;
}

/** 0–100: lo alto que es dentro del rango de futbolistas (165 cm = 0, 200 cm = 100) */
function heightRating(p: Player): number {
  return Math.max(0, Math.min(100, (heightOf(p) - 165) * 2.85));
}

export type DuelKind = "pace" | "dribble" | "aerial";

/** Capacidad de ganar balones por alto: altura + salto + cabeceo + fuerza */
export function aerialScore(p: Player): number {
  const a = p.attributes;
  return a.jumping * 0.3 + a.heading * 0.28 + a.strength * 0.1 + heightRating(p) * 0.32;
}

/** Velocidad en carrera */
export function paceScore(p: Player): number {
  const a = p.attributes;
  return a.pace * 0.6 + a.acceleration * 0.4;
}

/** Atacante: capacidad de dejar atrás a un rival con el balón */
export function dribbleScore(p: Player): number {
  const a = p.attributes;
  return a.dribbling * 0.45 + a.agility * 0.25 + a.firstTouch * 0.15 + a.acceleration * 0.15;
}

/** Defensor: capacidad de quitar el balón o aguantar el regate */
export function stopScore(p: Player): number {
  const a = p.attributes;
  return a.tackling * 0.4 + a.marking * 0.2 + a.strength * 0.15 + a.agility * 0.1 + a.positioning * 0.15;
}

export function scoreFor(kind: DuelKind, atk: Player, def: Player): [number, number] {
  if (kind === "pace") return [paceScore(atk), paceScore(def)];
  if (kind === "aerial") return [aerialScore(atk), aerialScore(def)];
  return [dribbleScore(atk), stopScore(def)];
}

export interface DuelResult { kind: DuelKind; won: boolean; edge: number }

/** Duelo uno contra uno. `edge` = ventaja del atacante en puntos (−100…100). */
export function duel(rng: Rng, kind: DuelKind, atk: Player, def: Player, fatigueAtk = 0, fatigueDef = 0): DuelResult {
  const [a0, d0] = scoreFor(kind, atk, def);
  // El cansancio resta en velocidad y regate
  const a = a0 - (kind === "aerial" ? 0 : fatigueAtk * 0.6);
  const d = d0 - (kind === "aerial" ? 0 : fatigueDef * 0.6);
  const edge = a - d;
  const pWin = 1 / (1 + Math.exp(-edge / 9));
  return { kind, won: rng.chance(pWin), edge };
}

/** Bonus de calidad de ocasión según el duelo (positivo si gana el atacante) */
export function duelQuality(r: DuelResult): number {
  const mag = Math.min(0.2, Math.abs(r.edge) / 100 * 0.45);
  return r.won ? 0.03 + mag : -(0.03 + mag * 0.8);
}

/** Elige al defensor que marca al atacante (los más cercanos al duelo según su tipo) */
export function pickMarker(rng: Rng, defenders: Player[], kind: DuelKind): Player | null {
  const pool = defenders.filter((p) => p.position !== "GK");
  if (!pool.length) return null;
  return rng.weighted(pool.map((p) => {
    const g = p.position;
    const isDef = g === "CB" || g === "LB" || g === "RB";
    const base = isDef ? 3 : g === "DM" ? 2 : 0.6;
    const k = kind === "aerial" ? aerialScore(p) : kind === "pace" ? paceScore(p) : stopScore(p);
    return [p, base * (0.6 + k / 120)] as const;
  }));
}

/** Texto de un duelo ganado (o perdido) para el relato */
export function duelText(r: DuelResult, atk: Player, def: Player): string | null {
  const strong = Math.abs(r.edge) >= 12;
  if (r.won && strong) {
    if (r.kind === "pace") return `${atk.name} le gana la carrera a ${def.name} con su velocidad y se planta solo.`;
    if (r.kind === "dribble") return `${atk.name} se saca de encima a ${def.name} con un regate y encara.`;
    return `${atk.name} (${heightLabel(atk)}) se eleva más que ${def.name} y gana el balón por arriba.`;
  }
  if (!r.won && strong) {
    if (r.kind === "pace") return `${def.name} alcanza a ${atk.name} en plena carrera y corta la jugada.`;
    if (r.kind === "dribble") return `${def.name} le roba el balón a ${atk.name} cuando intentaba el regate.`;
    return `${def.name} gana el salto a ${atk.name} y despeja de cabeza.`;
  }
  return null;
}

/** Ventaja física del conjunto (−1…1): ataque rápido vs defensa lenta, para el ritmo de ocasiones */
export function paceEdge(attackers: Player[], defenders: Player[]): number {
  const front = attackers.filter((p) => ["ST", "LW", "RW", "AM"].includes(p.position));
  const back = defenders.filter((p) => ["CB", "LB", "RB", "DM"].includes(p.position));
  if (!front.length || !back.length) return 0;
  const a = front.reduce((s, p) => s + paceScore(p), 0) / front.length;
  const d = back.reduce((s, p) => s + paceScore(p), 0) / back.length;
  return Math.max(-1, Math.min(1, (a - d) / 30));
}

/** Los n mejores en juego aéreo de un grupo (media) */
export function topAerial(players: Player[], n = 3): number {
  const s = players.filter((p) => p.position !== "GK").map(aerialScore).sort((a, b) => b - a).slice(0, n);
  return s.length ? s.reduce((x, y) => x + y, 0) / s.length : 50;
}
