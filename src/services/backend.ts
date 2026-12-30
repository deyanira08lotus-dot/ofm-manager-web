/**
 * src/services/backend.ts
 * Capa única de acceso a datos. Dos implementaciones con la MISMA interfaz:
 *   - firebaseBackend: Firestore + Firebase Auth (+ Cloud Functions si están activas)
 *   - localBackend:    localStorage (modo demo / desarrollo sin claves)
 *
 * Toda la UI usa `backend`, así que cuando conectes Firebase no hay que tocar
 * ni una pantalla.
 */
import type { Club, NewsItem, Player, StaffMember, Tactics, UserProfile } from "@/types";
import { createClubBundle, type CreateClubInput } from "@/game/club";
import type { LeagueState } from "@/game/league";
import type { MatchResult } from "@/game/match";
import type { MarketState } from "@/game/market";
import { stripWorldPool } from "@/game/market";
import type { AcademyState, DraftState } from "@/game/youth";
import type { StaffState } from "@/game/staff";
import type { NationalState } from "@/game/national";
import type { FameState } from "@/game/fame";
import type { SeasonHistoryState } from "@/game/season";
import type { CompetitionsState } from "@/game/cups";
import type { CupEntrant, FriendlyChallenge, FriendlyRating, LeagueChatMsg, LiveChatMsg, LiveSession, ManagerCup, PrivateLeague, PrivateResult, UserTransferOffer, WorldLeague } from "@/game/multiplayer";
import type { LiveAction } from "@/game/livematch";
import type { ScoutingState } from "@/game/scouting";
import type { DressingRoomState } from "@/game/dressingroom";
import { fb, firebaseConfigured, useCloudFunctions } from "@/lib/firebase";
import { uid } from "@/game/rng";

export interface AuthUser {
  uid: string;
  email: string;
  displayName?: string | null;
}

export interface RankingRow {
  clubId: string;
  name: string;
  shortName: string;
  country: string;
  managerName: string;
  reputation: number;
  balance: number;
  squadRating: number;
}

export interface Backend {
  mode: "firebase" | "local";
  onAuth(cb: (user: AuthUser | null) => void): () => void;
  signUp(email: string, password: string, managerName: string): Promise<AuthUser>;
  signIn(email: string, password: string): Promise<AuthUser>;
  signOutUser(): Promise<void>;
  getProfile(uid: string): Promise<UserProfile | null>;
  ensureProfile(user: AuthUser, managerName?: string): Promise<UserProfile>;
  /** FASE 13: avatar, escudo, biografía y preferencias de avisos */
  updateProfile(uid: string, patch: Record<string, unknown>): Promise<void>;
  getClubByOwner(uid: string): Promise<Club | null>;
  createClub(input: CreateClubInput): Promise<{ club: Club; players: Player[] }>;
  getPlayers(clubId: string): Promise<Player[]>;
  getStaff(clubId: string): Promise<StaffMember[]>;
  getNews(clubId: string): Promise<NewsItem[]>;
  markNewsRead(clubId: string, newsId: string): Promise<void>;
  saveTactics(clubId: string, tactics: Tactics): Promise<void>;
  setPlayerTraining(clubId: string, playerId: string, focus: string | null, role: string): Promise<void>;
  getRankings(): Promise<RankingRow[]>;
  /* --- FASE 2: competición --- */
  getLeague(clubId: string): Promise<LeagueState | null>;
  saveLeague(league: LeagueState): Promise<void>;
  saveMatch(clubId: string, match: MatchResult): Promise<void>;
  getMatches(clubId: string): Promise<MatchResult[]>;
  saveTraining(clubId: string, training: Club["training"]): Promise<void>;
  addNews(clubId: string, item: NewsItem): Promise<void>;
  /* --- FASE 3: economía, instalaciones y directiva --- */
  saveClub(club: Club): Promise<void>;
  /* --- FASE 4: mercado --- */
  getMarket(clubId: string): Promise<MarketState | null>;
  saveMarket(market: MarketState): Promise<void>;
  addPlayer(player: Player): Promise<void>;
  savePlayer(player: Player): Promise<void>;
  removePlayer(playerId: string): Promise<void>;
  /* --- FASES 5-6: academia y draft (draft compartido con la Liga Mundial) --- */
  getAcademy(clubId: string): Promise<AcademyState | null>;
  saveAcademy(state: AcademyState): Promise<void>;
  getWorldDraft(draftId: string): Promise<DraftState | null>;
  saveWorldDraft(state: DraftState): Promise<void>;
  /* --- FASE 7: cuerpo técnico --- */
  getStaffState(clubId: string): Promise<StaffState | null>;
  saveStaffState(state: StaffState): Promise<void>;
  addStaff(clubId: string, member: StaffMember): Promise<void>;
  saveStaffMember(clubId: string, member: StaffMember): Promise<void>;
  removeStaff(staffId: string): Promise<void>;
  /* --- FASE 8: selecciones --- */
  getNational(clubId: string): Promise<NationalState | null>;
  saveNational(state: NationalState): Promise<void>;
  /* --- FASE 9: fama, logros y récords --- */
  getFame(clubId: string): Promise<FameState | null>;
  saveFame(state: FameState): Promise<void>;
  savePlayersBatch(players: Player[]): Promise<void>;
  /* --- FASE 10: temporadas --- */
  getSeasonHistory(clubId: string): Promise<SeasonHistoryState | null>;
  saveSeasonHistory(state: SeasonHistoryState): Promise<void>;
  replaceSquad(clubId: string, players: Player[], removedIds: string[]): Promise<void>;
  /* --- FASE 11: copas y competiciones --- */
  getCompetitions(clubId: string): Promise<CompetitionsState | null>;
  saveCompetitions(state: CompetitionsState): Promise<void>;
  /* --- FASE 12: multijugador --- */
  getWorldLeague(leagueId: string): Promise<WorldLeague | null>;
  saveWorldLeague(league: WorldLeague): Promise<void>;
  listWorldLeagues(): Promise<WorldLeague[]>;
  /** Registro compartido de jugadores del escaparate que ya fichó algún manager */
  getTakenPlayers(scope: string): Promise<string[]>;
  /** ids de jugadores ya fichados por algún club (existen en `players`) cuyo id empieza por `prefix` */
  getSignedIdsByPrefix(prefix: string): Promise<string[]>;
  markPlayerTaken(scope: string, country: string, playerId: string): Promise<void>;
  getLeagueChat(leagueId: string): Promise<LeagueChatMsg[]>;
  postLeagueChat(league: { id: string; country: string; division: number; seasonId: string }, msg: LeagueChatMsg): Promise<void>;
  sendOffer(offer: UserTransferOffer): Promise<void>;
  getOffersFor(uid: string): Promise<UserTransferOffer[]>;
  getOffersFrom(uid: string): Promise<UserTransferOffer[]>;
  updateOffer(offer: UserTransferOffer): Promise<void>;
  /** Torneos entre managers */
  listManagerCups(): Promise<ManagerCup[]>;
  getManagerCup(id: string): Promise<ManagerCup | null>;
  createManagerCup(cup: ManagerCup): Promise<void>;
  joinManagerCup(id: string, entrant: CupEntrant): Promise<void>;
  patchManagerCup(id: string, patch: Record<string, unknown>): Promise<void>;
  /** Ligas privadas entre amigos */
  listMyPrivateLeagues(uid: string): Promise<PrivateLeague[]>;
  findPrivateLeagueByCode(code: string): Promise<PrivateLeague | null>;
  createPrivateLeague(league: PrivateLeague): Promise<void>;
  joinPrivateLeague(id: string, entrant: CupEntrant): Promise<void>;
  addPrivateResult(id: string, result: PrivateResult): Promise<void>;
  sendChallenge(c: FriendlyChallenge): Promise<void>;
  getChallengesFor(uid: string): Promise<FriendlyChallenge[]>;
  getChallengesFrom(uid: string): Promise<FriendlyChallenge[]>;
  updateChallenge(c: FriendlyChallenge): Promise<void>;
  createLiveSession(s: LiveSession): Promise<void>;
  getLiveSession(id: string): Promise<LiveSession | null>;
  patchLiveSession(id: string, patch: Partial<LiveSession>): Promise<void>;
  getFriendlyRating(uid: string): Promise<FriendlyRating | null>;
  saveFriendlyRating(r: FriendlyRating): Promise<void>;
  getTopFriendlyRatings(n: number): Promise<FriendlyRating[]>;
  appendLiveAction(id: string, action: LiveAction): Promise<void>;
  appendLiveChat(id: string, msg: LiveChatMsg): Promise<void>;
  transferPlayerTo(player: Player): Promise<void>;
  /* --- FASE 14: scouting --- */
  getScouting(clubId: string): Promise<ScoutingState | null>;
  saveScouting(state: ScoutingState): Promise<void>;
  /* --- FASE 15: vestuario --- */
  getDressingRoom(clubId: string): Promise<DressingRoomState | null>;
  saveDressingRoom(state: DressingRoomState): Promise<void>;
}

