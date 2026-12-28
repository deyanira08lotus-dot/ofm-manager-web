/**
 * src/pages/MatchPage.tsx — visor de partido en vivo + informe completo.
 * El resultado ya está calculado por el simulador; aquí se revela minuto a minuto.
 */
import { DuelMapCard } from "@/components/DuelMap";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, FastForward, Pause, Play, Star, Trophy } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { useGame } from "@/state/GameContext";
import { formatGameDate } from "@/game/time";
import { navigate } from "@/lib/router";
import type { MatchEvent, MatchResult, MatchSideResult } from "@/game/match";
import { POSITION_MAP } from "@/game/data/traits";
import GoalReplay from "@/components/GoalReplay";
import { removeUnseenReplay } from "@/lib/replays";

const EVENT_ICON: Record<MatchEvent["type"], string> = {
  goal: "⚽", save: "🧤", miss: "😖", card: "🟨", sub: "🔄", injury: "🚑", info: "📣",
};

function StatRow({ label, home, away, invert }: { label: string; home: number; away: number; invert?: boolean }) {
  const total = home + away || 1;
  const hp = (home / total) * 100;
  return (
    <div>
      <div className="flex justify-between text-xs">
        <span className="font-semibold tabular-nums">{home}</span>
        <span className="text-white/40">{label}</span>
        <span className="font-semibold tabular-nums">{away}</span>
      </div>
      <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-white/8">
        <div className={invert ? "bg-rose-400/70" : "bg-turf-500"} style={{ width: `${hp}%` }} />
        <div className={invert ? "bg-rose-300/40" : "bg-sky-500/70"} style={{ width: `${100 - hp}%` }} />
      </div>
    </div>
  );
}

