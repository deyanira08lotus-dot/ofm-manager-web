/**
 * src/pages/CalendarPage.tsx — Calendario mensual: grilla de días con
 * partidos de liga/copas marcados, agenda del día seleccionado, acceso
 * rápido al amistoso en días libres.
 */
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { useGame } from "@/state/GameContext";
import { userFixtures, isPlayable } from "@/game/league";
import { headToHead, worldMember } from "@/game/multiplayer";
import {
  cupTeam,
  cupPlayable,
  roundName,
  CUP_ICON,
  CUP_STYLE,
  type CupKind,
} from "@/game/cups";
import { formatGameDate, realTimeUntil, gameNow } from "@/game/time";
import { navigate } from "@/lib/router";
import { kickoffLabel, kickoffOf, phaseOf } from "@/game/schedule";

const CUP_KINDS: CupKind[] = ["nacional", "supercopa", "internacional", "verano"];
const WEEKDAYS = ["L", "M", "X", "J", "V", "S", "D"];

type DayEvent = {
  id: string;
  date: string;
  label: string;
  badgeClass: string;
  dotClass: string;
  opponentName: string;
  isHome: boolean;
  played: boolean;
  homeGoals: number | null;
  awayGoals: number | null;
  playable: boolean;
  onClick: () => void;
};

function dateKey(iso: string): string {
  return iso.slice(0, 10);
}

