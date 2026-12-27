/**
 * src/components/pitch/PitchEngine.ts
 * Motor gráfico del campo (canvas 2D, sin React ni dependencias).
 *
 * - Campo vertical: el equipo del usuario siempre ataca hacia ARRIBA.
 * - Cada jugador tiene una posición base (formación) y se mueve con velocidad
 *   limitada: el bloque sube cuando su equipo tiene el balón y se repliega
 *   cuando defiende, y todos se desplazan hacia donde está el balón.
 * - Cada jugada del motor de simulación se convierte en una cadena de pases,
 *   conducciones y un remate (gol, parada, fuera o córner).
 */

export type Side = "home" | "away";
export type Role = "G" | "D" | "M" | "F";
export type Route = "posesion" | "bandas" | "centro" | "contra" | "largo";
export type Outcome = "none" | "goal" | "save" | "miss" | "corner";

export interface PitchPlayerInfo {
  id: string;
  name: string;
  num: number;
  role: Role;
  baseX: number; // 0..1 (izquierda→derecha, visto desde su propio arco)
  baseD: number; // 0..1 (0 = su arco, 1 = arco rival)
}

export interface TeamLook {
  short: string;
  primary: string;
  secondary: string;
}

export interface PlayInfo {
  side: Side;
  route: Route;
  outcome: Outcome;
  shooterId?: string;
  assisterId?: string;
  keeperId?: string;
  label?: string;
  /** Balón parado: la jugada se anima con su propia puesta en escena */
  set?: "corner" | "freekick" | "penalty";
  seed: number;
}

/* ------------------------------------------------------------------ */

const W = 68;
const H = 100;
const TOP = 2.5;
const BOT = 97.5;
const SPAN = BOT - TOP;

interface P extends PitchPlayerInfo {
  side: Side;
  x: number; y: number;
  tx: number; ty: number;
  ov?: { x: number; y: number; until: number; fast: boolean };
  card?: { type: "yellow" | "red"; until: number };
  seedPhase: number;
}

type Step =
  | { k: "pass"; from: string | "ball"; to: string; dur: number; arc: number }
  | { k: "carry"; pid: string; x: number; y: number; dur: number; chase?: boolean }
  | { k: "shot"; pid: string; outcome: Outcome; dur: number; keeperId?: string; gx: number }
  | { k: "hold"; pid?: string; dur: number }
  | { k: "reset"; dur: number };

