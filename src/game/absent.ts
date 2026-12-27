/**
 * src/game/absent.ts — Plan para cuando no puedes dirigir un partido oficial.
 * El partido se juega solo con tu alineación, pero antes del pitazo se aplica
 * este plan: se rota a los titulares muy cansados y se fija una mentalidad.
 */
import type { Club, Player, Tactics } from "@/types";
import { FORMATIONS } from "./data/traits";
import type { AbsentPlan, TacticRule } from "@/types";
export type { AbsentPlan } from "@/types";

export const DEFAULT_ABSENT_PLAN: AbsentPlan = { mentality: "club", autoRotate: true };

export const WANT: Record<string, string[]> = {
  GK: ["GK"], LB: ["LB", "CB"], RB: ["RB", "CB"], CB1: ["CB"], CB2: ["CB"], CB3: ["CB"],
  DM: ["DM", "CM"], DM1: ["DM", "CM"], DM2: ["DM", "CM"], CM1: ["CM", "AM"], CM2: ["CM", "DM"], CM3: ["CM"],
  LM: ["LW", "CM"], RM: ["RW", "CM"], AM: ["AM", "CM"],
  LW: ["LW", "AM", "ST"], RW: ["RW", "AM", "ST"], ST: ["ST", "AM"], ST1: ["ST"], ST2: ["ST", "AM"],
};

const MENT: Record<"atacar" | "normal" | "cerrar", Tactics["mentality"]> = {
  atacar: "Ofensiva", normal: "Equilibrada", cerrar: "Defensiva",
};

export const ABSENT_LABEL: Record<AbsentPlan["mentality"], string> = {
  club: "Mi táctica actual", atacar: "🔥 Atacar", normal: "⚖️ Normal", cerrar: "🛡️ Cerrar",
};

/** Devuelve el club con la táctica ajustada según el plan (no se guarda) */
export function applyAbsentPlan(club: Club, players: Player[]): Club {
  const plan = club.absentPlan ?? DEFAULT_ABSENT_PLAN;
  let tactics: Tactics = { ...club.tactics, lineup: { ...club.tactics.lineup } };
  if (plan.mentality !== "club") tactics.mentality = MENT[plan.mentality];

  if (plan.autoRotate) {
    const byId = new Map(players.map((p) => [p.id, p]));
    const slots = FORMATIONS[tactics.formation] ?? FORMATIONS["4-3-3"];
    const taken = new Set(Object.values(tactics.lineup).filter(Boolean) as string[]);
    const score = (x: Player) => x.overall * (0.75 + x.fitness / 400);
    for (const slot of slots) {
      const id = tactics.lineup[slot];
      const p = id ? byId.get(id) : undefined;
      if (!p) continue;
      const out = (!!p.injury && p.injury.daysOut > 0) || p.fitness < 55;
      if (!out) continue;
      const pool = players.filter((x) => !taken.has(x.id) && x.status === "active" && (!x.injury || x.injury.daysOut <= 0) && x.fitness >= 60);
      let repl: Player | undefined;
      for (const pref of WANT[slot] ?? []) {
        repl = pool.filter((x) => x.position === pref || x.secondaryPositions.includes(pref as never)).sort((a, b) => score(b) - score(a))[0];
        if (repl) break;
      }
      if (!repl) repl = pool.sort((a, b) => score(b) - score(a))[0];
      if (repl && score(repl) > score(p) * 0.8) {
        taken.add(repl.id);
        tactics.lineup[slot] = repl.id;
      }
    }
  }
  return { ...club, tactics };
}

/** Cambios tácticos de cada plan (iguales a los botones del banquillo) */
export const PRESET_PATCH: Record<TacticRule["preset"], { label: string; patch: Partial<Tactics> }> = {
  atacar: { label: "🔥 Atacar", patch: { mentality: "Muy ofensiva", pressing: 80, tempo: 75, width: 65 } },
  normal: { label: "⚖️ Normal", patch: { mentality: "Equilibrada", pressing: 50, tempo: 50, width: 50 } },
  cerrar: { label: "🛡️ Cerrar", patch: { mentality: "Muy defensiva", pressing: 30, tempo: 30, width: 40 } },
};

export const RULE_COND_LABEL: Record<TacticRule["cond"], string> = {
  perdiendo: "voy perdiendo", empatando: "estoy empatando", ganando: "voy ganando",
};

export const RULES_MAX = 4;
