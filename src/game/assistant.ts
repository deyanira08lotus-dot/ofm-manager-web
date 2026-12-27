/**
 * src/game/assistant.ts — Consejos del entrenador asistente antes de cada partido.
 * Mezcla rival, clima, estado físico, lesiones y forma de tu plantilla.
 */
import type { Player, Tactics } from "@/types";
import { RIVAL_STYLES, type RivalStyleKey } from "./rivals";
import type { WeatherInfo } from "./weather";

export interface Tip { icon: string; text: string }

export function assistantTips(params: {
  players: Player[];
  tactics: Tactics;
  rivalStyle: RivalStyleKey | null;
  rivalName: string | null;
  weather: WeatherInfo | null;
  home: boolean | null;
}): Tip[] {
  const { players, tactics, rivalStyle, rivalName, weather, home } = params;
  const tips: Tip[] = [];
  const ids = new Set(Object.values(tactics.lineup).filter(Boolean) as string[]);
  const starters = players.filter((p) => ids.has(p.id));

  if (rivalStyle && rivalName) tips.push({ icon: RIVAL_STYLES[rivalStyle].icon, text: `${rivalName}: ${RIVAL_STYLES[rivalStyle].tip}` });

  if (weather) {
    if (weather.kind === "lluvia") tips.push({ icon: "🌧️", text: "Césped mojado: mejor pase corto y cuidado con los pelotazos; el balón correrá más." });
    else if (weather.kind === "calor") tips.push({ icon: "🥵", text: "Calor fuerte: el cansancio llegará antes. Prepara cambios pronto, sobre todo para los volantes." });
    else if (weather.kind === "viento") tips.push({ icon: "💨", text: "Viento: evita el juego largo y los centros altos; mejor por abajo." });
    else if (weather.kind === "frio") tips.push({ icon: "🥶", text: "Frío: los músculos tardan en entrar; sal con intensidad desde el inicio." });
  }

  const tired = starters.filter((p) => p.fitness < 60).sort((a, b) => a.fitness - b.fitness);
  if (tired.length) tips.push({ icon: "😮‍💨", text: `${tired.slice(0, 2).map((p) => p.name).join(" y ")} llega${tired.length > 1 ? "n" : ""} justo${tired.length > 1 ? "s" : ""} de físico. Considera descansarlo${tired.length > 1 ? "s" : ""} o cambiarlo${tired.length > 1 ? "s" : ""} antes del 60'.` });

  const hurtInXI = players.filter((p) => ids.has(p.id) && p.injury && p.injury.daysOut > 0);
  if (hurtInXI.length) tips.push({ icon: "🚑", text: `${hurtInXI[0].name} está lesionado y figura en tu once. Cámbialo antes de jugar.` });

  const hot = starters.filter((p) => p.form >= 75).sort((a, b) => b.form - a.form)[0];
  if (hot) tips.push({ icon: "🔥", text: `${hot.name} está en gran forma: apóyate en él.` });
  const cold = starters.filter((p) => p.form <= 35).sort((a, b) => a.form - b.form)[0];
  if (cold) tips.push({ icon: "🧊", text: `${cold.name} anda mal de forma; si tienes alternativa, dale descanso.` });

  const bench = players.filter((p) => !ids.has(p.id) && p.status === "active" && !(p.injury && p.injury.daysOut > 0));
  if (bench.length < 5) tips.push({ icon: "🪑", text: "Tienes pocos suplentes sanos; cuida a los titulares." });

  if (home === false) tips.push({ icon: "🚌", text: "Juegas fuera: la grada rival presiona. Un inicio prudente suele ayudar." });
  if (home === true) tips.push({ icon: "🏟️", text: "Juegas en casa: tu gente empuja. Puedes salir a presionar alto." });

  return tips.slice(0, 5);
}
