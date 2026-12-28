/**
 * src/pages/SquadPage.tsx — plantilla completa con filtros, orden y vistas responsive.
 */
import { heightLabel, heightOf } from "@/game/duels";
import { useMemo, useState } from "react";
import { ArrowDownUp, BarChart3, Filter, Search } from "lucide-react";
import { Badge, Bar, Card, Rating, Select } from "@/components/ui";
import { useGame } from "@/state/GameContext";
import { CLASS_STYLE, money, ratingColor } from "@/game/format";
import { countryFlag } from "@/game/data/countries";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { PlayerStatsModal } from "@/components/PlayerStatsModal";
import { GROUP_COLORS, POSITION_MAP } from "@/game/data/traits";
import { navigate } from "@/lib/router";
import { gameNow } from "@/game/time";
import { loanProgress } from "@/game/market";
import { availability } from "@/lib/status";
import type { Player } from "@/types";

type SortKey = "overall" | "potential" | "age" | "value" | "wage" | "form" | "morale" | "name";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "overall", label: "Nivel actual" },
  { key: "potential", label: "Potencial" },
  { key: "age", label: "Edad" },
  { key: "value", label: "Valor" },
  { key: "wage", label: "Salario" },
  { key: "form", label: "Forma" },
  { key: "morale", label: "Moral" },
  { key: "name", label: "Nombre" },
];

