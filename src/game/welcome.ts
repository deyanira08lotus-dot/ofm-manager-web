/**
 * src/game/welcome.ts — Misiones de bienvenida para clubes nuevos (primeras dos semanas).
 * Cada paso completado da un premio único.
 */
import type { Club } from "@/types";
import { gameNow } from "./time";

export interface WelcomeStep { id: string; icon: string; label: string; hint: string; reward: number; route: string }

export const WELCOME_STEPS: WelcomeStep[] = [
  { id: "tour", icon: "🎓", label: "Termina el tutorial", hint: "Ajustes → Ver tutorial", reward: 50_000, route: "/ajustes" },
  { id: "match", icon: "⚽", label: "Juega tu primer partido", hint: "Liga y partidos", reward: 150_000, route: "/liga" },
  { id: "daily", icon: "🎯", label: "Cobra una misión del día", hint: "Misiones del día", reward: 100_000, route: "/misiones" },
  { id: "talk", icon: "💬", label: "Habla con un jugador", hint: "Vestuario", reward: 75_000, route: "/vestuario" },
  { id: "scout", icon: "🔭", label: "Envía a un ojeador", hint: "Análisis y ojeo", reward: 100_000, route: "/scouting" },
  { id: "market", icon: "🛒", label: "Haz un fichaje o una venta", hint: "Mercado", reward: 150_000, route: "/mercado" },
  { id: "install", icon: "📲", label: "Instala la app en tu celular", hint: "Ajustes → Instalar como app", reward: 100_000, route: "/ajustes" },
];

export function isNewClub(club: Club): boolean {
  return Date.now() - club.createdAt < 14 * 86400000;
}

export function welcomeVisible(club: Club): boolean {
  const w = club.welcome;
  if (w?.dismissed) return false;
  if ((w?.claimed.length ?? 0) >= WELCOME_STEPS.length) return false;
  return isNewClub(club) || (w?.claimed.length ?? 0) > 0;
}

export function claimWelcomeStep(club: Club, id: string): { club: Club; reward: number; error?: string } {
  const step = WELCOME_STEPS.find((s) => s.id === id);
  if (!step) return { club, reward: 0, error: "Paso no encontrado." };
  const claimed = club.welcome?.claimed ?? [];
  if (claimed.includes(id)) return { club, reward: 0, error: "Ya cobraste este premio." };
  const next: Club = JSON.parse(JSON.stringify(club));
  next.welcome = { ...(club.welcome ?? { claimed: [] }), claimed: [...claimed, id] };
  next.finances.balance += step.reward;
  next.finances.ledger = [
    { date: gameNow().toISOString(), concept: `Bienvenida: ${step.label}`, amount: step.reward, type: "in" as const },
    ...next.finances.ledger,
  ].slice(0, 40);
  next.updatedAt = Date.now();
  return { club: next, reward: step.reward };
}
