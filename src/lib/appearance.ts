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
