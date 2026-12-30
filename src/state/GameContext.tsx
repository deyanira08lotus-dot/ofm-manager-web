/**
 * src/state/GameContext.tsx
 * Estado global: sesión, perfil, club, plantilla, cuerpo técnico, noticias,
 * liga (FASE 2), partidos y acciones del juego.
 * Cachea en memoria para reducir lecturas de Firestore.
 */
import { ensureChallenge, claimChallenge } from "@/game/challenges";
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from "react";
import type { AbsentPlan, TacticRule, Club, NewsItem, Player, StaffMember, Tactics, UserProfile } from "@/types";
import { backend, type AuthUser, type RankingRow } from "@/services/backend";
import type { CreateClubInput } from "@/game/club";
import {
  applyMatchToLeague, buildAiTeam, buildUserTeam, createLeague, mergePlayers,
  playFriendly as simFriendly, playNextRound, recoverConditions, sortedTable,
  type LeagueState,
} from "@/game/league";
import {
  advanceLive, adjustTactics, buildResult, createLiveMatch, makeSubstitution, replayLive,
  type LiveAction, type LiveMatchState,
} from "@/game/livematch";
import type { MatchResult } from "@/game/match";
import { pressStory } from "@/game/press";
import { buildGala } from "@/game/gala";
import { derbyRivalId, DERBY_GATE_BONUS } from "@/game/rivalry";
import { ensureGoals, goalsAfterMatch, settleGoals } from "@/game/goals";
import { applyDischarge, applyTreatment, canDischarge, canTreat, treatCost } from "@/game/medical";
import { setRumorStatus, tickRumors } from "@/game/rumors";
import {
  applyMatchdayIncome, applyResultEffects, matchdayIncome, processEconomy, requestBudget as grantBudget,
  setTicketPrice as applyTicketPrice, signSponsor as applySponsor, startFacilityUpgrade,
  type SponsorOffer,
} from "@/game/economy";
import { claimMission, ensureMissions } from "@/game/missions";
import {
  acceptOffer as mkAcceptOffer, applyRenewal, completeSigning, createMarket, exerciseBuyOption, payReleaseClause, generateIncomingOffers, returnLoans, returnLoansOut,
  listPlayer as mkListPlayer, refreshMarket, rejectOffer as mkRejectOffer, submitBid,
  toggleLoanList as mkToggleLoan, unlistPlayer as mkUnlist,
  type BidInput, type BidResult, type MarketState,
} from "@/game/market";
import {
  createAcademy, makeDraftPick, promoteCandidate, enrollCandidate, promotePipeline,
  refreshAcademy, setAcademyPrefs as ytSetPrefs, undoDraftPick,
  type AcademyPrefs, type AcademyState, type DraftState,
} from "@/game/youth";
import { draftPeriod, createWorldDraft, closeWorldDraft, claimDraftSignings, type DraftMemberSlot } from "@/game/youth";
import {
  computeStaffEffects, createStaffState, enrollCourse, fireStaff, hireStaff, refreshStaffState,
  renewStaff, type StaffEffects, type StaffState,
} from "@/game/staff";
import {
  applyAsCoach, autoCallUp as ntAutoCallUp, castVote, createNationalState, playInternational,
  refreshNational, resolveElection, toggleCallUp as ntToggleCallUp,
  type NationalState, type NtCategory,
} from "@/game/national";
import {
  applyFameDeltas, computeLegends, createFameState, evaluateAchievements, fameFromMatch,
  refreshFavourites, syncAchievements, updateRecords,
  type Achievement, type FameState,
} from "@/game/fame";
import {
  createSeasonHistory, rolloverSeason, seasonChanged,
  type SeasonHistoryState, type SeasonSummary,
} from "@/game/season";
import { verifyState, type IntegrityReport } from "@/game/integrity";
import {
  applyCupOutcome, commitCupLiveResult, createCompetitions, cupPlayable, cupTeam, playCupRound, refreshCompetitions, roundName, userTie,
  type CompetitionsState, type CupKind,
} from "@/game/cups";
import { squadStrength } from "@/game/players";
import { registerSquadFaces } from "@/game/photoPool";
import { ATTRIBUTE_LABELS } from "@/game/data/traits";
import { trainWeeks, runPreseason, preseasonOpen, preseasonCost, type PreseasonKind } from "@/game/training";
import {
  buildNotifications, computeManagerStats, DEFAULT_PREFS,
  type ExtendedProfile, type ManagerStats, type Notification, type NotifPrefs,
} from "@/game/manager";
import {
  createScouting, resolveMissions, signDiscovery, startMission, watchDiscovery, reserveDiscovery,
  type ScoutFocus, type ScoutingState,
} from "@/game/scouting";
import {
  analyseChemistry, answerPress, applyTeamTalk, createDressingRoom, detectConcerns, talkToPlayer,
  type ChatKind, type ChemistryReport, type Concern, type DressingRoomState,
  type PressQuestion, type TalkPreview,
} from "@/game/dressingroom";
import {
  acceptUserOffer, buildChallenge, buildOffer, createWorldLeague, isMember, joinWorldLeague, leaveWorldLeague, rebuildWorldTable,
  commitWorldLiveResult, nextWorldFixture, playWorldRound, settleOffer, startWorldLeague, validateOffer,
  worldLeagueId, worldMember,
  applyRatingResult, emptyRating, ELO_START, QUICK_CHAT,
  cupBracket, seedCup, makeLeagueCode, PRIVATE_LEAGUE_MAX,
  type PrivateLeague, type FriendlyChallenge, type FriendlyRating, type LiveChatMsg, type LiveSession, type ManagerCup, type UserTransferOffer, type WorldLeague,
} from "@/game/multiplayer";
import { SQUAD_MAX } from "@/game/market";
import { uid, Rng } from "@/game/rng";
import { GAME_CONFIG } from "@/game/config";
import { migrateToRealTime } from "@/lib/timeMigration";
import { gameNow, seasonIdOf } from "@/game/time";
import type { Fixture } from "@/game/league";
import { applyAbsentPlan, PRESET_PATCH } from "@/game/absent";
import { claimWelcomeStep } from "@/game/welcome";
import { positionsBefore, roundResults, roundScorers } from "@/game/roundReport";
import { coachNameOf, coachQuote } from "@/game/rivals";
import { addUnseenReplay } from "@/lib/replays";
import { kickoffOf, phaseOf, scheduledMinute, breakEndsAt, MIN_MS } from "@/game/schedule";

interface GameState {
  ready: boolean;
  user: AuthUser | null;
  profile: UserProfile | null;
  club: Club | null;
  /** Jugadores con estado dinámico (forma/moral/físico/lesión) y estadísticas aplicadas */
  players: Player[];
  staff: StaffMember[];
  news: NewsItem[];
  rankings: RankingRow[];
  league: LeagueState | null;
  matches: MatchResult[];
  lastMatch: MatchResult | null;
  loadingClub: boolean;
  simulating: boolean;
  error: string | null;
  mode: "firebase" | "local";
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, managerName: string): Promise<void>;
  logout(): Promise<void>;
  createClub(input: Omit<CreateClubInput, "ownerUid" | "managerName">): Promise<void>;
  refresh(): Promise<void>;
  saveTactics(t: Tactics): Promise<void>;
  saveAbsentPlan(plan: AbsentPlan): Promise<void>;
  saveTacticRules(rules: TacticRule[]): Promise<void>;
  claimWelcome(id: string): Promise<{ error: string | null; reward: number }>;
  dismissWelcome(): Promise<void>;
  saveTraining(t: Club["training"]): Promise<void>;
  startPreseason(kind: PreseasonKind): Promise<string | null>;
  setPlayerTraining(playerId: string, focus: string | null, role: string): Promise<void>;
  markNewsRead(id: string): Promise<void>;
  playMatch(): Promise<MatchResult | null>;
  playFriendlyMatch(opts?: { rivalId?: string; userHome?: boolean }): Promise<MatchResult | null>;
  /* FASE 3 */
  upgradeFacility(key: string): Promise<string | null>;
  setTicketPrice(price: number): Promise<void>;
  setChant(key: string): Promise<void>;
  setShirtNumber(playerId: string, n: number | null): Promise<string | null>;
  toggleFavorite(p: Player, price: number): Promise<void>;
  retireShirtNumber(playerId: string): Promise<string | null>;
  answerRivalPress(fixtureId: string, choice: "humilde" | "responder" | "ignorar"): Promise<string>;
  setMemberFee(fee: number): Promise<void>;
  setMentor(youngId: string, mentorId: string | null): Promise<string | null>;
  penaltyPractice(playerId: string, scored: number): Promise<string | null>;
  setAwayKit(colors: { primary: string; secondary: string }): Promise<void>;
  setStadiumLook(look: { name?: string; nickname?: string; standColor?: string }): Promise<void>;
  signSponsor(offer: SponsorOffer): Promise<void>;
  requestBudget(): Promise<number>;
  /* FASE 4 */
  market: MarketState | null;
  bid(listingId: string, offer: BidInput): Promise<BidResult | null>;
  signPlayer(listingId: string, viaClause?: boolean): Promise<string | null>;
  /* Misiones diarias */
  swapPlayer(listingId: string, ownPlayerId: string): Promise<string | null>;
  refreshMissions(): Promise<void>;
  refreshChallenge(): Promise<void>;
  claimWeeklyChallenge(): Promise<{ error: string | null; reward: number }>;
  claimDailyMission(id: string): Promise<{ error: string | null; reward: number; bonus: number }>;
  /** Desafía a otro manager (por su uid) a un amistoso en vivo */
  challengeManagerByUid(uid: string): Promise<string | null>;
  buyLoanOption(playerId: string): Promise<string | null>;
  /** Saca a un jugador de la plantilla: rescindir contrato (pagas indemnización) o venta inmediata (cobras ~60% del valor) */
  releasePlayer(playerId: string, mode: "rescind" | "sellnow"): Promise<string | null>;
  listForSale(playerId: string, price: number): Promise<void>;
  unlist(playerId: string): Promise<void>;
  toggleLoan(playerId: string): Promise<void>;
  acceptOffer(offerId: string): Promise<string | null>;
  rejectOffer(offerId: string): Promise<void>;
  renewContract(playerId: string, wage: number, years: number, agentFee?: number): Promise<string | null>;
  /* FASES 5-6 */
  academy: AcademyState | null;
  draft: DraftState | null;
  setAcademyPrefs(prefs: AcademyPrefs): Promise<void>;
  promoteYouth(candidateId: string): Promise<string | null>;
  enrollYouth(candidateId: string): Promise<string | null>;
  promotePipelineYouth(entryId: string): Promise<string | null>;
  pickProspect(prospectId: string): Promise<string | null>;
  unpickProspect(prospectId: string): Promise<void>;
  finishDraft(): Promise<{ signed: number; lost: string[] } | null>;
  /* FASE 7 */
  staffMarket: StaffState | null;
  staffEffects: StaffEffects;
  hireStaffMember(candidateId: string): Promise<string | null>;
  fireStaffMember(staffId: string): Promise<string | null>;
  renewStaffMember(staffId: string, years: number): Promise<void>;
  enrollStaffCourse(staffId: string, courseKey: string): Promise<string | null>;
  /* FASE 8 */
  national: NationalState | null;
  applyForNt(category: NtCategory, manifesto: string): Promise<string | null>;
  voteNt(category: NtCategory, candidacyId: string): Promise<string | null>;
  closeElection(category: NtCategory): Promise<{ winner: string; userWon: boolean } | null>;
  toggleNtCallUp(category: NtCategory, playerId: string): Promise<string | null>;
  autoCallUp(category: NtCategory): Promise<void>;
  playNtMatch(category: NtCategory, competition: "Amistoso" | "Clasificación" | "Torneo"): Promise<string | null>;
  /* FASE 9 */
  fame: FameState | null;
  achievements: Achievement[];
  /* FASE 10 */
  seasonHistory: SeasonHistoryState | null;
  integrity: IntegrityReport | null;
  lastSeasonSummary: SeasonSummary | null;
  dismissSeasonSummary(): void;
  runIntegrityCheck(): void;
  /* FASE 11 */
  competitions: CompetitionsState | null;
  playCup(kind: CupKind): Promise<string | null>;
  /* FASE 12 */
  world: WorldLeague | null;
  offersIn: UserTransferOffer[];
  offersOut: UserTransferOffer[];
  inWorld: boolean;
  joinWorld(): Promise<string | null>;
  leaveWorld(): Promise<void>;
  kickoffWorld(): Promise<string | null>;
  playWorldMatch(): Promise<string | null>;
  makeUserOffer(target: { clubId: string; clubName: string; uid: string }, player: Player, amount: number, message: string): Promise<string | null>;
  respondUserOffer(offerId: string, accept: boolean): Promise<string | null>;
  refreshOffers(): Promise<void>;
  /* FASE 13 */
  managerStats: ManagerStats;
  notifications: Notification[];
  notifPrefs: NotifPrefs;
  saveProfile(patch: Partial<ExtendedProfile>): Promise<void>;
  setNotifPrefs(prefs: NotifPrefs): Promise<void>;
  /* FASE 14 */
  scouting: ScoutingState | null;
  sendScout(scoutId: string, country: string, position: string, focus: ScoutFocus, days: number): Promise<string | null>;
  signScoutedPlayer(discoveryId: string): Promise<string | null>;
  watchProspect(discoveryId: string): Promise<string | null>;
  reserveProspect(discoveryId: string): Promise<string | null>;
  /* Derbis, rumores y enfermería */
  derbyId: string | null;
  answerRumor(rumorId: string, mode: "intocable" | "escuchar"): Promise<string | null>;
  treatInjury(playerId: string): Promise<string | null>;
  dischargeInjury(playerId: string): Promise<string | null>;
  /* FASE 15 */
  dressingRoom: DressingRoomState | null;
  chemistry: ChemistryReport;
  concerns: Concern[];
  talkTo(playerId: string, kind: ChatKind): Promise<string | null>;
  giveTeamTalk(preview: TalkPreview, starterIds: string[]): Promise<string | null>;
  doPressConference(answers: { question: PressQuestion; optionId: string }[]): Promise<string[]>;
  /* FASE 16 */
  liveMatch: LiveMatchState | null;
  startLiveMatch(): Promise<string | null>;
  startLiveCup(kind: CupKind): Promise<string | null>;
  startLiveFriendly(opts?: { rivalId?: string; userHome?: boolean; scheduledId?: string }): Promise<string | null>;
  scheduleFriendly(date: string, rivalId: string, userHome: boolean): Promise<string | null>;
  cancelScheduledFriendly(id: string): Promise<void>;
  challengesIn: FriendlyChallenge[];
  challengesOut: FriendlyChallenge[];
  sendFriendlyChallenge(target: { clubId: string; clubName: string; uid: string }, fromHome: boolean, cup?: { cupId: string; matchId: string }): Promise<string | null>;
  managerCups: ManagerCup[];
  loadManagerCups(): Promise<void>;
  createManagerCup(name: string, size: 4 | 8): Promise<string | null>;
  joinManagerCup(id: string): Promise<string | null>;
  startManagerCup(id: string): Promise<string | null>;
  privateLeagues: PrivateLeague[];
  loadPrivateLeagues(): Promise<void>;
  createPrivateLeague(name: string): Promise<string | null>;
  joinPrivateLeague(code: string): Promise<string | null>;
  respondFriendlyChallenge(id: string, accept: boolean): Promise<string | null>;
  startLiveChallenge(id: string): Promise<string | null>;
  /** Partido en vivo con el rival humano conectado */
  pvpWaiting: { challengeId: string; rivalName: string } | null;
  openSessions: string[];
  hostOpenPvp(challengeId: string): Promise<string | null>;
  guestJoinPvp(challengeId: string): Promise<string | null>;
  cancelPvp(): void;
  refreshChallenges(): Promise<void>;
  /** Mi puntaje ELO de amistosos y la tabla de los mejores */
  myRating: FriendlyRating | null;
  /** Chat rápido del partido en vivo entre dos managers */
  pvpChat: LiveChatMsg[];
  /** Fin (ms) del descanso del entretiempo en un partido entre dos managers; 0 = sin descanso */
  pvpBreakUntil: number;
  soloBreakUntil: number;
  pvpStale: boolean;
  pvpSide: "home" | "away" | null;
  sendPvpChat(text: string): string | null;
  loadTopRatings(): Promise<FriendlyRating[]>;
  advanceLiveMatch(toMinute: number): void;
  liveSubstitution(outId: string, inId: string): string | null;
  liveTacticChange(patch: Partial<Tactics>): string | null;
  finishLiveMatch(): Promise<MatchResult | null>;
  abandonLiveMatch(): void;
}

/** Partido en vivo entre dos managers: estado local de la sincronización */
interface PvpRef {
  id: string;
  role: "host" | "guest";
  mySide: "home" | "away";
  fresh: LiveMatchState | null;
  actions: LiveAction[];
  minute: number;
  seq: number;
  challengeId?: string;
  breakDone?: boolean;
}

/** Cantidad de mensajes de chat ya vistos (para no repintar sin cambios) */
const chatLen = { current: 0 };

/** Escaparate compartido: scope = periodo + país (el mismo para todos los managers del país) */
function takenScope(mk: MarketState, country: string, playerId = ""): string {
  return playerId.startsWith("wp_") ? `mk${mk.periodIndex}_world` : `mk${mk.periodIndex}_${country}`;
}

/** Quita del escaparate los jugadores que otro manager ya fichó */
async function dropTakenListings(mk: MarketState, country: string): Promise<MarketState> {
  try {
    /* Fuente de verdad: los jugadores ya creados en `players` (cada fichaje real deja uno),
       más el registro compartido. Así un fichaje desaparece para todos aunque falle un aviso. */
    const [a, b, c, d] = await Promise.all([
      backend.getTakenPlayers(takenScope(mk, country)).catch(() => [] as string[]),
      backend.getTakenPlayers(takenScope(mk, country, "wp_")).catch(() => [] as string[]),
      backend.getSignedIdsByPrefix(`mk_${mk.periodIndex}_`).catch(() => [] as string[]),
      backend.getSignedIdsByPrefix(`wp_${mk.periodIndex}_`).catch(() => [] as string[]),
    ]);
    const taken = [...a, ...b, ...c, ...d];
    if (taken.length === 0) return mk;
    const set = new Set(taken);
    const left = mk.listings.filter((l) => !set.has(l.player.id));
    return left.length === mk.listings.length ? mk : { ...mk, listings: left };
  } catch {
    return mk;
  }
}

function pvpFresh(sess: LiveSession, viewSide: "home" | "away"): LiveMatchState {
  const hostHome = sess.hostSide === "home";
  const home = hostHome ? sess.hostTeam : (sess.guestTeam as NonNullable<LiveSession["guestTeam"]>);
  const away = hostHome ? (sess.guestTeam as NonNullable<LiveSession["guestTeam"]>) : sess.hostTeam;
  return createLiveMatch({
    id: `mf_${sess.id.slice(-6)}`,
    seed: sess.seed,
    date: new Date(sess.createdAt).toISOString(),
    competition: sess.competition,
    home, away,
    neutral: false,
    simSide: sess.hostSide,
    viewSide,
    humanSides: ["home", "away"],
    shootoutOnDraw: true,
  });
}

