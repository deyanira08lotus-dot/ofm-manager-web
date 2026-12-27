/**
 * src/pages/PrivateLeaguesPage.tsx — ligas privadas entre amigos.
 * Se entra con un código; cada amistoso en vivo entre dos miembros suma a la tabla.
 */
import { useEffect, useState } from "react";
import { Copy, RefreshCw, Swords, Users } from "lucide-react";
import { Button, Card, EmptyState } from "@/components/ui";
import { useGame } from "@/state/GameContext";
import { privateTable } from "@/game/multiplayer";
import { navigate } from "@/lib/router";

export default function PrivateLeaguesPage() {
  const { user, club, privateLeagues, loadPrivateLeagues, createPrivateLeague, joinPrivateLeague, sendFriendlyChallenge } = useGame();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadPrivateLeagues().catch(() => {});
    const t = window.setInterval(() => { loadPrivateLeagues().catch(() => {}); }, 30000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!club || !user) return <EmptyState icon={<Users />} title="Sin club" text="Crea tu club para jugar ligas privadas." />;

  async function act(fn: () => Promise<string | null>, ok: string) {
    setBusy(true); setMsg(null);
    try {
      const e = await fn();
      setMsg(e ? { text: e, ok: false } : { text: ok, ok: true });
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-black">Ligas con amigos</h1>
        <p className="text-sm text-white/45">
          Crea una liga privada y pásales el código. Cada amistoso en vivo entre dos miembros suma a la tabla (3 puntos por victoria).
        </p>
      </header>

      {msg && <p className={`rounded-lg px-3 py-2 text-xs ${msg.ok ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/10 text-rose-300"}`}>{msg.text}</p>}

      <Card title="Crear una liga" subtitle="Tú entras automáticamente (hasta 12 managers)">
        <div className="space-y-3">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Nombre de la liga"
                 className="w-full rounded-xl border border-white/10 bg-ink-900/60 px-3 py-2 text-sm outline-none focus:border-turf-500/60" />
          <Button disabled={busy} onClick={() => act(async () => { const e = await createPrivateLeague(name); if (!e) setName(""); return e; }, "Liga creada. Comparte el código.")}>
            <Users size={15} /> Crear liga
          </Button>
        </div>
      </Card>

      <Card title="Unirme con un código">
        <div className="flex gap-2">
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="ABC123"
                 className="w-full rounded-xl border border-white/10 bg-ink-900/60 px-3 py-2 text-sm uppercase tracking-widest outline-none focus:border-turf-500/60" />
          <Button disabled={busy || code.length < 6} onClick={() => act(async () => { const e = await joinPrivateLeague(code); if (!e) setCode(""); return e; }, "Te uniste a la liga.")}>Unirme</Button>
        </div>
      </Card>

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Mis ligas</h2>
        <Button size="sm" variant="ghost" onClick={() => { loadPrivateLeagues().catch(() => {}); }}><RefreshCw size={13} /> Actualizar</Button>
      </div>

      {privateLeagues.length === 0 && <EmptyState icon={<Users />} title="Aún no estás en ninguna liga" text="Crea una o únete con el código de un amigo." />}

      {privateLeagues.map((l) => {
        const table = privateTable(l);
        return (
          <Card key={l.id} title={l.name} subtitle={`${l.members.length} managers · ${l.results.length} partidos`}
                action={
                  <button className="flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-xs font-bold tracking-widest text-turf-300"
                          onClick={() => { navigator.clipboard?.writeText(l.code).catch(() => {}); setMsg({ text: `Código ${l.code} copiado.`, ok: true }); }}>
                    {l.code} <Copy size={11} />
                  </button>
                }>
            <div className="fm-scroll-x overflow-x-auto">
              <table className="w-full min-w-[420px] text-sm">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wider text-white/35">
                    <th className="py-1">#</th><th>Club</th><th className="text-center">PJ</th><th className="text-center">G-E-P</th><th className="text-center">DG</th><th className="text-center">Pts</th><th />
                  </tr>
                </thead>
                <tbody>
                  {table.map((r, i) => (
                    <tr key={r.uid} className={`border-t border-white/6 ${r.uid === user.uid ? "text-turf-300" : ""}`}>
                      <td className="py-1.5">{i + 1}</td>
                      <td className="max-w-[140px] truncate font-semibold">{r.clubName}<span className="block text-[10px] font-normal text-white/35">{r.manager}</span></td>
                      <td className="text-center">{r.played}</td>
                      <td className="text-center">{r.won}-{r.drawn}-{r.lost}</td>
                      <td className="text-center">{r.gf - r.ga}</td>
                      <td className="text-center font-bold">{r.points}</td>
                      <td className="text-right">
                        {r.uid !== user.uid && (
                          <Button size="sm" variant="outline" onClick={() => act(async () => {
                            const m = l.members.find((x) => x.uid === r.uid)!;
                            const e = await sendFriendlyChallenge({ clubId: m.clubId, clubName: m.clubName, uid: m.uid }, true);
                            if (!e) navigate("/calendario");
                            return e;
                          }, "Desafío enviado: sigue en Calendario.")}><Swords size={12} /></Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
