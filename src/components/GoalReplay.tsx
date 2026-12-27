/**
 * src/components/GoalReplay.tsx — repite en la cancha animada los goles de un partido ya jugado.
 */
import { useEffect, useRef, useState } from "react";
import { FORMATIONS } from "@/game/data/traits";
import type { MatchResult, MatchSideResult } from "@/game/match";
import { PitchEngine, slotBase, type PitchPlayerInfo, type Role } from "./pitch/PitchEngine";
import { shirtNumber } from "./MatchPitch";
import { Button } from "@/components/ui";

type Side = "home" | "away";

function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function squadFrom(side: MatchSideResult, formation: string): PitchPlayerInfo[] {
  const slots = FORMATIONS[formation] ?? FORMATIONS["4-4-2"];
  const starters = side.lineup.filter((l) => l.started).slice(0, 11);
  const nums = new Map<string, number>();
  starters.forEach((l, i) => { const b = slotBase(slots[i] ?? "CM1"); shirtNumber(nums, l.playerId, b.num, b.role); });
  return starters.map((l, i) => {
    const b = slotBase(slots[i] ?? "CM1");
    return { id: l.playerId, name: l.name, num: nums.get(l.playerId) ?? b.num, role: b.role as Role, baseX: b.x, baseD: b.d };
  });
}

export default function GoalReplay({ match }: { match: MatchResult }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engRef = useRef<PitchEngine | null>(null);
  const [sel, setSel] = useState(0);
  const goals = match.goalReplays ?? [];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const eng = new PitchEngine(canvas);
    engRef.current = eng;
    const bottom: Side = match.userSide ?? "home";
    const f = match.formations ?? { home: "4-4-2", away: "4-4-2" };
    eng.setLook(
      { short: match.home.short, primary: match.home.colors.primary, secondary: match.home.colors.secondary },
      { short: match.away.short, primary: match.away.colors.primary, secondary: match.away.colors.secondary },
      bottom
    );
    eng.setSquad("home", squadFrom(match.home, f.home));
    eng.setSquad("away", squadFrom(match.away, f.away));
    eng.start();
    const onResize = () => eng.resize();
    window.addEventListener("resize", onResize);
    return () => { window.removeEventListener("resize", onResize); eng.stop(); engRef.current = null; };
  }, [match]);

  function play(i: number) {
    const g = goals[i];
    const eng = engRef.current;
    if (!g || !eng) return;
    setSel(i);
    eng.play(
      {
        side: g.side, route: g.route, outcome: "goal", set: g.set, shooterId: g.shooterId, assisterId: g.assisterId,
        label: `${g.minute}' · ${g.shooter ?? ""}`, seed: hash(`${match.id}:${g.minute}:${i}:replay`),
      },
      4200
    );
  }

  if (!goals.length) return null;
  return (
    <div className="space-y-2">
      <div className="mx-auto w-full max-w-[420px] overflow-hidden rounded-2xl border border-white/10 bg-[#0b1d12]">
        <canvas ref={canvasRef} className="block w-full" />
      </div>
      <div className="flex flex-wrap justify-center gap-1.5">
        {goals.map((g, i) => (
          <Button key={i} size="sm" variant={sel === i ? "primary" : "outline"} onClick={() => play(i)}>
            ⚽ {g.minute}' {g.shooter?.split(" ").slice(-1)[0] ?? ""}
          </Button>
        ))}
      </div>
      <p className="text-center text-[11px] text-white/35">Toca un gol para verlo de nuevo.</p>
    </div>
  );
}
