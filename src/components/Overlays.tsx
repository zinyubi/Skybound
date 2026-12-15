import { useState } from 'react';
import { Home, Play, RotateCcw, Save, Settings, X } from 'lucide-react';
import { DebugTelemetry, HUDSnapshot } from '../game/HUDManager';

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}

export function PauseMenu({
  onResume,
  onRestart,
  onSaveGame,
  onOpenSettings,
  onMainMenu,
}: {
  onResume: () => void;
  onRestart: () => void;
  onSaveGame: () => boolean;
  onOpenSettings: () => void;
  onMainMenu: () => void;
}) {
  const [savedNotice, setSavedNotice] = useState(false);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#04101a]/75 p-4">
      <div className="w-full max-w-sm border border-[#78FFAB]/50 bg-[#061624] p-6 text-[#e6fff2]">
        <div className="font-hud text-[11px] tracking-[0.28em] text-[#42D98B]">FLIGHT SUSPENDED</div>
        <h2 className="mt-1 text-2xl font-bold tracking-[0.2em] text-white">PAUSED</h2>

        <div className="mt-6 flex flex-col gap-2.5 font-hud">
          <button
            type="button"
            onClick={onResume}
            className="flex items-center justify-center gap-2 border border-[#78FFAB] bg-[#78FFAB] py-2.5 text-xs font-bold tracking-[0.2em] text-[#041812] hover:bg-[#9effc3] cursor-pointer"
          >
            <Play className="h-3.5 w-3.5 fill-current" /> RESUME FLIGHT
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="flex items-center justify-center gap-2 border border-[#78FFAB]/45 bg-[#092030] py-2.5 text-xs font-semibold tracking-[0.18em] text-[#e6fff2] hover:border-[#78FFAB] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#78FFAB]" /> RESTART FLIGHT
          </button>
          <button
            type="button"
            onClick={() => {
              const ok = onSaveGame();
              if (ok) {
                setSavedNotice(true);
                setTimeout(() => setSavedNotice(false), 2000);
              }
            }}
            className="flex items-center justify-center gap-2 border border-[#78FFAB]/45 bg-[#092030] py-2.5 text-xs font-semibold tracking-[0.18em] text-[#e6fff2] hover:border-[#78FFAB] cursor-pointer"
          >
            <Save className="h-3.5 w-3.5 text-[#78FFAB]" />
            {savedNotice ? 'FLIGHT SAVED!' : 'SAVE GAME'}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center justify-center gap-2 border border-white/20 bg-[#092030] py-2.5 text-xs font-semibold tracking-[0.18em] text-[#e6fff2] hover:border-[#78FFAB] cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5 text-[#42D98B]" /> SETTINGS
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="mt-1 flex items-center justify-center gap-2 border border-[#FF785C]/45 bg-[#241012] py-2.5 text-xs font-semibold tracking-[0.18em] text-[#FF785C] hover:border-[#FF785C] cursor-pointer"
          >
            <Home className="h-3.5 w-3.5" /> RETURN TO MAIN MENU
          </button>
        </div>
      </div>
    </div>
  );
}

export function GameOverModal({
  hud,
  onRestart,
  onMainMenu,
}: {
  hud: HUDSnapshot;
  onRestart: () => void;
  onMainMenu: () => void;
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0e0608]/80 p-4">
      <div className="w-full max-w-md border border-[#FF785C]/65 bg-[#0b141e] p-7 text-[#e6fff2]">
        <div className="font-hud text-[11px] tracking-[0.28em] text-[#FF785C]">AIRCRAFT LOST</div>
        <h2 className="mt-1 text-3xl font-bold tracking-[0.18em] text-white">MISSION OVER</h2>

        <div className="mt-6 grid grid-cols-2 gap-3 font-hud">
          <div className="border border-white/10 bg-[#06101a] p-3">
            <div className="text-[10px] tracking-widest text-[#8db9a7]">FINAL SCORE</div>
            <div className="mt-1 text-2xl font-bold text-[#78FFAB]">{hud.score}</div>
          </div>
          <div className="border border-white/10 bg-[#06101a] p-3">
            <div className="text-[10px] tracking-widest text-[#8db9a7]">WAVES SURVIVED</div>
            <div className="mt-1 text-2xl font-bold text-white">{Math.max(0, hud.wave - 1)}</div>
          </div>
          <div className="border border-white/10 bg-[#06101a] p-3">
            <div className="text-[10px] tracking-widest text-[#8db9a7]">ENEMIES DEFEATED</div>
            <div className="mt-1 text-2xl font-bold text-[#FF785C]">{hud.enemiesDefeated}</div>
          </div>
          <div className="border border-white/10 bg-[#06101a] p-3">
            <div className="text-[10px] tracking-widest text-[#8db9a7]">FLIGHT DURATION</div>
            <div className="mt-1 text-2xl font-bold text-white">{formatDuration(hud.flightTime)}</div>
          </div>
        </div>

        <div className="mt-6 flex gap-3 font-hud">
          <button
            type="button"
            onClick={onRestart}
            className="flex flex-1 items-center justify-center gap-2 border border-[#78FFAB] bg-[#78FFAB] py-2.5 text-xs font-bold tracking-[0.2em] text-[#041812] hover:bg-[#9effc3] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" /> RESTART
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="flex flex-1 items-center justify-center gap-2 border border-white/25 bg-[#091c2b] py-2.5 text-xs font-semibold tracking-[0.18em] text-white hover:border-[#78FFAB] cursor-pointer"
          >
            <Home className="h-3.5 w-3.5" /> MAIN MENU
          </button>
        </div>
      </div>
    </div>
  );
}

