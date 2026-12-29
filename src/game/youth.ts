/**
 * src/game/youth.ts
 * CANTERA: Academia mensual (FASE 5) + Draft bimensual (FASE 6).
 *
 * ACADEMIA
 *  - Cada mes de juego la academia ofrece 5 jugadores de 15-18 años.
 *  - El usuario elige país y posición preferida de la promoción.
 *  - A mayor nivel de academia, mejores estadísticas y potenciales.
 *
 * DRAFT
 *  - Cada 2 meses de juego se abre un draft de promesas de 15-16 años.
 *  - Solo jugadores del país de la liga del club.
 *  - Clases SS (legendario, extremadamente raro), S, A, B, C y D.
 *  - Durante el draft TODO está oculto: solo hay informes vagos del ojeador.
 *  - Cada usuario selecciona 2 candidatos; un sorteo decide el orden.
 *  - Al cerrarse, se revelan los datos reales.
 *
 * Motor puro (sin React ni Firebase) → portable a Cloud Functions.
 */
import type { Club, Player, PlayerClass, PositionCode } from "@/types";
import { POSITIONS } from "./data/traits";
import { Rng, uid } from "./rng";
import { generatePlayer } from "./players";
import { addDays, gameNow } from "./time";
import { developLoanedPlayer } from "./market";

/* ------------------------------------------------------------------ */
/* Periodos                                                            */
/* ------------------------------------------------------------------ */

/** Un "mes" de juego = 30 días de juego (= 10 días reales con ritmo x3) */
export const ACADEMY_PERIOD_DAYS = 30;
/** Draft cada 2 meses de juego */
export const DRAFT_PERIOD_DAYS = 60;

export function academyPeriod(now: Date = gameNow()): number {
  return Math.floor(now.getTime() / (ACADEMY_PERIOD_DAYS * 86400000));
}
export function draftPeriod(now: Date = gameNow()): number {
  return Math.floor(now.getTime() / (DRAFT_PERIOD_DAYS * 86400000));
}
export function academyNextDate(now: Date = gameNow()): string {
  const p = academyPeriod(now) + 1;
  return new Date(p * ACADEMY_PERIOD_DAYS * 86400000).toISOString();
}
export function draftNextDate(now: Date = gameNow()): string {
  const p = draftPeriod(now) + 1;
  return new Date(p * DRAFT_PERIOD_DAYS * 86400000).toISOString();
}

/* ------------------------------------------------------------------ */
/* ACADEMIA                                                            */
/* ------------------------------------------------------------------ */

export interface AcademyPrefs {
  /** Código de país o "auto" (país de la liga) */
  country: string;
  /** Posición preferida o "auto" */
  position: PositionCode | "auto";
}

export interface AcademyCandidate {
  id: string;
  player: Player;
  /** Informe del ojeador (rango estimado, no el valor exacto) */
  scoutReport: {
    abilityRange: [number, number];
    potentialRange: [number, number];
    confidence: number;
    comment: string;
  };
  wageDemand: number;
}

export interface AcademyState {
  id: string;
  ownerUid: string;
  clubId: string;
  periodIndex: number;
  prefs: AcademyPrefs;
  candidates: AcademyCandidate[];
  /** IDs ya promocionados en este periodo (máx. 2 por promoción) */
  promoted: string[];
  graduatesTotal: number;
  /** Cantera por etapas: juveniles que se forman antes de subir al primer equipo */
  pipeline?: PipelineEntry[];
  updatedAt: number;
}

const SCOUT_COMMENTS_GOOD = [
  "Tiene un talento natural que no se ve todos los días.",
  "El cuerpo técnico está entusiasmado con su progresión.",
  "Domina los entrenamientos con el filial pese a su edad.",
  "Podría debutar con el primer equipo en poco tiempo.",
];
const SCOUT_COMMENTS_MID = [
  "Jugador correcto, necesita rodaje y trabajo físico.",
  "Le falta constancia, pero la base técnica está ahí.",
  "Puede llegar lejos si mejora su toma de decisiones.",
  "Rinde bien en categorías inferiores; falta contrastarlo.",
];
const SCOUT_COMMENTS_LOW = [
  "Proyecto de largo recorrido, aún muy verde.",
  "Trabajador incansable, aunque limitado técnicamente.",
  "Difícil que llegue al primer equipo sin un salto enorme.",
  "Podría servir como pieza de rotación en el futuro.",
];

