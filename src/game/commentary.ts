/**
 * src/game/commentary.ts — Relato en vivo.
 * Convierte las jugadas de cada minuto (`plays`) en frases de narrador.
 * Es solo presentación: no toca la simulación, así que no afecta al resultado.
 */
import type { LiveMatchState, LivePlay, Side } from "./livematch";

export interface CommentLine {
  minute: number;
  text: string;
  tone: "hot" | "warm" | "calm";
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function pick<T>(list: T[], key: string): T {
  return list[hash(key) % list.length];
}

function shortName(full: string): string {
  const parts = full.trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1] : full;
}

function nameOf(state: LiveMatchState, side: Side, id?: string): string | null {
  if (!id) return null;
  const s = state.squads[side][id];
  return s ? shortName(s.player.name) : null;
}

/** Un jugador de campo del equipo, estable para ese minuto */
function anyPlayer(state: LiveMatchState, side: Side, key: string): string {
  const list = state.teams[side].starters.filter((p) => p.position !== "GK");
  if (!list.length) return state.teams[side].short;
  return shortName(pick(list, key).name);
}

export function commentFor(state: LiveMatchState, play: LivePlay): CommentLine {
  const side = play.side;
  const foe: Side = side === "home" ? "away" : "home";
  const team = state.teams[side].name;
  const foeTeam = state.teams[foe].name;
  const k = `${state.seed}:${play.minute}:${side}`;
  const who = nameOf(state, side, play.shooterId) ?? anyPlayer(state, side, k + "a");
  const mate = nameOf(state, side, play.assisterId) ?? anyPlayer(state, side, k + "b");
  const gk = nameOf(state, foe, play.keeperId) ?? "el portero";
  const m = play.minute;

  const routeLead: Record<string, string[]> = {
    bandas: [`${mate} gana la línea de fondo`, `Desborde por la banda de ${mate}`, `${team} abre el campo hacia la banda`],
    centro: [`${mate} se mete entre líneas`, `${team} busca el pase al centro del área`, `Pared en el medio entre ${mate} y ${who}`],
    posesion: [`${team} mueve el balón con paciencia`, `Triangulación de ${mate} y ${who}`, `${team} circula la pelota sin prisa`],
    contra: [`¡Contraataque de ${team}!`, `${mate} sale a la carrera con espacio`, `Transición veloz de ${team}`],
    largo: [`Pelotazo de ${mate} buscando a ${who}`, `${team} juega directo al área`, `Balón largo de ${team}`],
  };
  const lead = pick(routeLead[play.route] ?? routeLead.centro, k + "l");

  switch (play.outcome) {
    case "goal":
      return { minute: m, tone: "hot", text: `${lead}… ¡GOOOL de ${who}! ${foeTeam} no puede creerlo.` };
    case "save":
      return { minute: m, tone: "hot", text: `${lead}. Remata ${who} y ${gk} responde con una gran atajada.` };
    case "corner":
      return { minute: m, tone: "warm", text: `${lead}. El disparo de ${who} se desvía: córner para ${team}.` };
    case "miss":
      return { minute: m, tone: "warm", text: `${lead}. ${who} dispara y la pelota se va por encima del travesaño.` };
    default: {
      const calm = [
        `${team} tiene la pelota en la mitad de la cancha.`,
        `${anyPlayer(state, side, k + "c")} reinicia el juego por ${team}.`,
        `Partido trabado en el medio: ${team} no encuentra espacios.`,
        `${foeTeam} se ordena atrás y espera.`,
        `Falta cortada, el juego se detiene un momento.`,
        `Cambio de frente de ${team}, buscan abrir la defensa.`,
      ];
      return { minute: m, tone: "calm", text: play.route === "contra" || play.route === "largo" ? lead + "." : pick(calm, k + "n") };
    }
  }
}

/** Últimas jugadas narradas, la más reciente primero */
export function recentComments(state: LiveMatchState, count = 4, includeCalm = true): CommentLine[] {
  const plays = state.plays ?? [];
  const out: CommentLine[] = [];
  for (let i = plays.length - 1; i >= 0 && out.length < count; i--) {
    const c = commentFor(state, plays[i]);
    if (!includeCalm && c.tone === "calm") continue;
    out.push(c);
  }
  return out;
}
