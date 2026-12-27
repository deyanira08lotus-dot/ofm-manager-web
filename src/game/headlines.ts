/**
 * src/game/headlines.ts — Titulares de "El Diario": historias sobre tu club y la liga
 * generadas con tus datos reales. Cambian con el día para que la portada no se repita.
 */
import type { Club, Player } from "@/types";
import type { MatchResult } from "./match";
import { Rng } from "./rng";
import { gameNow } from "./time";
import { worldMember, type WorldLeague } from "./multiplayer";
import { coachNameOf, coachQuote, rivalStyleOf } from "./rivals";
import { roundScorers } from "./roundReport";
import { nextWorldFixture } from "./multiplayer";

export interface Story {
  id: string;
  icon: string;
  kicker: string;
  title: string;
  body: string;
  /** Rumor abierto: se puede desmentir o escuchar */
  rumorId?: string;
}

export function buildStories(club: Club, players: Player[], matches: MatchResult[], world: WorldLeague | null): Story[] {
  const day = Math.floor(gameNow().getTime() / (86400000 * 3));
  const rng = new Rng(`diario:${club.id}:${day}`);
  const out: Story[] = [];

  // 1. Último partido
  const last = matches[0];
  if (last) {
    const me = last.userSide === "home" ? last.home : last.away;
    const th = last.userSide === "home" ? last.away : last.home;
    const win = me.goals > th.goals, draw = me.goals === th.goals;
    const scorer = last.events.filter((e) => e.type === "goal" && e.side === (last.userSide ?? "home") && e.playerName).map((e) => e.playerName)[0];
    const titles = win
      ? [`${club.name} se impone ${me.goals}-${th.goals} al ${th.name}`, `Victoria de ${club.name}: ${th.name} se va con las manos vacías`, `${club.shortName} no da opción al ${th.name}`]
      : draw
      ? [`Reparto de puntos entre ${club.name} y ${th.name} (${me.goals}-${th.goals})`, `Empate sin ganador: ${club.shortName} ${me.goals}-${th.goals} ${th.short}`]
      : [`${club.name} cae ${me.goals}-${th.goals} ante el ${th.name}`, `Golpe para ${club.name}: derrota frente al ${th.name}`];
    out.push({
      id: "last", icon: win ? "🏆" : draw ? "🤝" : "😔", kicker: "Última fecha", title: rng.pick(titles),
      body: `${scorer ? `${scorer} fue protagonista. ` : ""}${last.motm ? `La figura del partido: ${last.motm.name} (${last.motm.rating}). ` : ""}Posesión ${last.home.stats.possession}%-${last.away.stats.possession}%.`,
    });
  }

  // 2. Tabla
  if (world && world.status === "en_juego") {
    const rows = Object.values(world.table).sort((a, b) => b.points - a.points || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
    const pos = rows.findIndex((r) => r.clubId === club.id) + 1;
    const leader = rows[0];
    if (leader && pos > 0 && leader.played > 0) {
      const lname = worldMember(world, leader.clubId)?.name ?? "El líder";
      out.push(pos === 1
        ? { id: "table", icon: "👑", kicker: "Clasificación", title: `${club.name} manda en la tabla`, body: `Lidera con ${leader.points} puntos tras ${leader.played} jornadas. La presión ahora es defender la cima.` }
        : { id: "table", icon: "📊", kicker: "Clasificación", title: `${lname} lidera; ${club.shortName} es ${pos}º`, body: `Te separan ${leader.points - (world.table[club.id]?.points ?? 0)} puntos de la cima, con ${world.fixtures.filter((f) => !f.played).length} partidos por jugarse en la liga.` });
    }
    // Goleador de la última jornada
    const rd = world.round - 1;
    if (rd >= 1) {
      const top = roundScorers(world, rd, matches.find((m) => m.leagueId === world.id && m.round === rd) ?? null, club.id)[0];
      if (top) out.push({ id: "scorer", icon: "⚽", kicker: "Radar de la liga", title: `${top.name} brilla en la jornada ${rd}`, body: `El delantero del ${top.club} firmó ${top.goals} gol${top.goals === 1 ? "" : "es"} y se lleva los focos de la liga.` });
    }
  }

  // 2b. Jugador del mes (últimos 30 días de juego), por goles y figuras del partido
  {
    const since = gameNow().getTime() - 30 * 86400000;
    const pts: Record<string, { g: number; m: number }> = {};
    for (const m of matches) {
      if (!m.userSide || Date.parse(m.date) < since) continue;
      for (const e of m.events) if (e.type === "goal" && e.side === m.userSide && e.playerName) (pts[e.playerName] ??= { g: 0, m: 0 }).g++;
      if (m.motm && m.motm.side === m.userSide) (pts[m.motm.name] ??= { g: 0, m: 0 }).m++;
    }
    const best = Object.entries(pts).sort((a, b) => (b[1].g * 3 + b[1].m * 2) - (a[1].g * 3 + a[1].m * 2))[0];
    if (best && best[1].g * 3 + best[1].m * 2 >= 4) {
      out.push({ id: "potm", icon: "🏅", kicker: "Jugador del mes", title: `${best[0]} es el jugador del mes en ${club.shortName}`, body: `${best[1].g} gol${best[1].g === 1 ? "" : "es"} y ${best[1].m} vez${best[1].m === 1 ? "" : "es"} figura del partido en los últimos 30 días de juego.` });
    }
  }

  // 2c. Cumpleaños (últimos 6 días de juego)
  {
    const now = gameNow();
    const bd = players.filter((p) => {
      const b = new Date(p.birthDate);
      const thisYear = new Date(Date.UTC(now.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()));
      const diff = (now.getTime() - thisYear.getTime()) / 86400000;
      return diff >= 0 && diff < 6;
    });
    for (const p of bd.slice(0, 2)) {
      const n = p.age;
      const special = n === 18 ? "¡Mayoría de edad!" : n === 21 ? "Cumple 21: la edad de la madurez." : n === 30 ? "¡Llega a los 30!" : n >= 35 ? "Sigue en forma a su edad." : "Celebra con el vestuario.";
      out.push({ id: `bd_${p.id}`, icon: "🎂", kicker: "Cumpleaños", title: `${p.name} cumple ${n} años`, body: `${special} El club lo felicita.` });
    }
  }

  // 3. Jugador en forma
  const hot = [...players].filter((p) => p.status === "active").sort((a, b) => b.form - a.form)[0];
  if (hot && hot.form >= 70) {
    out.push({ id: "hot", icon: "🔥", kicker: "En racha", title: `${hot.name} vive su mejor momento`, body: `Con una forma de ${Math.round(hot.form)}, el ${hot.position} es el jugador más en forma de tu plantilla. Los técnicos rivales ya lo tienen marcado.` });
  }

  // 4. Lesionados
  const hurt = players.filter((p) => p.injury && p.injury.daysOut > 0).sort((a, b) => b.overall - a.overall);
  if (hurt.length) {
    out.push({ id: "hurt", icon: "🚑", kicker: "Parte médico", title: hurt.length === 1 ? `${hurt[0].name} cae lesionado` : `${hurt.length} bajas en ${club.name}`, body: `${hurt.slice(0, 3).map((p) => `${p.name} (${p.injury!.name})`).join(", ")}. El cuerpo técnico estudia cómo cubrir los huecos.` });
  }

  // 5. Rumores abiertos
  for (const r of (club.board.rumors ?? []).filter((x) => x.status === "abierto")) {
    out.push({ id: `rum_${r.id}`, icon: "📰", kicker: "Rumor", title: `El ${r.suitor} quiere a ${r.playerName}`, body: `Según la prensa, estarían dispuestos a pagar unos ${Math.round(r.offer / 1000).toLocaleString("es-ES")}.000 €. Puedes desmentirlo o escuchar la oferta.`, rumorId: r.id });
  }

  // 6. Próximo rival
  if (world) {
    const fx = nextWorldFixture(world, club.id);
    const rv = fx ? worldMember(world, fx.homeId === club.id ? fx.awayId : fx.homeId) : null;
    if (rv) {
      const st = rivalStyleOf(rv.id);
      out.push({ id: "next", icon: st.icon, kicker: "Próximo rival", title: `${rv.name}: ${st.label.toLowerCase()}`, body: `${coachNameOf(rv.id)} avisa: «${coachQuote(rv.id, "pre", fx!.id)}»` });
    }
  }

  // 7. Contratos
  const exp = players.filter((p) => (Date.parse(p.contract.expires) - gameNow().getTime()) / 86400000 <= 90).sort((a, b) => b.overall - a.overall)[0];
  if (exp) out.push({ id: "contract", icon: "📝", kicker: "Mercado", title: `El futuro de ${exp.name}, en el aire`, body: "Su contrato está por terminar y varios clubes siguen la situación de cerca. Renovar a tiempo evita perderlo gratis." });

  return out;
}
