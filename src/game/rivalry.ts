/**
 * src/game/rivalry.ts — Derbis: cada club tiene un rival histórico fijo dentro de su liga.
 * El emparejamiento es simétrico: si A es rival de B, B es rival de A.
 */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function derbyRivalId(clubId: string, memberIds: string[]): string | null {
  const ids = Array.from(new Set([...memberIds, clubId])).sort((a, b) => hash(a) - hash(b) || a.localeCompare(b));
  const i = ids.indexOf(clubId);
  if (i < 0) return null;
  const j = i % 2 === 0 ? i + 1 : i - 1;
  return ids[j] ?? null;
}

export const DERBY_GATE_BONUS = 18;   // sube la "fuerza del rival" que usa la taquilla
export const DERBY_SWING = 1.5;       // multiplica el efecto del resultado en afición y directiva
