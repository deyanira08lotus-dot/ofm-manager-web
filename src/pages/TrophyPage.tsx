/**
 * src/pages/TrophyPage.tsx — Vitrina del club: títulos de liga, copas, ascensos y récords de temporadas.
 */
import { useState } from "react";
import { Trophy } from "lucide-react";
import { Card, EmptyState } from "@/components/ui";
import { useGame } from "@/state/GameContext";
import { money } from "@/game/format";
import { GalaCard, LegendsCard, DocumentaryCard, TeamPhotoCard } from "@/components/SeasonExtras";

export default function TrophyPage() {
  const { club, seasonHistory: history, competitions, matches, players } = useGame();
  const [shared, setShared] = useState(false);
  if (!club) return <EmptyState icon={<Trophy />} title="Vitrina no disponible" text="Crea tu club para empezar a ganar trofeos." />;

  const seasons = history?.seasons ?? [];
  const leagues = seasons.filter((s) => s.position === 1);
  const promos = seasons.filter((s) => s.promoted);
  const cups = (competitions?.history ?? []).filter((h) => h.champion);
  const best = [...seasons].filter((s) => s.position > 0).sort((a, b) => a.position - b.position || b.points - a.points)[0];
  const bestAttack = [...seasons].sort((a, b) => b.gf - a.gf)[0];
  const topScorer = [...seasons].filter((s) => s.topScorer).sort((a, b) => b.topScorer!.goals - a.topScorer!.goals)[0];
  const prizes = seasons.reduce((s, x) => s + x.prize, 0);
  const total = leagues.length + cups.length;

  // Resumen "Tu año en el juego" con los partidos guardados
  const mine = (matches ?? []).filter((m) => m.userSide);
  const yr = (() => {
    if (!mine.length) return null;
    let w = 0, d = 0, l = 0, gf = 0, ga = 0, bestM: (typeof mine)[number] | null = null;
    const scorers: Record<string, number> = {}, motm: Record<string, number> = {};
    for (const m of mine) {
      const me = m.userSide === "home" ? m.home : m.away, th = m.userSide === "home" ? m.away : m.home;
      gf += me.goals; ga += th.goals;
      if (me.goals > th.goals) w++; else if (me.goals === th.goals) d++; else l++;
      if (!bestM || me.goals - th.goals > (bestM.userSide === "home" ? bestM.home.goals - bestM.away.goals : bestM.away.goals - bestM.home.goals)) bestM = m;
      for (const e of m.events) if (e.type === "goal" && e.side === m.userSide && e.playerName) scorers[e.playerName] = (scorers[e.playerName] ?? 0) + 1;
      if (m.motm && m.motm.side === m.userSide) motm[m.motm.name] = (motm[m.motm.name] ?? 0) + 1;
    }
    const top = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1])[0];
    return { n: mine.length, w, d, l, gf, ga, scorer: top(scorers), mvp: top(motm), bestM };
  })();
  const shareText = yr ? `📅 Mi año en Gestor Pro con ${club.name}: ${yr.n} partidos, ${yr.w}G ${yr.d}E ${yr.l}P, ${yr.gf} goles a favor.${yr.scorer ? ` Goleador: ${yr.scorer[0]} (${yr.scorer[1]}).` : ""}${total ? ` ${total} título${total === 1 ? "" : "s"} 🏆` : ""}` : "";
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ text: shareText });
      else await navigator.clipboard.writeText(shareText);
      setShared(true); setTimeout(() => setShared(false), 2500);
    } catch { /* cancelado */ }
  };

  const Shelf = ({ icon, title, items }: { icon: string; title: string; items: { key: string; label: string; sub?: string }[] }) => (
    <Card title={`${icon} ${title} · ${items.length}`}>
      {items.length === 0 ? (
        <p className="text-sm text-white/40">Todavía no hay ninguno. ¡A por el primero!</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((it) => (
            <div key={it.key} className="rounded-xl border border-amber-500/30 bg-gradient-to-b from-amber-400/15 to-amber-500/5 p-3 text-center">
              <p className="text-3xl">{icon}</p>
              <p className="mt-1 text-xs font-bold">{it.label}</p>
              {it.sub && <p className="text-[10px] text-white/45">{it.sub}</p>}
            </div>
          ))}
        </div>
      )}
    </Card>
  );

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-black">Vitrina de {club.name}</h1>
        <p className="text-sm text-white/45">{total} título{total === 1 ? "" : "s"} · {seasons.length} temporada{seasons.length === 1 ? "" : "s"} completada{seasons.length === 1 ? "" : "s"}</p>
      </header>

      {yr && (
        <Card title="📅 Tu año en el juego" subtitle="Resumen de tus partidos guardados">
          <div className="grid grid-cols-4 gap-2 text-center">
            {([["Partidos", yr.n], ["Victorias", yr.w], ["Empates", yr.d], ["Derrotas", yr.l]] as const).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-white/5 p-2"><p className="text-lg font-black">{v}</p><p className="text-[10px] uppercase text-white/40">{k}</p></div>
            ))}
          </div>
          <div className="mt-3 space-y-1 text-sm">
            <p>Goles: <b>{yr.gf}</b> a favor · <b>{yr.ga}</b> en contra</p>
            {yr.scorer && <p>⚽ Máximo goleador: <b>{yr.scorer[0]}</b> ({yr.scorer[1]})</p>}
            {yr.mvp && <p>⭐ Más veces figura: <b>{yr.mvp[0]}</b> ({yr.mvp[1]})</p>}
            {yr.bestM && <p>🔥 Mejor resultado: <b>{yr.bestM.home.name} {yr.bestM.home.goals}-{yr.bestM.away.goals} {yr.bestM.away.name}</b></p>}
          </div>
          <button onClick={share} className="mt-3 w-full rounded-xl border border-turf-500/40 bg-turf-500/10 py-2 text-sm font-bold">{shared ? "✅ Listo" : "📤 Compartir mi año"}</button>
        </Card>
      )}

      {total > 0 && <TeamPhotoCard club={club} players={players} title={leagues[0] ? `Campeones de liga · ${leagues[0].seasonId}` : `Campeones · ${cups[0]?.competition ?? "copa"}`} />}
      <GalaCard seasons={seasons} />
      <DocumentaryCard club={club} seasons={seasons} />
      <LegendsCard players={players} seasons={seasons} />

      <Shelf icon="🏆" title="Títulos de liga" items={leagues.map((s) => ({ key: s.seasonId, label: `Temporada ${s.seasonId}`, sub: `${s.points} pts · ${s.won}G ${s.drawn}E ${s.lost}P` }))} />
      <Shelf icon="🥇" title="Copas" items={cups.map((c, i) => ({ key: `${c.seasonId}-${c.competition}-${i}`, label: c.competition, sub: `Temporada ${c.seasonId}` }))} />
      <Shelf icon="⬆️" title="Ascensos" items={promos.map((s) => ({ key: s.seasonId, label: `Temporada ${s.seasonId}`, sub: `Terminó ${s.position}º` }))} />

      {seasons.length > 0 && (
        <Card title="📊 Récords del club">
          <div className="space-y-1.5 text-sm">
            {best && <p>Mejor temporada: <b>{best.seasonId}</b> ({best.position}º, {best.points} pts)</p>}
            {bestAttack && <p>Mejor ataque: <b>{bestAttack.gf} goles</b> en {bestAttack.seasonId}</p>}
            {topScorer && <p>Máximo goleador de una temporada: <b>{topScorer.topScorer!.name}</b> ({topScorer.topScorer!.goals} goles, {topScorer.seasonId})</p>}
            <p>Premios acumulados: <b>{money(prizes)}</b></p>
          </div>
        </Card>
      )}

      {seasons.length === 0 && (
        <p className="rounded-xl bg-white/4 px-3 py-2 text-xs text-white/45">Cuando cierres tu primera temporada aparecerán aquí tus títulos y récords.</p>
      )}
    </div>
  );
}
