/**
 * Panel rápido con las estadísticas de un jugador (sin salir de la pantalla).
 */
import { navigate } from "@/lib/router";
import { Bar, Button, Modal } from "@/components/ui";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { ATTRIBUTE_GROUPS, ATTRIBUTE_LABELS, POSITION_MAP } from "@/game/data/traits";
import { countryFlag } from "@/game/data/countries";
import { CLASS_STYLE, money, ratingColor } from "@/game/format";
import type { Player } from "@/types";

export function PlayerStatsModal({ player, onClose }: { player: Player | null; onClose: () => void }) {
  const p = player;
  return (
    <Modal open={!!p} onClose={onClose}>
      {p && (
        <div className="min-w-0 space-y-4 overflow-x-hidden">
          <div className="flex items-center gap-3">
            <PlayerAvatar seed={p.seed} nationality={p.nationality} age={p.age} size={56} className="rounded-2xl border border-white/10 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="break-words text-lg font-bold leading-tight">{countryFlag(p.nationality)} {p.name}</p>
              <p className="text-xs text-white/45">{p.age} años · {POSITION_MAP[p.position].label}</p>
              <p className="text-[11px] text-white/35">{p.playStyle} · {p.personality}</p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5 text-center">
            <div className="rounded-lg bg-white/5 p-1.5"><p className="text-[9px] uppercase text-white/35">Media</p><p className={`text-base font-bold ${ratingColor(p.overall)}`}>{p.overall}</p></div>
            <div className="rounded-lg bg-white/5 p-1.5"><p className="text-[9px] uppercase text-white/35">Pot.</p><p className={`text-base font-bold ${ratingColor(p.potential)}`}>{p.potential}</p></div>
            <div className="rounded-lg bg-white/5 p-1.5"><p className="text-[9px] uppercase text-white/35">Clase</p><p className={`mx-auto mt-0.5 w-fit rounded px-1.5 text-xs font-black ${CLASS_STYLE[p.potentialClass]}`}>{p.potentialClass}</p></div>
            <div className="rounded-lg bg-white/5 p-1.5"><p className="text-[9px] uppercase text-white/35">Valor</p><p className="truncate text-xs font-bold leading-6">{money(p.value)}</p></div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-[10px] uppercase text-white/30">
            <div>Forma<Bar value={p.form} /></div>
            <div>Moral<Bar value={p.morale} /></div>
            <div>Físico<Bar value={p.fitness} /></div>
          </div>

          <div className="space-y-3">
            {ATTRIBUTE_GROUPS.filter((g) => (p.position === "GK" ? true : g.key !== "goalkeeping")).map((g) => (
              <div key={g.key}>
                <h4 className="mb-1 text-[10px] font-bold uppercase tracking-wider text-turf-300/80">{g.label}</h4>
                <div className="space-y-1">
                  {g.attrs.map((k) => (
                    <div key={k} className="flex items-center gap-2">
                      <span className="w-24 shrink-0 truncate text-[11px] text-white/50">{ATTRIBUTE_LABELS[k]}</span>
                      <Bar value={p.attributes[k]} className="min-w-0 flex-1" />
                      <span className={`w-6 shrink-0 text-right text-[11px] font-bold tabular-nums ${ratingColor(p.attributes[k])}`}>{p.attributes[k]}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => { const id = p.id; onClose(); navigate(`/jugador/${id}`); }}>Ficha completa</Button>
            <Button variant="outline" onClick={onClose}>Cerrar</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
