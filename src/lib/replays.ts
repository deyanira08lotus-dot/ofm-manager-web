/**
 * src/lib/replays.ts — Partidos oficiales que se jugaron solos mientras no
 * estabas y cuya repetición aún no has visto.
 */
const KEY = "gp_unseen_replays";

function read(): string[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]; } catch { return []; }
}
function write(list: string[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(-10))); } catch { /* sin storage */ }
  try { window.dispatchEvent(new Event("gp:replays")); } catch { /* sin window */ }
}

export function addUnseenReplay(matchId: string) {
  const l = read();
  if (!l.includes(matchId)) write([...l, matchId]);
}
export function removeUnseenReplay(matchId: string) {
  write(read().filter((x) => x !== matchId));
}
export function unseenReplays(): string[] {
  return read();
}