/** El nivel de la academia y del ojeador determina la precisión del informe */
function buildScoutReport(p: Player, academyLevel: number, analyticsLevel: number, rng: Rng) {
  const precision = Math.min(0.92, 0.34 + academyLevel * 0.05 + analyticsLevel * 0.03);
  const abilitySpread = Math.round((1 - precision) * 16) + 2;
  const potentialSpread = Math.round((1 - precision) * 26) + 4;
  const bias = rng.int(-2, 2);

  const comment =
    p.potential >= 82 ? rng.pick(SCOUT_COMMENTS_GOOD) :
    p.potential >= 68 ? rng.pick(SCOUT_COMMENTS_MID) : rng.pick(SCOUT_COMMENTS_LOW);

  return {
    abilityRange: [
      Math.max(1, p.overall - abilitySpread + bias),
      Math.min(99, p.overall + abilitySpread + bias),
    ] as [number, number],
    potentialRange: [
      Math.max(1, p.potential - potentialSpread + bias),
      Math.min(99, p.potential + potentialSpread + bias),
    ] as [number, number],
    confidence: Math.round(precision * 100),
    comment,
  };
}

export function generateAcademyIntake(params: {
  club: Club;
  prefs: AcademyPrefs;
  period: number;
}): AcademyCandidate[] {
  const { club, prefs, period } = params;
  const academyLevel = club.facilities.academy?.level ?? 1;
  const analyticsLevel = club.facilities.analytics?.level ?? 1;
  const rng = new Rng(`academy:${club.id}:${period}:${prefs.country}:${prefs.position}`);
  const country = prefs.country === "auto" ? club.country : prefs.country;

  const out: AcademyCandidate[] = [];
  for (let i = 0; i < 5; i++) {
    // La posición pedida sale en ~3 de cada 5 canteranos
    const position: PositionCode =
      prefs.position !== "auto" && rng.chance(0.6)
        ? prefs.position
        : rng.pick(POSITIONS.map((p) => p.code));

    // Calidad base: academia + reputación del club + azar
    const quality = Math.max(
      22,
      Math.min(62, 24 + academyLevel * 2.6 + club.reputation * 0.14 + rng.gauss(0, 5.5, -10, 12))
    );
    // El potencial extra escala fuerte con el nivel de academia
    const potentialBoost = academyLevel * 1.9 + rng.gauss(4, 5, -4, 18);

    const player = generatePlayer({
      seed: `ac_${club.id}_${period}_${i}_${rng.int(1000, 9999)}`,
      leagueCountry: country,
      forceLocal: true,
      position,
      quality,
      minAge: 15,
      maxAge: 18,
      clubId: null,
      ownerUid: club.ownerUid,
      origin: "academy",
      potentialBoost,
    });
    player.squadRole = "Promesa";
    player.experience = Math.max(1, player.experience - 20);
    player.contract.wage = Math.max(300, Math.round(player.contract.wage * 0.35 / 50) * 50);

    out.push({
      id: `acc_${period}_${i}`,
      player,
      scoutReport: buildScoutReport(player, academyLevel, analyticsLevel, rng),
      wageDemand: player.contract.wage,
    });
  }
  return out.sort((a, b) => b.scoutReport.potentialRange[1] - a.scoutReport.potentialRange[1]);
}

export function createAcademy(club: Club): AcademyState {
  const period = academyPeriod();
  const prefs: AcademyPrefs = { country: "auto", position: "auto" };
  return {
    id: club.id,
    ownerUid: club.ownerUid,
    clubId: club.id,
    periodIndex: period,
    prefs,
    candidates: generateAcademyIntake({ club, prefs, period }),
    promoted: [],
    graduatesTotal: 0,
    updatedAt: Date.now(),
  };
}

/** Renueva la promoción si ha cambiado el mes de juego */
export function refreshAcademy(state: AcademyState, club: Club): AcademyState {
  const period = academyPeriod();
  const grown = tickPipeline(state, period);
  if (state.periodIndex === period) return grown;
  return {
    ...grown,
    periodIndex: period,
    candidates: generateAcademyIntake({ club, prefs: state.prefs, period }),
    promoted: [],
    updatedAt: Date.now(),
  };
}

