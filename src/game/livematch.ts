/**
 * src/game/livematch.ts
 * DIRECCIÓN DE PARTIDO EN VIVO (FASE 16).
 *
 * Hasta ahora el simulador resolvía los 90 minutos de golpe. Este motor lo
 * convierte en una máquina de estados que se puede PAUSAR: el usuario dirige
 * desde el banquillo, hace cambios, ajusta la táctica y ve cómo cambia el
 * partido en tiempo real.
 *
 * - Simulación incremental minuto a minuto (misma matemática que match.ts).
 * - Cambios en vivo (5 por partido) y ajustes tácticos con efecto inmediato.
 * - Momento del partido (inercia) que premia leer bien el encuentro.
 * - Al terminar produce un MatchResult idéntico al del simulador clásico,
 *   así encaja con liga, copas, fama, récords y noticias sin tocar nada.
 *
 * Motor puro (sin React ni Firebase).
 */
import type { Player, Tactics } from "@/types";
import type {
  ConditionUpdate, MatchEvent, MatchPlayerLine, MatchResult, MatchSideResult,
  MatchTeamInput, MatchTeamStats, StatUpdate,
} from "./match";
import { crowdMoodOf, weatherFor, WEATHER, type WeatherKind } from "./weather";
import { teamPower, type GoalReplayInfo, type ShotMark } from "./match";
import { POSITION_MAP } from "./data/traits";
import { Rng, clamp } from "./rng";
import { aerialScore, duel, duelQuality, duelText, paceEdge, pickMarker, tallyDuel, type DuelKind, type DuelTallyMap } from "./duels";

/* ------------------------------------------------------------------ */
/* Tipos                                                               */
/* ------------------------------------------------------------------ */

export type Side = "home" | "away";

export interface LivePlayerState {
  player: Player;
  onPitch: boolean;
  minutesPlayed: number;
  fatigue: number;
  goals: number;
  assists: number;
  yellow: number;
  red: number;
  conceded: number;
  rating: number;
  started: boolean;
  /** Se lesionó en este partido */
  injured?: boolean;
}

export interface ShootoutKick {
  side: Side;
  playerId: string;
  name: string;
  scored: boolean;
}

export interface Shootout {
  kicks: ShootoutKick[];
  home: number;
  away: number;
  winner: Side;
}

export interface LiveMatchState {
  /** Duelos ganados y perdidos por jugador (velocidad, regate y juego aéreo) */
  duelTally?: DuelTallyMap;
  /** Árbitro del partido: estricto (>1) o permisivo (<1) con las tarjetas */
  referee?: { name: string; strict: number };
  id: string;
  seed: string;
  date: string;
  competition: string;
  round: number | null;
  leagueId: string | null;
  fixtureId: string | null;
  neutral: boolean;
  userSide: Side;
  minute: number;
  finished: boolean;
  goals: Record<Side, number>;
  stats: Record<Side, MatchTeamStats>;
  events: MatchEvent[];
  squads: Record<Side, Record<string, LivePlayerState>>;
  teams: Record<Side, MatchTeamInput>;
  subsUsed: Record<Side, number>;
  /** -100 (rival dominando) … +100 (nosotros dominando) */
  momentum: number;
  /** Ajustes tácticos hechos por el usuario en este partido */
  adjustments: number;
  rngCursor: number;
  /** Jugadas por minuto (para animar el campo). Opcional por compatibilidad. */
  plays?: LivePlay[];
  /** Minutos de posesión acumulados y posesión inicial del local */
  hold?: Record<Side, number>;
  possBase?: number;
  /** Partido de copa: competición y eliminatoria */
  cupKind?: string;
  cupTieId?: string;
  /** Amistoso contra un manager real: id del desafío */
  challengeId?: string;
  /** Partido con dos managers humanos: lado desde el que mira este cliente (la simulación usa siempre userSide) */
  viewSide?: Side;
  /** Lados controlados por un humano (no hacen cambios automáticos) */
  humanSides?: Side[];
  /** Ajustes tácticos usados por cada lado */
  adjBy?: Record<Side, number>;
  /** Si hay empate a los 90: prórroga y penales (amistosos) */
  shootoutOnDraw?: boolean;
  /** Minuto en el que termina el partido (90, o 120 si hay prórroga) */
  endMinute?: number;
  /** Tanda de penales, si la hubo */
  shootout?: Shootout;
  /** Partido oficial con horario: instante real (ms) del pitazo inicial */
  kickoffAt?: number;
  /** Reglas tácticas programadas por el manager (se activan solas) */
  rules?: { id: string; side: Side; cond: "perdiendo" | "empatando" | "ganando"; minute: number; patch: Partial<Tactics>; label: string; fired?: boolean }[];
  /** Clima del partido */
  weather?: WeatherKind;
  /** Apoyo base de la hinchada local (0-100) */
  homeSupport?: number;
  /** Ánimo de la hinchada local en este minuto (-1 a +1) */
  crowdMood?: number;
}

/** Lado que dirige quien mira la pantalla */
export function viewSideOf(state: LiveMatchState): Side {
  return state.viewSide ?? state.userSide;
}

export type PlayRoute = "posesion" | "bandas" | "centro" | "contra" | "largo";

/** Una jugada de un minuto: quién tiene el balón, por dónde ataca y cómo acaba */
export interface LivePlay {
  minute: number;
  side: Side;
  route: PlayRoute;
  outcome: "none" | "goal" | "save" | "miss" | "corner";
  /** Jugada a balón parado, si la hubo */
  set?: "corner" | "freekick" | "penalty";
  /** Gol anulado por el VAR */
  var?: "offside";
  shooterId?: string;
  assisterId?: string;
  keeperId?: string;
}

const RULE_TXT = { perdiendo: "va perdiendo", empatando: "el partido sigue empatado", ganando: "va ganando" } as const;

export const MAX_SUBS = 5;
export const MAX_ADJUSTMENTS = 10;

/** Bloques en los que se puede pausar cómodamente */
export const LIVE_CHECKPOINTS = [15, 30, 45, 60, 75, 90];

/* ------------------------------------------------------------------ */
/* Utilidades internas                                                 */
/* ------------------------------------------------------------------ */

const PERSONALITY_BIG_GAME: Record<string, number> = {
  "Líder nato": 1.04, Determinado: 1.03, Ambicioso: 1.03, Profesional: 1.02,
  "Modelo a seguir": 1.02, Trabajador: 1.01, Leal: 1.0, Bohemio: 0.99,
  Egoísta: 0.99, Temperamental: 0.97, Inconstante: 0.96, Tímido: 0.95,
};

function effective(p: Player, fatigue: number): number {
  const form = 0.92 + (p.form / 100) * 0.16;
  const morale = 0.96 + (p.morale / 100) * 0.08;
  const fit = 0.84 + (Math.max(0, p.fitness - fatigue) / 100) * 0.16;
  const pers = PERSONALITY_BIG_GAME[p.personality] ?? 1;
  return p.overall * form * morale * fit * pers;
}

function groupOf(p: Player) {
  return POSITION_MAP[p.position]?.group ?? "MED";
}

function emptyStats(): MatchTeamStats {
  return { possession: 50, shots: 0, onTarget: 0, corners: 0, fouls: 0, yellow: 0, red: 0, xg: 0 };
}

function buildSquadState(team: MatchTeamInput): Record<string, LivePlayerState> {
  const out: Record<string, LivePlayerState> = {};
  team.starters.forEach((p) => {
    out[p.id] = { player: p, onPitch: true, minutesPlayed: 0, fatigue: 0, goals: 0, assists: 0, yellow: 0, red: 0, conceded: 0, rating: 6.4, started: true };
  });
  team.bench.forEach((p) => {
    out[p.id] = { player: p, onPitch: false, minutesPlayed: 0, fatigue: 0, goals: 0, assists: 0, yellow: 0, red: 0, conceded: 0, rating: 6.2, started: false };
  });
  return out;
}

export function onPitchPlayers(state: LiveMatchState, side: Side): LivePlayerState[] {
  return Object.values(state.squads[side]).filter((s) => s.onPitch);
}

export function benchPlayers(state: LiveMatchState, side: Side): LivePlayerState[] {
  return Object.values(state.squads[side]).filter((s) => !s.onPitch && s.minutesPlayed === 0 && s.red === 0);
}

