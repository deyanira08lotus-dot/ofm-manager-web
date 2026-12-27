/**
 * src/pages/PressPage.tsx — "El Diario": portada con titulares de tu club y la liga, y rumores accionables.
 */
import { useMemo, useState } from "react";
import { Newspaper } from "lucide-react";
import { Button, Card, EmptyState } from "@/components/ui";
import { useGame } from "@/state/GameContext";
import { buildStories } from "@/game/headlines";

export default function PressPage() {
  const { club, players, matches, world, answerRumor } = useGame();
  const [msg, setMsg] = useState<string | null>(null);
  const stories = useMemo(() => (club ? buildStories(club, players, matches, world) : []), [club, players, matches, world]);

  if (!club) return <EmptyState icon={<Newspaper />} title="El Diario no disponible" text="Crea tu club para leer la prensa." />;
  if (!stories.length) return <EmptyState icon={<Newspaper />} title="Sin titulares todavía" text="Juega tu primer partido y la prensa tendrá algo que contar." />;

  const [cover, ...rest] = stories;

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-black">📰 El Diario</h1>
        <p className="text-sm text-white/45">La prensa habla de {club.name}. Los titulares cambian cada pocos días.</p>
      </header>

      <Card className="border-turf-500/30 bg-gradient-to-b from-turf-500/10 to-transparent">
        <p className="text-[10px] font-bold uppercase tracking-widest text-turf-300">{cover.icon} {cover.kicker} · Portada</p>
        <h2 className="mt-1 text-xl font-black leading-tight">{cover.title}</h2>
        <p className="mt-2 text-sm text-white/60">{cover.body}</p>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        {rest.map((st) => (
          <Card key={st.id}>
            <p className="text-[10px] font-bold uppercase tracking-widest text-white/40">{st.icon} {st.kicker}</p>
            <h3 className="mt-1 font-bold leading-snug">{st.title}</h3>
            <p className="mt-1.5 text-xs text-white/55">{st.body}</p>
            {st.rumorId && (
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="outline" className="flex-1" onClick={async () => {
                  const e = await answerRumor(st.rumorId!, "intocable");
                  setMsg(e ?? "Lo desmentiste: es intocable. La afición lo agradece.");
                }}>🛡 Desmentir</Button>
                <Button size="sm" className="flex-1" onClick={async () => {
                  const e = await answerRumor(st.rumorId!, "escuchar");
                  setMsg(e ?? "Escuchas la oferta: revísala en Mercado → Ofertas.");
                }}>👂 Escuchar</Button>
              </div>
            )}
          </Card>
        ))}
      </div>
      {msg && <p className="rounded-xl bg-white/5 px-3 py-2 text-xs text-white/70">{msg}</p>}
    </div>
  );
}
