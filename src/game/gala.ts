/**
 * src/game/gala.ts — Gala de premios de fin de temporada (con las estadísticas de tu plantilla).
 */
import type { Club, Gala, GalaAward, Player } from "@/types";
import { POSITION_MAP } from "./data/traits";

const score = (p: Player) => p.stats.avgRating * Math.sqrt(Math.max(0, p.stats.apps));

export function buildGala(players: Player[], club: Club, info: { season: string; position: number; points: number }): Gala {
  const awards: GalaAward[] = [];
  const played = players.filter((p) => p.stats.apps >= 3);

  const best = [...played].sort((a, b) => score(b) - score(a))[0];
  if (best) awards.push({ id: "best", icon: "🏆", title: "Jugador de la temporada", winner: best.name, playerId: best.id, detail: `Nota media ${best.stats.avgRating.toFixed(2)} en ${best.stats.apps} partidos.` });

  const scorer = [...players].sort((a, b) => b.stats.goals - a.stats.goals)[0];
  if (scorer && scorer.stats.goals > 0) awards.push({ id: "boot", icon: "👟", title: "Bota de Oro", winner: scorer.name, playerId: scorer.id, detail: `${scorer.stats.goals} goles.` });

  const assist = [...players].sort((a, b) => b.stats.assists - a.stats.assists)[0];
  if (assist && assist.stats.assists > 0) awards.push({ id: "assist", icon: "🎯", title: "Máximo asistente", winner: assist.name, playerId: assist.id, detail: `${assist.stats.assists} asistencias.` });

  const gk = [...players].filter((p) => p.position === "GK" && p.stats.apps >= 3).sort((a, b) => b.stats.cleanSheets - a.stats.cleanSheets || b.stats.avgRating - a.stats.avgRating)[0];
  if (gk) awards.push({ id: "glove", icon: "🧤", title: "Guante de Oro", winner: gk.name, playerId: gk.id, detail: `${gk.stats.cleanSheets} porterías a cero.` });

  const young = [...played].filter((p) => p.age <= 21).sort((a, b) => score(b) - score(a))[0];
  if (young) awards.push({ id: "young", icon: "🌱", title: "Joven revelación", winner: young.name, playerId: young.id, detail: `${young.age} años y nota ${young.stats.avgRating.toFixed(2)}.` });

  const fair = [...played].filter((p) => p.stats.minutes >= 600).sort((a, b) => (a.stats.yellow + a.stats.red * 3) - (b.stats.yellow + b.stats.red * 3))[0];
  if (fair) awards.push({ id: "fair", icon: "🤝", title: "Juego limpio", winner: fair.name, playerId: fair.id, detail: `${fair.stats.yellow} amarillas y ${fair.stats.red} rojas en ${fair.stats.minutes} minutos.` });

  const mgr = info.position > 0 && info.position <= 3 ? "Mejor técnico del año" : info.position > 0 && info.position <= 8 ? "Técnico revelación" : "Mención al esfuerzo";
  awards.push({ id: "coach", icon: "🧠", title: mgr, winner: club.managerName, detail: `${info.position || "-"}º puesto con ${info.points} puntos.` });

  const pick = (g: string, n: number) => played
    .filter((p) => POSITION_MAP[p.position].group === g)
    .sort((a, b) => score(b) - score(a))
    .slice(0, n);
  const xi = [...pick("POR", 1), ...pick("DEF", 4), ...pick("MED", 3), ...pick("DEL", 3)]
    .map((p) => ({ playerId: p.id, name: p.name, pos: POSITION_MAP[p.position].short, rating: p.stats.avgRating }));

  return { season: info.season, awards, xi };
}
