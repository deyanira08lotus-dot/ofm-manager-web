/**
 * src/pages/SettingsPage.tsx — estado de conexión, guía de configuración y datos de la cuenta.
 */
import { AlertTriangle, CheckCircle2, Cloud, Database, GitBranch, Rocket, Trash2, XCircle } from "lucide-react";
import { useRef, useState } from "react";
import { notificationStatus, requestNotifications, usePwa } from "@/lib/pwa";
import { feedback, setSfxEnabled, setVibrationEnabled, sfxEnabled, vibrationEnabled } from "@/lib/sfx";
import { backupFileName, buildBackup, parseBackup, restoreBackup, type BackupFile } from "@/lib/backup";
import { Button, Card } from "@/components/ui";
import { getColorblind, setColorblind, voiceEnabled, setVoiceEnabled, getFontScale, getTheme, setFontScale, setTheme, type FontScale, type ThemeMode } from "@/lib/appearance";
import { useGame } from "@/state/GameContext";
import { firebaseConfig, firebaseConfigured, useCloudFunctions } from "@/lib/firebase";
import { GAME_CONFIG } from "@/game/config";
import { formatGameDate, gameNow, seasonIdOf } from "@/game/time";

const ENV_VARS = [
  ["VITE_FIREBASE_API_KEY", firebaseConfig.apiKey],
  ["VITE_FIREBASE_AUTH_DOMAIN", firebaseConfig.authDomain],
  ["VITE_FIREBASE_PROJECT_ID", firebaseConfig.projectId],
  ["VITE_FIREBASE_STORAGE_BUCKET", firebaseConfig.storageBucket],
  ["VITE_FIREBASE_MESSAGING_SENDER_ID", firebaseConfig.messagingSenderId],
  ["VITE_FIREBASE_APP_ID", firebaseConfig.appId],
];