function hexToRgb(hex: string): [number, number, number] {
  let h = (hex || "#888").replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function lum(hex: string) {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
function colorDist(a: string, b: string) {
  const x = hexToRgb(a), y = hexToRgb(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);

/** Posición base según la ranura de la formación */
export function slotBase(slot: string): { x: number; d: number; role: Role; num: number } {
  const s = slot.toUpperCase();
  const m = /^([A-Z]+)(\d?)$/.exec(s);
  const k = m ? m[1] : s;
  const i = m && m[2] ? parseInt(m[2], 10) : 0;
  switch (k) {
    case "GK": return { x: 0.5, d: 0.04, role: "G", num: 1 };
    case "LB": return { x: 0.1, d: 0.24, role: "D", num: 3 };
    case "RB": return { x: 0.9, d: 0.24, role: "D", num: 2 };
    case "CB": return { x: i === 1 ? 0.36 : i === 2 ? 0.64 : 0.5, d: 0.2, role: "D", num: 4 + Math.max(0, i - 1) };
    case "DM": return { x: i === 1 ? 0.38 : i === 2 ? 0.62 : 0.5, d: 0.38, role: "M", num: i === 2 ? 5 : 6 };
    case "CM": return { x: i === 1 ? 0.3 : i === 2 ? 0.7 : 0.5, d: 0.5, role: "M", num: i === 2 ? 7 : 8 };
    case "LM": return { x: 0.09, d: 0.53, role: "M", num: 11 };
    case "RM": return { x: 0.91, d: 0.53, role: "M", num: 7 };
    case "AM": return { x: 0.5, d: 0.65, role: "M", num: 10 };
    case "LW": return { x: 0.13, d: 0.74, role: "F", num: 11 };
    case "RW": return { x: 0.87, d: 0.74, role: "F", num: 7 };
    case "ST": return { x: i === 1 ? 0.38 : i === 2 ? 0.62 : 0.5, d: 0.85, role: "F", num: i === 2 ? 19 : 9 };
    default: return { x: 0.5, d: 0.5, role: "M", num: 12 };
  }
}

export class PitchEngine {
  private ctx: CanvasRenderingContext2D;
  private cssW = 0; private cssH = 0; private scale = 1; private dpr = 1;
  private bg: HTMLCanvasElement | null = null;

  private players = new Map<string, P>();
  private look: Record<Side, TeamLook> = {
    home: { short: "LOC", primary: "#2563eb", secondary: "#ffffff" },
    away: { short: "VIS", primary: "#dc2626", secondary: "#ffffff" },
  };
  private bottom: Side = "home";
  private defLine: Record<Side, number> = { home: 0, away: 0 };

  private ball = { x: W / 2, y: H / 2, z: 0, hid: null as string | null };
  private holderSide: Side = "home";
  private steps: Step[] = [];
  private stepT = 0;
  private stepFrom = { x: 0, y: 0 };
  private now = 0;
  private raf = 0;
  private last = 0;
  private banner: { text: string; sub: string; until: number; side: Side } | null = null;
  private tag: { text: string; until: number } | null = null;
  private flash: { side: Side; until: number } | null = null;
  private net: { side: Side; until: number } | null = null;
  public onGoal: (() => void) | null = null;
  private selectedId: string | null = null;

  setSelected(id: string | null) { this.selectedId = id; }

  /** Jugador del equipo de abajo (el del usuario) más cercano al punto tocado, en px CSS */
  hit(cssX: number, cssY: number): string | null {
    if (!this.cssW) return null;
    const x = (cssX / this.cssW) * W;
    const y = (cssY / this.cssH) * H;
    let best: string | null = null;
    let bd = 5.5;
    for (const p of this.players.values()) {
      if (p.side !== this.bottom) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) { bd = d; best = p.id; }
    }
    return best;
  }

  constructor(private canvas: HTMLCanvasElement) {
    const c = canvas.getContext("2d");
    if (!c) throw new Error("Canvas no disponible");
    this.ctx = c;
  }

  /* ----------------------------- API ----------------------------- */

  setLook(home: TeamLook, away: TeamLook, bottom: Side) {
    this.look = { home: { ...home }, away: { ...away } };
    this.bottom = bottom;
    // Si ambos colores se parecen, el visitante usa su color secundario
    const top: Side = bottom === "home" ? "away" : "home";
    if (colorDist(this.look[bottom].primary, this.look[top].primary) < 70) {
      const alt = this.look[top].secondary;
      this.look[top].primary = colorDist(alt, this.look[bottom].primary) > 110 ? alt : (lum(this.look[bottom].primary) > 0.5 ? "#1f2937" : "#f3f4f6");
      this.look[top].secondary = lum(this.look[top].primary) > 0.5 ? "#111827" : "#ffffff";
    }
  }

  setDefLine(side: Side, v: number) { this.defLine[side] = v; }

  /** Sincroniza los jugadores en cancha (mantiene la posición de los que siguen) */
  setSquad(side: Side, list: PitchPlayerInfo[]) {
    const ids = new Set(list.map((p) => p.id));
    for (const [id, p] of this.players) if (p.side === side && !ids.has(id)) this.players.delete(id);
    list.forEach((info, i) => {
      const ex = this.players.get(info.id);
      if (ex) { Object.assign(ex, info); return; }
      const pos = this.basePos(side, info.baseX, info.baseD);
      this.players.set(info.id, {
        ...info, side, x: pos.x, y: pos.y, tx: pos.x, ty: pos.y, seedPhase: (i * 1.7 + (side === "home" ? 0 : 3)) % 6.28,
      });
    });
  }

  card(playerId: string | null, type: "yellow" | "red") {
    if (!playerId) return;
    const p = this.players.get(playerId);
    if (p) p.card = { type, until: this.now + 2600 };
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.cssW = Math.max(120, r.width);
    this.cssH = this.cssW * (H / W);
    this.canvas.style.height = `${this.cssH}px`;
    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);
    this.scale = (this.cssW * this.dpr) / W;
    this.bg = null;
  }

  start() {
    this.resize();
    cancelAnimationFrame(this.raf);
    this.last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - this.last) / 1000);
      this.last = t;
      this.now = t;
      this.update(dt);
      this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() { cancelAnimationFrame(this.raf); }

  /** Avanza el reloj a mano (para pruebas sin requestAnimationFrame) */
  tick(ms: number, step = 16) {
    for (let t = 0; t < ms; t += step) {
      this.now += step;
      this.update(step / 1000);
    }
    this.draw();
  }

  /** Arranca la jugada de un minuto. `ms` = duración total de la animación */
  play(play: PlayInfo, ms: number) {
    const rnd = mulberry(play.seed);
    const side = play.side;
    const mine = [...this.players.values()].filter((p) => p.side === side);
    const foe = [...this.players.values()].filter((p) => p.side !== side);
    if (mine.length < 6) return;
    this.holderSide = side;
    this.stepT = 0;
    if (play.set || play.outcome === "corner") { this.playSet(play, ms, mine, foe, rnd); return; }

    const ofRole = (r: Role[]) => mine.filter((p) => r.includes(p.role));
    const pick = <T,>(arr: T[], not: string[] = []) => {
      const a = arr.filter((p) => !not.includes((p as unknown as P).id));
      const src = a.length ? a : arr;
      return src[Math.floor(rnd() * src.length)];
    };
    const wide = (p: P) => p.baseX < 0.2 || p.baseX > 0.8;

    const gk = mine.find((p) => p.role === "G");
    const defs = ofRole(["D"]);
    const mids = ofRole(["M"]);
    const fwds = ofRole(["F"]);
    const sorted = [...mine].filter((p) => p.role !== "G").sort((a, b) => a.baseD - b.baseD);

    const shooter =
      (play.shooterId && this.players.get(play.shooterId)) ||
      pick(fwds.length ? fwds : mids.length ? mids : sorted);
    const hasShot = play.outcome !== "none";
    let assister: P | undefined = play.assisterId ? this.players.get(play.assisterId) : undefined;
    if (assister && assister.id === shooter.id) assister = undefined;

    const chain: P[] = [];
    const add = (p?: P) => { if (p && (!chain.length || chain[chain.length - 1].id !== p.id)) chain.push(p); };
    const startPlayer = ((): P => {
      if (play.route === "contra" || play.route === "largo") return pick([...(gk ? [gk] : []), ...defs.filter((d) => d.baseD < 0.3)]);
      return pick(defs.length ? defs : sorted, [shooter.id]);
    })();

    let carryTo: { x: number; y: number; pid: string } | null = null;
    const dir = side === this.bottom ? -1 : 1; // sentido del ataque en y

    switch (play.route) {
      case "posesion": {
        add(startPlayer);
        add(pick(defs, [startPlayer.id, shooter.id]));
        add(pick(mids.filter((m) => m.baseD < 0.55), [shooter.id]));
        add(pick(mids, [shooter.id]));
        add(pick(mids, [shooter.id]));
        if (assister) add(assister);
        break;
      }
      case "bandas": {
        add(startPlayer);
        add(pick(mids.length ? mids : sorted, [shooter.id]));
        const w = (assister && wide(assister) ? assister : pick([...mine].filter((p) => wide(p) && p.role !== "G" && p.id !== shooter.id).concat(sorted.slice(0, 1)), [shooter.id])) as P;
        add(w);
        carryTo = { pid: w.id, x: w.baseX < 0.5 ? 5 : W - 5, y: 0 };
        assister = w;
        break;
      }
      case "centro": {
        add(startPlayer);
        add(pick(mids.length ? mids : sorted, [shooter.id]));
        if (assister) add(assister);
        else add(pick(mids.filter((m) => m.baseD > 0.45).concat(fwds.filter((f) => f.id !== shooter.id)), [shooter.id]));
        break;
      }
      case "contra": {
        add(startPlayer);
        const runner = (assister ?? pick(fwds.concat(mids).filter((p) => p.id !== shooter.id), [shooter.id])) as P;
        add(runner);
        assister = runner;
        carryTo = { pid: runner.id, x: runner.x < W / 2 ? 18 : W - 18, y: 0 };
        break;
      }
      case "largo": {
        add(startPlayer);
        add(assister ?? pick(mids.concat(fwds), [shooter.id]));
        break;
      }
    }
    if (hasShot) add(shooter);
    else if (chain.length < 3) add(pick(mids, chain.map((c) => c.id)));

    // Los pases van hacia delante o de lado: ordena los intermedios por profundidad (sin repetir jugadores)
    {
      const head = chain[0];
      const tail = hasShot ? chain[chain.length - 1] : undefined;
      const seen = new Set<string>([head.id, ...(tail ? [tail.id] : [])]);
      const midl = chain.slice(1, tail ? chain.length - 1 : chain.length)
        .filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
        .sort((a, b) => a.baseD - b.baseD);
      chain.length = 0;
      chain.push(head, ...midl);
      if (tail && tail.id !== head.id) chain.push(tail);
    }

    // Jugada individual: el rematador recibe en la medianía y se lleva el balón gambeteando
    const solo = hasShot && shooter.role !== "G" && (play.route === "posesion" || play.route === "centro") && rnd() < 0.34;
    if (solo) {
      chain.length = 0;
      add(startPlayer);
      add(pick(mids.filter((m) => m.baseD < 0.6 && m.id !== shooter.id).length ? mids.filter((m) => m.baseD < 0.6 && m.id !== shooter.id) : sorted, [shooter.id, startPlayer.id]));
      add(shooter);
    }

    // ---- construir los pasos --------------------------------------
    const raw: Step[] = [];
    const fast = play.route === "contra" || play.route === "largo";
    raw.push({ k: "pass", from: "ball", to: chain[0].id, dur: 0.6, arc: 0 });
    for (let i = 0; i < chain.length - 1; i++) {
      const a = chain[i], b = chain[i + 1];
      const lastBeforeShot = hasShot && i === chain.length - 2;
      if (carryTo && a.id === carryTo.pid) {
        raw.push({ k: "carry", pid: a.id, x: carryTo.x, y: this.depthY(side, 0.82 + rnd() * 0.05), dur: 1.5, chase: true });
        raw.push({ k: "pass", from: a.id, to: b.id, dur: 0.9, arc: 1.4 });
        continue;
      }
      const longBall = (play.route === "largo" && i === 0) || (play.route === "contra" && i === 0) || Math.abs(a.baseD - b.baseD) > 0.45;
      raw.push({ k: "hold", pid: a.id, dur: lastBeforeShot ? 0.35 : fast ? 0.15 : 0.45 + rnd() * 0.25 });
      // Regate: algunos jugadores conducen el balón hacia adelante antes de soltarlo
      if (!fast && !lastBeforeShot && a.role !== "G" && a.baseD > 0.3 && rnd() < 0.3) {
        const adv = clamp(a.baseD + 0.12, 0.35, 0.86);
        raw.push({ k: "carry", pid: a.id, x: clamp(a.x + (rnd() < 0.5 ? -1 : 1) * (4 + rnd() * 4), 6, W - 6), y: this.depthY(side, adv), dur: 1.0, chase: true });
      }
      raw.push({ k: "pass", from: a.id, to: b.id, dur: longBall ? 1.5 : lastBeforeShot ? 0.8 : 0.8 + rnd() * 0.2, arc: longBall ? 3 : 0 });
    }
    if (solo) {
      // Dos gambetas seguidas: el primer rival queda atrás y el segundo también
      const sx = shooter.x < W / 2 ? 1 : -1;
      raw.push({ k: "carry", pid: shooter.id, x: clamp(shooter.x + sx * 9, 7, W - 7), y: this.depthY(side, 0.7), dur: 1.1, chase: true });
      raw.push({ k: "carry", pid: shooter.id, x: clamp(W / 2 - sx * 4 + (rnd() - 0.5) * 4, 10, W - 10), y: this.depthY(side, 0.83), dur: 1.0, chase: true });
    }
    if (hasShot) {
      const gx = W / 2 + (rnd() - 0.5) * 8;
      raw.push({ k: "hold", pid: shooter.id, dur: 0.35 });
      raw.push({ k: "shot", pid: shooter.id, outcome: play.outcome, dur: 1.1, keeperId: play.keeperId, gx });
      raw.push({ k: "hold", dur: play.outcome === "goal" ? 3 : 1.4 });
      if (play.outcome === "goal") raw.push({ k: "reset", dur: 0.2 });
    } else {
      const lastP = chain[chain.length - 1];
      const foeDef = foe.filter((q) => q.role === "D").sort((a, b) => Math.abs(a.x - lastP.x) - Math.abs(b.x - lastP.x))[0];
      raw.push({ k: "hold", pid: lastP.id, dur: 0.5 });
      if (foeDef && rnd() < 0.6) {
        // El ataque se frena: un defensa rival corta el pase
        raw.push({ k: "pass", from: lastP.id, to: foeDef.id, dur: 0.7, arc: 0 });
        raw.push({ k: "hold", pid: foeDef.id, dur: 0.8 });
      } else {
        raw.push({ k: "hold", pid: lastP.id, dur: 1.0 });
      }
    }

    // Escala los tiempos para que quepan en `ms`
    const total = raw.reduce((s, st) => s + st.dur, 0);
    const k = (ms / 1000) / total;
    this.steps = raw.map((s) => ({ ...s, dur: Math.max(0.12, s.dur * k) }));
    this.beginStep();

    if (play.label) this.tag = { text: play.label, until: this.now + ms };
    void dir;
  }

  /** Puesta en escena de córners, tiros libres y penales */
  private playSet(play: PlayInfo, ms: number, mine: P[], foe: P[], rnd: () => number) {
    const side = play.side;
    const kind = play.set ?? "corner";
    const goalY = this.goalPoint(side).y;
    const inward = side === this.bottom ? 1 : -1; // desde la línea de gol hacia la cancha
    const ay = (d: number) => goalY + inward * d;
    const field = mine.filter((p) => p.role !== "G");
    const foeField = foe.filter((p) => p.role !== "G");
    const foeGk = foe.find((p) => p.role === "G");
    const hold = (p: P, x: number, y: number, fast = true) => { p.ov = { x: clamp(x, 3.5, W - 3.5), y: clamp(y, TOP + 1, BOT - 1), until: this.now + ms + 500, fast }; };
    const byId = (id?: string) => (id ? this.players.get(id) : undefined);
    const raw: Step[] = [];
    const tag = kind === "penalty" ? "¡PENAL!" : kind === "freekick" ? "Tiro libre" : "Córner";
    const shotOutcome: Outcome = play.outcome === "corner" ? "none" : play.outcome;
    const gx = W / 2 + (rnd() - 0.5) * 9;

    if (kind === "penalty") {
      const shooter = byId(play.shooterId) ?? field.sort((a, b) => b.baseD - a.baseD)[0];
      hold(shooter, W / 2, ay(11));
      const others = [...field.filter((p) => p.id !== shooter.id), ...foeField];
      others.forEach((p, i) => hold(p, W / 2 + (i % 2 ? 1 : -1) * (9 + Math.floor(i / 2) * 3.4), ay(17.5 + (i % 3) * 1.6)));
      if (foeGk) hold(foeGk, W / 2, goalY + -inward * -0.8);
      raw.push({ k: "hold", pid: shooter.id, dur: 2.2 });
      raw.push({ k: "shot", pid: shooter.id, outcome: shotOutcome === "none" ? "miss" : shotOutcome, dur: 0.9, keeperId: play.keeperId, gx });
      raw.push({ k: "hold", dur: shotOutcome === "goal" ? 3 : 1.4 });
      if (shotOutcome === "goal") raw.push({ k: "reset", dur: 0.2 });
    } else if (kind === "freekick") {
      const shooter = byId(play.shooterId) ?? field[Math.floor(rnd() * field.length)];
      const spotX = W / 2 + (rnd() - 0.5) * 26;
      const spotD = 20 + rnd() * 8;
      hold(shooter, spotX, ay(spotD + 2));
      // barrera de cuatro rivales a 9 m de la pelota, en la línea del arco
      const wall = [...foeField].sort((a, b) => Math.hypot(a.x - spotX, a.y - ay(spotD)) - Math.hypot(b.x - spotX, b.y - ay(spotD))).slice(0, 4);
      wall.forEach((p, i) => hold(p, spotX + (W / 2 - spotX) * 0.2 + (i - 1.5) * 1.9, ay(spotD - 8.5)));
      const rest = [...field.filter((p) => p.id !== shooter.id), ...foeField.filter((p) => !wall.includes(p))];
      rest.forEach((p, i) => hold(p, W / 2 + ((i % 6) - 2.5) * 5, ay(9 + (i % 3) * 3.2)));
      if (foeGk) hold(foeGk, W / 2 + (spotX - W / 2) * 0.12, goalY + inward * 1.2);
      raw.push({ k: "hold", pid: shooter.id, dur: 2.0 });
      raw.push({ k: "shot", pid: shooter.id, outcome: shotOutcome === "none" ? "miss" : shotOutcome, dur: 1.2, keeperId: play.keeperId, gx });
      raw.push({ k: "hold", dur: shotOutcome === "goal" ? 3 : 1.4 });
      if (shotOutcome === "goal") raw.push({ k: "reset", dur: 0.2 });
    } else {
      // Córner
      const left = rnd() < 0.5;
      const cx = left ? 2 : W - 2;
      const taker = byId(play.assisterId) ?? [...field].sort((a, b) => Math.abs(a.baseX - (left ? 0 : 1)) - Math.abs(b.baseX - (left ? 0 : 1)))[0];
      hold(taker, cx, ay(0.8));
      const header = byId(play.shooterId && play.shooterId !== taker.id && play.set ? play.shooterId : undefined)
        ?? [...field.filter((p) => p.id !== taker.id)].sort((a, b) => b.baseD - a.baseD)[Math.floor(rnd() * 3)] ?? field[0];
      const box = field.filter((p) => p.id !== taker.id);
      box.forEach((p, i) => {
        if (p.id === header.id) { hold(p, W / 2 + (left ? 3 : -3), ay(7.5)); return; }
        if (p.role === "D" && p.baseD < 0.3) { hold(p, W / 2 + (i % 2 ? 7 : -7), ay(30)); return; }
        hold(p, W / 2 + ((i % 5) - 2) * 4.6, ay(6 + (i % 3) * 3));
      });
      foeField.forEach((p, i) => hold(p, W / 2 + ((i % 6) - 2.5) * 3.6, ay(5 + (i % 3) * 3.4)));
      if (foeGk) hold(foeGk, W / 2 + (left ? -2 : 2), goalY + inward * 2.2);
      raw.push({ k: "hold", pid: taker.id, dur: 2.0 });
      raw.push({ k: "pass", from: taker.id, to: header.id, dur: 1.3, arc: 4 });
      if (play.set && shotOutcome !== "none") {
        raw.push({ k: "hold", pid: header.id, dur: 0.15 });
        raw.push({ k: "shot", pid: header.id, outcome: shotOutcome, dur: 0.8, keeperId: play.keeperId, gx });
        raw.push({ k: "hold", dur: shotOutcome === "goal" ? 3 : 1.4 });
        if (shotOutcome === "goal") raw.push({ k: "reset", dur: 0.2 });
      } else {
        // la defensa despeja
        const clearer = foeField.sort((a, b) => Math.hypot(a.x - header.x, a.y - header.y) - Math.hypot(b.x - header.x, b.y - header.y))[0];
        if (clearer) {
          raw.push({ k: "pass", from: header.id, to: clearer.id, dur: 0.5, arc: 0 });
          raw.push({ k: "hold", pid: clearer.id, dur: 1.2 });
        } else raw.push({ k: "hold", dur: 1.2 });
      }
    }

    const total = raw.reduce((s, st) => s + st.dur, 0);
    const k = (ms / 1000) / total;
    this.steps = raw.map((s) => ({ ...s, dur: Math.max(0.12, s.dur * k) }));
    this.ball.hid = null;
    this.beginStep();
    this.tag = { text: play.label ? `${play.label} · ${tag}` : tag, until: this.now + ms };
    this.banner = { text: tag, sub: byId(play.shooterId)?.name ?? "", until: this.now + Math.min(ms, 1600), side };
  }

  /* ------------------------- Geometría --------------------------- */

  private depthY(side: Side, d: number) {
    return side === this.bottom ? BOT - d * SPAN : TOP + d * SPAN;
  }
  private basePos(side: Side, bx: number, bd: number) {
    const x = 6 + bx * (W - 12);
    return { x: side === this.bottom ? x : W - x, y: this.depthY(side, bd) };
  }
  private depthOf(side: Side, y: number) {
    return side === this.bottom ? (BOT - y) / SPAN : (y - TOP) / SPAN;
  }
  private goalPoint(side: Side) {
    // portería que ataca `side`
    return { x: W / 2, y: side === this.bottom ? TOP : BOT };
  }

  /* --------------------------- Lógica ----------------------------- */

  private beginStep() {
    const st = this.steps[0];
    this.stepT = 0;
    if (!st) return;
    this.stepFrom = { x: this.ball.x, y: this.ball.y };
    if (st.k === "pass") {
      if (st.from !== "ball") {
        const f = this.players.get(st.from);
        if (f) this.stepFrom = { x: f.x, y: f.y };
      }
      this.ball.hid = null;
      const r = this.players.get(st.to);
      const f = this.players.get(st.from === "ball" ? st.to : st.from);
      if (r && f) {
        // el receptor se mueve para recibir, un poco hacia delante
        const dirY = r.side === this.bottom ? -1 : 1;
        // el receptor se ofrece hacia adelante; si el pase viene de más arriba, sube a la altura del pasador
        const fDepth = this.depthOf(r.side, f.y), rDepth = this.depthOf(r.side, r.y);
        const wantY = f.side === r.side && fDepth > rDepth - 0.02 ? this.depthY(r.side, fDepth + 0.015) : r.y + dirY * 3;
        r.ov = { x: clamp(r.x + (r.x < W / 2 ? 1 : -1) * 1.5, 4, W - 4), y: clamp(wantY, TOP + 3, BOT - 3), until: this.now + st.dur * 1000 + 300, fast: true };
      }
    } else if (st.k === "carry") {
      const p = this.players.get(st.pid);
      if (p) p.ov = { x: st.x, y: st.y, until: this.now + st.dur * 1000 + 200, fast: true };
      this.ball.hid = st.pid;
      if (p && st.chase) {
        // Los dos rivales más cercanos salen a marcarlo… y se quedan atrás
        const rivals = [...this.players.values()]
          .filter((q) => q.side !== p.side && q.role !== "G")
          .sort((a, b) => Math.hypot(a.x - st.x, a.y - st.y) - Math.hypot(b.x - st.x, b.y - st.y))
          .slice(0, 2);
        rivals.forEach((q, i) => {
          q.ov = { x: clamp(st.x + (i === 0 ? 2.6 : -2.6), 4, W - 4), y: st.y + (q.side === this.bottom ? -1 : 1) * -1.8, until: this.now + st.dur * 1000 + 500, fast: false };
        });
      }
    } else if (st.k === "shot") {
      const p = this.players.get(st.pid);
      if (p) this.stepFrom = { x: p.x, y: p.y };
      this.ball.hid = null;
      const att = p?.side ?? this.holderSide;
      const foeSide: Side = att === "home" ? "away" : "home";
      const keeper = [...this.players.values()].find((q) => q.side === foeSide && q.role === "G");
      if (keeper) {
        const gy = this.goalPoint(att).y;
        const dive = st.outcome === "save" ? st.gx : st.outcome === "goal" ? st.gx + (st.gx < W / 2 ? 5 : -5) : W / 2 + (st.gx - W / 2) * 0.4;
        keeper.ov = { x: clamp(dive, W / 2 - 8, W / 2 + 8), y: gy + (att === this.bottom ? 2.5 : -2.5), until: this.now + st.dur * 1000 + 900, fast: true };
      }
    } else if (st.k === "hold") {
      this.ball.hid = st.pid ?? this.ball.hid;
    } else if (st.k === "reset") {
      this.ball.hid = null;
    }
  }

  private shotTarget(st: Extract<Step, { k: "shot" }>, shooterSide: Side) {
    const g = this.goalPoint(shooterSide);
    const out = shooterSide === this.bottom ? -1 : 1;
    switch (st.outcome) {
      case "goal": return { x: st.gx, y: g.y + out * 1.8 };
      case "save": return { x: clamp(st.gx, W / 2 - 7, W / 2 + 7), y: g.y - out * -2.2 };
      case "miss": return { x: st.gx < W / 2 ? W / 2 - 9.5 : W / 2 + 9.5, y: g.y + out * 5 };
      default: return { x: st.gx < W / 2 ? W / 2 - 6 : W / 2 + 6, y: g.y + out * 3 };
    }
  }

  private update(dt: number) {
    // ---- balón -----------------------------------------------------
    const st = this.steps[0];
    if (st) {
      this.stepT += dt;
      const u = clamp(this.stepT / st.dur, 0, 1);
      if (st.k === "pass") {
        const r = this.players.get(st.to);
        if (r) {
          const e = ease(u);
          this.ball.x = this.stepFrom.x + (r.x - this.stepFrom.x) * e;
          this.ball.y = this.stepFrom.y + (r.y - this.stepFrom.y) * e;
          this.ball.z = Math.sin(Math.PI * u) * st.arc;
        }
        if (u >= 1) this.ball.hid = st.to;
      } else if (st.k === "shot") {
        const shooter = this.players.get(st.pid);
        const sSide = shooter?.side ?? this.holderSide;
        const tgt = this.shotTarget(st, sSide);
        const e = u * u * (3 - 2 * u) * 0.5 + u * 0.5;
        this.ball.x = this.stepFrom.x + (tgt.x - this.stepFrom.x) * e;
        this.ball.y = this.stepFrom.y + (tgt.y - this.stepFrom.y) * e;
        this.ball.z = st.outcome === "miss" ? Math.sin(Math.PI * u) * 1.2 : 0;
        if (u >= 1) {
          if (st.outcome === "goal") {
            this.net = { side: sSide, until: this.now + 2200 };
            this.flash = { side: sSide, until: this.now + 1800 };
            this.banner = { text: "¡GOOOL!", sub: `${shooter?.name ?? ""}`, until: this.now + 2800, side: sSide };
            this.onGoal?.();
          } else if (st.outcome === "save") {
            this.banner = { text: "¡Atajada!", sub: "", until: this.now + 1300, side: sSide };
            this.ball.hid = null;
          } else if (st.outcome === "miss") {
            this.banner = { text: "Se va afuera", sub: "", until: this.now + 1100, side: sSide };
          } else {
            this.banner = { text: "Córner", sub: "", until: this.now + 1200, side: sSide };
          }
        }
      } else if (st.k === "carry") {
        const p = this.players.get(st.pid);
        if (p) { this.ball.x = p.x; this.ball.y = p.y + (p.side === this.bottom ? -1.4 : 1.4); this.ball.z = 0; }
      } else if (st.k === "hold") {
        if (this.ball.hid) {
          const p = this.players.get(this.ball.hid);
          if (p) { this.ball.x += (p.x - this.ball.x) * Math.min(1, dt * 10); this.ball.y += ((p.y + (p.side === this.bottom ? -1.3 : 1.3)) - this.ball.y) * Math.min(1, dt * 10); this.ball.z = 0; }
        }
      } else if (st.k === "reset") {
        this.ball.x = W / 2; this.ball.y = H / 2; this.ball.z = 0;
      }
      if (u >= 1 && this.stepT >= st.dur) {
        const done = this.steps.shift();
        if (done?.k === "reset") {
          this.holderSide = this.holderSide === "home" ? "away" : "home";
        }
        this.beginStep();
      }
    } else if (this.ball.hid) {
      const p = this.players.get(this.ball.hid);
      if (p) {
        this.ball.x += (p.x - this.ball.x) * Math.min(1, dt * 8);
        this.ball.y += ((p.y + (p.side === this.bottom ? -1.3 : 1.3)) - this.ball.y) * Math.min(1, dt * 8);
        this.ball.z = 0;
      }
    }

    // ---- jugadores -------------------------------------------------
    const t = this.now / 1000;
    for (const p of this.players.values()) {
      const poss = this.holderSide === p.side;
      const ballD = this.depthOf(p.side, this.ball.y);
      let d = p.baseD;
      let x = this.basePos(p.side, p.baseX, p.baseD).x;
      if (p.role === "G") {
        d = 0.035 + (ballD > 0.62 && poss ? 0.12 : 0);
        x = W / 2 + (this.ball.x - W / 2) * 0.12;
      } else {
        const line = p.role === "F" ? 0 : this.defLine[p.side];
        const shift = (poss ? 0.1 : -0.05) + (p.role === "D" ? line * 0.07 : p.role === "M" ? line * 0.04 : 0);
        const pull = (ballD - 0.5) * (p.role === "F" ? 0.24 : p.role === "M" ? 0.32 : 0.26);
        d = clamp(d + shift + pull, 0.07, 0.96);
        const lat = poss ? 0.1 : 0.24;
        x = x + (this.ball.x - x) * lat * (p.role === "F" ? 0.6 : 1);
        // desmarque suave
        x += Math.sin(t * 0.9 + p.seedPhase) * 0.9;
        d += Math.cos(t * 0.7 + p.seedPhase) * 0.008;
      }
      let ty = this.depthY(p.side, d);
      let tx = clamp(x, 3.5, W - 3.5);
      let speed = 7;
      if (p.ov) {
        if (this.now > p.ov.until) p.ov = undefined;
        else { tx = p.ov.x; ty = p.ov.y; speed = p.ov.fast ? 14 : 9; }
      }
      p.tx = tx; p.ty = ty;
      const dx = tx - p.x, dy = ty - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.01) {
        const step = Math.min(dist, Math.max(speed * dt, dist * Math.min(1, dt * 2.2)) * (dist > 6 ? 1 : 1));
        const cap = speed * dt * (dist > 8 ? 1.6 : 1);
        const m = Math.min(step, cap + dist * dt * 0.5);
        p.x += (dx / dist) * m;
        p.y += (dy / dist) * m;
      }
    }
  }

  /* ---------------------------- Dibujo ---------------------------- */

  private buildBg() {
    const c = document.createElement("canvas");
    c.width = this.canvas.width; c.height = this.canvas.height;
    const g = c.getContext("2d")!;
    const s = this.scale;
    g.scale(s, s);
    // césped en franjas
    const bands = 14;
    for (let i = 0; i < bands; i++) {
      g.fillStyle = i % 2 ? "#1c6b3a" : "#1f7a42";
      g.fillRect(0, (H / bands) * i, W, H / bands + 0.2);
    }
    const grd = g.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, 80);
    grd.addColorStop(0, "rgba(255,255,255,0.05)");
    grd.addColorStop(1, "rgba(0,0,0,0.28)");
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    // grano
    g.globalAlpha = 0.05; g.fillStyle = "#000";
    for (let i = 0; i < 260; i++) g.fillRect((i * 37.7) % W, (i * 53.3) % H, 0.5, 0.5);
    g.globalAlpha = 1;

    g.strokeStyle = "rgba(255,255,255,0.8)";
    g.lineWidth = 0.38; g.lineJoin = "round";
    const L = 3, R = W - 3;
    g.strokeRect(L, TOP, R - L, SPAN);
    g.beginPath(); g.moveTo(L, H / 2); g.lineTo(R, H / 2); g.stroke();
    g.beginPath(); g.arc(W / 2, H / 2, 8.5, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "rgba(255,255,255,0.85)";
    g.beginPath(); g.arc(W / 2, H / 2, 0.55, 0, Math.PI * 2); g.fill();
    for (const top of [true, false]) {
      const y0 = top ? TOP : BOT;
      const sgn = top ? 1 : -1;
      g.strokeRect(W / 2 - 20, top ? y0 : y0 - 16, 40, 16);
      g.strokeRect(W / 2 - 9, top ? y0 : y0 - 5.5, 18, 5.5);
      g.beginPath(); g.arc(W / 2, y0 + sgn * 11, 0.45, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(W / 2, y0 + sgn * 11, 7.5, top ? 0.64 : Math.PI + 0.64, top ? Math.PI - 0.64 : Math.PI * 2 - 0.64); g.stroke();
      // portería
      g.fillStyle = "rgba(255,255,255,0.18)";
      g.fillRect(W / 2 - 4.5, top ? y0 - 2.3 : y0, 9, 2.3);
      g.strokeStyle = "rgba(255,255,255,0.9)";
      g.strokeRect(W / 2 - 4.5, top ? y0 - 2.3 : y0, 9, 2.3);
      g.strokeStyle = "rgba(255,255,255,0.8)";
    }
    for (const [cx, cy, a0] of [[L, TOP, 0], [R, TOP, Math.PI / 2], [R, BOT, Math.PI], [L, BOT, Math.PI * 1.5]] as const) {
      g.beginPath(); g.arc(cx, cy, 1.4, a0, a0 + Math.PI / 2); g.stroke();
    }
    this.bg = c;
  }

  private draw() {
    const g = this.ctx;
    if (!this.cssW) return;
    if (!this.bg) this.buildBg();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.bg!, 0, 0);
    g.setTransform(this.scale, 0, 0, this.scale, 0, 0);

    // destello de gol
    if (this.flash && this.now < this.flash.until) {
      const k = (this.flash.until - this.now) / 1800;
      const gy = this.flash.side === this.bottom ? TOP : BOT;
      const rg = g.createRadialGradient(W / 2, gy, 2, W / 2, gy, 40);
      rg.addColorStop(0, `rgba(250,204,21,${0.55 * k})`);
      rg.addColorStop(1, "rgba(250,204,21,0)");
      g.fillStyle = rg; g.fillRect(0, 0, W, H);
    }
    if (this.net && this.now < this.net.until) {
      const gy = this.net.side === this.bottom ? TOP : BOT;
      g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 0.15;
      for (let i = 0; i <= 9; i++) {
        g.beginPath();
        g.moveTo(W / 2 - 4.5 + i, gy);
        g.lineTo(W / 2 - 4.5 + i, gy + (this.net.side === this.bottom ? -2.3 : 2.3));
        g.stroke();
      }
    }

    const list = [...this.players.values()].sort((a, b) => a.y - b.y);
    const R = 2.35;

    // sombras
    g.fillStyle = "rgba(0,0,0,0.28)";
    for (const p of list) {
      g.beginPath(); g.ellipse(p.x + 0.5, p.y + 0.9, R * 0.95, R * 0.6, 0, 0, Math.PI * 2); g.fill();
    }

    // flecha de posesión: halo bajo el portador
    if (this.ball.hid) {
      const h = this.players.get(this.ball.hid);
      if (h) {
        const pulse = 0.5 + 0.5 * Math.sin(this.now / 160);
        g.strokeStyle = `rgba(250,250,250,${0.55 + 0.3 * pulse})`;
        g.lineWidth = 0.35;
        g.beginPath(); g.arc(h.x, h.y, R + 1.0 + pulse * 0.4, 0, Math.PI * 2); g.stroke();
      }
    }

    for (const p of list) this.drawPlayer(g, p, R);
    if (this.selectedId) {
      const sp = this.players.get(this.selectedId);
      if (sp) {
        const k = 0.6 + 0.4 * Math.sin(this.now / 140);
        g.strokeStyle = `rgba(250,204,21,${k})`;
        g.lineWidth = 0.6;
        g.setLineDash([1.2, 0.9]);
        g.beginPath(); g.arc(sp.x, sp.y, R + 1.6, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
      }
    }

    // balón
    {
      const b = this.ball;
      g.fillStyle = "rgba(0,0,0,0.35)";
      g.beginPath(); g.ellipse(b.x + 0.3 + b.z * 0.25, b.y + 0.6 + b.z * 0.35, 0.95, 0.6, 0, 0, Math.PI * 2); g.fill();
      const r = 1.05 + b.z * 0.09;
      const by = b.y - b.z * 0.6;
      g.fillStyle = "#fff";
      g.beginPath(); g.arc(b.x, by, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#111"; g.lineWidth = 0.18; g.stroke();
      g.fillStyle = "#111";
      g.beginPath(); g.arc(b.x, by, r * 0.38, 0, Math.PI * 2); g.fill();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.3;
        g.beginPath(); g.arc(b.x + Math.cos(a) * r * 0.82, by + Math.sin(a) * r * 0.82, r * 0.18, 0, Math.PI * 2); g.fill();
      }
    }

    // etiqueta del portador
    if (this.ball.hid) {
      const h = this.players.get(this.ball.hid);
      if (h) this.pill(g, h.name.split(" ").slice(-1)[0], h.x, h.y + R + 2.6, 0.8);
    }

    // rótulo de la jugada
    if (this.tag && this.now < this.tag.until && !(this.banner && this.now < this.banner.until)) {
      this.pill(g, this.tag.text, W / 2, H / 2 + (this.holderSide === this.bottom ? 4 : -4), 1);
    }

    // banner
    if (this.banner && this.now < this.banner.until) {
      const left = this.banner.until - this.now;
      const a = clamp(Math.min(left / 400, (this.banner.text === "¡GOOOL!" ? 2800 : 1300) - left > 0 ? 1 : 0, 1), 0, 1);
      const col = this.look[this.banner.side].primary;
      g.save();
      g.globalAlpha = a;
      g.fillStyle = "rgba(0,0,0,0.62)";
      const bh = this.banner.sub ? 15 : 10;
      g.fillRect(0, H / 2 - bh / 2, W, bh);
      g.fillStyle = col; g.fillRect(0, H / 2 - bh / 2, W, 0.8); g.fillRect(0, H / 2 + bh / 2 - 0.8, W, 0.8);
      g.fillStyle = "#fff";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.font = `900 ${this.banner.sub ? 7.5 : 5.2}px system-ui, sans-serif`;
      g.fillText(this.banner.text, W / 2, H / 2 - (this.banner.sub ? 2 : 0));
      if (this.banner.sub) {
        g.font = "700 3.4px system-ui, sans-serif";
        g.fillText(this.banner.sub, W / 2, H / 2 + 4.2);
      }
      g.restore();
    }

    // nombres de equipos
    const topSide: Side = this.bottom === "home" ? "away" : "home";
    this.teamChip(g, this.look[topSide], 4, 5.6, false);
    this.teamChip(g, this.look[this.bottom], 4, H - 5.6, true);
  }

  private teamChip(g: CanvasRenderingContext2D, t: TeamLook, x: number, y: number, mine: boolean) {
    g.save();
    g.font = "800 2.6px system-ui, sans-serif";
    const w = g.measureText(t.short).width + 6;
    g.fillStyle = "rgba(0,0,0,0.5)";
    g.beginPath(); g.roundRect(x - 1, y - 2, w + 1, 4, 2); g.fill();
    g.fillStyle = t.primary; g.beginPath(); g.arc(x + 1, y, 1.1, 0, Math.PI * 2); g.fill();
    g.strokeStyle = t.secondary; g.lineWidth = 0.2; g.stroke();
    g.fillStyle = "#fff"; g.textBaseline = "middle"; g.textAlign = "left";
    g.fillText(t.short + (mine ? " ▲" : " ▼"), x + 3, y + 0.1);
    g.restore();
  }

  private pill(g: CanvasRenderingContext2D, text: string, x: number, y: number, a: number) {
    g.save();
    g.globalAlpha = a;
    g.font = "700 2.5px system-ui, sans-serif";
    const w = g.measureText(text).width + 3;
    g.fillStyle = "rgba(0,0,0,0.6)";
    g.beginPath(); g.roundRect(clamp(x - w / 2, 1, W - w - 1), y - 1.8, w, 3.6, 1.8); g.fill();
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(text, clamp(x, w / 2 + 1, W - w / 2 - 1), y + 0.1);
    g.restore();
  }

  private drawPlayer(g: CanvasRenderingContext2D, p: P, R: number) {
    const look = this.look[p.side];
    const gk = p.role === "G";
    const fill = gk ? (p.side === this.bottom ? "#facc15" : "#f97316") : look.primary;
    const rim = gk ? "#111827" : look.secondary;
    const grd = g.createRadialGradient(p.x - R * 0.35, p.y - R * 0.4, R * 0.2, p.x, p.y, R);
    grd.addColorStop(0, shade(fill, 38));
    grd.addColorStop(1, shade(fill, -22));
    g.fillStyle = grd;
    g.beginPath(); g.arc(p.x, p.y, R, 0, Math.PI * 2); g.fill();
    g.strokeStyle = rim; g.lineWidth = 0.45; g.stroke();
    g.fillStyle = lum(fill) > 0.6 ? "#111827" : "#fff";
    g.font = `800 ${R * 1.15}px system-ui, sans-serif`;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(String(p.num), p.x, p.y + 0.12);
    if (p.card && this.now < p.card.until) {
      const k = 0.6 + 0.4 * Math.sin(this.now / 110);
      g.strokeStyle = p.card.type === "red" ? `rgba(239,68,68,${k})` : `rgba(250,204,21,${k})`;
      g.lineWidth = 0.5;
      g.beginPath(); g.arc(p.x, p.y, R + 1.2, 0, Math.PI * 2); g.stroke();
      g.fillStyle = p.card.type === "red" ? "#ef4444" : "#facc15";
      g.fillRect(p.x + R - 0.4, p.y - R - 2.2, 1.9, 2.7);
    }
  }
}

function shade(hex: string, amt: number) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v: number) => clamp(Math.round(v + amt), 0, 255);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