/** Cambiar preferencias regenera la promoción del mes en curso */
export function setAcademyPrefs(state: AcademyState, club: Club, prefs: AcademyPrefs): AcademyState {
  return {
    ...state,
    prefs,
    candidates: generateAcademyIntake({ club, prefs, period: state.periodIndex }),
    promoted: [],
    updatedAt: Date.now(),
  };
}

export const ACADEMY_MAX_PROMOTIONS = 2;

export interface PromoteResult {
  academy: AcademyState;
  club: Club;
  player: Player | null;
  error?: string;
}

export function promoteCandidate(
  academy: AcademyState,
  club: Club,
  squadSize: number,
  candidateId: string,
  maxSquad: number
): PromoteResult {
  const candidate = academy.candidates.find((c) => c.id === candidateId);
  if (!candidate) return { academy, club, player: null, error: "Ese canterano ya no está disponible." };
  if (academy.promoted.includes(candidateId)) return { academy, club, player: null, error: "Ya lo has promocionado." };
  if (academy.promoted.length >= ACADEMY_MAX_PROMOTIONS) {
    return { academy, club, player: null, error: `Solo puedes subir ${ACADEMY_MAX_PROMOTIONS} canteranos por promoción.` };
  }
  if (squadSize >= maxSquad) return { academy, club, player: null, error: `Plantilla llena (máximo ${maxSquad}).` };

  const now = gameNow();
  const signingCost = Math.round(candidate.player.value * 0.05 / 1000) * 1000;
  if (club.finances.balance < signingCost) {
    return { academy, club, player: null, error: "No hay saldo para la ficha del canterano." };
  }

  const player: Player = {
    ...candidate.player,
    clubId: club.id,
    ownerUid: club.ownerUid,
    status: "active",
    morale: Math.min(99, candidate.player.morale + 12),
    history: [
      ...candidate.player.history,
      { date: now.toISOString(), type: "academy", text: `Promocionado desde la academia del ${club.name}.` },
    ],
  };

  const nextClub: Club = JSON.parse(JSON.stringify(club));
  nextClub.finances.balance -= signingCost;
  nextClub.squadSize = squadSize + 1;
  if (signingCost > 0) {
    nextClub.finances.ledger = [
      { date: now.toISOString(), concept: `Ficha de cantera: ${player.name}`, amount: signingCost, type: "out" as const },
      ...nextClub.finances.ledger,
    ].slice(0, 40);
  }
  nextClub.updatedAt = Date.now();

  return {
    academy: {
      ...academy,
      promoted: [...academy.promoted, candidateId],
      candidates: academy.candidates.filter((c) => c.id !== candidateId),
      graduatesTotal: academy.graduatesTotal + 1,
      updatedAt: Date.now(),
    },
    club: nextClub,
    player,
  };
}

/* ------------------------------------------------------------------ */
/* DRAFT                                                               */
/* ------------------------------------------------------------------ */

/** Probabilidades de clase. SS es extremadamente raro (0,4%). */
const CLASS_WEIGHTS: readonly (readonly [PlayerClass, number])[] = [
  ["SS", 0.4],
  ["S", 2.6],
  ["A", 9],
  ["B", 21],
  ["C", 37],
  ["D", 30],
];

/** Rango de potencial asociado a cada clase */
const CLASS_POTENTIAL: Record<PlayerClass, [number, number]> = {
  SS: [93, 99],
  S: [87, 93],
  A: [80, 87],
  B: [72, 80],
  C: [63, 72],
  D: [45, 63],
};

export const DRAFT_PICKS_PER_USER = 2;
export const DRAFT_PROSPECTS = 24;

export interface DraftProspect {
  id: string;
  /** Nombre público durante el draft */
  name: string;
  age: number;
  nationality: string;
  /** Posición: lo único visible con certeza */
  position: PositionCode;
  /** Informe vago: NO revela nivel ni potencial exactos */
  hint: string;
  scoutGrade: string;
  /** Datos reales — ocultos hasta el cierre del draft */
  revealed: boolean;
  player: Player;
  playerClass: PlayerClass;
  /** Quién lo eligió (nombre del club) */
  takenBy: string | null;
}