export default function CalendarPage() {
  const {
    club, world, competitions, league, playFriendlyMatch, startLiveFriendly, scheduleFriendly, cancelScheduledFriendly, simulating, user,
    challengesIn, challengesOut, sendFriendlyChallenge, respondFriendlyChallenge, startLiveChallenge, refreshChallenges,
    openSessions, hostOpenPvp, guestJoinPvp, myRating, derbyId,
  } = useGame();
  const humans = useMemo(
    () => (world ? world.members.filter((m) => m.ownerUid && !m.isAi && m.ownerUid !== user?.uid) : []),
    [world, user]
  );
  const [humanId, setHumanId] = useState("");
  const [humanHome, setHumanHome] = useState(true);
  const [chMsg, setChMsg] = useState<{ text: string; ok: boolean } | null>(null);
  useEffect(() => { refreshChallenges().catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const today = dateKey(gameNow().toISOString());

  const rivals = useMemo(
    () => (league ? league.clubs.filter((c) => !c.isUser).sort((a, b) => b.rating - a.rating) : []),
    [league]
  );
  const [rivalId, setRivalId] = useState("");
  const [userHome, setUserHome] = useState(true);
  const [friendlyMsg, setFriendlyMsg] = useState<string | null>(null);

  const [monthCursor, setMonthCursor] = useState(() => {
    const d = gameNow();
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  });
  const [selectedDate, setSelectedDate] = useState(today);

  const eventsByDate = useMemo(() => {
    const map: Record<string, DayEvent[]> = {};
    if (!club) return map;
    const push = (key: string, ev: DayEvent) => {
      (map[key] ??= []).push(ev);
    };

    if (world) {
      for (const f of world.fixtures.filter((x) => x.homeId === club.id || x.awayId === club.id)) {
        const isHome = f.homeId === club.id;
        const opponentId = isHome ? f.awayId : f.homeId;
        const opponent = worldMember(world, opponentId);
        push(dateKey(f.date), {
          id: f.id,
          date: f.date,
          label: opponentId === derbyId ? "🔥 Derbi" : "Liga",
          badgeClass: opponentId === derbyId ? "border-rose-500/40 bg-rose-500/10 text-rose-300" : "border-sky-500/40 bg-sky-500/10 text-sky-300",
          dotClass: "bg-sky-400",
          opponentName: opponent?.name ?? "Rival desconocido",
          isHome,
          played: f.played,
          homeGoals: f.homeGoals,
          awayGoals: f.awayGoals,
          playable: isPlayable(f),
          onClick: () => navigate("/liga"),
        });
      }
    }

    if (competitions) {
      for (const kind of CUP_KINDS) {
        const cup = competitions[kind];
        if (!cup) continue;
        const ties = cup.ties.filter(
          (t) => t.homeId === club.id || t.awayId === club.id
        );
        for (const t of ties) {
          const isHome = t.homeId === club.id;
          const opponentId = isHome ? t.awayId : t.homeId;
          const opponent = cupTeam(cup, opponentId);
          push(dateKey(t.date), {
            id: t.id,
            date: t.date,
            label: `${CUP_ICON[kind]} ${roundName(t.round, cup.totalRounds)}`,
            badgeClass: CUP_STYLE[kind],
            dotClass:
              kind === "nacional"
                ? "bg-sky-400"
                : kind === "supercopa"
                ? "bg-amber-400"
                : "bg-fuchsia-400",
            opponentName: opponent?.name ?? "Rival desconocido",
            isHome,
            played: t.played,
            homeGoals: t.homeGoals,
            awayGoals: t.awayGoals,
            playable: cupPlayable(cup, club.id),
            onClick: () => navigate("/copas"),
          });
        }
      }
    }

    for (const sf of league?.scheduledFriendlies ?? []) {
      const rv = league?.clubs.find((c) => c.id === sf.rivalId);
      push(sf.date, {
        id: sf.id,
        date: `${sf.date}T12:00:00.000Z`,
        label: "Amistoso",
        badgeClass: "border-violet-500/40 bg-violet-500/10 text-violet-300",
        dotClass: "bg-violet-400",
        opponentName: rv?.name ?? "Rival",
        isHome: sf.userHome,
        played: false,
        homeGoals: null,
        awayGoals: null,
        playable: sf.date <= today,
        onClick: () => setSelectedDate(sf.date),
      });
    }

    return map;
  }, [world, competitions, club, league, today, derbyId]);

  if (!club) {
    return (
      <EmptyState
        icon={<CalendarDays />}
        title="Calendario no disponible"
        text="Recarga la aplicación para ver tu calendario."
      />
    );
  }

  const year = monthCursor.getUTCFullYear();
  const month = monthCursor.getUTCMonth();
  const firstWeekday = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  const cells: { key: string; day: number }[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push({ key: `pad-${i}`, day: 0 });
  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({ key, day: d });
  }

  const monthLabel = monthCursor.toLocaleDateString("es", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  const selectedEvents = eventsByDate[selectedDate] ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-bold text-white/90">Calendario</h1>
        <p className="text-sm text-white/50">
          Tocá un día para ver los partidos o encontrar hueco para un amistoso.
        </p>
      </div>

      {world && club && (() => {
        const mineAll = world.fixtures.filter((f) => !f.played && (f.homeId === club.id || f.awayId === club.id)).slice(0, 5);
        const first = mineAll[0];
        const roundFx = first ? world.fixtures.filter((f) => f.round === first.round) : [];
        return (
          <Card title="Próximos partidos oficiales" subtitle="Hora de Chile · se juegan solos si no estás">
            <div className="space-y-1.5">
              {mineAll.length === 0 && <p className="text-sm text-white/45">No quedan partidos de liga por jugar.</p>}
              {mineAll.map((f) => {
                const rv = worldMember(world, f.homeId === club.id ? f.awayId : f.homeId);
                const ph = phaseOf(kickoffOf(f.date));
                return (
                  <div key={f.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/8 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">J{f.round} · {f.homeId === club.id ? "vs" : "en"} {rv?.name ?? "Rival"}</p>
                      <p className="text-[11px] text-white/45">{kickoffLabel(kickoffOf(f.date))} · {f.homeId === club.id ? "Local" : "Visitante"}</p>
                    </div>
                    <Badge className={ph === "en_juego" ? "border-rose-500/40 bg-rose-500/15 text-rose-500" : ""}>
                      {ph === "en_juego" ? "🔴 En juego" : ph === "terminado" ? "Por registrar" : `en ${realTimeUntil(f.date)}`}
                    </Badge>
                  </div>
                );
              })}
            </div>
            {first && roundFx.length > 1 && (
              <>
                <p className="mb-1 mt-3 text-[10px] font-bold uppercase tracking-wider text-white/35">Jornada {first.round} completa</p>
                <div className="space-y-0.5 text-xs">
                  {roundFx.map((f) => (
                    <div key={f.id} className="flex justify-between gap-2 px-1">
                      <span className="truncate">{worldMember(world, f.homeId)?.name} - {worldMember(world, f.awayId)?.name}</span>
                      <span className="shrink-0 text-white/45">{f.played ? `${f.homeGoals}-${f.awayGoals}` : kickoffLabel(kickoffOf(f.date))}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>
        );
      })()}

      <Card dense>
        <div className="flex items-center justify-between px-4 py-3">
          <button
            onClick={() => setMonthCursor(new Date(Date.UTC(year, month - 1, 1)))}
            className="rounded-lg p-1.5 text-white/60 hover:bg-white/5"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="text-sm font-semibold capitalize text-white/85">
            {monthLabel}
          </span>
          <button
            onClick={() => setMonthCursor(new Date(Date.UTC(year, month + 1, 1)))}
            className="rounded-lg p-1.5 text-white/60 hover:bg-white/5"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 px-3 pb-1 text-center text-[10px] text-white/35">
          {WEEKDAYS.map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 px-3 pb-4">
          {cells.map((c) => {
            if (c.day === 0) return <div key={c.key} />;
            const events = eventsByDate[c.key] ?? [];
            const isToday = c.key === today;
            const isSelected = c.key === selectedDate;
            return (
              <button
                key={c.key}
                onClick={() => setSelectedDate(c.key)}
                className={`flex aspect-square flex-col items-center justify-center gap-0.5 rounded-lg text-xs ${
                  isSelected
                    ? "bg-white/15 font-semibold text-white"
                    : isToday
                    ? "border border-white/30 text-white/85"
                    : "text-white/70 hover:bg-white/5"
                }`}
              >
                <span>{c.day}</span>
                {events.length > 0 && (
                  <span className="flex gap-0.5">
                    {events.slice(0, 3).map((ev, i) => (
                      <span key={i} className={`h-1 w-1 rounded-full ${ev.dotClass}`} />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </Card>

      <Card
        dense
        title={formatGameDate(selectedDate)}
        subtitle={selectedEvents.length === 0 ? "Día libre — sin partidos oficiales" : undefined}
      >
        {selectedEvents.length > 0 && (
          <ul className="divide-y divide-white/5">
            {selectedEvents.map((ev) => {
              const win =
                ev.played &&
                ((ev.isHome && (ev.homeGoals ?? 0) > (ev.awayGoals ?? 0)) ||
                  (!ev.isHome && (ev.awayGoals ?? 0) > (ev.homeGoals ?? 0)));
              const draw = ev.played && ev.homeGoals === ev.awayGoals;
              return (
                <li key={ev.id}>
                  <button
                    onClick={ev.onClick}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm"
                  >
                    <span
                      className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${ev.badgeClass}`}
                    >
                      {ev.label}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-white/80">
                      {ev.isHome ? "vs" : "@"} {ev.opponentName}
                    </span>
                    {ev.played ? (
                      <span
                        className={`shrink-0 rounded px-2 py-0.5 text-xs font-bold tabular-nums ${
                          win
                            ? "bg-emerald-500/20 text-emerald-300"
                            : draw
                            ? "bg-white/10 text-white/60"
                            : "bg-rose-500/20 text-rose-300"
                        }`}
                      >
                        {ev.homeGoals}-{ev.awayGoals}
                      </span>
                    ) : ev.playable ? (
                      <Badge className="border-emerald-500/40 bg-emerald-500/10 text-emerald-300">
                        Listo
                      </Badge>
                    ) : (
                      <span className="shrink-0 text-[11px] text-white/35">
                        {realTimeUntil(ev.date)}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {(() => {
        const sched = (league?.scheduledFriendlies ?? []).find((f) => f.date === selectedDate);
        const official = selectedEvents.filter((e) => e.label !== "Amistoso");
        const rv = sched ? league?.clubs.find((c) => c.id === sched.rivalId) : undefined;
        if (sched) {
          return (
            <Card dense title="Amistoso programado" subtitle={`${sched.userHome ? "Local" : "Visitante"} vs ${rv?.name ?? "Rival"}`}>
              <div className="space-y-2 px-4 pb-4">
                {friendlyMsg && <p className="text-xs text-rose-400">{friendlyMsg}</p>}
                {sched.date <= today ? (
                  <Button
                    onClick={async () => {
                      setFriendlyMsg(null);
                      const err = await startLiveFriendly({ rivalId: sched.rivalId, userHome: sched.userHome, scheduledId: sched.id });
                      if (err) setFriendlyMsg(err); else navigate("/directo");
                    }}
                  >
                    Jugar ahora en directo
                  </Button>
                ) : (
                  <p className="text-xs text-white/50">Se podrá jugar cuando llegue ese día.</p>
                )}
                <Button variant="ghost" onClick={() => cancelScheduledFriendly(sched.id)}>Cancelar amistoso</Button>
              </div>
            </Card>
          );
        }
        if (selectedDate > today) {
          return (
            <Card dense title="Programar amistoso" subtitle={official.length ? "Ese día ya tenés partido oficial" : "Día libre: elegí rival y condición"}>
              {official.length === 0 && rivals.length > 0 && (
                <div className="space-y-3 px-4 pb-4">
                  <label className="block text-xs text-white/50">
                    Rival
                    <select
                      value={rivalId || rivals[0].id}
                      onChange={(e) => setRivalId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/85"
                    >
                      {rivals.map((r) => (<option key={r.id} value={r.id}>{r.name} · {r.rating}</option>))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[{ label: "Local", value: true }, { label: "Visitante", value: false }].map((o) => (
                      <button
                        key={o.label}
                        onClick={() => setUserHome(o.value)}
                        className={`rounded-lg border px-3 py-2 text-sm font-semibold ${userHome === o.value ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300" : "border-white/10 bg-white/5 text-white/60"}`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                  {friendlyMsg && <p className="text-xs text-rose-400">{friendlyMsg}</p>}
                  <Button onClick={async () => setFriendlyMsg(await scheduleFriendly(selectedDate, rivalId || rivals[0].id, userHome))}>
                    Programar amistoso
                  </Button>
                </div>
              )}
            </Card>
          );
        }
        return null;
      })()}

      <Card
        dense
        title="Amistoso"
        subtitle={
          selectedDate === today
            ? "Elegí rival y si jugás de local o visitante"
            : selectedDate < today
            ? "Ese día ya pasó"
            : "Para otro día usá «Programar amistoso» arriba"
        }
      >
        {selectedDate === today && (
          <div className="space-y-3 px-4 pb-4">
            {rivals.length === 0 ? (
              <p className="text-sm text-white/50">No hay rivales disponibles en tu liga.</p>
            ) : (
              <>
                <label className="block text-xs text-white/50">
                  Rival
                  <select
                    value={rivalId || rivals[0].id}
                    onChange={(e) => setRivalId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/85"
                  >
                    {rivals.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} · {r.rating}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: "Local", value: true },
                    { label: "Visitante", value: false },
                  ].map((o) => (
                    <button
                      key={o.label}
                      onClick={() => setUserHome(o.value)}
                      className={`rounded-lg border px-3 py-2 text-sm font-semibold ${
                        userHome === o.value
                          ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                          : "border-white/10 bg-white/5 text-white/60"
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>

                {friendlyMsg && <p className="text-xs text-rose-400">{friendlyMsg}</p>}
                <Button
                  disabled={simulating}
                  onClick={async () => {
                    setFriendlyMsg(null);
                    try {
                      const err = await startLiveFriendly({
                        rivalId: rivalId || rivals[0].id,
                        userHome,
                      });
                      if (err) setFriendlyMsg(err);
                      else navigate("/directo");
                    } catch (e) {
                      setFriendlyMsg("Error: " + (e instanceof Error ? e.message : String(e)));
                    }
                  }}
                >
                  Dirigir el partido en directo
                </Button>
              </>
            )}
          </div>
        )}
      </Card>

      <Card dense title="Amistosos con managers reales" subtitle="Desafiá a otro usuario; si acepta, dirigís el partido en directo">
        <div className="space-y-3 px-4 pb-4">
          <p className="text-[11px] text-white/45">
            Tu ELO de amistosos: <b className="text-white/75">{myRating?.elo ?? 1000}</b>
            {myRating ? ` · ${myRating.won}V ${myRating.drawn}E ${myRating.lost}D` : " · todavía sin partidos"}. Si hay empate, se define por prórroga y penales.
          </p>
          {humans.length === 0 ? (
            <p className="text-sm text-white/50">
              Todavía no hay otros managers reales en tu liga mundial. Cuando se sumen, vas a poder desafiarlos desde acá.
            </p>
          ) : (
            <>
              <label className="block text-xs text-white/50">
                Manager rival
                <select
                  value={humanId || humans[0].id}
                  onChange={(e) => setHumanId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/85"
                >
                  {humans.map((m) => (
                    <option key={m.id} value={m.id}>{m.name} · {m.managerName}</option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[{ label: "Local", value: true }, { label: "Visitante", value: false }].map((o) => (
                  <button
                    key={o.label}
                    onClick={() => setHumanHome(o.value)}
                    className={`rounded-lg border px-3 py-2 text-sm font-semibold ${
                      humanHome === o.value
                        ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/5 text-white/60"
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <Button
                onClick={async () => {
                  setChMsg(null);
                  const m = humans.find((h) => h.id === (humanId || humans[0].id));
                  if (!m || !m.ownerUid) return;
                  try {
                    const err = await sendFriendlyChallenge({ clubId: m.id, clubName: m.name, uid: m.ownerUid }, humanHome);
                    setChMsg(err ? { text: err, ok: false } : { text: `Desafío enviado a ${m.name}.`, ok: true });
                  } catch (e) {
                    setChMsg({ text: "Error: " + (e instanceof Error ? e.message : String(e)), ok: false });
                  }
                }}
              >
                Enviar desafío
              </Button>
            </>
          )}
          {chMsg && <p className={`text-xs ${chMsg.ok ? "text-emerald-400" : "text-rose-400"}`}>{chMsg.text}</p>}

          {challengesIn.filter((c) => c.status === "pendiente").map((c) => (
            <div key={c.id} className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
              <p className="text-sm font-semibold">{c.fromClubName} te desafía</p>
              <p className="text-xs text-white/50">Manager {c.fromManager} · amistoso</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Button onClick={async () => setChMsg({ text: (await respondFriendlyChallenge(c.id, true)) ?? "Desafío aceptado: ahora él dirige el partido y te llega el resultado.", ok: true })}>Aceptar</Button>
                <Button variant="ghost" onClick={async () => setChMsg({ text: (await respondFriendlyChallenge(c.id, false)) ?? "Desafío rechazado.", ok: true })}>Rechazar</Button>
              </div>
            </div>
          ))}

          {challengesOut.filter((c) => c.status !== "rechazada").map((c) => (
            <div key={c.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
              <p className="text-sm font-semibold">Desafío a {c.toClubName}</p>
              {c.status === "pendiente" && <p className="text-xs text-white/50">Esperando respuesta…</p>}
              {c.status === "aceptada" && (
                <div className="mt-2">
                  <p className="mb-2 text-xs text-emerald-300">¡Aceptó! Podés jugar con él en vivo o contra un equipo de su nivel.</p>
                  <div className="space-y-2">
                    <Button
                      onClick={async () => {
                        const err = await hostOpenPvp(c.id);
                        if (err) setChMsg({ text: err, ok: false });
                        else navigate("/directo");
                      }}
                    >
                      Abrir partido en vivo con el rival
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={async () => {
                        const err = await startLiveChallenge(c.id);
                        if (err) setChMsg({ text: err, ok: false });
                        else navigate("/directo");
                      }}
                    >
                      Jugar ahora contra un equipo de su nivel
                    </Button>
                  </div>
                </div>
              )}
              {c.status === "jugada" && (
                <div className="space-y-2">
                  <p className="text-xs text-white/60">
                    Jugado: {c.fromHome ? c.fromClubName : c.toClubName} {c.homeGoals}–{c.awayGoals} {c.fromHome ? c.toClubName : c.fromClubName}
                  </p>
                  <H2H myUid={user?.uid} rivalUid={c.toUid} all={[...challengesIn, ...challengesOut]} />
                  <Button size="sm" variant="outline" onClick={async () => {
                    const err = await sendFriendlyChallenge({ clubId: c.toClubId, clubName: c.toClubName, uid: c.toUid }, !c.fromHome);
                    setChMsg(err ? { text: err, ok: false } : { text: `Revancha enviada a ${c.toClubName}.`, ok: true });
                  }}>🔁 Pedir revancha</Button>
                </div>
              )}
            </div>
          ))}

          {challengesIn.filter((c) => c.status === "aceptada").map((c) => (
            <div key={c.id} className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
              <p className="text-sm font-semibold">Amistoso con {c.fromClubName}</p>
              {openSessions.includes(c.id) ? (
                <div className="mt-2 space-y-2">
                  <p className="text-xs text-emerald-300">¡Tu rival te espera! Unite para jugar en vivo.</p>
                  <Button
                    onClick={async () => {
                      const err = await guestJoinPvp(c.id);
                      if (err) setChMsg({ text: err, ok: false });
                      else navigate("/directo");
                    }}
                  >
                    Unirme al partido en vivo
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-white/50">Aceptado. Esperando a que {c.fromManager} abra el partido.</p>
              )}
            </div>
          ))}

          {challengesIn.filter((c) => c.status === "jugada").map((c) => (
            <div key={c.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
              <p className="text-sm font-semibold">Amistoso contra {c.fromClubName}</p>
              <p className="text-xs text-white/60">
                {c.fromHome ? c.fromClubName : c.toClubName} {c.homeGoals}–{c.awayGoals} {c.fromHome ? c.toClubName : c.fromClubName}
              </p>
              <div className="mt-2 space-y-2">
                <H2H myUid={user?.uid} rivalUid={c.fromUid} all={[...challengesIn, ...challengesOut]} />
                <Button size="sm" variant="outline" onClick={async () => {
                  const err = await sendFriendlyChallenge({ clubId: c.fromClubId, clubName: c.fromClubName, uid: c.fromUid }, !c.fromHome);
                  setChMsg(err ? { text: err, ok: false } : { text: `Revancha enviada a ${c.fromClubName}.`, ok: true });
                }}>🔁 Pedir revancha</Button>
              </div>
            </div>
          ))}

          <Button variant="ghost" onClick={() => refreshChallenges().catch(() => {})}>Actualizar desafíos</Button>
        </div>
      </Card>
    </div>
  );
}

/** Historial entre dos managers: victorias, empates y derrotas */
function H2H({ myUid, rivalUid, all }: { myUid?: string; rivalUid: string; all: import("@/game/multiplayer").FriendlyChallenge[] }) {
  if (!myUid) return null;
  const h = headToHead(myUid, rivalUid, all);
  if (h.played === 0) return null;
  return (
    <p className="text-[11px] text-white/50">
      Historial: <b className="text-emerald-300">{h.w}G</b> · <b>{h.d}E</b> · <b className="text-rose-300">{h.l}P</b> · goles {h.gf}–{h.ga} ({h.played} partidos)
    </p>
  );
}