/* ------------------------------------------------------------------ */
/* Creación                                                            */
/* ------------------------------------------------------------------ */

export function createLiveMatch(input: {
  id: string;
  seed: string;
  date: string;
  competition: string;
  round?: number | null;
  leagueId?: string | null;
  fixtureId?: string | null;
  home: MatchTeamInput;
  away: MatchTeamInput;
  neutral?: boolean;
  /** Para partidos con dos humanos */
  simSide?: Side;
  viewSide?: Side;
  humanSides?: Side[];
  shootoutOnDraw?: boolean;
  /** Apoyo de la hinchada local (0-100); por defecto 55 */
  homeSupport?: number;
}): LiveMatchState {
  const userSide: Side = input.simSide ?? (input.home.isUser ? "home" : "away");
  const state: LiveMatchState = {
    id: input.id,
    seed: input.seed,
    date: input.date,
    weather: weatherFor(input.seed, input.date).kind,
    homeSupport: input.homeSupport ?? 55,
    competition: input.competition,
    round: input.round ?? null,
    leagueId: input.leagueId ?? null,
    fixtureId: input.fixtureId ?? null,
    neutral: input.neutral ?? false,
    userSide,
    ...(input.viewSide ? { viewSide: input.viewSide } : {}),
    ...(input.shootoutOnDraw ? { shootoutOnDraw: true } : {}),
    ...(input.humanSides ? { humanSides: input.humanSides, adjBy: { home: 0, away: 0 } } : {}),
    minute: 0,
    finished: false,
    goals: { home: 0, away: 0 },
    stats: { home: emptyStats(), away: emptyStats() },
    events: [],
    squads: { home: buildSquadState(input.home), away: buildSquadState(input.away) },
    teams: { home: input.home, away: input.away },
    subsUsed: { home: 0, away: 0 },
    momentum: 0,
    adjustments: 0,
    rngCursor: 0,
    plays: [],
    hold: { home: 0, away: 0 },
  };

  const homeBoost = state.neutral ? 0 : 3.2;
  const power = { home: teamPower(input.home, homeBoost), away: teamPower(input.away, 0) };
  const share = power.home.mid / (power.home.mid + power.away.mid);
  state.stats.home.possession = Math.round(Math.max(28, Math.min(72, share * 100)));
  state.stats.away.possession = 100 - state.stats.home.possession;
  state.possBase = state.stats.home.possession;

  state.referee = pickReferee(input.seed);
  const refTone = state.referee.strict > 1.12 ? "árbitro estricto" : state.referee.strict < 0.92 ? "árbitro permisivo" : "árbitro de criterio parejo";
  state.events.push({
    minute: 0,
    type: "info",
    side: "none",
    text: `Todo listo en ${state.neutral ? "campo neutral" : `el estadio del ${input.home.name}`}. Dirige ${state.referee.name} (${refTone}). ¡Comienza el partido!`,
    score: [0, 0],
  });

  return state;
}

/* ------------------------------------------------------------------ */
/* Simulación incremental                                              */
/* ------------------------------------------------------------------ */

interface Powers {
  home: ReturnType<typeof teamPower>;
  away: ReturnType<typeof teamPower>;
}

/** Recalcula la potencia usando SOLO los jugadores que están en el campo */
function currentPowers(state: LiveMatchState): Powers {
  const build = (side: Side) => {
    const onPitch = onPitchPlayers(state, side).map((s) => s.player);
    const team: MatchTeamInput = { ...state.teams[side], starters: onPitch };
    const boost = side === "home" && !state.neutral ? 3.2 : 0;
    const base = teamPower(team, boost);
    // Penalización por inferioridad numérica
    const missing = Math.max(0, 11 - onPitch.length);
    const penalty = missing * 4.5;
    return {
      ...base,
      att: base.att - penalty,
      mid: base.mid - penalty * 1.2,
      def: base.def - penalty * 0.8,
    };
  };
  return { home: build("home"), away: build("away") };
}

/** Efectos del plan de juego (estilo de construcción, zona de ataque, línea defensiva) */
function styleMods(own: Tactics, foe: Tactics) {
  const bu = own.buildUp ?? "Equilibrado";
  const zone = own.attackZone ?? "Mixto";
  const foeLine = foe.defLine ?? "Media";
  const foeAggressive = foe.mentality === "Ofensiva" || foe.mentality === "Muy ofensiva" || foeLine === "Alta";
  let rate = 1, quality = 0, possession = 0, onTarget = 0;
  let fatigue = own.defLine === "Alta" ? 1.05 : own.defLine === "Baja" ? 0.95 : 1;

  if (bu === "Posesión") { rate *= 0.95; possession += 9; fatigue *= 0.96; quality += 0.01; }
  else if (bu === "Contraataque") { possession -= 8; rate *= foeAggressive ? 1.16 : 0.9; quality += foeAggressive ? 0.045 : 0; }
  else if (bu === "Balón largo") { possession -= 5; rate *= 1.03; onTarget -= 0.03; }

  if (zone === "Bandas") { rate *= 1 + (own.width - 50) / 700; onTarget -= 0.015; quality += own.width >= 60 ? 0.012 : -0.01; }
  else if (zone === "Centro") { rate *= foeLine === "Baja" ? 0.94 : 1.04; quality += 0.012; }

  if (foeLine === "Alta") { rate *= 0.94; if (bu === "Contraataque" || bu === "Balón largo") quality += 0.05; }
  else if (foeLine === "Baja") { rate *= 1.04; quality -= 0.02; }

  return { rate, quality, possession, onTarget, fatigue };
}

function pickRoute(t: Tactics, rng: Rng): PlayRoute {
  const bu = t.buildUp ?? "Equilibrado";
  const zone = t.attackZone ?? "Mixto";
  const w: Record<PlayRoute, number> = {
    posesion: bu === "Posesión" ? 3.2 : 1,
    bandas: zone === "Bandas" ? 3 : zone === "Centro" ? 0.6 : 1.1,
    centro: zone === "Centro" ? 3 : zone === "Bandas" ? 0.6 : 1.1,
    contra: bu === "Contraataque" ? 4 : 0.35,
    largo: bu === "Balón largo" ? 4 : 0.3,
  };
  return rng.weighted((Object.keys(w) as PlayRoute[]).map((k) => [k, w[k]] as const));
}

function mentalityMod(t: Tactics) {
  const table: Record<string, { att: number; def: number; tempo: number }> = {
    "Muy defensiva": { att: -9, def: 10, tempo: -12 },
    Defensiva: { att: -4, def: 6, tempo: -6 },
    Equilibrada: { att: 0, def: 0, tempo: 0 },
    Ofensiva: { att: 6, def: -5, tempo: 7 },
    "Muy ofensiva": { att: 11, def: -10, tempo: 13 },
  };
  return table[t.mentality] ?? table.Equilibrada;
}

export interface AdvanceResult {
  state: LiveMatchState;
  newEvents: MatchEvent[];
}

/**
 * Avanza la simulación hasta `toMinute` (máximo 90) devolviendo los eventos
 * generados en ese tramo. Es determinista: el cursor del RNG se guarda en el
 * estado, así que reanudar produce siempre la misma secuencia.
 */
