import { useEffect, useRef } from 'react';
import { RadarSnapshot } from '../game/RadarManager';

interface RadarCanvasProps {
  radar: RadarSnapshot;
  size?: number;
}

export function RadarCanvas({ radar, size = 148 }: RadarCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    const cx = size * 0.5;
    const cy = size * 0.5;
    const r = size * 0.45;

    // Translucent radar disc background
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(4, 24, 18, 0.48)';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(120, 255, 171, 0.62)';
    ctx.stroke();

    // Inner range rings
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = 'rgba(66, 217, 139, 0.28)';
    for (const frac of [0.33, 0.66]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle forward FOV cone lines
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - r * 0.45, cy - r * 0.88);
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + r * 0.45, cy - r * 0.88);
    ctx.strokeStyle = 'rgba(120, 255, 171, 0.2)';
    ctx.stroke();

    // Crosshairs
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.strokeStyle = 'rgba(66, 217, 139, 0.18)';
    ctx.stroke();

    // Rotated cardinal N/E/S/W ticks around perimeter (heading-up!)
    const headingRad = (radar.headingDeg * Math.PI) / 180;
    const cardinals: Array<{ label: string; angle: number; accent: boolean }> = [
      { label: 'N', angle: 0, accent: true },
      { label: 'E', angle: Math.PI * 0.5, accent: false },
      { label: 'S', angle: Math.PI, accent: false },
      { label: 'W', angle: Math.PI * 1.5, accent: false },
    ];
    ctx.font = '600 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const c of cardinals) {
      const a = c.angle - headingRad - Math.PI * 0.5;
      const lx = cx + Math.cos(a) * (r - 9);
      const ly = cy + Math.sin(a) * (r - 9);
      ctx.fillStyle = c.accent ? '#78FFAB' : 'rgba(120, 255, 171, 0.52)';
      ctx.fillText(c.label, lx, ly);
    }

    // Airfield marker (square mint runway icon)
    if (radar.airfield) {
      const ax = cx + radar.airfield.nx * r;
      const ay = cy + radar.airfield.ny * r;
      ctx.strokeStyle = '#78FFAB';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(ax - 3.5, ay - 3.5, 7, 7);
    }

    // Enemy blips (coral diamonds, or chevron on rim if outside radar range)
    for (const e of radar.enemies) {
      const ex = cx + e.nx * r;
      const ey = cy + e.ny * r;
      ctx.fillStyle = '#FF785C';
      ctx.strokeStyle = '#FF785C';

      if (e.clamped) {
        const ang = Math.atan2(e.ny, e.nx);
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(4.5, 0);
        ctx.lineTo(-3, -3.5);
        ctx.lineTo(-3, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.moveTo(ex, ey - 4.2);
        ctx.lineTo(ex + 4.2, ey);
        ctx.lineTo(ex, ey + 4.2);
        ctx.lineTo(ex - 4.2, ey);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Player aircraft icon at center
    ctx.fillStyle = '#78FFAB';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx + 4.5, cy + 4);
    ctx.lineTo(cx, cy + 1.8);
    ctx.lineTo(cx - 4.5, cy + 4);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }, [radar, size]);

  return (
    <div className="relative flex flex-col items-center">
      <canvas
        ref={canvasRef}
        style={{ width: size, height: size }}
        className="block"
      />
      <div className="font-hud -mt-1 text-[10px] tracking-widest text-[#78FFAB]/80 hud-glow">
        RNG {(radar.range / 1000).toFixed(1)} KM
      </div>
    </div>
  );
}
