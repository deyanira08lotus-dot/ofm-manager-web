/**
 * src/components/MatchPitch.tsx
 * Campo vertical animado del partido en directo (canvas).
 * El equipo del usuario ataca siempre hacia arriba. Cada minuto, el motor
 * genera una jugada (circulación, ataque por banda, contraataque...) y el
 * campo la dibuja con pases, conducciones y el remate.
 */
import { useEffect, useRef } from "react";
import { FORMATIONS } from "@/game/data/traits";
import type { LiveMatchState, Side } from "@/game/livematch";
import { onPitchPlayers, viewSideOf } from "@/game/livematch";
import { PitchEngine, slotBase, type PitchPlayerInfo, type Role } from "./pitch/PitchEngine";

type Speed = "slow" | "normal" | "fast";

const PLAY_MS: Record<Speed, number> = { slow: 3600, normal: 2400, fast: 1100 };

const ROUTE_LABEL: Record<string, string> = {
  posesion: "juego asociado",
  bandas: "ataque por la banda",
  centro: "ataque por el centro",
  contra: "contraataque",
  largo: "balón largo",
};

function playGoalSound() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      const start = now + i * 0.09;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.22, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    });
    window.setTimeout(() => ctx.close(), 900);
  } catch {
    // sin audio: silencio
  }
}

function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Asigna cada jugador en cancha a una ranura de la formación (los suplentes heredan la del que sale) */
export const NUM_POOL: Record<Role, number[]> = {
  G: [1, 13, 12],
  D: [2, 3, 4, 5, 6, 15, 16, 24],
  M: [6, 8, 10, 14, 17, 18, 20, 21, 22],
  F: [7, 9, 11, 19, 23, 25, 26],
};

/** Número de camiseta único por equipo: el de la ranura si está libre, si no el siguiente libre de su línea */
export function shirtNumber(numMap: Map<string, number>, id: string, preferred: number, role: Role): number {
  const have = numMap.get(id);
  if (have) return have;
  const taken = new Set(numMap.values());
  let n = preferred;
  if (taken.has(n)) n = NUM_POOL[role].find((x) => !taken.has(x)) ?? 0;
  if (!n) { n = 27; while (taken.has(n)) n++; }
  numMap.set(id, n);
  return n;
}

function buildSquad(state: LiveMatchState, side: Side, slotMap: Map<string, string>, numMap: Map<string, number>): PitchPlayerInfo[] {
  const team = state.teams[side];
  const formation = FORMATIONS[team.tactics.formation] ? team.tactics.formation : "4-4-2";
  const slots = FORMATIONS[formation];
  if (slotMap.size === 0) {
    team.starters.forEach((p, i) => slotMap.set(p.id, slots[i] ?? "CM1"));
    // Reparte los dorsales de los titulares de una vez para que no se repita ninguno
    team.starters.forEach((p) => { const b = slotBase(slotMap.get(p.id) ?? "CM1"); shirtNumber(numMap, p.id, b.num, b.role); });
  }

  const on = onPitchPlayers(state, side);
  const onIds = new Set(on.map((s) => s.player.id));
  const free = [...slotMap.entries()].filter(([id]) => !onIds.has(id)).map(([, slot]) => slot);
  const used = new Set(on.map((s) => slotMap.get(s.player.id)).filter(Boolean) as string[]);

  const out: PitchPlayerInfo[] = [];
  for (const s of on) {
    let slot = slotMap.get(s.player.id);
    if (!slot || (!onIds.has(s.player.id))) slot = undefined;
    if (!slot) {
      const grp = (x: string) => slotBase(x).role;
      const want: Role = s.player.position === "GK" ? "G" : ["CB", "LB", "RB"].includes(s.player.position) ? "D" : ["ST", "LW", "RW"].includes(s.player.position) ? "F" : "M";
      const pool = free.filter((x) => !used.has(x));
      slot = pool.find((x) => grp(x) === want) ?? pool[0] ?? slots[out.length % slots.length];
      slotMap.set(s.player.id, slot);
      used.add(slot);
    }
    const b = slotBase(slot);
    out.push({ id: s.player.id, name: s.player.name, num: shirtNumber(numMap, s.player.id, b.num, b.role), role: b.role, baseX: b.x, baseD: b.d });
  }
  return out;
}

