/**
 * src/game/autolineup.ts — Alineaciones automáticas de un toque.
 */
import type { Player, Tactics } from "@/types";
import { FORMATIONS } from "./data/traits";
import { WANT } from "./absent";
import type { RivalStyleKey } from "./rivals";

export type LineupMode = "mejor" | "atacar" | "defender";

export const LINEUP_MODES: Record<LineupMode, { label: string; icon: string; desc: string }> = {
  mejor: { label: "Mejor once", icon: "⭐", desc: "Los más fuertes y con mejor físico, con tu formación actual." },
  atacar: { label: "Para atacar", icon: "⚔️", desc: "4-3-3, mentalidad ofensiva, ritmo y presión altos." },
  defender: { label: "Para defender", icon: "🛡️", desc: "5-3-2, mentalidad defensiva, bloque bajo y ritmo pausado." },
};

const MODE_TACTICS: Record<Exclude<LineupMode, "mejor">, Partial<Tactics>> = {
  atacar: { formation: "4-3-3", mentality: "Ofensiva", tempo: 70, pressing: 68, width: 65, defLine: "Alta" },
  defender: { formation: "5-3-2", mentality: "Defensiva", tempo: 40, pressing: 38, width: 42, defLine: "Baja" },
};

/** Once y banquillo para una formación, descartando lesionados y dando prioridad al físico */
export function buildLineup(players: Player[], formation: string): { lineup: Record<string, string | null>; bench: string[] } {
  const slots = FORMATIONS[formation] ?? FORMATIONS["4-3-3"];
  const fit = players.filter((p) => p.status === "active" && (!p.injury || p.injury.daysOut <= 0));
  const score = (p: Player) => p.overall * (0.78 + p.form / 450) * (0.7 + Math.min(100, p.fitness) / 330);
  const used = new Set<string>();
  const lineup: Record<string, string | null> = {};
  for (const slot of slots) {
    let best: Player | undefined;
    for (const pref of WANT[slot] ?? []) {
      best = fit.filter((p) => !used.has(p.id) && (p.position === pref || p.secondaryPositions.includes(pref as never))).sort((a, b) => score(b) - score(a))[0];
      if (best) break;
    }
    if (!best) best = fit.filter((p) => !used.has(p.id)).sort((a, b) => score(b) - score(a))[0];
    if (best) { used.add(best.id); lineup[slot] = best.id; }
  }
  const bench = fit.filter((p) => !used.has(p.id)).sort((a, b) => b.overall - a.overall).slice(0, 7).map((p) => p.id);
  return { lineup, bench };
}

export function quickLineup(players: Player[], current: Tactics, mode: LineupMode): Partial<Tactics> {
  const patch = mode === "mejor" ? {} : MODE_TACTICS[mode];
  const formation = (patch.formation as string | undefined) ?? current.formation;
  return { ...patch, formation, ...buildLineup(players, formation) };
}

/** Qué conviene contra un rival según su estilo */
export function recommendMode(style: RivalStyleKey): LineupMode {
  switch (style) {
    case "defensivo": case "contra": return "atacar";
    case "ofensivo": case "presion": return "defender";
    default: return "mejor";
  }
}
