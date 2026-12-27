/**
 * src/pages/PenaltyPage.tsx — Práctica de penales: 5 tiros, eliges lado y potencia.
 * Meter 4 o 5 mejora al lanzador (una vez al día).
 */
import { useMemo, useState } from "react";
import { Target } from "lucide-react";
import { Button, Card, EmptyState, Select } from "@/components/ui";
import { useGame } from "@/state/GameContext";
import { Rng } from "@/game/rng";
import { feedback as sfx } from "@/lib/sfx";

type Side = "izq" | "centro" | "der";
const SIDES: { k: Side; l: string }[] = [{ k: "izq", l: "⬅️ Izquierda" }, { k: "centro", l: "⬆️ Centro" }, { k: "der", l: "➡️ Derecha" }];

export default function PenaltyPage() {
  const { club, players, penaltyPractice } = useGame();
  const taker = useMemo(() => [...players].filter((p) => p.status === "active").sort((a, b) => b.attributes.setPieces - a.attributes.setPieces)[0], [players]);
  const [takerId, setTakerId] = useState("");
  const [power, setPower] = useState(60);
  const [shots, setShots] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [seed] = useState(() => `pen:${Date.now()}`);

  if (!club) return <EmptyState icon={<Target />} title="Sin club" text="Crea tu club para practicar penales." />;
  const who = players.find((p) => p.id === (takerId || taker?.id));
  if (!who) return <EmptyState icon={<Target />} title="Sin jugadores" text="Necesitas jugadores en plantilla." />;

  const done = shots.length >= 5;
  const goals = shots.filter((x) => x === "⚽").length;

  function shoot(side: Side) {
    if (done || !who) return;
    const rng = new Rng(`${seed}:${shots.length}`);
    const skill = (who.attributes.setPieces * 0.5 + who.attributes.composure * 0.3 + who.attributes.finishing * 0.2) / 100;
    // Potencia alta = más difícil de atajar, pero más riesgo de mandarla fuera
    const miss = Math.max(0.03, 0.05 + (power - 55) / 400 + (0.9 - skill) * 0.25);
    const keeperDives: Side = rng.pick(["izq", "centro", "der"]);
    const saveChance = Math.max(0.05, 0.55 - power / 300 - skill * 0.2);
    let out = "⚽";
    if (rng.chance(miss)) out = "❌";
    else if (keeperDives === side && rng.chance(saveChance + 0.25)) out = "🧤";
    setShots((prev) => [...prev, out]);
    try { out === "⚽" ? sfx.goal() : sfx.whistle(); } catch { /* sin sonido */ }
  }

  async function claim() {
    const err = await penaltyPractice(who!.id, goals);
    setMsg(err ?? `${who!.name} mejora su puntería a balón parado. ¡Buen entrenamiento!`);
  }

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-black">🎯 Práctica de penales</h1>
        <p className="text-sm text-white/45">5 tiros. Si metes 4 o más, el lanzador mejora (una vez al día).</p>
      </header>
      <Card>
        <p className="mb-1 text-xs text-white/45">Lanzador</p>
        <Select value={takerId || taker?.id} onChange={(e) => { setTakerId(e.target.value); setShots([]); setMsg(null); }}>
          {[...players].sort((a, b) => b.attributes.setPieces - a.attributes.setPieces).map((p) => <option key={p.id} value={p.id}>{p.name} · bal. parado {p.attributes.setPieces}</option>)}
        </Select>
        <p className="mb-1 mt-3 text-xs text-white/45">Potencia: {power}% {power > 80 ? "(riesgo de mandarla fuera)" : power < 40 ? "(el portero llega fácil)" : ""}</p>
        <input type="range" min={20} max={100} value={power} onChange={(e) => setPower(Number(e.target.value))} className="w-full" />
      </Card>
      <Card title={`Tiros ${shots.length}/5`}>
        <div className="mb-3 flex justify-center gap-2 text-2xl">
          {Array.from({ length: 5 }).map((_, i) => <span key={i} className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/6">{shots[i] ?? "·"}</span>)}
        </div>
        {!done ? (
          <div className="grid grid-cols-3 gap-2">{SIDES.map((s) => <Button key={s.k} variant="outline" onClick={() => shoot(s.k)}>{s.l}</Button>)}</div>
        ) : (
          <div className="space-y-2 text-center">
            <p className="font-bold">{goals}/5 {goals >= 4 ? "🎉 ¡Gran serie!" : "Sigue practicando"}</p>
            <div className="flex gap-2">
              <Button className="flex-1" disabled={goals < 4} onClick={claim}>Cobrar mejora</Button>
              <Button variant="outline" className="flex-1" onClick={() => { setShots([]); setMsg(null); }}>Repetir</Button>
            </div>
          </div>
        )}
        {msg && <p className="mt-2 rounded-xl bg-white/5 px-3 py-2 text-xs">{msg}</p>}
      </Card>
    </div>
  );
}
