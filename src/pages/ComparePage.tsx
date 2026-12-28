/**
 * src/pages/ComparePage.tsx — Comparar dos jugadores lado a lado (tu plantilla y el mercado).
 */
import { useMemo, useState } from "react";
import { Card, EmptyState, Select } from "@/components/ui";
import { useGame } from "@/state/GameContext";
import { countryFlag } from "@/game/data/countries";
import { ATTRIBUTE_GROUPS, ATTRIBUTE_LABELS, POSITION_MAP } from "@/game/data/traits";
import { aerialScore, dribbleScore, heightLabel, heightOf, paceScore, weightOf } from "@/game/duels";
import { money } from "@/game/format";
import type { Player } from "@/types";

type Row = { label: string; a: number; b: number; fmt?: (n: number) => string; lowerBetter?: boolean };

export default function ComparePage() {
  const { players, market } = useGame();
  const [aId, setAId] = useState("");
  const [bId, setBId] = useState("");

  const marketPlayers = useMemo(() => (market?.listings ?? []).map((l) => ({ p: l.player, price: l.askingPrice, kind: l.kind })), [market]);
  const find = (id: string): Player | null =>
    players.find((p) => p.id === id) ?? marketPlayers.find((m) => m.p.id === id)?.p ?? null;
  const A = find(aId), B = find(bId);

  const picker = (value: string, onChange: (v: string) => void, label: string) => (
    <Select label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Elegir jugador…</option>
      <optgroup label="Mi plantilla">
        {[...players].sort((x, y) => y.overall - x.overall).map((p) => <option key={p.id} value={p.id}>{p.name} · {POSITION_MAP[p.position].short} · {Math.round(p.overall)}</option>)}
      </optgroup>
      <optgroup label="Mercado">
        {marketPlayers.map((m) => <option key={m.p.id} value={m.p.id}>{m.p.name} · {POSITION_MAP[m.p.position].short} · {Math.round(m.p.overall)}</option>)}
      </optgroup>
    </Select>
  );

  const head = (p: Player) => (
    <div className="min-w-0 text-center">
      <p className="truncate text-sm font-bold">{countryFlag(p.nationality)} {p.name}</p>
      <p className="text-[11px] text-white/45">{POSITION_MAP[p.position].label} · {p.age} años</p>
      <p className="text-[11px] text-white/45">{heightLabel(p)} · {weightOf(p)} kg</p>
    </div>
  );

  const line = (r: Row) => {
    const fmt = r.fmt ?? ((n: number) => String(Math.round(n)));
    const better = r.a === r.b ? 0 : (r.a > r.b) !== !!r.lowerBetter ? 1 : 2;
    return (
      <div key={r.label} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 py-1 text-xs">
        <span className={`text-right tabular-nums ${better === 1 ? "font-black text-turf-300" : "text-white/60"}`}>{fmt(r.a)}</span>
        <span className="w-28 text-center text-[11px] text-white/45">{r.label}</span>
        <span className={`tabular-nums ${better === 2 ? "font-black text-turf-300" : "text-white/60"}`}>{fmt(r.b)}</span>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-black">Comparar jugadores</h1>
        <p className="text-sm text-white/45">Elige dos (de tu plantilla o del mercado) y mira quién gana en cada cosa.</p>
      </header>
      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          {picker(aId, setAId, "Jugador 1")}
          {picker(bId, setBId, "Jugador 2")}
        </div>
      </Card>
      {!A || !B ? (
        <EmptyState title="Elige dos jugadores" text="Aparecerán sus datos lado a lado, con el mejor de cada atributo resaltado." />
      ) : (
        <>
          <Card>
            <div className="grid grid-cols-2 gap-3">{head(A)}{head(B)}</div>
            <div className="mt-3 divide-y divide-white/5">
              {([
                { label: "Nivel", a: A.overall, b: B.overall },
                { label: "Potencial", a: A.potential, b: B.potential },
                { label: "Edad", a: A.age, b: B.age, lowerBetter: true },
                { label: "Altura", a: heightOf(A), b: heightOf(B), fmt: (n: number) => `${(n / 100).toFixed(2)} m` },
                { label: "Peso", a: weightOf(A), b: weightOf(B), fmt: (n: number) => `${Math.round(n)} kg` },
                { label: "Valor", a: A.value, b: B.value, fmt: (n: number) => money(n), lowerBetter: true },
                { label: "Ficha semanal", a: A.contract.wage, b: B.contract.wage, fmt: (n: number) => money(n), lowerBetter: true },
              ] as Row[]).map(line)}
            </div>
          </Card>
          <Card title="En la cancha" subtitle="Lo que más pesa en los duelos del partido">
            <div className="divide-y divide-white/5">
              {([
                { label: "💨 Velocidad", a: paceScore(A), b: paceScore(B) },
                { label: "🪄 Regate", a: dribbleScore(A), b: dribbleScore(B) },
                { label: "🗼 Juego aéreo", a: aerialScore(A), b: aerialScore(B) },
              ] as Row[]).map(line)}
            </div>
          </Card>
          {ATTRIBUTE_GROUPS.filter((g) => (A.position === "GK" || B.position === "GK" ? true : g.key !== "goalkeeping")).map((g) => (
            <Card key={g.key} title={g.label}>
              <div className="divide-y divide-white/5">
                {g.attrs.map((k) => line({ label: ATTRIBUTE_LABELS[k], a: A.attributes[k], b: B.attributes[k] }))}
              </div>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
