/**
 * src/pages/TournamentPage.tsx — torneos de eliminación directa entre managers reales.
 * Cada partido del cuadro es un amistoso en vivo normal; el resultado lo registra el anfitrión.
 */
import { useEffect, useState } from "react";
import { Crown, RefreshCw, Swords, Trophy, Users } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { useGame } from "@/state/GameContext";
import { cupBracket, type ManagerCup } from "@/game/multiplayer";
import { navigate } from "@/lib/router";

const ROUND_NAMES: Record<number, string[]> = {
  2: ["Final"],
  3: ["Semifinales", "Final"],
};

function roundLabel(total: number, r: number): string {
  if (total === 2) return r === 1 ? "Semifinales" : "Final";
  if (total === 3) return ["Cuartos de final", "Semifinales", "Final"][r - 1] ?? `Ronda ${r}`;
  return ROUND_NAMES[total]?.[r - 1] ?? `Ronda ${r}`;
}

export default function TournamentPage() {
  const {
    user, club, managerCups, loadManagerCups, createManagerCup, joinManagerCup, startManagerCup,
    challengesIn, challengesOut, sendFriendlyChallenge, refreshChallenges,
  } = useGame();
  const [name, setName] = useState("");
  const [size, setSize] = useState<4 | 8>(4);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadManagerCups().catch(() => {});
    const t = window.setInterval(() => { loadManagerCups().catch(() => {}); }, 20000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!club || !user) return <EmptyState icon={<Trophy />} title="Sin club" text="Crea tu club para jugar torneos." />;

  async function act(fn: () => Promise<string | null>, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      const err = await fn();
      setMsg(err ? { text: err, ok: false } : { text: ok, ok: true });
    } catch (e) {
      setMsg({ text: "Error: " + (e instanceof Error ? e.message : String(e)), ok: false });
    } finally { setBusy(false); }
  }

  const nameOf = (cup: ManagerCup, uid: string | null) => {
    if (!uid) return "Por definir";
    const p = cup.players.find((x) => x.uid === uid);
    return p ? `${p.clubName} (${p.manager})` : "—";
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-black">Torneos de managers</h1>
        <p className="text-sm text-white/45">
          Copas de eliminación directa entre managers reales. Cada partido es un amistoso en vivo con prórroga y penales.
        </p>
      </header>

      {msg && <p className={`rounded-lg px-3 py-2 text-xs ${msg.ok ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/10 text-rose-300"}`}>{msg.text}</p>}

      <Card title="Crear un torneo" subtitle="Tú entras automáticamente; invita a tus amigos a inscribirse">
        <div className="space-y-3">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Nombre del torneo"
                 className="w-full rounded-xl border border-white/10 bg-ink-900/60 px-3 py-2 text-sm outline-none focus:border-turf-500/60" />
          <div className="flex gap-2">
            {([4, 8] as const).map((n) => (
              <button key={n} onClick={() => setSize(n)}
                      className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold transition ${size === n ? "border-turf-500/60 bg-turf-500/10" : "border-white/10 hover:bg-white/5"}`}>
                {n} managers
              </button>
            ))}
          </div>
          <Button disabled={busy} onClick={() => act(async () => { const e = await createManagerCup(name, size); if (!e) setName(""); return e; }, "Torneo creado.")}>
            <Swords size={15} /> Crear torneo
          </Button>
        </div>
      </Card>

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Torneos</h2>
        <Button size="sm" variant="ghost" onClick={() => { loadManagerCups().catch(() => {}); refreshChallenges().catch(() => {}); }}>
          <RefreshCw size={13} /> Actualizar
        </Button>
      </div>

      {managerCups.length === 0 && (
        <EmptyState icon={<Trophy />} title="Todavía no hay torneos" text="Crea el primero y pásale el nombre a tus amigos." />
      )}

      {managerCups.map((cup) => {
        const joined = cup.playerUids.includes(user.uid);
        const full = cup.players.length >= cup.size;
        const rounds = cupBracket(cup);
        return (
          <Card key={cup.id} title={<span className="flex items-center gap-2"><Trophy size={15} /> {cup.name}</span>}
                subtitle={`${cup.size} managers · ${cup.status === "inscripcion" ? "Inscripción abierta" : cup.status === "en_juego" ? "En juego" : "Finalizado"}`}>
            <div className="space-y-3">
              {cup.status === "inscripcion" && (
                <>
                  <p className="flex items-center gap-1.5 text-xs text-white/50"><Users size={13} /> {cup.players.length}/{cup.size} inscritos</p>
                  <div className="space-y-1">
                    {cup.players.map((p) => (
                      <p key={p.uid} className="rounded-lg bg-white/5 px-3 py-1.5 text-sm">{p.clubName} <span className="text-white/40">· {p.manager}</span></p>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!joined && !full && <Button disabled={busy} onClick={() => act(() => joinManagerCup(cup.id), "¡Inscrito!")}>Inscribirme</Button>}
                    {joined && full && <Button disabled={busy} onClick={() => act(() => startManagerCup(cup.id), "¡Torneo en marcha!")}>Empezar torneo</Button>}
                    {joined && !full && <Badge>Esperando a {cup.size - cup.players.length} más</Badge>}
                  </div>
                </>
              )}

              {cup.status !== "inscripcion" && rounds.map((matches, ri) => (
                <div key={ri} className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-white/40">{roundLabel(rounds.length, ri + 1)}</p>
                  {matches.map((m) => {
                    const mineA = m.a === user.uid;
                    const mineB = m.b === user.uid;
                    const ready = !!m.a && !!m.b && !m.result;
                    const sent = challengesOut.find((c) => c.cupId === cup.id && c.cupMatchId === m.id && c.status !== "rechazada" && c.status !== "jugada");
                    const incoming = challengesIn.find((c) => c.cupId === cup.id && c.cupMatchId === m.id && c.status !== "rechazada" && c.status !== "jugada");
                    return (
                      <div key={m.id} className="rounded-xl border border-white/8 bg-ink-900/50 p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className={m.result?.winnerUid === m.a ? "font-bold text-emerald-300" : ""}>{nameOf(cup, m.a)}</span>
                          <span className="text-white/30">vs</span>
                          <span className={`text-right ${m.result?.winnerUid === m.b ? "font-bold text-emerald-300" : ""}`}>{nameOf(cup, m.b)}</span>
                        </div>
                        {m.result && (
                          <p className="mt-1 text-center text-[11px] text-white/45">
                            Resultado {m.result.homeGoals}–{m.result.awayGoals} · avanza {nameOf(cup, m.result.winnerUid)}
                          </p>
                        )}
                        {ready && (mineA || mineB) && (
                          <div className="mt-2">
                            {mineA && !sent && (
                              <Button size="sm" disabled={busy} onClick={() => act(async () => {
                                const rival = cup.players.find((p) => p.uid === m.b)!;
                                const e = await sendFriendlyChallenge({ clubId: rival.clubId, clubName: rival.clubName, uid: rival.uid }, true, { cupId: cup.id, matchId: m.id });
                                if (!e) navigate("/calendario");
                                return e;
                              }, "Desafío enviado: sigue en Calendario.")}>
                                <Swords size={13} /> Desafiar a {cup.players.find((p) => p.uid === m.b)?.clubName}
                              </Button>
                            )}
                            {mineA && sent && (
                              <Button size="sm" variant="outline" onClick={() => navigate("/calendario")}>Desafío enviado · ir a Calendario</Button>
                            )}
                            {mineB && (incoming
                              ? <Button size="sm" onClick={() => navigate("/calendario")}>Tienes un desafío del torneo · responder</Button>
                              : <p className="text-[11px] text-white/45">Espera el desafío de {cup.players.find((p) => p.uid === m.a)?.clubName}.</p>)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}

              {cup.status === "finalizada" && cup.championUid && (
                <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
                  <Crown className="text-amber-400" />
                  <div>
                    <p className="text-sm font-black text-amber-300">¡Campeón: {nameOf(cup, cup.championUid)}!</p>
                    {cup.championUid === user.uid && <p className="text-xs text-white/50">Ganaste el torneo. 🏆</p>}
                  </div>
                </div>
              )}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
