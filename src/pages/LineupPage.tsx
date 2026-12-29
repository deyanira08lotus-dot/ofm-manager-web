/**
 * src/pages/LineupPage.tsx — editor de alineación (campo interactivo) y tácticas.
 */
import { useMemo, useState } from "react";
import { ArrowLeftRight, BarChart3, Check, Save, Shield, Sparkles, Users, Wand2 } from "lucide-react";
import { Badge, Button, Card, Modal, Rating, Select } from "@/components/ui";
import { WANT, ABSENT_LABEL, DEFAULT_ABSENT_PLAN, PRESET_PATCH, RULE_COND_LABEL, RULES_MAX } from "@/game/absent";
import { useGame } from "@/state/GameContext";
import { LINEUP_MODES, quickLineup, recommendMode, type LineupMode } from "@/game/autolineup";
import { rivalStyleOf } from "@/game/rivals";
import { availability } from "@/lib/status";
import { assistantTips } from "@/game/assistant";
import { rivalWatchList, stylePlans } from "@/game/duels";
import { buildAiTeam } from "@/game/league";
import { weatherFor } from "@/game/weather";
import { nextWorldFixture, worldMember } from "@/game/multiplayer";
import { FORMATIONS, GROUP_COLORS, POSITION_MAP } from "@/game/data/traits";
import { captainEffect, resolveLineup, teamChemistry, teamPower } from "@/game/match";
import { countryFlag } from "@/game/data/countries";
import { moraleLabel } from "@/game/format";
import type { Player, TacticRule, Tactics } from "@/types";

/** Coordenadas (x%, y%) de cada hueco sobre el campo */
const SLOT_POS: Record<string, Record<string, [number, number]>> = {
  "4-3-3": { GK: [50, 91], LB: [14, 71], CB1: [37, 76], CB2: [63, 76], RB: [86, 71], DM: [50, 57], CM1: [28, 45], CM2: [72, 45], LW: [17, 22], ST: [50, 13], RW: [83, 22] },
  "4-4-2": { GK: [50, 91], LB: [13, 72], CB1: [37, 77], CB2: [63, 77], RB: [87, 72], LM: [14, 46], CM1: [38, 50], CM2: [62, 50], RM: [86, 46], ST1: [37, 16], ST2: [63, 16] },
  "4-2-3-1": { GK: [50, 91], LB: [13, 72], CB1: [37, 77], CB2: [63, 77], RB: [87, 72], DM1: [36, 58], DM2: [64, 58], LW: [15, 33], AM: [50, 36], RW: [85, 33], ST: [50, 13] },
  "3-5-2": { GK: [50, 91], CB1: [28, 78], CB2: [50, 80], CB3: [72, 78], LM: [10, 50], DM: [50, 60], CM1: [33, 46], CM2: [67, 46], RM: [90, 50], ST1: [37, 16], ST2: [63, 16] },
  "5-3-2": { GK: [50, 91], LB: [10, 66], CB1: [30, 79], CB2: [50, 82], CB3: [70, 79], RB: [90, 66], CM1: [30, 48], CM2: [50, 54], CM3: [70, 48], ST1: [37, 17], ST2: [63, 17] },
};