export interface DraftMemberSlot {
  clubId: string;
  clubName: string;
  managerName?: string;
  isAi: boolean;
  uid?: string | null;
}

export interface DraftState {
  id: string;
  country: string;
  periodIndex: number;
  phase: "abierto" | "cerrado";
  order: DraftMemberSlot[];
  prospects: DraftProspect[];
  picks: Record<string, string[]>;
  closesAt: string;
  updatedAt: number;
}

const DRAFT_HINTS_HIGH = [
  "Los ojeadores no dejan de hablar de él.",
  "Varios clubes han preguntado por su situación.",
  "Domina físicamente a rivales dos años mayores.",
  "Rendimiento sobresaliente en el torneo juvenil.",
];
const DRAFT_HINTS_MID = [
  "Buenos números en su categoría, sin destacar.",
  "Regular en el torneo juvenil, con destellos.",
  "Perfil interesante pero muy dependiente del físico.",
  "Necesita adaptación, aunque el talento asoma.",
];
const DRAFT_HINTS_LOW = [
  "Apenas ha jugado esta temporada.",
  "Los informes son contradictorios.",
  "Poco contrastado, es una apuesta arriesgada.",
  "Fuera del radar de la mayoría de clubes.",
];

const GRADES = ["Sin catalogar", "Seguimiento", "Interesante", "Prioritario", "Máxima prioridad"];

function classOfProspect(rng: Rng): PlayerClass {
  return rng.weighted(CLASS_WEIGHTS);
}

export function generateDraftClass(params: {
  country: string;
  period: number;
  analyticsLevel?: number;
}): DraftProspect[] {
  const { country, period, analyticsLevel = 2 } = params;
  const rng = new Rng(`draft:${country}:${period}`);
  const out: DraftProspect[] = [];

  for (let i = 0; i < DRAFT_PROSPECTS; i++) {
    const cls = classOfProspect(rng);
    const [minPot, maxPot] = CLASS_POTENTIAL[cls];
    const targetPotential = rng.int(minPot, maxPot);
    const position = rng.pick(POSITIONS.map((p) => p.code));

    // Nivel actual bajo (tienen 15-16 años); lo importante es el potencial
    const quality = Math.max(18, Math.min(52, 20 + targetPotential * 0.24 + rng.gauss(0, 4, -8, 9)));
    const player = generatePlayer({
      seed: `dr_${country}_${period}_${i}`,
      leagueCountry: country,
      forceLocal: true, // Solo jugadores del país de la liga
      position,
      quality,
      minAge: 15,
      maxAge: 16,
      clubId: null,
      origin: "draft",
    });
    // Ajustar el potencial exactamente al de su clase
    player.potential = Math.max(player.overall + 3, targetPotential);
    player.potentialClass = cls;
    player.squadRole = "Promesa";
    player.contract.wage = Math.max(250, Math.round(player.contract.wage * 0.28 / 50) * 50);

    // El informe es más certero con mejor centro de análisis, pero nunca exacto
    const noise = rng.float(0, 1) * (1 - Math.min(0.7, analyticsLevel * 0.07));
    const perceived = targetPotential * (1 - noise * 0.35) + rng.int(-6, 6);
    const hint = perceived >= 78 ? rng.pick(DRAFT_HINTS_HIGH) : perceived >= 62 ? rng.pick(DRAFT_HINTS_MID) : rng.pick(DRAFT_HINTS_LOW);
    const gradeIdx = Math.max(0, Math.min(4, Math.round((perceived - 45) / 12)));

    out.push({
      id: `dp_${period}_${i}`,
      name: player.name,
      age: player.age,
      nationality: player.nationality,
      position,
      hint,
      scoutGrade: GRADES[gradeIdx],
      revealed: false,
      player,
      playerClass: cls,
      takenBy: null,
    });
  }
  return rng.shuffle(out);
}

/** Sorteo determinista del orden de elección para los miembros recibidos. */
export function drawOrder(id: string, members: DraftMemberSlot[]): DraftMemberSlot[] {
  return new Rng(`draftorder:${id}`).shuffle(members.map((member) => ({ ...member })));
}