export function ControlsModal({ onClose }: { onClose: () => void }) {
  const bindings: Array<[string, string]> = [
    ['W / S', 'Pitch Down / Pitch Up (Pull Back for Loops)'],
    ['A / D', 'Roll Left / Roll Right (Barrel Rolls & Banking)'],
    ['Z / X', 'Yaw Left / Yaw Right'],
    ['Q / E', 'Decrease / Increase Engine Throttle'],
    ['Shift', 'Engage Afterburner Boost'],
    ['Space', 'Fire Energy Blasters (Hold for Continuous)'],
    ['C', 'Cycle Camera Modes (Chase, Nose, Orbit, Cinematic, Top-Down, Island)'],
    ['M', 'Open Interactive Tactical Island Map'],
    ['Escape', 'Pause / Resume Flight'],
    ['F3', 'Toggle Developer Debug Telemetry'],
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#04101a]/82 p-4">
      <div className="w-full max-w-lg border border-[#78FFAB]/45 bg-[#061624] p-6 text-[#e6fff2]">
        <div className="flex items-center justify-between border-b border-[#78FFAB]/25 pb-3">
          <div>
            <div className="font-hud text-[10px] tracking-[0.25em] text-[#42D98B]">FLIGHT MANUAL</div>
            <h2 className="text-xl font-bold tracking-[0.18em] text-white">CONTROLS</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border border-white/20 p-1.5 text-white/75 hover:border-[#78FFAB] hover:text-[#78FFAB] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-1.5 font-hud text-xs">
          {bindings.map(([key, desc]) => (
            <div
              key={key}
              className="flex items-center justify-between border border-white/10 bg-[#091c2b]/80 px-3 py-2"
            >
              <span className="font-bold text-[#78FFAB]">{key}</span>
              <span className="text-right text-[#cfeade]">{desc}</span>
            </div>
          ))}
        </div>

        <p className="mt-4 font-hud text-[11px] leading-relaxed text-[#8db9a7]">
          Touch / Android: Use the lower-left virtual joystick to pitch and roll, lower-right FIRE and BOOST buttons, and dedicated YAW / THROTTLE controls simultaneously with multi-touch.
        </p>
      </div>
    </div>
  );
}

export function DebugOverlay({ debug }: { debug: DebugTelemetry }) {
  return (
    <div className="pointer-events-none fixed top-16 left-4 z-40 border border-[#78FFAB]/45 bg-[#04121b]/85 px-3 py-2.5 font-hud text-[11px] leading-relaxed text-[#78FFAB]">
      <div className="mb-1 border-b border-[#78FFAB]/30 pb-1 font-bold tracking-widest">
        DEBUG TELEMETRY (F3)
      </div>
      <div>FPS: {debug.fps} ({debug.frameTimeMs} ms)</div>
      <div>TRIANGLES: {debug.triangles.toLocaleString()} · CALLS: {debug.drawCalls}</div>
      <div>ACTIVE CHUNKS: {debug.activeChunks}</div>
      <div>ENEMIES: {debug.activeEnemies} · PROJECTILES: {debug.activeProjectiles}</div>
      <div>VEL: [{debug.velocity.join(', ')}] m/s</div>
      <div>ALT: {debug.altitudeASL}m ASL / {debug.altitudeAGL}m AGL</div>
      <div>ROT (P/H/R): {debug.rotationDeg[0]}° / {debug.rotationDeg[1]}° / {debug.rotationDeg[2]}°</div>
      <div>SEED: {debug.seed} · STATE: {debug.gameState}</div>
    </div>
  );
}

export function GeneratingOverlay({
  progress,
  label,
}: {
  progress: number;
  label: string;
}) {
  const pct = Math.max(4, Math.min(100, Math.round(progress * 100)));
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#061522]/90 p-6">
      <div className="w-full max-w-md border border-[#78FFAB]/45 bg-[#071928] p-6 font-hud">
        <div className="text-xs tracking-[0.25em] text-[#42D98B]">SKYBOUND WORLD ENGINE</div>
        <div className="mt-1 text-lg font-bold tracking-[0.18em] text-white">
          GENERATING ARCHIPELAGO
        </div>
        <div className="mt-4 h-2 w-full bg-black/60">
          <div
            className="h-full bg-[#78FFAB] transition-[width] duration-150"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-[#78FFAB]">
          <span>{label}</span>
          <span>{pct}%</span>
        </div>
      </div>
    </div>
  );
}
