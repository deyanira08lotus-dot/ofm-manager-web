/**
 * src/game/training.ts — motor de entrenamiento semanal y campo de pretemporada.
 * Determinista: el mismo club, semana y plantilla dan siempre el mismo resultado.
 */
import type { AttributeKey, Player } from "@/types";
import { overallFor } from "./players";
import { Rng } from "./rng";

export const FOCUS_ATTRS: Record<string, AttributeKey[]> = {
  General: ["passing", "dribbling", "firstTouch", "positioning", "decisions", "stamina", "finishing", "tackling"],
  Defensa: ["tackling", "marking", "positioning", "strength", "heading", "concentration"],
  Ataque: ["finishing", "longShots", "firstTouch", "dribbling", "composure", "acceleration"],
  Posesión: ["passing", "vision", "firstTouch", "dribbling", "decisions", "composure"],
  Físico: ["stamina", "strength", "pace", "acceleration", "jumping", "agility"],
  "Balón parado": ["setPieces", "crossing", "heading", "longShots", "vision"],
  Porteros: ["reflexes", "handling", "aerialReach", "kicking", "oneOnOne"],
};

const GK_ATTRS: AttributeKey[] = ["reflexes", "handling", "aerialReach", "kicking", "oneOnOne"];

export interface TrainingGain {
  playerId: string;
  name: string;
  attr: AttributeKey;
  amount: number;
}

export interface TrainingResult {
  players: Player[];
  gains: TrainingGain[];
  /** Lesiones sufridas en la sesión: se aplican a la condición del jugador */
  injuries: { playerId: string; name: string; days: number }[];
  /** Cuánto baja la condición física por la carga de la semana (0 si es suave) */
  fatigue: number;
}

function ageFactor(age: number): number {
  if (age <= 21) return 1.5;
  if (age <= 25) return 1.15;
  if (age <= 29) return 0.8;
  if (age <= 32) return 0.45;
  return 0.2;
}

/**
 * Aplica `weeks` semanas de entrenamiento.
 * `seedKey` identifica la tanda (p. ej. club + semana de juego) para que sea reproducible.
 */
export function trainWeeks(params: {
  players: Player[];
  focus: string;
  intensity: number;
  trainingLevel: number;
  staffBonus: number;
  medicalLevel: number;
  weeks: number;
  seedKey: string;
}): TrainingResult {
  const { focus, intensity, trainingLevel, staffBonus, medicalLevel, weeks, seedKey } = params;
  const gains: TrainingGain[] = [];
  const injuries: TrainingResult["injuries"] = [];
  const pool = FOCUS_ATTRS[focus] ?? FOCUS_ATTRS.General;
  const weekly = Math.max(0, Math.min(0.5, 0.1 + intensity / 400 + trainingLevel * 0.02 + staffBonus / 200));

  const out = params.players.map((orig) => {
    const rng = new Rng(`train:${seedKey}:${orig.id}`);
    let p = orig;
    const attrs = { ...p.attributes };
    let changed = false;
    for (let w = 0; w < weeks; w++) {
      // lesión de entrenamiento: sube con la intensidad y baja con el centro médico
      const risk = Math.max(0, ((intensity - 40) / 100) * 0.012 - medicalLevel * 0.0006);
      if (!p.injury && !injuries.some((i) => i.playerId === p.id) && rng.chance(risk)) {
        injuries.push({ playerId: p.id, name: p.name, days: rng.int(4, 14) });
        continue;
      }
      if (p.potential - p.overall < 0.5) continue; // tocó su techo
      if (!rng.chance(weekly * ageFactor(p.age))) continue;
      const isGk = p.position === "GK";
      let list = isGk ? GK_ATTRS : pool.filter((a) => !GK_ATTRS.includes(a));
      if (focus === "Porteros" && !isGk) continue; // el foco de porteros solo entrena porteros
      if (!list.length) list = pool;
      // el atributo prioritario del jugador pesa el 50 %
      const attr: AttributeKey = p.trainingFocus && rng.chance(0.5) ? p.trainingFocus : list[rng.int(0, list.length - 1)];
      if (attrs[attr] >= 99) continue;
      attrs[attr] = Math.min(99, attrs[attr] + 1);
      changed = true;
      gains.push({ playerId: p.id, name: p.name, attr, amount: 1 });
    }
    if (!changed) return p;
    const overall = Math.min(p.potential, Math.round(overallFor(p.position, attrs) * 10) / 10);
    p = { ...p, attributes: attrs, overall: Math.max(p.overall, overall) };
    return p;
  });

  return { players: out, gains, injuries, fatigue: intensity > 70 ? Math.round((intensity - 70) / 6) : 0 };
}

/* ------------------------------------------------------------------ */
/* Campo de pretemporada                                               */
/* ------------------------------------------------------------------ */

export type PreseasonKind = "fisico" | "tactico" | "tecnico" | "cohesion";

export const PRESEASON_CAMPS: { key: PreseasonKind; label: string; icon: string; desc: string; focus: string }[] = [
  { key: "fisico", label: "Físico", icon: "💪", desc: "Condición al 100 % y más resistencia, fuerza y velocidad.", focus: "Físico" },
  { key: "tactico", label: "Táctico", icon: "🧠", desc: "Mejor forma de partida y lectura del juego.", focus: "Defensa" },
  { key: "tecnico", label: "Técnico", icon: "🎯", desc: "Pase, control y definición.", focus: "Posesión" },
  { key: "cohesion", label: "Cohesión", icon: "🤝", desc: "Mucha moral y un grupo unido, con mejoras menores.", focus: "General" },
];

/** La pretemporada solo se puede hacer en julio y agosto del tiempo de juego */
export function preseasonOpen(now: Date): boolean {
  const m = now.getMonth(); // 6 = julio, 7 = agosto
  return m === 6 || m === 7;
}

export function preseasonCost(weeklyIncome: number, weeklyExpense: number): number {
  const base = Math.max(weeklyIncome, weeklyExpense) * 0.8;
  return Math.max(5000, Math.round(base / 1000) * 1000);
}

export interface PreseasonResult extends TrainingResult {
  /** Cambios de condición para cada jugador (suma sobre su estado actual) */
  deltas: Record<string, { fitness: number; form: number; morale: number }>;
}

export function runPreseason(params: {
  players: Player[];
  kind: PreseasonKind;
  trainingLevel: number;
  staffBonus: number;
  medicalLevel: number;
  seedKey: string;
}): PreseasonResult {
  const camp = PRESEASON_CAMPS.find((c) => c.key === params.kind) ?? PRESEASON_CAMPS[0];
  // tres semanas de trabajo intenso (menos en el de cohesión)
  const res = trainWeeks({
    players: params.players,
    focus: camp.focus,
    intensity: params.kind === "cohesion" ? 50 : 80,
    trainingLevel: params.trainingLevel + 1,
    staffBonus: params.staffBonus,
    medicalLevel: params.medicalLevel,
    weeks: params.kind === "cohesion" ? 2 : 3,
    seedKey: `pre:${params.seedKey}:${params.kind}`,
  });
  const deltas: PreseasonResult["deltas"] = {};
  for (const p of params.players) {
    deltas[p.id] = {
      fitness: params.kind === "fisico" ? 100 - p.fitness : params.kind === "cohesion" ? 4 : 2,
      form: params.kind === "tactico" ? 8 : params.kind === "tecnico" ? 5 : 2,
      morale: params.kind === "cohesion" ? 12 : 3,
    };
  }
  return { ...res, deltas };
}
