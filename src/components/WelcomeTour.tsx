/**
 * Tutorial de bienvenida: 5 pasos cortos la primera vez que entras con un club.
 * Se puede volver a abrir desde Ajustes (evento "gp:open-tour").
 */
import { useEffect, useState } from "react";
import { Modal, Button } from "@/components/ui";
import { navigate } from "@/lib/router";

const KEY = "gp_tour_done_v1";

const STEPS: { icon: string; title: string; text: string; go?: { to: string; label: string } }[] = [
  { icon: "👋", title: "Bienvenido a Gestor Pro", text: "Eres el manager de un club. El juego sigue corriendo aunque cierres la app: pasan 3 días de juego por cada día real.", },
  { icon: "📋", title: "Arma tu equipo", text: "En Plantilla ves a tus jugadores (toca el gráfico para ver sus estadísticas). En Alineación eliges formación y titulares, y luego tocas Guardar.", go: { to: "/alineacion", label: "Ir a Alineación" } },
  { icon: "⚽", title: "Juega tus partidos", text: "En Liga y partidos juegas la jornada. Antes de cada partido revisa la alineación y el estado físico de tus jugadores.", go: { to: "/liga", label: "Ir a Liga" } },
  { icon: "🛒", title: "Ficha y vende", text: "En Mercado salen jugadores nuevos cada 2 días. Puedes negociar, pagar la cláusula, pedir cesiones con opción de compra y vender a los tuyos.", go: { to: "/mercado", label: "Ir al Mercado" } },
  { icon: "🏆", title: "Crece con tu club", text: "Cuida las finanzas, sube jugadores de la Academia, juega Copas, Torneos de managers y Ligas con amigos. ¡Éxitos!" },
];

export function WelcomeTour() {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);

  useEffect(() => {
    try { if (!localStorage.getItem(KEY)) setOpen(true); } catch { /* sin almacenamiento */ }
    const onOpen = () => { setI(0); setOpen(true); };
    window.addEventListener("gp:open-tour", onOpen);
    return () => window.removeEventListener("gp:open-tour", onOpen);
  }, []);

  function close() {
    try { localStorage.setItem(KEY, "1"); } catch { /* ignorar */ }
    setOpen(false);
  }

  const s = STEPS[i];
  const last = i === STEPS.length - 1;
  return (
    <Modal open={open} onClose={close}>
      <div className="space-y-4 text-center">
        <div className="text-5xl">{s.icon}</div>
        <h3 className="text-lg font-black">{s.title}</h3>
        <p className="text-sm leading-relaxed text-white/60">{s.text}</p>
        <div className="flex justify-center gap-1.5">
          {STEPS.map((_, k) => (
            <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-5 bg-turf-400" : "w-1.5 bg-white/20"}`} />
          ))}
        </div>
        {s.go && (
          <Button variant="outline" className="w-full" onClick={() => { close(); navigate(s.go!.to); }}>{s.go.label}</Button>
        )}
        <div className="flex gap-2">
          {i > 0 ? <Button variant="ghost" onClick={() => setI(i - 1)}>Atrás</Button> : <Button variant="ghost" onClick={close}>Saltar</Button>}
          <Button className="flex-1" onClick={() => (last ? close() : setI(i + 1))}>{last ? "¡A jugar!" : "Siguiente"}</Button>
        </div>
      </div>
    </Modal>
  );
}