export function advanceLive(state: LiveMatchState, toMinute: number): AdvanceResult {
  if (state.finished) return { state, newEvents: [] };
  const next: LiveMatchState = JSON.parse(JSON.stringify(state));
  const cap = next.endMinute ?? 90;
  const target = Math.min(cap, Math.max(next.minute, Math.round(toMinute)));
  const newEvents: MatchEvent[] = [];

  const push = (e: Omit<MatchEvent, "score">) => {
    const ev: MatchEvent = { ...e, score: [next.goals.home, next.goals.away] };
    next.events.push(ev);
    newEvents.push(ev);
  };

  const sides: Side[] = ["home", "away"];
  const other = (s: Side): Side => (s === "home" ? "away" : "home");

  while (next.minute < target) {
    next.minute += 1;
    const minute = next.minute;
    // Reglas tácticas programadas: se aplican una vez al cumplirse la condición
    if (next.rules?.length && minute < 90) {
      for (const r of next.rules) {
        if (r.fired || minute < r.minute) continue;
        const diff = next.goals[r.side] - next.goals[r.side === "home" ? "away" : "home"];
        const ok = r.cond === "perdiendo" ? diff < 0 : r.cond === "ganando" ? diff > 0 : diff === 0;
        if (!ok) continue;
        r.fired = true;
        next.teams[r.side] = { ...next.teams[r.side], tactics: { ...next.teams[r.side].tactics, ...r.patch } };
        next.events.push({
          minute, type: "info", side: r.side,
          text: `Instrucción programada (${r.label}): el técnico cambia el plan porque ${RULE_TXT[r.cond]}.`,
          score: [next.goals.home, next.goals.away],
        });
        newEvents.push(next.events[next.events.length - 1]);
      }
    }
    next.rngCursor += 1;
    const rng = new Rng(`${next.seed}:m${minute}:${next.rngCursor}:${next.adjustments}:${next.subsUsed.home}${next.subsUsed.away}`);
    const power = currentPowers(next);
    const wx = WEATHER[next.weather ?? "nublado"];
    // Rain/wind: un buen césped del local reduce el castigo
    const mood = next.neutral ? 0 : crowdMoodOf(next.goals.home, next.goals.away, minute, next.homeSupport ?? 55);
    next.crowdMood = mood;

    next.plays ??= [];
    next.hold ??= { home: 0, away: 0 };
    const playsAtStart = next.plays.length;
    const modsBy: Record<Side, ReturnType<typeof styleMods>> = {
      home: styleMods(next.teams.home.tactics, next.teams.away.tactics),
      away: styleMods(next.teams.away.tactics, next.teams.home.tactics),
    };
    const flowRng = new Rng(`${next.seed}:h${minute}`);
    const momentumHome = next.userSide === "home" ? next.momentum : -next.momentum;
    const pHome = clamp(
      power.home.mid / (power.home.mid + power.away.mid) + (modsBy.home.possession - modsBy.away.possession) / 250 + momentumHome / 700,
      0.25, 0.75
    );
    const holder: Side = flowRng.chance(pHome) ? "home" : "away";
    next.hold[holder]++;
    const routeBy: Record<Side, PlayRoute> = {
      home: pickRoute(next.teams.home.tactics, new Rng(`${next.seed}:r${minute}:home`)),
      away: pickRoute(next.teams.away.tactics, new Rng(`${next.seed}:r${minute}:away`)),
    };

    if (minute === 45) {
      push({ minute, type: "info", side: "none", text: `Descanso: ${next.teams.home.short} ${next.goals.home} - ${next.goals.away} ${next.teams.away.short}.` });
    }
    if (minute === 105) {
      push({ minute, type: "info", side: "none", text: `Descanso de la prórroga: ${next.teams.home.short} ${next.goals.home} - ${next.goals.away} ${next.teams.away.short}.` });
    }

    for (const side of sides) {
      const foe = other(side);
      const tactics = next.teams[side].tactics;
      const m = mentalityMod(tactics);
      const onPitch = onPitchPlayers(next, side);
      if (!onPitch.length) continue;

      // Desgaste físico (el ritmo y la presión cansan más)
      for (const s of onPitch) {
        const drain = (0.34 - s.player.attributes.stamina / 900) * (0.7 + tactics.tempo / 130 + tactics.pressing / 320) * modsBy[side].fatigue * wx.fatigue;
        s.fatigue += Math.max(0.08, drain);
        s.minutesPlayed += 1;
      }

      // Momento del partido: favorece a quien domina
      const momentumFor = side === next.userSide ? next.momentum : -next.momentum;
      const momentumBoost = momentumFor / 55;

      const tempo = 0.82 + tactics.tempo / 100 * 0.34 + m.tempo / 220;
      // Velocidad del ataque contra la defensa rival (se nota sobre todo si juegas al contraataque)
      const physRate = 1 + paceEdge(onPitch.map((s) => s.player), onPitchPlayers(next, foe).map((s) => s.player)) * (tactics.buildUp === "Contraataque" || tactics.buildUp === "Balón largo" ? 0.14 : 0.07);
      const chanceRate =
        Math.max(2, Math.min(15, 4.6 + (power[side].att + m.att - power[foe].def) / 8.5 + (power[side].mid - power[foe].mid) / 22 + momentumBoost)) *
        tempo * physRate * modsBy[side].rate * (holder === side ? 1.12 : 0.88) * wx.rate * (1 + (side === "home" ? mood * 0.06 : mood * -0.03)) / 90;

      if (rng.chance(chanceRate)) {
        resolveChance(next, side, minute, rng, power, push, routeBy[side], modsBy[side]);
      }

      // Faltas y tarjetas (la presión alta genera más)
      if (rng.chance(0.05 + tactics.pressing / 2400 + power[side].aggression / 4200)) {
        resolveCard(next, side, minute, rng, push, power);
      }

      // Lesiones
      if (rng.chance(0.0016)) {
        const victim = rng.pick(onPitch);
        if (victim) {
          victim.onPitch = false;
          victim.injured = true;
          push({ minute, type: "injury", side, playerName: victim.player.name, text: `${victim.player.name} cae lesionado y no puede continuar.` });
          // La IA repone automáticamente; el usuario decide
          if (!isHumanSide(next, side)) autoSub(next, side, minute, rng, push);
        }
      }

      // Cambios automáticos de la IA
      if (!isHumanSide(next, side) && (minute === 62 || minute === 72 || minute === 80) && rng.chance(0.75)) {
        autoSub(next, side, minute, rng, push);
      }
    }

    // Inercia: se mueve con las ocasiones y tiende a cero
    next.momentum = clamp(next.momentum * 0.97, -100, 100);

    if (next.plays.length === playsAtStart) {
      next.plays.push({ minute, side: holder, route: routeBy[holder], outcome: "none" });
    }
    const heldTotal = next.hold.home + next.hold.away;
    const live = (next.hold.home / heldTotal) * 100;
    const w = Math.min(1, minute / 20);
    const homePoss = Math.round(clamp((next.possBase ?? 50) * (1 - w) + live * w, 25, 75));
    next.stats.home.possession = homePoss;
    next.stats.away.possession = 100 - homePoss;
  }

  if (next.minute >= cap && !next.finished) {
    if (cap === 90 && next.shootoutOnDraw && next.goals.home === next.goals.away) {
      next.endMinute = 120;
      push({ minute: 90, type: "info", side: "none", text: `Empate a ${next.goals.home} al final del tiempo reglamentario: ¡hay prórroga!` });
      if (Math.round(toMinute) > 90) {
        const more = advanceLive(next, toMinute);
        return { state: more.state, newEvents: [...newEvents, ...more.newEvents] };
      }
    } else {
      next.finished = true;
      if (next.shootoutOnDraw && next.goals.home === next.goals.away) {
        runShootout(next, push);
      }
      push({
        minute: next.minute,
        type: "info",
        side: "none",
        text: `Final del encuentro: ${next.teams.home.name} ${next.goals.home} - ${next.goals.away} ${next.teams.away.name}.` +
          (next.shootout ? ` Penales ${next.shootout.home}-${next.shootout.away}.` : ""),
      });
    }
  }

  return { state: next, newEvents };
}

