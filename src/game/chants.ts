/** Cánticos de la afición (texto original) */
export const CHANTS: { key: string; label: string; icon: string; line: string }[] = [
  { key: "fuego", label: "Fuego en la grada", icon: "🔥", line: "¡Arde la grada, arde el estadio, hoy no nos para nadie!" },
  { key: "olas", label: "Las olas del hincha", icon: "🌊", line: "¡Ole, ole, ole, la ola sube y el equipo no cae!" },
  { key: "tambor", label: "Tambores de barrio", icon: "🥁", line: "¡Pum, pum, pum! ¡Que suene el tambor, que este gol es de todos!" },
  { key: "orgullo", label: "Orgullo del club", icon: "🦁", line: "¡Somos de aquí y no nos rendimos, vamos, vamos por la victoria!" },
  { key: "fiesta", label: "Fiesta eterna", icon: "🎉", line: "¡Canta, salta y baila, que esta noche el gol se celebra!" },
];
export function chantOf(key?: string) { return CHANTS.find((c) => c.key === key) ?? null; }
