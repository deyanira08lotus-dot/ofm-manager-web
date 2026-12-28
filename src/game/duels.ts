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

/* ------------------------------------------------------------------ */
/* Registro de duelos del partido (para el "mapa de duelos")           */
/* ------------------------------------------------------------------ */

export interface DuelTally {
  id: string;
  name: string;
  side: "home" | "away";
  /** [ganados, perdidos] */
  pace: [number, number];
  dribble: [number, number];
  aerial: [number, number];
}

export type DuelTallyMap = Record<string, DuelTally>;

function slot(map: DuelTallyMap, p: Player, side: "home" | "away"): DuelTally {
  return (map[p.id] ??= { id: p.id, name: p.name, side, pace: [0, 0], dribble: [0, 0], aerial: [0, 0] });
}

/** Anota un duelo: el atacante gana o pierde, y el defensor lo contrario */
export function tallyDuel(map: DuelTallyMap, atk: Player, atkSide: "home" | "away", def: Player, r: DuelResult) {
  const defSide = atkSide === "home" ? "away" : "home";
  const a = slot(map, atk, atkSide)[r.kind];
  const d = slot(map, def, defSide)[r.kind];
  if (r.won) { a[0]++; d[1]++; } else { a[1]++; d[0]++; }
}

/* ------------------------------------------------------------------ */
/* Informe del rival y plan según tu plantilla                         */
/* ------------------------------------------------------------------ */

export interface DuelTip { icon: string; text: string }

/** Jugadores a vigilar del rival: el más rápido, el mejor regateador y el más alto */
export function rivalWatchList(squad: Player[], rivalName: string): DuelTip[] {
  const xi = squad.filter((p) => p.position !== "GK");
  const out: DuelTip[] = [];
  const fwd = xi.filter((p) => ["ST", "LW", "RW", "AM"].includes(p.position));
  const fast = [...fwd].sort((a, b) => paceScore(b) - paceScore(a))[0];
  if (fast && paceScore(fast) >= 74) out.push({ icon: "💨", text: `${fast.name} (${rivalName}) es muy rápido (${Math.round(paceScore(fast))}). Cuidado con los contraataques: mejor línea defensiva baja.` });
  const dri = [...fwd.concat(xi.filter((p) => p.position === "CM"))].sort((a, b) => dribbleScore(b) - dribbleScore(a))[0];
  if (dri && dribbleScore(dri) >= 74 && dri.id !== fast?.id) out.push({ icon: "🪄", text: `${dri.name} regatea muy bien (${Math.round(dribbleScore(dri))}). Ponle un defensa fuerte y evita dejarlo uno contra uno.` });
  const tall = [...xi].sort((a, b) => aerialScore(b) - aerialScore(a))[0];
  if (tall && aerialScore(tall) >= 72) out.push({ icon: "🗼", text: `${tall.name} mide ${heightLabel(tall)} y domina por alto (${Math.round(aerialScore(tall))}). Cuida los centros y los córners.` });
  const smallDef = xi.filter((p) => ["CB", "LB", "RB"].includes(p.position));
  if (smallDef.length && smallDef.reduce((s, p) => s + aerialScore(p), 0) / smallDef.length < 52) out.push({ icon: "🎯", text: `La defensa de ${rivalName} es floja en el aire: busca centros y balones largos con un delantero alto.` });
  const slow = xi.filter((p) => ["CB", "LB", "RB", "DM"].includes(p.position));
  if (slow.length && slow.reduce((s, p) => s + paceScore(p), 0) / slow.length < 58) out.push({ icon: "🐢", text: `Su defensa es lenta: los contraataques y los pases al espacio pueden hacerle daño.` });
  return out.slice(0, 4);
}

export interface StylePlan {
  icon: string;
  title: string;
  why: string;
  patch: Partial<Pick<import("@/types").Tactics, "buildUp" | "attackZone" | "defLine" | "passingStyle">>;
}

/** Plan de juego sugerido según las virtudes de tu once */
export function stylePlans(starters: Player[]): StylePlan[] {
  const out: StylePlan[] = [];
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const wings = starters.filter((p) => p.position === "LW" || p.position === "RW");
  const strikers = starters.filter((p) => p.position === "ST");
  const fwd = starters.filter((p) => ["ST", "LW", "RW", "AM"].includes(p.position));
  const mids = starters.filter((p) => ["CM", "AM", "DM"].includes(p.position));
  const defs = starters.filter((p) => ["CB", "LB", "RB", "DM"].includes(p.position));
  const wingPace = mean(wings.map(paceScore));
  const tallestST = [...strikers].sort((a, b) => aerialScore(b) - aerialScore(a))[0];
  const frontPace = mean(fwd.map(paceScore));
  const midTech = mean(mids.map((p) => p.attributes.passing * 0.4 + p.attributes.firstTouch * 0.3 + p.attributes.vision * 0.3));
  const defPace = mean(defs.map(paceScore));
  const defAir = mean(defs.map(aerialScore));

  if (wings.length && wingPace >= 72) out.push({ icon: "↔️", title: "Juega por las bandas", why: `Tus extremos son rápidos (${Math.round(wingPace)}): ganan las carreras por fuera.`, patch: { attackZone: "Bandas" } });
  if (frontPace >= 74) out.push({ icon: "⚡", title: "Contraataque", why: `Tu ataque es veloz (${Math.round(frontPace)}): castiga las defensas adelantadas.`, patch: { buildUp: "Contraataque" } });
  if (tallestST && aerialScore(tallestST) >= 72) out.push({ icon: "🗼", title: "Centros al área", why: `${tallestST.name} mide ${heightLabel(tallestST)} y gana por alto (${Math.round(aerialScore(tallestST))}): centros desde las bandas.`, patch: { attackZone: "Bandas", buildUp: "Balón largo" } });
  if (midTech >= 72) out.push({ icon: "⚽", title: "Posesión del balón", why: `Tus volantes pasan y controlan muy bien (${Math.round(midTech)}).`, patch: { buildUp: "Posesión", passingStyle: "Corto" } });
  if (defs.length && defPace >= 74) out.push({ icon: "⬆️", title: "Línea defensiva alta", why: `Tus defensas son rápidos (${Math.round(defPace)}): pueden jugar adelantados.`, patch: { defLine: "Alta" } });
  if (defs.length && defPace < 58) out.push({ icon: "🛡️", title: "Línea defensiva baja", why: `Tu defensa es lenta (${Math.round(defPace)}): no le des campo a la espalda.`, patch: { defLine: "Baja" } });
  if (defs.length && defAir < 52) out.push({ icon: "⚠️", title: "Ojo con los centros", why: "Tu defensa es floja en el aire: evita regalar córners y faltas cerca del área.", patch: {} });
  return out.slice(0, 5);
}