/** Tanda de penales determinista: 5 por equipo y muerte súbita */
function runShootout(state: LiveMatchState, push: (e: Omit<MatchEvent, "score">) => void) {
  const rng = new Rng(`${state.seed}:pens`);
  const sides: Side[] = ["home", "away"];
  const takers: Record<Side, LivePlayerState[]> = { home: [], away: [] };
  const keeper: Record<Side, LivePlayerState | undefined> = { home: undefined, away: undefined };
  for (const side of sides) {
    const on = onPitchPlayers(state, side);
    keeper[side] = on.find((s) => s.player.position === "GK");
    takers[side] = on.filter((s) => s.player.position !== "GK")
      .sort((a, b) => (b.player.attributes.finishing + b.player.attributes.composure) - (a.player.attributes.finishing + a.player.attributes.composure));
    if (!takers[side].length) takers[side] = on;
  }
  const kicks: ShootoutKick[] = [];
  const score: Record<Side, number> = { home: 0, away: 0 };
  const taken: Record<Side, number> = { home: 0, away: 0 };
  push({ minute: 120, type: "info", side: "none", text: "¡Se define por penales!" });

  const shoot = (side: Side) => {
    const foe: Side = side === "home" ? "away" : "home";
    const list = takers[side];
    const t = list[taken[side] % list.length];
    taken[side]++;
    const gk = keeper[foe];
    const skill = (t.player.attributes.finishing * 0.45 + t.player.attributes.composure * 0.55);
    const gkSkill = gk ? (gk.player.attributes.reflexes * 0.5 + gk.player.attributes.oneOnOne * 0.5) : 55;
    const p = clamp(0.76 + (skill - 70) / 220 - (gkSkill - 70) / 330, 0.5, 0.92);
    const scored = rng.chance(p);
    if (scored) score[side]++;
    kicks.push({ side, playerId: t.player.id, name: t.player.name, scored });
    push({
      minute: 120, type: "info", side,
      playerName: t.player.name,
      text: scored ? `Penal: ${t.player.name} marca. (${score.home}-${score.away})` : `Penal: ${t.player.name} falla${gk ? ` ante ${gk.player.name}` : ""}. (${score.home}-${score.away})`,
    });
  };

  let decided = false;
  for (let round = 0; round < 5 && !decided; round++) {
    for (const side of sides) {
      shoot(side);
      const foe: Side = side === "home" ? "away" : "home";
      const left: Record<Side, number> = { home: 5 - taken.home, away: 5 - taken.away };
      if (score[side] > score[foe] + left[foe] || score[foe] > score[side] + left[side]) { decided = true; break; }
    }
  }
  let guard = 0;
  while (score.home === score.away && guard++ < 30) {
    shoot("home");
    shoot("away");
  }
  if (score.home === score.away) score[rng.chance(0.5) ? "home" : "away"]++;
  state.shootout = { kicks, home: score.home, away: score.away, winner: score.home > score.away ? "home" : "away" };
}

const REFEREES = ["Martínez", "Rojas", "Fernández", "Silva", "Gómez", "Herrera", "Cáceres", "Torres", "Vargas", "Medina", "Ortega", "Salazar"];

