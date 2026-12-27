/**
 * src/game/liveRound.ts — Marcadores y tabla en vivo de la jornada.
 * Los demás partidos de la jornada se resuelven con quickSim (igual que al
 * confirmar tu partido), así que sus goles se reparten por minuto con la misma
 * semilla: lo que ves en vivo coincide con el resultado final.
 */
import { Rng } from "./rng";
import { quickSim } from "./match";
import { worldMember, type WorldLeague } from "./multiplayer";
import { buildAiTeam, type TableRow } from "./league";

export interface LiveRoundRow {
  id: string;
  homeId: string;
  awayId: string;
  homeName: string;
  awayName: string;
  hg: number;
  ag: number;
  mine: boolean;
  /** Goles totales al final (para saber si ya acabó el partido) */
  done: boolean;
}

function goalMinutes(total: number, seed: string): number[] {
  const rng = new Rng(seed);
  const out: number[] = [];
  for (let i = 0; i < total; i++) out.push(rng.int(1, 90));
  return out.sort((a, b) => a - b);
}

function partial(total: number, seed: string, minute: number): number {
  return goalMinutes(total, seed).filter((m) => m <= minute).length;
}

export interface SpectateGoal { minute: number; side: "home" | "away"; scorer: string; score: [number, number] }

/** Goles de otro partido de la jornada, con goleador, hasta el minuto indicado */
export function spectateGoals(world: WorldLeague, fixtureId: string, minute: number): { goals: SpectateGoal[]; homeName: string; awayName: string; total: [number, number] } | null {
  const f = world.fixtures.find((x) => x.id === fixtureId);
  const h = f && worldMember(world, f.homeId);
  const a = f && worldMember(world, f.awayId);
  if (!f || !h || !a) return null;
  const [thg, tag] = f.played ? [f.homeGoals ?? 0, f.awayGoals ?? 0] : quickSim(h.rating, a.rating, `${world.id}:${f.id}`);
  const hm = goalMinutes(thg, `${world.id}:${f.id}:h`).map((m) => ({ m, side: "home" as const }));
  const am = goalMinutes(tag, `${world.id}:${f.id}:a`).map((m) => ({ m, side: "away" as const }));
  const squads = {
    home: buildAiTeam(h, h.country, `${world.id}:${f.id}`).starters,
    away: buildAiTeam(a, a.country, `${world.id}:${f.id}`).starters,
  };
  const pick = (side: "home" | "away", i: number) => {
    const pool = squads[side].filter((p) => p.position !== "GK");
    const att = pool.filter((p) => ["ST", "LW", "RW", "AM"].includes(p.position));
    const list = [...att, ...att, ...pool];
    return (list[(i * 7 + (side === "home" ? 1 : 3)) % list.length] ?? pool[0])?.name ?? "—";
  };
  const all = [...hm, ...am].sort((x, y) => x.m - y.m);
  let sh = 0, sa = 0, ih = 0, ia = 0;
  const goals: SpectateGoal[] = [];
  for (const g of all) {
    if (g.side === "home") sh++; else sa++;
    const scorer = pick(g.side, g.side === "home" ? ih++ : ia++);
    if (g.m <= minute) goals.push({ minute: g.m, side: g.side, scorer, score: [sh, sa] });
  }
  return { goals, homeName: h.name, awayName: a.name, total: [thg, tag] };
}

export function liveRoundScores(
  world: WorldLeague, round: number, myFixtureId: string, minute: number, mine: { hg: number; ag: number }
): LiveRoundRow[] {
  const out: LiveRoundRow[] = [];
  for (const f of world.fixtures.filter((x) => x.round === round)) {
    const h = worldMember(world, f.homeId);
    const a = worldMember(world, f.awayId);
    if (!h || !a) continue;
    if (f.id === myFixtureId) {
      out.push({ id: f.id, homeId: f.homeId, awayId: f.awayId, homeName: h.name, awayName: a.name, hg: mine.hg, ag: mine.ag, mine: true, done: minute >= 90 });
      continue;
    }
    if (f.played) {
      out.push({ id: f.id, homeId: f.homeId, awayId: f.awayId, homeName: h.name, awayName: a.name, hg: f.homeGoals ?? 0, ag: f.awayGoals ?? 0, mine: false, done: true });
      continue;
    }
    const [thg, tag] = quickSim(h.rating, a.rating, `${world.id}:${f.id}`);
    out.push({
      id: f.id, homeId: f.homeId, awayId: f.awayId, homeName: h.name, awayName: a.name,
      hg: partial(thg, `${world.id}:${f.id}:h`, minute), ag: partial(tag, `${world.id}:${f.id}:a`, minute),
      mine: false, done: minute >= 90,
    });
  }
  return out;
}

/** Tabla provisional: la clasificación actual + los marcadores de la jornada tal como van */
export function liveTable(world: WorldLeague, rows: LiveRoundRow[]): (TableRow & { name: string })[] {
  const t: Record<string, TableRow> = JSON.parse(JSON.stringify(world.table));
  const get = (id: string): TableRow => t[id] ?? (t[id] = { clubId: id, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0, form: [] });
  for (const r of rows) {
    if (world.fixtures.find((f) => f.id === r.id)?.played) continue; // ya contado en la tabla
    const h = get(r.homeId), a = get(r.awayId);
    h.played++; a.played++;
    h.gf += r.hg; h.ga += r.ag; a.gf += r.ag; a.ga += r.hg;
    if (r.hg > r.ag) { h.won++; a.lost++; h.points += 3; }
    else if (r.hg < r.ag) { a.won++; h.lost++; a.points += 3; }
    else { h.drawn++; a.drawn++; h.points++; a.points++; }
  }
  return Object.values(t)
    .map((r) => ({ ...r, name: worldMember(world, r.clubId)?.name ?? r.clubId }))
    .sort((x, y) => y.points - x.points || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf);
}

export interface RoundLiveRow {
  id: string;
  homeName: string;
  awayName: string;
  hg: number;
  ag: number;
  humans: boolean;
}

/** Jornada que se está jugando ahora (o acaba de terminar) según el reloj real, con marcadores al minuto actual */
export function currentLiveRound(
  world: WorldLeague, kickoffOf: (iso: string) => number, scheduledMinute: (k: number, now: number) => number, now: number, graceMs = 20 * 60 * 1000, totalMs = 90 * 4000 + 30000
): { round: number; minute: number; kickoff: number; rows: RoundLiveRow[]; over: boolean } | null {
  let best: { round: number; kickoff: number } | null = null;
  for (const f of world.fixtures) {
    const k = kickoffOf(f.date);
    if (k <= now && now < k + totalMs + graceMs && (!best || k > best.kickoff)) best = { round: f.round, kickoff: k };
  }
  if (!best) return null;
  const minute = scheduledMinute(best.kickoff, now);
  const rows: RoundLiveRow[] = [];
  for (const f of world.fixtures.filter((x) => x.round === best!.round)) {
    const h = worldMember(world, f.homeId);
    const a = worldMember(world, f.awayId);
    if (!h || !a) continue;
    const [thg, tag] = f.played ? [f.homeGoals ?? 0, f.awayGoals ?? 0] : quickSim(h.rating, a.rating, `${world.id}:${f.id}`);
    rows.push({
      id: f.id, homeName: h.name, awayName: a.name,
      hg: partial(thg, `${world.id}:${f.id}:h`, minute), ag: partial(tag, `${world.id}:${f.id}:a`, minute),
      humans: !h.isAi || !a.isAi,
    });
  }
  return { round: best.round, minute, kickoff: best.kickoff, rows, over: now >= best.kickoff + totalMs };
}
