/**
 * src/lib/backup.ts — Respaldo y restauración del progreso del club.
 * Exporta un archivo JSON con todo lo del club (plantilla, finanzas, mercado,
 * academia, copas, historial...). Al restaurar, los ids del club y del usuario
 * se reemplazan por los de la cuenta actual, así que sirve para pasar el
 * progreso a otro celular o a otra cuenta.
 */
import { backend } from "@/services/backend";

const APP = "gestor-pro-backup";
const VERSION = 1;

export interface BackupFile {
  app: typeof APP;
  version: number;
  exportedAt: string;
  clubId: string;
  ownerUid: string;
  data: {
    club: unknown;
    players: unknown[];
    staff: unknown[];
    market: unknown | null;
    academy: unknown | null;
    staffState: unknown | null;
    scouting: unknown | null;
    dressingRoom: unknown | null;
    fame: unknown | null;
    seasonHistory: unknown | null;
    competitions: unknown | null;
    national: unknown | null;
  };
}

const safe = async <T,>(p: Promise<T>, fallback: T): Promise<T> => {
  try { return await p; } catch { return fallback; }
};

export async function buildBackup(uid: string): Promise<BackupFile> {
  const club = await backend.getClubByOwner(uid);
  if (!club) throw new Error("No hay club para respaldar.");
  const id = club.id;
  const [players, staff, market, academy, staffState, scouting, dressingRoom, fame, seasonHistory, competitions, national] = await Promise.all([
    safe(backend.getPlayers(id), []),
    safe(backend.getStaff(id), []),
    safe(backend.getMarket(id), null),
    safe(backend.getAcademy(id), null),
    safe(backend.getStaffState(id), null),
    safe(backend.getScouting(id), null),
    safe(backend.getDressingRoom(id), null),
    safe(backend.getFame(id), null),
    safe(backend.getSeasonHistory(id), null),
    safe(backend.getCompetitions(id), null),
    safe(backend.getNational(id), null),
  ]);
  return {
    app: APP, version: VERSION, exportedAt: new Date().toISOString(), clubId: id, ownerUid: club.ownerUid,
    data: { club, players, staff, market, academy, staffState, scouting, dressingRoom, fame, seasonHistory, competitions, national },
  };
}

export function backupFileName(club: { name?: string } | null): string {
  const raw = (club?.name ?? "club").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `respaldo-${raw || "club"}-${day}.json`;
}

/** Comprueba que el texto sea un respaldo válido */
export function parseBackup(text: string): BackupFile {
  let obj: unknown;
  try { obj = JSON.parse(text); } catch { throw new Error("El archivo no es un respaldo válido (no se puede leer)."); }
  const b = obj as BackupFile;
  if (!b || b.app !== APP || typeof b.version !== "number" || !b.data || !b.clubId) {
    throw new Error("Este archivo no es un respaldo de Gestor Pro.");
  }
  if (b.version > VERSION) throw new Error("El respaldo es de una versión más nueva del juego.");
  if (!Array.isArray(b.data.players) || !b.data.club) throw new Error("El respaldo está incompleto.");
  return b;
}

/** Restaura el respaldo en la cuenta actual (reemplaza el club actual) */
export async function restoreBackup(uid: string, file: BackupFile): Promise<void> {
  const cur = await backend.getClubByOwner(uid);
  if (!cur) throw new Error("Primero crea un club en esta cuenta y luego restaura.");

  // Cambia todos los ids del club/usuario viejos por los de esta cuenta
  let text = JSON.stringify(file.data);
  if (file.clubId !== cur.id) text = text.split(file.clubId).join(cur.id);
  if (file.ownerUid && file.ownerUid !== uid) text = text.split(file.ownerUid).join(uid);
  const d = JSON.parse(text) as BackupFile["data"];

  const club = { ...(d.club as Record<string, unknown>), id: cur.id, ownerUid: uid, updatedAt: Date.now() } as unknown as Parameters<typeof backend.saveClub>[0];
  await backend.saveClub(club);

  const oldPlayers = await safe(backend.getPlayers(cur.id), []);
  const newPlayers = (d.players as Parameters<typeof backend.savePlayersBatch>[0]).map((p) => ({ ...p, clubId: cur.id }));
  const keep = new Set(newPlayers.map((p) => p.id));
  await backend.replaceSquad(cur.id, newPlayers, oldPlayers.filter((p) => !keep.has(p.id)).map((p) => p.id));

  const oldStaff = await safe(backend.getStaff(cur.id), []);
  for (const s of oldStaff) await safe(backend.removeStaff(s.id), undefined);
  for (const s of d.staff as Parameters<typeof backend.addStaff>[1][]) await safe(backend.addStaff(cur.id, s), undefined);

  const put = async <T,>(v: unknown, fn: (x: T) => Promise<void>) => { if (v) await safe(fn(v as T), undefined); };
  await put(d.market, backend.saveMarket);
  await put(d.academy, backend.saveAcademy);
  await put(d.staffState, backend.saveStaffState);
  await put(d.scouting, backend.saveScouting);
  await put(d.dressingRoom, backend.saveDressingRoom);
  await put(d.fame, backend.saveFame);
  await put(d.seasonHistory, backend.saveSeasonHistory);
  await put(d.competitions, backend.saveCompetitions);
  await put(d.national, backend.saveNational);
}
