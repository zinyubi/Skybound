import { useEffect } from 'react';
import {
  Compass,
  Crosshair,
  FolderOpen,
  Gamepad2,
  Globe,
  Play,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { GameConfig, GameMode } from '../game/config';
import { ConfigTab } from './WorldGeneratorPanel';

interface MainMenuProps {
  config: GameConfig;
  hasSave: boolean;
  onStartFlight: (mode: GameMode) => void;
  onOpenConfigTab: (tab: ConfigTab) => void;
  onOpenControls: () => void;
  onLoadGame: () => void;
}

export function MainMenu({
  config,
  hasSave,
  onStartFlight,
  onOpenConfigTab,
  onOpenControls,
  onLoadGame,
}: MainMenuProps) {
  // Enter or Space quickly launches Start Flight from the Title Screen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        if (document.activeElement?.tagName === 'BUTTON') return;
        e.preventDefault();
        onStartFlight('combat');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStartFlight]);

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-6 sm:p-10">
      {/* Subtle dark atmospheric gradient on the left edge only so the live island sweeps across 70% of the screen */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(95deg, rgba(6, 18, 28, 0.82) 0%, rgba(6, 18, 28, 0.42) 38%, rgba(6, 18, 28, 0.0) 72%)',
        }}
      />

      {/* Top Left: Bespoke Inline SVG Title Lockup */}
      <div className="pointer-events-auto max-w-md pt-2">
        <div className="flex items-center gap-3">
          <svg
            width="44"
            height="44"
            viewBox="0 0 48 48"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path
              d="M24 5L31 20L45 25L31 28L28 43L24 34L20 43L17 28L3 25L17 20L24 5Z"
              fill="#78FFAB"
              fillOpacity="0.18"
              stroke="#78FFAB"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path d="M24 11V31" stroke="#FF6B2B" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="24" cy="24" r="3" fill="#78FFAB" />
          </svg>
          <div>
            <h1 className="text-4xl sm:text-5xl font-bold tracking-[0.22em] text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]">
              SKYBOUND
            </h1>
            <div className="font-hud text-[11px] tracking-[0.28em] text-[#78FFAB] hud-glow">
              {config.general.worldName.toUpperCase()} · SEED {config.general.seed}
            </div>
          </div>
        </div>

        {/* Clean Minimalist Navigation Column */}
        <div className="mt-8 flex w-68 flex-col gap-2">
          <button
            type="button"
            onClick={() => onStartFlight('combat')}
            className="group flex items-center justify-between border border-[#78FFAB] bg-[#082c21]/85 px-4 py-3 text-left text-sm font-bold tracking-[0.2em] text-[#78FFAB] transition-colors hover:bg-[#78FFAB] hover:text-[#041812] cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Play className="h-4 w-4 fill-current" />
              START FLIGHT
            </span>
            <span className="font-hud text-[10px] opacity-75">ENTER</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onStartFlight('combat')}
              className="flex items-center gap-2 border border-[#78FFAB]/45 bg-[#071c28]/75 px-3 py-2.5 text-xs font-semibold tracking-wider text-[#e6fff2] transition-colors hover:border-[#78FFAB] hover:bg-[#0e3242]/85 cursor-pointer"
            >
              <Crosshair className="h-3.5 w-3.5 text-[#FF785C]" />
              COMBAT MODE
            </button>
            <button
              type="button"
              onClick={() => onStartFlight('freeflight')}
              className="flex items-center gap-2 border border-[#78FFAB]/45 bg-[#071c28]/75 px-3 py-2.5 text-xs font-semibold tracking-wider text-[#e6fff2] transition-colors hover:border-[#78FFAB] hover:bg-[#0e3242]/85 cursor-pointer"
            >
              <Compass className="h-3.5 w-3.5 text-[#78FFAB]" />
              FREE FLIGHT
            </button>
          </div>

          <button
            type="button"
            onClick={() => onOpenConfigTab('GENERAL')}
            className="flex items-center gap-2.5 border border-white/20 bg-[#071c28]/75 px-3.5 py-2.5 text-xs font-semibold tracking-[0.14em] text-[#e6fff2] transition-colors hover:border-[#78FFAB]/70 hover:text-[#78FFAB] cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 text-[#42D98B]" />
            WORLD GENERATOR
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onOpenConfigTab('AIRCRAFT')}
              className="flex items-center gap-2 border border-white/20 bg-[#071c28]/75 px-3 py-2.5 text-xs font-semibold tracking-wider text-[#e6fff2] transition-colors hover:border-[#78FFAB]/70 hover:text-[#78FFAB] cursor-pointer"
            >
              <Sliders className="h-3.5 w-3.5 text-[#42D98B]" />
              AIRCRAFT
            </button>
            <button
              type="button"
              onClick={() => onOpenConfigTab('GRAPHICS')}
              className="flex items-center gap-2 border border-white/20 bg-[#071c28]/75 px-3 py-2.5 text-xs font-semibold tracking-wider text-[#e6fff2] transition-colors hover:border-[#78FFAB]/70 hover:text-[#78FFAB] cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#42D98B]" />
              GRAPHICS
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenControls}
              className="flex items-center gap-2 border border-white/20 bg-[#071c28]/75 px-3 py-2.5 text-xs font-semibold tracking-wider text-[#e6fff2] transition-colors hover:border-[#78FFAB]/70 hover:text-[#78FFAB] cursor-pointer"
            >
              <Gamepad2 className="h-3.5 w-3.5 text-[#42D98B]" />
              CONTROLS
            </button>
            <button
              type="button"
              onClick={onLoadGame}
              disabled={!hasSave}
              className={`flex items-center gap-2 border px-3 py-2.5 text-xs font-semibold tracking-wider transition-colors ${
                hasSave
                  ? 'border-[#78FFAB]/50 bg-[#071c28]/75 text-[#78FFAB] hover:bg-[#0f362c]/85 cursor-pointer'
                  : 'border-white/10 bg-[#071c28]/40 text-white/35 cursor-not-allowed'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              LOAD GAME
            </button>
          </div>
        </div>
      </div>

      {/* Bottom single flat control hint line */}
      <div className="pointer-events-none font-hud text-[11px] tracking-wider text-[#e6fff2]/80 drop-shadow">
        W/S Pitch · A/D Roll · Z/X Yaw · Q/E Throttle · Shift Boost · Space Fire · C Camera · M Map · Esc Pause
      </div>
    </div>
  );
}