/** Texto con lesiones y sanciones que dejó un partido */
function absencesText(match: MatchResult, players: Player[]): string {
  const out = Object.entries(match.conditionUpdates)
    .filter(([, c]) => (c.injuryDays ?? 0) > 0)
    .map(([id, c]) => `${players.find((p) => p.id === id)?.name ?? "Un jugador"} (${c.injuryName ?? "baja"}, ${c.injuryDays} d)`);
  return out.length ? ` Bajas: ${out.join(", ")}.` : "";
}

const Ctx = createContext<GameState | null>(null);

/** Partido oficial de la Liga Mundial: se crea desde el calendario y queda atado a su horario */
function buildWorldLiveMatch(world: WorldLeague, club: Club, players: Player[], coachLevel: number, fx: Fixture, kick: number): LiveMatchState | null {
  const isHome = fx.homeId === club.id;
  const rival = worldMember(world, isHome ? fx.awayId : fx.homeId);
  if (!rival) return null;
  const userTeam = buildUserTeam(club, players, coachLevel);
  const aiTeam = buildAiTeam(rival, rival.country, `${world.id}:${fx.id}`);
  aiTeam.name = rival.name;
  aiTeam.short = rival.shortName;
  aiTeam.colors = rival.colors;
  const lm = createLiveMatch({
    id: `ml_${fx.id}_${uid("x").slice(-5)}`,
    seed: `${world.id}:${fx.id}:${world.seasonId}`,
    date: fx.date,
    competition: `${world.name} · Jornada ${fx.round}`,
    round: fx.round,
    leagueId: world.id,
    fixtureId: fx.id,
    home: isHome ? userTeam : aiTeam,
    away: isHome ? aiTeam : userTeam,
    homeSupport: isHome ? Math.min(95, 30 + club.reputation * 0.55) : Math.min(95, 28 + rival.rating * 0.6),
  });
  lm.kickoffAt = kick;
  const userSide = isHome ? "home" as const : "away" as const;
  lm.rules = (club.rules ?? []).map((r) => ({
    id: r.id, side: userSide, cond: r.cond, minute: r.minute,
    patch: PRESET_PATCH[r.preset].patch, label: PRESET_PATCH[r.preset].label,
  }));
  return lm;
}

