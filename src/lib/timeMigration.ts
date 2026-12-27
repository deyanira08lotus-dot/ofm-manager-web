/**
 * src/lib/timeMigration.ts — Paso único del calendario antiguo (3 días de juego por día real, desde 2026-07-01)
 * al TIEMPO REAL de Chile. Conserva club, plantilla, dinero y fama: solo desplaza las fechas guardadas
 * y reinicia la liga y las copas con la fecha real.
 */
import type { Club, Player } from "@/types";
import { backend } from "@/services/backend";
import { gameNow, seasonIdOf } from "@/game/time";
import { createLeague } from "@/game/league";
import { squadStrength } from "@/game/players";
import { createCompetitions } from "@/game/cups";
import { academyPeriod } from "@/game/youth";

const OLD_REAL_EPOCH = Date.parse("2026-01-01T00:00:00.000Z");
const OLD_GAME_EPOCH = Date.parse("2026-07-01T00:00:00.000Z");
const OLD_RATE = 3;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

function deepShift<T>(x: T, delta: number): T {
  if (typeof x === "string") {
    if (ISO.test(x)) {
      const t = Date.parse(x);
      return (Number.isNaN(t) ? x : new Date(t + delta).toISOString()) as unknown as T;
    }
    return x;
  }
  if (Array.isArray(x)) return x.map((v) => deepShift(v, delta)) as unknown as T;
  if (x && typeof x === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) out[k] = deepShift(v, delta);
    return out as T;
  }
  return x;
}

async function safe(fn: () => Promise<unknown>): Promise<void> {
  try { await fn(); } catch { /* un paso fallido no debe bloquear el resto */ }
}

export async function migrateToRealTime(c: Club): Promise<Club> {
  if (c.timeV === 2) return c;
  const nowReal = Date.now();
  const oldNow = OLD_GAME_EPOCH + (nowReal - OLD_REAL_EPOCH) * OLD_RATE;
  const delta = gameNow(nowReal).getTime() - oldNow;
  const sh = <T,>(x: T): T => deepShift(x, delta);

  // Plantilla
  let players: Player[] = [];
  try {
    players = (await backend.getPlayers(c.id)).map((p) => sh(p));
    await backend.savePlayersBatch(players);
  } catch { /* se sigue */ }

  // Club (liga y récord vuelven a cero con el calendario real)
  let club: Club = sh(c);
  club = {
    ...club, timeV: 2, seasonId: seasonIdOf(), updatedAt: Date.now(),
    record: { played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0 }, recent: "",
  };
  await safe(() => backend.saveClub(club));

  await safe(async () => { for (const m of await backend.getStaff(c.id)) await backend.saveStaffMember(c.id, sh(m)); });
  await safe(async () => { for (const n of await backend.getNews(c.id)) await backend.addNews(c.id, sh(n)); });
  await safe(async () => { for (const m of await backend.getMatches(c.id)) await backend.saveMatch(c.id, sh(m)); });
  await safe(async () => { const x = await backend.getMarket(c.id); if (x) await backend.saveMarket({ ...sh(x), updatedAt: Date.now() }); });
  await safe(async () => {
    const x = await backend.getAcademy(c.id);
    if (!x) return;
    const s = sh(x);
    const per = academyPeriod();
    await backend.saveAcademy({ ...s, periodIndex: per, pipeline: s.pipeline?.map((e) => ({ ...e, lastPeriod: per })), updatedAt: Date.now() });
  });
  await safe(async () => { const x = await backend.getScouting(c.id); if (x) await backend.saveScouting(sh(x)); });
  await safe(async () => { const x = await backend.getDressingRoom(c.id); if (x) await backend.saveDressingRoom(sh(x)); });
  await safe(async () => { const x = await backend.getStaffState(c.id); if (x) await backend.saveStaffState(sh(x)); });
  await safe(async () => { const x = await backend.getNational(c.id); if (x) await backend.saveNational(sh(x)); });
  await safe(async () => { const x = await backend.getFame(c.id); if (x) await backend.saveFame(sh(x)); });
  await safe(async () => {
    const x = await backend.getSeasonHistory(c.id);
    if (x) await backend.saveSeasonHistory({ ...sh(x), lastSeasonId: seasonIdOf(), updatedAt: Date.now() });
  });

  // Liga y copas: calendario nuevo con la fecha real
  await safe(async () => { if (players.length) await backend.saveLeague(createLeague(club, players)); });
  await safe(async () => { if (players.length) await backend.saveCompetitions(createCompetitions(club, squadStrength(players))); });

  return club;
}
