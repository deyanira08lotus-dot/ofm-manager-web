/**
 * src/game/rumors.ts — Rumores de mercado: otros clubes preguntan por tus jugadores.
 */
import type { Club, Player, Rumor } from "@/types";
import { Rng } from "./rng";

const A = ["Atlético", "Real", "Sporting", "Unión", "Racing", "Deportivo", "Olímpico", "Nacional", "Estrella", "Provincial"];
const B = ["Norte", "Sur", "Central", "Metropolitano", "Ciudad", "Libertad", "Alianza", "Progreso", "Real", "Juventud"];

export const RUMOR_HOURS = 24;          // vigencia real (≈ 3 días de juego)
const BUCKET_MS = 6 * 3600 * 1000;      // cada 6 h reales puede aparecer un rumor
export const MAX_OPEN = 2;

export function openRumors(club: Club): Rumor[] {
  return (club.board.rumors ?? []).filter((r) => r.status === "abierto");
}

/** Caduca los rumores viejos y puede crear uno nuevo. Devuelve el club actualizado y los rumores nuevos. */
export function tickRumors(club: Club, players: Player[], realNow = Date.now(), gameDate = new Date().toISOString()): { club: Club; created: Rumor[]; changed: boolean } {
  let list: Rumor[] = (club.board.rumors ?? []).map((r) =>
    r.status === "abierto" && Date.parse(r.expiresAt) < realNow ? { ...r, status: "expirado" as const } : r
  );
  let changed = list.some((r, i) => r !== (club.board.rumors ?? [])[i]);
  const created: Rumor[] = [];

  const bucket = Math.floor(realNow / BUCKET_MS);
  const id = `rum_${bucket}`;
  const open = list.filter((r) => r.status === "abierto");
  if (!list.some((r) => r.id === id) && open.length < MAX_OPEN && players.length >= 14) {
    const rng = new Rng(`${club.id}:rumor:${bucket}`);
    if (rng.chance(0.45)) {
      const taken = new Set(open.map((r) => r.playerId));
      const pool = players
        .filter((p) => p.status === "active" && !taken.has(p.id))
        .sort((a, b) => b.value - a.value)
        .slice(0, 8);
      if (pool.length) {
        const p = rng.pick(pool);
        const rumor: Rumor = {
          id, playerId: p.id, playerName: p.name,
          suitor: `${rng.pick(A)} ${rng.pick(B)}`,
          offer: Math.round((p.value * rng.float(1.1, 1.5)) / 5000) * 5000,
          date: gameDate,
          expiresAt: new Date(realNow + RUMOR_HOURS * 3600 * 1000).toISOString(),
          status: "abierto",
        };
        list = [rumor, ...list];
        created.push(rumor);
        changed = true;
      }
    }
  }
  if (!changed) return { club, created, changed: false };
  const next: Club = JSON.parse(JSON.stringify(club));
  next.board.rumors = list.slice(0, 8);
  return { club: next, created, changed: true };
}

export function setRumorStatus(club: Club, rumorId: string, status: Rumor["status"]): Club {
  const next: Club = JSON.parse(JSON.stringify(club));
  next.board.rumors = (next.board.rumors ?? []).map((r) => (r.id === rumorId ? { ...r, status } : r));
  return next;
}