function LineupTable({ side }: { side: MatchSideResult }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-white/8 text-[10px] uppercase tracking-wider text-white/35">
            <th className="px-3 py-2 text-left">Jugador</th>
            <th className="px-2 py-2 text-center">Pos</th>
            <th className="px-2 py-2 text-center">Min</th>
            <th className="px-2 py-2 text-center">G</th>
            <th className="px-2 py-2 text-center">A</th>
            <th className="px-3 py-2 text-center">Nota</th>
          </tr>
        </thead>
        <tbody>
          {side.lineup.map((l) => (
            <tr key={l.playerId} className="border-b border-white/4">
              <td className="px-3 py-1.5">
                <span className="flex items-center gap-1.5">
                  {!l.started && <span className="text-[9px] text-white/30">S</span>}
                  <span className="truncate">{l.name}</span>
                  {l.goals > 0 && <span>{"⚽".repeat(Math.min(3, l.goals))}</span>}
                  {l.yellow > 0 && <span>🟨</span>}
                  {l.red > 0 && <span>🟥</span>}
                </span>
              </td>
              <td className="px-2 py-1.5 text-center text-[11px] text-white/45">{POSITION_MAP[l.position]?.short ?? l.position}</td>
              <td className="px-2 py-1.5 text-center text-white/45">{l.minutes}'</td>
              <td className="px-2 py-1.5 text-center">{l.goals || "-"}</td>
              <td className="px-2 py-1.5 text-center">{l.assists || "-"}</td>
              <td className="px-3 py-1.5 text-center">
                <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${
                  l.rating >= 8 ? "bg-fuchsia-500/20 text-fuchsia-300" :
                  l.rating >= 7 ? "bg-emerald-500/20 text-emerald-300" :
                  l.rating >= 6 ? "bg-white/8 text-white/70" : "bg-rose-500/20 text-rose-300"}`}>
                  {l.rating.toFixed(1)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReportCard({ match }: { match: MatchResult }) {
  const goals = match.events.filter((e) => e.type === "goal");
  const side = match.userSide ? (match.userSide === "home" ? match.home : match.away) : match.home;
  const foe = match.userSide === "away" ? match.home : match.away;
  const played = side.lineup.filter((l) => l.minutes > 0);
  const best = [...played].sort((a, b) => b.rating - a.rating)[0];
  const worst = [...played].sort((a, b) => a.rating - b.rating)[0];
  const problems = match.events.filter((e) => e.type === "injury" || (e.type === "card" && /ROJA|expuls/i.test(e.text)));
  const xgGap = side.stats.xg - foe.stats.xg;
  const goalGap = side.goals - foe.goals;
  const penWin = match.penalties && match.userSide ? match.penalties.winner === match.userSide : null;
  const verdict =
    match.penalties && goalGap === 0
      ? `Empate ${side.goals}-${foe.goals}: ${penWin ? "ganaron" : "perdieron"} por penales (${match.userSide === "home" ? match.penalties.home : match.penalties.away}-${match.userSide === "home" ? match.penalties.away : match.penalties.home}).`
    : goalGap > 0 && xgGap < -0.8 ? "Ganaron con algo de fortuna: el rival generó más peligro."
    : goalGap < 0 && xgGap > 0.8 ? "Perdieron pese a generar más ocasiones: faltó puntería."
    : goalGap > 0 ? "Victoria merecida."
    : goalGap < 0 ? "Derrota: toca corregir cosas para el próximo."
    : xgGap > 0.5 ? "Empate con sabor a poco: el equipo mereció más."
    : "Partido igualado, el empate es justo.";
  return (
    <Card title="Informe del partido" subtitle={verdict}>
      <div className="space-y-3 text-sm">
        <div>
          <p className="mb-1 text-[10px] uppercase tracking-wider text-white/35">Goles</p>
          {goals.length === 0 ? (
            <p className="text-white/45">Sin goles.</p>
          ) : (
            <ul className="space-y-0.5">
              {goals.map((g, i) => (
                <li key={i} className="flex gap-2">
                  <span className="w-8 shrink-0 text-right text-xs font-bold tabular-nums text-white/40">{g.minute}'</span>
                  <span>⚽ {g.playerName}{g.secondName ? <span className="text-white/45"> (asist. {g.secondName})</span> : null}</span>
                  <span className="ml-auto text-xs text-white/35">{g.side === "home" ? match.home.short : match.away.short}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {best && worst && (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-emerald-500/10 p-2.5">
              <p className="text-[10px] uppercase tracking-wider text-emerald-300/70">Mejor de tu equipo</p>
              <p className="truncate font-semibold">{best.name}</p>
              <p className="text-xs text-white/50">Nota {best.rating.toFixed(1)}</p>
            </div>
            <div className="rounded-xl bg-rose-500/10 p-2.5">
              <p className="text-[10px] uppercase tracking-wider text-rose-300/70">Más flojo</p>
              <p className="truncate font-semibold">{worst.name}</p>
              <p className="text-xs text-white/50">Nota {worst.rating.toFixed(1)}</p>
            </div>
          </div>
        )}
        <p className="text-xs text-white/50">
          Peligro generado (xG): {side.stats.xg.toFixed(1)} contra {foe.stats.xg.toFixed(1)} · Posesión {side.stats.possession}%
        </p>
        {problems.length > 0 && (
          <div>
            <p className="mb-1 text-[10px] uppercase tracking-wider text-white/35">Incidencias</p>
            <ul className="space-y-0.5 text-xs text-white/60">
              {problems.map((p, i) => (<li key={i}>{p.minute}' · {p.text}</li>))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

export default function MatchPage({ matchId }: { matchId?: string }) {
  const { matches, lastMatch, club } = useGame();
  const match: MatchResult | null = useMemo(
    () => (matchId ? matches.find((m) => m.id === matchId) ?? null : lastMatch),
    [matchId, matches, lastMatch]
  );

  const [minute, setMinute] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<"lento" | "normal" | "rapido">("normal");
  const [tab, setTab] = useState<"local" | "visitante">("local");
  const timer = useRef<number | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let live = false;
    try {
      live = !!match && sessionStorage.getItem("fm.report") === match.id;
      if (live) sessionStorage.removeItem("fm.report");
    } catch { /* sin storage */ }
    // Un partido que acabás de dirigir en directo ya lo viste: va directo al informe
    if (match) removeUnseenReplay(match.id);
    setMinute(live ? (match?.duration ?? 90) : 0);
    setPlaying(!live);
  }, [match?.id]);

  useEffect(() => {
    if (!match || !playing) return;
    const end = match.duration ?? 90;
    if (minute >= end) { setPlaying(false); return; }
    timer.current = window.setTimeout(() => setMinute((m) => Math.min(end, m + 1)), speed === "lento" ? 1500 : speed === "normal" ? 350 : 55);
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [match, playing, minute, speed]);

  useEffect(() => {
    feedRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [minute]);

  if (!match) {
    return (
      <EmptyState
        icon={<Trophy />}
        title="No hay ningún partido para mostrar"
        text="Juega una jornada desde la sección Liga para ver el partido en directo."
        action={<Button className="mt-3" onClick={() => navigate("/liga")}>Ir a la Liga</Button>}
      />
    );
  }

  const shown = match.events.filter((e) => e.minute <= minute);
  const score = shown.length ? shown[shown.length - 1].score : [0, 0];
  const finished = minute >= (match.duration ?? 90);
  const homeGoals = finished ? match.home.goals : score[0];
  const awayGoals = finished ? match.away.goals : score[1];

  return (
    <div className="space-y-5">
      <button onClick={() => navigate("/liga")} className="flex items-center gap-1.5 text-sm text-white/45 hover:text-white">
        <ArrowLeft size={15} /> Liga
      </button>

      {/* Marcador */}
      <div className="overflow-hidden rounded-3xl border border-white/8 bg-gradient-to-b from-ink-850 to-ink-900/80 shadow-[0_6px_18px_-12px_rgba(22,32,46,0.3)]">
        <div className="px-4 py-3 text-center text-[11px] uppercase tracking-widest text-white/35">
          {match.competition} · {formatGameDate(match.date)}
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 pb-4">
          <div className="flex flex-col items-center gap-2">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl text-sm font-black text-[#fff] shadow-md"
                 style={{ background: `linear-gradient(135deg, ${match.home.colors.primary}, ${match.home.colors.secondary})` }}>
              {match.home.short}
            </div>
            <p className="text-center text-xs font-semibold sm:text-sm">{match.home.name}</p>
            {match.home.isUser && <Badge className="border-turf-500/40 bg-turf-500/15 text-turf-300">Tu club</Badge>}
          </div>
          <div className="text-center">
            <p className="text-4xl font-black tabular-nums sm:text-5xl">{homeGoals} - {awayGoals}</p>
            <p className="mt-1 text-sm font-semibold text-turf-300">{finished ? "FINAL" : `${minute}'`}</p>
          </div>
          <div className="flex flex-col items-center gap-2">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl text-sm font-black text-[#fff] shadow-md"
                 style={{ background: `linear-gradient(135deg, ${(match.away.isUser && club?.awayColors ? club.awayColors : match.away.colors).primary}, ${(match.away.isUser && club?.awayColors ? club.awayColors : match.away.colors).secondary})` }}>
              {match.away.short}
            </div>
            <p className="text-center text-xs font-semibold sm:text-sm">{match.away.name}</p>
            {match.away.isUser && <Badge className="border-turf-500/40 bg-turf-500/15 text-turf-300">Tu club</Badge>}
          </div>
        </div>
        <div className="h-1 w-full bg-white/6">
          <div className="h-full bg-turf-500 transition-all" style={{ width: `${(minute / (match.duration ?? 90)) * 100}%` }} />
        </div>
        <div className="flex items-center justify-center gap-2 p-3">
          <Button variant="outline" size="sm" onClick={() => setPlaying((p) => !p)} disabled={finished}>
            {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? "Pausar" : "Reanudar"}
          </Button>
          {(["lento", "normal", "rapido"] as const).map((k) => (
            <button key={k} onClick={() => setSpeed(k)} disabled={finished}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold ${speed === k ? "bg-turf-500 text-[#fff]" : "text-white/50"}`}>
              {k === "lento" ? "Como en vivo" : k === "normal" ? "Normal" : "Rápido"}
            </button>
          ))}
          <Button variant="subtle" size="sm" onClick={() => { setPlaying(false); setMinute(match.duration ?? 90); }}>
            <FastForward size={14} /> Ver resultado
          </Button>
        </div>
      </div>

      {finished && <ReportCard match={match} />}

      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        {/* Narración */}
        <Card title="Narración en directo" subtitle={`${shown.length} eventos`}>
          <div ref={feedRef} className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {[...shown].reverse().map((e, i) => (
              <div key={i} className={`fm-fade flex gap-3 rounded-xl border p-2.5 ${
                e.type === "goal" ? "border-turf-500/40 bg-turf-500/10" :
                e.type === "card" ? "border-amber-500/25 bg-amber-500/8" :
                e.type === "injury" ? "border-rose-500/25 bg-rose-500/8" : "border-white/6 bg-ink-900/50"}`}>
                <span className="w-9 shrink-0 text-right text-xs font-bold tabular-nums text-white/40">{e.minute}'</span>
                <span>{EVENT_ICON[e.type]}</span>
                <p className="min-w-0 flex-1 text-sm text-white/70">{e.text}</p>
                <span className="shrink-0 text-[11px] font-semibold tabular-nums text-white/35">{e.score[0]}-{e.score[1]}</span>
              </div>
            ))}
            {!shown.length && <p className="py-8 text-center text-sm text-white/35">El partido está a punto de comenzar...</p>}
          </div>
        </Card>

        {/* Estadísticas */}
        <div className="space-y-5">
          {finished && match.goalReplays && match.goalReplays.length > 0 && (
            <Card title="Repetición de goles"><GoalReplay match={match} /></Card>
          )}
          {finished && match.shotMap && match.shotMap.length > 0 && <TacticalReportCard match={match} />}
          {finished && match.shotMap && match.shotMap.length > 0 && <ShotMapCard match={match} />}
          {finished && <DuelMapCard match={match} />}
          <Card title="Estadísticas del partido">
            <div className="space-y-3">
              <StatRow label="Posesión %" home={match.home.stats.possession} away={match.away.stats.possession} />
              <StatRow label="Remates" home={match.home.stats.shots} away={match.away.stats.shots} />
              <StatRow label="A puerta" home={match.home.stats.onTarget} away={match.away.stats.onTarget} />
              <StatRow label="xG" home={match.home.stats.xg} away={match.away.stats.xg} />
              <StatRow label="Córners" home={match.home.stats.corners} away={match.away.stats.corners} />
              <StatRow label="Faltas" home={match.home.stats.fouls} away={match.away.stats.fouls} invert />
              <StatRow label="Tarjetas" home={match.home.stats.yellow + match.home.stats.red} away={match.away.stats.yellow + match.away.stats.red} invert />
            </div>
          </Card>

          {finished && match.motm && (
            <Card title="Jugador del partido">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
                  <Star size={22} />
                </div>
                <div>
                  <p className="font-bold">{match.motm.name}</p>
                  <p className="text-xs text-white/45">
                    Nota {match.motm.rating.toFixed(1)} · {match.motm.side === "home" ? match.home.name : match.away.name}
                  </p>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Valoraciones */}
      <Card dense title="Valoraciones"
            action={
              <div className="flex gap-1 rounded-lg bg-ink-900 p-1">
                {([["local", match.home.short], ["visitante", match.away.short]] as const).map(([k, label]) => (
                  <button key={k} onClick={() => setTab(k)}
                          className={`rounded-md px-3 py-1 text-xs font-semibold ${tab === k ? "bg-turf-500 text-ink-950" : "text-white/50"}`}>
                    {label}
                  </button>
                ))}
              </div>
            }>
        <LineupTable side={tab === "local" ? match.home : match.away} />
      </Card>
    </div>
  );
}


/** Mapa de remates y presión por tramos (solo partidos dirigidos en directo) */
function ShotMapCard({ match }: { match: MatchResult }) {
  const shots = match.shotMap ?? [];
  const total = match.duration ?? 90;
  const blocks = Math.ceil(total / 15);
  const perBlock = Array.from({ length: blocks }, (_, i) => ({
    home: shots.filter((s) => s.side === "home" && s.minute > i * 15 && s.minute <= (i + 1) * 15).length,
    away: shots.filter((s) => s.side === "away" && s.minute > i * 15 && s.minute <= (i + 1) * 15).length,
  }));
  const max = Math.max(1, ...perBlock.flatMap((b) => [b.home, b.away]));
  const color = (o: string) => (o === "goal" ? "#facc15" : o === "save" ? "#38bdf8" : "#94a3b8");
  return (
    <Card title="Mapa de remates" subtitle={`${match.home.name} → derecha · ${match.away.name} → izquierda`}>
      <svg viewBox="0 0 100 64" className="w-full rounded-xl bg-emerald-900/40">
        <g stroke="rgba(255,255,255,.25)" strokeWidth=".35" fill="none">
          <rect x="1" y="1" width="98" height="62" />
          <line x1="50" y1="1" x2="50" y2="63" />
          <circle cx="50" cy="32" r="7" />
          <rect x="1" y="16" width="14" height="32" />
          <rect x="85" y="16" width="14" height="32" />
        </g>
        {shots.map((s, i) => (
          <circle key={i} cx={1 + (s.x / 100) * 98} cy={1 + (s.y / 100) * 62} r={s.outcome === "goal" ? 2.3 : 1.5}
                  fill={color(s.outcome)} fillOpacity={s.side === "home" ? 0.9 : 0.55}
                  stroke={s.side === "home" ? "#fff" : "#0f172a"} strokeWidth=".4">
            <title>{`${s.minute}' ${s.player ?? ""}${s.set ? ` (${s.set === "penalty" ? "penal" : s.set === "freekick" ? "tiro libre" : "córner"})` : ""}`}</title>
          </circle>
        ))}
      </svg>
      <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-white/55">
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: "#facc15" }} />Gol</span>
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: "#38bdf8" }} />Atajado</span>
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: "#94a3b8" }} />Fuera</span>
        <span className="text-white/35">Posición aproximada</span>
      </div>
      <p className="mt-3 text-xs font-semibold text-white/60">Remates por tramo de 15 min</p>
      <div className="mt-1.5 space-y-1">
        {perBlock.map((b, i) => (
          <div key={i} className="flex items-center gap-2 text-[10px] text-white/45">
            <span className="w-12 shrink-0">{i * 15}–{Math.min(total, (i + 1) * 15)}'</span>
            <div className="flex h-3 flex-1 justify-end"><div className="h-full rounded-l bg-sky-400/70" style={{ width: `${(b.away / max) * 100}%` }} /></div>
            <div className="h-3 w-px bg-white/20" />
            <div className="flex h-3 flex-1"><div className="h-full rounded-r bg-emerald-400/70" style={{ width: `${(b.home / max) * 100}%` }} /></div>
            <span className="w-8 shrink-0 text-right">{b.away}-{b.home}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

/** Informe táctico: qué pasó antes y después de cada cambio o instrucción del usuario */
function TacticalReportCard({ match }: { match: MatchResult }) {
  const us: "home" | "away" = match.userSide ?? "home";
  const shots = match.shotMap ?? [];
  const total = match.duration ?? 90;
  const goalsAt = (from: number, to: number, side: "home" | "away") =>
    match.events.filter((e) => e.type === "goal" && e.side === side && e.minute > from && e.minute <= to).length;
  const shotsAt = (from: number, to: number, side: "home" | "away") =>
    shots.filter((s) => s.side === side && s.minute > from && s.minute <= to).length;
  const foeSide = us === "home" ? "away" : "home";

  const moves = match.events
    .filter((e) => e.side === us && (e.type === "sub" || e.text.startsWith("Instrucción desde el banquillo")))
    .filter((e) => e.minute > 0);
  if (!moves.length) {
    return (
      <Card title="Informe táctico" subtitle="Cambios e instrucciones">
        <p className="text-xs text-white/50">No hiciste cambios ni instrucciones: el partido se jugó con el plan inicial.</p>
      </Card>
    );
  }
  const rows = moves.map((e) => {
    const win = 12;
    const before = Math.min(win, e.minute);
    const after = Math.min(win, total - e.minute);
    if (before < 5 || after < 5) return { e, verdict: "none" as const, text: "Demasiado cerca del inicio o del final para medir el efecto." };
    const rate = (n: number, mins: number) => (n / mins) * 10;
    const net = (from: number, to: number, mins: number) =>
      rate(shotsAt(from, to, us), mins) - rate(shotsAt(from, to, foeSide), mins) + 3 * (rate(goalsAt(from, to, us), mins) - rate(goalsAt(from, to, foeSide), mins));
    const nb = net(e.minute - before, e.minute, before);
    const na = net(e.minute, e.minute + after, after);
    const d = na - nb;
    const detail = `Remates ${shotsAt(e.minute - before, e.minute, us)}–${shotsAt(e.minute - before, e.minute, foeSide)} antes · ${shotsAt(e.minute, e.minute + after, us)}–${shotsAt(e.minute, e.minute + after, foeSide)} después`;
    return { e, verdict: d > 0.6 ? ("good" as const) : d < -0.6 ? ("bad" as const) : ("flat" as const), text: detail };
  });
  const good = rows.filter((r) => r.verdict === "good").length;
  const bad = rows.filter((r) => r.verdict === "bad").length;
  return (
    <Card title="Informe táctico" subtitle={`${moves.length} decisiones · ${good} mejoraron el partido${bad ? ` · ${bad} empeoraron` : ""}`}>
      <div className="space-y-1.5">
        {rows.map((r, i) => (
          <div key={i} className={`rounded-lg px-3 py-2 text-xs ${
            r.verdict === "good" ? "bg-emerald-500/10 text-emerald-300" :
            r.verdict === "bad" ? "bg-rose-500/10 text-rose-300" : "bg-white/5 text-white/60"}`}>
            <p className="font-semibold">{r.e.minute}' · {r.e.text.replace("Instrucción desde el banquillo — ", "")}</p>
            <p className="mt-0.5 text-[11px] opacity-80">
              {r.verdict === "good" ? "Funcionó. " : r.verdict === "bad" ? "No funcionó. " : r.verdict === "flat" ? "Sin cambio claro. " : ""}{r.text}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10px] text-white/35">Compara los 12 minutos antes y después de cada decisión (remates y goles). Es una guía, no una verdad absoluta.</p>
    </Card>
  );
}
