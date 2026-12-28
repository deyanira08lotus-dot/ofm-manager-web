/**
 * src/components/DuelMap.tsx — "Mapa de duelos": quién ganó más carreras, regates y balones por alto.
 */
import { Card } from "@/components/ui";
import type { MatchResult } from "@/game/match";

const KINDS = [
  { key: "pace", icon: "💨", label: "Carreras" },
  { key: "dribble", icon: "🪄", label: "Regates" },
  { key: "aerial", icon: "🗼", label: "Juego aéreo" },
] as const;

export function DuelMapCard({ match }: { match: MatchResult }) {
  const duels = match.duels ?? [];
  if (!duels.length) return null;
  const sum = (side: "home" | "away", k: (typeof KINDS)[number]["key"]) =>
    duels.filter((d) => d.side === side).reduce((a, d) => [a[0] + d[k][0], a[1] + d[k][1]] as [number, number], [0, 0] as [number, number]);
  return (
    <Card title="⚔️ Mapa de duelos" subtitle="Quién ganó las carreras, los regates y los balones por alto">
      <div className="space-y-4">
        {KINDS.map((k) => {
          const h = sum("home", k.key), a = sum("away", k.key);
          const hw = h[0], aw = a[0]; // duelos ganados por cada equipo
          const total = Math.max(1, hw + aw);
          const top = [...duels]
            .filter((d) => d[k.key][0] + d[k.key][1] >= 1)
            .sort((x, y) => y[k.key][0] - x[k.key][0] || x[k.key][1] - y[k.key][1])
            .slice(0, 3);
          if (!top.length) return null;
          return (
            <div key={k.key}>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-bold">{k.icon} {k.label}</span>
                <span className="tabular-nums text-white/50">{match.home.short ?? "Local"} {hw} - {aw} {match.away.short ?? "Visita"}</span>
              </div>
              <div className="flex h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="bg-turf-500" style={{ width: `${(hw / total) * 100}%` }} />
                <div className="bg-sky-400" style={{ width: `${(aw / total) * 100}%` }} />
              </div>
              <div className="mt-1.5 space-y-0.5">
                {top.map((d) => (
                  <p key={d.id} className="flex justify-between text-[11px] text-white/60">
                    <span className="truncate">{d.name}</span>
                    <span className="tabular-nums">{d[k.key][0]} ganados · {d[k.key][1]} perdidos</span>
                  </p>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