/* ------------------------------------------------------------------ */
/* MODO LOCAL                                                          */
/* ------------------------------------------------------------------ */

const LS = {
  users: "fm.users",
  session: "fm.session",
  profiles: "fm.profiles",
  clubs: "fm.clubs",
  players: "fm.players",
  staff: "fm.staff",
  news: "fm.news",
  leagues: "fm.leagues",
  matches: "fm.matches",
  markets: "fm.markets",
  academies: "fm.academies",
  drafts: "fm.drafts",
  staffStates: "fm.staffStates",
  nationals: "fm.nationals",
  fame: "fm.fame",
  seasons: "fm.seasons",
  competitions: "fm.competitions",
  worlds: "fm.worlds",
  offers: "fm.offers",
  challenges: "fm.challenges",
  liveSessions: "fm.liveSessions",
  managerCups: "fm.managerCups",
  privateLeagues: "fm.privateLeagues",
  ratings: "fm.friendlyRatings",
  scouting: "fm.scouting",
  dressing: "fm.dressing",
};

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
}

/* --- Compatibilidad con las reglas de Firestore tras pasar al tiempo real ---
   Las reglas impiden que ciertos contadores retrocedan (periodIndex, seasonId, lastSeasonId). El reloj antiguo
   iba 3 veces más rápido, así que los valores guardados quedaron "en el futuro". Los guardamos con un desplazamiento
   que siempre es mayor (y crece con el tiempo real) y lo quitamos al leer. */
const PERIOD_SHIFT = 100000;
const shiftPeriod = (n: number) => (n >= PERIOD_SHIFT ? n : n + PERIOD_SHIFT);
const unshiftPeriod = (n: number) => (n >= PERIOD_SHIFT ? n - PERIOD_SHIFT : n);
const shiftSeason = (id: string) => (id.startsWith("~") ? id : `~${id}`);
const unshiftSeason = (id: string) => (id.startsWith("~") ? id.slice(1) : id);
function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return String(h >>> 0);
}

const listeners = new Set<(u: AuthUser | null) => void>();

