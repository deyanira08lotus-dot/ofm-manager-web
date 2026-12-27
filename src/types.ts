/**
 * src/types.ts
 * Modelo de datos compartido cliente <-> Firestore <-> Cloud Functions.
 * Mantener sincronizado con firebase/functions/index.js
 */

export type PositionCode =
  | "GK" | "CB" | "LB" | "RB" | "DM" | "CM" | "AM" | "LW" | "RW" | "ST";

export type PositionGroup = "POR" | "DEF" | "MED" | "DEL";

export type PlayerClass = "SS" | "S" | "A" | "B" | "C" | "D";

export type Foot = "Derecho" | "Izquierdo" | "Ambidiestro";

export interface Attributes {
  // Técnicas
  finishing: number;
  passing: number;
  dribbling: number;
  crossing: number;
  firstTouch: number;
  heading: number;
  tackling: number;
  marking: number;
  longShots: number;
  setPieces: number;
  // Físicas
  pace: number;
  acceleration: number;
  stamina: number;
  strength: number;
  agility: number;
  jumping: number;
  // Mentales
  vision: number;
  composure: number;
  workRate: number;
  positioning: number;
  decisions: number;
  leadership: number;
  aggression: number;
  concentration: number;
  // Portero
  reflexes: number;
  handling: number;
  aerialReach: number;
  kicking: number;
  oneOnOne: number;
  communication: number;
}

export type AttributeKey = keyof Attributes;

export interface Contract {
  /** Fecha (ISO) de fin de contrato en tiempo de juego */
  expires: string;
  /** Salario semanal */
  wage: number;
  /** Cláusula de rescisión */
  releaseClause: number;
  /** % de la próxima venta que se debe al club vendedor original */
  resalePct?: number;
  resaleClub?: string;
  /** Prima por gol/partido */
  bonusPerGoal: number;
  signedOn: string;
}

export interface SeasonLogEntry {
  seasonId: string;
  age: number;
  clubId: string;
  apps: number;
  goals: number;
  assists: number;
  avgRating: number;
  /** Nivel al cerrar la temporada */
  overall: number;
}

export interface PlayerSeasonStats {
  seasonId: string;
  clubId: string;
  apps: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  yellow: number;
  red: number;
  minutes: number;
  avgRating: number;
}

export interface HistoryEntry {
  date: string;
  type: "transfer" | "debut" | "injury" | "award" | "contract" | "milestone" | "academy" | "draft" | "generated";
  text: string;
}

export interface Injury {
  name: string;
  daysOut: number;
  since: string;
}

export interface Player {
  id: string;
  clubId: string | null;
  ownerUid: string | null;
  name: string;
  nationality: string;         // código país
  secondNationality?: string | null;
  birthDate: string;           // ISO (tiempo de juego)
  age: number;
  position: PositionCode;
  secondaryPositions: PositionCode[];
  foot: Foot;
  attributes: Attributes;
  overall: number;             // nivel actual (1-99)
  potential: number;           // potencial (1-99)
  potentialClass: PlayerClass;
  personality: string;
  playStyle: string;
  form: number;                // 0-100
  morale: number;              // 0-100
  fitness: number;             // 0-100 (fatiga inversa)
  experience: number;          // 0-100
  reputation: number;          // 0-100
  popularity: { local: number; national: number; international: number };
  value: number;
  contract: Contract;
  injury: Injury | null;
  trainingFocus?: AttributeKey | null;
  squadRole: "Estrella" | "Titular" | "Rotación" | "Suplente" | "Promesa";
  stats: PlayerSeasonStats;
  careerTotals: { apps: number; goals: number; assists: number; trophies: number };
  /** Trayectoria: una línea por temporada cerrada (más un punto inicial) */
  seasonLog?: SeasonLogEntry[];
  history: HistoryEntry[];
  status: "active" | "retired" | "free";
  createdAt: number;
  /** Origen: para trazabilidad anti-duplicación */
  origin: "generated" | "academy" | "draft" | "transfer" | "free";
  seed: string;
}