export function createWorldDraft(params: {
  id: string;
  country: string;
  period: number;
  members: DraftMemberSlot[];
  analyticsLevel?: number;
}): DraftState {
  const order = drawOrder(params.id, params.members);
  return {
    id: params.id,
    country: params.country,
    periodIndex: params.period,
    phase: "abierto",
    order,
    prospects: generateDraftClass({
      country: params.country,
      period: params.period,
      analyticsLevel: params.analyticsLevel,
    }),
    picks: Object.fromEntries(params.members.map((member) => [member.clubId, []])),
    closesAt: new Date((params.period + 1) * DRAFT_PERIOD_DAYS * 86400000).toISOString(),
    updatedAt: Date.now(),
  };
}

/** Compatibilidad con el flujo local existente: crea una sala con clubes IA. */
export function createDraft(club: Club): DraftState {
  const aiNames = [
    "Atlético Valmar", "Real Aurora", "Sporting Ribalta", "Unión Peñalba",
    "Racing Verdal", "Deportivo Bahía", "Club Oriente", "FC Castilar",
    "Olímpico Nordeste", "Nacional Alborada", "Provincial Trelles",
  ];
  const members: DraftMemberSlot[] = [
    { clubId: club.id, clubName: club.name, managerName: club.managerName, isAi: false, uid: club.ownerUid },
    ...aiNames.map((clubName, i) => ({ clubId: `ai_draft_${i}`, clubName, isAi: true })),
  ];
  return createWorldDraft({
    id: club.id,
    country: club.country,
    period: draftPeriod(),
    members,
    analyticsLevel: club.facilities.analytics?.level ?? 2,
  });
}

export function refreshDraft(state: DraftState, club: Club): DraftState {
  const period = draftPeriod();
  if (state.periodIndex === period) return state;
  return createDraft(club);
}

export interface DraftPickResult {
  draft: DraftState;
  error?: string;
}

/** Un club reserva un candidato (los datos siguen ocultos). */
export function makeDraftPick(draft: DraftState, clubId: string, prospectId: string): DraftPickResult {
  if (draft.phase !== "abierto") return { draft, error: "El draft ya está cerrado." };
  if (!draft.order.some((member) => member.clubId === clubId)) return { draft, error: "Club no participante." };
  const currentPicks = draft.picks[clubId] ?? [];
  if (currentPicks.length >= DRAFT_PICKS_PER_USER) {
    return { draft, error: `Solo puedes seleccionar ${DRAFT_PICKS_PER_USER} candidatos.` };
  }
  const prospect = draft.prospects.find((p) => p.id === prospectId);
  if (!prospect) return { draft, error: "Candidato no encontrado." };
  if (prospect.takenBy) return { draft, error: "Ese candidato ya ha sido elegido." };

  const picks = { ...draft.picks, [clubId]: [...currentPicks, prospectId] };
  return {
    draft: {
      ...draft,
      picks,
      prospects: draft.prospects.map((p) => (p.id === prospectId ? { ...p, takenBy: clubId } : p)),
      updatedAt: Date.now(),
    },
  };
}

export function undoDraftPick(draft: DraftState, clubId: string, prospectId: string): DraftState {
  if (draft.phase !== "abierto") return draft;
  const currentPicks = draft.picks[clubId] ?? [];
  if (!currentPicks.includes(prospectId)) return draft;
  const picks = { ...draft.picks, [clubId]: currentPicks.filter((id) => id !== prospectId) };
  return {
    ...draft,
    picks,
    prospects: draft.prospects.map((p) => (
      p.id === prospectId && p.takenBy === clubId ? { ...p, takenBy: null } : p
    )),
    updatedAt: Date.now(),
  };
}

/**
 * Cierra el draft: la IA elige por orden, pudiendo robar reservas de clubes
 * que tienen un turno posterior. La resolución es determinista.
 */
