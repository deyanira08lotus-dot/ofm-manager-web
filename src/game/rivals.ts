/**
 * src/game/rivals.ts — Cada club de la IA tiene un estilo de juego reconocible.
 * El estilo depende solo del id del club, así que no cambia entre partidos:
 * puedes estudiar al rival y adaptar tu táctica.
 */
import type { Tactics } from "@/types";
import type { Rng } from "./rng";

export type RivalStyleKey = "defensivo" | "contra" | "presion" | "posesion" | "directo" | "ofensivo";

export interface RivalStyle {
  key: RivalStyleKey;
  label: string;
  icon: string;
  desc: string;
  /** Cómo ganarle */
  tip: string;
}

export const RIVAL_STYLES: Record<RivalStyleKey, RivalStyle> = {
  defensivo: {
    key: "defensivo", label: "Muralla defensiva", icon: "🧱",
    desc: "Se encierra atrás con muchos defensas y juega con poco riesgo.",
    tip: "Ten paciencia: pases cortos, abre el campo por las bandas y prueba remates de media distancia. Evita los pelotazos.",
  },
  contra: {
    key: "contra", label: "Contraataque letal", icon: "⚡",
    desc: "Espera atrás y sale muy rápido cuando recupera el balón.",
    tip: "No subas demasiado a tus laterales y deja a un mediocentro de contención. Presiona alto para robar cerca de su área.",
  },
  presion: {
    key: "presion", label: "Presión alta", icon: "🔥",
    desc: "Presiona sin descanso desde la salida y busca robar arriba.",
    tip: "Sal con pases rápidos y juego directo para saltar su presión. Cuida el físico: se cansa pronto, aguanta y aprovecha el final.",
  },
  posesion: {
    key: "posesion", label: "Dueño del balón", icon: "🎯",
    desc: "Toque a toque, quiere tener la pelota y dominar el medio.",
    tip: "Cierra los espacios en el medio, presiona a su creador y espera el contraataque. No te desordenes persiguiendo la pelota.",
  },
  directo: {
    key: "directo", label: "Juego directo", icon: "🚀",
    desc: "Balones largos al área y mucha pelea por el juego aéreo.",
    tip: "Pon centrales altos y fuertes por arriba y mantén la línea defensiva baja. Gana las segundas jugadas.",
  },
  ofensivo: {
    key: "ofensivo", label: "Ataque total", icon: "⚔️",
    desc: "Va con todo al frente y deja huecos a su espalda.",
    tip: "Defiéndete ordenado y castiga con pelotas rápidas a la espalda de sus defensas. Un gol temprano los desordena.",
  },
};

const ORDER: RivalStyleKey[] = ["defensivo", "contra", "presion", "posesion", "directo", "ofensivo"];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Estilo fijo de un club (según su id) */
export function rivalStyleOf(clubId: string): RivalStyle {
  return RIVAL_STYLES[ORDER[hash(`style:${clubId}`) % ORDER.length]];
}

/** Táctica de la IA acorde a su estilo (con pequeñas variaciones por partido) */
export function styledTactics(clubId: string, rng: Rng): Tactics {
  const k = rivalStyleOf(clubId).key;
  const base = { lineup: {}, bench: [], captainId: null, penaltyTakerId: null };
  switch (k) {
    case "defensivo":
      return { ...base, formation: "5-3-2", mentality: "Defensiva", tempo: rng.int(35, 50), pressing: rng.int(30, 45), width: rng.int(40, 55), passingStyle: rng.pick(["Corto", "Mixto"]) as Tactics["passingStyle"] };
    case "contra":
      return { ...base, formation: rng.pick(["4-4-2", "4-2-3-1"]), mentality: "Equilibrada", tempo: rng.int(65, 80), pressing: rng.int(35, 50), width: rng.int(45, 60), passingStyle: "Directo" };
    case "presion":
      return { ...base, formation: "4-3-3", mentality: "Ofensiva", tempo: rng.int(65, 78), pressing: rng.int(72, 90), width: rng.int(55, 70), passingStyle: "Mixto" };
    case "posesion":
      return { ...base, formation: rng.pick(["4-3-3", "4-2-3-1"]), mentality: "Equilibrada", tempo: rng.int(40, 55), pressing: rng.int(55, 70), width: rng.int(55, 70), passingStyle: "Corto" };
    case "directo":
      return { ...base, formation: rng.pick(["4-4-2", "3-5-2"]), mentality: "Equilibrada", tempo: rng.int(58, 72), pressing: rng.int(40, 55), width: rng.int(45, 60), passingStyle: "Directo" };
    default:
      return { ...base, formation: rng.pick(["3-5-2", "4-3-3"]), mentality: "Ofensiva", tempo: rng.int(68, 82), pressing: rng.int(55, 72), width: rng.int(60, 75), passingStyle: rng.pick(["Mixto", "Directo"]) as Tactics["passingStyle"] };
  }
}