export default function SettingsPage() {
  const { profile, mode, logout, user, club, addTestFunds } = useGame();

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-black">Ajustes y conexión</h1>
        <p className="text-sm text-white/45">Estado del backend, reloj del mundo y guía de publicación.</p>
      </header>

      <AppearanceCard />

      <SoundCard />

      {user && <BackupCard uid={user.uid} clubName={club?.name ?? null} />}

      <InstallCard />

      <Card title="Tutorial">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-white/55">Repasa la guía rápida de 5 pasos.</p>
          <Button variant="outline" onClick={() => window.dispatchEvent(new Event("gp:open-tour"))}>Ver tutorial</Button>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><Database size={15} /> Backend</span>}
              subtitle={mode === "firebase" ? "Conectado a Firebase" : "Modo local (navegador)"}>
          <div className={`mb-4 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
            firebaseConfigured ? "border-turf-500/30 bg-turf-500/10 text-turf-200" : "border-amber-500/30 bg-amber-500/10 text-amber-200"}`}>
            {firebaseConfigured ? <CheckCircle2 size={15} className="mt-0.5" /> : <AlertTriangle size={15} className="mt-0.5" />}
            <span>
              {firebaseConfigured
                ? `Firestore, Auth y Storage activos. Cloud Functions: ${useCloudFunctions ? "activadas" : "desactivadas (escritura por lote con reglas)"}.`
                : "Sin claves de Firebase: los datos se guardan solo en este navegador. Añade las variables de entorno para jugar online."}
            </span>
          </div>
          <ul className="space-y-1.5 text-xs">
            {ENV_VARS.map(([k, v]) => (
              <li key={k} className="flex items-center justify-between rounded-lg bg-white/4 px-3 py-2">
                <code className="text-white/60">{k}</code>
                {v ? <CheckCircle2 size={14} className="text-turf-400" /> : <XCircle size={14} className="text-rose-400" />}
              </li>
            ))}
          </ul>
        </Card>

        <Card title={<span className="flex items-center gap-2"><Cloud size={15} /> Reloj del mundo</span>} subtitle="El juego avanza aunque cierres la app">
          <dl className="space-y-2 text-sm">
            {[
              ["Fecha de juego", formatGameDate(gameNow(), { long: true })],
              ["Temporada", seasonIdOf(gameNow())],
              ["Velocidad", "Tiempo real (hora de Chile)"],
              ["Inicio del mundo", formatGameDate(GAME_CONFIG.gameEpochISO, { long: true })],
              ["Versión", GAME_CONFIG.version],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between border-b border-white/5 pb-2">
                <dt className="text-white/45">{k}</dt><dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <Card title="Cómo conectar tu propio Firebase (paso a paso)">
        <ol className="space-y-3 text-sm text-white/60">
          {[
            "Entra en console.firebase.google.com y pulsa «Crear un proyecto». Ponle el nombre que quieras (ej. futbol-manager).",
            "En el menú Compilación → Authentication → Empezar → pestaña «Sign-in method» → activa «Correo electrónico/contraseña».",
            "En Compilación → Firestore Database → Crear base de datos → modo producción → región europe-west (o la más cercana).",
            "En Compilación → Storage → Empezar (mismas reglas por defecto).",
            "Ve a Configuración del proyecto (rueda dentada) → «Tus aplicaciones» → icono web </> → registra la app y copia el objeto firebaseConfig.",
            "En la raíz del proyecto crea un archivo .env con las variables VITE_FIREBASE_* (tienes la plantilla en .env.example).",
            "Copia el contenido de firebase/firestore.rules y firebase/storage.rules en las pestañas «Reglas» de Firestore y Storage y publica.",
            "Opcional (recomendado): despliega las Cloud Functions de firebase/functions y pon VITE_USE_CLOUD_FUNCTIONS=true.",
          ].map((t, i) => (
            <li key={i} className="flex gap-3 rounded-xl bg-white/4 p-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-turf-500 text-xs font-bold text-ink-950">{i + 1}</span>
              {t}
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><GitBranch size={15} /> GitHub</span>}>
          <ol className="space-y-2 text-sm text-white/60">
            <li>1. Crea una cuenta en github.com y un repositorio nuevo (privado o público).</li>
            <li>2. Sube el proyecto: puedes arrastrar la carpeta en «uploading an existing file» o usar GitHub Desktop.</li>
            <li>3. <b>Nunca subas el archivo .env</b> (ya está en .gitignore).</li>
          </ol>
        </Card>
        <Card title={<span className="flex items-center gap-2"><Rocket size={15} /> Netlify</span>}>
          <ol className="space-y-2 text-sm text-white/60">
            <li>1. Entra en netlify.com → «Add new site» → «Import an existing project» → GitHub.</li>
            <li>2. Build command: <code className="rounded bg-white/8 px-1">npm run build</code> · Publish directory: <code className="rounded bg-white/8 px-1">dist</code>.</li>
            <li>3. En «Environment variables» añade las mismas VITE_FIREBASE_*.</li>
            <li>4. Deploy. Cada push a GitHub republica el sitio automáticamente.</li>
            <li>5. En Firebase → Authentication → Settings → «Dominios autorizados», añade tu dominio de Netlify.</li>
          </ol>
        </Card>
      </div>

      {club?.name === "Giant Killing" && (
        <Card title="🧪 Pruebas de fichajes" subtitle="Solo para tu club de pruebas">
          <button className="btn-primary w-full" onClick={() => addTestFunds(30_000_000)}>
            Añadir 30 M € al club
          </button>
        </Card>
      )}

      <Card title="Cuenta" subtitle={profile?.email}>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => logout()}>Cerrar sesión</Button>
          {mode === "local" && (
            <Button variant="danger" onClick={() => { if (confirm("¿Borrar todos los datos locales? Esta acción no se puede deshacer.")) { localStorage.clear(); location.reload(); } }}>
              <Trash2 size={15} /> Borrar datos locales
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}


function AppearanceCard() {
  const [theme, setT] = useState<ThemeMode>(getTheme());
  const [fs, setF] = useState<FontScale>(getFontScale());
  const [cb, setCb] = useState(getColorblind());
  const [vo, setVo] = useState(voiceEnabled());
  const pick = (cur: string, val: string, label: string, onClick: () => void) => (
    <button key={val} onClick={onClick}
            className={`flex-1 rounded-xl border px-2 py-2.5 text-sm font-semibold transition ${cur === val ? "border-turf-500 bg-turf-500/15 text-turf-300" : "border-white/10 text-white/60 hover:bg-white/5"}`}>
      {label}
    </button>
  );
  return (
    <Card title="Apariencia" subtitle="Se guarda en este dispositivo">
      <div className="space-y-4">
        <div>
          <p className="mb-1.5 text-xs text-white/45">Tema</p>
          <div className="flex gap-2">
            {pick(theme, "claro", "☀️ Claro", () => { setTheme("claro"); setT("claro"); })}
            {pick(theme, "oscuro", "🌙 Oscuro", () => { setTheme("oscuro"); setT("oscuro"); })}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-xs text-white/45">Tamaño de letra</p>
          <div className="flex gap-2">
            {pick(fs, "normal", "Normal", () => { setFontScale("normal"); setF("normal"); })}
            {pick(fs, "grande", "Grande", () => { setFontScale("grande"); setF("grande"); })}
            {pick(fs, "muy-grande", "Muy grande", () => { setFontScale("muy-grande"); setF("muy-grande"); })}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-xs text-white/45">Accesibilidad</p>
          <div className="flex gap-2">
            {pick(cb ? "on" : "off", "on", cb ? "🎨 Daltónico: sí" : "🎨 Daltónico: no", () => { setColorblind(!cb); setCb(!cb); })}
            {pick(vo ? "on" : "off", "on", vo ? "🔊 Voz: sí" : "🔊 Voz: no", () => { const v = !vo; setVoiceEnabled(v); setVo(v); })}
          </div>
          <p className="mt-1 text-[11px] text-white/35">Daltónico cambia verde/rojo por azul/naranja. Voz lee en alto el relato de los partidos en vivo.</p>
        </div>
      </div>
    </Card>
  );
}


function BackupCard({ uid, clubName }: { uid: string; clubName: string | null }) {
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [paste, setPaste] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  async function download() {
    setBusy(true); setMsg(null);
    try {
      const b = await buildBackup(uid);
      const text = JSON.stringify(b);
      const name = backupFileName({ name: clubName ?? "club" });
      const blob = new Blob([text], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setMsg({ text: `Respaldo descargado: ${name}. Guárdalo en un lugar seguro (Drive, WhatsApp, correo).`, ok: true });
    } catch (e) { setMsg({ text: (e as Error).message, ok: false }); }
    finally { setBusy(false); }
  }

  async function copy() {
    setBusy(true); setMsg(null);
    try {
      const b = await buildBackup(uid);
      await navigator.clipboard.writeText(JSON.stringify(b));
      setMsg({ text: "Respaldo copiado. Pégalo en un mensaje, nota o correo para guardarlo.", ok: true });
    } catch { setMsg({ text: "No se pudo copiar. Usa el botón de descargar.", ok: false }); }
    finally { setBusy(false); }
  }

  function prepare(text: string) {
    try { setPending(parseBackup(text)); setMsg(null); }
    catch (e) { setPending(null); setMsg({ text: (e as Error).message, ok: false }); }
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    prepare(await f.text());
    if (fileRef.current) fileRef.current.value = "";
  }

  async function restore() {
    if (!pending) return;
    setBusy(true); setMsg(null);
    try {
      await restoreBackup(uid, pending);
      setMsg({ text: "Respaldo restaurado. Reiniciando el juego…", ok: true });
      setTimeout(() => window.location.reload(), 1200);
    } catch (e) { setMsg({ text: (e as Error).message, ok: false }); setBusy(false); }
  }

  return (
    <Card title="Respaldo de tu progreso" subtitle="Guarda tu club para no perderlo si cambias de celular">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button onClick={download} disabled={busy}>Descargar respaldo</Button>
          <Button variant="outline" onClick={copy} disabled={busy}>Copiar respaldo</Button>
        </div>

        <div className="border-t border-white/8 pt-3">
          <p className="mb-2 text-xs font-semibold text-white/60">Restaurar desde un respaldo</p>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>Elegir archivo</Button>
          </div>
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={3} placeholder="…o pega aquí el respaldo copiado"
                    className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 p-2 text-xs outline-none focus:border-turf-500/60" />
          {paste.trim() && !pending && (
            <Button size="sm" variant="outline" className="mt-2" onClick={() => prepare(paste)}>Revisar texto pegado</Button>
          )}
        </div>

        {pending && (
          <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
            <p className="font-bold text-amber-200">⚠️ Esto reemplazará tu club actual</p>
            <p className="text-white/60">
              Respaldo de <b>{String((pending.data.club as { name?: string }).name ?? "club")}</b> · {pending.data.players.length} jugadores · guardado el{" "}
              {new Date(pending.exportedAt).toLocaleString("es-CL")}. Lo que tienes ahora se perderá (puedes descargar un respaldo actual antes).
            </p>
            <div className="flex gap-2">
              <Button size="sm" onClick={restore} disabled={busy}>Sí, restaurar</Button>
              <Button size="sm" variant="ghost" onClick={() => { setPending(null); setPaste(""); }}>Cancelar</Button>
            </div>
          </div>
        )}

        {msg && <p className={`text-xs ${msg.ok ? "text-turf-300" : "text-rose-300"}`}>{msg.text}</p>}
      </div>
    </Card>
  );
}


function SoundCard() {
  const [snd, setSnd] = useState(sfxEnabled());
  const [vib, setVib] = useState(vibrationEnabled());
  const [notif, setNotif] = useState<string>(notificationStatus());
  const canVibrate = typeof navigator !== "undefined" && "vibrate" in navigator;
  const row = (label: string, desc: string, on: boolean, toggle: () => void) => (
    <button onClick={toggle} className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 px-3 py-2.5 text-left hover:bg-white/5">
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-[11px] text-white/40">{desc}</span>
      </span>
      <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${on ? "bg-turf-500/20 text-turf-300" : "bg-white/8 text-white/40"}`}>{on ? "Activado" : "Silenciado"}</span>
    </button>
  );
  return (
    <Card title="Sonidos y vibración" subtitle="Se guarda en este dispositivo">
      <div className="space-y-2">
        {row("Efectos de sonido", "Monedas al fichar o cobrar, aviso de desafíos y pitido final.", snd, () => {
          const v = !snd; setSfxEnabled(v); setSnd(v); if (v) feedback.coin();
        })}
        {row("Vibración", canVibrate ? "Vibra al marcar un gol, al recibirlo y con los avisos." : "Tu dispositivo no permite vibración desde el navegador.", vib && canVibrate, () => {
          const v = !vib; setVibrationEnabled(v); setVib(v); if (v) feedback.alert();
        })}
      </div>
      {notificationStatus() !== "unsupported" && (
        <div className="mt-2">
          {row("Aviso antes del partido", notif === "granted" ? "Te avisamos 10 min antes del pitazo mientras el juego esté abierto en segundo plano." : "Toca para permitir avisos en este dispositivo.", notif === "granted", async () => {
            const r = await requestNotifications(); setNotif(r);
          })}
        </div>
      )}
      <p className="mt-2 text-[11px] text-white/35">El ambiente del estadio en los partidos en vivo se controla con su propio botón dentro del partido.</p>
    </Card>
  );
}


function InstallCard() {
  const pwa = usePwa();
  const [msg, setMsg] = useState<string | null>(null);
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const steps = isIos
    ? ["Abre esta página en Safari (no en otro navegador).", "Toca el botón Compartir (el cuadrado con la flecha hacia arriba).", "Baja y elige «Agregar a pantalla de inicio».", "Toca «Agregar». ¡Listo, tendrás el ícono del juego!"]
    : ["Abre esta página en Chrome.", "Toca los tres puntos (⋮) de arriba a la derecha.", "Elige «Instalar aplicación» o «Agregar a pantalla principal».", "Confirma con «Instalar». ¡Listo, tendrás el ícono del juego!"];
  return (
    <Card title="Instalar como app" subtitle="Ábrela desde tu pantalla de inicio, a pantalla completa">
      {pwa.installed ? (
        <p className="text-sm text-turf-300">✅ Ya la tienes instalada en este dispositivo.</p>
      ) : (
        <div className="space-y-3">
          {pwa.installable && (
            <Button onClick={async () => { const ok = await pwa.install(); setMsg(ok ? "Instalada. Búscala en tu pantalla de inicio." : "Instalación cancelada."); }}>
              Instalar ahora
            </Button>
          )}
          <p className="text-xs font-semibold text-white/60">{pwa.installable ? "Si el botón no funciona, hazlo a mano:" : isIos ? "Pasos en iPhone / iPad:" : "Pasos en Android:"}</p>
          <ol className="list-decimal space-y-1 pl-5 text-xs text-white/60">
            {steps.map((t) => <li key={t}>{t}</li>)}
          </ol>
          <p className="text-[11px] text-white/35">Ventajas: abre más rápido, sin barra del navegador y las caras ya descargadas funcionan sin gastar datos.</p>
          {msg && <p className="text-xs text-turf-300">{msg}</p>}
        </div>
      )}
    </Card>
  );
}
