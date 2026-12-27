/**
 * src/components/LeagueLive.tsx — "En vivo" (ver los partidos de la jornada como espectador)
 * y "Chat" de la liga (muro compartido entre managers).
 */
import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { Card, Modal } from "@/components/ui";
import { backend } from "@/services/backend";
import { currentLiveRound, spectateGoals } from "@/game/liveRound";
import { kickoffLabel, kickoffOf, scheduledMinute } from "@/game/schedule";
import type { LeagueChatMsg, WorldLeague } from "@/game/multiplayer";

export function LiveRoundCard({ world }: { world: WorldLeague }) {
  const [now, setNow] = useState(() => Date.now());
  const [watch, setWatch] = useState<string | null>(null);
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 2000); return () => window.clearInterval(t); }, []);
  const live = currentLiveRound(world, kickoffOf, scheduledMinute, now);
  const nextSlot = world.fixtures.filter((f) => kickoffOf(f.date) > now).map((f) => kickoffOf(f.date)).sort((a, b) => a - b)[0];

  if (!live) {
    return (
      <Card title="En vivo" subtitle="Ahora no se está jugando ninguna jornada">
        <p className="text-sm text-white/55">
          {nextSlot ? `La próxima jornada empieza ${kickoffLabel(nextSlot)}. Vuelve a esa hora para ver todos los partidos en directo.` : "No quedan jornadas por jugar."}
        </p>
      </Card>
    );
  }
  const sp = watch ? spectateGoals(world, watch, live.minute) : null;
  const lastGoal = sp?.goals[sp.goals.length - 1];
  return (
    <>
      <Card title={`En vivo · Jornada ${live.round}`} subtitle={live.over ? "Final de la jornada" : `Minuto ${live.minute}' · toca un partido para seguirlo`}>
        <div className="space-y-1">
          {live.rows.map((r) => (
            <button key={r.id} onClick={() => setWatch(r.id)} className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-white/5">
              <span className="truncate text-right">{r.homeName}</span>
              <span className="rounded bg-white/8 px-2 py-0.5 font-black tabular-nums">{r.hg} - {r.ag}</span>
              <span className="truncate">{r.awayName}{r.humans && " 👤"}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-[10px] text-white/35">👤 = juega al menos un manager real. Los goles se actualizan solos.</p>
      </Card>
      <Modal open={!!watch} onClose={() => setWatch(null)} title="Siguiendo el partido">
        {sp && (
          <div className="space-y-3">
            <p className="text-center text-[11px] uppercase tracking-widest text-white/40">{live.minute >= 90 ? "FINAL" : `${live.minute}'`}</p>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
              <span className="text-sm font-bold">{sp.homeName}</span>
              <span className="rounded-lg bg-white/8 px-3 py-1 text-2xl font-black tabular-nums">{lastGoal ? lastGoal.score[0] : 0} - {lastGoal ? lastGoal.score[1] : 0}</span>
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
          </div>
        )}
      </Modal>
    </>
  );
}

export function LeagueChatCard({ world, uid, manager, club }: { world: WorldLeague; uid: string; manager: string; club: string }) {
  const [msgs, setMsgs] = useState<LeagueChatMsg[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState("");
  const last = useRef(0);
  const box = useRef<HTMLDivElement>(null);

  const load = async () => {
    try { setMsgs(await backend.getLeagueChat(world.id)); } catch { /* sin conexión: se reintenta */ }
  };
  useEffect(() => {
    load();
    const t = window.setInterval(load, 8000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world.id]);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [msgs.length]);

  const send = async () => {
    const t = text.trim().slice(0, 200);
    if (!t || sending) return;
    if (Date.now() - last.current < 3000) { setErr("Espera unos segundos entre mensajes."); return; }
    setSending(true); setErr("");
    const m: LeagueChatMsg = { id: `${uid}_${Date.now()}`, uid, manager, club, text: t, at: Date.now() };
    try {
      await backend.postLeagueChat({ id: world.id, country: world.country, division: world.division, seasonId: world.seasonId }, m);
      last.current = Date.now();
      setText("");
      setMsgs((x) => [...x, m]);
    } catch { setErr("No se pudo enviar. Revisa tu conexión."); }
    setSending(false);
  };

  return (
    <Card title="💬 Chat de la liga" subtitle="Habla con los otros managers de tu división">
      <div ref={box} className="max-h-72 space-y-1.5 overflow-y-auto">
        {msgs.length === 0 && <p className="py-4 text-center text-xs text-white/45">Nadie ha escrito todavía. ¡Rompe el hielo!</p>}
        {msgs.map((m) => {
          const mine = m.uid === uid;
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-xs ${mine ? "bg-turf-500/15" : "bg-white/6"}`}>
                <p className="text-[10px] font-bold text-white/50">{m.manager} · {m.club}</p>
                <p className="break-words">{m.text}</p>
              </div>
            </div>
          );
        })}
      </div>
      {err && <p className="mt-2 text-xs text-rose-400">{err}</p>}
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Escribe un mensaje…"
               className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/6 px-3 py-2 text-sm outline-none" />
        <button type="submit" disabled={sending || !text.trim()} className="flex items-center gap-1 rounded-xl bg-turf-500 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">
          <Send size={14} />
        </button>
      </form>
    </Card>
  );
}
