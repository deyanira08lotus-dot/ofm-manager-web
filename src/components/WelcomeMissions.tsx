/**
 * src/components/WelcomeMissions.tsx — Lista de misiones de bienvenida con premios (clubes nuevos).
 */
import { useState } from "react";
import { Card } from "@/components/ui";
import { useGame } from "@/state/GameContext";
import { WELCOME_STEPS, welcomeVisible } from "@/game/welcome";
import { money } from "@/game/format";
import { navigate } from "@/lib/router";
import { isStandalone } from "@/lib/pwa";
import { feedback } from "@/lib/sfx";

export function WelcomeMissions() {
  const { club, matches, scouting, dressingRoom, market, claimWelcome, dismissWelcome } = useGame();
  const [msg, setMsg] = useState<string | null>(null);
  if (!club || !welcomeVisible(club)) return null;

  const claimed = club.welcome?.claimed ?? [];
  const done = (id: string): boolean => {
    switch (id) {
      case "tour": try { return !!localStorage.getItem("gp_tour_done_v1"); } catch { return false; }
      case "match": return matches.length >= 1;
      case "daily": return !!club.missions?.list.some((m) => m.claimed);
      case "talk": return (dressingRoom?.chatLog.length ?? 0) >= 1;
      case "scout": return (scouting?.totalMissions ?? 0) >= 1;
      case "market": return (market?.history.length ?? 0) >= 1;
      case "install": return isStandalone();
      default: return false;
    }
  };
  const total = WELCOME_STEPS.reduce((s, x) => s + x.reward, 0);
  const left = WELCOME_STEPS.filter((s) => !claimed.includes(s.id)).reduce((s, x) => s + x.reward, 0);

  return (
    <Card title={`🎁 Misiones de bienvenida · ${claimed.length}/${WELCOME_STEPS.length}`} subtitle={`Quedan ${money(left)} de ${money(total)} en premios`}>
      <div className="space-y-1.5">
        {WELCOME_STEPS.map((s) => {
          const isClaimed = claimed.includes(s.id);
          const ok = done(s.id);
          return (
            <div key={s.id} className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${isClaimed ? "border-white/6 opacity-50" : ok ? "border-turf-500/40 bg-turf-500/10" : "border-white/10"}`}>
              <span className="text-lg">{isClaimed ? "✅" : s.icon}</span>
              <button className="min-w-0 flex-1 text-left" onClick={() => navigate(s.route)}>
                <span className={`block truncate text-sm font-semibold ${isClaimed ? "line-through" : ""}`}>{s.label}</span>
                <span className="block text-[11px] text-white/40">{s.hint} · {money(s.reward)}</span>
              </button>
              {!isClaimed && ok && (
                <button onClick={async () => { const r = await claimWelcome(s.id); if (!r.error) { feedback.coin(); setMsg(`+${money(r.reward)} en caja`); } }}
                        className="shrink-0 rounded-lg bg-turf-500 px-3 py-1.5 text-xs font-bold text-[#fff]">Cobrar</button>
              )}
            </div>
          );
        })}
      </div>
      {msg && <p className="mt-2 text-xs text-turf-300">{msg}</p>}
      <button onClick={() => void dismissWelcome()} className="mt-2 text-[11px] text-white/35 underline">Ocultar esta tarjeta</button>
    </Card>
  );
}
