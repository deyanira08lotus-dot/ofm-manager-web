/**
 * src/game/press.ts — La prensa opina después de cada partido oficial.
 * Solo presentación: genera una noticia con la mirada de tres medios.
 * Es determinista por partido (mismo partido, mismo texto).
 */
import type { MatchResult } from "./match";

export type Outcome = "win" | "draw" | "loss";

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const pick = <T,>(l: T[], k: string): T => l[hash(k) % l.length];

function outcomeOf(m: MatchResult): { out: Outcome; gf: number; ga: number } | null {
  if (!m.userSide) return null;
  const us = m.userSide === "home" ? m.home : m.away;
  const them = m.userSide === "home" ? m.away : m.home;
  let out: Outcome = us.goals > them.goals ? "win" : us.goals < them.goals ? "loss" : "draw";
  if (out === "draw" && m.penalties) out = m.penalties.winner === m.userSide ? "win" : "loss";
  return { out, gf: us.goals, ga: them.goals };
}

/** Racha actual (positiva = victorias seguidas, negativa = derrotas seguidas, 0 = sin racha) */
export function streakOf(current: MatchResult, previous: MatchResult[]): number {
  const list = [current, ...previous.filter((p) => p.id !== current.id && !/amistoso/i.test(p.competition))];
  const first = outcomeOf(list[0])?.out;
  if (!first || first === "draw") return 0;
  let n = 0;
  for (const m of list) {
    const o = outcomeOf(m)?.out;
    if (o !== first) break;
    n++;
  }
  return first === "win" ? n : -n;
}

export interface PressStory { title: string; body: string; important: boolean }

export function pressStory(m: MatchResult, previous: MatchResult[], derby = false): PressStory | null {
  const r = outcomeOf(m);
  if (!r || !m.userSide) return null;
  if (/amistoso/i.test(m.competition)) return null;
  const them = m.userSide === "home" ? m.away : m.home;
  const us = m.userSide === "home" ? m.home : m.away;
  const k = m.id;
  const diff = r.gf - r.ga;
  const streak = streakOf(m, previous);

  // Detalles del partido
  const goals = m.events.filter((e) => e.type === "goal" && e.side === m.userSide);
  const byScorer: Record<string, number> = {};
  goals.forEach((g) => { if (g.playerName) byScorer[g.playerName] = (byScorer[g.playerName] ?? 0) + 1; });
  const star = Object.entries(byScorer).sort((a, b) => b[1] - a[1])[0];
  const lastGoal = goals[goals.length - 1];
  const lateWinner = r.out === "win" && diff === 1 && !!lastGoal && lastGoal.minute >= 85 && !m.penalties;
  const reds = m.events.filter((e) => e.type === "card" && /roja|expuls/i.test(e.text));
  const userRed = reds.some((e) => e.side === m.userSide);
  const xgMore = us.stats.shots - them.stats.shots;
  const motm = m.motm?.name;

  // Titular
  let title: string;
  if (star && star[1] >= 3) title = `${star[0]} se corona con un triplete ante el ${them.name}`;
  else if (lateWinner) title = `Sobre la hora: el ${us.name} mata al ${them.name}`;
  else if (r.out === "win" && diff >= 4) title = pick([`Goleada de manual al ${them.name}`, `Paseo triunfal: ${r.gf}-${r.ga}`, `El ${them.name} no vio el balón`], k);
  else if (r.out === "loss" && diff <= -4) title = pick([`Vergüenza: ${r.gf}-${r.ga} ante el ${them.name}`, `Noche negra para el banquillo`, `Desastre sin paliativos`], k);
  else if (streak >= 4) title = `${streak} victorias seguidas: el equipo vuela`;
  else if (streak <= -3) title = `${-streak} derrotas seguidas: crece la presión sobre el técnico`;
  else if (r.out === "win") title = pick([`Triunfo sólido sobre el ${them.name}`, `Tres puntos de peso frente al ${them.name}`, `El ${us.name} gana y convence`], k);
  else if (r.out === "loss") title = pick([`Tropiezo ante el ${them.name}`, `Derrota que escuece`, `El ${them.name} castiga al ${us.name}`], k);
  else title = pick([`Reparto de puntos con el ${them.name}`, `Empate sin brillo frente al ${them.name}`, `Tablas en un partido abierto`], k);

  if (derby) {
    title = r.out === "win" ? `¡Derbi para el ${us.name}! ${r.gf}-${r.ga} al ${them.name}`
      : r.out === "loss" ? `Derbi perdido: el ${them.name} manda en la ciudad (${r.ga}-${r.gf})`
      : `Derbi sin vencedor: ${r.gf}-${r.ga}`;
  }

  // Tres medios
  const sensational = r.out === "win"
    ? pick([`"¡Espectacular! Este equipo ya es candidato a todo."`, `"Una máquina de ganar: nadie los para."`, `"El míster ha encontrado la fórmula."`], k + "a")
    : r.out === "loss"
    ? pick([`"Crisis total: hay que cambiar algo ya."`, `"Un equipo sin alma ni ideas."`, `"El banquillo, en el ojo del huracán."`], k + "a")
    : pick([`"Un empate que sabe a poco… o a mucho, según se mire."`, `"Ni fu ni fa: la grada pedía más."`], k + "a");

  const fans = r.out === "win"
    ? pick([`"Se jugó con el corazón, ¡a seguir así!"`, `"La grada cantó hasta el final."`], k + "b")
    : r.out === "loss"
    ? pick([`"Duele, pero estaremos en la próxima."`, `"Pedimos más actitud, nada más."`], k + "b")
    : pick([`"Punto que suma. Hay que mejorar."`, `"Faltó un poco de suerte."`], k + "b");

  let analyst: string;
  if (userRed) analyst = `"La roja condicionó todo: sin esa expulsión era otro partido."`;
  else if (xgMore >= 6 && r.out !== "win") analyst = `"Mereció más: ${us.stats.shots} remates contra ${them.stats.shots}, pero faltó puntería."`;
  else if (xgMore <= -6 && r.out === "win") analyst = `"Ganó sufriendo: el rival tuvo ${them.stats.shots} remates y el resultado fue generoso."`;
  else if (us.stats.possession >= 60) analyst = `"Dominio claro con ${us.stats.possession}% de posesión."`;
  else if (us.stats.possession <= 40 && r.out === "win") analyst = `"Planteamiento valiente a la contra: cedió la pelota y castigó."`;
  else analyst = `"Partido equilibrado, decidido por detalles."`;

  const mvp = motm ? ` Mejor jugador: ${motm}${star && star[0] === motm ? "" : ""}.` : "";
  const body = `La Prensa Deportiva: ${sensational}\nLa Grada Digital: ${fans}\nEl Analista: ${analyst}${mvp}`;

  return { title, body, important: derby || Math.abs(diff) >= 4 || Math.abs(streak) >= 4 || (star?.[1] ?? 0) >= 3 };
}
