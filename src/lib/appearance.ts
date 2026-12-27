/**
 * Apariencia: tema claro/oscuro y tamaño de letra. Se guarda en el dispositivo
 * y se aplica antes de pintar la app para evitar parpadeos.
 */
export type ThemeMode = "claro" | "oscuro";
export type FontScale = "normal" | "grande" | "muy-grande";

const KT = "gp_theme";
const KF = "gp_fontscale";

export function getTheme(): ThemeMode {
  try { return localStorage.getItem(KT) === "oscuro" ? "oscuro" : "claro"; } catch { return "claro"; }
}
export function getFontScale(): FontScale {
  try {
    const v = localStorage.getItem(KF);
    return v === "grande" || v === "muy-grande" ? v : "normal";
  } catch { return "normal"; }
}

export function applyAppearance(theme: ThemeMode = getTheme(), fs: FontScale = getFontScale()): void {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme === "oscuro" ? "dark" : "light");
  root.setAttribute("data-fs", fs);
  root.setAttribute("data-cb", getColorblind() ? "1" : "0");
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "oscuro" ? "#0b1220" : "#f3f6fa");
}

export function setTheme(theme: ThemeMode): void {
  try { localStorage.setItem(KT, theme); } catch { /* sin almacenamiento */ }
  applyAppearance(theme, getFontScale());
}
export function setFontScale(fs: FontScale): void {
  try { localStorage.setItem(KF, fs); } catch { /* sin almacenamiento */ }
  applyAppearance(getTheme(), fs);
}

/* Modo daltónico (verde/rojo -> azul/naranja) y lectura en voz alta del relato */
const KC = "gp_cb", KV = "gp_voice";
export function getColorblind(): boolean { try { return localStorage.getItem(KC) === "1"; } catch { return false; } }
export function setColorblind(on: boolean): void {
  try { localStorage.setItem(KC, on ? "1" : "0"); } catch { /* sin almacenamiento */ }
  document.documentElement.setAttribute("data-cb", on ? "1" : "0");
}
export function voiceEnabled(): boolean { try { return localStorage.getItem(KV) === "1"; } catch { return false; } }
export function setVoiceEnabled(on: boolean): void {
  try { localStorage.setItem(KV, on ? "1" : "0"); } catch { /* sin almacenamiento */ }
  if (!on && typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}
export function speak(text: string): void {
  if (!voiceEnabled() || typeof speechSynthesis === "undefined") return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "es-ES"; u.rate = 1.05;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch { /* sin voz */ }
}