/** Árbitro determinista a partir de la semilla (no consume el RNG del partido) */
function pickReferee(seed: string): { name: string; strict: number } {
  let h = 2166136261;
  for (const ch of `ref:${seed}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return { name: REFEREES[h % REFEREES.length], strict: Math.round((0.8 + ((h >>> 8) % 1000) / 1000 * 0.45) * 100) / 100 };
}

function resolveChance(
  state: LiveMatchState,
  side: Side,
  minute: number,
  rng: Rng,
  power: Powers,
  push: (e: Omit<MatchEvent, "score">) => void,
  route: PlayRoute = "centro",
  mods: { quality: number; onTarget: number } = { quality: 0, onTarget: 0 }
) {
  const foe: Side = side === "home" ? "away" : "home";
  state.plays ??= [];
  const attackers = onPitchPlayers(state, side).filter((s) => s.player.position !== "GK");
  if (!attackers.length) return;

  state.stats[side].shots++;
  let quality = Math.max(0.04, Math.min(0.55, 0.09 + rng.next() * 0.22 + (power[side].att - power[foe].def) / 480 + mods.quality));

  // Momento a favor del que ataca
  const delta = side === state.userSide ? 6 : -6;
  state.momentum = clamp(state.momentum + delta, -100, 100);

  // Jugada aérea: centros y balones largos buscan al más alto y mejor cabeceador
  const aerialPlay = (route === "bandas" || route === "largo" || route === "centro") && rng.chance(route === "bandas" ? 0.5 : route === "largo" ? 0.4 : 0.18);
  const shooter = rng.weighted(
    attackers.map((s) => {
      const g = groupOf(s.player);
      const base = g === "DEL" ? 5 : g === "MED" ? 2.1 : 0.55;
      const fin = aerialPlay ? Math.pow(aerialScore(s.player) / 55, 2.2) * (0.6 + s.player.attributes.heading / 140) : (0.5 + s.player.attributes.finishing / 90);
      return [s, base * fin * (0.6 + effective(s.player, s.fatigue) / 120)] as const;
    })
  );

  // Duelo individual: velocidad en contras y balones largos, regate en el juego asociado, salto en jugadas aéreas
  const kind: DuelKind = aerialPlay ? "aerial" : route === "contra" || route === "largo" ? "pace" : route === "bandas" ? (rng.chance(0.5) ? "pace" : "dribble") : "dribble";
  const foeOn = onPitchPlayers(state, foe);
  const marker = pickMarker(rng, foeOn.map((s) => s.player), kind);
  let duelEdge = 0;
  if (marker) {
    const foeState = foeOn.find((s) => s.player.id === marker.id);
    const r = duel(rng, kind, shooter.player, marker, shooter.fatigue, foeState?.fatigue ?? 0);
    quality = Math.max(0.03, Math.min(0.6, quality + duelQuality(r)));
    tallyDuel((state.duelTally ??= {}), shooter.player, side, marker, r);
    duelEdge = r.won ? Math.min(0.2, Math.abs(r.edge) / 220) : -Math.min(0.18, Math.abs(r.edge) / 260);
    const txt = rng.chance(0.55) ? duelText(r, shooter.player, marker) : null;
    if (txt) push({ minute, type: "info", side: r.won ? side : foe, playerName: r.won ? shooter.player.name : marker.name, text: txt });
  }
  state.stats[side].xg = Math.round((state.stats[side].xg + quality) * 100) / 100;

  const onTargetP = 0.42 + (power[side].att - power[foe].def) / 420 + mods.onTarget + duelEdge;
  if (!rng.chance(onTargetP)) {
    if (rng.chance(0.35)) {
      state.stats[side].corners++;
      state.plays.push({ minute, side, route, outcome: "corner", shooterId: shooter.player.id });
      resolveSetPiece(state, side, minute, rng, power, push, "corner");
    } else {
      state.plays.push({ minute, side, route, outcome: "miss", shooterId: shooter.player.id });
      if (rng.chance(0.3)) {
        push({ minute, type: "miss", side, playerName: shooter.player.name, text: `${shooter.player.name} dispara fuera por muy poco.` });
      }
    }
    return;
  }

  state.stats[side].onTarget++;
  const gkFactor = 1.22 - power[foe].gk / 200;
  if (rng.chance(Math.min(0.62, quality * gkFactor * 1.5))) {
    // Revisión del VAR: algunos goles se anulan por fuera de juego
    if (rng.chance(0.07)) {
      state.plays.push({ minute, side, route, outcome: "miss", shooterId: shooter.player.id, var: "offside" });
      push({ minute, type: "info", side, playerName: shooter.player.name, text: `VAR revisa el gol de ${shooter.player.name}… ¡ANULADO por fuera de juego!` });
      return;
    }
    state.goals[side]++;
    shooter.goals++;
    const others = attackers.filter((s) => s.player.id !== shooter.player.id);
    const assister = rng.chance(0.72) && others.length
      ? rng.weighted(others.map((s) => {
          const g = groupOf(s.player);
          return [s, (g === "MED" ? 3 : g === "DEL" ? 2.2 : 1) * (0.5 + s.player.attributes.vision / 90)] as const;
        }))
      : null;
    if (assister) assister.assists++;

    onPitchPlayers(state, foe).forEach((s) => {
      if (groupOf(s.player) === "DEF" || s.player.position === "GK") s.conceded++;
    });

    state.momentum = clamp(state.momentum + (side === state.userSide ? 14 : -14), -100, 100);
    const sn = shooter.player.name;
    const an = assister?.player.name;
    const goalText =
      route === "contra"
        ? (an ? `¡GOL de ${sn}! Contraataque letal con pase de ${an}.` : `¡GOL de ${sn}! Contraataque fulminante.`)
        : route === "bandas"
        ? (an ? `¡GOL de ${sn}! Centro desde la banda de ${an} y remate a la red.` : `¡GOL de ${sn}! Jugada por la banda y definición perfecta.`)
        : route === "posesion"
        ? (an ? `¡GOL de ${sn}! Jugada asociada y asistencia de ${an}.` : `¡GOL de ${sn}! Gran jugada colectiva.`)
        : (an ? `¡GOL de ${sn}! Asistencia de ${an}.` : `¡GOL de ${sn}! Definición perfecta.`);
    const goalTextFinal = aerialPlay ? (an ? `¡GOL de cabeza de ${sn}! Centro de ${an} y se eleva por encima de todos.` : `¡GOL de cabeza de ${sn}! Gana por alto y manda la pelota a la red.`) : goalText;
    state.plays.push({ minute, side, route, outcome: "goal", shooterId: shooter.player.id, assisterId: assister?.player.id });
    push({ minute, type: "goal", side, playerName: sn, secondName: an, text: goalTextFinal });
  } else {
    const gk = onPitchPlayers(state, foe).find((s) => s.player.position === "GK");
    state.plays.push({ minute, side, route, outcome: "save", shooterId: shooter.player.id, keeperId: gk?.player.id });
    if (gk && rng.chance(0.55)) {
      push({ minute, type: "save", side: foe, playerName: gk.player.name, secondName: shooter.player.name, text: `¡Paradón de ${gk.player.name} al remate de ${shooter.player.name}!` });
    }
  }
}

/** Gol a balón parado: marcador, estadísticas y momentum */
function scoreSetPiece(
  state: LiveMatchState, side: Side, shooter: LivePlayerState, assister: LivePlayerState | null,
  minute: number, push: (e: Omit<MatchEvent, "score">) => void, text: string, set: "corner" | "freekick" | "penalty"
) {
  const foe: Side = side === "home" ? "away" : "home";
  state.plays ??= [];
  state.goals[side]++;
  shooter.goals++;
  if (assister) assister.assists++;
  onPitchPlayers(state, foe).forEach((s) => {
    if (groupOf(s.player) === "DEF" || s.player.position === "GK") s.conceded++;
  });
  state.momentum = clamp(state.momentum + (side === state.userSide ? 14 : -14), -100, 100);
  state.plays.push({ minute, side, route: "centro", outcome: "goal", set, shooterId: shooter.player.id, assisterId: assister?.player.id });
  push({ minute, type: "goal", side, playerName: shooter.player.name, secondName: assister?.player.name, text });
}

/**
 * Balón parado: córner (cabezazo), tiro libre directo o penal.
 * Se resuelve con el mismo RNG determinista del partido.
 */
function resolveSetPiece(
  state: LiveMatchState, side: Side, minute: number, rng: Rng, power: Powers,
  push: (e: Omit<MatchEvent, "score">) => void, kind: "corner" | "freekick" | "penalty"
) {
  const foe: Side = side === "home" ? "away" : "home";
  const field = onPitchPlayers(state, side).filter((s) => s.player.position !== "GK");
  const gk = onPitchPlayers(state, foe).find((s) => s.player.position === "GK");
  if (!field.length) return;
  state.plays ??= [];

  if (kind === "corner") {
    if (!rng.chance(0.45)) return; // la mayoría de córners los despeja la defensa
    const header = rng.weighted(field.map((s) => {
      const g = groupOf(s.player);
      return [s, (g === "DEF" ? 2.2 : g === "DEL" ? 2.6 : 0.8) * Math.pow(aerialScore(s.player) / 55, 2.4)] as const;
    }));
    const mk = pickMarker(rng, onPitchPlayers(state, foe).map((s) => s.player), "aerial");
    const aerialDuel = mk ? duel(rng, "aerial", header.player, mk) : null;
    if (aerialDuel && mk) tallyDuel((state.duelTally ??= {}), header.player, side, mk, aerialDuel);
    if (aerialDuel && mk) {
      const txt = rng.chance(0.5) ? duelText(aerialDuel, header.player, mk) : null;
      if (txt) push({ minute, type: "info", side: aerialDuel.won ? side : foe, playerName: aerialDuel.won ? header.player.name : mk.name, text: txt });
    }
    const takers = field.filter((s) => s.player.id !== header.player.id);
    const chosenC = takers.find((s) => s.player.id === state.teams[side].tactics.cornerTakerId);
    const taker = chosenC ?? (takers.length ? rng.weighted(takers.map((s) => [s, 0.4 + (s.player.attributes.setPieces + s.player.attributes.crossing) / 120] as const)) : null);
    state.stats[side].shots++;
    const takerQ = taker ? (taker.player.attributes.setPieces + taker.player.attributes.crossing) / 2 : 60;
    const q = clamp(0.1 + (power[side].att - power[foe].def) / 700 + (aerialScore(header.player) - 62) / 420 + (takerQ - 60) / 900 + (aerialDuel ? duelQuality(aerialDuel) : 0), 0.03, 0.34);
    state.stats[side].xg = Math.round((state.stats[side].xg + q) * 100) / 100;
    if (!rng.chance(0.55)) {
      state.plays.push({ minute, side, route: "centro", outcome: "miss", set: "corner", shooterId: header.player.id, assisterId: taker?.player.id });
      push({ minute, type: "miss", side, playerName: header.player.name, text: `Córner: cabecea ${header.player.name} y la manda por encima del travesaño.` });
      return;
    }
    state.stats[side].onTarget++;
    if (rng.chance(clamp(q * 1.6, 0.08, 0.4))) {
      scoreSetPiece(state, side, header, taker, minute, push,
        taker ? `¡GOL de cabeza de ${header.player.name}! Gran córner de ${taker.player.name}.` : `¡GOL de cabeza de ${header.player.name} tras el córner!`, "corner");
    } else {
      state.plays.push({ minute, side, route: "centro", outcome: "save", set: "corner", shooterId: header.player.id, assisterId: taker?.player.id, keeperId: gk?.player.id });
      if (gk) push({ minute, type: "save", side: foe, playerName: gk.player.name, secondName: header.player.name, text: `¡${gk.player.name} se estira y desvía el cabezazo de ${header.player.name}!` });
    }
    return;
  }

  if (kind === "freekick") {
    const chosenF = field.find((s) => s.player.id === state.teams[side].tactics.freeKickTakerId);
    const taker = chosenF ?? rng.weighted(field.map((s) => [s, 0.3 + Math.pow(((s.player.attributes.setPieces * 0.6 + s.player.attributes.longShots * 0.4) + s.player.attributes.vision) / 100, 3)] as const));
    state.stats[side].shots++;
    state.stats[side].xg = Math.round((state.stats[side].xg + 0.07) * 100) / 100;
    const r = rng.next();
    const skill = ((taker.player.attributes.setPieces * 0.6 + taker.player.attributes.longShots * 0.4) - 60) / 600;
    if (r < 0.35) {
      state.plays.push({ minute, side, route: "largo", outcome: "miss", set: "freekick", shooterId: taker.player.id });
      push({ minute, type: "miss", side, playerName: taker.player.name, text: `Tiro libre de ${taker.player.name}: se va por encima del arco.` });
      return;
    }
    if (r < 0.5) {
      state.plays.push({ minute, side, route: "largo", outcome: "miss", set: "freekick", shooterId: taker.player.id });
      push({ minute, type: "miss", side, playerName: taker.player.name, text: `Tiro libre de ${taker.player.name}: choca en la barrera.` });
      return;
    }
    state.stats[side].onTarget++;
    if (rng.chance(clamp(0.13 + skill - (gk ? (gk.player.attributes.reflexes - 70) / 500 : 0), 0.05, 0.3))) {
      scoreSetPiece(state, side, taker, null, minute, push, `¡GOLAZO de tiro libre de ${taker.player.name}!`, "freekick");
    } else {
      state.plays.push({ minute, side, route: "largo", outcome: "save", set: "freekick", shooterId: taker.player.id, keeperId: gk?.player.id });
      if (gk) push({ minute, type: "save", side: foe, playerName: gk.player.name, secondName: taker.player.name, text: `¡${gk.player.name} controla el tiro libre de ${taker.player.name}!` });
    }
    return;
  }

  // Penal: el VAR puede revisar la jugada y anularlo
  if (rng.chance(0.1)) {
    push({ minute, type: "info", side, text: `El árbitro señala penal… el VAR revisa la jugada: ¡NO hay penal!` });
    return;
  }
  const chosenP = field.find((s) => s.player.id === state.teams[side].tactics.penaltyTakerId);
  const taker = chosenP ?? rng.weighted(field.map((s) => [s, 0.3 + Math.pow(((s.player.attributes.finishing + s.player.attributes.composure) / 2) / 70, 3)] as const));
  state.stats[side].shots++;
  state.stats[side].xg = Math.round((state.stats[side].xg + 0.76) * 100) / 100;
  push({ minute, type: "info", side, playerName: taker.player.name, text: `¡PENAL para ${side === "home" ? state.teams.home.name : state.teams.away.name}! Se prepara ${taker.player.name}.` });
  const skill = (taker.player.attributes.finishing * 0.45 + taker.player.attributes.composure * 0.55);
  const gkSkill = gk ? (gk.player.attributes.reflexes * 0.5 + gk.player.attributes.oneOnOne * 0.5) : 55;
  const pr = clamp(0.77 + (skill - 70) / 240 - (gkSkill - 70) / 360, 0.55, 0.9);
  if (rng.chance(pr)) {
    state.stats[side].onTarget++;
    scoreSetPiece(state, side, taker, null, minute, push, `¡GOL de penal de ${taker.player.name}!`, "penalty");
  } else if (rng.chance(0.6) && gk) {
    state.stats[side].onTarget++;
    state.plays.push({ minute, side, route: "centro", outcome: "save", set: "penalty", shooterId: taker.player.id, keeperId: gk.player.id });
    push({ minute, type: "save", side: foe, playerName: gk.player.name, secondName: taker.player.name, text: `¡${gk.player.name} ATAJA el penal de ${taker.player.name}!` });
  } else {
    state.plays.push({ minute, side, route: "centro", outcome: "miss", set: "penalty", shooterId: taker.player.id });
    push({ minute, type: "miss", side, playerName: taker.player.name, text: `${taker.player.name} falla el penal: la pelota se va afuera.` });
  }
}

function resolveCard(
  state: LiveMatchState,
  side: Side,
  minute: number,
  rng: Rng,
  push: (e: Omit<MatchEvent, "score">) => void,
  power?: Powers
) {
  const players = onPitchPlayers(state, side).filter((s) => s.player.position !== "GK");
  if (!players.length) return;
  state.stats[side].fouls++;

  const offender = rng.weighted(
    players.map((s) => [s, 0.4 + s.player.attributes.aggression / 55 + (s.player.personality === "Temperamental" ? 1.2 : 0)] as const)
  );

  const strict = state.referee?.strict ?? 1;
  if (rng.chance(0.022 * strict) && offender.yellow === 0) {
    offender.red = 1;
    offender.onPitch = false;
    state.stats[side].red++;
    push({ minute, type: "card", side, playerName: offender.player.name, text: `¡ROJA DIRECTA! ${offender.player.name} deja al equipo con uno menos.` });
  } else if (rng.chance(0.16 * strict)) {
    offender.yellow++;
    state.stats[side].yellow++;
    if (offender.yellow >= 2) {
      offender.red = 1;
      offender.onPitch = false;
      state.stats[side].red++;
      push({ minute, type: "card", side, playerName: offender.player.name, text: `Segunda amarilla para ${offender.player.name}: expulsado.` });
    } else {
      push({ minute, type: "card", side, playerName: offender.player.name, text: `Tarjeta amarilla para ${offender.player.name}.` });
    }
  }

  // La falta da un balón parado al rival: penal (dentro del área) o tiro libre cercano
  if (power) {
    const foe: Side = side === "home" ? "away" : "home";
    const r = rng.next();
    if (r < 0.012) resolveSetPiece(state, foe, minute, rng, power, push, "penalty");
    else if (r < 0.14) resolveSetPiece(state, foe, minute, rng, power, push, "freekick");
  }
}

function isHumanSide(state: LiveMatchState, side: Side): boolean {
  return state.humanSides ? state.humanSides.includes(side) : side === state.userSide;
}

function autoSub(
  state: LiveMatchState,
  side: Side,
  minute: number,
  rng: Rng,
  push: (e: Omit<MatchEvent, "score">) => void
) {
  if (state.subsUsed[side] >= MAX_SUBS) return;
  const bench = benchPlayers(state, side);
  if (!bench.length) return;
  const tired = onPitchPlayers(state, side)
    .filter((s) => s.player.position !== "GK")
    .sort((a, b) => (a.player.fitness - a.fatigue) - (b.player.fitness - b.fatigue))[0];
  if (!tired) return;
  const wanted = groupOf(tired.player);
  const incoming =
    bench.filter((s) => groupOf(s.player) === wanted).sort((a, b) => b.player.overall - a.player.overall)[0] ??
    rng.pick(bench);

  tired.onPitch = false;
  incoming.onPitch = true;
  state.subsUsed[side]++;
  push({ minute, type: "sub", side, playerName: incoming.player.name, secondName: tired.player.name, text: `Cambio: entra ${incoming.player.name} por ${tired.player.name}.` });
}

/* ------------------------------------------------------------------ */
/* Acciones del usuario                                                */
/* ------------------------------------------------------------------ */

export interface LiveActionResult {
  state: LiveMatchState;
  error?: string;
}

export function makeSubstitution(state: LiveMatchState, outId: string, inId: string, forSide?: Side): LiveActionResult {
  if (state.finished) return { state, error: "El partido ha terminado." };
  const side = forSide ?? viewSideOf(state);
  if (state.subsUsed[side] >= MAX_SUBS) return { state, error: `Ya has agotado los ${MAX_SUBS} cambios.` };

  const next: LiveMatchState = JSON.parse(JSON.stringify(state));
  const out = next.squads[side][outId];
  const inc = next.squads[side][inId];
  if (!out || !out.onPitch) return { state, error: "Ese jugador no está en el campo." };
  if (!inc || inc.onPitch || inc.minutesPlayed > 0) return { state, error: "Ese suplente no está disponible." };

  out.onPitch = false;
  inc.onPitch = true;
  next.subsUsed[side]++;
  // Sangre fresca: pequeño empujón de inercia
  next.momentum = clamp(next.momentum + 5, -100, 100);
  next.events.push({
    minute: next.minute,
    type: "sub",
    side,
    playerName: inc.player.name,
    secondName: out.player.name,
    text: `Cambio en tu equipo: entra ${inc.player.name} por ${out.player.name}.`,
    score: [next.goals.home, next.goals.away],
  });
  return { state: next };
}

export function adjustTactics(state: LiveMatchState, patch: Partial<Tactics>, forSide?: Side): LiveActionResult {
  if (state.finished) return { state, error: "El partido ha terminado." };
  const sideUsed = forSide ?? viewSideOf(state);
  const usedAdj = state.adjBy ? state.adjBy[sideUsed] : state.adjustments;
  if (usedAdj >= MAX_ADJUSTMENTS) {
    return { state, error: `Máximo ${MAX_ADJUSTMENTS} ajustes tácticos por partido.` };
  }
  const next: LiveMatchState = JSON.parse(JSON.stringify(state));
  const side = sideUsed;
  next.teams[side] = { ...next.teams[side], tactics: { ...next.teams[side].tactics, ...patch } };
  next.adjustments++;
  if (next.adjBy) next.adjBy[side]++;

  const label =
    Object.keys(patch).length > 1 ? (patch.mentality ? `Plan táctico: ${patch.mentality}` : "Cambio de plan táctico") :
    patch.mentality ? `Mentalidad: ${patch.mentality}` :
    patch.pressing !== undefined ? `Presión ajustada a ${patch.pressing}` :
    patch.tempo !== undefined ? `Ritmo ajustado a ${patch.tempo}` :
    patch.width !== undefined ? `Amplitud ajustada a ${patch.width}` :
    patch.buildUp ? `Construcción: ${patch.buildUp}` :
    patch.attackZone ? `Zona de ataque: ${patch.attackZone}` :
    patch.defLine ? `Línea defensiva: ${patch.defLine}` : "Ajuste táctico";

  next.events.push({
    minute: next.minute,
    type: "info",
    side,
    text: `Instrucción desde el banquillo — ${label}.`,
    score: [next.goals.home, next.goals.away],
  });
  return { state: next };
}

/* ------------------------------------------------------------------ */
/* Cierre: convertir a MatchResult                                     */
/* ------------------------------------------------------------------ */

export function buildResult(state: LiveMatchState): MatchResult {
  const rng = new Rng(`${state.seed}:ratings`);
  const sides: Side[] = ["home", "away"];
  const lineups: Record<Side, MatchPlayerLine[]> = { home: [], away: [] };

  const resultFor = (side: Side) => {
    const foe: Side = side === "home" ? "away" : "home";
    return state.goals[side] > state.goals[foe] ? 1 : state.goals[side] === state.goals[foe] ? -0 + (state.goals.home === state.goals.away ? 0 : -1) : -1;
  };

  for (const side of sides) {
    for (const s of Object.values(state.squads[side])) {
      if (s.minutesPlayed === 0 && !s.started) continue;
      let r = 6.3;
      r += s.goals * 1.15 + s.assists * 0.7;
      r += resultFor(side) * 0.25;
      r -= s.yellow * 0.3 + s.red * 1.2;
      if (s.player.position === "GK") r += s.conceded === 0 ? 0.8 : -0.28 * s.conceded;
      else if (groupOf(s.player) === "DEF") r += s.conceded === 0 ? 0.45 : -0.15 * s.conceded;
      r += (rng.next() - 0.5) * 0.7;
      r = Math.max(3, Math.min(10, r));

      lineups[side].push({
        playerId: s.player.id,
        name: s.player.name,
        position: s.player.position,
        rating: Math.round(r * 10) / 10,
        goals: s.goals,
        assists: s.assists,
        minutes: Math.round(s.minutesPlayed),
        yellow: s.yellow,
        red: s.red,
        started: s.started,
      });
    }
  }

  const all = [
    ...lineups.home.map((l) => ({ l, side: "home" as Side })),
    ...lineups.away.map((l) => ({ l, side: "away" as Side })),
  ].sort((a, b) => b.l.rating - a.l.rating);
  const best = all[0];

  const sideRating = (side: Side) =>
    lineups[side].length
      ? Math.round((lineups[side].reduce((s, l) => s + l.rating, 0) / lineups[side].length) * 10) / 10
      : 6;

  /* Efectos posteriores solo para el equipo del usuario */
  const conditionUpdates: Record<string, ConditionUpdate> = {};
  const statUpdates: Record<string, StatUpdate> = {};
  const us = viewSideOf(state);
  const foe: Side = us === "home" ? "away" : "home";
  const res = state.goals[us] > state.goals[foe] ? 1 : state.goals[us] === state.goals[foe] ? 0 : -1;
  const cleanSheet = state.goals[foe] === 0 ? 1 : 0;

  for (const line of lineups[us]) {
    const s = state.squads[us][line.playerId];
    if (!s) continue;
    const perfDelta = (line.rating - 6.6) * 4.2;
    conditionUpdates[line.playerId] = {
      form: Math.round(clamp(s.player.form + perfDelta * 0.55 + res * 2.2, 15, 99)),
      morale: Math.round(clamp(s.player.morale + res * 3.4 + perfDelta * 0.25, 10, 99)),
      fitness: Math.round(clamp(s.player.fitness - Math.min(42, s.fatigue * 1.05), 18, 100)),
    };
    if (s.injured) {
      conditionUpdates[line.playerId].injuryDays = 3 + Math.floor(new Rng(`${state.seed}:inj:${line.playerId}`).next() * 40);
      conditionUpdates[line.playerId].injuryName = "Lesión muscular";
    } else if (s.red > 0 && state.fixtureId) {
      // Expulsión en partido oficial: sanción (≈ 1 partido por doble amarilla, 2 por roja directa)
      conditionUpdates[line.playerId].injuryDays = s.yellow === 0 ? 10 : 5;
      conditionUpdates[line.playerId].injuryName = s.yellow === 0 ? "Sanción (roja directa)" : "Sanción (doble amarilla)";
    }
    statUpdates[line.playerId] = {
      apps: line.minutes > 0 ? 1 : 0,
      goals: line.goals,
      assists: line.assists,
      minutes: line.minutes,
      yellow: line.yellow,
      red: line.red,
      cleanSheets: line.position === "GK" || groupOf(s.player) === "DEF" ? cleanSheet : 0,
      ratingSum: line.rating,
    };
  }
  // Suplentes sin jugar recuperan físico
  for (const s of Object.values(state.squads[us])) {
    if (s.minutesPlayed > 0 || s.started) continue;
    conditionUpdates[s.player.id] = {
      form: Math.round(clamp(s.player.form - 0.8, 15, 99)),
      morale: Math.round(clamp(s.player.morale + (res > 0 ? 0.8 : -1.4), 10, 99)),
      fitness: Math.round(Math.min(100, s.player.fitness + 3)),
    };
  }

  const build = (side: Side): MatchSideResult => ({
    clubId: state.teams[side].clubId,
    name: state.teams[side].name,
    short: state.teams[side].short,
    colors: state.teams[side].colors,
    isUser: side === viewSideOf(state),
    goals: state.goals[side],
    stats: state.stats[side],
    lineup: lineups[side].sort((a, b) => (b.started ? 1 : 0) - (a.started ? 1 : 0) || b.rating - a.rating),
    rating: sideRating(side),
  });

  return {
    id: state.id,
    date: state.date,
    competition: state.competition,
    round: state.round,
    leagueId: state.leagueId,
    home: build("home"),
    away: build("away"),
    events: state.events,
    userSide: viewSideOf(state),
    motm: best ? { name: best.l.name, rating: best.l.rating, side: best.side } : null,
    conditionUpdates,
    statUpdates,
    ...(state.shootout ? { penalties: { home: state.shootout.home, away: state.shootout.away, winner: state.shootout.winner } } : {}),
    duration: state.endMinute ?? 90,
    shotMap: buildShotMap(state),
    goalReplays: buildGoalReplays(state),
    duels: Object.values(state.duelTally ?? {}),
    formations: { home: state.teams.home.tactics.formation, away: state.teams.away.tactics.formation },
  };
}

/** Goles con lo necesario para animarlos de nuevo en el informe */
function buildGoalReplays(state: LiveMatchState): GoalReplayInfo[] {
  const nameOf = (id?: string) => {
    if (!id) return undefined;
    for (const side of ["home", "away"] as Side[]) { const s = state.squads[side][id]; if (s) return s.player.name; }
    return undefined;
  };
  return (state.plays ?? []).filter((p) => p.outcome === "goal").map((p) => ({
    minute: p.minute, side: p.side, route: p.route, ...(p.set ? { set: p.set } : {}),
    shooterId: p.shooterId, assisterId: p.assisterId, shooter: nameOf(p.shooterId), assister: nameOf(p.assisterId),
  }));
}

/** Posición aproximada de cada remate según la vía de ataque (determinista a partir del minuto y el rematador) */
function buildShotMap(state: LiveMatchState): ShotMark[] {
  const names = new Map<string, string>();
  for (const side of ["home", "away"] as Side[]) for (const s of Object.values(state.squads[side])) names.set(s.player.id, s.player.name);
  const out: ShotMark[] = [];
  for (const p of state.plays ?? []) {
    if (p.outcome === "none" || p.outcome === "corner") continue;
    let h = 0;
    for (const ch of `${p.minute}${p.shooterId ?? ""}${p.side}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const r1 = (h % 1000) / 1000;
    const r2 = ((h >>> 10) % 1000) / 1000;
    // distancia al arco (0 = línea de gol) y apertura lateral
    let depth = 6 + r1 * 22;
    let lateral = 50 + (r2 - 0.5) * 36;
    if (p.route === "bandas") lateral = r2 < 0.5 ? 22 + r2 * 20 : 68 + (r2 - 0.5) * 20;
    else if (p.route === "largo") depth = 22 + r1 * 14;
    if (p.set === "penalty") { depth = 11; lateral = 50; }
    else if (p.set === "freekick") { depth = 17 + r1 * 8; }
    else if (p.set === "corner") { depth = 4 + r1 * 8; lateral = 40 + r2 * 20; }
    const attacksRight = p.side === "home";
    out.push({
      minute: p.minute, side: p.side,
      x: Math.round((attacksRight ? 100 - depth : depth) * 10) / 10,
      y: Math.round(lateral * 10) / 10,
      outcome: p.outcome, ...(p.set ? { set: p.set } : {}),
      ...(p.shooterId && names.get(p.shooterId) ? { player: names.get(p.shooterId) } : {}),
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Ayudas para la interfaz                                             */
/* ------------------------------------------------------------------ */

export interface LiveAdvice {
  text: string;
  tone: "good" | "warn" | "bad";
}

/** Consejos del segundo entrenador según lo que está pasando */
export function dugoutAdvice(state: LiveMatchState): LiveAdvice[] {
  const out: LiveAdvice[] = [];
  const us = viewSideOf(state);
  const foe: Side = us === "home" ? "away" : "home";
  const diff = state.goals[us] - state.goals[foe];

  const tired = onPitchPlayers(state, us).filter((s) => s.player.fitness - s.fatigue < 55);
  if (tired.length >= 3) {
    out.push({ text: `${tired.length} jugadores están fundidos. Considera refrescar el equipo.`, tone: "bad" });
  } else if (tired.length) {
    out.push({ text: `${tired[0].player.name} empieza a acusar el esfuerzo.`, tone: "warn" });
  }

  const booked = onPitchPlayers(state, us).filter((s) => s.yellow === 1);
  if (booked.length) {
    out.push({ text: `${booked.map((s) => s.player.name).join(", ")} con amarilla: riesgo de expulsión.`, tone: "warn" });
  }

  if (state.minute >= 65 && diff < 0) {
    out.push({ text: "Vamos por detrás y queda poco: subir la mentalidad puede ser la única opción.", tone: "warn" });
  }
  if (state.minute >= 75 && diff > 0) {
    out.push({ text: "Con la ventaja a favor, cerrarse atrás protegería el resultado.", tone: "good" });
  }
  if (state.momentum >= 35) out.push({ text: "El equipo domina el partido: es el momento de apretar.", tone: "good" });
  if (state.momentum <= -35) out.push({ text: "El rival nos está comiendo. Hay que frenar el partido.", tone: "bad" });

  if (state.stats[us].shots >= 8 && state.goals[us] === 0) {
    out.push({ text: "Generamos ocasiones pero no entran: falta pegada arriba.", tone: "warn" });
  }
  if (!out.length) out.push({ text: "El partido está controlado. Sin novedades desde el banquillo.", tone: "good" });
  return out.slice(0, 4);
}

/** Consejos del segundo entrenador en el descanso: dónde atacar, quién puede marcar diferencia y qué cambio hacer */
export function halftimeAdvice(state: LiveMatchState, side?: Side): LiveAdvice[] {
  const us = side ?? viewSideOf(state);
  const foe: Side = us === "home" ? "away" : "home";
  const out: LiveAdvice[] = [];
  const mine = onPitchPlayers(state, us);
  const theirs = onPitchPlayers(state, foe);
  const tactics = state.teams[us].tactics;
  const diff = state.goals[us] - state.goals[foe];

  // 1. Por dónde atacar: la zona donde la defensa rival es más floja
  const flanks = theirs.filter((s) => ["LB", "RB"].includes(s.player.position));
  const centre = theirs.filter((s) => ["CB", "DM"].includes(s.player.position));
  const avg = (l: LivePlayerState[]) => (l.length ? l.reduce((a, s) => a + effective(s.player, s.fatigue), 0) / l.length : 60);
  const weakFlank = [...flanks].sort((a, b) => effective(a.player, a.fatigue) - effective(b.player, b.fatigue))[0];
  const zone = tactics.attackZone ?? "Mixto";
  if (flanks.length && avg(flanks) + 1.5 < avg(centre)) {
    out.push({
      text: `Por la banda de ${weakFlank.player.name} el rival es más débil${zone !== "Bandas" ? ": cambiá la zona de ataque a «Bandas»." : ": seguí atacando por las bandas."}`,
      tone: "good",
    });
  } else if (centre.length) {
    const weakC = [...centre].sort((a, b) => effective(a.player, a.fatigue) - effective(b.player, b.fatigue))[0];
    out.push({
      text: `Su zona central, con ${weakC.player.name}, se ve vulnerable${zone !== "Centro" ? ": probá la zona de ataque «Centro»." : ": seguí buscando por el centro."}`,
      tone: "good",
    });
  }

  // 2. Quién puede marcar la diferencia
  const attackers = mine.filter((s) => ["ST", "LW", "RW", "AM", "CM"].includes(s.player.position) && conditionOf(s) >= 55);
  const star = [...attackers].sort((a, b) =>
    (effective(b.player, b.fatigue) + b.player.attributes.finishing * 0.25 + b.goals * 6) -
    (effective(a.player, a.fatigue) + a.player.attributes.finishing * 0.25 + a.goals * 6))[0];
  if (star) {
    out.push({ text: `${star.player.name} está en buen momento (nivel ${Math.round(star.player.overall)}${star.goals ? `, ya marcó ${star.goals}` : ""}): buscalo más en el segundo tiempo.`, tone: "good" });
  }
  const bench = benchPlayers(state, us);
  const joker = [...bench].filter((s) => groupOf(s.player) === "DEL" || groupOf(s.player) === "MED")
    .sort((a, b) => b.player.overall - a.player.overall)[0];
  if (joker && state.subsUsed[us] < MAX_SUBS) {
    out.push({ text: `Desde el banquillo, ${joker.player.name} (nivel ${Math.round(joker.player.overall)}, ${Math.round(joker.player.fitness)}% de físico) puede aportar piernas frescas.`, tone: "good" });
  }

  // 3. Qué cambio hacer
  const tired = [...mine].filter((s) => s.player.position !== "GK").sort((a, b) => conditionOf(a) - conditionOf(b))[0];
  if (tired && conditionOf(tired) < 70 && state.subsUsed[us] < MAX_SUBS) {
    const grp = groupOf(tired.player);
    const rel = [...bench].filter((s) => groupOf(s.player) === grp).sort((a, b) => b.player.overall - a.player.overall)[0];
    out.push({
      text: `${tired.player.name} ya está al ${Math.round(conditionOf(tired))}% de condición${rel ? `: podés cambiarlo por ${rel.player.name}` : ""}.`,
      tone: conditionOf(tired) < 55 ? "bad" : "warn",
    });
  }
  const booked = mine.filter((s) => s.yellow === 1);
  if (booked.length) out.push({ text: `${booked[0].player.name} tiene amarilla: cuidado con una expulsión.`, tone: "warn" });

  // 4. Planteo general
  if (diff < 0) out.push({ text: "Vamos perdiendo: subí la mentalidad y la presión para ir a buscarlo.", tone: "warn" });
  else if (diff > 0) out.push({ text: "Ganamos al descanso: cerrá espacios con línea baja y contraataque para sostenerlo.", tone: "good" });
  else if (state.stats[us].shots + 2 < state.stats[foe].shots) out.push({ text: "El rival remata más que nosotros: hay que tener más el balón y subir el ritmo.", tone: "warn" });
  else out.push({ text: "Partido parejo: un cambio inteligente puede inclinar la balanza.", tone: "good" });

  return out.slice(0, 5);
}

export function momentumLabel(m: number): string {
  if (m >= 45) return "Dominio total";
  if (m >= 18) return "Llevamos la iniciativa";
  if (m > -18) return "Partido igualado";
  if (m > -45) return "El rival manda";
  return "Nos están arrollando";
}

export function conditionOf(s: LivePlayerState): number {
  return clamp(s.player.fitness - s.fatigue, 0, 100);
}

/* ------------------------------------------------------------------ */
/* Partidos con dos managers humanos (sincronización por registro)     */
/* ------------------------------------------------------------------ */

export interface LiveAction {
  /** Identificador único (para no duplicar al sincronizar) */
  id: string;
  side: Side;
  /** La acción se aplica una vez simulado este minuto */
  minute: number;
  kind: "sub" | "tactic";
  outId?: string;
  inId?: string;
  patch?: Partial<Tactics>;
}

/**
 * Reconstruye el partido desde cero hasta `toMinute` aplicando el registro de
 * acciones de ambos managers. Es determinista: los dos clientes obtienen
 * exactamente el mismo estado con el mismo registro.
 */
export function replayLive(fresh: LiveMatchState, actions: LiveAction[], toMinute: number): LiveMatchState {
  const sorted = [...actions].sort((a, b) => a.minute - b.minute || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let st: LiveMatchState = JSON.parse(JSON.stringify(fresh));
  let i = 0;
  const applyUpTo = (m: number) => {
    while (i < sorted.length && sorted[i].minute <= m) {
      const a = sorted[i++];
      const r = a.kind === "sub"
        ? makeSubstitution(st, a.outId ?? "", a.inId ?? "", a.side)
        : adjustTactics(st, a.patch ?? {}, a.side);
      if (!r.error) st = r.state;
    }
  };
  applyUpTo(0);
  for (let m = 1; m <= Math.min(120, toMinute); m++) {
    st = advanceLive(st, m).state;
    applyUpTo(m);
  }
  return st;
}
