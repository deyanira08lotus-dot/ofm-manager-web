/**
 * src/pages/LiveMatchPage.tsx — Dirección de partido en vivo (FASE 16).
 * El banquillo: cambios, ajustes tácticos y lectura del encuentro.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { speak } from "@/lib/appearance";
import { chantOf } from "@/game/chants";
import {
  ArrowRightLeft, Check, ChevronsRight, Flag, Gauge, Loader2, Megaphone, Pause, Play, Radio, Timer, Volume2, VolumeX, Zap,
} from "lucide-react";
import { Badge, Bar, Button, Card, EmptyState, Modal, Select } from "@/components/ui";
import { MatchPitch } from "@/components/MatchPitch";
import { Crowd } from "@/components/pitch/crowd";
import { recentComments } from "@/game/commentary";
import { useGame } from "@/state/GameContext";
import { POSITION_MAP } from "@/game/data/traits";
import {
  benchPlayers, conditionOf, dugoutAdvice, halftimeAdvice, MAX_ADJUSTMENTS, MAX_SUBS, momentumLabel,
  onPitchPlayers, viewSideOf, type LivePlayerState,
} from "@/game/livematch";
import { navigate } from "@/lib/router";
import { feedback, vibrate } from "@/lib/sfx";
import { WEATHER, crowdLabel } from "@/game/weather";
import { liveRoundScores, liveTable, spectateGoals } from "@/game/liveRound";
import { QUICK_CHAT } from "@/game/multiplayer";
import type { Tactics } from "@/types";

const EVENT_ICON: Record<string, string> = {
  goal: "⚽", save: "🧤", miss: "😖", card: "🟨", sub: "🔄", injury: "🚑", info: "📣",
};

export default function LiveMatchPage() {
  const {
    world, club, liveMatch, advanceLiveMatch, liveSubstitution, liveTacticChange, finishLiveMatch, abandonLiveMatch,
    pvpWaiting, cancelPvp, startLiveChallenge, pvpChat, pvpSide, sendPvpChat, pvpBreakUntil, soloBreakUntil, pvpStale,
  } = useGame();

  const [auto, setAuto] = useState(false);
  const [speed, setSpeed] = useState<"slow" | "normal" | "fast">("normal");
  const [pauseKey, setPauseKey] = useState(true);
  const [replayKey, setReplayKey] = useState(0);
  const htShown = useRef<string | null>(null);
  const etShown = useRef<string | null>(null);
  const crowd = useRef<Crowd | null>(null);
  const seenPlays = useRef(0);
  const seenEvents = useRef(0);
  const [sound, setSound] = useState<boolean>(() => {
    try { return localStorage.getItem("fm.crowd") === "1"; } catch { return false; }
  });
  const [busy, setBusy] = useState(false);
  const [watchId, setWatchId] = useState<string | null>(null);
  const lastChatAt = useRef(0);
  const [clock, setClock] = useState(() => Date.now());
  const realtime = !!liveMatch; // todos los partidos en vivo corren en tiempo real, sin pausas
  const pauseAuto = () => { if (!realtime) setAuto(false); };
  const isGuestSide = !!liveMatch && liveMatch.viewSide !== undefined && liveMatch.viewSide !== liveMatch.userSide;
  const isHost = realtime && !isGuestSide;
  const breakUntil = liveMatch?.humanSides ? pvpBreakUntil : soloBreakUntil;
  const breakLeft = realtime && liveMatch?.minute === 45 && breakUntil > clock
    ? Math.ceil((breakUntil - clock) / 1000) : 0;
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [subOut, setSubOut] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const lastEventCount = useRef(0);
  const lastMatchId = useRef<string | null>(null);

  const SPEED_DELAYS: Record<typeof speed, { quiet: number; event: number }> = {
    slow: { quiet: 4200, event: 8500 },
    normal: { quiet: 2800, event: 6000 },
    fast: { quiet: 1400, event: 3500 },
  };

  // Al empezar un partido nuevo, reinicia el contador de eventos ya vistos
  useEffect(() => {
    if (liveMatch && liveMatch.id !== lastMatchId.current) {
      lastMatchId.current = liveMatch.id;
      lastEventCount.current = liveMatch.events.length;
    }
  }, [liveMatch]);

  // Reproducción automática: ritmo variable, como en Hattrick/PowerPlay Manager.
  // Los minutos sin nada relevante pasan rápido; cuando ocurre un evento
  // (gol, ocasión, tarjeta...) el motor hace una pausa más larga para poder
  // disfrutarlo antes de seguir.
  // En tiempo real el anfitrión mantiene el reloj en marcha y no se puede pausar
  useEffect(() => {
    if (isHost && liveMatch && !liveMatch.finished && !auto) setAuto(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, liveMatch?.id]);

  // Reloj para la cuenta regresiva del descanso
  useEffect(() => {
    if (!realtime || breakUntil <= 0) return;
    setClock(Date.now());
    const t = window.setInterval(() => setClock(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [realtime, breakUntil]);

  useEffect(() => {
    if (liveMatch?.finished) pauseAuto();
  }, [liveMatch?.finished]);

  // Hinchada: el navegador exige un toque del usuario para sonar, así que se activa con el botón o el primer toque
  useEffect(() => {
    if (!crowd.current) crowd.current = new Crowd();
    const c = crowd.current;
    if (!sound) { c.stop(); return; }
    c.start();
    // El navegador puede dejar el audio en pausa hasta el primer toque: se reanuda ahí
    const arm = () => { c.start(); };
    window.addEventListener("pointerdown", arm, { once: true });
    return () => window.removeEventListener("pointerdown", arm);
  }, [sound]);
  useEffect(() => () => { crowd.current?.stop(); }, []);

  useEffect(() => {
    const c = crowd.current;
    if (!liveMatch || !c || !c.running) { seenPlays.current = liveMatch?.plays?.length ?? 0; seenEvents.current = liveMatch?.events.length ?? 0; return; }
    const plays = liveMatch.plays ?? [];
    const fresh = plays.slice(seenPlays.current);
    seenPlays.current = plays.length;
    if (fresh.length > 3) return; // salto grande (+5 min, final): sin ruido
    for (const pl of fresh) {
      if (pl.set !== "penalty") c.thud(pl.outcome === "goal" ? 1 : 0.7);
      if (pl.outcome === "goal") { c.roar(); if (pl.side === liveMatch.viewSide || pl.side === liveMatch.userSide) c.drums(); }
      else if (pl.outcome === "save" || pl.outcome === "corner") c.gasp();
      else if (pl.outcome === "miss") c.groan();
    }
    const evs = liveMatch.events;
    const freshEv = evs.slice(seenEvents.current);
    seenEvents.current = evs.length;
    if (freshEv.length <= 3) {
      if (freshEv.some((e) => e.text.includes("PENAL para"))) c.penalty();
      else if (freshEv.some((e) => e.type === "card")) c.foul();
    }
    if (liveMatch.minute === 46 && !liveMatch.finished) c.whistle(false);
    if (liveMatch.minute === 45 || liveMatch.minute === 90 || liveMatch.finished) c.whistle(liveMatch.finished);
    c.setIntensity(Math.min(1, (Math.abs(liveMatch.momentum) / 100) + (liveMatch.minute > 75 ? 0.25 : 0)));
  }, [liveMatch]);

  // Vibración y sonido de la app: gol propio / gol recibido / pitido final
  const sfxPlays = useRef(0);
  const sfxFinished = useRef(false);
  useEffect(() => {
    if (!liveMatch) { sfxPlays.current = 0; sfxFinished.current = false; return; }
    const plays = liveMatch.plays ?? [];
    const fresh = plays.slice(sfxPlays.current);
    sfxPlays.current = plays.length;
    if (fresh.length <= 3) {
      for (const pl of fresh) {
        if (pl.outcome !== "goal") continue;
        if (pl.side === (liveMatch.viewSide ?? liveMatch.userSide)) {
          // el rugido del estadio ya suena si el ambiente está activo
          if (crowd.current?.running) vibrate([120, 60, 120, 60, 320]); else feedback.goal();
        } else feedback.concededGoal();
      }
    }
    if (liveMatch.finished && !sfxFinished.current) {
      sfxFinished.current = true;
      if (fresh.length <= 3) { if (crowd.current?.running) vibrate([200, 80, 200]); else feedback.whistle(); }
    }
  }, [liveMatch]);

  // Lectura en voz alta del relato (si está activada en Ajustes)
  const spokenEv = useRef(0);
  useEffect(() => {
    if (!liveMatch) { spokenEv.current = 0; return; }
    const evs = liveMatch.events ?? [];
    const fresh = evs.slice(spokenEv.current);
    spokenEv.current = evs.length;
    const last = fresh.filter((e) => e.type !== "info" || /Instrucción|Descanso|Final/i.test(e.text)).slice(-1)[0];
    if (last && fresh.length <= 3) speak(`Minuto ${last.minute}. ${last.text}`);
  }, [liveMatch]);

  useEffect(() => {
    feedRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [liveMatch?.minute]);

  // El consejo del descanso se guarda para poder releerlo después del entretiempo
  const [htAdvice, setHtAdvice] = useState<{ id: string; items: ReturnType<typeof halftimeAdvice>; hidden: boolean } | null>(null);
  useEffect(() => {
    if (liveMatch && liveMatch.minute === 45 && htAdvice?.id !== liveMatch.id) {
      setHtAdvice({ id: liveMatch.id, items: halftimeAdvice(liveMatch), hidden: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveMatch?.id, liveMatch?.minute]);

  const advice = useMemo(() => (liveMatch ? dugoutAdvice(liveMatch) : []), [liveMatch]);
  const comments = useMemo(() => (liveMatch ? recentComments(liveMatch, 4) : []), [liveMatch]);
  function toggleSound() {
    const v = !sound;
    setSound(v);
    try { localStorage.setItem("fm.crowd", v ? "1" : "0"); } catch { /* sin storage */ }
    if (v) { crowd.current ??= new Crowd(); crowd.current.start(); }
  }

  if (!liveMatch && pvpWaiting) {
    return (
      <Card title="Esperando al rival" subtitle={pvpWaiting.rivalName}>
        <div className="space-y-3 px-1 py-2 text-sm text-white/70">
          <p>Abriste el partido. Cuando {pvpWaiting.rivalName} toque «Unirme al partido» en su Calendario, empieza el amistoso.</p>
          <div className="flex items-center gap-2 text-white/50"><Loader2 size={16} className="animate-spin" /> Esperando…</div>
          <Button variant="ghost" onClick={() => { cancelPvp(); navigate("/calendario"); }}>Cancelar y volver</Button>
          <Button variant="outline" onClick={async () => { const id = pvpWaiting.challengeId; cancelPvp(); await startLiveChallenge(id); }}>
            No esperar: jugar ahora contra un equipo de su nivel
          </Button>
        </div>
      </Card>
    );
  }

  if (!liveMatch) {
    return (
      <EmptyState
        icon={<Radio />}
        title="No hay ningún partido en directo"
        text="Ve a la sección Liga y elige «Dirigir en directo» para sentarte en el banquillo."
        action={<Button className="mt-3" onClick={() => navigate("/liga")}>Ir a la Liga</Button>}
      />
    );
  }

  const us = viewSideOf(liveMatch);
  const isGuest = liveMatch.viewSide !== undefined && liveMatch.viewSide !== liveMatch.userSide;
  const mom = isGuest ? -liveMatch.momentum : liveMatch.momentum;
  const pitch = onPitchPlayers(liveMatch, us);
  const bench = benchPlayers(liveMatch, us);
  const tactics = liveMatch.teams[us].tactics;
  const shown = [...liveMatch.events].reverse();
  const subsLeft = MAX_SUBS - liveMatch.subsUsed[us];
  const adjLeft = MAX_ADJUSTMENTS - (liveMatch.adjBy ? liveMatch.adjBy[us] : liveMatch.adjustments);
  const outPlayer = subOut ? liveMatch.squads[us][subOut] : null;

  function doSub(inId: string) {
    if (!subOut) return;
    const err = liveSubstitution(subOut, inId);
    setMsg(err ? { text: err, ok: false } : { text: "Cambio realizado.", ok: true });
    setSubOut(null);
  }

  function doTactic(patch: Partial<Tactics>) {
    const err = liveTacticChange(patch);
    setMsg(err ? { text: err, ok: false } : { text: "Instrucción transmitida al campo.", ok: true });
  }

  async function finish() {
    setBusy(true);
    try {
      const res = await finishLiveMatch();
      if (res) {
        try { sessionStorage.setItem("fm.report", res.id); } catch { /* sin storage */ }
        navigate("/partido");
      }
    } finally { setBusy(false); }
  }

  const PlayerRow = ({ s, action }: { s: LivePlayerState; action?: React.ReactNode }) => {
    const cond = conditionOf(s);
    return (
      <div className="flex items-center gap-2 rounded-lg bg-white/4 px-2.5 py-1.5">
        <span className="w-8 shrink-0 text-[10px] font-semibold text-white/40">
          {POSITION_MAP[s.player.position]?.short ?? s.player.position}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm">
          {s.player.name}
          {s.goals > 0 && <span className="ml-1">{"⚽".repeat(Math.min(3, s.goals))}</span>}
          {s.yellow > 0 && <span className="ml-1">🟨</span>}
          {s.red > 0 && <span className="ml-1">🟥</span>}
        </span>
        <div className="w-14 shrink-0">
          <Bar value={cond} />
        </div>
        <span className={`w-8 shrink-0 text-right text-[11px] font-bold ${cond < 45 ? "text-rose-500" : cond < 65 ? "text-amber-600" : "text-white/50"}`}>
          {Math.round(cond)}%
        </span>
        {action}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Marcador */}
      <div className="overflow-hidden rounded-3xl border border-white/8 bg-gradient-to-b from-ink-850 to-ink-900/80 shadow-[0_6px_18px_-12px_rgba(22,32,46,0.3)]">
        <div className="px-4 py-2.5 text-center text-[11px] uppercase tracking-widest text-white/35">
          {liveMatch.competition} · {liveMatch.finished ? "FINALIZADO" : liveMatch.minute > 90 ? "PRÓRROGA" : "EN DIRECTO"}
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 pb-3">
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl text-xs font-black text-[#fff] shadow-md"
                 style={{ background: `linear-gradient(135deg, ${liveMatch.teams.home.colors.primary}, ${liveMatch.teams.home.colors.secondary})` }}>
              {liveMatch.teams.home.short}
            </div>
            <p className="text-center text-xs font-semibold">{liveMatch.teams.home.name}</p>
          </div>
          <div className="text-center">
            <p className="text-4xl font-black tabular-nums">{liveMatch.goals.home} - {liveMatch.goals.away}</p>
            <p className="mt-0.5 text-sm font-bold text-turf-300">{liveMatch.minute}'</p>
            {liveMatch.shootout && (
              <p className="text-[11px] font-bold text-amber-300">Penales {liveMatch.shootout.home}-{liveMatch.shootout.away}</p>
            )}
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl text-xs font-black text-[#fff] shadow-md"
                 style={{ background: `linear-gradient(135deg, ${(liveMatch.teams.away.isUser && club?.awayColors ? club.awayColors : liveMatch.teams.away.colors).primary}, ${(liveMatch.teams.away.isUser && club?.awayColors ? club.awayColors : liveMatch.teams.away.colors).secondary})` }}>
              {liveMatch.teams.away.short}
            </div>
            <p className="text-center text-xs font-semibold">{liveMatch.teams.away.name}</p>
          </div>
        </div>

        {/* Inercia del partido */}
        <div className="px-4 pb-3">
          <div className="mb-1 flex justify-between text-[10px] uppercase tracking-wider text-white/35">
            <span>Rival</span>
            <span className="font-bold text-white/60">{momentumLabel(mom)}</span>
            <span>Nosotros</span>
          </div>
          <div className="relative h-2 overflow-hidden rounded-full bg-white/8">
            <div className="absolute inset-y-0 left-1/2 w-px bg-white/25" />
            <div
              className={`absolute inset-y-0 ${mom >= 0 ? "bg-turf-500" : "bg-rose-500"}`}
              style={
                mom >= 0
                  ? { left: "50%", width: `${Math.min(50, mom / 2)}%` }
                  : { right: "50%", width: `${Math.min(50, Math.abs(mom) / 2)}%` }
              }
            />
          </div>
        </div>

        <div className="h-1 w-full bg-white/6">
          <div className="h-full bg-turf-500 transition-all" style={{ width: `${(liveMatch.minute / (liveMatch.endMinute ?? 90)) * 100}%` }} />
        </div>

        {/* Controles */}
        <div className="flex flex-wrap items-center justify-center gap-2 p-3">
          <button onClick={toggleSound} title="Hinchada"
                  className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${sound ? "border-turf-500/40 bg-turf-500/15 text-turf-300" : "border-white/10 bg-white/4 text-white/50"}`}>
            {sound ? <Volume2 size={13} /> : <VolumeX size={13} />} Hinchada
          </button>
          {!liveMatch.finished && isGuestSide && pvpStale && (
            <Button size="sm" variant="outline" onClick={() => { abandonLiveMatch(); navigate("/liga"); }}>
              El rival parece desconectado · Salir
            </Button>
          )}
          {!liveMatch.finished && realtime ? (
            <p className="px-2 text-center text-xs text-white/50">
              Partido en tiempo real{liveMatch.humanSides ? " contra otro manager" : ""}: el reloj no se detiene. Podés hacer cambios e instrucciones cuando quieras. Solo hay un descanso de 30 segundos en el entretiempo.
            </p>
          ) : !liveMatch.finished ? (
            <>
              <Button size="sm" variant={auto ? "subtle" : "primary"} onClick={() => setAuto((v) => !v)}>
                {auto ? <Pause size={14} /> : <Play size={14} />} {auto ? "Pausar" : "Reanudar"}
              </Button>
              <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/4 p-1">
                <Gauge size={13} className="ml-1 text-white/35" />
                {([["slow", "Lento"], ["normal", "Normal"], ["fast", "Rápido"]] as const).map(([key, label]) => (
                  <button key={key} onClick={() => setSpeed(key)}
                          className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                            speed === key ? "bg-turf-500 text-[#fff]" : "text-white/50 hover:text-white/80"}`}>
                    {label}
                  </button>
                ))}
              </div>
              <Button size="sm" variant="outline" onClick={() => { pauseAuto(); advanceLiveMatch(liveMatch.minute + 5); }}>
                <ChevronsRight size={14} /> +5 min
              </Button>
              <Button size="sm" variant="outline" onClick={() => { pauseAuto(); advanceLiveMatch(liveMatch.minute < 45 ? 45 : (liveMatch.endMinute ?? 90)); }}>
                <Timer size={14} /> {liveMatch.minute < 45 ? "Al descanso" : liveMatch.minute >= 90 ? "Al final de la prórroga" : "Al final"}
              </Button>
            </>
          ) : (
            <Button size="lg" onClick={finish} disabled={busy}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Flag size={16} />} Confirmar resultado
            </Button>
          )}
        </div>
      </div>

      {!liveMatch.finished && (liveMatch.weather || liveMatch.crowdMood !== undefined) && (
        <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
          {liveMatch.weather && (
            <span title={WEATHER[liveMatch.weather].desc} className="rounded-full border border-white/10 bg-white/4 px-2.5 py-1">
              {WEATHER[liveMatch.weather].icon} {WEATHER[liveMatch.weather].label}
            </span>
          )}
          {!liveMatch.neutral && liveMatch.crowdMood !== undefined && (
            <span className="rounded-full border border-white/10 bg-white/4 px-2.5 py-1">
              {crowdLabel(liveMatch.crowdMood).icon} {crowdLabel(liveMatch.crowdMood).text}
            </span>
          )}
        </div>
      )}

      {/* Jornada en vivo: otros partidos y tabla provisional */}
      {liveMatch.fixtureId && world && (() => {
        const mine = { hg: liveMatch.goals.home, ag: liveMatch.goals.away };
        const rows = liveRoundScores(world, liveMatch.round ?? world.round, liveMatch.fixtureId, liveMatch.minute, mine);
        if (rows.length < 2) return null;
        const table = liveTable(world, rows);
        const myId = club?.id;
        return (
          <Card title="Jornada en vivo" subtitle={`Min ${liveMatch.minute}' · los demás partidos van al mismo reloj`}>
            <div className="space-y-1">
              {rows.map((r) => (
                <button key={r.id} disabled={r.mine} onClick={() => setWatchId(r.id)} className={`grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-lg px-2 py-1 text-left text-xs ${r.mine ? "bg-turf-500/10 font-bold" : "hover:bg-white/5"}`}>
                  <span className="truncate text-right">{r.homeName}</span>
                  <span className="rounded bg-white/8 px-2 py-0.5 font-black tabular-nums">{r.hg} - {r.ag}</span>
                  <span className="truncate">{r.awayName}</span>
                </button>
              ))}
            </div>
            <p className="mt-1 text-[10px] text-white/35">Toca un partido para seguirlo como espectador.</p>
            <p className="mb-1 mt-3 text-[10px] font-bold uppercase tracking-wider text-white/35">Tabla provisional</p>
            <div className="space-y-0.5">
              {table.slice(0, 12).map((r, i) => (
                <div key={r.clubId} className={`grid grid-cols-[1.5rem_1fr_2rem_2.5rem] items-center gap-1 rounded px-2 py-0.5 text-xs ${r.clubId === myId ? "bg-turf-500/10 font-bold" : ""}`}>
                  <span className="text-white/40">{i + 1}</span>
                  <span className="truncate">{r.name}</span>
                  <span className="text-center tabular-nums text-white/50">{r.gf - r.ga > 0 ? "+" : ""}{r.gf - r.ga}</span>
                  <span className="text-right font-black tabular-nums">{r.points}</span>
                </div>
              ))}
            </div>
          </Card>
        );
      })()}

      <Modal open={!!watchId} onClose={() => setWatchId(null)} title="Partido de la jornada">
        {watchId && world && liveMatch && (() => {
          const sp = spectateGoals(world, watchId, liveMatch.minute);
          if (!sp) return null;
          const last = sp.goals[sp.goals.length - 1];
          return (
            <div className="space-y-3">
              <p className="text-center text-[11px] uppercase tracking-widest text-white/40">{liveMatch.minute >= 90 ? "FINAL" : `${liveMatch.minute}'`}</p>
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
                <span className="text-sm font-bold">{sp.homeName}</span>
                <span className="rounded-lg bg-white/8 px-3 py-1 text-2xl font-black tabular-nums">{last ? last.score[0] : 0} - {last ? last.score[1] : 0}</span>
                <span className="text-sm font-bold">{sp.awayName}</span>
              </div>
              <div className="space-y-1">
                {sp.goals.length === 0 && <p className="text-center text-xs text-white/45">Todavía sin goles…</p>}
                {[...sp.goals].reverse().map((g, i) => (
                  <p key={i} className="rounded-lg bg-white/4 px-3 py-1.5 text-xs">
                    ⚽ <b>{g.minute}'</b> Gol de {g.scorer} ({g.side === "home" ? sp.homeName : sp.awayName}) · {g.score[0]}-{g.score[1]}
                  </p>
                ))}
              </div>
              <p className="text-[10px] text-white/30">Se actualiza solo con el reloj de tu partido.</p>
            </div>
          );
        })()}
      </Modal>

      {/* Campo visual */}
      {liveMatch.minute === 45 && !liveMatch.finished && (() => {
        const mine = liveMatch.stats[us];
        const theirs = liveMatch.stats[us === "home" ? "away" : "home"];
        const rows: [string, number, number][] = [
          ["Posesión %", mine.possession, theirs.possession],
          ["Tiros", mine.shots, theirs.shots],
          ["A puerta", mine.onTarget, theirs.onTarget],
          ["Córners", mine.corners, theirs.corners],
          ["Faltas", mine.fouls, theirs.fouls],
        ];
        return (
          <Card
            title="Descanso · resumen del primer tiempo"
            subtitle={realtime ? (breakLeft > 0 ? `La segunda parte empieza en ${breakLeft} s` : "Empieza la segunda parte…") : "Hacé cambios e instrucciones y tocá Reanudar"}
          >
            <div className="space-y-1.5">
              {rows.map(([label, a, b]) => (
                <div key={label} className="grid grid-cols-[3rem_1fr_3rem] items-center gap-2 text-sm">
                  <span className="text-right font-bold tabular-nums">{a}</span>
                  <span className="text-center text-[11px] uppercase tracking-wider text-white/40">{label}</span>
                  <span className="font-bold tabular-nums">{b}</span>
                </div>
              ))}
              <p className="pt-1 text-center text-[11px] text-white/40">Nosotros · Rival</p>
              {realtime && breakLeft > 0 && (
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full bg-amber-400 transition-all" style={{ width: `${(breakLeft / 30) * 100}%` }} />
                </div>
              )}
              <div className="mt-3 space-y-1.5 border-t border-white/8 pt-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white/45"><Megaphone size={12} /> Tu ayudante de entrenador</p>
                {halftimeAdvice(liveMatch).map((a, i) => (
                  <p key={i} className={`rounded-lg px-3 py-2 text-xs ${
                    a.tone === "bad" ? "bg-rose-500/10 text-rose-300" :
                    a.tone === "warn" ? "bg-amber-500/10 text-amber-300" : "bg-emerald-500/10 text-emerald-300"}`}>
                    {a.text}
                  </p>
                ))}
              </div>
            </div>
          </Card>
        );
      })()}

      {liveMatch.minute !== 45 && htAdvice && htAdvice.id === liveMatch.id && !htAdvice.hidden && (
        <Card
          title={<span className="flex items-center gap-2"><Megaphone size={15} /> Consejo del descanso</span>}
          subtitle="Se queda aquí hasta que lo cierres"
          action={<Button size="sm" variant="ghost" onClick={() => setHtAdvice({ ...htAdvice, hidden: true })}>Cerrar</Button>}
        >
          <div className="space-y-1.5">
            {htAdvice.items.map((a, i) => (
              <p key={i} className={`rounded-lg px-3 py-2 text-xs ${
                a.tone === "bad" ? "bg-rose-500/10 text-rose-300" :
                a.tone === "warn" ? "bg-amber-500/10 text-amber-300" : "bg-emerald-500/10 text-emerald-300"}`}>
                {a.text}
              </p>
            ))}
          </div>
        </Card>
      )}

      <MatchPitch
        state={liveMatch} speed={speed} replayKey={replayKey}
        selectedId={subOut}
        onPlayerTap={(id) => {
          if (liveMatch.finished) return;
          if (subsLeft <= 0) { setMsg({ text: "No te quedan cambios.", ok: false }); return; }
          pauseAuto();
          setSubOut(id);
        }}
      />
      {!liveMatch.finished && (
        <div className="flex items-center justify-between gap-2 text-[11px] text-white/40">
          <span>Tocá a uno de tus jugadores en el campo para cambiarlo.</span>
          {(liveMatch.plays ?? []).some((p) => p.outcome === "goal") && (
            <button
              onClick={() => { pauseAuto(); setReplayKey((k) => k + 1); }}
              className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1.5 font-semibold text-white/70 hover:bg-white/20"
            >
              Repetir último gol
            </button>
          )}
        </div>
      )}

      {comments.length > 0 && (
        <div className="space-y-1 rounded-2xl border border-white/8 bg-ink-900/50 px-3 py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-widest text-white/35">Relato</p>
          {comments.map((c, i) => (
            <p key={`${c.minute}-${i}`}
               className={`text-[13px] leading-snug ${i === 0 ? "font-semibold" : "opacity-60"} ${
                 c.tone === "hot" ? "text-amber-200" : c.tone === "warm" ? "text-white/80" : "text-white/55"}`}>
              <span className="mr-1.5 text-[11px] tabular-nums text-white/35">{c.minute}'</span>{c.text}
            </p>
          ))}
        </div>
      )}

      {liveMatch.shootout && (
        <Card title="Tanda de penales" subtitle={`${liveMatch.teams[liveMatch.shootout.winner].name} gana ${Math.max(liveMatch.shootout.home, liveMatch.shootout.away)}-${Math.min(liveMatch.shootout.home, liveMatch.shootout.away)}`}>
          <div className="space-y-2">
            {(["home", "away"] as const).map((side) => (
              <div key={side}>
                <p className="mb-1 text-[11px] font-semibold text-white/60">{liveMatch.teams[side].name}</p>
                <div className="flex flex-wrap gap-1.5">
                  {liveMatch.shootout!.kicks.filter((k) => k.side === side).map((k, i) => (
                    <span key={i} title={k.name}
                          className={`rounded-lg px-2 py-1 text-[11px] font-bold ${k.scored ? "bg-turf-500/20 text-turf-300" : "bg-rose-500/20 text-rose-300"}`}>
                      {k.scored ? "⚽" : "✕"} {k.name.split(" ").slice(-1)[0]}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {liveMatch.humanSides && (
        <Card title="Chat con el rival" subtitle="Mensajes rápidos">
          <div className="space-y-2">
            {pvpChat.length > 0 && (
              <div className="max-h-28 space-y-1 overflow-y-auto">
                {[...pvpChat].filter((m) => QUICK_CHAT.includes(m.text)).slice(-6).map((m) => (
                  <p key={m.id} className={`rounded-lg px-2.5 py-1 text-xs ${m.side === pvpSide ? "ml-8 bg-turf-500/15 text-turf-200" : "mr-8 bg-white/8 text-white/75"}`}>
                    <b className="mr-1 text-[10px] uppercase text-white/40">{m.side === pvpSide ? "Tú" : liveMatch.teams[m.side].short}</b>{m.text}
                  </p>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CHAT.map((t) => (
                <button key={t}
                        onClick={() => {
                          if (Date.now() - lastChatAt.current < 2000) return;
                          lastChatAt.current = Date.now();
                          const err = sendPvpChat(t);
                          if (err) setMsg({ text: err, ok: false });
                        }}
                        className="rounded-full bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-white/20">
                  {t}
                </button>
              ))}
            </div>
          </div>
        </Card>
      )}

      {msg && (
        <p className={`rounded-xl border px-4 py-2 text-sm ${msg.ok ? "border-turf-500/40 bg-turf-500/10 text-turf-300" : "border-rose-500/30 bg-rose-500/10 text-rose-300"}`}>
          {msg.text}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
        {/* Banquillo */}
        <div className="space-y-4">
          <Card title="Sobre el campo" subtitle={`${pitch.length} jugadores · ${subsLeft} cambio(s) disponible(s)`}>
            <div className="space-y-1.5">
              {pitch.map((s) => (
                <PlayerRow key={s.player.id} s={s}
                  action={
                    !liveMatch.finished && subsLeft > 0 ? (
                      <button onClick={() => { pauseAuto(); setSubOut(s.player.id); }}
                              className="shrink-0 rounded-md bg-white/10 px-1.5 py-1 text-[10px] font-semibold hover:bg-white/20">
                        <ArrowRightLeft size={11} />
                      </button>
                    ) : null
                  } />
              ))}
            </div>
          </Card>

          <Card title="Instrucciones desde el banquillo" subtitle={`${adjLeft} ajuste(s) restante(s)`}>
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {([
                  ["🔥 Atacar", { mentality: "Muy ofensiva", pressing: 80, tempo: 75, width: 65 }],
                  ["⚖️ Normal", { mentality: "Equilibrada", pressing: 50, tempo: 50, width: 50 }],
                  ["🛡️ Cerrar", { mentality: "Muy defensiva", pressing: 30, tempo: 30, width: 40 }],
                ] as [string, Partial<Tactics>][]).map(([label, patch]) => (
                  <button key={label} disabled={liveMatch.finished || adjLeft <= 0} onClick={() => doTactic(patch)}
                          className="rounded-xl border border-white/10 bg-white/5 px-1 py-2 text-xs font-bold hover:bg-white/10 disabled:opacity-40">
                    {label}
                  </button>
                ))}
              </div>
              <p className="-mt-1 text-[10px] text-white/35">Un plan completo cuenta como un solo ajuste.</p>
              <Select label="Mentalidad" value={tactics.mentality} disabled={liveMatch.finished || adjLeft <= 0}
                      onChange={(e) => doTactic({ mentality: e.target.value as Tactics["mentality"] })}>
                {["Muy defensiva", "Defensiva", "Equilibrada", "Ofensiva", "Muy ofensiva"].map((m) => <option key={m}>{m}</option>)}
              </Select>

              <div className="grid grid-cols-3 gap-2">
                {([
                  ["pressing", "Presión"],
                  ["tempo", "Ritmo"],
                  ["width", "Amplitud"],
                ] as const).map(([key, label]) => (
                  <div key={key} className="rounded-xl bg-white/4 p-2 text-center">
                    <p className="text-[10px] uppercase text-white/35">{label}</p>
                    <p className="text-sm font-bold">{tactics[key]}</p>
                    <div className="mt-1 flex gap-1">
                      <button disabled={liveMatch.finished || adjLeft <= 0}
                              onClick={() => doTactic({ [key]: Math.max(0, tactics[key] - 15) } as Partial<Tactics>)}
                              className="flex-1 rounded bg-white/10 py-0.5 text-[11px] font-bold hover:bg-white/20 disabled:opacity-40">−</button>
                      <button disabled={liveMatch.finished || adjLeft <= 0}
                              onClick={() => doTactic({ [key]: Math.min(100, tactics[key] + 15) } as Partial<Tactics>)}
                              className="flex-1 rounded bg-white/10 py-0.5 text-[11px] font-bold hover:bg-white/20 disabled:opacity-40">+</button>
                    </div>
                  </div>
                ))}
              </div>
              {([
                ["buildUp", "Estilo de juego", ["Posesión", "Equilibrado", "Contraataque", "Balón largo"], "Equilibrado"],
                ["attackZone", "Zona de ataque", ["Bandas", "Mixto", "Centro"], "Mixto"],
                ["defLine", "Línea defensiva", ["Baja", "Media", "Alta"], "Media"],
              ] as const).map(([key, label, opts, def]) => (
                <div key={key}>
                  <p className="mb-1 text-[10px] uppercase text-white/35">{label}</p>
                  <div className="flex flex-wrap gap-1">
                    {opts.map((o) => {
                      const cur = (tactics[key] ?? def) === o;
                      return (
                        <button key={o} disabled={liveMatch.finished || adjLeft <= 0 || cur}
                                onClick={() => doTactic({ [key]: o } as Partial<Tactics>)}
                                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${cur ? "bg-emerald-500 text-black" : "bg-white/10 hover:bg-white/20 disabled:opacity-40"}`}>
                          {o}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <label className={`flex items-center gap-2 text-[11px] text-white/50 ${realtime ? "hidden" : ""}`}>
                <input type="checkbox" checked={pauseKey} onChange={(e) => setPauseKey(e.target.checked)} />
                Pausar automáticamente en goles, lesiones y rojas
              </label>
              <p className="text-[11px] text-white/35">
                Cada instrucción cuenta como un ajuste y afecta al resto del partido de forma inmediata.
              </p>
            </div>
          </Card>

          <Card title={<span className="flex items-center gap-2"><Megaphone size={15} /> Tu segundo entrenador</span>}>
            <div className="space-y-1.5">
              {advice.map((a, i) => (
                <p key={i} className={`rounded-lg px-3 py-2 text-xs ${
                  a.tone === "bad" ? "bg-rose-500/10 text-rose-600" :
                  a.tone === "warn" ? "bg-amber-500/10 text-amber-700" : "bg-emerald-500/10 text-emerald-700"}`}>
                  {a.text}
                </p>
              ))}
            </div>
          </Card>
        </div>

        {/* Narración y estadísticas */}
        <div className="space-y-4">
          {(() => {
            const ch = chantOf(club?.chant);
            const lg = [...liveMatch.events].reverse().find((e) => e.type === "goal");
            if (!ch || !lg || lg.side !== (liveMatch.viewSide ?? liveMatch.userSide) || liveMatch.minute - lg.minute > 2) return null;
            return <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center text-sm font-bold text-amber-700">{ch.icon} {ch.line}</p>;
          })()}
          <Card title="Narración" subtitle={`${liveMatch.events.length} eventos`}>
            <div ref={feedRef} className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
              {shown.map((e, i) => (
                <div key={i} className={`fm-fade flex gap-2.5 rounded-xl border p-2.5 ${
                  e.type === "goal" ? "border-turf-500/40 bg-turf-500/10" :
                  e.type === "card" ? "border-amber-500/25 bg-amber-500/8" :
                  e.type === "injury" ? "border-rose-500/25 bg-rose-500/8" : "border-white/6 bg-ink-900/40"}`}>
                  <span className="w-8 shrink-0 text-right text-xs font-bold tabular-nums text-white/40">{e.minute}'</span>
                  <span>{EVENT_ICON[e.type]}</span>
                  <p className="min-w-0 flex-1 text-sm text-white/65">{e.text}</p>
                  <span className="shrink-0 text-[11px] font-semibold tabular-nums text-white/35">{e.score[0]}-{e.score[1]}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Estadísticas">
            <div className="space-y-2.5">
              {([
                ["Posesión %", liveMatch.stats.home.possession, liveMatch.stats.away.possession],
                ["Remates", liveMatch.stats.home.shots, liveMatch.stats.away.shots],
                ["A puerta", liveMatch.stats.home.onTarget, liveMatch.stats.away.onTarget],
                ["xG", liveMatch.stats.home.xg, liveMatch.stats.away.xg],
                ["Córners", liveMatch.stats.home.corners, liveMatch.stats.away.corners],
                ["Faltas", liveMatch.stats.home.fouls, liveMatch.stats.away.fouls],
              ] as const).map(([label, h, a]) => {
                const total = (h as number) + (a as number) || 1;
                return (
                  <div key={label}>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold tabular-nums">{h}</span>
                      <span className="text-white/40">{label}</span>
                      <span className="font-semibold tabular-nums">{a}</span>
                    </div>
                    <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-white/8">
                      <div className="bg-turf-500" style={{ width: `${((h as number) / total) * 100}%` }} />
                      <div className="bg-sky-500/70" style={{ width: `${((a as number) / total) * 100}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {!liveMatch.finished && (
            <Card>
              <div className="flex flex-wrap items-center gap-3">
                <p className="min-w-0 flex-1 text-xs text-white/45">
                  {liveMatch.humanSides ? "Si abandonás, el rival se queda sin partido: usalo solo si no podés seguir." : "Si abandonás, el partido no se juega ni cuenta."}
                </p>
                <Button variant="ghost" size="sm" onClick={() => { abandonLiveMatch(); navigate("/liga"); }}>
                  Abandonar
                </Button>
                {!realtime && (
                  <Button variant="outline" size="sm" onClick={() => { pauseAuto(); advanceLiveMatch(120); }}>
                    <Zap size={13} /> Terminar ya
                  </Button>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Modal de cambio */}
      <Modal open={!!outPlayer} onClose={() => setSubOut(null)} title="Realizar cambio">
        {outPlayer && (
          <div className="space-y-4">
            <div className="rounded-xl bg-rose-500/8 p-3">
              <p className="text-[10px] uppercase tracking-wider text-white/35">Sale del campo</p>
              <p className="font-bold">{outPlayer.player.name}</p>
              <p className="text-xs text-white/45">
                {POSITION_MAP[outPlayer.player.position].label} · {outPlayer.minutesPlayed}' jugados ·
                condición {Math.round(conditionOf(outPlayer))}%
              </p>
            </div>

            <div>
              <p className="mb-2 text-[10px] uppercase tracking-wider text-white/35">Elige el relevo</p>
              {bench.length === 0 ? (
                <p className="py-4 text-center text-sm text-white/40">No quedan suplentes disponibles.</p>
              ) : (
                <div className="space-y-1.5">
                  {bench.map((s) => (
                    <button key={s.player.id} onClick={() => doSub(s.player.id)}
                            className="flex w-full items-center gap-3 rounded-xl border border-white/8 bg-ink-900/40 p-2.5 text-left hover:border-turf-500/40">
                      <Badge className="border-white/10 bg-white/5 text-white/50">
                        {POSITION_MAP[s.player.position].short}
                      </Badge>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{s.player.name}</p>
                        <p className="text-[11px] text-white/40">
                          Nivel {Math.round(s.player.overall)} · {Math.round(s.player.fitness)}% de condición
                        </p>
                      </div>
                      <Check size={15} className="text-turf-400" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <Button variant="outline" className="w-full" onClick={() => setSubOut(null)}>Cancelar</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
