import type { Player } from "@/types";

/** Estado de disponibilidad: suspendido (tarjetas) o lesionado */
export function availability(p: Player): { kind: "suspended" | "injured"; icon: string; short: string; long: string; days: number } | null {
  if (!p.injury || p.injury.daysOut <= 0) return null;
  const susp = p.injury.name.startsWith("Sanción");
  const reason = p.injury.name.replace(/^Sanción\s*/, "").replace(/[()]/g, "");
  return susp
    ? { kind: "suspended", icon: "🟥", short: "Suspendido", long: `Suspendido${reason ? ` por ${reason}` : ""} · no puede jugar`, days: p.injury.daysOut }
    : { kind: "injured", icon: "🩹", short: "Lesionado", long: `${p.injury.name} · no puede jugar`, days: p.injury.daysOut };
}