function MatchPitchInner({
  state, speed = "normal", onPlayerTap, selectedId = null, replayKey = 0,
}: {
  state: LiveMatchState; speed?: Speed; onPlayerTap?: (id: string) => void; selectedId?: string | null; replayKey?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PitchEngine | null>(null);
  const slotMaps = useRef<Record<Side, Map<string, string>>>({ home: new Map(), away: new Map() });
  const numMaps = useRef<Record<Side, Map<string, number>>>({ home: new Map(), away: new Map() });
  const lastPlays = useRef(0);
  const lastEvents = useRef(0);
  const matchId = useRef<string>("");
  const lastReplay = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const eng = new PitchEngine(canvas);
    eng.onGoal = playGoalSound;
    engineRef.current = eng;
    eng.start();
    const onResize = () => eng.resize();
    window.addEventListener("resize", onResize);
    return () => { window.removeEventListener("resize", onResize); eng.stop(); engineRef.current = null; };
  }, []);

  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    if (matchId.current !== state.id) {
      matchId.current = state.id;
      slotMaps.current = { home: new Map(), away: new Map() };
      numMaps.current = { home: new Map(), away: new Map() };
      lastPlays.current = state.plays?.length ?? 0;
      lastEvents.current = state.events.length;
    }

    const bottom = viewSideOf(state);
    const look = (s: Side) => ({
      short: state.teams[s].short,
      primary: state.teams[s].colors.primary,
      secondary: state.teams[s].colors.secondary,
    });
    eng.setLook(look("home"), look("away"), bottom);
    (["home", "away"] as Side[]).forEach((s) => {
      eng.setSquad(s, buildSquad(state, s, slotMaps.current[s], numMaps.current[s]));
      const t = state.teams[s].tactics;
      eng.setDefLine(s, (t.defLine === "Alta" ? 1 : t.defLine === "Baja" ? -1 : 0) + (t.mentality === "Muy ofensiva" ? 0.6 : t.mentality === "Ofensiva" ? 0.3 : t.mentality === "Muy defensiva" ? -0.6 : t.mentality === "Defensiva" ? -0.3 : 0));
    });

    // tarjetas nuevas
    state.events.slice(lastEvents.current).forEach((e) => {
      if (e.type === "card" && e.playerName && e.side !== "none") {
        const pl = Object.values(state.squads[e.side]).find((x) => x.player.name === e.playerName);
        eng.card(pl?.player.id ?? null, /ROJA|expuls/i.test(e.text) ? "red" : "yellow");
      }
    });
    lastEvents.current = state.events.length;

    // jugada nueva
    const plays = state.plays ?? [];
    if (plays.length < lastPlays.current) lastPlays.current = plays.length;
    if (plays.length > lastPlays.current) {
      const last = plays[plays.length - 1];
      lastPlays.current = plays.length;
      const ms = last.outcome === "none" ? PLAY_MS[speed] * 0.85 : PLAY_MS[speed];
      eng.play(
        {
          side: last.side, route: last.route, outcome: last.outcome, set: last.set,
          shooterId: last.shooterId, assisterId: last.assisterId, keeperId: last.keeperId,
          label: last.var ? `${state.teams[last.side].short} · VAR: gol anulado` : `${state.teams[last.side].short} · ${ROUTE_LABEL[last.route] ?? ""}`,
          seed: hash(`${state.id}:${last.minute}:${plays.length}`),
        },
        ms
      );
    }
  }, [state, speed]);

  useEffect(() => { engineRef.current?.setSelected(selectedId); }, [selectedId]);

  // Repetición del último gol
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng || replayKey === lastReplay.current) return;
    lastReplay.current = replayKey;
    const plays = state.plays ?? [];
    const g = [...plays].reverse().find((p) => p.outcome === "goal");
    if (!g) return;
    eng.play(
      {
        side: g.side, route: g.route, outcome: "goal", shooterId: g.shooterId, assisterId: g.assisterId,
        label: `Repetición · ${state.teams[g.side].short}`, seed: hash(`${state.id}:${g.minute}:replay`),
      },
      PLAY_MS.slow
    );
  }, [replayKey, state]);

  return (
    <div className="mx-auto w-full max-w-[440px] overflow-hidden rounded-2xl border border-white/10 bg-[#0b1d12] shadow-lg">
      <canvas
        ref={canvasRef}
        className="block w-full"
        onClick={(e) => {
          if (!onPlayerTap || !engineRef.current) return;
          const r = e.currentTarget.getBoundingClientRect();
          const id = engineRef.current.hit(e.clientX - r.left, e.clientY - r.top);
          if (id) onPlayerTap(id);
        }}
      />
    </div>
  );
}

export function MatchPitch(props: { state: LiveMatchState; speed?: Speed; onPlayerTap?: (id: string) => void; selectedId?: string | null; replayKey?: number }) {
  return <MatchPitchInner {...props} />;
}