const localBackend: Backend = {
  mode: "local",

  onAuth(cb) {
    listeners.add(cb);
    const session = read<AuthUser | null>(LS.session, null);
    setTimeout(() => cb(session), 0);
    return () => listeners.delete(cb);
  },

  async signUp(email, password, managerName) {
    const users = read<Record<string, { uid: string; pass: string }>>(LS.users, {});
    const key = email.toLowerCase();
    if (users[key]) throw new Error("Ya existe una cuenta con ese email.");
    const user: AuthUser = { uid: uid("u"), email: key, displayName: managerName };
    users[key] = { uid: user.uid, pass: hash(password) };
    write(LS.users, users);
    write(LS.session, user);
    await this.ensureProfile(user, managerName);
    listeners.forEach((l) => l(user));
    return user;
  },

  async signIn(email, password) {
    const users = read<Record<string, { uid: string; pass: string }>>(LS.users, {});
    const key = email.toLowerCase();
    const rec = users[key];
    if (!rec || rec.pass !== hash(password)) throw new Error("Email o contraseña incorrectos.");
    const profiles = read<Record<string, UserProfile>>(LS.profiles, {});
    const user: AuthUser = { uid: rec.uid, email: key, displayName: profiles[rec.uid]?.managerName };
    write(LS.session, user);
    listeners.forEach((l) => l(user));
    return user;
  },

  async signOutUser() {
    localStorage.removeItem(LS.session);
    listeners.forEach((l) => l(null));
  },

  async getProfile(id) {
    return read<Record<string, UserProfile>>(LS.profiles, {})[id] ?? null;
  },

  async ensureProfile(user, managerName) {
    const profiles = read<Record<string, UserProfile>>(LS.profiles, {});
    if (!profiles[user.uid]) {
      profiles[user.uid] = {
        uid: user.uid,
        email: user.email,
        managerName: managerName || user.displayName || user.email.split("@")[0],
        clubId: null,
        country: null,
        managerLevel: 1,
        managerXp: 0,
        reputation: 20,
        achievements: [],
        createdAt: Date.now(),
        lastSeen: Date.now(),
      };
      write(LS.profiles, profiles);
    }
    return profiles[user.uid];
  },

  async updateProfile(uid, patch) {
    const profiles = read<Record<string, UserProfile>>(LS.profiles, {});
    if (profiles[uid]) {
      profiles[uid] = { ...profiles[uid], ...patch } as UserProfile;
      write(LS.profiles, profiles);
    }
  },

  async getClubByOwner(ownerUid) {
    const clubs = read<Record<string, Club>>(LS.clubs, {});
    return Object.values(clubs).find((c) => c.ownerUid === ownerUid) ?? null;
  },

  async createClub(input) {
    const existing = await this.getClubByOwner(input.ownerUid);
    if (existing) throw new Error("Este usuario ya tiene un club.");
    const bundle = createClubBundle(input);
    const clubs = read<Record<string, Club>>(LS.clubs, {});
    clubs[bundle.club.id] = bundle.club;
    write(LS.clubs, clubs);

    const players = read<Record<string, Player>>(LS.players, {});
    bundle.players.forEach((p) => (players[p.id] = p));
    write(LS.players, players);

    const staff = read<Record<string, StaffMember & { clubId: string }>>(LS.staff, {});
    bundle.staff.forEach((s) => (staff[s.id] = { ...s, clubId: bundle.club.id }));
    write(LS.staff, staff);

    const news = read<NewsItem[]>(LS.news, []);
    write(LS.news, [...bundle.news, ...news]);

    const profiles = read<Record<string, UserProfile>>(LS.profiles, {});
    if (profiles[input.ownerUid]) {
      profiles[input.ownerUid].clubId = bundle.club.id;
      profiles[input.ownerUid].country = input.country;
      write(LS.profiles, profiles);
    }
    return { club: bundle.club, players: bundle.players };
  },

  async getPlayers(clubId) {
    return Object.values(read<Record<string, Player>>(LS.players, {})).filter((p) => p.clubId === clubId);
  },

  async getStaff(clubId) {
    return Object.values(read<Record<string, StaffMember & { clubId: string }>>(LS.staff, {})).filter(
      (s) => s.clubId === clubId
    );
  },

  async getNews(clubId) {
    return read<NewsItem[]>(LS.news, []).filter((n) => n.clubId === clubId);
  },

  async markNewsRead(clubId, newsId) {
    const news = read<NewsItem[]>(LS.news, []);
    const item = news.find((n) => n.id === newsId && n.clubId === clubId);
    if (item) item.read = true;
    write(LS.news, news);
  },

  async saveTactics(clubId, tactics) {
    const clubs = read<Record<string, Club>>(LS.clubs, {});
    if (clubs[clubId]) {
      clubs[clubId].tactics = tactics;
      clubs[clubId].updatedAt = Date.now();
      write(LS.clubs, clubs);
    }
  },

  async setPlayerTraining(_clubId, playerId, focus, role) {
    const players = read<Record<string, Player>>(LS.players, {});
    const p = players[playerId];
    if (p) {
      p.trainingFocus = (focus as Player["trainingFocus"]) ?? null;
      p.squadRole = role as Player["squadRole"];
      write(LS.players, players);
    }
  },

  async getLeague(clubId) {
    return read<Record<string, LeagueState>>(LS.leagues, {})[clubId] ?? null;
  },

  async saveLeague(league) {
    const all = read<Record<string, LeagueState>>(LS.leagues, {});
    all[league.clubId] = league;
    write(LS.leagues, all);
  },

  async saveMatch(clubId, match) {
    const all = read<Record<string, MatchResult[]>>(LS.matches, {});
    all[clubId] = [match, ...(all[clubId] ?? [])].slice(0, 40);
    write(LS.matches, all);
  },

  async getMatches(clubId) {
    return read<Record<string, MatchResult[]>>(LS.matches, {})[clubId] ?? [];
  },

  async saveTraining(clubId, training) {
    const clubs = read<Record<string, Club>>(LS.clubs, {});
    if (clubs[clubId]) {
      clubs[clubId].training = training;
      clubs[clubId].updatedAt = Date.now();
      write(LS.clubs, clubs);
    }
  },

  async addNews(clubId, item) {
    const news = read<NewsItem[]>(LS.news, []);
    write(LS.news, [{ ...item, clubId }, ...news].slice(0, 120));
  },

  async saveClub(club) {
    const clubs = read<Record<string, Club>>(LS.clubs, {});
    clubs[club.id] = club;
    write(LS.clubs, clubs);
  },

  async getMarket(clubId) {
    return read<Record<string, MarketState>>(LS.markets, {})[clubId] ?? null;
  },

  async saveMarket(market) {
    const all = read<Record<string, MarketState>>(LS.markets, {});
    all[market.clubId] = stripWorldPool(market);
    write(LS.markets, all);
  },

  async addPlayer(player) {
    const players = read<Record<string, Player>>(LS.players, {});
    players[player.id] = player;
    write(LS.players, players);
  },

  async savePlayer(player) {
    const players = read<Record<string, Player>>(LS.players, {});
    players[player.id] = player;
    write(LS.players, players);
  },

  async removePlayer(playerId) {
    const players = read<Record<string, Player>>(LS.players, {});
    delete players[playerId];
    write(LS.players, players);
  },

  async getAcademy(clubId) {
    return read<Record<string, AcademyState>>(LS.academies, {})[clubId] ?? null;
  },
  async saveAcademy(state) {
    const all = read<Record<string, AcademyState>>(LS.academies, {});
    all[state.clubId] = state;
    write(LS.academies, all);
  },
  async getWorldDraft(draftId) {
    return read<Record<string, DraftState>>(LS.drafts, {})[draftId] ?? null;
  },
  async saveWorldDraft(state) {
    const all = read<Record<string, DraftState>>(LS.drafts, {});
    all[state.id] = state;
    write(LS.drafts, all);
  },

  async getStaffState(clubId) {
    return read<Record<string, StaffState>>(LS.staffStates, {})[clubId] ?? null;
  },
  async saveStaffState(state) {
    const all = read<Record<string, StaffState>>(LS.staffStates, {});
    all[state.clubId] = state;
    write(LS.staffStates, all);
  },
  async addStaff(clubId, member) {
    const all = read<Record<string, StaffMember & { clubId: string }>>(LS.staff, {});
    all[member.id] = { ...member, clubId };
    write(LS.staff, all);
  },
  async saveStaffMember(clubId, member) {
    const all = read<Record<string, StaffMember & { clubId: string }>>(LS.staff, {});
    all[member.id] = { ...member, clubId };
    write(LS.staff, all);
  },
  async removeStaff(staffId) {
    const all = read<Record<string, StaffMember & { clubId: string }>>(LS.staff, {});
    delete all[staffId];
    write(LS.staff, all);
  },

  async getNational(clubId) {
    return read<Record<string, NationalState>>(LS.nationals, {})[clubId] ?? null;
  },
  async saveNational(state) {
    const all = read<Record<string, NationalState>>(LS.nationals, {});
    all[state.clubId] = state;
    write(LS.nationals, all);
  },

  async getFame(clubId) {
    return read<Record<string, FameState>>(LS.fame, {})[clubId] ?? null;
  },
  async saveFame(state) {
    const all = read<Record<string, FameState>>(LS.fame, {});
    all[state.clubId] = state;
    write(LS.fame, all);
  },
  async savePlayersBatch(list) {
    const players = read<Record<string, Player>>(LS.players, {});
    list.forEach((p) => (players[p.id] = p));
    write(LS.players, players);
  },

  async getSeasonHistory(clubId) {
    return read<Record<string, SeasonHistoryState>>(LS.seasons, {})[clubId] ?? null;
  },
  async saveSeasonHistory(state) {
    const all = read<Record<string, SeasonHistoryState>>(LS.seasons, {});
    all[state.clubId] = state;
    write(LS.seasons, all);
  },
  async replaceSquad(_clubId, list, removedIds) {
    const players = read<Record<string, Player>>(LS.players, {});
    removedIds.forEach((id) => delete players[id]);
    list.forEach((p) => (players[p.id] = p));
    write(LS.players, players);
  },

  async getCompetitions(clubId) {
    return read<Record<string, CompetitionsState>>(LS.competitions, {})[clubId] ?? null;
  },
  async saveCompetitions(state) {
    const all = read<Record<string, CompetitionsState>>(LS.competitions, {});
    all[state.clubId] = state;
    write(LS.competitions, all);
  },

  async getWorldLeague(leagueId) {
    return read<Record<string, WorldLeague>>(LS.worlds, {})[leagueId] ?? null;
  },
  async saveWorldLeague(league) {
    const all = read<Record<string, WorldLeague>>(LS.worlds, {});
    all[league.id] = league;
    write(LS.worlds, all);
  },
  async getTakenPlayers(scope) {
    return read<Record<string, string[]>>("fm.takenPlayers", {})[scope] ?? [];
  },
  async getSignedIdsByPrefix(prefix) {
    return Object.keys(read<Record<string, Player>>(LS.players, {})).filter((id) => id.startsWith(prefix));
  },
  async markPlayerTaken(scope, _country, playerId) {
    const all = read<Record<string, string[]>>("fm.takenPlayers", {});
    all[scope] = Array.from(new Set([...(all[scope] ?? []), playerId])).slice(-300);
    write("fm.takenPlayers", all);
  },
  async getLeagueChat(leagueId) {
    return read<Record<string, LeagueChatMsg[]>>("fm.leagueChat", {})[leagueId] ?? [];
  },
  async postLeagueChat(league, msg) {
    const all = read<Record<string, LeagueChatMsg[]>>("fm.leagueChat", {});
    all[league.id] = [...(all[league.id] ?? []), msg].slice(-50);
    write("fm.leagueChat", all);
  },
  async listWorldLeagues() {
    return Object.values(read<Record<string, WorldLeague>>(LS.worlds, {}));
  },
  async sendOffer(offer) {
    const all = read<UserTransferOffer[]>(LS.offers, []);
    write(LS.offers, [offer, ...all].slice(0, 200));
  },
  async getOffersFor(uid) {
    return read<UserTransferOffer[]>(LS.offers, []).filter((o) => o.toUid === uid);
  },
  async getOffersFrom(uid) {
    return read<UserTransferOffer[]>(LS.offers, []).filter((o) => o.fromUid === uid);
  },
  async updateOffer(offer) {
    const all = read<UserTransferOffer[]>(LS.offers, []);
    write(LS.offers, all.map((o) => (o.id === offer.id ? offer : o)));
  },
  async listMyPrivateLeagues(uid) { return read<PrivateLeague[]>(LS.privateLeagues, []).filter((l) => l.playerUids.includes(uid)); },
  async findPrivateLeagueByCode(code) { return read<PrivateLeague[]>(LS.privateLeagues, []).find((l) => l.code === code) ?? null; },
  async createPrivateLeague(l) { write(LS.privateLeagues, [l, ...read<PrivateLeague[]>(LS.privateLeagues, [])].slice(0, 50)); },
  async joinPrivateLeague(id, e) {
    write(LS.privateLeagues, read<PrivateLeague[]>(LS.privateLeagues, []).map((l) =>
      l.id === id && !l.playerUids.includes(e.uid) ? { ...l, members: [...l.members, e], playerUids: [...l.playerUids, e.uid] } : l));
  },
  async addPrivateResult(id, r) {
    write(LS.privateLeagues, read<PrivateLeague[]>(LS.privateLeagues, []).map((l) =>
      l.id === id && !l.results.some((x) => x.id === r.id) ? { ...l, results: [...l.results, r] } : l));
  },
  async listManagerCups() { return read<ManagerCup[]>(LS.managerCups, []); },
  async getManagerCup(id) { return read<ManagerCup[]>(LS.managerCups, []).find((c) => c.id === id) ?? null; },
  async createManagerCup(cup) { write(LS.managerCups, [cup, ...read<ManagerCup[]>(LS.managerCups, [])].slice(0, 50)); },
  async joinManagerCup(id, entrant) {
    const all = read<ManagerCup[]>(LS.managerCups, []);
    write(LS.managerCups, all.map((c) => (c.id === id && !c.playerUids.includes(entrant.uid) && c.players.length < c.size
      ? { ...c, players: [...c.players, entrant], playerUids: [...c.playerUids, entrant.uid] } : c)));
  },
  async patchManagerCup(id, patch) {
    const all = read<ManagerCup[]>(LS.managerCups, []);
    write(LS.managerCups, all.map((c) => {
      if (c.id !== id) return c;
      const next = JSON.parse(JSON.stringify(c)) as Record<string, unknown>;
      for (const [k, v] of Object.entries(patch)) {
        if (k.startsWith("results.")) {
          const res = (next.results ?? {}) as Record<string, unknown>;
          res[k.slice(8)] = v; next.results = res;
        } else next[k] = v;
      }
      return next as unknown as ManagerCup;
    }));
  },
  async sendChallenge(c) {
    const all = read<FriendlyChallenge[]>(LS.challenges, []);
    write(LS.challenges, [c, ...all].slice(0, 100));
  },
  async getChallengesFor(uid) {
    return read<FriendlyChallenge[]>(LS.challenges, []).filter((c) => c.toUid === uid);
  },
  async getChallengesFrom(uid) {
    return read<FriendlyChallenge[]>(LS.challenges, []).filter((c) => c.fromUid === uid);
  },
  async updateChallenge(c) {
    const all = read<FriendlyChallenge[]>(LS.challenges, []);
    write(LS.challenges, all.map((x) => (x.id === c.id ? c : x)));
  },
  async createLiveSession(s) {
    const all = read<Record<string, LiveSession>>(LS.liveSessions, {});
    all[s.id] = s;
    write(LS.liveSessions, all);
  },
  async getLiveSession(id) {
    return read<Record<string, LiveSession>>(LS.liveSessions, {})[id] ?? null;
  },
  async patchLiveSession(id, patch) {
    const all = read<Record<string, LiveSession>>(LS.liveSessions, {});
    if (all[id]) all[id] = { ...all[id], ...patch, updatedAt: Date.now() };
    write(LS.liveSessions, all);
  },
  async appendLiveChat(id, msg) {
    const all = read<Record<string, LiveSession>>(LS.liveSessions, {});
    if (all[id]) all[id] = { ...all[id], chat: [...(all[id].chat ?? []), msg].slice(-40), updatedAt: Date.now() };
    write(LS.liveSessions, all);
  },
  async appendLiveAction(id, action) {
    const all = read<Record<string, LiveSession>>(LS.liveSessions, {});
    if (all[id]) all[id] = { ...all[id], actions: [...all[id].actions, action], updatedAt: Date.now() };
    write(LS.liveSessions, all);
  },
  async getFriendlyRating(uid) {
    return read<Record<string, FriendlyRating>>(LS.ratings, {})[uid] ?? null;
  },
  async saveFriendlyRating(r) {
    const all = read<Record<string, FriendlyRating>>(LS.ratings, {});
    all[r.uid] = r;
    write(LS.ratings, all);
  },
  async getTopFriendlyRatings(n) {
    return Object.values(read<Record<string, FriendlyRating>>(LS.ratings, {})).sort((a, b) => b.elo - a.elo).slice(0, n);
  },
  async transferPlayerTo(player) {
    const players = read<Record<string, Player>>(LS.players, {});
    players[player.id] = player;
    write(LS.players, players);
  },

  async getScouting(clubId) {
    return read<Record<string, ScoutingState>>(LS.scouting, {})[clubId] ?? null;
  },
  async saveScouting(state) {
    const all = read<Record<string, ScoutingState>>(LS.scouting, {});
    all[state.clubId] = state;
    write(LS.scouting, all);
  },
  async getDressingRoom(clubId) {
    return read<Record<string, DressingRoomState>>(LS.dressing, {})[clubId] ?? null;
  },
  async saveDressingRoom(state) {
    const all = read<Record<string, DressingRoomState>>(LS.dressing, {});
    all[state.clubId] = state;
    write(LS.dressing, all);
  },

  async getRankings() {
    const clubs = Object.values(read<Record<string, Club>>(LS.clubs, {}));
    const players = Object.values(read<Record<string, Player>>(LS.players, {}));
    return clubs
      .map((c) => {
        const squad = players.filter((p) => p.clubId === c.id).sort((a, b) => b.overall - a.overall).slice(0, 11);
        return {
          clubId: c.id,
          name: c.name,
          shortName: c.shortName,
          country: c.country,
          managerName: c.managerName,
          reputation: c.reputation,
          balance: c.finances.balance,
          squadRating: squad.length ? Math.round(squad.reduce((s, p) => s + p.overall, 0) / squad.length) : 0,
        };
      })
      .sort((a, b) => b.reputation - a.reputation);
  },
};