export interface FacilityState {
  key: string;
  level: number;
  maxLevel: number;
  upgrading: null | { toLevel: number; finishesAt: string; cost: number };
}

export interface Stadium {
  name: string;
  capacity: number;
  level: number;
  pitchQuality: number;
  ticketPrice: number;
  /** Color de las gradas (personalización) */
  standColor?: string;
  /** Apodo del estadio, p. ej. "La Caldera" */
  nickname?: string;
  seats: { general: number; premium: number; vip: number };
  upgrading: null | { toLevel: number; finishesAt: string; cost: number };
}

export interface StaffMember {
  id: string;
  role: string;
  name: string;
  nationality: string;
  age: number;
  level: number;      // 1-99
  potential: number;
  experience: number;
  specialities: string[];
  personality: string;
  wage: number;
  contractExpires: string;
}

export interface Finances {
  balance: number;
  wageBudget: number;
  transferBudget: number;
  weeklyIncome: number;
  weeklyExpense: number;
  sponsorship: { name: string; weekly: number; expires: string; goal?: SponsorGoal } | null;
  ledger: { date: string; concept: string; amount: number; type: "in" | "out" }[];
  /** Momento (ms de tiempo de juego) hasta el que se han cobrado las semanas */
  lastProcessedAt?: number;
}

/** Objetivo opcional del patrocinador: cumplirlo da una prima extra */
export interface SponsorGoal {
  kind: "wins" | "unbeaten";
  target: number;
  progress: number;
  bonus: number;
  done: boolean;
  /** Veces que se ha cumplido (el objetivo se renueva) */
  completed: number;
}

export interface WeeklyChallenge {
  week: string;
  kind: "wins" | "goals" | "points" | "play";
  label: string;
  target: number;
  reward: number;
  base: number;
  claimed: boolean;
}

export interface Fanbase {
  followers: number;
  loyalty: number;       // 0-100
  satisfaction: number;  // 0-100
  expectation: string;
  favouritePlayerIds: string[];
}

export interface Tactics {
  formation: string;
  mentality: "Muy defensiva" | "Defensiva" | "Equilibrada" | "Ofensiva" | "Muy ofensiva";
  tempo: number;        // 0-100
  pressing: number;     // 0-100
  width: number;        // 0-100
  passingStyle: "Corto" | "Mixto" | "Directo";
  /** Plan de juego (opcional; si falta se asume el valor neutro) */
  buildUp?: "Posesión" | "Equilibrado" | "Contraataque" | "Balón largo";
  attackZone?: "Bandas" | "Centro" | "Mixto";
  defLine?: "Baja" | "Media" | "Alta";
  lineup: Record<string, string | null>; // slot -> playerId
  bench: string[];
  captainId: string | null;
  penaltyTakerId: string | null;
  /** Lanzadores de balón parado (null/ausente = automático) */
  cornerTakerId?: string | null;
  freeKickTakerId?: string | null;
}

/** Regla táctica programada: "si voy perdiendo al minuto 70, atacar" */
export interface TacticRule {
  id: string;
  cond: "perdiendo" | "empatando" | "ganando";
  /** Desde este minuto la regla puede activarse */
  minute: number;
  preset: "atacar" | "normal" | "cerrar";
}

/** Plan para partidos oficiales que se juegan sin que el manager esté conectado */
export interface AbsentPlan {
  /** "club" = la mentalidad que ya tienes guardada */
  mentality: "club" | "atacar" | "normal" | "cerrar";
  /** Cambia a los titulares muy cansados por el mejor reemplazo */
  autoRotate: boolean;
}