export function closeWorldDraft(draft: DraftState): DraftState {
  if (draft.phase === "cerrado") return draft;
  const rng = new Rng(`draftclose:${draft.id}`);
  const next: DraftState = JSON.parse(JSON.stringify(draft));

  const orderIndex = new Map(next.order.map((member, index) => [member.clubId, index]));
  for (let index = 0; index < next.order.length; index++) {
    const slot = next.order[index];
    if (!slot.isAi) continue;
    const selected = next.picks[slot.clubId] ?? [];
    next.picks[slot.clubId] = selected;

    for (let pick = selected.length; pick < DRAFT_PICKS_PER_USER; pick++) {
      const pool = next.prospects.filter((prospect) => {
        if (!prospect.takenBy) return true;
        const ownerIndex = orderIndex.get(prospect.takenBy);
        return ownerIndex !== undefined && ownerIndex > index;
      });
      if (!pool.length) break;

      const choice = rng.weighted(
        pool.map((prospect) => [prospect, Math.max(1, GRADES.indexOf(prospect.scoutGrade) + 1)] as const)
      );
      const previousOwner = choice.takenBy;
      if (previousOwner) {
        next.picks[previousOwner] = (next.picks[previousOwner] ?? []).filter((id) => id !== choice.id);
      }
      choice.takenBy = slot.clubId;
      next.picks[slot.clubId].push(choice.id);
    }
  }

  next.prospects.forEach((prospect) => { prospect.revealed = true; });
  next.phase = "cerrado";
  next.updatedAt = Date.now();
  return next;
}

export function claimDraftSignings(
  draft: DraftState,
  club: Club,
  existingPlayerIds: Set<string>,
  squadSize: number,
  maxSquad: number
): Player[] {
  const now = gameNow();
  const signed: Player[] = [];
  let size = squadSize;
  for (const prospect of draft.prospects) {
    if (size >= maxSquad) break;
    if (prospect.takenBy !== club.id || existingPlayerIds.has(prospect.player.id)) continue;
    signed.push({
      ...prospect.player,
      clubId: club.id,
      ownerUid: club.ownerUid,
      status: "active",
      morale: Math.min(99, prospect.player.morale + 10),
      history: [
        ...prospect.player.history,
        { date: now.toISOString(), type: "draft", text: `Seleccionado por el ${club.name} en el draft juvenil (clase ${prospect.playerClass}).` },
      ],
    });
    size++;
  }
  return signed;
}

/** ¿Se puede cerrar ya el draft? */
export function draftCanClose(draft: DraftState): boolean {
  return draft.phase === "abierto" && gameNow().getTime() >= Date.parse(draft.closesAt);
}

export const CLASS_DESCRIPTION: Record<PlayerClass, string> = {
  SS: "Potencial de leyenda. Extremadamente raro (menos del 0,5%).",
  S: "Clase mundial. Puede liderar cualquier equipo.",
  A: "Excelente. Titular indiscutible a medio plazo.",
  B: "Bueno. Jugador fiable de primer equipo.",
  C: "Normal. Rotación o filial.",
  D: "Bajo. Difícil que llegue a la élite.",
};

export const CLASS_ODDS: Record<PlayerClass, string> = {
  SS: "0,4%", S: "2,6%", A: "9%", B: "21%", C: "37%", D: "30%",
};

/** Nombre legible del creador de IDs (evita colisiones al promocionar) */
export function youthUid(): string {
  return uid("y");
}

/** Días de juego restantes hasta la próxima promoción o draft */
export function daysUntil(iso: string): number {
  return Math.max(0, Math.ceil((Date.parse(iso) - gameNow().getTime()) / 86400000));
}

export function academyUpkeep(level: number): number {
  return 4_000 + level * 2_500;
}

export { addDays };

/* ------------------------------------------------------------------ */
/* CANTERA POR ETAPAS                                                  */
/* ------------------------------------------------------------------ */

export type YouthStage = "sub17" | "sub20" | "reserva";

export const STAGES: { key: YouthStage; label: string }[] = [
  { key: "sub17", label: "Sub-17" },
  { key: "sub20", label: "Sub-20" },
  { key: "reserva", label: "Reserva" },
];

export const PIPELINE_MAX = 6;

export interface PipelineEntry {
  id: string;
  player: Player;
  stage: YouthStage;
  /** Periodos (30 días de juego) completados en total */
  periods: number;
  /** Último periodo ya procesado */
  lastPeriod: number;
  /** Puntos de nivel ganados en la cantera */
  gain: number;
  enrolledAt: string;
}