/* ------------------------------------------------------------------ */
/* MODO FIREBASE                                                       */
/* ------------------------------------------------------------------ */

const firebaseBackend: Backend = {
  mode: "firebase",

  onAuth(cb) {
    let unsub = () => {};
    (async () => {
      const { onAuthStateChanged } = await import("firebase/auth");
      const ctx = fb()!;
      unsub = onAuthStateChanged(ctx.auth, (u) =>
        cb(u ? { uid: u.uid, email: u.email ?? "", displayName: u.displayName } : null)
      );
    })();
    return () => unsub();
  },

  async signUp(email, password, managerName) {
    const { createUserWithEmailAndPassword, updateProfile } = await import("firebase/auth");
    const ctx = fb()!;
    const cred = await createUserWithEmailAndPassword(ctx.auth, email, password);
    await updateProfile(cred.user, { displayName: managerName });
    const user: AuthUser = { uid: cred.user.uid, email: cred.user.email ?? email, displayName: managerName };
    await this.ensureProfile(user, managerName);
    return user;
  },

  async signIn(email, password) {
    const { signInWithEmailAndPassword } = await import("firebase/auth");
    const ctx = fb()!;
    const cred = await signInWithEmailAndPassword(ctx.auth, email, password);
    return { uid: cred.user.uid, email: cred.user.email ?? email, displayName: cred.user.displayName };
  },

  async signOutUser() {
    const { signOut } = await import("firebase/auth");
    await signOut(fb()!.auth);
  },

  async getProfile(id) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "users", id));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  },

  async ensureProfile(user, managerName) {
    const { doc, getDoc, setDoc, serverTimestamp, updateDoc } = await import("firebase/firestore");
    const ref = doc(fb()!.db, "users", user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { lastSeen: Date.now() }).catch(() => {});
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      uid: user.uid,
      email: user.email,
      managerName: managerName || user.displayName || user.email.split("@")[0],
      clubId: null,
      country: null,
      managerLevel: 1,
      managerXp: 0,
      reputation: 20,
      achievements: [],
      createdAt: Date.now(),
      lastSeen: Date.now(),
    };
    await setDoc(ref, { ...profile, createdAtServer: serverTimestamp() });
    return profile;
  },

  async updateProfile(uid, patch) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "users", uid), patch, { merge: true });
  },

  async getClubByOwner(ownerUid) {
    const { collection, getDocs, limit, query, where } = await import("firebase/firestore");
    const q = query(collection(fb()!.db, "clubs"), where("ownerUid", "==", ownerUid), limit(1));
    const snap = await getDocs(q);
    return snap.empty ? null : (snap.docs[0].data() as Club);
  },

  async createClub(input) {
    const ctx = fb()!;
    // 1) Camino recomendado: Cloud Function (el servidor genera todo)
    if (useCloudFunctions) {
      const { httpsCallable } = await import("firebase/functions");
      const call = httpsCallable(ctx.functions, "createClub");
      const res = (await call(input)) as { data: { clubId: string } };
      const club = await this.getClubByOwner(input.ownerUid);
      const players = await this.getPlayers(res.data.clubId);
      if (!club) throw new Error("El servidor no devolvió el club.");
      return { club, players };
    }
    // 2) Camino sin Functions: escritura en lote protegida por reglas
    //    (las reglas impiden crear un 2º club y modificar el saldo después).
    const { doc, setDoc, writeBatch } = await import("firebase/firestore");
    const existing = await this.getClubByOwner(input.ownerUid);
    if (existing) throw new Error("Este usuario ya tiene un club.");
    const bundle = createClubBundle(input);
    const batch = writeBatch(ctx.db);
    batch.set(doc(ctx.db, "clubs", bundle.club.id), bundle.club);
    bundle.players.forEach((p) => batch.set(doc(ctx.db, "players", p.id), p));
    bundle.staff.forEach((s) => batch.set(doc(ctx.db, "staff", s.id), { ...s, clubId: bundle.club.id }));
    batch.set(
      doc(ctx.db, "users", input.ownerUid),
      { clubId: bundle.club.id, country: input.country },
      { merge: true }
    );
    await batch.commit();
    await Promise.all(
      bundle.news.map((n) => setDoc(doc(ctx.db, "clubs", bundle.club.id, "news", n.id), n))
    );
    return { club: bundle.club, players: bundle.players };
  },

  async getPlayers(clubId) {
    const { collection, getDocs, query, where } = await import("firebase/firestore");
    const q = query(collection(fb()!.db, "players"), where("clubId", "==", clubId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Player);
  },

  async getStaff(clubId) {
    const { collection, getDocs, query, where } = await import("firebase/firestore");
    const q = query(collection(fb()!.db, "staff"), where("clubId", "==", clubId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StaffMember);
  },

  async getNews(clubId) {
    const { collection, getDocs, limit, orderBy, query } = await import("firebase/firestore");
    const q = query(collection(fb()!.db, "clubs", clubId, "news"), orderBy("date", "desc"), limit(200));
    const snap = await getDocs(q);
    const all = snap.docs.map((d) => d.data() as NewsItem);
    /* Las noticias del reloj antiguo (fechas "en el futuro", p. ej. 2029) ocupaban todo el
       listado y tapaban las nuevas: van al final y con fecha ajustada al presente. */
    const limitMs = Date.now() + 2 * 86400000;
    const okNews = all.filter((n) => Date.parse(n.date) <= limitMs);
    const oldClock = all
      .filter((n) => Date.parse(n.date) > limitMs)
      .map((n) => ({ ...n, date: new Date(Date.now() - 60 * 86400000).toISOString() }));
    return [...okNews, ...oldClock].slice(0, 60);
  },

  async markNewsRead(clubId, newsId) {
    const { doc, updateDoc } = await import("firebase/firestore");
    await updateDoc(doc(fb()!.db, "clubs", clubId, "news", newsId), { read: true });
  },

  async saveTactics(clubId, tactics) {
    const { doc, updateDoc } = await import("firebase/firestore");
    await updateDoc(doc(fb()!.db, "clubs", clubId), { tactics, updatedAt: Date.now() });
  },

  async setPlayerTraining(_clubId, playerId, focus, role) {
    const { doc, updateDoc } = await import("firebase/firestore");
    await updateDoc(doc(fb()!.db, "players", playerId), { trainingFocus: focus, squadRole: role });
  },

  async getLeague(clubId) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "leagues", clubId));
    return snap.exists() ? (snap.data() as LeagueState) : null;
  },

  async saveLeague(league) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "leagues", league.clubId), league);
  },

  async saveMatch(clubId, match) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "clubs", clubId, "matches", match.id), match);
  },

  async getMatches(clubId) {
    const { collection, getDocs, limit, orderBy, query } = await import("firebase/firestore");
    const q = query(collection(fb()!.db, "clubs", clubId, "matches"), orderBy("date", "desc"), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MatchResult);
  },

  async saveTraining(clubId, training) {
    const { doc, updateDoc } = await import("firebase/firestore");
    await updateDoc(doc(fb()!.db, "clubs", clubId), { training, updatedAt: Date.now() });
  },

  async addNews(clubId, item) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "clubs", clubId, "news", item.id), { ...item, clubId });
  },

  async saveClub(club) {
    const { doc, updateDoc } = await import("firebase/firestore");
    // Solo campos de gestión: nunca se tocan ownerUid, id ni trofeos.
    await updateDoc(doc(fb()!.db, "clubs", club.id), {
      finances: club.finances,
      facilities: club.facilities,
      stadium: club.stadium,
      fanbase: club.fanbase,
      board: club.board,
      reputation: club.reputation,
      record: club.record,
      squadSize: club.squadSize,
      updatedAt: Date.now(),
    });
  },

  async getMarket(clubId) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "transfers", clubId));
    return snap.exists() ? (snap.data() as MarketState) : null;
  },

  async saveMarket(market) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "transfers", market.clubId), stripWorldPool(market));
  },

  async addPlayer(player) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "players", player.id), player);
  },

  async savePlayer(player) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "players", player.id), player, { merge: true });
  },

  async removePlayer(playerId) {
    const { doc, updateDoc } = await import("firebase/firestore");
    // No se borra: se desvincula (trazabilidad e histórico del jugador)
    await updateDoc(doc(fb()!.db, "players", playerId), { clubId: null, ownerUid: null, status: "free" });
  },

  async getAcademy(clubId) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "academies", clubId));
    if (!snap.exists()) return null;
    const a = snap.data() as AcademyState;
    return { ...a, periodIndex: unshiftPeriod(a.periodIndex) };
  },
  async saveAcademy(state) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "academies", state.clubId), { ...state, periodIndex: shiftPeriod(state.periodIndex) });
  },
  /* El draft compartido vive en un documento de `worldLeagues` (`<id>__draft`): así encaja en las reglas
     ya publicadas (la colección `worldDrafts` no tiene permisos y fallaba). Sin `updatedAt` ni `createdAt`
     para no aparecer en el listado de ligas ni chocar con las reglas. Si la nube falla, queda copia local. */
  async getWorldDraft(draftId) {
    const localKey = `fm.worldDraft:${draftId}`;
    try {
      const { doc, getDoc } = await import("firebase/firestore");
      const snap = await getDoc(doc(fb()!.db, "worldLeagues", `${draftId}__draft`));
      if (snap.exists()) {
        const d = (snap.data() as { draft?: DraftState }).draft ?? null;
        if (d) return d;
      }
    } catch { /* sin permiso o sin red: se usa la copia local */ }
    return read<DraftState | null>(localKey, null);
  },
  async saveWorldDraft(state) {
    write(`fm.worldDraft:${state.id}`, state);
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "worldLeagues", `${state.id}__draft`), {
      id: `${state.id}__draft`, country: state.country, status: "abierta", fixtures: [], members: [], capacity: 0, draft: state,
    });
  },

  async getStaffState(clubId) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "staffMarkets", clubId));
    if (!snap.exists()) return null;
    const st = snap.data() as StaffState;
    return { ...st, periodIndex: unshiftPeriod(st.periodIndex) };
  },
  async saveStaffState(state) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "staffMarkets", state.clubId), { ...state, periodIndex: shiftPeriod(state.periodIndex) });
  },
  async addStaff(clubId, member) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "staff", member.id), { ...member, clubId });
  },
  async saveStaffMember(clubId, member) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "staff", member.id), { ...member, clubId }, { merge: true });
  },
  async removeStaff(staffId) {
    const { doc, updateDoc } = await import("firebase/firestore");
    await updateDoc(doc(fb()!.db, "staff", staffId), { clubId: null });
  },

  async getNational(clubId) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "nationalTeams", clubId));
    return snap.exists() ? (snap.data() as NationalState) : null;
  },
  async saveNational(state) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "nationalTeams", state.clubId), state);
  },

  async getFame(clubId) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "achievements", clubId));
    return snap.exists() ? (snap.data() as FameState) : null;
  },
  async saveFame(state) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "achievements", state.clubId), state);
  },
  async savePlayersBatch(list) {
    if (!list.length) return;
    const { doc, writeBatch } = await import("firebase/firestore");
    const ctx = fb()!;
    // Lotes de 400 para no superar el límite de 500 escrituras
    for (let i = 0; i < list.length; i += 400) {
      const batch = writeBatch(ctx.db);
      list.slice(i, i + 400).forEach((p) => {
        batch.set(
          doc(ctx.db, "players", p.id),
          { reputation: p.reputation, popularity: p.popularity },
          { merge: true }
        );
      });
      await batch.commit();
    }
  },

  async getSeasonHistory(clubId) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "seasons", clubId));
    if (!snap.exists()) return null;
    const h = snap.data() as SeasonHistoryState;
    return { ...h, lastSeasonId: unshiftSeason(h.lastSeasonId) };
  },
  async saveSeasonHistory(state) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "seasons", state.clubId), { ...state, lastSeasonId: shiftSeason(state.lastSeasonId) });
  },
  async replaceSquad(_clubId, list, removedIds) {
    const { doc, writeBatch } = await import("firebase/firestore");
    const ctx = fb()!;
    const batch = writeBatch(ctx.db);
    // Los retirados no se borran: quedan como histórico
    removedIds.slice(0, 200).forEach((id) => {
      batch.set(doc(ctx.db, "players", id), { clubId: null, status: "retired" }, { merge: true });
    });
    list.slice(0, 250).forEach((p) => batch.set(doc(ctx.db, "players", p.id), p, { merge: true }));
    await batch.commit();
  },

  async getCompetitions(clubId) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "competitions", clubId));
    if (!snap.exists()) return null;
    const cs = snap.data() as CompetitionsState;
    return { ...cs, seasonId: unshiftSeason(cs.seasonId) };
  },
  async saveCompetitions(state) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "competitions", state.clubId), { ...state, seasonId: shiftSeason(state.seasonId) });
  },

  /* --- FASE 12: multijugador (documentos compartidos) --- */
  async getWorldLeague(leagueId) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "worldLeagues", leagueId));
    return snap.exists() ? (snap.data() as WorldLeague) : null;
  },
  async saveWorldLeague(league) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "worldLeagues", league.id), league);
  },
  /* Chat de la liga: vive en un documento aparte `<liga>__chat` dentro de worldLeagues
     (así encaja en las reglas ya publicadas y no hace falta cambiarlas). Sin `updatedAt`,
     el listado de ligas no lo ve. */
  /* Registro compartido de fichajes del escaparate (mismo truco que el chat: doc en
     `worldLeagues` sin `updatedAt`, así encaja en las reglas publicadas). */
  async getTakenPlayers(scope) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "worldLeagues", `${scope}__taken`));
    return snap.exists() ? ((snap.data() as { taken?: string[] }).taken ?? []) : [];
  },
  async getSignedIdsByPrefix(prefix) {
    const { collection, documentId, getDocs, query, where } = await import("firebase/firestore");
    const q = query(collection(fb()!.db, "players"), where(documentId(), ">=", prefix), where(documentId(), "<", prefix + "\uf8ff"));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.id);
  },
  async markPlayerTaken(scope, country, playerId) {
    const { doc, getDoc, setDoc, updateDoc, arrayUnion } = await import("firebase/firestore");
    const ref = doc(fb()!.db, "worldLeagues", `${scope}__taken`);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: `${scope}__taken`, country, division: 0, seasonId: "taken",
        createdAt: Date.now(), status: "abierta", fixtures: [], members: [], capacity: 0, taken: [playerId],
      });
      return;
    }
    await updateDoc(ref, { taken: arrayUnion(playerId) });
  },
  async getLeagueChat(leagueId) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "worldLeagues", `${leagueId}__chat`));
    const chat = snap.exists() ? ((snap.data() as { chat?: LeagueChatMsg[] }).chat ?? []) : [];
    return [...chat].sort((a, b) => a.at - b.at).slice(-50);
  },
  async postLeagueChat(league, msg) {
    const { doc, getDoc, setDoc, updateDoc, arrayUnion } = await import("firebase/firestore");
    const ref = doc(fb()!.db, "worldLeagues", `${league.id}__chat`);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: `${league.id}__chat`, country: league.country, division: league.division, seasonId: league.seasonId,
        createdAt: Date.now(), status: "abierta", fixtures: [], members: [], capacity: 0, chat: [msg],
      });
      return;
    }
    const cur = ((snap.data() as { chat?: LeagueChatMsg[] }).chat ?? []);
    if (cur.length >= 80) {
      await updateDoc(ref, { chat: [...cur, msg].sort((a, b) => a.at - b.at).slice(-50) });
    } else {
      await updateDoc(ref, { chat: arrayUnion(msg) });
    }
  },
  async listWorldLeagues() {
    const { collection, getDocs, limit, orderBy, query } = await import("firebase/firestore");
    const q = query(collection(fb()!.db, "worldLeagues"), orderBy("updatedAt", "desc"), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as WorldLeague);
  },
  async sendOffer(offer) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "transferOffers", offer.id), offer);
  },
  async getOffersFor(uid) {
    const { collection, getDocs, limit, query, where } = await import("firebase/firestore");
    const q = query(collection(fb()!.db, "transferOffers"), where("toUid", "==", uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserTransferOffer);
  },
  async getOffersFrom(uid) {
    const { collection, getDocs, limit, query, where } = await import("firebase/firestore");
    const q = query(collection(fb()!.db, "transferOffers"), where("fromUid", "==", uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserTransferOffer);
  },
  async updateOffer(offer) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "transferOffers", offer.id), offer, { merge: true });
  },
  async listMyPrivateLeagues(uid) {
    const { collection, getDocs, query, where } = await import("firebase/firestore");
    const snap = await getDocs(query(collection(fb()!.db, "privateLeagues"), where("playerUids", "array-contains", uid)));
    return snap.docs.map((d) => d.data() as PrivateLeague).sort((a, b) => b.createdAt - a.createdAt);
  },
  async findPrivateLeagueByCode(code) {
    const { collection, getDocs, query, where, limit } = await import("firebase/firestore");
    const snap = await getDocs(query(collection(fb()!.db, "privateLeagues"), where("code", "==", code), limit(1)));
    return snap.empty ? null : (snap.docs[0].data() as PrivateLeague);
  },
  async createPrivateLeague(l) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "privateLeagues", l.id), JSON.parse(JSON.stringify(l)));
  },
  async joinPrivateLeague(id, e) {
    const { doc, updateDoc, arrayUnion } = await import("firebase/firestore");
    await updateDoc(doc(fb()!.db, "privateLeagues", id), { members: arrayUnion(e), playerUids: arrayUnion(e.uid) });
  },
  async addPrivateResult(id, r) {
    const { doc, updateDoc, arrayUnion } = await import("firebase/firestore");
    await updateDoc(doc(fb()!.db, "privateLeagues", id), { results: arrayUnion(JSON.parse(JSON.stringify(r))) });
  },
  async listManagerCups() {
    const { collection, getDocs, limit, query } = await import("firebase/firestore");
    const snap = await getDocs(query(collection(fb()!.db, "managerCups"), limit(30)));
    return snap.docs.map((d) => d.data() as ManagerCup).sort((a, b) => b.createdAt - a.createdAt);
  },
  async getManagerCup(id) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "managerCups", id));
    return snap.exists() ? (snap.data() as ManagerCup) : null;
  },
  async createManagerCup(cup) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "managerCups", cup.id), JSON.parse(JSON.stringify(cup)));
  },
  async joinManagerCup(id, entrant) {
    const { doc, updateDoc, arrayUnion } = await import("firebase/firestore");
    await updateDoc(doc(fb()!.db, "managerCups", id), { players: arrayUnion(entrant), playerUids: arrayUnion(entrant.uid) });
  },
  async patchManagerCup(id, patch) {
    const { doc, updateDoc } = await import("firebase/firestore");
    await updateDoc(doc(fb()!.db, "managerCups", id), JSON.parse(JSON.stringify(patch)));
  },
  async sendChallenge(c) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "friendlyChallenges", c.id), c);
  },
  async getChallengesFor(uid) {
    const { collection, getDocs, limit, query, where } = await import("firebase/firestore");
    const q = query(collection(fb()!.db, "friendlyChallenges"), where("toUid", "==", uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FriendlyChallenge);
  },
  async getChallengesFrom(uid) {
    const { collection, getDocs, limit, query, where } = await import("firebase/firestore");
    const q = query(collection(fb()!.db, "friendlyChallenges"), where("fromUid", "==", uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FriendlyChallenge);
  },
  async updateChallenge(c) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "friendlyChallenges", c.id), c, { merge: true });
  },
  async createLiveSession(s) {
    const { doc, setDoc } = await import("firebase/firestore");
    // Firestore no admite `undefined`: se limpia con una ida y vuelta por JSON
    await setDoc(doc(fb()!.db, "liveSessions", s.id), JSON.parse(JSON.stringify(s)));
  },
  async getLiveSession(id) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "liveSessions", id));
    return snap.exists() ? (snap.data() as LiveSession) : null;
  },
  async patchLiveSession(id, patch) {
    const { doc, updateDoc } = await import("firebase/firestore");
    await updateDoc(doc(fb()!.db, "liveSessions", id), JSON.parse(JSON.stringify({ ...patch, updatedAt: Date.now() })));
  },
  async appendLiveChat(id, msg) {
    const { doc, updateDoc, arrayUnion } = await import("firebase/firestore");
    await updateDoc(doc(fb()!.db, "liveSessions", id), {
      chat: arrayUnion(JSON.parse(JSON.stringify(msg))),
      updatedAt: Date.now(),
    });
  },
  async appendLiveAction(id, action) {
    const { doc, updateDoc, arrayUnion } = await import("firebase/firestore");
    await updateDoc(doc(fb()!.db, "liveSessions", id), {
      actions: arrayUnion(JSON.parse(JSON.stringify(action))),
      updatedAt: Date.now(),
    });
  },
  async getFriendlyRating(uid) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "friendlyRatings", uid));
    return snap.exists() ? (snap.data() as FriendlyRating) : null;
  },
  async saveFriendlyRating(r) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "friendlyRatings", r.uid), JSON.parse(JSON.stringify(r)));
  },
  async getTopFriendlyRatings(n) {
    const { collection, getDocs, limit, orderBy, query } = await import("firebase/firestore");
    const q = query(collection(fb()!.db, "friendlyRatings"), orderBy("elo", "desc"), limit(n));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FriendlyRating);
  },
  async transferPlayerTo(player) {
    const { doc, updateDoc } = await import("firebase/firestore");
    await updateDoc(doc(fb()!.db, "players", player.id), {
      clubId: player.clubId,
      ownerUid: player.ownerUid,
      origin: player.origin,
      morale: player.morale,
      history: player.history,
    });
  },

  async getScouting(clubId) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "scouting", clubId));
    return snap.exists() ? (snap.data() as ScoutingState) : null;
  },
  async saveScouting(state) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "scouting", state.clubId), state);
  },
  async getDressingRoom(clubId) {
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(fb()!.db, "dressingRooms", clubId));
    return snap.exists() ? (snap.data() as DressingRoomState) : null;
  },
  async saveDressingRoom(state) {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(fb()!.db, "dressingRooms", state.clubId), state);
  },

  async getRankings() {
    const { collection, getDocs, limit, orderBy, query } = await import("firebase/firestore");
    const q = query(collection(fb()!.db, "clubs"), orderBy("reputation", "desc"), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const c = d.data() as Club;
      return {
        clubId: c.id,
        name: c.name,
        shortName: c.shortName,
        country: c.country,
        managerName: c.managerName,
        reputation: c.reputation,
        balance: c.finances?.balance ?? 0,
        squadRating: 0,
      };
    });
  },
};

export const backend: Backend = firebaseConfigured ? firebaseBackend : localBackend;
export const isLocalMode = backend.mode === "local";
