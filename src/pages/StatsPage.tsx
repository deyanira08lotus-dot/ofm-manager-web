/**
 * src/pages/StatsPage.tsx — Estadísticas del club con gráficos simples (SVG, sin dependencias).
 */
import { useMemo } from "react";
import { BarChart3 } from "lucide-react";
import { Card, EmptyState, StatTile } from "@/components/ui";
import { useGame } from "@/state/GameContext";
import { money } from "@/game/format";
import { formatGameDate } from "@/game/time";

/** Línea simple con puntos; `invert` pone los valores bajos arriba (p. ej. posición) */
function LineChart({ values, labels, invert = false, fmt = (v: number) => String(Math.round(v)) }: {
  values: number[]; labels: string[]; invert?: boolean; fmt?: (v: number) => string;
}) {
  const W = 320, H = 110, pad = 14;
  const lo = Math.min(...values), hi = Math.max(...values);
  const span = Math.max(1e-6, hi - lo);
  const x = (i: number) => pad + (values.length === 1 ? (W - pad * 2) / 2 : (i * (W - pad * 2)) / (values.length - 1));
  const y = (v: number) => {
    const t = (v - lo) / span;
    return pad + (invert ? t : 1 - t) * (H - pad * 2 - 6);
  };
  const path = values.map((v, i) => `${i === 0 ? "M" : "L"} ${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        <path d={path} fill="none" stroke="currentColor" strokeWidth="2" className="text-turf-400" />
        {values.map((v, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(v)} r="3" className="fill-turf-400" />
            {(values.length <= 8 || i === 0 || i === values.length - 1) && (
              <text x={x(i)} y={y(v) - 7} textAnchor="middle" fontSize="9" fill="currentColor" className="text-white/60">{fmt(v)}</text>
            )}
          </g>
        ))}
      </svg>
      <div className="flex justify-between px-1 text-[9px] text-white/30"><span>{labels[0]}</span><span>{labels[labels.length - 1]}</span></div>
    </div>
  );
}

/** Barras agrupadas: una serie por color */
function Bars({ groups, series }: { groups: string[]; series: { name: string; color: string; values: number[] }[] }) {
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  return (
    <div>
      <div className="flex items-end gap-2" style={{ height: 110 }}>
        {groups.map((g, gi) => (
          <div key={g} className="flex min-w-0 flex-1 items-end justify-center gap-0.5">
            {series.map((s) => (
              <div key={s.name} className="flex w-full max-w-[18px] flex-col items-center justify-end" style={{ height: "100%" }}>
                <span className="mb-0.5 text-[8px] text-white/50">{s.values[gi]}</span>
                <div className="w-full rounded-t" style={{ height: `${Math.max(2, (s.values[gi] / max) * 80)}%`, background: s.color }} />
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-2">
        {groups.map((g) => <span key={g} className="min-w-0 flex-1 truncate text-center text-[9px] text-white/30">{g}</span>)}
      </div>
      <div className="mt-2 flex flex-wrap gap-3 text-[10px] text-white/50">
        {series.map((s) => <span key={s.name} className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.name}</span>)}
      </div>
    </div>
  );
}

export default function StatsPage() {
  const { club, league, seasonHistory } = useGame();

  // Resultados de liga del usuario, en orden de jornada
  const results = useMemo(() => {
    if (!league || !club) return [] as { round: number; gf: number; ga: number; res: "V" | "E" | "D"; home: boolean }[];
    return league.fixtures
      .filter((f) => f.played && (f.homeId === club.id || f.awayId === club.id) && f.homeGoals !== null && f.awayGoals !== null)
      .sort((a, b) => a.round - b.round)
      .map((f) => {
        const home = f.homeId === club.id;
        const gf = (home ? f.homeGoals : f.awayGoals) as number;
        const ga = (home ? f.awayGoals : f.homeGoals) as number;
        return { round: f.round, gf, ga, res: gf > ga ? ("V" as const) : gf === ga ? ("E" as const) : ("D" as const), home };
      });
  }, [league, club]);

  // Caja reconstruida hacia atrás con el libro de cuentas
  const cash = useMemo(() => {
    if (!club) return [] as { date: string; v: number }[];
    const ledger = club.finances.ledger.slice(0, 20); // más reciente primero
    let bal = club.finances.balance;
    const pts: { date: string; v: number }[] = [{ date: "Hoy", v: bal }];
    for (const e of ledger) {
      bal -= e.type === "in" ? e.amount : -e.amount;
      pts.unshift({ date: formatGameDate(e.date), v: bal });
    }
    return pts;
  }, [club]);

  if (!club) return null;
  const seasons = (seasonHistory?.seasons ?? []).slice(-8);
  const last10 = results.slice(-10);
  const rec = club.record;
  const gd = rec.gf - rec.ga;
  const winPct = rec.played ? Math.round((rec.won / rec.played) * 100) : 0;
  const avgGoals = results.length ? (results.reduce((s, r) => s + r.gf, 0) / results.length).toFixed(2) : "—";
  const avgConceded = results.length ? (results.reduce((s, r) => s + r.ga, 0) / results.length).toFixed(2) : "—";
  const cleanSheets = results.filter((r) => r.ga === 0).length;

  return (
    <div className="space-y-5">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-black"><BarChart3 size={22} /> Estadísticas del club</h1>
        <p className="text-sm text-white/45">Cómo va tu temporada y cómo ha evolucionado el club.</p>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Victorias" value={`${winPct}%`} sub={`${rec.won}V · ${rec.drawn}E · ${rec.lost}D`} tone={winPct >= 50 ? "good" : "default"} />
        <StatTile label="Diferencia de gol" value={`${gd > 0 ? "+" : ""}${gd}`} sub={`${rec.gf} a favor · ${rec.ga} en contra`} tone={gd >= 0 ? "good" : "bad"} />
        <StatTile label="Goles por partido" value={avgGoals} sub={`Recibes ${avgConceded}`} />
        <StatTile label="Porterías a cero" value={String(cleanSheets)} sub={`${results.length} partido(s) de liga`} />
      </div>

      <Card title="Forma reciente" subtitle="Tus últimos partidos de liga">
        {last10.length === 0 ? (
          <p className="text-sm text-white/40">Todavía no hay partidos jugados esta temporada.</p>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {last10.map((r) => (
                <span key={r.round} title={`J${r.round}: ${r.gf}-${r.ga}`}
                      className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-black ${
                        r.res === "V" ? "bg-emerald-500/20 text-emerald-300" : r.res === "E" ? "bg-amber-500/20 text-amber-300" : "bg-rose-500/20 text-rose-300"}`}>
                  {r.res}
                </span>
              ))}
            </div>
            <Bars groups={last10.map((r) => `J${r.round}`)}
                  series={[
                    { name: "Goles a favor", color: "#10b981", values: last10.map((r) => r.gf) },
                    { name: "Goles en contra", color: "#f43f5e", values: last10.map((r) => r.ga) },
                  ]} />
          </>
        )}
      </Card>

      <Card title="Posición final por temporada" subtitle="Más arriba es mejor">
        {seasons.length < 2 ? (
          <EmptyState icon={<BarChart3 />} title="Aún sin historial" text="Se llena al cerrar cada temporada. Con 2 temporadas ya verás la línea." />
        ) : (
          <LineChart values={seasons.map((s) => s.position)} labels={seasons.map((s) => s.seasonId)} invert fmt={(v) => `${Math.round(v)}º`} />
        )}
      </Card>

      {seasons.length > 0 && (
        <Card title="Puntos y goles por temporada">
          <Bars groups={seasons.map((s) => s.seasonId)}
                series={[
                  { name: "Puntos", color: "#38bdf8", values: seasons.map((s) => s.points) },
                  { name: "Goles a favor", color: "#10b981", values: seasons.map((s) => s.gf) },
                  { name: "Goles en contra", color: "#f43f5e", values: seasons.map((s) => s.ga) },
                ]} />
        </Card>
      )}

      <Card title="Dinero en caja" subtitle="Evolución según los últimos movimientos">
        {cash.length < 3 ? (
          <p className="text-sm text-white/40">Aún hay pocos movimientos para dibujar el gráfico.</p>
        ) : (
          <LineChart values={cash.map((c) => c.v)} labels={cash.map((c) => c.date)} fmt={(v) => money(v)} />
        )}
        <div className="mt-3 grid grid-cols-2 gap-3 text-center">
          <div className="rounded-xl bg-white/5 p-2.5"><p className="text-[10px] uppercase text-white/35">Ingresos / semana</p><p className="font-bold text-emerald-300">{money(club.finances.weeklyIncome)}</p></div>
          <div className="rounded-xl bg-white/5 p-2.5"><p className="text-[10px] uppercase text-white/35">Gastos / semana</p><p className="font-bold text-rose-300">{money(club.finances.weeklyExpense)}</p></div>
        </div>
      </Card>

      <Card title="Afición">
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-xl bg-white/5 p-2.5"><p className="text-[10px] uppercase text-white/35">Seguidores</p><p className="font-bold">{club.fanbase.followers.toLocaleString("es-ES")}</p></div>
          <div className="rounded-xl bg-white/5 p-2.5"><p className="text-[10px] uppercase text-white/35">Satisfacción</p><p className="font-bold">{Math.round(club.fanbase.satisfaction)}%</p></div>
          <div className="rounded-xl bg-white/5 p-2.5"><p className="text-[10px] uppercase text-white/35">Aforo</p><p className="font-bold">{club.stadium.capacity.toLocaleString("es-ES")}</p></div>
        </div>
      </Card>
    </div>
  );
}