export function GameProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [club, setClub] = useState<Club | null>(null);
  const [rawPlayers, setRawPlayers] = useState<Player[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [rankings, setRankings] = useState<RankingRow[]>([]);
  const [league, setLeague] = useState<LeagueState | null>(null);
  const [market, setMarket] = useState<MarketState | null>(null);
  const marketRef = useRef<MarketState | null>(null);
  marketRef.current = market;
  const [academy, setAcademy] = useState<AcademyState | null>(null);
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [staffMarket, setStaffMarket] = useState<StaffState | null>(null);
  const [national, setNational] = useState<NationalState | null>(null);
  const [fame, setFame] = useState<FameState | null>(null);
  const [seasonHistory, setSeasonHistory] = useState<SeasonHistoryState | null>(null);
  const [integrity, setIntegrity] = useState<IntegrityReport | null>(null);
  const [lastSeasonSummary, setLastSeasonSummary] = useState<SeasonSummary | null>(null);
  const [competitions, setCompetitions] = useState<CompetitionsState | null>(null);
  const [world, setWorld] = useState<WorldLeague | null>(null);
  const [offersIn, setOffersIn] = useState<UserTransferOffer[]>([]);
  const [offersOut, setOffersOut] = useState<UserTransferOffer[]>([]);
  const [challengesIn, setChallengesIn] = useState<FriendlyChallenge[]>([]);
  const [myRating, setMyRating] = useState<FriendlyRating | null>(null);
  const [pvpChat, setPvpChat] = useState<LiveChatMsg[]>([]);
  const [pvpBreakUntil, setPvpBreakUntil] = useState(0);
  const [soloBreakUntil, setSoloBreakUntil] = useState(0);
  const [pvpStale, setPvpStale] = useState(false);
  const soloBreakRef = useRef<{ id: string; until: number } | null>(null);
  const liveEventCount = useRef<{ id: string; n: number } | null>(null);
  const apiRef = useRef<GameState | null>(null);
  const [clockTick, setClockTick] = useState(0);
  const autoFinishId = useRef<string | null>(null);
  const [challengesOut, setChallengesOut] = useState<FriendlyChallenge[]>([]);
  const [managerCups, setManagerCups] = useState<ManagerCup[]>([]);
  const [privateLeagues, setPrivateLeagues] = useState<PrivateLeague[]>([]);
  const [pvpWaiting, setPvpWaiting] = useState<{ challengeId: string; rivalName: string } | null>(null);
  const [pvpId, setPvpId] = useState<string | null>(null);
  const [openSessions, setOpenSessions] = useState<string[]>([]);
  const pvp = useRef<PvpRef | null>(null);
  const [scouting, setScouting] = useState<ScoutingState | null>(null);
  const [dressingRoom, setDressingRoom] = useState<DressingRoomState | null>(null);
  const [liveMatch, setLiveMatch] = useState<LiveMatchState | null>(null);
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [lastMatch, setLastMatch] = useState<MatchResult | null>(null);
  /** Rival histórico (derbi) del club del usuario */
  const derbyId = useMemo(
    () => (club ? derbyRivalId(club.id, world?.members.map((m) => m.id) ?? league?.clubs.map((c) => c.id) ?? []) : null),
    [club?.id, world, league] // eslint-disable-line react-hooks/exhaustive-deps
  );

  /** Metas de la directiva tras un partido oficial de liga */
  const applyGoals = (c: Club, result: "win" | "draw" | "loss", gf: number, ga: number, derby: boolean, date: string): Club => {
    const r = goalsAfterMatch(ensureGoals(c, !!derbyId), { result, gf, ga, derby, now: date });
    r.completed.forEach((g) => {
      const it: NewsItem = {
        id: uid("news"), clubId: c.id, date, category: "club",
        title: `Objetivo cumplido: ${g.label}`,
        body: `La directiva premia al míster con ${g.bonus.toLocaleString("es-ES")} € y +${g.rewardConf} de confianza.`,
        read: false, important: true,
      };
      setNews((prev) => [it, ...prev]);
      backend.addNews(c.id, it).catch(() => {});
    });
    return r.club;
  };

  /** La prensa comenta cada partido oficial (solo noticia, no cambia nada del juego). */
  const postPress = (m: MatchResult | null | undefined) => {
    if (!club || !m) return;
    const story = pressStory(m, matches, !!derbyId && (m.home.clubId === derbyId || m.away.clubId === derbyId));
    if (!story) return;
    const pItem: NewsItem = {
      id: uid("news"), clubId: club.id, date: m.date, category: "prensa",
      title: story.title, body: story.body, read: false, important: story.important,
    };
    setNews((prev) => [pItem, ...prev]);
    backend.addNews(club.id, pItem).catch(() => {});
  };
  const [loadingClub, setLoadingClub] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadedFor = useRef<string | null>(null);

  const loadEverything = useCallback(async (u: AuthUser) => {
    setLoadingClub(true);
    setError(null);
    try {
      const prof = await backend.ensureProfile(u);
      setProfile(prof);
      let c = await backend.getClubByOwner(u.uid);
      if (c && c.timeV !== 2) {
        // Si ya se migró en este dispositivo pero la nube no guardó la marca, no se repite (movería las fechas otra vez)
        let done = false;
        try { done = localStorage.getItem(`fm.timeV2:${c.id}`) === "1"; } catch { /* sin storage */ }
        if (done) c = { ...c, timeV: 2, seasonId: seasonIdOf() };
        else {
          c = await migrateToRealTime(c);
          try { localStorage.setItem(`fm.timeV2:${c.id}`, "1"); } catch { /* sin storage */ }
        }
      }
      if (c) {
        const [pl, st, nw, mt] = await Promise.all([
          backend.getPlayers(c.id),
          backend.getStaff(c.id),
          backend.getNews(c.id),
          backend.getMatches(c.id),
        ]);
        const sorted = pl.sort((a, b) => b.overall - a.overall);
        setRawPlayers(sorted);
        setStaff(st);
        setMatches(mt);
        setLastMatch(mt[0] ?? null);

        /* Scouting y vestuario se inicializan primero y de forma aislada: si algún
           paso posterior de la carga falla, estas secciones no se quedan vacías. */
        try {
          const sc0 = (await backend.getScouting(c.id)) ?? createScouting(c);
          setScouting(sc0);
          const room0 = (await backend.getDressingRoom(c.id)) ?? createDressingRoom(c);
          setDressingRoom(room0);
        } catch { /* se reintenta más abajo y con el efecto de respaldo */ }

        /* FASE 3 — El mundo económico avanza aunque estés desconectado:
           se cobran las semanas pendientes y se terminan las obras vencidas. */
        const tick = processEconomy(c, sorted, st);
        let newsList = nw;
        if (tick.weeksProcessed > 0 || tick.completedWorks.length) {
          c = tick.club;
          backend.saveClub(c).catch(() => {});
          const extra: NewsItem[] = [];
          if (tick.weeksProcessed > 0) {
            extra.push({
              id: uid("news"), clubId: c.id, date: gameNow().toISOString(), category: "finanzas",
              title: `Cierre económico de ${tick.weeksProcessed} semana(s)`,
              body: `Balance semanal ${tick.net >= 0 ? "positivo" : "negativo"} de ${Math.abs(Math.round(tick.net)).toLocaleString("es-ES")} €. Saldo actual: ${Math.round(c.finances.balance).toLocaleString("es-ES")} €.`,
              read: false,
            });
          }
          for (const w of tick.completedWorks) {
            extra.push({
              id: uid("news"), clubId: c.id, date: gameNow().toISOString(), category: "club",
              title: `Obra finalizada: ${w.label} nivel ${w.level}`,
              body: `Las obras han concluido y la instalación ya está operativa al nivel ${w.level}.`,
              read: false, important: true,
            });
          }
          extra.forEach((n) => backend.addNews(c!.id, n).catch(() => {}));
          newsList = [...extra, ...nw];
        }
        setNews(newsList.sort((a, b) => (a.date < b.date ? 1 : -1)));
        setClub(c);

        // Liga: se crea la primera vez y se recupera la condición por tiempo transcurrido
        let lg = await backend.getLeague(c.id);
        if (!lg) {
          lg = createLeague(c, sorted);
          await backend.saveLeague(lg);
        } else {
          // El mundo avanza aunque el usuario esté desconectado:
          // 1 día real = 3 días de juego de recuperación/curación.
          const gameDaysElapsed = ((Date.now() - (lg.updatedAt ?? Date.now())) / 86400000) * GAME_CONFIG.gameDaysPerRealDay;
          if (gameDaysElapsed >= 0.25) {
            lg = { ...recoverConditions(lg, gameDaysElapsed), updatedAt: Date.now() };
            backend.saveLeague(lg).catch(() => {});
          }
        }
        /* Entrenamiento: el plan semanal progresa aunque el usuario esté desconectado (1 día real = 3 de juego) */
        {
          const tr = c.training;
          const nowMs = Date.now();
          if (!tr.lastTrainedAt) {
            c = { ...c, training: { ...tr, lastTrainedAt: nowMs } };
            backend.saveTraining(c.id, c.training).catch(() => {});
          } else {
            const weeks = Math.min(12, Math.floor((((nowMs - tr.lastTrainedAt) / 86400000) * 3) / 7));
            if (weeks >= 1) {
              const eff = computeStaffEffects(st);
              const res = trainWeeks({
                players: sorted, focus: tr.focus, intensity: tr.intensity,
                trainingLevel: c.facilities.trainingGround?.level ?? 1, staffBonus: eff.trainingBonus,
                medicalLevel: c.facilities.medical?.level ?? 1, weeks, seedKey: `${c.id}:${tr.lastTrainedAt}`,
              });
              const byId = new Map(res.players.map((p) => [p.id, p]));
              const changed = res.players.filter((p, i) => p !== sorted[i]);
              if (changed.length) {
                setRawPlayers(res.players.slice().sort((a, b) => b.overall - a.overall));
                backend.savePlayersBatch(changed).catch(() => {});
              }
              if (lg) {
                const conds = { ...lg.conditions };
                for (const inj of res.injuries) {
                  const cur = conds[inj.playerId] ?? { form: 55, morale: 60, fitness: 90 };
                  if (!cur.injuryDays) conds[inj.playerId] = { ...cur, injuryDays: inj.days, injuryName: "Lesión de entrenamiento" };
                }
                if (res.fatigue > 0) {
                  for (const id of Object.keys(conds)) conds[id] = { ...conds[id], fitness: Math.max(40, conds[id].fitness - Math.min(15, res.fatigue * weeks)) };
                }
                lg = { ...lg, conditions: conds, updatedAt: Date.now() };
                backend.saveLeague(lg).catch(() => {});
                setLeague(lg);
              }
              c = { ...c, training: { ...tr, lastTrainedAt: nowMs } };
              backend.saveTraining(c.id, c.training).catch(() => {});
              if (res.gains.length) {
                const top = [...res.gains].slice(0, 3).map((g) => `${g.name} (+1 ${ATTRIBUTE_LABELS[g.attr] ?? g.attr})`).join(", ");
                const item: NewsItem = {
                  id: uid("news"), clubId: c.id, date: gameNow().toISOString(), category: "club",
                  title: `Entrenamiento: ${res.gains.length} mejoras en la plantilla`,
                  body: `Tras ${weeks} semana${weeks > 1 ? "s" : ""} de trabajo (${tr.focus}): ${top}${res.gains.length > 3 ? " y más." : "."}${res.injuries.length ? ` Se lesionaron en las sesiones: ${res.injuries.map((i) => i.name).join(", ")}.` : ""}`,
                  read: false,
                };
                setNews((prev) => [item, ...prev]);
                backend.addNews(c.id, item).catch(() => {});
              }
              void byId;
            }
          }
          setClub(c);
        }
        setLeague(lg);

        /* FASE 4 — mercado: escaparate por periodo + ofertas entrantes de la IA */
        let mk = await backend.getMarket(c.id);
        if (!mk) mk = createMarket(c);
        else mk = refreshMarket(mk, c);
        mk = await dropTakenListings(mk, c.country);
        {
          const mine = new Set(sorted.map((p) => p.id));
          if (mk.listings.some((l) => mine.has(l.player.id))) mk = { ...mk, listings: mk.listings.filter((l) => !mine.has(l.player.id)) };
        }
        /* Fin de cesión: los jugadores cedidos vuelven a su club */
        {
          const back = returnLoans(mk);
          if (back.returned.length) {
            mk = back.market;
            for (const d of back.returned) {
              const idx = sorted.findIndex((p) => p.id === d.playerId);
              if (idx < 0) continue;
              sorted.splice(idx, 1);
              backend.removePlayer(d.playerId).catch(() => {});
              const item: NewsItem = {
                id: uid("news"), clubId: c.id, date: gameNow().toISOString(), category: "mercado",
                title: `Fin de cesión: ${d.playerName} vuelve al ${d.fromClub}`,
                body: `Terminó la cesión de ${d.playerName} y regresa a su club de origen. Si necesitas cubrir el puesto, revisa el Mercado.`,
                read: false,
              };
              newsList = [item, ...newsList];
              backend.addNews(c.id, item).catch(() => {});
            }
            setRawPlayers([...sorted]);
            c = { ...c, squadSize: sorted.length };
            setClub(c);
            backend.saveClub(c).catch(() => {});
            setNews(newsList.slice().sort((a, b) => (a.date < b.date ? 1 : -1)));
          }
        }
        /* Tus cedidos vuelven del préstamo, con mejora de nivel */
        {
          const out = returnLoansOut(mk, sorted.length);
          if (out.back.length) {
            mk = out.market;
            for (const b of out.back) {
              sorted.push(b.player);
              backend.addPlayer(b.player).catch(() => {});
              const item: NewsItem = {
                id: uid("news"), clubId: c.id, date: gameNow().toISOString(), category: "mercado",
                title: `${b.player.name} vuelve de su cesión`,
                body: `Regresa del ${b.toClub}${b.gain > 0 ? ` y mejoró ${b.gain} puntos de nivel tras jugar minutos` : ""}. Ya está disponible en tu plantilla.`,
                read: false,
              };
              newsList = [item, ...newsList];
              backend.addNews(c.id, item).catch(() => {});
            }
            sorted.sort((a, b) => b.overall - a.overall);
            setRawPlayers([...sorted]);
            c = { ...c, squadSize: sorted.length };
            setClub(c);
            backend.saveClub(c).catch(() => {});
            setNews(newsList.slice().sort((a, b) => (a.date < b.date ? 1 : -1)));
          }
        }
        mk = generateIncomingOffers(mk, sorted);
        setMarket(mk);
        backend.saveMarket(mk).catch(() => {});

        /* FASE 5 — academia: promoción nueva cada mes de juego */
        let ac = await backend.getAcademy(c.id);
        ac = ac ? refreshAcademy(ac, c) : createAcademy(c);
        setAcademy(ac);
        backend.saveAcademy(ac).catch(() => {});

        /* FASE 6 — draft: clase nueva cada 2 meses de juego */
        

        /* FASE 7 — cuerpo técnico: mercado y cursos de formación */
        let sm = await backend.getStaffState(c.id);
        if (!sm) {
          sm = createStaffState(c);
        } else {
          const res = refreshStaffState(sm, c, st);
          sm = res.state;
          if (res.upgraded.length) {
            setStaff(res.staff);
            res.staff.forEach((m) => backend.saveStaffMember(c!.id, m).catch(() => {}));
            for (const u of res.upgraded) {
              const item: NewsItem = {
                id: uid("news"), clubId: c.id, date: gameNow().toISOString(), category: "club",
                title: `${u.name} completa su formación`,
                body: `Tras el curso en el Centro de Formación de Directores, sube ${u.gain} punto(s) hasta nivel ${u.level}.`,
                read: false,
              };
              newsList = [item, ...newsList];
              backend.addNews(c.id, item).catch(() => {});
            }
            setNews(newsList.sort((a, b) => (a.date < b.date ? 1 : -1)));
          }
        }
        setStaffMarket(sm);
        backend.saveStaffState(sm).catch(() => {});

        /* FASE 8 — selecciones: abre elecciones si expiró algún mandato */
        let nt = await backend.getNational(c.id);
        nt = nt ? refreshNational(nt) : createNationalState(c);
        setNational(nt);
        backend.saveNational(nt).catch(() => {});

        /* FASE 9 — fama, logros y récords */
        let fm = await backend.getFame(c.id);
        if (!fm) {
          fm = createFameState(c);
          backend.saveFame(fm).catch(() => {});
        }
        fm = { ...fm, legends: computeLegends(sorted, lg, nt) };
        setFame(fm);

        /* FASE 10 — cierre de temporada automático (también offline) */
        let sh = await backend.getSeasonHistory(c.id);
        if (!sh) {
          sh = createSeasonHistory(c);
          backend.saveSeasonHistory(sh).catch(() => {});
        }
        let squad = sorted;
        // La "temporada del historial" puede venir adelantada del reloj antiguo (3× más rápido) y las reglas
        // impiden retrocederla en la nube. Se usa una referencia local para no repetir el cierre en cada recarga.
        {
          let baseline = sh.lastSeasonId;
          try { baseline = localStorage.getItem(`fm.seasonBase:${c.id}`) ?? baseline; } catch { /* sin storage */ }
          const cur = seasonIdOf();
          if (baseline > cur) {
            baseline = cur;
            try { localStorage.setItem(`fm.seasonBase:${c.id}`, cur); } catch { /* sin storage */ }
          }
          sh = { ...sh, lastSeasonId: baseline };
        }
        if (seasonChanged(sh)) {
          try { localStorage.setItem(`fm.seasonBase:${c.id}`, seasonIdOf()); } catch { /* sin storage */ }
          const roll = rolloverSeason({ club: c, players: squad, staff: st, league: lg, history: sh });
          const removed = squad.filter((p) => !roll.players.some((x) => x.id === p.id)).map((p) => p.id);
          const prevGoals = c.board.goals;
          const gala = buildGala(mergePlayers(squad, lg), c, { season: c.seasonId, position: roll.summary.position, points: roll.summary.points });
          const prevGalas = c.board.galas ?? [];
          c = roll.club;
          c = { ...c, board: { ...c.board, galas: [gala, ...prevGalas].slice(0, 5) } };
          const galaTop = gala.awards.find((a) => a.id === "best");
          const galaItem: NewsItem = {
            id: uid("news"), clubId: c.id, date: gameNow().toISOString(), category: "prensa",
            title: galaTop ? `Gala ${gala.season}: ${galaTop.winner}, jugador de la temporada` : `Gala de premios ${gala.season}`,
            body: gala.awards.map((a) => `${a.icon} ${a.title}: ${a.winner}`).join("\n") + "\nMira la gala completa en Fama y legado.",
            read: false, important: true,
          };
          setNews((prev) => [galaItem, ...prev]);
          backend.addNews(c.id, galaItem).catch(() => {});
          if (prevGoals) {
            const st = settleGoals(prevGoals, c);
            c = st.club;
            const gItem: NewsItem = {
              id: uid("news"), clubId: c.id, date: gameNow().toISOString(), category: "club",
              title: `Balance de objetivos: ${st.met}/${prevGoals.list.length} cumplidos`,
              body: st.failed.length ? `Sin cumplir: ${st.failed.map((g) => g.label).join(", ")}. La directiva descuenta confianza.` : "¡Se cumplieron todos los objetivos de la directiva!",
              read: false, important: true,
            };
            setNews((prev) => [gItem, ...prev]);
            backend.addNews(c.id, gItem).catch(() => {});
          }
          squad = roll.players;
          sh = roll.history;
          setClub(c);
          setRawPlayers(squad);
          setStaff(roll.staff);
          setLastSeasonSummary(roll.summary);
          // Liga nueva para la temporada entrante
          lg = createLeague(c, squad);
          setLeague(lg);
          await Promise.all([
            backend.saveClub(c),
            backend.replaceSquad(c.id, squad, removed),
            backend.saveSeasonHistory(sh),
            backend.saveLeague(lg),
          ]).catch(() => {});
          const seasonNews: NewsItem = {
            id: uid("news"), clubId: c.id, date: gameNow().toISOString(), category: "club",
            title: `Temporada ${roll.summary.seasonId} finalizada · ${roll.summary.position || "-"}º puesto`,
            body: `Premios: ${Math.round(roll.summary.prize).toLocaleString("es-ES")} €. ` +
              (roll.summary.promoted ? "¡El club asciende de categoría! " : roll.summary.relegated ? "El club desciende de categoría. " : "") +
              `${roll.summary.retired.length} retirada(s) y ${roll.summary.breakthroughs.length} jugador(es) dieron un salto de nivel.`,
            read: false, important: true,
          };
          newsList = [seasonNews, ...newsList];
          backend.addNews(c.id, seasonNews).catch(() => {});
          setNews(newsList.sort((a, b) => (a.date < b.date ? 1 : -1)));
        }
        setSeasonHistory(sh);

        /* FASE 11 — copas nacionales, supercopa e internacional */
        const rating = squadStrength(squad);
        let comp = await backend.getCompetitions(c.id);
        comp = comp ? refreshCompetitions(comp, c, rating) : createCompetitions(c, rating);
        setCompetitions(comp);
        backend.saveCompetitions(comp).catch(() => {});

        /* FASE 12 — liga mundial compartida y ofertas entre managers */
        const wid = worldLeagueId(c.country, c.division);
        let wl = await backend.getWorldLeague(wid);
        if (!wl) {
          wl = createWorldLeague(c.country, c.division, rating);
          backend.saveWorldLeague(wl).catch(() => {});
        }
        if (!isMember(wl, c.id)) {
          const joined = joinWorldLeague(wl, c, rating, u.uid);
          if (!joined.error) {
            wl = joined.league;
            backend.saveWorldLeague(wl).catch(() => {});
          }
        }
        // Corrige tablas con 0 partidos de managers que entraron a mitad de torneo
        { const fixedWl = rebuildWorldTable(wl); if (fixedWl !== wl) { wl = fixedWl; backend.saveWorldLeague(wl).catch(() => {}); } }
        setWorld(wl);

      /* Draft compartido de la Liga Mundial */
      let dr = await backend.getWorldDraft(wid).catch(() => null);
      const draftPeriodIdx = draftPeriod();
      if (!dr || dr.periodIndex !== draftPeriodIdx) {
        const members: DraftMemberSlot[] = wl.members.map((m) => ({
          clubId: m.id, clubName: m.name, managerName: m.managerName, isAi: m.isAi, uid: m.ownerUid,
        }));
        dr = createWorldDraft({ id: wid, country: c.country, period: draftPeriodIdx, members, analyticsLevel: c.facilities.analytics?.level ?? 2 });
        await backend.saveWorldDraft(dr).catch(() => {});
      }
      setDraft(dr);

        const [inc, out] = await Promise.all([
          backend.getOffersFor(u.uid).catch(() => []),
          backend.getOffersFrom(u.uid).catch(() => []),
        ]);
        setOffersIn(inc);
        Promise.all([
          backend.getChallengesFor(u.uid).catch(() => []),
          backend.getChallengesFrom(u.uid).catch(() => []),
        ]).then(([ci, co]) => { setChallengesIn(ci); setChallengesOut(co); });

        // Liquidación diferida: el comprador paga al entrar
        const toSettle = out.filter((o) => o.status === "aceptada");
        if (toSettle.length) {
          for (const o of toSettle) {
            const res = settleOffer(c, o);
            c = res.club;
            backend.updateOffer(res.offer).catch(() => {});
            const item: NewsItem = {
              id: uid("news"), clubId: c.id, date: gameNow().toISOString(), category: "mercado",
              title: `Fichaje confirmado: ${o.playerName}`,
              body: `El ${o.toClubName} ha aceptado tu oferta de ${Math.round(o.amount).toLocaleString("es-ES")} €. El jugador ya forma parte de tu plantilla.`,
              read: false, important: true,
            };
            newsList = [item, ...newsList];
            backend.addNews(c.id, item).catch(() => {});
          }
          setClub(c);
          backend.saveClub(c).catch(() => {});
          setNews(newsList.sort((a, b) => (a.date < b.date ? 1 : -1)));
          squad = await backend.getPlayers(c.id);
          squad.sort((a, b) => b.overall - a.overall);
          setRawPlayers(squad);
        }
        setOffersOut(out.map((o) => (o.status === "aceptada" ? { ...o, status: "liquidada" as const } : o)));

        /* FASE 14 — scouting: resolver misiones vencidas */
        let sc = await backend.getScouting(c.id);
        if (!sc) sc = createScouting(c);
        const scRes = resolveMissions(sc, c);
        sc = scRes.state;
        setScouting(sc);
        backend.saveScouting(sc).catch(() => {});
        if (scRes.newDiscoveries.length) {
          const best = [...scRes.newDiscoveries].sort((a, b) => b.report.potHigh - a.report.potHigh)[0];
          const item: NewsItem = {
            id: uid("news"), clubId: c.id, date: gameNow().toISOString(), category: "mercado",
            title: `Informe de ojeo: ${scRes.newDiscoveries.length} jugador(es) localizados`,
            body: `${best.foundBy} destaca a ${best.player.name} (${best.player.age} años, ${best.player.position}). Techo estimado ${best.report.potLow}-${best.report.potHigh} con un ${best.report.confidence}% de fiabilidad.`,
            read: false, important: true,
          };
          newsList = [item, ...newsList];
          backend.addNews(c.id, item).catch(() => {});
          setNews(newsList.sort((a, b) => (a.date < b.date ? 1 : -1)));
        }

        /* FASE 15 — vestuario */
        let room = await backend.getDressingRoom(c.id);
        if (!room) {
          room = createDressingRoom(c);
          backend.saveDressingRoom(room).catch(() => {});
        }
        setDressingRoom(room);

        /* FASE 10 — verificación de integridad anti-exploit */
        const report = verifyState(c, squad);
        setIntegrity(report);
        if (!report.ok) {
          setClub(report.club);
          setRawPlayers(report.players);
          backend.saveClub(report.club).catch(() => {});
        }
      } else {
        setClub(null);
        setRawPlayers([]); setStaff([]); setNews([]); setLeague(null);
        setMatches([]); setMarket(null); setAcademy(null); setDraft(null);
        setStaffMarket(null); setNational(null); setFame(null); setCompetitions(null);
        setScouting(null); setDressingRoom(null);
      }
      backend.getRankings().then(setRankings).catch(() => {});
    } catch (e) {
      console.error("loadEverything", e);
      setError(e instanceof Error ? e.message : "Error cargando los datos");
    } finally {
      setLoadingClub(false);
    }
  }, []);

  /* Regalo único de 30 M € para Giant Killing (a petición del dueño, para probar fichajes) */
  useEffect(() => {
    if (!ready || !club || club.name !== "Giant Killing") return;
    const key = `fm.grant30M:${club.id}`;
    try { if (localStorage.getItem(key)) return; } catch { return; }
    try { localStorage.setItem(key, "1"); } catch { /* */ }
    const c: Club = JSON.parse(JSON.stringify(club));
    c.finances.balance += 30_000_000;
    c.finances.ledger = [
      { date: gameNow().toISOString(), concept: "Ingreso extraordinario de la directiva", amount: 30_000_000, type: "in" as const },
      ...c.finances.ledger,
    ].slice(0, 40);
    setClub(c);
    backend.saveClub(c).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, club?.id]);

  /* Mercado en tiempo real: cada 20 s retira del escaparate lo que otro manager ya fichó */
  useEffect(() => {
    if (!club || !market) return;
    const country = club.country;
    const check = async () => {
      const cur = marketRef.current;
      if (!cur) return;
      const fresh = await dropTakenListings(cur, country);
      if (fresh.listings.length !== cur.listings.length) {
        setMarket((prev) => {
          if (!prev) return prev;
          const ids = new Set(fresh.listings.map((l) => l.player.id));
          return { ...prev, listings: prev.listings.filter((l) => ids.has(l.player.id)) };
        });
      }
    };
    void check();
    const onVis = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onVis);
    const t = window.setInterval(check, 15000);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [club?.id, !!market]);

  useEffect(() => {
    const unsub = backend.onAuth(async (u) => {
      setUser(u);
      if (u) {
        if (loadedFor.current !== u.uid) {
          loadedFor.current = u.uid;
          await loadEverything(u);
        }
      } else {
        loadedFor.current = null;
        setProfile(null); setClub(null); setRawPlayers([]); setStaff([]);
        setNews([]); setLeague(null); setMatches([]); setLastMatch(null);
      }
      setReady(true);
    });
    return unsub;
  }, [loadEverything]);

  /* Respaldo: si hay club pero scouting/vestuario siguen vacíos, se crean aquí */
  useEffect(() => {
    if (!club) return;
    if (!scouting) {
      let sc: ScoutingState | null = null;
      try { sc = createScouting(club); } catch { sc = null; }
      if (sc) { setScouting(sc); backend.saveScouting(sc).catch(() => {}); }
    }
    if (!dressingRoom) {
      let room: DressingRoomState | null = null;
      try { room = createDressingRoom(club); } catch { room = null; }
      if (room) { setDressingRoom(room); backend.saveDressingRoom(room).catch(() => {}); }
    }
  }, [club, scouting, dressingRoom]);

  /** Jugadores con condición y estadísticas de la temporada aplicadas */
  // El calendario de la liga se sortea solo (nadie lo hace a mano): al abrirse una liga nueva arranca sola.
  useEffect(() => {
    if (!world || world.status !== "abierta") return;
    const next = startWorldLeague(world);
    setWorld(next);
    backend.saveWorldLeague(next).catch(() => {});
  }, [world]);

  // Si cambia la temporada real con la app abierta (1 de julio), se recarga para abrir la nueva liga y copas.
  useEffect(() => {
    if (!club?.seasonId) return;
    const id = window.setInterval(() => {
      if (seasonIdOf() !== club.seasonId) window.location.reload();
    }, 10 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [club?.seasonId]);

  // Recuperación física mientras la app sigue abierta (1 día real = 3 de juego).
  // Antes solo se recuperaba al abrir la app, así que con la pestaña abierta los jugadores no descansaban.
  const liveActiveRef = useRef(false);
  liveActiveRef.current = !!liveMatch;
  useEffect(() => {
    const tick = () => {
      if (liveActiveRef.current) return;
      setLeague((cur) => {
        if (!cur) return cur;
        const gd = ((Date.now() - (cur.updatedAt ?? Date.now())) / 86400000) * GAME_CONFIG.gameDaysPerRealDay;
        if (gd < 0.25) return cur;
        const next = { ...recoverConditions(cur, gd), updatedAt: Date.now() };
        backend.saveLeague(next).catch(() => {});
        return next;
      });
    };
    const id = window.setInterval(tick, 5 * 60 * 1000);
    const vis = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", vis);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, []);

  const players = useMemo(() => mergePlayers(rawPlayers, league), [rawPlayers, league]);
  // Caras únicas dentro de la plantilla (se registra antes de pintar a los hijos)
  useMemo(() => registerSquadFaces(players), [players]);

  /** Efectos agregados del cuerpo técnico (FASE 7) */
  const staffEffects = useMemo(() => computeStaffEffects(staff), [staff]);
  const coachLevel = staffEffects.coachLevel;

  /** Preferencias de avisos del manager (FASE 13) */
  const notifPrefs = useMemo<NotifPrefs>(
    () => ({ ...DEFAULT_PREFS, ...((profile as ExtendedProfile | null)?.notifPrefs ?? {}) }),
    [profile]
  );

  /** Logros calculados en vivo (FASE 9) */
  const achievements = useMemo<Achievement[]>(() => {
    if (!club || !fame) return [];
    const position = league ? sortedTable(league).findIndex((r) => r.clubId === club.id) + 1 : 0;
    return evaluateAchievements({
      club, players, league, national, fame, leaguePosition: position, matchesPlayed: matches.length,
    });
  }, [club, players, league, national, fame, matches.length]);

  /** Progresión del manager y centro de notificaciones (FASE 13) */
  const managerStats = useMemo<ManagerStats>(
    () => computeManagerStats({
      club, league, fame, history: seasonHistory, market, academy,
      achievementsUnlocked: achievements.filter((a) => a.progress >= 1).length,
    }),
    [club, league, fame, seasonHistory, market, academy, achievements]
  );

  /** Química y preocupaciones del vestuario (FASE 15) */
  const chemistry = useMemo<ChemistryReport>(() => analyseChemistry(players), [players]);
  const concerns = useMemo<Concern[]>(
    () => (club ? detectConcerns(players, club) : []),
    [players, club]
  );

  // Revisa desafíos nuevos cada minuto (y si algún rival ya abrió el partido)
  useEffect(() => {
    if (!user) return;
    const t = window.setInterval(() => {
      Promise.all([
        backend.getChallengesFor(user.uid).catch(() => null),
        backend.getChallengesFrom(user.uid).catch(() => null),
      ]).then(async ([ci, co]) => {
        if (ci) {
          setChallengesIn(ci);
          const open: string[] = [];
          for (const c of ci.filter((x) => x.status === "aceptada")) {
            const s = await backend.getLiveSession(c.id).catch(() => null);
            if (s && s.status !== "finished") open.push(c.id);
          }
          setOpenSessions(open);
        }
        if (co) setChallengesOut(co);
      });
    }, 25000);
    return () => window.clearInterval(t);
  }, [user]);

  // Mi puntaje ELO de amistosos
  useEffect(() => {
    if (!user) { setMyRating(null); return; }
    backend.getFriendlyRating(user.uid).then((r) => setMyRating(r)).catch(() => {});
  }, [user]);

  // Sincronización del partido en vivo entre dos managers
  useEffect(() => {
    if (!pvpId) { chatLen.current = 0; setPvpChat([]); setPvpBreakUntil(0); setPvpStale(false); try { localStorage.removeItem("fm.pvpRef"); } catch { /* sin storage */ } return; }
    try {
      const r0 = pvp.current;
      if (r0) localStorage.setItem("fm.pvpRef", JSON.stringify({ id: r0.id, role: r0.role, mySide: r0.mySide, challengeId: r0.challengeId, breakDone: !!r0.breakDone }));
    } catch { /* sin storage */ }
    let busy = false;
    const tick = async () => {
      const p = pvp.current;
      if (!p || busy) return;
      busy = true;
      try {
        const sess = await backend.getLiveSession(p.id).catch(() => null);
        if (!sess) return;
        if (p.role === "guest") setPvpStale(sess.status !== "finished" && Date.now() - (sess.updatedAt ?? Date.now()) > 60000);
        if ((sess.chat?.length ?? 0) !== chatLen.current) { chatLen.current = sess.chat?.length ?? 0; setPvpChat(sess.chat ?? []); }
        if (p.role === "guest") setPvpBreakUntil((prev) => ((sess.breakUntil ?? 0) !== prev ? (sess.breakUntil ?? 0) : prev));
        let changed = false;
        const known = new Set(p.actions.map((a) => a.id));
        for (const a of sess.actions ?? []) {
          if (!known.has(a.id)) { p.actions.push(a); known.add(a.id); changed = true; }
        }
        if (p.role === "host") {
          if (!p.fresh) {
            if (!sess.guestTeam) return;
            p.fresh = pvpFresh(sess, p.mySide);
            p.fresh.challengeId = p.challengeId;
            p.minute = 0;
            setPvpWaiting(null);
            changed = true;
          }
        } else if (p.fresh) {
          if (sess.minute !== p.minute) { p.minute = sess.minute; changed = true; }
        }
        if (changed && p.fresh) setLiveMatch(replayLive(p.fresh, p.actions, p.minute));
      } finally {
        busy = false;
      }
    };
    const t = window.setInterval(tick, 1500);
    tick();
    return () => window.clearInterval(t);
  }, [pvpId]);

  const notifications = useMemo<Notification[]>(
    () => buildNotifications({
      club, players, league, market, academy, draft, staffMarket, national, competitions,
      offersPending: offersIn.filter((o) => o.status === "pendiente").length,
      challengesPending: challengesIn.filter((c) => c.status === "pendiente").length,
      challengesReady: challengesOut.filter((c) => c.status === "aceptada").length,
      sessionsOpen: openSessions.length,
      news, prefs: notifPrefs,
    }),
    [club, players, league, market, academy, draft, staffMarket, national, competitions, offersIn, challengesIn, challengesOut, openSessions, news, notifPrefs]
  );

  // Reconexión: al abrir la app se retoma el partido en vivo que quedó a medias
  useEffect(() => {
    if (!user || !club || liveMatch || pvp.current) return;
    let cancelled = false;
    (async () => {
      try {
        const rawPvp = localStorage.getItem("fm.pvpRef");
        if (rawPvp) {
          const ref = JSON.parse(rawPvp) as { id: string; role: "host" | "guest"; mySide: "home" | "away"; challengeId?: string; breakDone?: boolean };
          const sess = await backend.getLiveSession(ref.id).catch(() => null);
          if (cancelled) return;
          if (!sess || sess.status === "finished" || !sess.guestTeam) {
            localStorage.removeItem("fm.pvpRef");
          } else {
            const fresh = pvpFresh(sess, ref.mySide);
            if (ref.challengeId) fresh.challengeId = ref.challengeId;
            const actions = [...(sess.actions ?? [])];
            pvp.current = { id: ref.id, role: ref.role, mySide: ref.mySide, fresh, actions, minute: sess.minute, seq: 0, challengeId: ref.challengeId, breakDone: ref.breakDone || sess.minute >= 45 };
            setLiveMatch(replayLive(fresh, actions, sess.minute));
            setPvpId(ref.id);
            return;
          }
        }
        const rawSolo = localStorage.getItem(`fm.liveSolo:${user.uid}`);
        if (rawSolo && !cancelled) {
          const st = JSON.parse(rawSolo) as LiveMatchState;
          if (st && !st.finished && st.id) setLiveMatch(st);
        }
      } catch { /* sin storage o datos dañados */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, club?.id]);

  // Guarda el partido en solitario para poder retomarlo
  useEffect(() => {
    if (!user) return;
    const key = `fm.liveSolo:${user.uid}`;
    try {
      if (liveMatch && !liveMatch.humanSides && !liveMatch.finished) localStorage.setItem(key, JSON.stringify(liveMatch));
      else if (!liveMatch || liveMatch.finished) localStorage.removeItem(key);
    } catch { /* sin storage */ }
  }, [liveMatch, user]);

  /** Aplica a la liga personal la condición (forma, lesiones, sanciones) y estadísticas de un partido oficial */
  function applyMatchEffectsToLeague(match: MatchResult, countStats: boolean) {
    if (!league) return;
    const next: LeagueState = JSON.parse(JSON.stringify(league));
    applyMatchToLeague(next, match, { countStats });
    next.updatedAt = Date.now();
    setLeague(next);
    backend.saveLeague(next).catch((e) => console.warn("saveLeague (efectos del partido)", e));
  }

  const value = useMemo<GameState>(
    () => ({
      ready, user, profile, club, players, staff, news, rankings, league, matches, lastMatch,
      loadingClub, simulating, error,
      mode: backend.mode,

      async signIn(email, password) {
        const u = await backend.signIn(email, password);
        loadedFor.current = u.uid;
        setUser(u);
        await loadEverything(u);
      },
      async signUp(email, password, managerName) {
        const u = await backend.signUp(email, password, managerName);
        loadedFor.current = u.uid;
        setUser(u);
        await loadEverything(u);
      },
      async logout() {
        await backend.signOutUser();
        setUser(null); setProfile(null); setClub(null); setRawPlayers([]);
        setStaff([]); setNews([]); setLeague(null); setMatches([]); setLastMatch(null);
      },
      async createClub(input) {
        if (!user || !profile) throw new Error("Sesión no iniciada");
        setLoadingClub(true);
        try {
          const res = await backend.createClub({ ...input, ownerUid: user.uid, managerName: profile.managerName });
          const sorted = res.players.sort((a, b) => b.overall - a.overall);
          setClub(res.club);
          setRawPlayers(sorted);
          const [st, nw] = await Promise.all([backend.getStaff(res.club.id), backend.getNews(res.club.id)]);
          setStaff(st);
          setNews(nw);
          const lg = createLeague(res.club, sorted);
          await backend.saveLeague(lg);
          setLeague(lg);
          const wid = worldLeagueId(res.club.country, res.club.division);
          let wl = await backend.getWorldLeague(wid);
          if (!wl) wl = createWorldLeague(res.club.country, res.club.division, squadStrength(sorted));
          const joined = joinWorldLeague(wl, res.club, squadStrength(sorted), user.uid);
          if (!joined.error) {
            wl = joined.league;
            await backend.saveWorldLeague(wl);
            setWorld(wl);
            const item: NewsItem = {
              id: uid("news"), clubId: res.club.id, date: gameNow().toISOString(), category: "club",
              title: "¡Bienvenido a la Liga Mundial!",
              body: `Tu club ya está inscrito en la Liga Mundial · División ${res.club.division}.`,
              read: false,
            };
            setNews((prev) => [item, ...prev]);
            backend.addNews(res.club.id, item).catch(() => {});
          } else {
            setWorld(wl);
          }
          setProfile({ ...profile, clubId: res.club.id, country: input.country });
        } finally {
          setLoadingClub(false);
        }
      },
      async refresh() {
        if (user) await loadEverything(user);
      },
      async saveTactics(t) {
        if (!club) return;
        setClub({ ...club, tactics: t });
        await backend.saveTactics(club.id, t);
      },
      async claimWelcome(id) {
        if (!club) return { error: "Sin club", reward: 0 };
        const res = claimWelcomeStep(club, id);
        if (res.error) return { error: res.error, reward: 0 };
        setClub(res.club);
        await backend.saveClub(res.club).catch(() => {});
        return { error: null, reward: res.reward };
      },
      async dismissWelcome() {
        if (!club) return;
        const next = { ...club, welcome: { claimed: club.welcome?.claimed ?? [], dismissed: true } };
        setClub(next);
        await backend.saveClub(next).catch(() => {});
      },
      async saveTacticRules(rules) {
        if (!club) return;
        const next = { ...club, rules };
        setClub(next);
        await backend.saveClub(next);
      },
      async saveAbsentPlan(plan) {
        if (!club) return;
        const next = { ...club, absentPlan: plan };
        setClub(next);
        await backend.saveClub(next);
      },
      async saveTraining(t) {
        if (!club) return;
        setClub({ ...club, training: t });
        await backend.saveTraining(club.id, t);
      },
      async startPreseason(kind) {
        if (!club) return "Sin club";
        if (!preseasonOpen(gameNow())) return "La pretemporada solo se puede hacer en julio y agosto.";
        const seasonId = club.seasonId;
        if (club.training.preseasonSeason === seasonId) return "Ya hiciste la pretemporada de esta temporada.";
        const cost = preseasonCost(club.finances.weeklyIncome, club.finances.weeklyExpense);
        if (club.finances.balance < cost) return "Saldo insuficiente para el campo de pretemporada.";
        const res = runPreseason({
          players: rawPlayers, kind, trainingLevel: club.facilities.trainingGround?.level ?? 1,
          staffBonus: staffEffects.trainingBonus, medicalLevel: club.facilities.medical?.level ?? 1,
          seedKey: `${club.id}:${seasonId}`,
        });
        const label = kind === "fisico" ? "físico" : kind === "tactico" ? "táctico" : kind === "tecnico" ? "técnico" : "de cohesión";
        const nextClub: Club = JSON.parse(JSON.stringify(club));
        nextClub.finances.balance -= cost;
        nextClub.finances.ledger = [{ date: gameNow().toISOString(), concept: `Campo de pretemporada ${label}`, amount: cost, type: "out" as const }, ...nextClub.finances.ledger].slice(0, 40);
        nextClub.training = { ...nextClub.training, preseasonSeason: seasonId };
        nextClub.updatedAt = Date.now();
        const changed = res.players.filter((p, i) => p !== rawPlayers[i]);
        setRawPlayers(res.players.slice().sort((a, b) => b.overall - a.overall));
        if (changed.length) backend.savePlayersBatch(changed).catch(() => {});
        if (league) {
          const next: LeagueState = JSON.parse(JSON.stringify(league));
          for (const [id, d] of Object.entries(res.deltas)) {
            const cur = next.conditions[id] ?? { form: 55, morale: 60, fitness: 90 };
            next.conditions[id] = { ...cur, fitness: Math.min(100, Math.round(cur.fitness + d.fitness)), form: Math.min(100, cur.form + d.form), morale: Math.min(100, cur.morale + d.morale) };
          }
          for (const inj of res.injuries) {
            const cur = next.conditions[inj.playerId];
            if (cur && !cur.injuryDays) next.conditions[inj.playerId] = { ...cur, injuryDays: inj.days, injuryName: "Lesión de pretemporada" };
          }
          next.updatedAt = Date.now();
          setLeague(next);
          backend.saveLeague(next).catch(() => {});
        }
        setClub(nextClub);
        await backend.saveClub(nextClub);
        await backend.saveTraining(nextClub.id, nextClub.training).catch(() => {});
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "club",
          title: `Campo de pretemporada ${label}: ${res.gains.length} mejoras`,
          body: `El plantel trabajó tres semanas lejos de casa. Coste: ${Math.round(cost).toLocaleString("es-ES")} €.${res.injuries.length ? ` Lesionados: ${res.injuries.map((i) => i.name).join(", ")}.` : " Sin lesiones."}`,
          read: false,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return null;
      },

      async setPlayerTraining(playerId, focus, role) {
        if (!club) return;
        setRawPlayers((prev) =>
          prev.map((p) =>
            p.id === playerId
              ? { ...p, trainingFocus: focus as Player["trainingFocus"], squadRole: role as Player["squadRole"] }
              : p
          )
        );
        await backend.setPlayerTraining(club.id, playerId, focus, role);
      },
      async markNewsRead(id) {
        if (!club) return;
        setNews((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
        await backend.markNewsRead(club.id, id).catch(() => {});
      },

      /* ------------------------- FASE 2 ------------------------- */
      async playMatch() {
        if (!club || !league) return null;
        setSimulating(true);
        try {
          const res = playNextRound({ league, club, players, coachLevel });
          if (!res) return null;
          setLeague(res.league);
          setLastMatch(res.match);
          setMatches((prev) => [res.match, ...prev].slice(0, 30));
          await backend.saveLeague(res.league);
          await backend.saveMatch(club.id, res.match).catch(() => {});

          const us = res.match.userSide === "home" ? res.match.home : res.match.away;
          const them = res.match.userSide === "home" ? res.match.away : res.match.home;
          const verdict = us.goals > them.goals ? "Victoria" : us.goals === them.goals ? "Empate" : "Derrota";
          const outcome = us.goals > them.goals ? "win" : us.goals === them.goals ? "draw" : "loss";
          const rival = res.league.clubs.find((c) => c.id === them.clubId);

          /* FASE 3 — efectos económicos y sociales del partido */
          const isDerby = !!derbyId && them.clubId === derbyId;
          let updated = applyResultEffects(club, outcome as "win" | "draw" | "loss", rival?.rating ?? 55, isDerby);
          let gate = null;
          if (res.match.userSide === "home") {
            gate = matchdayIncome(updated, { rivalRating: (rival?.rating ?? 55) + (isDerby ? DERBY_GATE_BONUS : 0), seed: res.match.id });
            updated = applyMatchdayIncome(updated, gate, them.name);
          }
          updated = applyGoals(updated, outcome as "win" | "draw" | "loss", us.goals, them.goals, isDerby, res.match.date);

          /* FASE 9 — fama de los jugadores, récords y logros */
          const deltas = fameFromMatch(res.match, rawPlayers, club.reputation, rival?.rating ?? 55);
          if (deltas.length) {
            const famed = applyFameDeltas(rawPlayers, deltas);
            setRawPlayers(famed);
            backend.savePlayersBatch(famed.filter((p) => deltas.some((d) => d.playerId === p.id))).catch(() => {});
            updated = refreshFavourites(updated, famed);
          }
          setClub(updated);
          backend.saveClub(updated).catch(() => {});

          if (fame) {
            const position = sortedTable(res.league).findIndex((r) => r.clubId === club.id) + 1;
            let nextFame = updateRecords(fame, res.match, updated, gate?.attendance ?? 0, position);
            nextFame = { ...nextFame, legends: computeLegends(rawPlayers, res.league, national) };
            const achs = evaluateAchievements({
              club: updated, players: rawPlayers, league: res.league, national, fame: nextFame,
              leaguePosition: position, matchesPlayed: matches.length + 1,
            });
            const synced = syncAchievements(nextFame, achs);
            setFame(synced.fame);
            backend.saveFame(synced.fame).catch(() => {});
            for (const a of synced.newly) {
              const achNews: NewsItem = {
                id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "club",
                title: `${a.icon} Logro desbloqueado: ${a.label}`,
                body: `${a.desc} Categoría ${a.tier}.`,
                read: false, important: a.tier === "oro" || a.tier === "leyenda",
              };
              setNews((prev) => [achNews, ...prev]);
              backend.addNews(club.id, achNews).catch(() => {});
            }
          }

          const item: NewsItem = {
            id: uid("news"),
            clubId: club.id,
            date: res.match.date,
            category: "partido",
            title: `${verdict} ${us.goals}-${them.goals} frente al ${them.name}`,
            body:
              `${res.match.competition}. MVP: ${res.match.motm?.name ?? "—"} (${res.match.motm?.rating ?? "-"}). ` +
              `Posesión ${res.match.home.stats.possession}%-${res.match.away.stats.possession}%, remates ${res.match.home.stats.shots}-${res.match.away.stats.shots}.` +
              (gate
                ? ` Taquilla: ${gate.attendance.toLocaleString("es-ES")} espectadores (${gate.occupancy}% de aforo) y ${Math.round(gate.total).toLocaleString("es-ES")} € de ingresos.`
                : ""),
            read: false,
            important: verdict === "Victoria",
          };
          setNews((prev) => [item, ...prev]);
          backend.addNews(club.id, item).catch(() => {});
          postPress(res.match);
          return res.match;
        } finally {
          setSimulating(false);
        }
      },

      async playFriendlyMatch(opts) {
        if (!club || !league) return null;
        setSimulating(true);
        try {
          const res = simFriendly({ league, club, players, coachLevel, ...opts });
          if (!res) return null;
          setLeague(res.league);
          setLastMatch(res.match);
          setMatches((prev) => [res.match, ...prev].slice(0, 30));
          await backend.saveLeague(res.league).catch((e) => console.warn("saveLeague (amistoso)", e));
          await backend.saveMatch(club.id, res.match).catch(() => {});
          return res.match;
        } finally {
          setSimulating(false);
        }
      },

      /* ------------------------- FASE 3 ------------------------- */
      async upgradeFacility(key) {
        if (!club) return "Sin club";
        const { club: updated, error } = startFacilityUpgrade(club, key);
        if (error) return error;
        setClub(updated);
        await backend.saveClub(updated);
        const work = updated.facilities[key]?.upgrading;
        if (work) {
          const item: NewsItem = {
            id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "club",
            title: `Comienzan las obras: ${key} nivel ${work.toLevel}`,
            body: `El club invierte ${Math.round(work.cost).toLocaleString("es-ES")} € en la ampliación. Las obras terminarán según el calendario previsto.`,
            read: false,
          };
          setNews((prev) => [item, ...prev]);
          backend.addNews(club.id, item).catch(() => {});
        }
        return null;
      },

      async setMemberFee(fee) {
        if (!club) return;
        const updated = { ...club, memberFee: fee, updatedAt: Date.now() };
        setClub(updated);
        await backend.saveClub(updated);
      },

      async setMentor(youngId, mentorId) {
        if (!club) return "Sin club";
        const map = { ...(club.mentors ?? {}) };
        if (!mentorId) delete map[youngId];
        else {
          if (Object.keys(map).filter((k) => k !== youngId).length >= 3) return "Máximo 3 tutorías a la vez.";
          if (Object.values(map).filter((m) => m === mentorId).length >= 1 && map[youngId] !== mentorId) return "Ese veterano ya tutela a otro jugador.";
          map[youngId] = mentorId;
        }
        const updated = { ...club, mentors: map, updatedAt: Date.now() };
        setClub(updated);
        await backend.saveClub(updated);
        return null;
      },

      async toggleFavorite(p, price) {
        if (!club) return;
        const cur = club.favorites ?? [];
        const next = cur.some((x) => x.id === p.id)
          ? cur.filter((x) => x.id !== p.id)
          : [...cur, { id: p.id, name: p.name, overall: p.overall, potential: p.potential, age: p.age, position: p.position, nationality: p.nationality, price, savedAt: gameNow().toISOString() }].slice(-30);
        const updated = { ...club, favorites: next, updatedAt: Date.now() };
        setClub(updated);
        await backend.saveClub(updated);
      },

      async setShirtNumber(playerId, n) {
        if (!club) return "Sin club";
        const nums = { ...(club.numbers ?? {}) };
        if (n === null) delete nums[playerId];
        else {
          if (n < 1 || n > 99) return "El dorsal va del 1 al 99.";
          if ((club.retiredNumbers ?? []).some((r) => r.number === n)) return `El ${n} está retirado en honor de una leyenda.`;
          if (Object.entries(nums).some(([id, v]) => v === n && id !== playerId)) return `El ${n} ya lo usa otro jugador.`;
          nums[playerId] = n;
        }
        const updated = { ...club, numbers: nums, updatedAt: Date.now() };
        setClub(updated);
        await backend.saveClub(updated);
        return null;
      },

      async retireShirtNumber(playerId) {
        if (!club) return "Sin club";
        const p = rawPlayers.find((x) => x.id === playerId);
        const n = club.numbers?.[playerId];
        if (!p || !n) return "Primero asígnale un dorsal.";
        if (p.careerTotals.apps < 30) return "Solo se retira el número a quien lleva 30 partidos o más.";
        const nums = { ...(club.numbers ?? {}) };
        delete nums[playerId];
        const updated = { ...club, numbers: nums, retiredNumbers: [...(club.retiredNumbers ?? []), { number: n, name: p.name }], updatedAt: Date.now() };
        setClub(updated);
        await backend.saveClub(updated);
        return null;
      },

      async answerRivalPress(fixtureId, choice) {
        if (!club) return "Sin club";
        if (club.pressReply?.fixtureId === fixtureId) return "Ya respondiste antes de este partido.";
        const roll = new Rng(`press:${fixtureId}:${choice}`).float(0, 1);
        let d = 0, text = "";
        if (choice === "humilde") { d = 3; text = "Tu respuesta humilde cae bien: el vestuario se concentra (+3 de moral)."; }
        else if (choice === "responder") {
          if (roll < 0.7) { d = 6; text = "¡Le respondes con clase y el vestuario se motiva! (+6 de moral)"; }
          else { d = -4; text = "La respuesta suena arrogante y el vestuario se pone nervioso (-4 de moral)."; }
        } else { d = 0; text = "Decides no entrar en el juego. Sin cambios."; }
        if (d !== 0) setRawPlayers((prev) => prev.map((p) => ({ ...p, morale: Math.max(5, Math.min(99, p.morale + d)) })));
        const updated = { ...club, pressReply: { fixtureId, choice, text }, updatedAt: Date.now() };
        setClub(updated);
        await backend.saveClub(updated);
        return text;
      },

      async setChant(key) {
        if (!club) return;
        const updated = { ...club, chant: key, updatedAt: Date.now() };
        setClub(updated);
        await backend.saveClub(updated);
      },

      async penaltyPractice(playerId, scored) {
        if (!club) return "Sin club";
        const today = new Date().toISOString().slice(0, 10);
        if (club.penaltyDay === today) return "Hoy ya cobraste la mejora de penales; vuelve mañana.";
        const base = rawPlayers.find((p) => p.id === playerId);
        if (!base) return "Jugador no encontrado.";
        if (scored < 4) return "Mete al menos 4 de 5 para que mejore.";
        const upd: Player = { ...base, attributes: { ...base.attributes, setPieces: Math.min(95, base.attributes.setPieces + 1), composure: Math.min(95, base.attributes.composure + (scored === 5 ? 1 : 0)) } };
        const c2 = { ...club, penaltyDay: today, updatedAt: Date.now() };
        setRawPlayers((prev) => prev.map((p) => (p.id === playerId ? upd : p)));
        setClub(c2);
        await Promise.all([backend.savePlayer(upd), backend.saveClub(c2)]);
        return null;
      },

      async setAwayKit(colors) {
        if (!club) return;
        const updated = { ...club, awayColors: colors, updatedAt: Date.now() };
        setClub(updated);
        await backend.saveClub(updated);
      },

      async setStadiumLook(look) {
        if (!club) return;
        const name = look.name !== undefined ? look.name.trim().slice(0, 30) || club.stadium.name : club.stadium.name;
        const nickname = look.nickname !== undefined ? look.nickname.trim().slice(0, 20) : club.stadium.nickname;
        const updated = { ...club, stadium: { ...club.stadium, name, nickname, standColor: look.standColor ?? club.stadium.standColor } };
        setClub(updated);
        await backend.saveClub(updated);
      },

      async setTicketPrice(price) {
        if (!club) return;
        const updated = applyTicketPrice(club, price);
        setClub(updated);
        await backend.saveClub(updated);
      },

      async signSponsor(offer) {
        if (!club) return;
        const updated = applySponsor(club, offer);
        setClub(updated);
        await backend.saveClub(updated);
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "finanzas",
          title: `Nuevo patrocinador principal: ${offer.name}`,
          body: `Acuerdo por ${offer.years} temporada(s) con ${Math.round(offer.weekly).toLocaleString("es-ES")} € semanales y una prima de firma de ${Math.round(offer.signingBonus).toLocaleString("es-ES")} €. Condición: ${offer.requirement.toLowerCase()}.`,
          read: false, important: true,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
      },

      async requestBudget() {
        if (!club) return 0;
        const { club: updated, amount } = grantBudget(club);
        setClub(updated);
        await backend.saveClub(updated);
        return amount;
      },

      /* ------------------------- FASE 4 ------------------------- */
      market,

      async bid(listingId, offer) {
        if (!club || !market) return null;
        const res = submitBid(market, club, listingId, offer);
        setMarket(res.market);
        await backend.saveMarket(res.market).catch(() => {});
        return res;
      },

      async refreshMissions() {
        if (!club) return;
        const { missions, changed } = ensureMissions(club);
        if (!changed) return;
        const next = { ...club, missions, updatedAt: Date.now() };
        setClub(next);
        await backend.saveClub(next).catch(() => {});
      },

      async refreshChallenge() {
        if (!club) return;
        const { challenge, changed } = ensureChallenge(club);
        if (!changed) return;
        const next = { ...club, challenge, updatedAt: Date.now() };
        setClub(next);
        await backend.saveClub(next).catch(() => {});
      },

      async claimWeeklyChallenge() {
        if (!club) return { error: "Sin club", reward: 0 };
        const res = claimChallenge(club);
        if (res.error) return { error: res.error, reward: 0 };
        setClub(res.club);
        await backend.saveClub(res.club).catch(() => {});
        return { error: null, reward: res.reward };
      },

      async claimDailyMission(id) {
        if (!club) return { error: "Sin club", reward: 0, bonus: 0 };
        const res = claimMission(club, market, id);
        if (res.error) return { error: res.error, reward: 0, bonus: 0 };
        setClub(res.club);
        await backend.saveClub(res.club).catch(() => {});
        return { error: null, reward: res.reward, bonus: res.bonus };
      },

      async challengeManagerByUid(targetUid) {
        if (!club || !user) return "Sin sesión";
        if (targetUid === user.uid) return "No puedes desafiarte a ti mismo.";
        const rival = await backend.getClubByOwner(targetUid).catch(() => null);
        if (!rival) return "No se encontró el club de ese manager.";
        if (challengesOut.some((c) => c.toClubId === rival.id && c.status === "pendiente")) {
          return "Ya le enviaste un desafío a ese manager; espera su respuesta.";
        }
        const ch = buildChallenge({
          fromClub: club, fromUid: user.uid, toClubId: rival.id,
          toClubName: rival.name, toUid: targetUid, fromHome: true,
        });
        await backend.sendChallenge(ch);
        setChallengesOut((prev) => [ch, ...prev]);
        return null;
      },

      async buyLoanOption(playerId) {
        if (!club || !market) return "Sin club";
        const res = exerciseBuyOption(market, club, rawPlayers, playerId);
        if (res.error || !res.player) return res.error ?? "No se pudo ejercer la opción.";
        setMarket(res.market);
        setClub(res.club);
        setRawPlayers((prev) => prev.map((p) => (p.id === playerId ? res.player! : p)));
        await Promise.all([backend.savePlayer(res.player), backend.saveClub(res.club), backend.saveMarket(res.market)]);
        return null;
      },

      async signPlayer(listingId, viaClause) {
        if (!club || !market) return "Sin club";
        {
          const lst = market.listings.find((l) => l.id === listingId);
          if (lst) {
            const fresh = await dropTakenListings(market, club.country);
            if (!fresh.listings.some((l) => l.id === listingId)) {
              setMarket(fresh);
              return "Otro manager ya fichó a este jugador. Se ha retirado del mercado.";
            }
          }
        }
        const signedPid = market.listings.find((l) => l.id === listingId)?.player.id;
        const res = viaClause
          ? payReleaseClause(market, club, rawPlayers.length, listingId)
          : completeSigning(market, club, rawPlayers.length, listingId);
        if (res.error || !res.player) return res.error ?? "No se pudo completar el fichaje.";
        setMarket(res.market);
        setClub(res.club);
        setRawPlayers((prev) => [...prev, res.player!].sort((a, b) => b.overall - a.overall));
        await Promise.all([
          backend.addPlayer(res.player),
          backend.saveClub(res.club),
          backend.saveMarket(res.market),
        ]);
        if (signedPid) backend.markPlayerTaken(takenScope(market, club.country, signedPid), club.country, signedPid).catch(() => {});
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "mercado",
          title: `Fichaje cerrado: ${res.player.name}`,
          body: `${res.player.name} (${res.player.age} años, ${res.player.position}, nivel ${res.player.overall}) llega procedente del ${res.record?.otherClub}. Operación: ${res.record?.amount ? `${Math.round(res.record.amount).toLocaleString("es-ES")} €` : "libre"}. Ficha: ${Math.round(res.player.contract.wage).toLocaleString("es-ES")} €/semana.`,
          read: false, important: true,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return null;
      },

      async swapPlayer(listingId, ownPlayerId) {
        if (!club || !market) return "Sin club";
        const listing = market.listings.find((l) => l.id === listingId);
        const own = rawPlayers.find((p) => p.id === ownPlayerId);
        if (!listing || !own) return "La operación ya no es posible.";
        {
          const fresh = await dropTakenListings(market, club.country);
          if (!fresh.listings.some((l) => l.id === listingId)) {
            setMarket(fresh);
            return "Otro manager ya fichó a este jugador. Se ha retirado del mercado.";
          }
        }
        if (listing.kind !== "transfer") return "El trueque solo vale para traspasos.";
        if (rawPlayers.length <= 16) return "Plantilla demasiado corta para entregar a un jugador.";
        const credit = Math.round(own.value * 0.85);
        const ask = listing.askingPrice;
        if (credit < ask * 0.5) return `${own.name} vale poco para este club (te darían ${Math.round(credit).toLocaleString("es-ES")} €). Prueba con un jugador de más valor.`;
        const cash = Math.max(0, ask - credit);
        const agreed = {
          ...market,
          negotiations: {
            ...market.negotiations,
            [listingId]: { listingId, playerId: listing.player.id, rounds: 1, lastBid: cash, lastWage: listing.wageDemand, counterPrice: null, status: "agreed" as const, message: "Trueque", updatedAt: Date.now() },
          },
        };
        const res = completeSigning(agreed, club, rawPlayers.length - 1, listingId);
        if (res.error || !res.player) return res.error ?? "No se pudo completar el trueque.";
        const clubAfter = { ...res.club, finances: { ...res.club.finances, ledger: [
          { date: gameNow().toISOString(), concept: `Trueque: ${own.name} → ${listing.sellerName}`, amount: 0, type: "in" as const },
          ...res.club.finances.ledger,
        ].slice(0, 40) } };
        setMarket(res.market);
        setClub(clubAfter);
        setRawPlayers((prev) => [...prev.filter((p) => p.id !== ownPlayerId), res.player!].sort((a, b) => b.overall - a.overall));
        backend.removePlayer(ownPlayerId).catch(() => {});
        await Promise.all([backend.addPlayer(res.player), backend.saveClub(clubAfter), backend.saveMarket(res.market)]);
        backend.markPlayerTaken(takenScope(market, club.country, listing.player.id), club.country, listing.player.id).catch(() => {});
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "mercado",
          title: `Trueque cerrado: ${own.name} por ${res.player.name}`,
          body: `El ${listing.sellerName} se queda con ${own.name}${cash > 0 ? ` y recibe ${Math.round(cash).toLocaleString("es-ES")} € más` : ""}. ${res.player.name} ya es de tu club.`,
          read: false, important: true,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return null;
      },

      async releasePlayer(playerId, mode) {
        if (!club || !market) return "Sin club";
        const p = rawPlayers.find((x) => x.id === playerId);
        if (!p) return "Jugador no encontrado.";
        if (rawPlayers.length <= 16) return "La plantilla no puede bajar de 16 jugadores.";
        const now = gameNow();
        const weeksLeft = Math.max(0, (Date.parse(p.contract.expires) - now.getTime()) / (7 * 86400000));
        const amount = mode === "sellnow"
          ? Math.round((p.value * 0.6) / 1000) * 1000
          : Math.round((p.contract.wage * weeksLeft * 0.4) / 1000) * 1000;
        if (mode === "rescind" && club.finances.balance < amount) return "No hay saldo para pagar la indemnización.";
        const c: Club = JSON.parse(JSON.stringify(club));
        c.finances.balance += mode === "sellnow" ? amount : -amount;
        c.squadSize = Math.max(0, rawPlayers.length - 1);
        c.finances.ledger = [
          { date: now.toISOString(), concept: mode === "sellnow" ? `Venta inmediata: ${p.name}` : `Rescisión de contrato: ${p.name}`, amount, type: (mode === "sellnow" ? "in" : "out") as "in" | "out" },
          ...c.finances.ledger,
        ].slice(0, 40);
        // Quitarlo de la alineación y del banquillo
        let tacticsChanged = false;
        if (c.tactics) {
          const lineup = { ...c.tactics.lineup };
          for (const k of Object.keys(lineup)) if (lineup[k] === playerId) { lineup[k] = null; tacticsChanged = true; }
          const bench = (c.tactics.bench ?? []).filter((id) => id !== playerId);
          if (bench.length !== (c.tactics.bench ?? []).length) tacticsChanged = true;
          c.tactics = { ...c.tactics, lineup, bench };
        }
        const mk = mkUnlist(market, playerId);
        setClub(c);
        setMarket(mk);
        setRawPlayers((prev) => prev.filter((x) => x.id !== playerId));
        await Promise.all([
          backend.removePlayer(playerId),
          backend.saveClub(c),
          backend.saveMarket(mk),
          tacticsChanged && c.tactics ? backend.saveTactics(c.id, c.tactics) : Promise.resolve(),
        ]).catch(() => {});
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: now.toISOString(), category: "mercado",
          title: mode === "sellnow" ? `${p.name} sale del club` : `Contrato rescindido: ${p.name}`,
          body: mode === "sellnow"
            ? `Venta inmediata de ${p.name} por ${amount.toLocaleString("es-ES")} €.`
            : `${p.name} queda libre. Indemnización pagada: ${amount.toLocaleString("es-ES")} €.`,
          read: false,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return null;
      },

      async listForSale(playerId, price) {
        if (!market) return;
        const next = mkListPlayer(market, playerId, price);
        setMarket(next);
        await backend.saveMarket(next).catch(() => {});
      },

      async unlist(playerId) {
        if (!market) return;
        const next = mkUnlist(market, playerId);
        setMarket(next);
        await backend.saveMarket(next).catch(() => {});
      },

      async toggleLoan(playerId) {
        if (!market) return;
        const next = mkToggleLoan(market, playerId);
        setMarket(next);
        await backend.saveMarket(next).catch(() => {});
      },

      async acceptOffer(offerId) {
        if (!club || !market) return "Sin club";
        const res = mkAcceptOffer(market, club, rawPlayers, offerId);
        if (res.error) return res.error;
        setMarket(res.market);
        setClub(res.club);
        if (res.soldPlayerId) {
          setRawPlayers((prev) => prev.filter((p) => p.id !== res.soldPlayerId));
          backend.removePlayer(res.soldPlayerId).catch(() => {});
        }
        await Promise.all([backend.saveClub(res.club), backend.saveMarket(res.market)]);
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "mercado",
          title: `${res.record?.type === "venta" ? "Venta" : "Cesión"} de ${res.record?.playerName}`,
          body: `Acuerdo con el ${res.record?.otherClub} por ${Math.round(res.record?.amount ?? 0).toLocaleString("es-ES")} €. El dinero ya está disponible en la caja del club.`,
          read: false,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return null;
      },

      async rejectOffer(offerId) {
        if (!market) return;
        const next = mkRejectOffer(market, offerId);
        setMarket(next);
        await backend.saveMarket(next).catch(() => {});
      },

      async renewContract(playerId, wage, years, agentFee) {
        if (!club || !market) return "Sin club";
        const base = rawPlayers.find((p) => p.id === playerId);
        if (!base) return "Jugador no encontrado.";
        const res = applyRenewal(market, club, base, wage, years);
        if (res.error) return res.error;
        if (agentFee && agentFee > 0) {
          if (club.finances.balance < agentFee + wage * 8) return "No tienes caja para pagar la comisión del agente.";
          const paid = { ...club, finances: { ...club.finances, balance: club.finances.balance - agentFee, ledger: [
            { date: gameNow().toISOString(), concept: `Comisión de agente: ${base.name}`, amount: agentFee, type: "out" as const },
            ...club.finances.ledger,
          ].slice(0, 40) }, updatedAt: Date.now() };
          setClub(paid);
          backend.saveClub(paid).catch(() => {});
        }
        setMarket(res.market);
        setRawPlayers((prev) => prev.map((p) => (p.id === playerId ? res.player : p)));
        await Promise.all([backend.savePlayer(res.player), backend.saveMarket(res.market)]);
        return null;
      },

      /* ---------------------- FASES 5 y 6 ---------------------- */
      academy,
      draft,

      async setAcademyPrefs(prefs) {
        if (!club || !academy) return;
        const next = ytSetPrefs(academy, club, prefs);
        setAcademy(next);
        await backend.saveAcademy(next).catch(() => {});
      },

      async promoteYouth(candidateId) {
        if (!club || !academy) return "Sin club";
        const res = promoteCandidate(academy, club, rawPlayers.length, candidateId, SQUAD_MAX);
        if (res.error || !res.player) return res.error ?? "No se pudo promocionar.";
        setAcademy(res.academy);
        setClub(res.club);
        setRawPlayers((prev) => [...prev, res.player!].sort((a, b) => b.overall - a.overall));
        await Promise.all([
          backend.addPlayer(res.player),
          backend.saveClub(res.club),
          backend.saveAcademy(res.academy),
        ]).catch(() => {});
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "academia",
          title: `${res.player.name} sube al primer equipo`,
          body: `El canterano de ${res.player.age} años (${res.player.position}) firma su primer contrato profesional. Nivel actual ${res.player.overall}, potencial estimado clase ${res.player.potentialClass}.`,
          read: false, important: true,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return null;
      },

      async enrollYouth(candidateId) {
        if (!academy) return "Sin academia";
        const res = enrollCandidate(academy, candidateId);
        if (res.error) return res.error;
        setAcademy(res.academy);
        await backend.saveAcademy(res.academy).catch(() => {});
        return null;
      },

      async promotePipelineYouth(entryId) {
        if (!club || !academy) return "Sin club";
        const res = promotePipeline(academy, club, rawPlayers.length, entryId, SQUAD_MAX);
        if (res.error || !res.player) return res.error ?? "No se pudo subir.";
        setAcademy(res.academy);
        setClub(res.club);
        setRawPlayers((prev) => [...prev, res.player!].sort((a, b) => b.overall - a.overall));
        await Promise.all([backend.addPlayer(res.player), backend.saveClub(res.club), backend.saveAcademy(res.academy)]).catch(() => {});
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "academia",
          title: `${res.player.name} sube desde la cantera`,
          body: `Tras pasar por Sub-17, Sub-20 y Reserva, el juvenil (${res.player.age} años, ${res.player.position}) debuta con el primer equipo. Nivel ${res.player.overall}.`,
          read: false, important: true,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return null;
      },

      async pickProspect(prospectId) {
        if (!draft || !club) return "Draft no disponible";
        const res = makeDraftPick(draft, club.id, prospectId);
        if (res.error) return res.error;
        setDraft(res.draft);
        await backend.saveWorldDraft(res.draft).catch(() => {});
        return null;
      },

      async unpickProspect(prospectId) {
        if (!draft || !club) return;
        const next = undoDraftPick(draft, club.id, prospectId);
        setDraft(next);
        await backend.saveWorldDraft(next).catch(() => {});
      },

      async finishDraft() {
        if (!club || !draft) return null;
        const closed = closeWorldDraft(draft);
        setDraft(closed);
        await backend.saveWorldDraft(closed).catch(() => {});
        const existingIds = new Set(rawPlayers.map((p) => p.id));
        const signed = claimDraftSignings(closed, club, existingIds, rawPlayers.length, SQUAD_MAX);
        if (signed.length) {
          setRawPlayers((prev) => [...prev, ...signed].sort((a, b) => b.overall - a.overall));
          await Promise.all(signed.map((p) => backend.addPlayer(p)));
        }
        await backend.saveClub(club).catch(() => {});
        const best = [...signed].sort((a, b) => b.potential - a.potential)[0];
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "draft",
          title: signed.length ? `Draft cerrado: ${signed.length} promesa(s) para la cantera` : "Draft cerrado sin incorporaciones",
          body: signed.length ? `Se han revelado los datos reales. Destaca ${best.name} (${best.age} años, ${best.position}) con potencial clase ${best.potentialClass}.` : "No se te asignó ningún jugador en este draft.",
          read: false, important: signed.length > 0,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return { signed: signed.length, lost: [] as string[] };
      },

      /* ------------------------- FASE 7 ------------------------- */
      staffMarket,
      staffEffects,

      async hireStaffMember(candidateId) {
        if (!club || !staffMarket) return "Sin club";
        const res = hireStaff(staffMarket, club, staff, candidateId);
        if (res.error || !res.member) return res.error ?? "No se pudo contratar.";
        setStaffMarket(res.state);
        setClub(res.club);
        setStaff((prev) => [...prev, res.member!]);
        await Promise.all([
          backend.addStaff(club.id, res.member),
          backend.saveClub(res.club),
          backend.saveStaffState(res.state),
        ]);
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "club",
          title: `${res.member.name}, nuevo ${res.member.role.toLowerCase()}`,
          body: `Llega al club con nivel ${res.member.level} y especialidad en ${res.member.specialities.join(", ")}. Ficha: ${Math.round(res.member.wage).toLocaleString("es-ES")} €/semana.`,
          read: false,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return null;
      },

      async fireStaffMember(staffId) {
        if (!club) return "Sin club";
        const member = staff.find((s) => s.id === staffId);
        if (!member) return "Técnico no encontrado.";
        const res = fireStaff(club, member, staff.length);
        if (res.error) return res.error;
        setClub(res.club);
        setStaff((prev) => prev.filter((s) => s.id !== staffId));
        await Promise.all([backend.saveClub(res.club), backend.removeStaff(staffId)]);
        return null;
      },

      async renewStaffMember(staffId, years) {
        if (!club) return;
        const member = staff.find((s) => s.id === staffId);
        if (!member) return;
        const updated = renewStaff(member, years);
        setStaff((prev) => prev.map((s) => (s.id === staffId ? updated : s)));
        await backend.saveStaffMember(club.id, updated).catch(() => {});
      },

      async enrollStaffCourse(staffId, courseKey) {
        if (!club || !staffMarket) return "Sin club";
        const member = staff.find((s) => s.id === staffId);
        if (!member) return "Técnico no encontrado.";
        const res = enrollCourse(staffMarket, club, member, courseKey);
        if (res.error) return res.error;
        setStaffMarket(res.state);
        setClub(res.club);
        await Promise.all([backend.saveStaffState(res.state), backend.saveClub(res.club)]);
        return null;
      },

      /* ------------------------- FASE 8 ------------------------- */
      national,

      async applyForNt(category, manifesto) {
        if (!national || !profile || !club) return "Sin datos";
        const res = applyAsCoach(national, category, profile, club, manifesto);
        if (res.error) return res.error;
        setNational(res.state);
        await backend.saveNational(res.state).catch(() => {});
        return null;
      },

      async voteNt(category, candidacyId) {
        if (!national || !user) return "Sin sesión";
        const res = castVote(national, category, user.uid, candidacyId);
        if (res.error) return res.error;
        setNational(res.state);
        await backend.saveNational(res.state).catch(() => {});
        return null;
      },

      async closeElection(category) {
        if (!national || !club) return null;
        const res = resolveElection(national, category);
        if (!res.winner) return null;
        setNational(res.state);
        await backend.saveNational(res.state).catch(() => {});
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "seleccion",
          title: res.userWon
            ? `¡Serás el seleccionador ${category}!`
            : `${res.winner.managerName} dirigirá la selección ${category}`,
          body: res.userWon
            ? `Has ganado la votación con ${res.winner.votes} votos. Tu mandato dura 120 días de juego: convoca jugadores y compite.`
            : `Ha ganado la votación con ${res.winner.votes} votos. Podrás presentarte de nuevo cuando termine su mandato.`,
          read: false, important: res.userWon,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return { winner: res.winner.managerName, userWon: res.userWon };
      },

      async toggleNtCallUp(category, playerId) {
        if (!national) return "Sin datos";
        const res = ntToggleCallUp(national, category, playerId);
        if (res.error) return res.error;
        setNational(res.state);
        await backend.saveNational(res.state).catch(() => {});
        return null;
      },

      async autoCallUp(category) {
        if (!national) return;
        const next = ntAutoCallUp(national, category, players);
        setNational(next);
        await backend.saveNational(next).catch(() => {});
      },

      async playNtMatch(category, competition) {
        if (!national || !club) return "Sin datos";
        const res = playInternational(national, category, players, competition);
        if (res.error || !res.match) return res.error ?? "No se pudo jugar.";
        setNational(res.state);
        await backend.saveNational(res.state).catch(() => {});
        const m = res.match;
        const ours = m.home ? m.homeGoals : m.awayGoals;
        const theirs = m.home ? m.awayGoals : m.homeGoals;
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: m.date, category: "seleccion",
          title: `${category} ${ours}-${theirs} ${m.rivalName} (${m.competition})`,
          body: m.scorers.length
            ? `Goles de ${m.scorers.join(", ")}. ${m.home ? "Partido en casa" : "Partido a domicilio"}.`
            : `Sin goles a favor. ${m.home ? "Partido en casa" : "Partido a domicilio"}.`,
          read: false,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return null;
      },

      /* ------------------------- FASE 9 ------------------------- */
      fame,
      achievements,

      /* ------------------------ FASE 10 ------------------------- */
      seasonHistory,
      integrity,
      lastSeasonSummary,
      dismissSeasonSummary() {
        setLastSeasonSummary(null);
      },
      runIntegrityCheck() {
        if (!club) return;
        const report = verifyState(club, rawPlayers);
        setIntegrity(report);
        if (!report.ok) {
          setClub(report.club);
          setRawPlayers(report.players);
          backend.saveClub(report.club).catch(() => {});
        }
      },

      /* ------------------------ FASE 11 ------------------------- */
      competitions,

      async playCup(kind) {
        if (!club || !competitions) return "Sin datos";
        const cup = competitions[kind];
        if (!cup) return "Competición no disponible.";
        setSimulating(true);
        try {
          const res = playCupRound({ cup, club, players, coachLevel });
          if (res.error || !res.match) return res.error ?? "No se pudo disputar.";

          const nextComp: CompetitionsState = { ...competitions, [kind]: res.cup, updatedAt: Date.now() };
          const updatedClub = applyCupOutcome(club, res.cup, res.prize, res.champion);
          setCompetitions(nextComp);
          setClub(updatedClub);
          setLastMatch(res.match);
          setMatches((prev) => [res.match!, ...prev].slice(0, 30));
          applyMatchEffectsToLeague(res.match, true);
          await Promise.all([
            backend.saveCompetitions(nextComp),
            backend.saveClub(updatedClub),
            backend.saveMatch(club.id, res.match).catch(() => {}),
          ]);

          const us = res.match.userSide === "home" ? res.match.home : res.match.away;
          const them = res.match.userSide === "home" ? res.match.away : res.match.home;
          const item: NewsItem = {
            id: uid("news"), clubId: club.id, date: res.match.date, category: "partido",
            title: res.champion
              ? `🏆 ¡CAMPEONES de la ${res.cup.name}!`
              : res.advanced
              ? `Pase de ronda en ${res.cup.name} (${us.goals}-${them.goals})`
              : `Eliminados de ${res.cup.name} (${us.goals}-${them.goals})`,
            body: res.champion
              ? `El club conquista la ${res.cup.name} tras ganar la final al ${them.name}. Premio total: ${Math.round(res.cup.prizeEarned).toLocaleString("es-ES")} €.`
              : res.advanced
              ? `Victoria ante el ${them.name}. Premio: ${Math.round(res.prize).toLocaleString("es-ES")} €. Siguiente ronda ya sorteada.`
              : `Adiós al torneo frente al ${them.name}. Toca centrarse en la liga.`,
            read: false,
            important: res.champion || res.advanced,
          };
          setNews((prev) => [item, ...prev]);
          backend.addNews(club.id, item).catch(() => {});
          postPress(res.match);
          return null;
        } finally {
          setSimulating(false);
        }
      },

      /* ------------------------ FASE 12 ------------------------- */
      world,
      offersIn,
      offersOut,
      challengesIn,
      challengesOut,
      myRating,
      pvpChat,
      pvpBreakUntil,
      soloBreakUntil,
      pvpStale,
      pvpSide: pvp.current?.mySide ?? null,
      sendPvpChat(text) {
        const p = pvp.current;
        if (!p) return "No hay partido con otro manager.";
        if (!QUICK_CHAT.includes(text)) return "Mensaje no permitido.";
        if (pvpChat.length >= 40) return "El chat de este partido ya está lleno.";
        const m: LiveChatMsg = { id: `${p.mySide}-${Date.now()}`, side: p.mySide, text, at: Date.now() };
        setPvpChat((prev) => [...prev, m]);
        chatLen.current += 1;
        backend.appendLiveChat(p.id, m).catch((e) => console.warn("appendLiveChat", e));
        return null;
      },
      async loadTopRatings() {
        return backend.getTopFriendlyRatings(20).catch(() => []);
      },
      pvpWaiting,
      openSessions,
      inWorld: !!(world && club && isMember(world, club.id)),

      async joinWorld() {
        if (!club || !world || !user) return "Sin datos";
        const res = joinWorldLeague(world, club, squadStrength(players), user.uid);
        if (res.error) return res.error;
        setWorld(res.league);
        await backend.saveWorldLeague(res.league);
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "sistema",
          title: `Inscritos en ${res.league.name}`,
          body: "El club competirá contra managers reales. Cuando comience la competición se sorteará el calendario de ida y vuelta.",
          read: false, important: true,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return null;
      },

      async leaveWorld() {
        if (!club || !world) return;
        const next = leaveWorldLeague(world, club.id, squadStrength(players));
        setWorld(next);
        await backend.saveWorldLeague(next);
      },

      async kickoffWorld() {
        if (!world) return "Sin liga";
        if (world.status !== "abierta") return "La competición ya está en marcha.";
        const next = startWorldLeague(world);
        setWorld(next);
        await backend.saveWorldLeague(next);
        return null;
      },

      async playWorldMatch() {
        if (!club || !world) return "Sin datos";
        setSimulating(true);
        try {
          const res = playWorldRound({ league: world, club, players, coachLevel });
          if (res.error || !res.match) return res.error ?? "No se pudo disputar.";
          setWorld(res.league);
          setLastMatch(res.match);
          setMatches((prev) => [res.match!, ...prev].slice(0, 30));
          applyMatchEffectsToLeague(res.match, true);
          await Promise.all([
            backend.saveWorldLeague(res.league),
            backend.saveMatch(club.id, res.match).catch(() => {}),
          ]);
          const us = res.match.userSide === "home" ? res.match.home : res.match.away;
          const them = res.match.userSide === "home" ? res.match.away : res.match.home;
          const item: NewsItem = {
            id: uid("news"), clubId: club.id, date: res.match.date, category: "partido",
            title: `${res.league.name}: ${us.goals}-${them.goals} vs ${them.name}`,
            body: res.vsHuman
              ? `Duelo contra otro manager real. ${res.match.competition}. MVP: ${res.match.motm?.name ?? "—"}.`
              : `${res.match.competition}. MVP: ${res.match.motm?.name ?? "—"}.`,
            read: false,
          };
          setNews((prev) => [item, ...prev]);
          backend.addNews(club.id, item).catch(() => {});
          postPress(res.match);
          return null;
        } finally {
          setSimulating(false);
        }
      },

      async makeUserOffer(target, player, amount, message) {
        if (!club || !user) return "Sin sesión";
        const err = validateOffer(club, amount, rawPlayers.length);
        if (err) return err;
        const offer = buildOffer({
          fromClub: club, fromUid: user.uid, toClubId: target.clubId,
          toClubName: target.clubName, toUid: target.uid, player, amount, message,
        });
        await backend.sendOffer(offer);
        setOffersOut((prev) => [offer, ...prev]);
        return null;
      },

      async respondUserOffer(offerId, accept) {
        if (!club) return "Sin club";
        const offer = offersIn.find((o) => o.id === offerId);
        if (!offer) return "Oferta no encontrada.";
        if (!accept) {
          const rejected: UserTransferOffer = { ...offer, status: "rechazada", resolvedAt: Date.now() };
          setOffersIn((prev) => prev.map((o) => (o.id === offerId ? rejected : o)));
          await backend.updateOffer(rejected);
          return null;
        }
        const player = rawPlayers.find((p) => p.id === offer.playerId);
        if (!player) return "Ese jugador ya no está en tu plantilla.";
        const res = acceptUserOffer(club, player, offer, rawPlayers.length);
        if (res.error) return res.error;

        setClub(res.club);
        setRawPlayers((prev) => prev.filter((p) => p.id !== player.id));
        setOffersIn((prev) => prev.map((o) => (o.id === offerId ? res.offer : o)));
        await Promise.all([
          backend.saveClub(res.club),
          backend.transferPlayerTo(res.player),
          backend.updateOffer(res.offer),
        ]);
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "mercado",
          title: `${player.name} traspasado al ${offer.fromClubName}`,
          body: `Acuerdo con el manager ${offer.fromManager} por ${Math.round(offer.amount).toLocaleString("es-ES")} €. El importe ya está en caja.`,
          read: false, important: true,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return null;
      },

      async refreshOffers() {
        if (!user) return;
        const [inc, out] = await Promise.all([
          backend.getOffersFor(user.uid).catch(() => []),
          backend.getOffersFrom(user.uid).catch(() => []),
        ]);
        setOffersIn(inc);
        setOffersOut(out);
      },

      /* ------------------------ FASE 13 ------------------------- */
      managerStats,
      notifications,
      notifPrefs,

      async saveProfile(patch) {
        if (!user || !profile) return;
        const next = { ...profile, ...patch } as UserProfile;
        setProfile(next);
        await backend.updateProfile(user.uid, patch as Record<string, unknown>).catch(() => {});
      },

      async setNotifPrefs(prefs) {
        if (!user || !profile) return;
        setProfile({ ...profile, notifPrefs: prefs } as UserProfile);
        await backend.updateProfile(user.uid, { notifPrefs: prefs }).catch(() => {});
      },

      /* ------------------------ FASE 14 ------------------------- */
      scouting,

      async sendScout(scoutId, country, position, focus, days) {
        if (!club || !scouting) return "Sin datos";
        const scout = staff.find((s) => s.id === scoutId);
        if (!scout) return "Ojeador no encontrado.";
        const res = startMission({
          state: scouting, club, scout, country,
          position: position as never, focus, days,
        });
        if (res.error) return res.error;
        setScouting(res.state);
        setClub(res.club);
        await Promise.all([backend.saveScouting(res.state), backend.saveClub(res.club)]);
        return null;
      },

      async signScoutedPlayer(discoveryId) {
        if (!club || !scouting) return "Sin datos";
        const res = signDiscovery(scouting, club, discoveryId, rawPlayers.length, SQUAD_MAX);
        if (res.error || !res.player) return res.error ?? "No se pudo fichar.";
        setScouting(res.state);
        setClub(res.club);
        setRawPlayers((prev) => [...prev, res.player!].sort((a, b) => b.overall - a.overall));
        await Promise.all([
          backend.addPlayer(res.player),
          backend.saveClub(res.club),
          backend.saveScouting(res.state),
        ]);
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "mercado",
          title: `Fichaje por scouting: ${res.player.name}`,
          body: `El trabajo de los ojeadores da sus frutos. ${res.player.name} (${res.player.age} años) se incorpora con un nivel real de ${res.player.overall} y potencial ${res.player.potential}.`,
          read: false, important: true,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return null;
      },

      async watchProspect(discoveryId) {
        if (!club || !scouting) return "Sin datos";
        const res = watchDiscovery(scouting, club, discoveryId);
        if (res.error) return res.error;
        setScouting(res.state);
        setClub(res.club);
        await Promise.all([backend.saveScouting(res.state), backend.saveClub(res.club)]);
        return null;
      },

      async reserveProspect(discoveryId) {
        if (!club || !scouting) return "Sin datos";
        const res = reserveDiscovery(scouting, club, discoveryId);
        if (res.error) return res.error;
        setScouting(res.state);
        setClub(res.club);
        await Promise.all([backend.saveScouting(res.state), backend.saveClub(res.club)]);
        return null;
      },

      derbyId,

      async answerRumor(rumorId, mode) {
        if (!club) return "Sin club";
        const r = (club.board.rumors ?? []).find((x) => x.id === rumorId);
        if (!r || r.status !== "abierto") return "Ese rumor ya caducó.";
        let next = setRumorStatus(club, rumorId, mode === "intocable" ? "intocable" : "escuchado");
        let title: string, body: string;
        if (mode === "intocable") {
          next.fanbase.satisfaction = Math.min(100, next.fanbase.satisfaction + 2);
          title = `${r.playerName}, intocable`;
          body = `El club cierra la puerta al ${r.suitor}. La afición celebra que el proyecto no se desmonte.`;
        } else {
          if (!market) return "Mercado no disponible.";
          const offer = {
            id: uid("off"), playerId: r.playerId, playerName: r.playerName, buyerName: r.suitor,
            amount: r.offer, kind: "transfer" as const,
            expiresAt: new Date(gameNow().getTime() + 3 * 86400000).toISOString(),
          };
          const mk = { ...market, incomingOffers: [...market.incomingOffers.filter((o) => o.playerId !== r.playerId || o.kind !== "transfer"), offer], updatedAt: Date.now() };
          setMarket(mk);
          backend.saveMarket(mk).catch(() => {});
          title = `El ${r.suitor} formaliza su interés por ${r.playerName}`;
          body = `Tras escuchar al club, llega una oferta de ${r.offer.toLocaleString("es-ES")} €. Respóndela en Mercado → Ofertas.`;
        }
        next.updatedAt = Date.now();
        setClub(next);
        backend.saveClub(next).catch(() => {});
        const it: NewsItem = { id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "prensa", title, body, read: false };
        setNews((prev) => [it, ...prev]);
        backend.addNews(club.id, it).catch(() => {});
        return null;
      },

      async treatInjury(playerId) {
        if (!club || !league) return "Sin datos";
        const c = league.conditions[playerId];
        if (!canTreat(c)) return "Este jugador no admite tratamiento intensivo.";
        const lvl = club.facilities.medical?.level ?? 1;
        const cost = treatCost(c.injuryDays ?? 0, lvl);
        if (club.finances.balance < cost) return "Saldo insuficiente para el tratamiento.";
        const nextLeague = applyTreatment(league, playerId, lvl);
        const nextClub: Club = JSON.parse(JSON.stringify(club));
        nextClub.finances.balance -= cost;
        nextClub.finances.ledger = [{ date: gameNow().toISOString(), concept: "Tratamiento intensivo", amount: cost, type: "out" as const }, ...nextClub.finances.ledger].slice(0, 40);
        nextClub.updatedAt = Date.now();
        setLeague(nextLeague); setClub(nextClub);
        await Promise.all([backend.saveLeague(nextLeague), backend.saveClub(nextClub)]).catch(() => {});
        return null;
      },

      async dischargeInjury(playerId) {
        if (!club || !league) return "Sin datos";
        if (!canDischarge(league.conditions[playerId])) return "Solo se puede dar el alta anticipada con 10 días o menos.";
        const nextLeague = applyDischarge(league, playerId);
        setLeague(nextLeague);
        await backend.saveLeague(nextLeague).catch(() => {});
        return null;
      },

      /* ------------------------ FASE 15 ------------------------- */
      dressingRoom,
      chemistry,
      concerns,

      async talkTo(playerId, kind) {
        if (!club || !dressingRoom) return "Sin datos";
        const player = rawPlayers.find((p) => p.id === playerId);
        if (!player) return "Jugador no encontrado.";
        const res = talkToPlayer(dressingRoom, club, player, kind);
        if (res.error) return res.error;
        setDressingRoom(res.state);
        setRawPlayers((prev) => prev.map((p) => (p.id === playerId ? res.player : p)));
        await Promise.all([
          backend.saveDressingRoom(res.state),
          backend.savePlayer(res.player).catch(() => {}),
        ]);
        return null;
      },

      async giveTeamTalk(preview, starterIds) {
        if (!dressingRoom) return "Sin datos";
        const res = applyTeamTalk(dressingRoom, rawPlayers, starterIds, preview);
        setDressingRoom(res.state);
        setRawPlayers(res.players);
        await backend.saveDressingRoom(res.state).catch(() => {});
        return res.record.text;
      },

      /* ------------------------ FASE 16 ------------------------- */
      liveMatch,

      async startLiveCup(kind) {
        if (!club || !competitions) return "Sin datos";
        const cup = competitions[kind];
        if (!cup) return "Competición no disponible.";
        if (!cupPlayable(cup, club.id)) return "Todavía no es la fecha del partido.";
        const tie = userTie(cup, club.id);
        if (!tie) return "No tienes eliminatoria pendiente.";
        const isHome = tie.homeId === club.id;
        const rival = cupTeam(cup, isHome ? tie.awayId : tie.homeId);
        if (!rival) return "Rival no encontrado.";
        const userTeam = buildUserTeam(club, players, coachLevel);
        const aiTeam = buildAiTeam(rival, rival.country, `${cup.kind}:${tie.id}:${cup.seasonId}`);
        const lm = createLiveMatch({
          id: `mc_${tie.id}_${uid("x").slice(-5)}`,
          seed: `${cup.kind}:${cup.seasonId}:${tie.id}`,
          date: tie.date,
          competition: `${cup.name} · ${roundName(cup.round, cup.totalRounds)}`,
          round: cup.round,
          leagueId: null,
          fixtureId: null,
          home: isHome ? userTeam : aiTeam,
          away: isHome ? aiTeam : userTeam,
          neutral: cup.kind === "supercopa" || cup.round === cup.totalRounds,
          shootoutOnDraw: true,
        });
        lm.cupKind = kind;
        lm.cupTieId = tie.id;
        setLiveMatch(lm);
        return null;
      },

      async startLiveMatch() {
        if (!club || !world) return "Sin datos";
        if (liveMatch && !liveMatch.finished) return null;
        const fx = nextWorldFixture(world, club.id);
        if (!fx) return "No hay partidos pendientes.";
        const kick = kickoffOf(fx.date);
        const phase = phaseOf(kick);
        if (phase === "pendiente") return "Todavía no es la hora del partido.";
        if (phase === "terminado") return "El partido ya terminó; el resultado se registra solo.";
        const lm = buildWorldLiveMatch(world, club, players, coachLevel, fx, kick);
        if (!lm) return "Rival no encontrado.";
        // Entra con el reloj en el minuto que marca el horario
        setLiveMatch(advanceLive(lm, scheduledMinute(kick)).state);
        return null;
      },

      async sendFriendlyChallenge(target, fromHome, cup) {
        if (!club || !user) return "Sin sesión";
        if (challengesOut.some((c) => c.toClubId === target.clubId && c.status === "pendiente")) {
          return "Ya le enviaste un desafío a ese manager; espera su respuesta.";
        }
        const ch = buildChallenge({
          fromClub: club, fromUid: user.uid, toClubId: target.clubId,
          toClubName: target.clubName, toUid: target.uid, fromHome, cup,
        });
        await backend.sendChallenge(ch);
        setChallengesOut((prev) => [ch, ...prev]);
        return null;
      },

      async respondFriendlyChallenge(id, accept) {
        const ch = challengesIn.find((c) => c.id === id);
        if (!ch) return "Desafío no encontrado.";
        const next: FriendlyChallenge = { ...ch, status: accept ? "aceptada" : "rechazada", resolvedAt: Date.now() };
        await backend.updateChallenge(next);
        setChallengesIn((prev) => prev.map((c) => (c.id === id ? next : c)));
        return null;
      },

      privateLeagues,
      async loadPrivateLeagues() {
        if (!user) return;
        setPrivateLeagues(await backend.listMyPrivateLeagues(user.uid).catch(() => []));
      },
      async createPrivateLeague(name) {
        if (!club || !user) return "Sin sesión";
        const l: PrivateLeague = {
          id: uid("pl"), name: name.trim().slice(0, 40) || "Liga de amigos", code: makeLeagueCode(),
          creatorUid: user.uid, createdAt: Date.now(), playerUids: [user.uid], results: [],
          members: [{ uid: user.uid, clubId: club.id, clubName: club.name, manager: profile?.managerName ?? club.managerName }],
        };
        await backend.createPrivateLeague(l);
        setPrivateLeagues(await backend.listMyPrivateLeagues(user.uid).catch(() => [l]));
        return null;
      },
      async joinPrivateLeague(code) {
        if (!club || !user) return "Sin sesión";
        const l = await backend.findPrivateLeagueByCode(code.trim().toUpperCase());
        if (!l) return "No existe ninguna liga con ese código.";
        if (l.playerUids.includes(user.uid)) return "Ya estás en esa liga.";
        if (l.members.length >= PRIVATE_LEAGUE_MAX) return "La liga está llena.";
        await backend.joinPrivateLeague(l.id, { uid: user.uid, clubId: club.id, clubName: club.name, manager: profile?.managerName ?? club.managerName });
        setPrivateLeagues(await backend.listMyPrivateLeagues(user.uid).catch(() => []));
        return null;
      },
      managerCups,
      async loadManagerCups() {
        setManagerCups(await backend.listManagerCups().catch(() => []));
      },
      async createManagerCup(name, size) {
        if (!club || !user) return "Sin sesión";
        const clean = name.trim().slice(0, 40) || "Copa de Managers";
        const cup: ManagerCup = {
          id: uid("cup"), name: clean, size, creatorUid: user.uid, status: "inscripcion", createdAt: Date.now(),
          playerUids: [user.uid], players: [{ uid: user.uid, clubId: club.id, clubName: club.name, manager: profile?.managerName ?? club.managerName }],
        };
        await backend.createManagerCup(cup);
        setManagerCups(await backend.listManagerCups().catch(() => [cup]));
        return null;
      },
      async joinManagerCup(id) {
        if (!club || !user) return "Sin sesión";
        const cup = await backend.getManagerCup(id);
        if (!cup) return "Torneo no encontrado.";
        if (cup.status !== "inscripcion") return "La inscripción ya cerró.";
        if (cup.playerUids.includes(user.uid)) return "Ya estás inscrito.";
        if (cup.players.length >= cup.size) return "El torneo está lleno.";
        await backend.joinManagerCup(id, { uid: user.uid, clubId: club.id, clubName: club.name, manager: profile?.managerName ?? club.managerName });
        setManagerCups(await backend.listManagerCups().catch(() => []));
        return null;
      },
      async startManagerCup(id) {
        const cup = await backend.getManagerCup(id);
        if (!cup) return "Torneo no encontrado.";
        if (cup.status !== "inscripcion") return null;
        if (cup.players.length < cup.size) return `Faltan ${cup.size - cup.players.length} managers.`;
        await backend.patchManagerCup(id, { status: "en_juego", seeds: seedCup(cup) });
        setManagerCups(await backend.listManagerCups().catch(() => []));
        return null;
      },

      async refreshChallenges() {
        if (!user) return;
        const [ci, co] = await Promise.all([
          backend.getChallengesFor(user.uid).catch(() => []),
          backend.getChallengesFrom(user.uid).catch(() => []),
        ]);
        setChallengesIn(ci);
        setChallengesOut(co);
        const open: string[] = [];
        for (const c of ci.filter((x) => x.status === "aceptada")) {
          const s = await backend.getLiveSession(c.id).catch(() => null);
          if (s && s.status !== "finished") open.push(c.id);
        }
        setOpenSessions(open);
      },

      async startLiveChallenge(id) {
        if (!club || !world) return "Sin datos (necesitas estar en una liga mundial).";
        const ch = challengesOut.find((c) => c.id === id);
        if (!ch || ch.status !== "aceptada") return "El desafío no está aceptado.";
        const rival = worldMember(world, ch.toClubId);
        if (!rival) return "No encuentro al rival en tu liga mundial.";
        const userTeam = buildUserTeam(club, players, coachLevel);
        const rivalTeam = buildAiTeam(rival, rival.country, `${world.id}:challenge:${ch.id}`);
        rivalTeam.name = rival.name;
        rivalTeam.short = rival.shortName;
        rivalTeam.colors = rival.colors;
        const lm = createLiveMatch({
          id: `mf_${uid("x").slice(-6)}`,
          seed: `challenge:${ch.id}`,
          date: gameNow().toISOString(),
          competition: `Amistoso vs ${ch.toClubName}`,
          round: null,
          leagueId: world.id,
          fixtureId: null,
          home: ch.fromHome ? userTeam : rivalTeam,
          away: ch.fromHome ? rivalTeam : userTeam,
          neutral: false,
          shootoutOnDraw: true,
        });
        lm.challengeId = ch.id;
        setLiveMatch(lm);
        return null;
      },

      async scheduleFriendly(date, rivalId, userHome) {
        if (!league) return "Sin datos";
        if (date <= gameNow().toISOString().slice(0, 10)) return "Elegí un día futuro.";
        const list = league.scheduledFriendlies ?? [];
        if (list.some((f) => f.date === date)) return "Ya tenés un amistoso ese día.";
        if (list.length >= 12) return "Máximo 12 amistosos programados.";
        if (!league.clubs.some((c) => c.id === rivalId)) return "Rival no encontrado.";
        const next: LeagueState = { ...league, scheduledFriendlies: [...list, { id: uid("sf"), date, rivalId, userHome }], updatedAt: Date.now() };
        setLeague(next);
        backend.saveLeague(next).catch((e) => console.warn("saveLeague (programar amistoso)", e));
        return null;
      },

      async cancelScheduledFriendly(id) {
        if (!league) return;
        const next: LeagueState = { ...league, scheduledFriendlies: (league.scheduledFriendlies ?? []).filter((f) => f.id !== id), updatedAt: Date.now() };
        setLeague(next);
        backend.saveLeague(next).catch((e) => console.warn("saveLeague (cancelar amistoso)", e));
      },

      async startLiveFriendly(opts) {
        if (!club || !league) return "Sin datos";
        if (opts?.scheduledId) {
          const next: LeagueState = { ...league, scheduledFriendlies: (league.scheduledFriendlies ?? []).filter((f) => f.id !== opts.scheduledId), updatedAt: Date.now() };
          setLeague(next);
          backend.saveLeague(next).catch((e) => console.warn("saveLeague (amistoso programado)", e));
        }
        const rivals = league.clubs.filter((c) => !c.isUser);
        const rival = (opts?.rivalId ? rivals.find((c) => c.id === opts.rivalId) : undefined) ?? rivals[0];
        if (!rival) return "No hay rivales disponibles.";
        const userHome = opts?.userHome ?? true;
        const userTeam = buildUserTeam(club, players, coachLevel);
        const aiTeam = buildAiTeam(rival, league.country, `${league.id}:friendly:${rival.id}`);
        setLiveMatch(createLiveMatch({
          id: `mf_${uid("x").slice(-6)}`,
          seed: `${league.id}:friendly:${rival.id}:${Date.now()}`,
          date: gameNow().toISOString(),
          competition: "Amistoso",
          round: null,
          leagueId: league.id,
          fixtureId: null,
          home: userHome ? userTeam : aiTeam,
          away: userHome ? aiTeam : userTeam,
          neutral: opts?.userHome === undefined,
          shootoutOnDraw: true,
        }));
        return null;
      },

      async hostOpenPvp(challengeId) {
        if (!club || !user) return "Sin sesión";
        const ch = challengesOut.find((c) => c.id === challengeId);
        if (!ch || ch.status !== "aceptada") return "El desafío no está aceptado.";
        const hostSide: "home" | "away" = ch.fromHome ? "home" : "away";
        const team = JSON.parse(JSON.stringify(buildUserTeam(club, players, coachLevel)));
        const sess: LiveSession = {
          id: ch.id, hostUid: user.uid, guestUid: ch.toUid,
          hostClubId: club.id, guestClubId: ch.toClubId, hostSide,
          hostTeam: team, guestTeam: null,
          seed: `pvp:${ch.id}`, competition: `Amistoso vs ${ch.toClubName}`,
          status: "lobby", minute: 0, actions: [], createdAt: Date.now(), updatedAt: Date.now(),
        };
        const [hr, gr] = await Promise.all([
          backend.getFriendlyRating(user.uid).catch(() => null),
          backend.getFriendlyRating(ch.toUid).catch(() => null),
        ]);
        sess.elo = { host: hr?.elo ?? ELO_START, guest: gr?.elo ?? ELO_START };
        await backend.createLiveSession(sess);
        pvp.current = { id: ch.id, role: "host", mySide: hostSide, fresh: null, actions: [], minute: 0, seq: 0, challengeId: ch.id };
        setLiveMatch(null);
        setPvpWaiting({ challengeId: ch.id, rivalName: ch.toClubName });
        setPvpId(ch.id);
        return null;
      },

      async guestJoinPvp(challengeId) {
        if (!club || !user) return "Sin sesión";
        const ch = challengesIn.find((c) => c.id === challengeId);
        if (!ch || ch.status !== "aceptada") return "El desafío no está aceptado.";
        const sess = await backend.getLiveSession(challengeId).catch(() => null);
        if (!sess || sess.status === "finished") return "El rival todavía no abrió el partido.";
        const guestTeam = sess.guestTeam ?? JSON.parse(JSON.stringify(buildUserTeam(club, players, coachLevel)));
        const full: LiveSession = { ...sess, guestTeam, status: "live" };
        if (!sess.guestTeam) await backend.patchLiveSession(challengeId, { guestTeam, status: "live" });
        const mySide: "home" | "away" = sess.hostSide === "home" ? "away" : "home";
        const fresh = pvpFresh(full, mySide);
        pvp.current = { id: challengeId, role: "guest", mySide, fresh, actions: [...(sess.actions ?? [])], minute: sess.minute, seq: 0 };
        setLiveMatch(replayLive(fresh, pvp.current.actions, sess.minute));
        setPvpId(challengeId);
        return null;
      },

      cancelPvp() {
        const p = pvp.current;
        if (p?.role === "host") backend.patchLiveSession(p.id, { status: "finished" }).catch(() => {});
        pvp.current = null;
        setPvpId(null);
        setPvpWaiting(null);
        setLiveMatch(null);
      },

      advanceLiveMatch(toMinute) {
        const p = pvp.current;
        if (p) {
          if (p.role !== "host" || !p.fresh) return;
          p.minute = Math.min(120, Math.max(p.minute, toMinute));
          const nextSt = replayLive(p.fresh, p.actions, p.minute);
          const patch: Partial<LiveSession> = { minute: Math.min(p.minute, nextSt.minute), status: nextSt.finished ? "finished" : "live" };
          // Entretiempo: 30 segundos de descanso para los dos managers
          if (!p.breakDone && nextSt.minute >= 45 && !nextSt.finished) {
            p.breakDone = true;
            patch.breakUntil = Date.now() + 30000;
            setPvpBreakUntil(patch.breakUntil);
          }
          setLiveMatch(nextSt);
          backend.patchLiveSession(p.id, patch).catch(() => {});
          return;
        }
        setLiveMatch((prev) => (prev ? advanceLive(prev, toMinute).state : prev));
      },

      liveSubstitution(outId, inId) {
        if (!liveMatch) return "Sin partido en curso";
        const p = pvp.current;
        if (p && p.fresh) {
          const chk = makeSubstitution(liveMatch, outId, inId, p.mySide);
          if (chk.error) return chk.error;
          const a: LiveAction = { id: `${p.mySide}-${Date.now()}-${p.seq++}`, side: p.mySide, minute: p.minute, kind: "sub", outId, inId };
          p.actions.push(a);
          setLiveMatch(replayLive(p.fresh, p.actions, p.minute));
          backend.appendLiveAction(p.id, a).catch((e) => console.warn("appendLiveAction", e));
          return null;
        }
        const res = makeSubstitution(liveMatch, outId, inId);
        if (res.error) return res.error;
        setLiveMatch(res.state);
        return null;
      },

      liveTacticChange(patch) {
        if (!liveMatch) return "Sin partido en curso";
        const p = pvp.current;
        if (p && p.fresh) {
          const chk = adjustTactics(liveMatch, patch, p.mySide);
          if (chk.error) return chk.error;
          const a: LiveAction = { id: `${p.mySide}-${Date.now()}-${p.seq++}`, side: p.mySide, minute: p.minute, kind: "tactic", patch };
          p.actions.push(a);
          setLiveMatch(replayLive(p.fresh, p.actions, p.minute));
          backend.appendLiveAction(p.id, a).catch((e) => console.warn("appendLiveAction", e));
          return null;
        }
        const res = adjustTactics(liveMatch, patch);
        if (res.error) return res.error;
        setLiveMatch(res.state);
        return null;
      },

      abandonLiveMatch() {
        const p = pvp.current;
        if (p?.role === "host") backend.patchLiveSession(p.id, { status: "finished" }).catch(() => {});
        pvp.current = null;
        setPvpId(null);
        setPvpWaiting(null);
        setLiveMatch(null);
      },

      async finishLiveMatch() {
        if (!club || !liveMatch) return null;
        if (pvp.current && !liveMatch.finished) return null;
        const finished = liveMatch.finished ? liveMatch : advanceLive(liveMatch, 120).state;
        const pvpInfo = pvp.current ? { id: pvp.current.id, role: pvp.current.role } : null;
        if (pvp.current) { pvp.current = null; setPvpId(null); setPvpWaiting(null); }
        const match = buildResult(finished);

        /* Partido entre dos managers reales: actualiza el ELO propio (cada uno escribe solo el suyo) */
        let eloText = "";
        if (pvpInfo && user) {
          try {
            const sess = await backend.getLiveSession(pvpInfo.id);
            const mine = pvpInfo.role === "host" ? sess?.elo?.host : sess?.elo?.guest;
            const theirs = pvpInfo.role === "host" ? sess?.elo?.guest : sess?.elo?.host;
            const base = (await backend.getFriendlyRating(user.uid).catch(() => null))
              ?? emptyRating(user.uid, profile?.managerName ?? "Manager", club.name);
            const gf = match.userSide === "home" ? match.home.goals : match.away.goals;
            const ga = match.userSide === "home" ? match.away.goals : match.home.goals;
            const pen = match.penalties ? match.penalties.winner === match.userSide : null;
            const b2 = { ...base, managerName: profile?.managerName ?? base.managerName, clubName: club.name };
            const upd = applyRatingResult(b2, pvpInfo.id, theirs ?? ELO_START, gf, ga, pen);
            if (upd !== b2 && mine !== undefined) {
              await backend.saveFriendlyRating(upd);
              setMyRating(upd);
              const d = upd.elo - base.elo;
              eloText = ` ELO ${upd.elo} (${d >= 0 ? "+" : ""}${d}).`;
            }
          } catch (e) { console.warn("ELO amistoso", e); }
        }

        /* Amistoso dirigido en directo: no puntúa ni toca finanzas/fama, solo la condición de los jugadores */
        if (!finished.fixtureId && finished.id.startsWith("mf_")) {
          if (finished.challengeId) {
            const ch = challengesOut.find((c) => c.id === finished.challengeId);
            if (ch) {
              const done: FriendlyChallenge = {
                ...ch, status: "jugada", resolvedAt: Date.now(),
                homeGoals: match.home.goals, awayGoals: match.away.goals,
                winnerUid: (() => {
                  const hostWon = match.home.goals !== match.away.goals
                    ? (match.userSide === "home" ? match.home.goals > match.away.goals : match.away.goals > match.home.goals)
                    : match.penalties ? match.penalties.winner === match.userSide : null;
                  return hostWon === null ? null : hostWon ? ch.fromUid : ch.toUid;
                })(),
              };
              setChallengesOut((prev) => prev.map((c) => (c.id === ch.id ? done : c)));
              backend.updateChallenge(done).catch((e) => console.warn("updateChallenge", e));
              // Liga privada: si ambos managers comparten liga, el resultado cuenta en su tabla
              if (user) {
                const homeUid = ch.fromHome ? ch.fromUid : ch.toUid;
                const awayUid = ch.fromHome ? ch.toUid : ch.fromUid;
                (async () => {
                  const mine = await backend.listMyPrivateLeagues(user.uid);
                  for (const pl of mine) {
                    if (pl.playerUids.includes(ch.fromUid) && pl.playerUids.includes(ch.toUid)) {
                      await backend.addPrivateResult(pl.id, {
                        id: ch.id, homeUid, awayUid, homeGoals: match.home.goals, awayGoals: match.away.goals,
                        winnerUid: done.winnerUid ?? null, at: Date.now(),
                      });
                    }
                  }
                  setPrivateLeagues(await backend.listMyPrivateLeagues(user.uid).catch(() => []));
                })().catch((e) => console.warn("liga privada", e));
              }
              // Partido de un torneo de managers: se registra el resultado y, si era la final, se corona al campeón
              if (ch.cupId && ch.cupMatchId && done.winnerUid) {
                const cupId = ch.cupId;
                const matchId = ch.cupMatchId;
                (async () => {
                  const result = { winnerUid: done.winnerUid as string, homeGoals: match.home.goals, awayGoals: match.away.goals, fromUid: ch.fromUid, fromHome: ch.fromHome, at: Date.now() };
                  await backend.patchManagerCup(cupId, { [`results.${matchId}`]: result });
                  const cup = await backend.getManagerCup(cupId);
                  if (cup) {
                    const rounds = cupBracket(cup);
                    const final = rounds[rounds.length - 1]?.[0];
                    if (final?.result && cup.status !== "finalizada") {
                      await backend.patchManagerCup(cupId, { status: "finalizada", championUid: final.result.winnerUid });
                    }
                  }
                  setManagerCups(await backend.listManagerCups().catch(() => []));
                })().catch((e) => console.warn("resultado del torneo", e));
              }
            }
          }
          if (league) {
            const nextLeague: LeagueState = JSON.parse(JSON.stringify(league));
            applyMatchToLeague(nextLeague, match, { countStats: false });
            nextLeague.lastMatchId = match.id;
            nextLeague.updatedAt = Date.now();
            setLeague(nextLeague);
            backend.saveLeague(nextLeague).catch((e) => console.warn("saveLeague (amistoso en directo)", e));
          }
          setLastMatch(match);
          setMatches((prev) => [match, ...prev].slice(0, 30));
          setLiveMatch(null);
          backend.saveMatch(club.id, match).catch(() => {});

          /* Un amistoso en casa deja una taquilla reducida (40 % de un partido oficial) */
          const fUs = match.userSide === "home" ? match.home : match.away;
          const fThem = match.userSide === "home" ? match.away : match.home;
          let gateText = "";
          if (match.userSide === "home") {
            const rv = world?.members.find((m) => m.id === fThem.clubId) ?? league?.clubs.find((c) => c.id === fThem.clubId);
            const g = matchdayIncome(club, { rivalRating: rv?.rating ?? 55, seed: match.id });
            const h = Math.round(g.hospitality * 0.4), t = Math.round(g.tickets * 0.4), m2 = Math.round(g.merchandising * 0.4);
            const scaled = { ...g, tickets: t, hospitality: h, merchandising: m2, total: t + h + m2 };
            const upd = applyMatchdayIncome(club, scaled, fThem.name, "Taquilla amistoso");
            setClub(upd);
            backend.saveClub(upd).catch(() => {});
            gateText = ` Taquilla: ${scaled.total.toLocaleString("es-ES")} € (${g.attendance.toLocaleString("es-ES")} espectadores).`;
          }
          const fItem: NewsItem = {
            id: uid("news"), clubId: club.id, date: match.date, category: "partido",
            title: `Amistoso: ${fUs.goals}-${fThem.goals} frente al ${fThem.name}`,
            body: `MVP: ${match.motm?.name ?? "—"}. El partido no cuenta para la tabla, pero el equipo suma rodaje.` +
              (match.penalties ? ` Se definió por penales (${match.penalties.home}-${match.penalties.away}).` : "") +
              `${eloText}${absencesText(match, rawPlayers)}${gateText}`,
            read: false, important: false,
          };
          setNews((prev) => [fItem, ...prev]);
          backend.addNews(club.id, fItem).catch(() => {});
          return match;
        }

        /* Partido de copa dirigido en directo: prórroga y penales incluidos */
        if (finished.cupKind && finished.cupTieId && competitions) {
          const cup = competitions[finished.cupKind as CupKind];
          const myTeam = finished.teams[match.userSide ?? "home"];
          const userAvg = myTeam.starters.reduce((sum, p) => sum + p.overall, 0) / Math.max(1, myTeam.starters.length);
          const res = cup ? commitCupLiveResult({ cup, club, tieId: finished.cupTieId, match, userAvg }) : null;
          setLiveMatch(null);
          if (res && !res.error && res.match) {
            const kind = finished.cupKind as CupKind;
            const nextComp: CompetitionsState = { ...competitions, [kind]: res.cup, updatedAt: Date.now() };
            const updatedClub = applyCupOutcome(club, res.cup, res.prize, res.champion);
            setCompetitions(nextComp);
            setClub(updatedClub);
            setLastMatch(match);
            setMatches((prev) => [match, ...prev].slice(0, 30));
            applyMatchEffectsToLeague(match, true);
            backend.saveCompetitions(nextComp).catch(() => {});
            backend.saveClub(updatedClub).catch(() => {});
            backend.saveMatch(club.id, match).catch(() => {});
            const us = match.userSide === "home" ? match.home : match.away;
            const them = match.userSide === "home" ? match.away : match.home;
            const pens = match.penalties
              ? ` (penales ${match.userSide === "home" ? match.penalties.home : match.penalties.away}-${match.userSide === "home" ? match.penalties.away : match.penalties.home})`
              : "";
            const item: NewsItem = {
              id: uid("news"), clubId: club.id, date: match.date, category: "partido",
              title: res.champion
                ? `🏆 ¡CAMPEONES de la ${res.cup.name}!`
                : res.advanced
                ? `Pase de ronda en ${res.cup.name} (${us.goals}-${them.goals}${pens})`
                : `Eliminados de ${res.cup.name} (${us.goals}-${them.goals}${pens})`,
              body: (res.champion
                ? `El club conquista la ${res.cup.name} tras ganar la final al ${them.name}. Premio total: ${Math.round(res.cup.prizeEarned).toLocaleString("es-ES")} €.`
                : res.advanced
                ? `Victoria ante el ${them.name}. Premio: ${Math.round(res.prize).toLocaleString("es-ES")} €. Siguiente ronda ya sorteada.`
                : `Adiós al torneo frente al ${them.name}. Toca centrarse en la liga.`) + absencesText(match, rawPlayers),
              read: false,
              important: res.champion || res.advanced,
            };
            setNews((prev) => [item, ...prev]);
            backend.addNews(club.id, item).catch(() => {});
            postPress(match);
          }
          return match;
        }

        const nextWorld = world && finished.fixtureId
          ? commitWorldLiveResult({ league: world, fixtureId: finished.fixtureId, match })
          : world;

        if (nextWorld && finished.fixtureId) {
          setWorld(nextWorld);
          await backend.saveWorldLeague(nextWorld);
        }
        setLastMatch(match);
        setMatches((prev) => [match, ...prev].slice(0, 30));
        setLiveMatch(null);
        backend.saveMatch(club.id, match).catch(() => {});
        if (finished.fixtureId) applyMatchEffectsToLeague(match, true);

        /* Resumen de la jornada: resultados, goleador, movimiento en la tabla y palabras del técnico rival */
        if (finished.fixtureId && nextWorld && world) {
          try {
            const rd = finished.round ?? 0;
            const before = positionsBefore(world);
            const after = positionsBefore(nextWorld);
            const lines = roundResults(nextWorld, rd, finished.fixtureId);
            const top = roundScorers(nextWorld, rd, match, club.id)[0];
            const mePrev = before[club.id], meNow = after[club.id];
            const moveTxt = mePrev && meNow
              ? meNow < mePrev ? `Subes del ${mePrev}º al ${meNow}º puesto.` : meNow > mePrev ? `Bajas del ${mePrev}º al ${meNow}º puesto.` : `Sigues en el ${meNow}º puesto.`
              : "";
            const mySide = match.userSide ?? "home";
            const myG = mySide === "home" ? match.home.goals : match.away.goals;
            const thG = mySide === "home" ? match.away.goals : match.home.goals;
            const rivalId = mySide === "home" ? match.away.clubId : match.home.clubId;
            const rivalName = mySide === "home" ? match.away.name : match.home.name;
            const rivalIsAi = !!worldMember(nextWorld, rivalId)?.isAi;
            const moment = myG > thG ? "lose" : myG < thG ? "win" : "draw"; // lo que dice el técnico RIVAL
            const coachTxt = rivalIsAi ? `\n🎙️ ${coachNameOf(rivalId)} (${rivalName}): «${coachQuote(rivalId, moment, finished.fixtureId)}»` : "";
            const rItem: NewsItem = {
              id: uid("news"), clubId: club.id, date: match.date, category: "partido",
              title: `📰 Resumen de la jornada ${rd}`,
              body: lines.map((l) => `${l.mine ? "➡️ " : ""}${l.home} ${l.hg}-${l.ag} ${l.away}`).join("\n")
                + (top ? `\n⚽ Goleador de la fecha: ${top.name} (${top.club}, ${top.goals} gol${top.goals === 1 ? "" : "es"})` : "")
                + (moveTxt ? `\n📊 ${moveTxt}` : "") + coachTxt,
              read: false,
            };
            setNews((prev) => [rItem, ...prev]);
            backend.addNews(club.id, rItem).catch(() => {});
          } catch (e) { console.warn("resumen de jornada", e); }
        }

        const us = match.userSide === "home" ? match.home : match.away;
        const them = match.userSide === "home" ? match.away : match.home;
        const outcome = us.goals > them.goals ? "win" : us.goals === them.goals ? "draw" : "loss";
        const rival = (nextWorld ? worldMember(nextWorld, them.clubId) : undefined)
          ?? league?.clubs.find((c) => c.id === them.clubId);

        const isDerby = !!derbyId && them.clubId === derbyId;
        let updated = applyResultEffects(club, outcome as "win" | "draw" | "loss", rival?.rating ?? 55, isDerby);
        let gate = null;
        if (match.userSide === "home") {
          gate = matchdayIncome(updated, { rivalRating: (rival?.rating ?? 55) + (isDerby ? DERBY_GATE_BONUS : 0), seed: match.id });
          updated = applyMatchdayIncome(updated, gate, them.name);
        }
        if (finished.fixtureId) updated = applyGoals(updated, outcome as "win" | "draw" | "loss", us.goals, them.goals, isDerby, match.date);
        const deltas = fameFromMatch(match, rawPlayers, club.reputation, rival?.rating ?? 55);
        if (deltas.length) {
          const famed = applyFameDeltas(rawPlayers, deltas);
          setRawPlayers(famed);
          backend.savePlayersBatch(famed.filter((p) => deltas.some((d) => d.playerId === p.id))).catch(() => {});
          updated = refreshFavourites(updated, famed);
        }
        setClub(updated);
        backend.saveClub(updated).catch(() => {});

        if (fame) {
          const position = nextWorld
            ? Object.values(nextWorld.table)
                .sort((a, b) => b.points - a.points || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf)
                .findIndex((r) => r.clubId === club.id) + 1
            : 0;
          let nextFame = updateRecords(fame, match, updated, gate?.attendance ?? 0, position);
          nextFame = { ...nextFame, legends: computeLegends(rawPlayers, league, national) };
          const synced = syncAchievements(
            nextFame,
            evaluateAchievements({
              club: updated, players: rawPlayers, league, national, fame: nextFame,
              leaguePosition: position, matchesPlayed: matches.length + 1,
            })
          );
          setFame(synced.fame);
          backend.saveFame(synced.fame).catch(() => {});
        }

        const verdict = outcome === "win" ? "Victoria" : outcome === "draw" ? "Empate" : "Derrota";
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: match.date, category: "partido",
          title: `${verdict} ${us.goals}-${them.goals} frente al ${them.name} (dirigido en directo)`,
          body:
            `${match.competition}. MVP: ${match.motm?.name ?? "—"}. ` +
            `Hiciste ${finished.subsUsed[finished.userSide]} cambio(s) y ${finished.adjustments} ajuste(s) táctico(s).` +
            absencesText(match, rawPlayers) +
            (gate ? ` Taquilla: ${gate.attendance.toLocaleString("es-ES")} espectadores.` : ""),
          read: false, important: outcome === "win",
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        postPress(match);
        return match;
      },

      async doPressConference(answers) {
        if (!club || !dressingRoom) return [];
        const res = answerPress(dressingRoom, club, rawPlayers, answers);
        setDressingRoom(res.state);
        setClub(res.club);
        setRawPlayers(res.players);
        await Promise.all([
          backend.saveDressingRoom(res.state),
          backend.saveClub(res.club),
        ]);
        const item: NewsItem = {
          id: uid("news"), clubId: club.id, date: gameNow().toISOString(), category: "club",
          title: "Rueda de prensa del entrenador",
          body: res.summary.join(" "),
          read: false,
        };
        setNews((prev) => [item, ...prev]);
        backend.addNews(club.id, item).catch(() => {});
        return res.summary;
      },
    }),
    [
      ready, user, profile, club, players, rawPlayers, staff, news, rankings, league, market,
      academy, draft, staffMarket, staffEffects, national, fame, achievements, seasonHistory,
      integrity, lastSeasonSummary, competitions, world, offersIn, offersOut, challengesIn, challengesOut, myRating, pvpChat, pvpBreakUntil, soloBreakUntil, pvpStale, pvpWaiting, openSessions, managerStats,
      notifications, notifPrefs, scouting, dressingRoom, chemistry, concerns, liveMatch,
      matches, lastMatch, loadingClub, simulating, error, coachLevel, loadEverything, derbyId,
    ]
  );

  apiRef.current = value;

  // Rumores de mercado: cada pocos minutos se revisa si caduca alguno o aparece uno nuevo
  useEffect(() => {
    if (!club?.id) return;
    const run = () => {
      const api = apiRef.current;
      const c = api?.club;
      if (!c || !api.players.length) return;
      const r = tickRumors(c, api.players, Date.now(), gameNow().toISOString());
      if (!r.changed) return;
      setClub(r.club);
      backend.saveClub(r.club).catch(() => {});
      r.created.forEach((rm) => {
        const it: NewsItem = {
          id: uid("news"), clubId: c.id, date: rm.date, category: "prensa",
          title: `Rumor: el ${rm.suitor} pregunta por ${rm.playerName}`,
          body: `Según la prensa, el ${rm.suitor} estaría dispuesto a pagar unos ${rm.offer.toLocaleString("es-ES")} €. Decide qué hacer en Mercado → Rumores.`,
          read: false,
        };
        setNews((prev) => [it, ...prev]);
        backend.addNews(c.id, it).catch(() => {});
      });
    };
    const t0 = setTimeout(run, 4000);
    const t = setInterval(run, 120000);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, [club?.id]); // eslint-disable-line react-hooks/exhaustive-deps


  // Partido oficial sin dirigir: a la hora programada se juega solo y el resultado queda registrado
  useEffect(() => {
    if (!club || !world || world.status !== "en_juego") return;
    const check = () => {
      const st = apiRef.current;
      if (!st || st.liveMatch) return;
      const fx = nextWorldFixture(world, club.id);
      if (!fx) return;
      const kick = kickoffOf(fx.date);
      if (phaseOf(kick) !== "terminado") return;
      const lm = buildWorldLiveMatch(world, applyAbsentPlan(club, players), players, coachLevel, fx, kick);
      if (!lm) return;
      const done = advanceLive(lm, 120).state;
      autoFinishId.current = done.id;
      setLiveMatch(done);
    };
    const t0 = window.setTimeout(check, 2500);
    const t = window.setInterval(check, 15000);
    return () => { window.clearTimeout(t0); window.clearInterval(t); };
  }, [club, world, players, coachLevel]);

  // Cierra el partido jugado solo; y si dirigiste uno en vivo y no confirmaste, se confirma tras 2 minutos
  useEffect(() => {
    const lm = liveMatch;
    if (!lm || !lm.finished) return;
    if (autoFinishId.current === lm.id) {
      autoFinishId.current = null;
      void apiRef.current?.finishLiveMatch().then((m) => { if (m) addUnseenReplay(m.id); });
      return;
    }
    if (lm.kickoffAt && !pvp.current) {
      const t = window.setTimeout(() => { void apiRef.current?.finishLiveMatch(); }, 120000);
      return () => window.clearTimeout(t);
    }
  }, [liveMatch]);

  // Reloj del partido en vivo: vive aquí para que siga corriendo aunque el usuario salga de la pantalla.
  // Corre en el partido en solitario y en el anfitrión de un duelo (el invitado sigue al anfitrión).
  useEffect(() => {
    const lm = liveMatch;
    if (!lm || lm.finished) return;
    if (lm.viewSide !== undefined && lm.viewSide !== lm.userSide) return;
    // Partido oficial con horario: el reloj sigue la hora de pitazo, igual para todos
    if (lm.kickoffAt) {
      const kick = lm.kickoffAt;
      if (lm.minute === 45) setSoloBreakUntil(breakEndsAt(kick));
      const target = scheduledMinute(kick);
      const wait = target > lm.minute ? 0 : 900;
      const t = window.setTimeout(() => {
        const m = scheduledMinute(kick);
        if (m > lm.minute) apiRef.current?.advanceLiveMatch(m);
        else if (Date.now() >= kick + 90 * MIN_MS + 31000) apiRef.current?.advanceLiveMatch(90);
        else setClockTick((n) => n + 1);
      }, wait);
      return () => window.clearTimeout(t);
    }
    let until = lm.humanSides ? pvpBreakUntil : 0;
    if (!lm.humanSides && lm.minute === 45) {
      if (soloBreakRef.current?.id !== lm.id) {
        soloBreakRef.current = { id: lm.id, until: Date.now() + 30000 };
        setSoloBreakUntil(soloBreakRef.current.until);
      }
      until = soloBreakRef.current.until;
    }
    const wait = lm.minute === 45 ? Math.max(0, until - Date.now()) : 0;
    const prev = liveEventCount.current;
    const hadEv = prev && prev.id === lm.id ? lm.events.length > prev.n : false;
    liveEventCount.current = { id: lm.id, n: lm.events.length };
    const t = window.setTimeout(() => apiRef.current?.advanceLiveMatch(lm.minute + 1), Math.max(wait, hadEv ? 6000 : 2800));
    return () => window.clearTimeout(t);
  }, [liveMatch, pvpBreakUntil, clockTick]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useGame(): GameState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useGame debe usarse dentro de <GameProvider>");
  return ctx;
}