export interface Club {
  absentPlan?: AbsentPlan;
  /** Reglas tácticas que se aplican solas durante los partidos */
  rules?: TacticRule[];
  /** Misiones de bienvenida: premios ya cobrados y si se ocultó la tarjeta */
  welcome?: { claimed: string[]; dismissed?: boolean };
  /** Últimos resultados oficiales, el más reciente al final (G/E/P) */
  recent?: string;
  /** Segunda equipación: colores de la camiseta visitante */
  awayColors?: { primary: string; secondary: string };
  /** Dorsales por jugador y números retirados */
  numbers?: Record<string, number>;
  retiredNumbers?: { number: number; name: string }[];
  /** Jugadores del mercado marcados con estrella (copia de sus datos: el escaparate se renueva) */
  favorites?: { id: string; name: string; overall: number; potential: number; age: number; position: string; nationality: string; price: number; savedAt: string }[];
  /** Respuesta a la rueda de prensa previa de un partido */
  pressReply?: { fixtureId: string; choice: string; text: string };
  /** Versión del calendario: 2 = tiempo real de Chile */
  timeV?: number;
  /** Programa de socios: cuota anual por socio */
  memberFee?: number;
  /** Tutorías: canterano -> veterano que lo apadrina */
  mentors?: Record<string, string>;
  /** Cántico de la afición (clave) */
  chant?: string;
  /** Último día real en que se cobró la práctica de penales */
  penaltyDay?: string;
  /** Reto semanal vigente */
  challenge?: WeeklyChallenge;
  id: string;
  ownerUid: string;
  managerName: string;
  name: string;
  shortName: string;
  country: string;
  leagueId: string;
  division: number;
  founded: number;
  colors: { primary: string; secondary: string };
  reputation: number;      // 0-100
  stadium: Stadium;
  facilities: Record<string, FacilityState>;
  finances: Finances;
  fanbase: Fanbase;
  tactics: Tactics;
  board: { confidence: number; objective: string; patience: number; chairman: string; goals?: BoardGoals; rumors?: Rumor[]; galas?: Gala[] };
  training: { intensity: number; focus: string; lastTrainedAt?: number; preseasonSeason?: string };
  squadSize: number;
  seasonId: string;
  record: { played: number; won: number; drawn: number; lost: number; gf: number; ga: number; points: number };
  /** Misiones diarias (se renuevan cada día real) */
  missions?: DailyMissions;
  trophies: { competition: string; season: string }[];
  createdAt: number;
  updatedAt: number;
}

export type MissionKind = "play" | "play2" | "win" | "goals" | "sign" | "sell";
export interface Mission {
  id: string;
  kind: MissionKind;
  label: string;
  target: number;
  /** Valor del contador del club al crear la misión (partidos, victorias, goles) */
  base: number;
  /** Fecha de juego de creación (para contar operaciones de mercado posteriores) */
  since: string;
  reward: number;
  claimed: boolean;
}
export interface DailyMissions { day: string; list: Mission[]; bonusClaimed?: boolean }

/** Metas medibles de la directiva para la temporada */
export interface BoardGoal {
  id: string;
  kind: "wins" | "goals" | "unbeaten" | "derby" | "cash";
  label: string;
  target: number;
  progress: number;
  base?: number;
  done: boolean;
  rewardConf: number;
  bonus: number;
}
export interface BoardGoals { season: string; list: BoardGoal[] }

/** Gala de premios de fin de temporada */
export interface GalaAward { id: string; icon: string; title: string; winner: string; detail: string; playerId?: string }
export interface Gala {
  season: string;
  awards: GalaAward[];
  xi: { playerId: string; name: string; pos: string; rating: number }[];
}

/** Rumor de interés de otro club por un jugador */
export interface Rumor {
  id: string;
  playerId: string;
  playerName: string;
  suitor: string;
  offer: number;
  date: string;
  expiresAt: string;
  status: "abierto" | "intocable" | "escuchado" | "expirado";
}

export interface UserProfile {
  uid: string;
  email: string;
  managerName: string;
  clubId: string | null;
  country: string | null;
  managerLevel: number;
  managerXp: number;
  reputation: number;
  achievements: string[];
  createdAt: number;
  lastSeen: number;
}

export interface NewsItem {
  id: string;
  clubId: string;
  date: string;
  category: "club" | "mercado" | "partido" | "academia" | "draft" | "finanzas" | "seleccion" | "prensa" | "sistema";
  title: string;
  body: string;
  read: boolean;
  important?: boolean;
}
