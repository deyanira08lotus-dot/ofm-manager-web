/**
 * src/game/goals.ts — Objetivos medibles de la directiva por temporada.
 */
import type { BoardGoal, BoardGoals, Club } from "@/types";

export function ensureGoals(club: Club, hasDerby: boolean): Club {
  if (club.board.goals && club.board.goals.season === club.seasonId) return club;
  const rep = club.reputation;
  const list: BoardGoal[] = [
    { id: "g_wins", kind: "wins", label: "Ganar partidos de liga", target: Math.round(5 + rep * 0.09), progress: 0, done: false, rewardConf: 5, bonus: 150000 },
    { id: "g_goals", kind: "goals", label: "Marcar goles", target: Math.round(14 + rep * 0.3), progress: 0, done: false, rewardConf: 4, bonus: 100000 },
    { id: "g_unb", kind: "unbeaten", label: "Racha sin perder", target: 4, progress: 0, done: false, rewardConf: 5, bonus: 120000 },
    {
      id: "g_cash", kind: "cash", label: "Aumentar la caja del club",
      target: Math.max(250000, Math.round((Math.max(0, club.finances.balance) * 0.05) / 50000) * 50000),
      progress: 0, base: club.finances.balance, done: false, rewardConf: 4, bonus: 80000,
    },
  ];
  if (hasDerby) list.push({ id: "g_derby", kind: "derby", label: "Ganar el derbi", target: 1, progress: 0, done: false, rewardConf: 8, bonus: 200000 });
  const next: Club = JSON.parse(JSON.stringify(club));
  next.board.goals = { season: club.seasonId, list };
  return next;
}

export function goalsAfterMatch(
  club: Club,
  m: { result: "win" | "draw" | "loss"; gf: number; ga: number; derby: boolean; now: string }
): { club: Club; completed: BoardGoal[] } {
  if (!club.board.goals) return { club, completed: [] };
  const next: Club = JSON.parse(JSON.stringify(club));
  const goals = next.board.goals as BoardGoals;
  const completed: BoardGoal[] = [];
  for (const g of goals.list) {
    if (g.done) continue;
    if (g.kind === "wins" && m.result === "win") g.progress += 1;
    if (g.kind === "goals") g.progress += m.gf;
    if (g.kind === "unbeaten") g.progress = m.result === "loss" ? 0 : g.progress + 1;
    if (g.kind === "derby" && m.derby && m.result === "win") g.progress = 1;
    if (g.kind === "cash") g.progress = Math.max(0, Math.round(next.finances.balance - (g.base ?? 0)));
    if (g.progress >= g.target) {
      g.done = true;
      completed.push({ ...g });
      next.board.confidence = Math.min(100, next.board.confidence + g.rewardConf);
      next.finances.balance += g.bonus;
      // El bonus no cuenta como "caja ganada" para la meta de caja
      for (const o of goals.list) if (o.kind === "cash") o.base = (o.base ?? 0) + g.bonus;
      next.finances.ledger = [
        { date: m.now, concept: `Bonus de la directiva: ${g.label}`, amount: g.bonus, type: "in" as const },
        ...next.finances.ledger,
      ].slice(0, 40);
    }
  }
  return { club: next, completed };
}

/** Al cerrar la temporada: las metas incumplidas restan confianza */
export function settleGoals(prev: BoardGoals | undefined, club: Club): { club: Club; met: number; failed: BoardGoal[] } {
  if (!prev) return { club, met: 0, failed: [] };
  const failed = prev.list.filter((g) => !g.done);
  const met = prev.list.length - failed.length;
  const next: Club = JSON.parse(JSON.stringify(club));
  next.board.confidence = Math.max(0, Math.min(100, next.board.confidence - failed.length * 3));
  delete next.board.goals;
  return { club: next, met, failed };
}
