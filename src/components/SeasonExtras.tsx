/**
 * src/components/SeasonExtras.tsx — Gala de premios, Salón de leyendas y Documental de la temporada.
 */
import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui";
import type { Club, Player } from "@/types";
import type { SeasonSummary } from "@/game/season";
import { money } from "@/game/format";

async function shareText(text: string): Promise<boolean> {
  try {
    if (navigator.share) await navigator.share({ text });
    else await navigator.clipboard.writeText(text);
    return true;
  } catch { return false; }
}

export function GalaCard({ seasons }: { seasons: SeasonSummary[] }) {
  const last = seasons.find((s) => s.awards && (s.awards.best || s.awards.young || s.awards.scorer));
  if (!last?.awards) return null;
  const a = last.awards;
  return (
    <Card title="🌟 Gala de premios" subtitle={`Temporada ${last.seasonId}`}>
      <div className="space-y-2">
        {a.best && <Row icon="🏅" label="Mejor jugador" name={a.best.name} detail={`nota media ${a.best.rating}`} />}
        {a.young && <Row icon="🌱" label="Mejor joven" name={a.young.name} detail={`nota media ${a.young.rating}`} />}
        {a.scorer && <Row icon="⚽" label="Bota de oro del club" name={a.scorer.name} detail={`${a.scorer.goals} goles`} />}
      </div>
      <p className="mt-2 text-[11px] text-white/40">Los premiados ganan moral y suben un 5% de valor.</p>
    </Card>
  );
}

function Row({ icon, label, name, detail }: { icon: string; label: string; name: string; detail: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2">
      <span className="text-xl">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-bold uppercase tracking-wider text-white/40">{label}</p>
        <p className="truncate text-sm font-bold">{name}</p>
      </div>
      <span className="text-xs text-white/50">{detail}</span>
    </div>
  );
}