export default function LineupPage() {
  const { club, players, staff, saveTactics, saveAbsentPlan, saveTacticRules, world } = useGame();
  const [draft, setDraft] = useState<Tactics | null>(club ? { ...club.tactics } : null);
  const [picking, setPicking] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [swapTarget, setSwapTarget] = useState<string | null>(null);
  const [starterSwapTarget, setStarterSwapTarget] = useState<string | null>(null);

  const tactics = draft ?? club?.tactics;
  const slots = tactics ? FORMATIONS[tactics.formation] ?? FORMATIONS["4-3-3"] : [];
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);

  const { starters, bench } = useMemo(
    () => (tactics ? resolveLineup(tactics, players) : { starters: [], bench: [] }),
    [tactics, players]
  );

  const displayBench = useMemo(
    () => {
      if (!tactics) return [];
      const inLineup = new Set(Object.values(tactics.lineup).filter(Boolean) as string[]);
      return (tactics.bench ?? []).filter((id) => !inLineup.has(id)).map((id) => byId.get(id)).filter((p): p is Player => !!p);
    },
    [tactics, byId]
  );

  const power = useMemo(() => {
    if (!tactics || !club) return null;
    const coach = staff.find((s) => s.role === "Entrenador principal");
    return teamPower(
      {
        clubId: club.id, name: club.name, short: club.shortName, colors: club.colors,
        starters, bench, tactics, coachLevel: coach?.level ?? 50, isUser: true,
      },
      0
    );
  }, [tactics, club, staff, starters, bench]);

  if (!club || !tactics) return null;

  const set = (patch: Partial<Tactics>) => {
    setDraft({ ...tactics, ...patch });
    setSaved(false);
  };

  const assign = (slot: string, playerId: string | null) => {
    const lineup = { ...tactics.lineup };
    // Si el jugador ya estaba en otro hueco, intercambiar
    const prevSlot = Object.keys(lineup).find((s) => lineup[s] === playerId && s !== slot);
    if (prevSlot) lineup[prevSlot] = tactics.lineup[slot] ?? null;
    const displaced = tactics.lineup[slot] ?? null;
    lineup[slot] = playerId;
    // El que entra deja de estar en el banquillo; el que sale de titular pasa al banquillo
    let bench = displayBench.map((b) => b.id).filter((id) => id !== playerId);
    if (displaced && displaced !== playerId && !prevSlot && !bench.includes(displaced) && bench.length < 7) bench = [...bench, displaced];
    set({ lineup, bench });
    setPicking(null);
  };

  const removeFromBench = (playerId: string) => {
    set({ bench: displayBench.filter((b) => b.id !== playerId).map((b) => b.id) });
  };

  const addToBench = (playerId: string) => {
    if (displayBench.length < 7) {
      set({ bench: [...displayBench.map((b) => b.id), playerId] });
      return;
    }
    setSwapTarget(playerId);
  };

  const confirmSwap = (outId: string) => {
    if (!swapTarget) return;
    const newBenchIds = displayBench.filter((b) => b.id !== outId).map((b) => b.id);
    newBenchIds.push(swapTarget);
    set({ bench: newBenchIds });
    setSwapTarget(null);
  };

  const swapWithStarter = (playerId: string, starterId: string) => {
    const slot = Object.keys(tactics.lineup).find((sk) => tactics.lineup[sk] === starterId);
    if (!slot) return;
    assign(slot, playerId);
    setStarterSwapTarget(null);
  };

  const autoFill = () => {
    const used = new Set<string>();
    const lineup: Record<string, string | null> = {};
    const fit = players.filter((p) => !p.injury || p.injury.daysOut <= 0);
    for (const slot of slots) {
      const prefs = WANT[slot] ?? [];
      let best: Player | undefined;
      for (const pref of prefs) {
        best = fit
          .filter((p) => !used.has(p.id) && (p.position === pref || p.secondaryPositions.includes(pref as never)))
          .sort((a, b) => b.overall * (0.8 + b.form / 400) - a.overall * (0.8 + a.form / 400))[0];
        if (best) break;
      }
      if (!best) best = fit.filter((p) => !used.has(p.id)).sort((a, b) => b.overall - a.overall)[0];
      if (best) { used.add(best.id); lineup[slot] = best.id; }
    }
    const benchIds = fit.filter((p) => !used.has(p.id)).sort((a, b) => b.overall - a.overall).slice(0, 7).map((p) => p.id);
    set({ lineup, bench: benchIds });
  };

  /* Avisos previos al partido: titulares lesionados o muy cansados + mejor reemplazo */
  type Risky = { slot: string; p: Player; injured: boolean; repl?: Player };
  const risky: Risky[] = slots
    .flatMap((slot): Risky[] => {
      const p = tactics.lineup[slot] ? byId.get(tactics.lineup[slot]!) : undefined;
      if (!p) return [];
      const injured = !!p.injury && p.injury.daysOut > 0;
      if (!injured && p.fitness >= 55) return [];
      const inLineup = new Set(Object.values(tactics.lineup));
      const prefs = WANT[slot] ?? [];
      const pool = players.filter((x) => !inLineup.has(x.id) && (!x.injury || x.injury.daysOut <= 0) && x.fitness >= 60);
      const score = (x: Player) => x.overall * (0.75 + x.fitness / 400);
      let repl: Player | undefined;
      for (const pref of prefs) {
        repl = pool.filter((x) => x.position === pref || x.secondaryPositions.includes(pref as never)).sort((a, b) => score(b) - score(a))[0];
        if (repl) break;
      }
      if (!repl) repl = pool.sort((a, b) => score(b) - score(a))[0];
      return [{ slot, p, injured, repl }];
    });

  const swapAllRisky = () => {
    const lineup = { ...tactics.lineup };
    const taken = new Set(Object.values(lineup));
    for (const r of risky) {
      if (!r.repl || taken.has(r.repl.id)) continue;
      lineup[r.slot] = r.repl.id;
      taken.add(r.repl.id);
    }
    set({ lineup });
  };

  const save = async () => {
    await saveTactics({ ...tactics, bench: displayBench.map((p) => p.id) });
    setSaved(true);
  };

  const chem = teamChemistry(starters);
  const missing = slots.filter((s) => !tactics.lineup[s] || !byId.has(tactics.lineup[s]!)).length;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">Alineación y táctica</h1>
          <p className="text-sm text-white/45">
            {starters.length}/11 titulares · {displayBench.length} en el banquillo · Química {chem}%
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={autoFill}><Wand2 size={15} /> Auto</Button>
          <Button onClick={save}>{saved ? <Check size={15} /> : <Save size={15} />} {saved ? "Guardado" : "Guardar"}</Button>
        </div>
      </header>

      {(() => {
        const fx = world && club ? nextWorldFixture(world, club.id) : null;
        const rv = fx && club ? worldMember(world!, fx.homeId === club.id ? fx.awayId : fx.homeId) : null;
        const wx = fx && world ? weatherFor(`${world.id}:${fx.id}:${world.seasonId}`, fx.date) : null;
        const tips = assistantTips({ players, tactics, rivalStyle: rv ? rivalStyleOf(rv.id).key : null, rivalName: rv?.name ?? null, weather: wx, home: fx && club ? fx.homeId === club.id : null });
        return tips.length ? (
          <Card title="🧑‍🏫 Consejos del asistente" subtitle="Según el rival, el clima y tu plantilla">
            <div className="space-y-2">
              {tips.map((t, i) => (
                <p key={i} className="flex gap-2 rounded-xl bg-white/5 px-3 py-2 text-xs"><span className="text-base leading-none">{t.icon}</span><span className="text-white/75">{t.text}</span></p>
              ))}
            </div>
          </Card>
        ) : null;
      })()}

      {(() => {
        const fx = world && club ? nextWorldFixture(world, club.id) : null;
        const rv = fx && club ? worldMember(world!, fx.homeId === club.id ? fx.awayId : fx.homeId) : null;
        const watch = fx && rv && world ? rivalWatchList(buildAiTeam(rv, rv.country, `${world.id}:${fx.id}`).starters, rv.name) : [];
        const plans = stylePlans(starters);
        if (!watch.length && !plans.length) return null;
        return (
          <Card title="🔍 Duelos: rival y tu plan" subtitle="Velocidad, regate y altura cuentan en el partido">
            {watch.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/35">A vigilar del rival</p>
                {watch.map((t, i) => (
                  <p key={i} className="flex gap-2 rounded-xl bg-white/5 px-3 py-2 text-xs"><span className="text-base leading-none">{t.icon}</span><span className="text-white/75">{t.text}</span></p>
                ))}
              </div>
            )}
            {plans.length > 0 && (
              <div className={`space-y-1.5 ${watch.length ? "mt-3" : ""}`}>
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/35">Plan según tu plantilla</p>
                {plans.map((pl, i) => (
                  <div key={i} className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2 text-xs">
                    <span className="text-base leading-none">{pl.icon}</span>
                    <span className="min-w-0 flex-1 text-white/75"><b className="text-white">{pl.title}.</b> {pl.why}</span>
                    {Object.keys(pl.patch).length > 0 && (
                      <button onClick={() => { set(pl.patch as Partial<Tactics>); setSaved(false); }} className="shrink-0 rounded-lg border border-turf-500/40 bg-turf-500/10 px-2 py-1 font-bold text-turf-300">Aplicar</button>
                    )}
                  </div>
                ))}
                <p className="text-[10px] text-white/30">Después de aplicar, toca Guardar.</p>
              </div>
            )}
          </Card>
        );
      })()}

      <Card title="Alineación con un toque" subtitle="Arma el once al instante; luego puedes ajustarlo y tocar Guardar">
        {(() => {
          const fx = world && club ? nextWorldFixture(world, club.id) : null;
          const rv = fx && club ? worldMember(world!, fx.homeId === club.id ? fx.awayId : fx.homeId) : null;
          const rec: LineupMode | null = rv ? recommendMode(rivalStyleOf(rv.id).key) : null;
          return (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(LINEUP_MODES) as LineupMode[]).map((m) => (
                  <button key={m} onClick={() => { set(quickLineup(players, tactics, m)); setSaved(false); }}
                          className={`rounded-xl border px-1.5 py-2 text-center text-xs font-bold transition hover:bg-white/10 ${rec === m ? "border-turf-500/50 bg-turf-500/10" : "border-white/10 bg-white/5"}`}>
                    <span className="block text-lg">{LINEUP_MODES[m].icon}</span>
                    {LINEUP_MODES[m].label}
                    {rec === m && <span className="mt-0.5 block text-[9px] font-semibold text-turf-300">Recomendado vs {rv?.shortName}</span>}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-white/40">{rec && rv ? `${rv.name} juega "${rivalStyleOf(rv.id).label}". ` : ""}Se excluye a los lesionados y se prioriza a los que están en mejor forma y físico.</p>
            </div>
          );
        })()}
      </Card>

      {risky.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3">
          <p className="text-sm font-bold text-amber-200">⚠️ {risky.length} titular{risky.length > 1 ? "es" : ""} en riesgo para el próximo partido</p>
          {risky.map((r) => (
            <div key={r.slot} className="flex flex-wrap items-center gap-2 rounded-xl bg-black/20 p-2 text-xs">
              <div className="min-w-0 flex-1">
                <p className="break-words font-semibold text-white/80">{r.p.name}</p>
                <p className="text-amber-200/80">{r.injured ? `Lesionado (${r.p.injury?.name ?? "lesión"})` : `Cansado: físico ${Math.round(r.p.fitness)}%`}</p>
                {r.repl && <p className="text-white/50">Mejor reemplazo: {r.repl.name} · nivel {Math.round(r.repl.overall)} · físico {Math.round(r.repl.fitness)}%</p>}
              </div>
              {r.repl && <Button size="sm" onClick={() => assign(r.slot, r.repl!.id)}>Cambiar</Button>}
            </div>
          ))}
          {risky.some((r) => r.repl) && <Button size="sm" variant="outline" onClick={swapAllRisky}>Cambiar a todos</Button>}
          <p className="text-[11px] text-white/40">Recuerda tocar Guardar después de cambiar.</p>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        {/* Campo */}
        <Card dense className="overflow-hidden">
          <div
            className="relative aspect-[3/4] w-full sm:aspect-[4/3]"
            style={{
              background:
                "repeating-linear-gradient(180deg, #179163 0 8%, #14875a 8% 16%)",
            }}
          >
            {/* Líneas del campo */}
            <div className="pointer-events-none absolute inset-3 rounded-lg border-2 border-[rgba(255,255,255,0.45)]" />
            <div className="pointer-events-none absolute left-1/2 top-3 h-[calc(100%-1.5rem)] w-px -translate-x-1/2 bg-[rgba(255,255,255,0.4)]" />
            <div className="pointer-events-none absolute left-1/2 top-1/2 h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[rgba(255,255,255,0.4)]" />
            <div className="pointer-events-none absolute bottom-3 left-1/2 h-[14%] w-[45%] -translate-x-1/2 border-2 border-b-0 border-[rgba(255,255,255,0.4)]" />
            <div className="pointer-events-none absolute top-3 left-1/2 h-[14%] w-[45%] -translate-x-1/2 border-2 border-t-0 border-[rgba(255,255,255,0.4)]" />

            {slots.map((slot) => {
              const pos = SLOT_POS[tactics.formation]?.[slot] ?? [50, 50];
              const pid = tactics.lineup[slot];
              const p = pid ? byId.get(pid) : undefined;
              return (
                <button
                  key={slot}
                    onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setPicking(slot)}
                  className="absolute -translate-x-1/2 -translate-y-1/2 transition active:scale-95"
                  style={{ left: `${pos[0]}%`, top: `${pos[1]}%` }}
                >
                  <div className={`flex h-11 w-11 items-center justify-center rounded-full border-2 text-xs font-black shadow-lg sm:h-12 sm:w-12 ${
                    p ? "border-[rgba(255,255,255,0.85)] text-[#fff]" : "border-dashed border-[rgba(255,255,255,0.6)] bg-[rgba(6,42,28,0.35)] text-[rgba(255,255,255,0.75)]"}`}
                    style={p ? { background: `linear-gradient(135deg, ${club.colors.primary}, ${club.colors.secondary})` } : undefined}>
                    {p ? Math.round(p.overall) : slot.replace(/\d/, "")}
                  </div>
                  {p && (
                    <span className="mt-0.5 rounded bg-[rgba(6,42,28,0.72)] px-1 text-[9px] font-bold leading-tight text-[#fff]">
                      {POSITION_MAP[p.position].short}
                    </span>
                  )}
                  <div className="mt-1 w-20 -translate-x-1/2 text-center" style={{ marginLeft: "50%" }}>
                    <p className="truncate rounded bg-[rgba(6,42,28,0.72)] px-1 text-[10px] font-medium text-[#fff]">
                      {p ? p.name.split(" ").slice(-1)[0] : slot}
                    </p>
                    {p && availability(p) && <p className="rounded bg-[rgba(190,18,60,0.9)] px-1 text-[9px] font-bold text-[#fff]">{availability(p)!.icon} {availability(p)!.kind === "suspended" ? "suspendido" : "lesionado"}</p>}
                      {p && !p.injury && (
                        <p className="rounded text-[9px] font-semibold" style={{ color: p.fitness >= 70 ? "#86efac" : p.fitness >= 40 ? "#fde68a" : "#fca5a5" }}>
                          Físico {Math.round(p.fitness)}%
                        </p>
                      )}
                  </div>
                </button>
              );
            })}
          </div>
          {missing > 0 && (
            <p className="border-t border-white/6 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
              Hay {missing} puesto(s) sin asignar: se completarán automáticamente con los mejores disponibles.
            </p>
          )}
        </Card>

        <div className="space-y-5">
          {/* Fuerza del equipo */}
          <Card title="Fuerza del once" subtitle="Calculada con forma, moral, físico, química y entrenador">
            <div className="grid grid-cols-3 gap-3 text-center">
              {[
                ["Ataque", power?.att ?? 0],
                ["Medio", power?.mid ?? 0],
                ["Defensa", power?.def ?? 0],
              ].map(([k, v]) => (
                <div key={k as string} className="rounded-xl bg-white/5 p-3">
                  <p className="text-2xl font-black text-turf-300">{Math.round(v as number)}</p>
                  <p className="text-[10px] uppercase tracking-wider text-white/40">{k}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-white/4 p-2">
                <p className="text-white/40">Química del once</p>
                <p className="font-bold">{chem}%</p>
              </div>
              <div className="rounded-lg bg-white/4 p-2">
                <p className="text-white/40">Moral media</p>
                <p className="font-bold">{moraleLabel(starters.reduce((s, p) => s + p.morale, 0) / Math.max(1, starters.length))}</p>
              </div>
            </div>
          </Card>

          {/* Tácticas */}
          <Card title="Instrucciones tácticas">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Select label="Formación" value={tactics.formation} onChange={(e) => set({ formation: e.target.value, lineup: {} })}>
                  {Object.keys(FORMATIONS).map((f) => <option key={f}>{f}</option>)}
                </Select>
                <Select label="Mentalidad" value={tactics.mentality} onChange={(e) => set({ mentality: e.target.value as Tactics["mentality"] })}>
                  {["Muy defensiva", "Defensiva", "Equilibrada", "Ofensiva", "Muy ofensiva"].map((m) => <option key={m}>{m}</option>)}
                </Select>
              </div>
              {([
                ["tempo", "Ritmo de juego", "Pausado", "Frenético"],
                ["pressing", "Presión", "Bloque bajo", "Presión alta"],
                ["width", "Amplitud", "Estrecho", "Muy abierto"],
              ] as const).map(([key, label, lo, hi]) => (
                <div key={key}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-white/50">{label}</span>
                    <span className="font-semibold">{tactics[key]}</span>
                  </div>
                  <input type="range" min={0} max={100} value={tactics[key]}
                         onChange={(e) => set({ [key]: Number(e.target.value) } as Partial<Tactics>)}
                         className="w-full accent-emerald-500" />
                  <div className="flex justify-between text-[10px] text-white/25"><span>{lo}</span><span>{hi}</span></div>
                </div>
              ))}
              <Select label="Estilo de pase" value={tactics.passingStyle} onChange={(e) => set({ passingStyle: e.target.value as Tactics["passingStyle"] })}>
                {["Corto", "Mixto", "Directo"].map((s) => <option key={s}>{s}</option>)}
              </Select>
              {([
                ["buildUp", "Estilo de juego", "Equilibrado", [
                  ["Posesión", "⚽ Posesión", "Tocas y mantienes el balón; menos tiros pero más control."],
                  ["Equilibrado", "⚖️ Mixto", "Un poco de todo, según el partido."],
                  ["Contraataque", "⚡ Contraataque", "Esperas atrás y sales rápido. Brilla contra rivales que atacan."],
                  ["Balón largo", "🚀 Balón largo", "Pases largos al delantero; menos posesión, más directo."],
                ]],
                ["attackZone", "Zona de ataque", "Mixto", [
                  ["Bandas", "↔️ Por las bandas", "Centros y extremos. Mejor con amplitud alta."],
                  ["Mixto", "🔀 Mixto", "Ataques por todos lados."],
                  ["Centro", "🎯 Por el centro", "Jugadas por dentro, más calidad de tiro."],
                ]],
                ["defLine", "Línea defensiva", "Media", [
                  ["Baja", "🛡️ Baja", "Defensa retrasada; cansa menos."],
                  ["Media", "➖ Media", "Posición normal."],
                  ["Alta", "⬆️ Alta", "Defensa adelantada; presiona, pero cansa más."],
                ]],
              ] as const).map(([key, label, neutral, opts]) => {
                const cur = (tactics[key] ?? neutral) as string;
                const tip = opts.find((o) => o[0] === cur)?.[2];
                return (
                  <div key={key}>
                    <p className="mb-1 text-xs text-white/50">{label}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {opts.map(([val, text]) => (
                        <button key={val} onClick={() => set({ [key]: val } as Partial<Tactics>)}
                                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${cur === val ? "border-turf-500/50 bg-turf-500/15 text-turf-300" : "border-white/10 bg-white/4 text-white/55"}`}>
                          {text}
                        </button>
                      ))}
                    </div>
                    {tip && <p className="mt-1 text-[11px] text-white/40">{tip}</p>}
                  </div>
                );
              })}
              <div className="grid grid-cols-2 gap-3">
                <Select label="Capitán" value={tactics.captainId ?? ""} onChange={(e) => set({ captainId: e.target.value || null })}>
                  <option value="">Automático</option>
                  {players.map((p) => <option key={p.id} value={p.id}>{p.name} · Lid. {Math.round(p.attributes.leadership)}</option>)}
                </Select>
                <Select label="Lanzador de penaltis" value={tactics.penaltyTakerId ?? ""} onChange={(e) => set({ penaltyTakerId: e.target.value || null })}>
                  <option value="">Automático</option>
                  {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
                <Select label="Lanzador de córners" value={tactics.cornerTakerId ?? ""} onChange={(e) => set({ cornerTakerId: e.target.value || null })}>
                  <option value="">Automático</option>
                  {players.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.attributes.setPieces}</option>)}
                </Select>
                <Select label="Tiros libres" value={tactics.freeKickTakerId ?? ""} onChange={(e) => set({ freeKickTakerId: e.target.value || null })}>
                  <option value="">Automático</option>
                  {players.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.attributes.setPieces}</option>)}
                </Select>
              </div>
              {(() => {
                const ce = captainEffect(starters, tactics.captainId);
                if (!ce.captain) return null;
                return (
                  <p className="text-[11px] text-white/45">
                    🎖️ Capitán en campo: <b className="text-white/70">{ce.captain.name}</b> (liderazgo {Math.round(ce.captain.attributes.leadership)}, moral {Math.round(ce.captain.morale)}%) ·{" "}
                    <b className={ce.bonus >= 0 ? "text-emerald-300" : "text-rose-300"}>{ce.bonus >= 0 ? "+" : ""}{ce.bonus} al rendimiento del equipo</b>
                    {tactics.captainId && !starters.some((p) => p.id === tactics.captainId) ? " · no está entre los titulares, manda el de más liderazgo" : ""}
                  </p>
                );
              })()}
            </div>
          </Card>

          {/* Banquillo */}
          <Card title="Banquillo" subtitle="Los cambios se hacen automáticamente durante el partido">
            <div className="space-y-1.5">
              {displayBench.map((p) => (
                <button key={p.id} onClick={() => removeFromBench(p.id)} className="flex w-full items-center gap-2.5 rounded-lg bg-white/4 px-2.5 py-1.5 text-left transition hover:bg-rose-500/10" title="Sacar del banco">
                  <Rating value={p.overall} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm">{countryFlag(p.nationality)} {p.name}</span>
                  <Badge className={GROUP_COLORS[POSITION_MAP[p.position].group]}>{POSITION_MAP[p.position].short}</Badge>
                  {availability(p) && <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${availability(p)!.kind === "suspended" ? "bg-rose-600 text-[#fff]" : "bg-rose-500/20 text-rose-300"}`}>{availability(p)!.icon} {availability(p)!.kind === "suspended" ? "Suspendido" : "Lesión"}</span>}
                  <span className="w-9 text-right text-[11px] text-white/40">{Math.round(p.fitness)}%</span>
                </button>
              ))}
              {!displayBench.length && <p className="py-3 text-center text-xs text-white/35">Sin suplentes disponibles.</p>}
            </div>
          </Card>
        </div>
      </div>

      {/* Resto del plantel */}
              <Card title="Resto del plantel" subtitle="Jugadores fuera del banco actual — tocá un puesto en el campo para convocarlos">
                <div className="space-y-1.5">
                  {players
                    .filter((p) => !starters.some((s) => s.id === p.id) && !displayBench.some((b) => b.id === p.id))
                    .sort((a, b) => b.overall - a.overall)
                    .map((p) => (
                      <div key={p.id} className="flex items-center gap-2.5 rounded-lg bg-white/4 px-2.5 py-1.5">
                          <button onClick={() => addToBench(p.id)} className="flex flex-1 items-center gap-2.5 text-left" title="Meter al banco">
                        <Rating value={p.overall} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-sm">{countryFlag(p.nationality)} {p.name}</span>
                        <Badge className={GROUP_COLORS[POSITION_MAP[p.position].group]}>{POSITION_MAP[p.position].short}</Badge>
                        {availability(p) && <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${availability(p)!.kind === "suspended" ? "bg-rose-600 text-[#fff]" : "bg-rose-500/20 text-rose-300"}`}>{availability(p)!.icon} {availability(p)!.kind === "suspended" ? "Suspendido" : "Lesión"}</span>}
                        <span className="w-9 text-right text-[11px]" style={{ color: p.fitness >= 70 ? "#86efac" : p.fitness >= 40 ? "#fde68a" : "#fca5a5" }}>{Math.round(p.fitness)}%</span>
                      </button>
                          <button onClick={(e) => { e.stopPropagation(); setStarterSwapTarget(p.id); }} className="rounded-lg p-1.5 text-white/40 hover:bg-white/10 hover:text-white" title="Cambiar por un titular">
                            <Users size={15} />
                          </button>
                        </div>
                    ))}
                  {players.filter((p) => !starters.some((s) => s.id === p.id) && !displayBench.some((b) => b.id === p.id)).length === 0 && (
                    <p className="py-3 text-center text-xs text-white/35">No hay jugadores fuera del 11 y el banquillo.</p>
                  )}
                </div>
              </Card>

              {/* Selector de jugador */}
      <Modal open={!!picking} onClose={() => { setPicking(null); setCompareId(null); }} title={`Elegir jugador para ${picking ?? ""}`} wide>
        <div className="mb-3 flex items-center gap-2 text-xs text-white/45">
          <ArrowLeftRight size={13} /> Si eliges a un titular de otro puesto, se intercambian automáticamente.
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {[...players]
            .sort((a, b) => b.overall - a.overall)
            .map((p) => {
              const inLineup = Object.values(tactics.lineup).includes(p.id);
              return (
                      <div key={p.id}>
                        <div className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                          inLineup ? "border-turf-500/40 bg-turf-500/10" : "border-white/8 bg-ink-850 hover:border-white/20"}`}>
                          <button onClick={() => assign(picking!, p.id)} className="flex flex-1 items-center gap-3 text-left">
                            <Rating value={p.overall} size="sm" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{countryFlag(p.nationality)} {p.name}</p>
                              <p className="text-[11px] text-white/40">
                                {POSITION_MAP[p.position].short}
                                {p.secondaryPositions.length ? ` · ${p.secondaryPositions.map((s) => POSITION_MAP[s].short).join("/")}` : ""}
                                {" · "}Físico {Math.round(p.fitness)}%
                              </p>
                            </div>
                          </button>
                          {availability(p) ? <Badge className={availability(p)!.kind === "suspended" ? "border-rose-600 bg-rose-600 text-[#fff]" : "border-rose-500/40 bg-rose-500/15 text-rose-300"}>{availability(p)!.icon} {availability(p)!.kind === "suspended" ? "Suspendido" : "Lesión"}</Badge> : inLineup ? <Check size={15} className="text-turf-400" /> : null}
                          <button
                            onClick={(e) => { e.stopPropagation(); setCompareId(compareId === p.id ? null : p.id); }}
                            className="rounded-lg p-1.5 text-white/40 hover:bg-white/10 hover:text-white"
                            title="Ver stats"
                          >
                            <BarChart3 size={15} />
                          </button>
                        </div>
                        {compareId === p.id && (() => {
                          const current = picking ? byId.get(tactics.lineup[picking] ?? "") : undefined;
                          const isGK = p.position === "GK";
                          const rows: [string, string][] = isGK
                            ? [["reflexes", "Reflejos"], ["handling", "Atajada"], ["aerialReach", "Salida aérea"], ["kicking", "Saque"], ["oneOnOne", "Uno contra uno"], ["communication", "Comunicación"]]
                            : [["pace", "Velocidad"], ["acceleration", "Aceleración"], ["dribbling", "Regate"], ["finishing", "Disparo"], ["passing", "Pases"], ["heading", "Cabeceo"], ["jumping", "Salto"], ["stamina", "Resistencia"]];
                          return (
                            <div className="mt-2 rounded-xl border border-white/10 bg-ink-850 p-3 text-xs">
                              <div className="mb-2 grid grid-cols-2 gap-2 text-white/50">
                                <span>{current ? current.name : "Vacío"}</span>
                                <span className="text-right">{p.name}</span>
                              </div>
                              <div className="mb-2 grid grid-cols-2 gap-2 font-semibold">
                                <span>{current ? current.overall : "-"}</span>
                                <span className="text-right">{p.overall}</span>
                              </div>
                              <div className="mb-2 grid grid-cols-2 gap-2 text-white/50">
                                <span>Edad {current ? current.age : "-"} · Físico {current ? Math.round(current.fitness) : "-"}%</span>
                                <span className="text-right">Edad {p.age} · Físico {Math.round(p.fitness)}%</span>
                              </div>
                              {rows.map(([key, label]) => (
                                <div key={key} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 py-0.5">
                                  <span>{current ? (current.attributes as any)[key] : "-"}</span>
                                  <span className="text-center text-white/30">{label}</span>
                                  <span className="text-right">{(p.attributes as any)[key]}</span>
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
        </div>
        <div className="mt-4 flex justify-between">
          <Button variant="ghost" onClick={() => assign(picking!, null)}>Vaciar puesto</Button>
          <Button variant="outline" onClick={() => { setPicking(null); setCompareId(null); }}>Cerrar</Button>
        </div>
      </Modal>

      {/* Elegir a quién reemplazar en el banco */}
      <Modal open={!!swapTarget} onClose={() => setSwapTarget(null)} title={`Elegir a quién sacar por ${swapTarget ? byId.get(swapTarget)?.name ?? "" : ""}`}>
        <div className="space-y-1.5">
          {displayBench.map((p) => (
            <button
              key={p.id}
              onClick={() => confirmSwap(p.id)}
              className="flex w-full items-center gap-2.5 rounded-lg bg-white/4 px-2.5 py-1.5 text-left transition hover:bg-turf-500/10"
            >
              <Rating value={p.overall} size="sm" />
              <span className="min-w-0 flex-1 truncate text-sm">{countryFlag(p.nationality)} {p.name}</span>
              <Badge className={GROUP_COLORS[POSITION_MAP[p.position].group]}>{POSITION_MAP[p.position].short}</Badge>
            </button>
          ))}
        </div>
        <div className="mt-4 flex justify-end">
          <Button variant="outline" onClick={() => setSwapTarget(null)}>Cancelar</Button>
        </div>
      </Modal>

      {/* Elegir titular para reemplazar */}
      <Modal open={!!starterSwapTarget} onClose={() => setStarterSwapTarget(null)} title={`Elegir titular a reemplazar por ${starterSwapTarget ? byId.get(starterSwapTarget)?.name ?? "" : ""}`}>
        <div className="space-y-1.5">
          {starters.map((st) => (
            <button
              key={st.id}
              onClick={() => swapWithStarter(starterSwapTarget!, st.id)}
              className="flex w-full items-center gap-2.5 rounded-lg bg-white/4 px-2.5 py-1.5 text-left transition hover:bg-turf-500/10"
            >
              <Rating value={st.overall} size="sm" />
              <span className="min-w-0 flex-1 truncate text-sm">{countryFlag(st.nationality)} {st.name}</span>
              <Badge className={GROUP_COLORS[POSITION_MAP[st.position].group]}>{POSITION_MAP[st.position].short}</Badge>
            </button>
          ))}
        </div>
        <div className="mt-4 flex justify-end">
          <Button variant="outline" onClick={() => setStarterSwapTarget(null)}>Cancelar</Button>
        </div>
      </Modal>

      <Card title="Instrucciones por situación" subtitle="Reglas que el técnico aplica solas en los partidos de liga, estés o no conectado">
        {(() => {
          const rules = club?.rules ?? [];
          const add = () => {
            if (rules.length >= RULES_MAX) return;
            void saveTacticRules([...rules, { id: `r${Date.now().toString(36)}`, cond: "perdiendo", minute: 70, preset: "atacar" }]);
          };
          const upd = (id: string, patch: Partial<TacticRule>) => void saveTacticRules(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
          return (
            <div className="space-y-2">
              {rules.length === 0 && <p className="text-xs text-white/45">Ejemplo: «Si voy perdiendo desde el minuto 70 → 🔥 Atacar». Cada regla se activa una sola vez.</p>}
              {rules.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-white/4 p-2 text-xs">
                  <span className="text-white/50">Si</span>
                  <select value={r.cond} onChange={(e) => upd(r.id, { cond: e.target.value as TacticRule["cond"] })} className="rounded-lg border border-white/10 bg-transparent px-1.5 py-1">
                    {(Object.keys(RULE_COND_LABEL) as TacticRule["cond"][]).map((k) => <option key={k} value={k}>{RULE_COND_LABEL[k]}</option>)}
                  </select>
                  <span className="text-white/50">desde el min</span>
                  <select value={r.minute} onChange={(e) => upd(r.id, { minute: Number(e.target.value) })} className="rounded-lg border border-white/10 bg-transparent px-1.5 py-1">
                    {[15, 30, 45, 55, 60, 65, 70, 75, 80, 85].map((m) => <option key={m} value={m}>{m}'</option>)}
                  </select>
                  <span className="text-white/50">→</span>
                  <select value={r.preset} onChange={(e) => upd(r.id, { preset: e.target.value as TacticRule["preset"] })} className="rounded-lg border border-white/10 bg-transparent px-1.5 py-1">
                    {(Object.keys(PRESET_PATCH) as TacticRule["preset"][]).map((k) => <option key={k} value={k}>{PRESET_PATCH[k].label}</option>)}
                  </select>
                  <button onClick={() => void saveTacticRules(rules.filter((x) => x.id !== r.id))} className="ml-auto text-rose-400">Quitar</button>
                </div>
              ))}
              {rules.length < RULES_MAX && <Button size="sm" variant="outline" onClick={add}>+ Agregar regla</Button>}
            </div>
          );
        })()}
      </Card>

      <Card title="Si no puedo conectarme" subtitle="Los partidos de liga se juegan solos a su hora con tu alineación; este plan se aplica antes del pitazo">
        {(() => {
          const plan = club?.absentPlan ?? DEFAULT_ABSENT_PLAN;
          return (
            <div className="space-y-3">
              <div>
                <p className="mb-1.5 text-xs font-semibold text-white/55">Estilo de juego</p>
                <div className="flex flex-wrap gap-1.5">
                  {(["club", "atacar", "normal", "cerrar"] as const).map((k) => (
                    <button key={k} onClick={() => void saveAbsentPlan({ ...plan, mentality: k })}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${plan.mentality === k ? "border-turf-500/50 bg-turf-500/15 text-turf-300" : "border-white/10 bg-white/4 text-white/55"}`}>
                      {ABSENT_LABEL[k]}
                    </button>
                  ))}
                </div>
              </div>
              <button onClick={() => void saveAbsentPlan({ ...plan, autoRotate: !plan.autoRotate })}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 px-3 py-2.5 text-left">
                <span>
                  <span className="block text-sm font-semibold">Rotar cansados y lesionados</span>
                  <span className="block text-[11px] text-white/40">Cambia a los titulares con poca energía por el mejor reemplazo.</span>
                </span>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${plan.autoRotate ? "bg-turf-500/20 text-turf-300" : "bg-white/8 text-white/40"}`}>{plan.autoRotate ? "Sí" : "No"}</span>
              </button>
            </div>
          );
        })()}
      </Card>

      <p className="flex items-center justify-center gap-1.5 pb-2 text-[11px] text-white/25">
        <Shield size={12} /> La táctica se guarda en tu club y la usa el simulador · <Sparkles size={12} /> FASE 2
      </p>
    </div>
  );
}
