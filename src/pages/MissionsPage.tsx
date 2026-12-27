/**
 * src/pages/MissionsPage.tsx — Misiones diarias con premio en dinero.
 */
import { useEffect, useState } from "react";
import { Check, Gift, Target } from "lucide-react";
import { Bar, Button, Card } from "@/components/ui";
import { useGame } from "@/state/GameContext";
import { challengeProgress } from "@/game/challenges";
import { DAY_BONUS, missionProgress } from "@/game/missions";
import { money } from "@/game/format";
import { feedback } from "@/lib/sfx";

export default function MissionsPage() {
  const { club, market, refreshMissions, claimDailyMission, refreshChallenge, claimWeeklyChallenge } = useGame();
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => { void refreshMissions(); void refreshChallenge(); }, [refreshMissions, refreshChallenge, club?.id]);

  if (!club) return null;
  const ms = club.missions;
  const doneCount = ms ? ms.list.filter((m) => m.claimed).length : 0;

  async function claim(id: string) {
    setBusy(id);
    try {
      const res = await claimDailyMission(id);
      if (res.error) setMsg({ text: res.error, ok: false });
      else { feedback.coin(); setMsg({ text: `+${money(res.reward)} a la caja${res.bonus ? ` · ¡Bonus del día +${money(res.bonus)}!` : ""}`, ok: true }); }
    } finally { setBusy(null); }
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-black"><Target size={22} /> Misiones del día</h1>
        <p className="text-sm text-white/45">Se renuevan cada día. Cumple las 3 y llévate un bonus extra de {money(DAY_BONUS)}.</p>
      </header>

      {msg && (
        <p className={`rounded-xl border px-4 py-2.5 text-sm ${msg.ok ? "border-turf-500/40 bg-turf-500/10 text-turf-300" : "border-rose-500/30 bg-rose-500/10 text-rose-300"}`}>{msg.text}</p>
      )}

      {club.challenge && (() => {
        const c = club.challenge!;
        const prog = challengeProgress(c, club);
        const done = prog >= c.target;
        return (
          <Card className="border-amber-500/30 bg-amber-500/8">
            <p className="text-[10px] font-bold uppercase tracking-widest text-amber-600">🏁 Reto semanal</p>
            <p className="mt-1 font-bold">{c.label}</p>
            <div className="mt-2 flex items-center gap-2">
              <Bar value={(prog / c.target) * 100} className="flex-1" />
              <span className="text-xs tabular-nums text-white/55">{prog}/{c.target}</span>
            </div>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-sm font-black text-emerald-300">+{money(c.reward)}</span>
              {c.claimed ? <span className="text-[11px] text-white/40">✅ Cobrado</span> : (
                <Button size="sm" disabled={!done} onClick={async () => {
                  const r = await claimWeeklyChallenge();
                  if (r.error) setMsg({ text: r.error, ok: false }); else { feedback.coin(); setMsg({ text: `+${money(r.reward)} por el reto semanal`, ok: true }); }
                }}><Gift size={13} /> {done ? "Cobrar" : "En curso"}</Button>
              )}
            </div>
            <p className="mt-2 text-[11px] text-white/40">El reto cambia cada semana y es el mismo para todos los managers.</p>
          </Card>
        );
      })()}

      {!ms ? (
        <p className="text-sm text-white/40">Preparando tus misiones…</p>
      ) : (
        <div className="space-y-3">
          {ms.list.map((m) => {
            const prog = missionProgress(m, club, market);
            const done = prog >= m.target;
            return (
              <Card key={m.id}>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-semibold">{m.label}</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <Bar value={(prog / m.target) * 100} className="max-w-[160px] flex-1" />
                      <span className="text-xs tabular-nums text-white/50">{prog}/{m.target}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-black text-emerald-300">+{money(m.reward)}</p>
                    {m.claimed ? (
                      <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-white/40"><Check size={12} /> Cobrada</span>
                    ) : (
                      <Button size="sm" className="mt-1" disabled={!done || busy === m.id} onClick={() => claim(m.id)}>
                        <Gift size={13} /> {done ? "Cobrar" : "En curso"}
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
          <p className="text-center text-xs text-white/35">
            {doneCount}/{ms.list.length} cobradas hoy{ms.bonusClaimed ? " · bonus del día cobrado ✓" : ""}
          </p>
        </div>
      )}

      <p className="text-[11px] text-white/30">
        Los partidos y goles cuentan desde que se crea la misión. Las operaciones de mercado cuentan fichajes y ventas hechas hoy.
      </p>
    </div>
  );
}