export function LegendsCard({ players, seasons }: { players: Player[]; seasons: SeasonSummary[] }) {
  const current = players
    .filter((p) => p.careerTotals.apps >= 30)
    .sort((a, b) => (b.careerTotals.apps + b.careerTotals.goals * 3) - (a.careerTotals.apps + a.careerTotals.goals * 3))
    .slice(0, 5);
  const retired = seasons.flatMap((s) => s.retired.filter((r) => r.legend).map((r) => ({ ...r, season: s.seasonId })));
  if (!current.length && !retired.length) return null;
  return (
    <Card title="🏛️ Salón de leyendas" subtitle="Los que más han dado al club">
      <div className="space-y-2">
        {retired.map((r, i) => (
          <div key={`r${i}`} className="flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/8 px-3 py-2">
            <span className="text-xl">👑</span>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{r.name}</p><p className="text-[11px] text-white/45">Leyenda retirada · {r.age} años · temporada {r.season}</p></div>
            <span className="text-xs text-white/55">{r.apps} PJ · {r.goals} G</span>
          </div>
        ))}
        {current.map((p) => (
          <div key={p.id} className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2">
            <span className="text-xl">⭐</span>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{p.name}</p><p className="text-[11px] text-white/45">En activo · {p.careerTotals.trophies} título{p.careerTotals.trophies === 1 ? "" : "s"}</p></div>
            <span className="text-xs text-white/55">{p.careerTotals.apps} PJ · {p.careerTotals.goals} G</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function DocumentaryCard({ club, seasons }: { club: Club; seasons: SeasonSummary[] }) {
  const [shared, setShared] = useState(false);
  const s = seasons.find((x) => x.position > 0);
  if (!s) return null;
  const ch: { t: string; b: string }[] = [];
  ch.push({ t: "Capítulo 1 · El camino", b: `${club.name} afrontó la temporada ${s.seasonId} con ${s.played} jornadas por delante. Acabó con ${s.won} victorias, ${s.drawn} empates y ${s.lost} derrotas.` });
  ch.push({ t: "Capítulo 2 · Los goles", b: `${s.gf} goles a favor y ${s.ga} en contra.${s.topScorer ? ` ${s.topScorer.name} fue el hombre gol con ${s.topScorer.goals}.` : ""}` });
  ch.push({ t: "Capítulo 3 · El final", b: s.position === 1 ? `¡Campeones! ${s.points} puntos y la liga para la vitrina.` : s.promoted ? `Ascenso conseguido tras acabar ${s.position}º.` : s.relegated ? `Un golpe duro: descenso al terminar ${s.position}º. Toca reconstruir.` : `Se cerró en el puesto ${s.position}º con ${s.points} puntos y ${money(s.prize)} en premios.` });
  if (s.breakthroughs.length) ch.push({ t: "Capítulo 4 · Los que crecieron", b: s.breakthroughs.slice(0, 3).map((b) => `${b.name} (${b.from}→${b.to})`).join(", ") + "." });
  if (s.retired.length) ch.push({ t: "Capítulo 5 · Adiós", b: `Se retiraron ${s.retired.map((r) => r.name).slice(0, 3).join(", ")}${s.retired.length > 3 ? " y más" : ""}.` });
  const text = `🎬 Documental ${club.name} · ${s.seasonId}\n` + ch.map((c) => `${c.t}: ${c.b}`).join("\n");
  return (
    <Card title="🎬 Documental de la temporada" subtitle={`${club.name} · ${s.seasonId}`}>
      <div className="space-y-2.5">
        {ch.map((c) => (
          <div key={c.t}><p className="text-[11px] font-bold uppercase tracking-wider text-turf-300">{c.t}</p><p className="text-sm text-white/70">{c.b}</p></div>
        ))}
      </div>
      <button onClick={async () => { if (await shareText(text)) { setShared(true); setTimeout(() => setShared(false), 2500); } }}
              className="mt-3 w-full rounded-xl border border-turf-500/40 bg-turf-500/10 py-2 text-sm font-bold">{shared ? "✅ Listo" : "📤 Compartir documental"}</button>
    </Card>
  );
}

/** Foto de equipo de recuerdo (se dibuja en un canvas y se descarga como imagen) */
export function TeamPhotoCard({ club, players, title }: { club: Club; players: Player[]; title: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState("");
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const W = 800, H = 900; c.width = W; c.height = H;
    const g = c.getContext("2d"); if (!g) return;
    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, club.colors.primary); grad.addColorStop(1, club.colors.secondary);
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(0,0,0,0.28)"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#fff"; g.textAlign = "center";
    g.font = "90px serif"; g.fillText("🏆", W / 2, 120);
    g.font = "bold 44px sans-serif"; g.fillText(club.name.toUpperCase(), W / 2, 190);
    g.font = "28px sans-serif"; g.fillText(title, W / 2, 235);
    const squad = [...players].filter((p) => p.status === "active").sort((a, b) => b.overall - a.overall).slice(0, 18);
    const cols = 3, cw = W / cols;
    squad.forEach((p, i) => {
      const x = cw * (i % cols) + cw / 2, y = 300 + Math.floor(i / cols) * 90;
      g.fillStyle = "rgba(255,255,255,0.16)"; g.beginPath(); g.roundRect(x - cw / 2 + 12, y - 36, cw - 24, 74, 14); g.fill();
      g.fillStyle = "#fff"; g.font = "bold 22px sans-serif"; g.fillText(p.name.length > 20 ? p.name.split(" ").slice(-1)[0] : p.name, x, y - 4);
      g.font = "18px sans-serif"; g.fillStyle = "rgba(255,255,255,0.8)"; g.fillText(`${p.position} · ${Math.round(p.overall)}`, x, y + 24);
    });
    g.fillStyle = "rgba(255,255,255,0.7)"; g.font = "20px sans-serif"; g.fillText("Gestor Pro · foto de recuerdo", W / 2, H - 24);
    try { setUrl(c.toDataURL("image/png")); } catch { /* sin canvas */ }
  }, [club, players, title]);
  return (
    <Card title="📸 Foto del título" subtitle="Recuerdo de tu plantilla campeona">
      <canvas ref={ref} className="w-full rounded-xl" style={{ aspectRatio: "800 / 900" }} />
      {url && <a href={url} download={`foto-${club.shortName}.png`} className="mt-3 block rounded-xl border border-turf-500/40 bg-turf-500/10 py-2 text-center text-sm font-bold">⬇️ Guardar imagen</a>}
    </Card>
  );
}