/** Inscribe a un candidato en la cantera por etapas (no gasta cupo de promoción) */
export function enrollCandidate(academy: AcademyState, candidateId: string): { academy: AcademyState; error?: string } {
  const c = academy.candidates.find((x) => x.id === candidateId);
  if (!c) return { academy, error: "Ese canterano ya no está disponible." };
  const list = academy.pipeline ?? [];
  if (list.length >= PIPELINE_MAX) return { academy, error: `La cantera está llena (máximo ${PIPELINE_MAX}).` };
  const entry: PipelineEntry = {
    id: uid("pipe"), player: c.player, stage: "sub17", periods: 0, lastPeriod: academyPeriod(), gain: 0, enrolledAt: gameNow().toISOString(),
  };
  return {
    academy: { ...academy, candidates: academy.candidates.filter((x) => x.id !== candidateId), pipeline: [...list, entry], updatedAt: Date.now() },
  };
}

/** Cada periodo completado, los juveniles mejoran y pasan de etapa (Sub-17 → Sub-20 → Reserva) */
export function tickPipeline(state: AcademyState, period: number = academyPeriod()): AcademyState {
  const list = state.pipeline;
  if (!list?.length) return state;
  let changed = false;
  const next = list.map((e) => {
    if (e.lastPeriod > period) return { ...e, lastPeriod: period }; // reloj antiguo: no avanza ni retrocede
    if (e.lastPeriod >= period) return e;
    let cur: PipelineEntry = e;
    const steps = Math.min(6, period - e.lastPeriod);
    for (let i = 1; i <= steps; i++) {
      const dev = developLoanedPlayer(cur.player, `pipe:${cur.id}:${e.lastPeriod + i}`);
      const periods = cur.periods + 1;
      const stage: YouthStage = periods >= 2 ? "reserva" : periods >= 1 ? "sub20" : "sub17";
      cur = { ...cur, player: dev.player, periods, stage, gain: Math.round((cur.gain + dev.gain) * 10) / 10 };
    }
    changed = true;
    return { ...cur, lastPeriod: period };
  });
  return changed ? { ...state, pipeline: next, updatedAt: Date.now() } : state;
}

/** Sube a un juvenil de la cantera por etapas al primer equipo (solo desde Reserva) */
export function promotePipeline(academy: AcademyState, club: Club, squadSize: number, entryId: string, maxSquad: number): PromoteResult {
  const entry = academy.pipeline?.find((e) => e.id === entryId);
  if (!entry) return { academy, club, player: null, error: "Ese juvenil ya no está en la cantera." };
  if (entry.stage !== "reserva") return { academy, club, player: null, error: "Todavía no llegó a Reserva." };
  if (squadSize >= maxSquad) return { academy, club, player: null, error: `Plantilla llena (máximo ${maxSquad}).` };
  const now = gameNow();
  const cost = Math.round(entry.player.value * 0.03 / 1000) * 1000;
  if (club.finances.balance < cost) return { academy, club, player: null, error: "No hay saldo para el contrato profesional." };
  const player: Player = {
    ...entry.player, clubId: club.id, ownerUid: club.ownerUid, status: "active",
    morale: Math.min(99, entry.player.morale + 15),
    history: [...entry.player.history, { date: now.toISOString(), type: "academy", text: `Se formó en la cantera del ${club.name} (Sub-17 → Sub-20 → Reserva) y sube al primer equipo.` }],
  };
  const nextClub: Club = JSON.parse(JSON.stringify(club));
  nextClub.finances.balance -= cost;
  nextClub.squadSize = squadSize + 1;
  if (cost > 0) {
    nextClub.finances.ledger = [{ date: now.toISOString(), concept: `Contrato profesional: ${player.name}`, amount: cost, type: "out" as const }, ...nextClub.finances.ledger].slice(0, 40);
  }
  nextClub.updatedAt = Date.now();
  return {
    academy: { ...academy, pipeline: (academy.pipeline ?? []).filter((e) => e.id !== entryId), graduatesTotal: academy.graduatesTotal + 1, updatedAt: Date.now() },
    club: nextClub, player,
  };
}
