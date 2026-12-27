/**
 * src/game/roundReport.ts — Resumen de una jornada de la Liga Mundial y
 * once ideal. Los partidos de los demás son los de quickSim con goleadores
 * deterministas (los mismos que ves como espectador).
 */
import { Rng } from "./rng";
import { buildAiTeam } from "./league";
import { spectateGoals } from "./liveRound";
import { worldMember, type WorldLeague } from "./multiplayer";
import { POSITION_MAP } from "./data/traits";
import type { MatchResult } from "./match";

export interface RoundResultLine { id: string; home: string; away: string; hg: number; ag: number; mine: boolean }
export interface RoundScorer { name: string; club: string; goals: number }
export interface TeamOfRoundPlayer { name: string; club: string; position: string; group: string; rating: number; mine: boolean }

export function positionsBefore(world: WorldLeague): Record<string, number> {
  const rows = Object.values(world.table).sort((a, b) => b.points - a.points || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
  return Object.fromEntries(rows.map((r, i) => [r.clubId, i + 1]));
}

export function roundResults(world: WorldLeague, round: number, myFixtureId?: string | null): RoundResultLine[] {
  return world.fixtures.filter((f) => f.round === round && f.played).map((f) => ({
    id: f.id,
    home: worldMember(world, f.homeId)?.name ?? f.homeId,
    away: worldMember(world, f.awayId)?.name ?? f.awayId,
    hg: f.homeGoals ?? 0, ag: f.awayGoals ?? 0,
    mine: f.id === myFixtureId,
  }));
}

/** Goleadores de la jornada (jugadores con más goles) */
export function roundScorers(world: WorldLeague, round: number, myMatch: MatchResult | null, myClubId: string): RoundScorer[] {
  const tally = new Map<string, RoundScorer>();
  const add = (name: string, club: string) => {
    const k = `${name}|${club}`;
    const cur = tally.get(k) ?? { name, club, goals: 0 };
    cur.goals++;
    tally.set(k, cur);
  };
  for (const f of world.fixtures.filter((x) => x.round === round && x.played)) {
    const isMine = f.homeId === myClubId || f.awayId === myClubId;
    if (isMine && myMatch) {
      for (const e of myMatch.events) {
        if (e.type !== "goal" || !e.playerName) continue;
        const club = e.side === "home" ? myMatch.home.name : myMatch.away.name;
        add(e.playerName, club);
      }
      continue;
    }
    const sp = spectateGoals(world, f.id, 90);
    if (!sp) continue;
    for (const g of sp.goals) add(g.scorer, g.side === "home" ? sp.homeName : sp.awayName);
  }
  return [...tally.values()].sort((a, b) => b.goals - a.goals);
}

/** Once ideal (1-4-3-3) de la jornada */
export function teamOfRound(world: WorldLeague, round: number, myMatch: MatchResult | null, myClubId: string): TeamOfRoundPlayer[] {
  const pool: TeamOfRoundPlayer[] = [];
  for (const f of world.fixtures.filter((x) => x.round === round && x.played)) {
    const h = worldMember(world, f.homeId);
    const a = worldMember(world, f.awayId);
    if (!h || !a) continue;
    const isMine = f.homeId === myClubId || f.awayId === myClubId;
    if (isMine && myMatch) {
      for (const side of [myMatch.home, myMatch.away]) {
        for (const l of side.lineup.filter((x) => x.started)) {
          pool.push({ name: l.name, club: side.name, position: l.position, group: POSITION_MAP[l.position]?.group ?? "MED", rating: l.rating, mine: side.isUser });
        }
      }
      continue;
    }
    const sp = spectateGoals(world, f.id, 90);
    const goalsBy = new Map<string, number>();
    sp?.goals.forEach((g) => goalsBy.set(g.scorer, (goalsBy.get(g.scorer) ?? 0) + 1));
    const hg = f.homeGoals ?? 0, ag = f.awayGoals ?? 0;
    for (const [m, goalsAgainst] of [[h, ag], [a, hg]] as const) {
      const squad = buildAiTeam(m, m.country, `${world.id}:${f.id}`).starters;
      for (const p of squad) {
        const grp = POSITION_MAP[p.position]?.group ?? "MED";
        const noise = new Rng(`${f.id}:${p.id}`).next() * 1.3;
        let rating = 5.6 + (p.overall - 60) / 11 + noise + (goalsBy.get(p.name) ?? 0) * 1.0;
        if ((grp === "POR" || grp === "DEF") && goalsAgainst === 0) rating += 0.7;
        pool.push({ name: p.name, club: m.name, position: p.position, group: grp, rating: Math.min(10, Math.round(rating * 10) / 10), mine: m.id === myClubId });
      }
    }
  }
  const take = (grp: string, n: number) => pool.filter((p) => p.group === grp).sort((a, b) => b.rating - a.rating).slice(0, n);
  return [...take("POR", 1), ...take("DEF", 4), ...take("MED", 3), ...take("DEL", 3)];
}
