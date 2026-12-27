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
    bandas: [
      `${mate} gana la línea de fondo`, `Desborde por la banda de ${mate}`, `${team} abre el campo hacia la banda`,
      `${mate} deja atrás a su marcador por el costado`, `Centro peligroso de ${mate} desde la derecha`,
      `${mate} encara por la izquierda y levanta la cabeza`, `Subida por el lateral de ${team}`,
    ],
    centro: [
      `${mate} se mete entre líneas`, `${team} busca el pase al centro del área`, `Pared en el medio entre ${mate} y ${who}`,
      `Pase filtrado de ${mate} que parte la defensa`, `${mate} arma la jugada por el carril central`, `Combinación rápida de ${team} en la puerta del área`,
    ],
    posesion: [
      `${team} mueve el balón con paciencia`, `Triangulación de ${mate} y ${who}`, `${team} circula la pelota sin prisa`,
      `Toque a toque de ${team} hasta encontrar el hueco`, `${mate} gambetea y toca para ${who}`, `${team} cambia de frente y va ganando terreno`,
    ],
    contra: [
      `¡Contraataque de ${team}!`, `${mate} sale a la carrera con espacio`, `Transición veloz de ${team}`,
      `Recuperan y salen disparados: ${mate} conduce`, `${team} pilla a la defensa mal parada`, `Carrera larga de ${mate} con el campo abierto`,
    ],
    largo: [
      `Pelotazo de ${mate} buscando a ${who}`, `${team} juega directo al área`, `Balón largo de ${team}`,
      `${mate} manda un pase de cuarenta metros`, `Envío en profundidad de ${team} para ${who}`, `Pelota larga y disputa por alto en el área`,
    ],
  };
  const lead = pick(routeLead[play.route] ?? routeLead.centro, k + "l");

  // Contexto del momento del partido
  const late = m >= 85 ? pick([" Ya se juega sobre la hora.", " Quedan pocos minutos.", " Los nervios se sienten en el estadio."], k + "t") : "";
  const early = m <= 8 ? pick([" Arranque muy intenso.", " Apenas empezó el partido."], k + "t") : "";
  const ctx = late || early;

  // Jugadas a balón parado
  if (play.set === "penalty") {
    if (play.outcome === "goal") return { minute: m, tone: "hot", text: `¡PENAL! ${who} toma la pelota, mira al arquero y… ¡GOOOL! Lo ejecuta con total frialdad.${ctx}` };
    if (play.outcome === "save") return { minute: m, tone: "hot", text: `¡PENAL! Dispara ${who} y ${gk} se lanza ¡y lo ataja! Increíble.${ctx}` };
    return { minute: m, tone: "hot", text: `¡PENAL! ${who} dispara… y la manda afuera. Se lamenta ${team}.${ctx}` };
  }
  if (play.set === "freekick") {
    if (play.outcome === "goal") return { minute: m, tone: "hot", text: `Tiro libre para ${team}. ${who} lo pone por encima de la barrera… ¡GOLAZO!${ctx}` };
    if (play.outcome === "save") return { minute: m, tone: "hot", text: `Tiro libre de ${who}, buen remate y ${gk} lo saca con la punta de los dedos.${ctx}` };
    return { minute: m, tone: "warm", text: `Tiro libre de ${who}: se va rozando el palo.${ctx}` };
  }

  if (play.var === "offside") {
    return { minute: m, tone: "hot", text: `${lead}… ¡Gol de ${who}! Pero el VAR revisa y lo anula por fuera de juego.` };
  }

  switch (play.outcome) {
    case "goal":
      return {
        minute: m, tone: "hot",
        text: pick([
          `${lead}… ¡GOOOL de ${who}! ${foeTeam} no puede creerlo.${ctx}`,
          `${lead}. Remata ${who} y ¡GOL! Explota la hinchada de ${team}.${ctx}`,
          `¡Qué definición de ${who}! ${mate} la deja servida y la pelota termina en el fondo de la red.${ctx}`,
          `${lead}. ${who} no perdona y marca para ${team}.${ctx}`,
          `¡GOL de ${team}! ${who} la manda a guardar tras la jugada de ${mate}.${ctx}`,
        ], k + "g"),
      };
    case "save":
      return {
        minute: m, tone: "hot",
        text: pick([
          `${lead}. Remata ${who} y ${gk} responde con una gran atajada.${ctx}`,
          `Disparo fuerte de ${who}, pero ${gk} se estira y la desvía.${ctx}`,
          `${lead}. ¡Mano a mano! ${gk} le gana el duelo a ${who}.${ctx}`,
          `${who} prueba de media distancia y ${gk} la controla sin problemas.${ctx}`,
          `¡Atajadón de ${gk}! ${who} ya cantaba el gol.${ctx}`,
        ], k + "s"),
      };
    case "corner":
      return {
        minute: m, tone: "warm",
        text: pick([
          `${lead}. El disparo de ${who} se desvía: córner para ${team}.${ctx}`,
          `${who} remata y un defensor la manda al córner.${ctx}`,
          `Se salva ${foeTeam} con un rechazo bajo palos: córner.${ctx}`,
        ], k + "c"),
      };
    case "miss":
      return {
        minute: m, tone: "warm",
        text: pick([
          `${lead}. ${who} dispara y la pelota se va por encima del travesaño.${ctx}`,
          `${who} remata desviado, se pierde una buena ocasión para ${team}.${ctx}`,
          `${lead}. ¡Casi! El tiro de ${who} pasa rozando el palo.${ctx}`,
          `${who} define mal y la pelota se va muy lejos del arco.${ctx}`,
          `Tiro de ${who} que se estrella en el poste. ¡Se salvó ${foeTeam}!${ctx}`,
        ], k + "m"),
      };
    default: {
      const calm = [
        `${team} tiene la pelota en la mitad de la cancha.`,
        `${anyPlayer(state, side, k + "c")} reinicia el juego por ${team}.`,
        `Partido trabado en el medio: ${team} no encuentra espacios.`,
        `${foeTeam} se ordena atrás y espera.`,
        `Falta cortada, el juego se detiene un momento.`,
        `Cambio de frente de ${team}, buscan abrir la defensa.`,
        `${anyPlayer(state, foe, k + "d")} corta el avance y despeja.`,
        `Se juega con mucha lucha en el mediocampo, pocos espacios.`,
        `${team} adelanta líneas y presiona la salida rival.`,
        `La pelota rueda sin peligro, el partido se juega a ritmo bajo.`,
        `Discusión entre jugadores, el árbitro pone orden.`,
        `${anyPlayer(state, side, k + "e")} recibe, gira y busca opciones de pase.`,
        `Pausa en el juego: atienden a un jugador tras un choque.`,
        `${foeTeam} roba la pelota y intenta salir rápido.`,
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
