/**
 * src/game/liveRound.ts — Marcadores y tabla en vivo de la jornada.
 * Los demás partidos de la jornada se resuelven con quickSim (igual que al
 * confirmar tu partido), así que sus goles se reparten por minuto con la misma
 * semilla: lo que ves en vivo coincide con el resultado final.
 */
import { Rng } from "./rng";
import { quickSim } from "./match";
import { worldMember, type WorldLeague } from "./multiplayer";
import type { TableRow } from "./league";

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

function partial(total: number, seed: string, minute: number): number {
  const rng = new Rng(seed);
  let n = 0;
  for (let i = 0; i < total; i++) if (rng.int(1, 90) <= minute) n++;
  return n;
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
