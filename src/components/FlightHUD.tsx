import { Camera, Map as MapIcon, Pause, Volume2, VolumeX } from 'lucide-react';
import { CAMERA_MODE_LABELS } from '../game/CameraController';
import { HUDSnapshot } from '../game/HUDManager';
import { RadarCanvas } from './RadarCanvas';

interface FlightHUDProps {
  hud: HUDSnapshot;
  isTouchDevice: boolean;
  onPause: () => void;
  onCycleCamera: () => void;
  onOpenMap: () => void;
  onToggleMute: () => void;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function headingToCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

export function FlightHUD({
  hud,
  isTouchDevice,
  onPause,
  onCycleCamera,
  onOpenMap,
  onToggleMute,
}: FlightHUDProps) {
  const healthPct = Math.max(0, Math.min(100, Math.round((hud.health / Math.max(1, hud.maxHealth)) * 100)));
  const healthColor =
    healthPct <= 30 ? '#FF4141' : healthPct <= 60 ? '#FFB347' : '#78FFAB';

  // Compass tape ticks around current heading
  const compassTicks: Array<{ offsetPx: number; deg: number; label: string | null }> = [];
  const centerHeading = hud.headingDeg;
  const startDeg = Math.floor((centerHeading - 50) / 5) * 5;
  for (let d = startDeg; d <= centerHeading + 50; d += 5) {
    const diff = d - centerHeading;
    const normDeg = ((d % 360) + 360) % 360;
    let label: string | null = null;
    if (normDeg === 0) label = 'N';
    else if (normDeg === 45) label = 'NE';
    else if (normDeg === 90) label = 'E';
    else if (normDeg === 135) label = 'SE';
    else if (normDeg === 180) label = 'S';
    else if (normDeg === 225) label = 'SW';
    else if (normDeg === 270) label = 'W';
    else if (normDeg === 315) label = 'NW';
    else if (normDeg % 30 === 0) label = String(normDeg).padStart(3, '0');
    compassTicks.push({ offsetPx: diff * 2.5, deg: normDeg, label });
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden select-none">
      {/* Subtle red vignette flash on hull hit */}
      {hud.hullHitFlash && (
        <div
          className="fixed inset-0"
          style={{
            boxShadow: 'inset 0 0 95px rgba(255, 65, 65, 0.55)',
          }}
        />
      )}

      {/* TOP LEFT: Wave, Score, Remaining Enemies, Flight Time */}
      <div className="fixed top-3 left-3 sm:top-4 sm:left-5 flex flex-col gap-1 font-hud text-[#78FFAB] hud-glow">
        <div className="flex items-center gap-3 border-l-2 border-[#78FFAB]/80 bg-[#041812]/40 px-2.5 py-1.5">
          {hud.mode === 'combat' ? (
            <>
              <div>
                <div className="text-[9px] tracking-widest text-[#42D98B]">WAVE</div>
                <div className="text-lg font-bold leading-none">{String(hud.wave).padStart(2, '0')}</div>
              </div>
              <div className="h-6 w-px bg-[#42D98B]/30" />
              <div>
                <div className="text-[9px] tracking-widest text-[#42D98B]">SCORE</div>
                <div className="text-lg font-bold leading-none">{hud.score}</div>
              </div>
              <div className="h-6 w-px bg-[#42D98B]/30" />
              <div>
                <div className="text-[9px] tracking-widest text-[#FF785C]">HOSTILES</div>
                <div className="text-lg font-bold leading-none text-[#FF785C]">{hud.enemiesRemaining}</div>
              </div>
              <div className="h-6 w-px bg-[#42D98B]/30" />
            </>
          ) : (
            <>
              <div>
                <div className="text-[9px] tracking-widest text-[#42D98B]">MODE</div>
                <div className="text-sm font-bold leading-tight">FREE FLIGHT</div>
              </div>
              <div className="h-6 w-px bg-[#42D98B]/30" />
            </>
          )}
          <div>
            <div className="text-[9px] tracking-widest text-[#42D98B]">TIME</div>
            <div className="text-base font-semibold leading-none">{formatTime(hud.flightTime)}</div>
          </div>
        </div>
      </div>

      {/* TOP CENTER: Military Compass Heading Tape */}
      <div className="fixed top-2.5 left-1/2 -translate-x-1/2 flex flex-col items-center font-hud text-[#78FFAB] hud-glow">
        <div className="relative h-9 w-56 sm:w-72 overflow-hidden border-b border-[#78FFAB]/45 bg-[#041812]/35">
          <div className="absolute left-1/2 top-0 h-full w-0">
            {compassTicks.map((t, idx) => (
              <div
                key={`${t.deg}-${idx}`}
                className="absolute bottom-0 flex flex-col items-center"
                style={{ transform: `translateX(${t.offsetPx}px)` }}
              >
                {t.label && (
                  <span
                    className={`mb-0.5 text-[10px] font-semibold tracking-wider ${
                      t.label.length <= 2 ? 'text-[#78FFAB]' : 'text-[#42D98B]/85'
                    }`}
                  >
                    {t.label}
                  </span>
                )}
                <div
                  className={`w-px bg-[#78FFAB]/70 ${t.deg % 15 === 0 ? 'h-2.5' : 'h-1.5 opacity-55'}`}
                />
              </div>
            ))}
          </div>
          {/* Center pointer triangle */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 h-0 w-0 border-x-[5px] border-t-[6px] border-x-transparent border-t-[#78FFAB]" />
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 bg-[#041812]/55 px-2 py-0.5 text-[11px] font-bold tracking-widest border border-[#78FFAB]/40">
          <span>{String(hud.headingDeg).padStart(3, '0')}°</span>
          <span className="text-[#42D98B]">{headingToCardinal(hud.headingDeg)}</span>
        </div>
      </div>

      {/* TOP RIGHT: Compact Utility Controls (Camera, Map, Mute, Pause) */}
      <div className="pointer-events-auto fixed top-3 right-3 sm:top-4 sm:right-5 flex items-center gap-1.5 font-hud">
        <button
          type="button"
          onClick={onCycleCamera}
          title="Switch Camera (C)"
          className="flex items-center gap-1.5 border border-[#78FFAB]/45 bg-[#041812]/55 px-2.5 py-1.5 text-[11px] font-semibold tracking-wider text-[#78FFAB] transition-colors hover:bg-[#78FFAB]/20 cursor-pointer"
        >
          <Camera className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{CAMERA_MODE_LABELS[hud.cameraMode]}</span>
        </button>
        <button
          type="button"
          onClick={onOpenMap}
          title="World Map (M)"
          className="flex items-center gap-1.5 border border-[#78FFAB]/45 bg-[#041812]/55 px-2.5 py-1.5 text-[11px] font-semibold tracking-wider text-[#78FFAB] transition-colors hover:bg-[#78FFAB]/20 cursor-pointer"
        >
          <MapIcon className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">MAP</span>
        </button>
        <button
          type="button"
          onClick={onToggleMute}
          title="Toggle Audio"
          className="flex items-center justify-center border border-[#78FFAB]/45 bg-[#041812]/55 p-1.5 text-[#78FFAB] transition-colors hover:bg-[#78FFAB]/20 cursor-pointer"
        >
          {hud.muted ? <VolumeX className="h-3.5 w-3.5 text-[#FFB347]" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={onPause}
          title="Pause (Esc)"
          className="flex items-center gap-1 border border-[#78FFAB]/45 bg-[#041812]/55 px-2.5 py-1.5 text-[11px] font-semibold tracking-wider text-[#78FFAB] transition-colors hover:bg-[#78FFAB]/20 cursor-pointer"
        >
          <Pause className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">PAUSE</span>
        </button>
      </div>

      {/* CENTER: Minimal Crosshair, Horizontal Reference Marks & Hit Confirmation */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <svg width="140" height="80" viewBox="0 0 140 80" className="overflow-visible">
          {/* Outer subtle horizon wing reference lines */}
          <line x1="10" y1="40" x2="46" y2="40" stroke="#78FFAB" strokeOpacity="0.65" strokeWidth="1.25" />
          <line x1="46" y1="40" x2="46" y2="45" stroke="#78FFAB" strokeOpacity="0.65" strokeWidth="1.25" />
          <line x1="130" y1="40" x2="94" y2="40" stroke="#78FFAB" strokeOpacity="0.65" strokeWidth="1.25" />
          <line x1="94" y1="40" x2="94" y2="45" stroke="#78FFAB" strokeOpacity="0.65" strokeWidth="1.25" />

          {/* Small circular aiming reticle */}
          <circle
            cx="70"
            cy="40"
            r="14"
            fill="none"
            stroke="#78FFAB"
            strokeOpacity="0.72"
            strokeWidth="1.2"
            strokeDasharray="6 4"
          />
          <circle cx="70" cy="40" r="1.8" fill="#78FFAB" />

          {/* Crisp Hit Confirmation X flash */}
          {hud.hitConfirmed && (
            <g stroke="#78FFAB" strokeWidth="2.2">
              <line x1="59" y1="29" x2="65" y2="35" />
              <line x1="81" y1="29" x2="75" y2="35" />
              <line x1="59" y1="51" x2="65" y2="45" />
              <line x1="81" y1="51" x2="75" y2="45" />
            </g>
          )}
        </svg>
      </div>

      {/* ENEMY TRACKING BRACKETS & OFF-SCREEN DIRECTION ARROWS */}
      {hud.enemyMarkers.map((m) => (
        <div
          key={m.id}
          className="fixed -translate-x-1/2 -translate-y-1/2 font-hud"
          style={{
            left: `${m.x * 100}%`,
            top: `${m.y * 100}%`,
          }}
        >
          {m.onScreen ? (
            <div className="flex flex-col items-center">
              {/* Target bracket box */}
              <div className="relative h-9 w-9">
                <span className="absolute top-0 left-0 h-2.5 w-2.5 border-t-2 border-l-2 border-[#FF785C]" />
                <span className="absolute top-0 right-0 h-2.5 w-2.5 border-t-2 border-r-2 border-[#FF785C]" />
                <span className="absolute bottom-0 left-0 h-2.5 w-2.5 border-b-2 border-l-2 border-[#FF785C]" />
                <span className="absolute bottom-0 right-0 h-2.5 w-2.5 border-b-2 border-r-2 border-[#FF785C]" />
              </div>
              {/* Health bar */}
              <div className="mt-1 h-1 w-10 bg-black/60">
                <div
                  className="h-full bg-[#FF785C]"
                  style={{ width: `${Math.round(m.healthPct * 100)}%` }}
                />
              </div>
              {/* Distance readout */}
              <div className="mt-0.5 text-[10px] font-semibold text-[#FF785C] drop-shadow">
                {Math.round(m.distance)}m
              </div>
            </div>
          ) : (
            <div
              className="flex flex-col items-center"
              style={{ transform: `rotate(${m.edgeAngle}rad)` }}
            >
              <svg width="20" height="20" viewBox="0 0 20 20">
                <polygon points="18,10 5,4 8,10 5,16" fill="#FF785C" fillOpacity="0.9" />
              </svg>
            </div>
          )}
        </div>
      ))}

      {/* CENTER LEFT: Speed (km/h) */}
      <div className="fixed left-3 sm:left-7 top-1/2 -translate-y-1/2 flex items-center gap-2 font-hud text-[#78FFAB] hud-glow">
        <div className="flex flex-col items-end border-r-2 border-[#78FFAB]/70 bg-[#041812]/38 px-2.5 py-2">
          <span className="text-[9px] tracking-widest text-[#42D98B]">SPD</span>
          <span className="text-xl sm:text-2xl font-bold leading-none">{hud.speedKmh}</span>
          <span className="text-[9px] tracking-wider text-[#42D98B]">KM/H</span>
        </div>
      </div>

      {/* CENTER RIGHT: Altitude ASL & Ground Clearance AGL */}
      <div className="fixed right-3 sm:right-7 top-1/2 -translate-y-1/2 flex items-center gap-2 font-hud text-[#78FFAB] hud-glow">
        <div className="flex flex-col items-start border-l-2 border-[#78FFAB]/70 bg-[#041812]/38 px-2.5 py-2">
          <span className="text-[9px] tracking-widest text-[#42D98B]">ALT ASL</span>
          <span className="text-xl sm:text-2xl font-bold leading-none">{hud.altitudeASL}m</span>
          <span className="mt-1 text-[10px] tracking-wider text-[#42D98B]">
            AGL {hud.altitudeAGL}m
          </span>
        </div>
      </div>

      {/* CONTEXTUAL WARNINGS & WAVE BANNERS */}
      <div className="fixed top-20 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 font-hud">
        {hud.banner && (
          <div
            className={`border px-3.5 py-1 text-xs font-bold tracking-[0.18em] ${
              hud.banner.severity === 'warn'
                ? 'border-[#FFB347]/80 bg-[#2b1704]/75 text-[#FFB347] hud-glow-warn'
                : 'border-[#78FFAB]/75 bg-[#042017]/75 text-[#78FFAB] hud-glow'
            }`}
          >
            {hud.banner.text}
          </div>
        )}
        {hud.warnings.map((w) => (
          <div
            key={w.label}
            className={`border px-3 py-0.5 text-xs font-bold tracking-[0.2em] ${
              w.severity === 'danger'
                ? 'border-[#FF4141]/85 bg-[#2d0606]/75 text-[#FF4141] hud-glow-danger'
                : 'border-[#FFB347]/85 bg-[#2a1904]/75 text-[#FFB347] hud-glow-warn'
            }`}
          >
            {w.label}
          </div>
        ))}
      </div>

      {/* BOTTOM LEFT: Transparent Green Radar (elevated on mobile above joystick) */}
      <div
        className={`fixed left-3 sm:left-5 ${
          isTouchDevice ? 'bottom-44' : 'bottom-4'
        }`}
      >
        <RadarCanvas radar={hud.radar} size={isTouchDevice ? 116 : 148} />
      </div>

      {/* BOTTOM RIGHT: Hull Health, Fuel, Engine Power, Boost Status */}
      <div
        className={`fixed right-3 sm:right-5 flex flex-col gap-1.5 font-hud text-[#78FFAB] hud-glow ${
          isTouchDevice ? 'bottom-44 w-44' : 'bottom-4 w-56'
        }`}
      >
        <div className="border-r-2 border-[#78FFAB]/75 bg-[#041812]/48 px-3 py-2">
          {/* Health bar */}
          <div className="flex items-center justify-between text-[10px] tracking-widest">
            <span className="text-[#42D98B]">HULL</span>
            <span style={{ color: healthColor }} className="font-bold">
              {healthPct}%
            </span>
          </div>
          <div className="mt-1 h-2 w-full bg-black/55">
            <div
              className="h-full transition-[width] duration-100"
              style={{ width: `${healthPct}%`, backgroundColor: healthColor }}
            />
          </div>

          {/* Fuel bar */}
          <div className="mt-2 flex items-center justify-between text-[10px] tracking-widest">
            <span className="text-[#42D98B]">FUEL</span>
            <span className={hud.fuelPct < 20 && !hud.infiniteFuel ? 'text-[#FFB347] font-bold' : ''}>
              {hud.infiniteFuel ? 'INF' : `${hud.fuelPct}%`}
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full bg-black/55">
            <div
              className="h-full"
              style={{
                width: `${hud.infiniteFuel ? 100 : hud.fuelPct}%`,
                backgroundColor: hud.fuelPct < 20 && !hud.infiniteFuel ? '#FFB347' : '#42D98B',
              }}
            />
          </div>

          {/* Throttle & Boost */}
          <div className="mt-2 flex items-center justify-between text-[10px] tracking-widest">
            <span>THR {hud.throttlePct}%</span>
            <span
              className={`px-1.5 py-0.5 text-[9px] font-bold tracking-widest ${
                hud.boosting
                  ? 'bg-[#78FFAB] text-[#041812]'
                  : 'border border-[#42D98B]/40 text-[#42D98B]/80'
              }`}
            >
              {hud.boosting ? 'BOOST ON' : 'BOOST RDY'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