/* ------------------------- Entrenadores rivales ------------------------- */

const COACH_FIRST = ["Marcelo", "Ricardo", "Gustavo", "Claudio", "Eduardo", "Néstor", "Pablo", "Sergio", "Mauricio", "Héctor", "Fernando", "Rubén", "Diego", "Julio", "Óscar", "Raúl"];
const COACH_LAST = ["Bielsa", "Quiroga", "Almeyda", "Fossati", "Pellegrini", "Sampaoli", "Gallardo", "Herrera", "Cáceres", "Salinas", "Mendoza", "Arriagada", "Valdés", "Ibáñez", "Rojas", "Paredes", "Contreras", "Navarro"];

function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function coachNameOf(clubId: string): string {
  const h = hashOf(`coach:${clubId}`);
  return `${COACH_FIRST[h % COACH_FIRST.length]} ${COACH_LAST[Math.floor(h / 17) % COACH_LAST.length]}`;
}

export type CoachMoment = "pre" | "win" | "lose" | "draw";

const QUOTES: Record<RivalStyleKey, Record<CoachMoment, string[]>> = {
  defensivo: {
    pre: ["Vamos a cerrar todos los espacios. Aquí no se pasa fácil.", "Con orden y paciencia se gana; no vamos a regalar nada."],
    win: ["Ganamos con el plan de siempre: orden y concentración.", "Defendimos como equipo y la pelota llegó cuando tenía que llegar."],
    lose: ["Nos faltó una pizca de suerte, pero el orden estuvo.", "Caímos por un detalle. Hay que seguir trabajando atrás."],
    draw: ["Un punto de oro: no nos desordenaron.", "Sacamos lo que se podía; no es poco."],
  },
  contra: {
    pre: ["Sabemos dónde duele: en la transición. Vamos a salir rápido.", "Los espacios que dejen los vamos a aprovechar."],
    win: ["Esperamos el momento justo y golpeamos. Así se juega.", "Contraatacamos con precisión, el equipo estuvo letal."],
    lose: ["No nos dieron espacios y no pudimos correr. Hay que ajustar.", "Nos faltó velocidad en la salida. Lo corregiremos."],
    draw: ["Tuvimos para ganarlo al contragolpe. Queda la sensación de que se escapó.", "Partido cerrado; un punto que se valora."],
  },
  presion: {
    pre: ["Vamos a ir a buscarlos arriba desde el primer minuto.", "Intensidad total: no les vamos a dejar respirar."],
    win: ["La presión funcionó: robamos alto y lo liquidamos.", "Los muchachos dejaron todo, esa intensidad nos hizo ganar."],
    lose: ["Nos superaron cuando se rompió la presión; hay que cuidar las piernas.", "Se nos fue el aire en el segundo tiempo."],
    draw: ["Presionamos mucho y faltó acierto. Un punto que sabe a poco.", "Intensidad hubo, faltó el gol."],
  },
  posesion: {
    pre: ["Queremos la pelota y mandar el partido.", "Si tenemos el balón, el rival sufre."],
    win: ["Controlamos el juego de principio a fin. Fue un partido redondo.", "La pelota fue nuestra y el resultado, también."],
    lose: ["Tuvimos la pelota pero no supimos lastimar. Eso duele.", "Mucha posesión, poca puntería: hay que ser más directos."],
    draw: ["Dominamos pero no concretamos. Un empate injusto.", "Mandamos el partido, faltó el último toque."],
  },
  directo: {
    pre: ["Juego directo y a segunda jugada: así vamos a incomodarlos.", "Verticales y simples: cuanto antes llegue la pelota al área, mejor."],
    win: ["Fuimos al grano y funcionó. Eficacia pura.", "El plan era simple y lo ejecutamos bien."],
    lose: ["No encontramos segundas jugadas. Hay que mejorar la puntería.", "Nos anularon el juego directo; toca buscar variantes."],
    draw: ["Partido trabado, de mucha lucha. Un punto justo.", "Faltó claridad en los últimos metros."],
  },
  ofensivo: {
    pre: ["Vamos por los tres puntos, atacando de principio a fin.", "El que quiera ver goles, que venga al estadio."],
    win: ["Marcamos y marcamos; así se juega al fútbol.", "Los hinchas se fueron felices: show de goles."],
    lose: ["Atacamos mucho pero dejamos huecos atrás. Lo pagamos caro.", "Salimos a ganarlo y nos faltó equilibrio."],
    draw: ["Un partidazo, de ida y vuelta. Empate con sabor a poco.", "Pudimos ganarlo; el rival también. Quedó parejo."],
  },
};

export function coachQuote(clubId: string, moment: CoachMoment, salt = ""): string {
  const list = QUOTES[rivalStyleOf(clubId).key][moment];
  return list[hashOf(`${clubId}:${moment}:${salt}`) % list.length];
}