export default function SquadPage() {
  const { players, club, market } = useGame();
  const [statsOf, setStatsOf] = useState<Player | null>(null);
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("ALL");
  const [sort, setSort] = useState<SortKey>("overall");
  const [asc, setAsc] = useState(false);

  const list = useMemo(() => {
    let out = players.filter((p) => {
      const matchQ = !q || p.name.toLowerCase().includes(q.toLowerCase()) || p.position.toLowerCase().includes(q.toLowerCase());
      const matchG = group === "ALL" || POSITION_MAP[p.position].group === group;
      return matchQ && matchG;
    });
    out = [...out].sort((a, b) => {
      const get = (p: Player) =>
        sort === "wage" ? p.contract.wage : sort === "name" ? p.name : (p[sort as keyof Player] as number);
      const va = get(a);
      const vb = get(b);
      if (typeof va === "string" && typeof vb === "string") return asc ? va.localeCompare(vb) : vb.localeCompare(va);
      return asc ? (va as number) - (vb as number) : (vb as number) - (va as number);
    });
    return out;
  }, [players, q, group, sort, asc]);

  const totals = useMemo(() => ({
    wages: players.reduce((s, p) => s + p.contract.wage, 0),
    value: players.reduce((s, p) => s + p.value, 0),
  }), [players]);

  const hurt = players.filter((p) => p.injury && p.injury.daysOut > 0).sort((a, b) => b.injury!.daysOut - a.injury!.daysOut);
  const tired = players.filter((p) => !(p.injury && p.injury.daysOut > 0) && p.fitness < 60);
  const expiring = players
    .map((p) => ({ p, days: Math.floor((Date.parse(p.contract.expires) - gameNow().getTime()) / 86400000) }))
    .filter((x) => x.days <= 150)
    .sort((a, b) => a.days - b.days);
  const recov = (days: number) => {
    const h = (days / 2) * 24; // la curación va al doble de ritmo: 2 días de baja = 1 día real
    return h >= 24 ? `≈ ${Math.round(h / 24 * 10) / 10} días reales` : `≈ ${Math.max(1, Math.round(h))} h reales`;
  };

  return (
    <div className="space-y-4">
      {(hurt.length > 0 || tired.length > 0) && (
        <Card title={`🚑 Enfermería y sanciones · ${hurt.length}`} subtitle="Lesionados y suspendidos no entran en el once; los cansados rinden menos">
          <div className="space-y-1.5">
            {hurt.map((p) => (
              <button key={p.id} onClick={() => navigate(`/jugador/${p.id}`)} className="flex w-full items-center justify-between gap-2 rounded-xl border border-rose-500/25 bg-rose-500/8 px-3 py-2 text-left">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{p.name}</span>
                  <span className="block text-[11px] text-white/50">{availability(p)!.long} · vuelve en ≈ {recov(p.injury!.daysOut).replace("≈ ", "")}</span>
                </span>
                <span className="shrink-0 text-lg">{availability(p)!.icon}</span>
              </button>
            ))}
            {tired.length > 0 && (
              <p className="pt-1 text-[11px] text-white/45">
                😮‍💨 Cansados (&lt;60% de energía): {tired.slice(0, 6).map((p) => `${p.name.split(" ").slice(-1)[0]} ${Math.round(p.fitness)}%`).join(" · ")}
              </p>
            )}
          </div>
        </Card>
      )}
      {(market?.loansOut?.length ?? 0) > 0 && (
        <Card title={`🌍 Cedidos · ${market!.loansOut!.length}`} subtitle="Cómo les va a los jugadores que prestaste (estimación)">
          <div className="space-y-2">
            {market!.loansOut!.map((d) => {
              const lp = loanProgress(d);
              return (
                <div key={d.player.id} className="rounded-xl border border-white/10 bg-white/4 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{d.player.name}</p>
                      <p className="text-[11px] text-white/45">en {d.toClub} · vuelve en {lp.daysLeft} días</p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-amber-500/15 px-2 py-1 text-xs font-black text-amber-600">{lp.avgRating.toFixed(1)}</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/8"><div className="h-full bg-turf-500" style={{ width: `${Math.round(lp.frac * 100)}%` }} /></div>
                  <p className="mt-1.5 text-[11px] text-white/55">{lp.apps} partidos · {lp.goals} goles · {lp.assists} asist. · mejora esperada al volver: <b className="text-turf-300">+{lp.expectedGain.toFixed(1)}</b></p>
                </div>
              );
            })}
          </div>
        </Card>
      )}
      {expiring.length > 0 && (
        <Card title={`📝 Contratos por vencer · ${expiring.length}`} subtitle="Si no renuevas, se van gratis al terminar el contrato">
          <div className="space-y-1.5">
            {expiring.slice(0, 8).map(({ p, days }) => (
              <div key={p.id} className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${days <= 45 ? "border-rose-500/30 bg-rose-500/8" : "border-amber-500/30 bg-amber-500/8"}`}>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{p.name} <span className="text-white/40">· {Math.round(p.overall)}</span></p>
                  <p className="text-[11px] text-white/50">{days <= 0 ? "¡Contrato vencido!" : `Quedan ${days} días`}</p>
                </div>
                <button onClick={() => { try { sessionStorage.setItem("gp_renew", p.id); } catch { /* sin storage */ } navigate("/mercado"); }}
                        className="shrink-0 rounded-lg bg-turf-500 px-3 py-1.5 text-xs font-bold text-[#fff]">Renovar</button>
              </div>
            ))}
          </div>
        </Card>
      )}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">Plantilla</h1>
          <p className="text-sm text-white/45">
            {players.length} jugadores · Valor {money(totals.value)} · Salarios {money(totals.wages)}/sem
            {club && ` · Tope ${money(club.finances.wageBudget)}`}
          </p>
        </div>
        <button onClick={() => navigate("/comparar")} className="rounded-xl border border-white/10 px-3 py-2 text-sm font-semibold text-white/70 hover:bg-white/5">⚖️ Comparar</button>
      </header>

      {/* Filtros */}
      <Card>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
          <label className="relative block">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar jugador o posición..."
              className="w-full rounded-xl border border-white/10 bg-ink-900/80 py-2.5 pl-9 pr-3 text-sm outline-none placeholder:text-white/25 focus:border-turf-500/60"
            />
          </label>
          <Select value={group} onChange={(e) => setGroup(e.target.value)} className="sm:w-40">
            <option value="ALL">Todas las líneas</option>
            <option value="POR">Porteros</option>
            <option value="DEF">Defensas</option>
            <option value="MED">Centrocampistas</option>
            <option value="DEL">Delanteros</option>
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="sm:w-44">
            {SORTS.map((s) => <option key={s.key} value={s.key}>Ordenar: {s.label}</option>)}
          </Select>
          <button onClick={() => setAsc((v) => !v)} className="flex h-11 items-center justify-center gap-2 rounded-xl border border-white/10 px-4 text-sm text-white/60 hover:bg-white/5">
            <ArrowDownUp size={15} /> {asc ? "Asc" : "Desc"}
          </button>
        </div>
      </Card>

      {/* Tabla PC */}
      <Card dense className="hidden overflow-hidden lg:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/8 text-[11px] uppercase tracking-wider text-white/35">
                <th className="px-4 py-3 text-left">Jugador</th>
                <th className="px-2 py-3 text-left">Pos.</th>
                <th className="px-2 py-3 text-center">Edad</th>
                <th className="px-2 py-3 text-center">Alt.</th>
                <th className="px-2 py-3 text-center">Nivel</th>
                <th className="px-2 py-3 text-center">Pot.</th>
                <th className="px-2 py-3 text-left">Forma</th>
                <th className="px-2 py-3 text-left">Moral</th>
                <th className="px-2 py-3 text-left">Físico</th>
                <th className="px-2 py-3 text-left">Estilo</th>
                <th className="px-2 py-3 text-right">Valor</th>
                <th className="px-4 py-3 text-right">Salario</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id} onClick={() => navigate(`/jugador/${p.id}`)}
                    className="cursor-pointer border-b border-white/4 transition hover:bg-white/4">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <PlayerAvatar seed={p.seed} nationality={p.nationality} age={p.age} clubColors={club?.colors} size={30} className="rounded-lg shrink-0" />
                      <span>{countryFlag(p.nationality)}</span>
                      <span className="font-medium">{p.name}</span>
                      {availability(p) && <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${availability(p)!.kind === "suspended" ? "bg-rose-600 text-[#fff]" : "bg-rose-500/20 text-rose-300"}`}>{availability(p)!.icon} {availability(p)!.short}</span>}
                      {p.squadRole === "Estrella" && <span className="text-[10px] text-amber-300">★</span>}
                    </div>
                  </td>
                  <td className="px-2 py-2.5">
                    <Badge className={GROUP_COLORS[POSITION_MAP[p.position].group]}>{POSITION_MAP[p.position].short}</Badge>
                  </td>
                  <td className="px-2 py-2.5 text-center tabular-nums text-white/60">{p.age}</td>
                  <td className="px-2 py-2.5 text-center tabular-nums text-white/60">{(heightOf(p) / 100).toFixed(2)}</td>
                  <td className="px-2 py-2.5 text-center"><span className={`font-bold ${ratingColor(p.overall)}`}>{p.overall}</span></td>
                  <td className="px-2 py-2.5 text-center">
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-black ${CLASS_STYLE[p.potentialClass]}`}>{p.potentialClass}</span>
                  </td>
                  <td className="px-2 py-2.5"><Bar value={p.form} className="w-16" /></td>
                  <td className="px-2 py-2.5"><Bar value={p.morale} className="w-16" /></td>
                  <td className="px-2 py-2.5"><Bar value={p.fitness} className="w-16" /></td>
                  <td className="px-2 py-2.5 text-xs text-white/45">{p.playStyle}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{money(p.value)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-white/60">{money(p.contract.wage)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Tarjetas móvil */}
      <div className="space-y-2.5 lg:hidden">
        {list.map((p) => (
          <div key={p.id} role="button" tabIndex={0} onClick={() => navigate(`/jugador/${p.id}`)}
               className="w-full min-w-0 overflow-hidden rounded-2xl border border-white/8 bg-ink-850/70 p-3 text-left active:scale-[0.99]">
            <div className="flex items-start gap-3">
              <PlayerAvatar seed={p.seed} nationality={p.nationality} age={p.age} clubColors={club?.colors} size={46} className="rounded-xl shrink-0" />
              <Rating value={p.overall} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-1.5">
                  <span className="min-w-0 flex-1 break-words text-[15px] font-semibold leading-tight">{countryFlag(p.nationality)} {p.name}</span>
                  <span className={`mt-0.5 shrink-0 rounded px-1 text-[9px] font-black ${CLASS_STYLE[p.potentialClass]}`}>{p.potentialClass}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-white/45">
                  <Badge className={GROUP_COLORS[POSITION_MAP[p.position].group]}>{POSITION_MAP[p.position].short}</Badge>
                  <span className="whitespace-nowrap">{p.age} años · {heightLabel(p)}</span>
                  <span className="min-w-0 break-words">{p.playStyle}</span>
                </div>
                {availability(p) && (
                  <p className={`mt-1.5 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${availability(p)!.kind === "suspended" ? "bg-rose-600 text-[#fff]" : "bg-rose-500/20 text-rose-300"}`}>
                    {availability(p)!.icon} {availability(p)!.short} · ≈ {recov(availability(p)!.days).replace("≈ ", "")}
                  </p>
                )}
              </div>
              <button onClick={(e) => { e.stopPropagation(); setStatsOf(p); }}
                      className="shrink-0 rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white" title="Ver estadísticas">
                <BarChart3 size={18} />
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-4 gap-2">
              <div className="min-w-0"><p className="text-[9px] uppercase text-white/25">Forma</p><Bar value={p.form} /></div>
              <div className="min-w-0"><p className="text-[9px] uppercase text-white/25">Moral</p><Bar value={p.morale} /></div>
              <div className="min-w-0"><p className="text-[9px] uppercase text-white/25">Físico</p><Bar value={p.fitness} /></div>
              <div className="min-w-0 text-right">
                <p className="truncate text-xs font-semibold tabular-nums">{money(p.value)}</p>
                <p className="truncate text-[10px] text-white/35">{money(p.contract.wage)}/s</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <PlayerStatsModal player={statsOf} onClose={() => setStatsOf(null)} />

      {list.length === 0 && (
        <div className="rounded-2xl border border-dashed border-white/10 py-12 text-center text-sm text-white/40">
          <Filter className="mx-auto mb-2 opacity-40" /> Ningún jugador coincide con el filtro.
        </div>
      )}
    </div>
  );
}
