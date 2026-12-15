import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw, X } from 'lucide-react';
import { BIOME_ORDER, hexToRgb } from '../game/BiomeManager';
import { GameConfig } from '../game/config';
import { EnemyUnit } from '../game/EnemyManager';
import { WorldData } from '../game/WorldGenerator';

interface WorldMapModalProps {
  world: WorldData;
  config: GameConfig;
  playerPos: [number, number, number];
  headingDeg: number;
  enemies: EnemyUnit[];
  onClose: () => void;
}

export function WorldMapModal({
  world,
  config,
  playerPos,
  headingDeg,
  enemies,
  onClose,
}: WorldMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState(1.1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  // Render static biome + elevation + river/lake offscreen map image once per world
  useEffect(() => {
    const mapSize = 512;
    const off = document.createElement('canvas');
    off.width = mapSize;
    off.height = mapSize;
    const ctx = off.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(mapSize, mapSize);
    const data = img.data;
    const stride = world.resolution + 1;
    const biomePalette = BIOME_ORDER.map((id) => hexToRgb(config.biomes.biomes[id].primaryColor));

    for (let py = 0; py < mapSize; py++) {
      const gz = Math.min(world.resolution, Math.floor((py / (mapSize - 1)) * world.resolution));
      for (let px = 0; px < mapSize; px++) {
        const gx = Math.min(world.resolution, Math.floor((px / (mapSize - 1)) * world.resolution));
        const idx = gz * stride + gx;
        const h = world.heights[idx] - world.seaLevel;
        const fresh = world.freshwater[idx];
        const p4 = (py * mapSize + px) * 4;

        let r: number, g: number, b: number;
        if (h < 0) {
          const shallow = Math.max(0, Math.min(1, (h + 45) / 45));
          r = 12 + shallow * 30;
          g = 62 + shallow * 125;
          b = 124 + shallow * 72;
        } else if (fresh > 0.55) {
          r = 45;
          g = 178;
          b = 204;
        } else {
          const c = biomePalette[world.biomeIndices[idx]] ?? biomePalette[4];
          // Subtle topographic contour shading
          const gxR = Math.min(world.resolution, gx + 1);
          const gzD = Math.min(world.resolution, gz + 1);
          const slopeShade =
            ((world.heights[gz * stride + gxR] - world.heights[idx]) +
              (world.heights[gzD * stride + gx] - world.heights[idx])) *
            0.008;
          const contour = Math.abs((h % 140) - 70) < 3.2 ? 0.91 : 1.0;
          const shade = Math.max(0.68, Math.min(1.22, (1.0 - slopeShade) * contour));
          r = Math.min(255, c.r * 255 * shade);
          g = Math.min(255, c.g * 255 * shade);
          b = Math.min(255, c.b * 255 * shade);
        }

        data[p4] = r;
        data[p4 + 1] = g;
        data[p4 + 2] = b;
        data[p4 + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
    offscreenRef.current = off;
  }, [world, config]);

  // Draw interactive zoomed/panned map + live aircraft, airfield & enemy markers
  useEffect(() => {
    const canvas = canvasRef.current;
    const off = offscreenRef.current;
    if (!canvas || !off) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#082038';
    ctx.fillRect(0, 0, w, h);

    const baseSize = Math.min(w, h) * 0.88 * zoom;
    const left = w * 0.5 - baseSize * 0.5 + pan.x;
    const top = h * 0.5 - baseSize * 0.5 + pan.y;

    ctx.drawImage(off, left, top, baseSize, baseSize);

    // Subtle tactical grid overlay
    ctx.strokeStyle = 'rgba(120, 255, 171, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      const gx = left + (i / 8) * baseSize;
      const gy = top + (i / 8) * baseSize;
      ctx.beginPath();
      ctx.moveTo(gx, top);
      ctx.lineTo(gx, top + baseSize);
      ctx.moveTo(left, gy);
      ctx.lineTo(left + baseSize, gy);
      ctx.stroke();
    }

    const toScreen = (wx: number, wz: number) => ({
      x: left + (wx / world.worldWidth + 0.5) * baseSize,
      y: top + (wz / world.worldLength + 0.5) * baseSize,
    });

    // Airfield marker
    const af = toScreen(world.airfield.x, world.airfield.z);
    ctx.strokeStyle = '#78FFAB';
    ctx.fillStyle = '#041812';
    ctx.lineWidth = 2;
    ctx.fillRect(af.x - 6, af.y - 10, 12, 20);
    ctx.strokeRect(af.x - 6, af.y - 10, 12, 20);
    ctx.font = 'bold 11px "JetBrains Mono", monospace';
    ctx.fillStyle = '#78FFAB';
    ctx.fillText('AIRFIELD', af.x + 12, af.y + 4);

    // Enemy aircraft markers
    for (const e of enemies) {
      const ep = toScreen(e.position.x, e.position.z);
      ctx.fillStyle = '#FF785C';
      ctx.beginPath();
      ctx.moveTo(ep.x, ep.y - 6);
      ctx.lineTo(ep.x + 6, ep.y);
      ctx.lineTo(ep.x, ep.y + 6);
      ctx.lineTo(ep.x - 6, ep.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#2d0606';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Player aircraft heading line + arrow
    const pp = toScreen(playerPos[0], playerPos[2]);
    const hRad = (headingDeg * Math.PI) / 180;
    ctx.save();
    ctx.translate(pp.x, pp.y);
    ctx.rotate(hRad);
    ctx.strokeStyle = 'rgba(120, 255, 171, 0.55)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -64);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#78FFAB';
    ctx.strokeStyle = '#041812';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(8, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }, [world, playerPos, headingDeg, enemies, zoom, pan]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    setZoom((z) => Math.max(0.65, Math.min(5.5, z * factor)));
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#06131f]/95 text-[#e6fff2]">
      {/* Header bar */}
      <div className="flex items-center justify-between border-b border-[#78FFAB]/30 bg-[#05111b] px-5 py-3">
        <div className="flex items-center gap-4">
          <span className="text-base font-bold tracking-[0.2em] text-[#78FFAB]">
            TACTICAL ISLAND MAP
          </span>
          <span className="font-hud text-xs text-[#42D98B]">
            {config.general.worldName} · SEED {world.seed} · {(world.worldWidth / 1000).toFixed(0)}×
            {(world.worldLength / 1000).toFixed(0)} KM
          </span>
        </div>

        <div className="flex items-center gap-2 font-hud">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(5.5, z * 1.25))}
            className="border border-[#78FFAB]/40 bg-[#0a2232] p-1.5 text-[#78FFAB] hover:bg-[#78FFAB]/20 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.65, z * 0.8))}
            className="border border-[#78FFAB]/40 bg-[#0a2232] p-1.5 text-[#78FFAB] hover:bg-[#78FFAB]/20 cursor-pointer"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1.1);
              setPan({ x: 0, y: 0 });
            }}
            className="border border-[#78FFAB]/40 bg-[#0a2232] p-1.5 text-[#78FFAB] hover:bg-[#78FFAB]/20 cursor-pointer"
            title="Reset View"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="ml-2 flex items-center gap-1.5 border border-[#78FFAB]/60 bg-[#78FFAB]/15 px-3 py-1.5 text-xs font-bold tracking-widest text-[#78FFAB] hover:bg-[#78FFAB]/30 cursor-pointer"
          >
            <X className="h-4 w-4" />
            CLOSE (M)
          </button>
        </div>
      </div>

      {/* Interactive Canvas */}
      <div
        className="relative flex-1 cursor-grab active:cursor-grabbing"
        onWheel={handleWheel}
        onPointerDown={(e) => {
          dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.lastX;
          const dy = e.clientY - dragRef.current.lastY;
          dragRef.current.lastX = e.clientX;
          dragRef.current.lastY = e.clientY;
          setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
        }}
        onPointerUp={() => {
          dragRef.current.active = false;
        }}
      >
        <canvas ref={canvasRef} className="h-full w-full block" />

        {/* Compact Legend */}
        <div className="pointer-events-none absolute bottom-4 left-4 flex flex-wrap gap-3 border border-[#78FFAB]/35 bg-[#05141e]/85 px-3.5 py-2 font-hud text-[11px]">
          <span className="flex items-center gap-1.5 text-[#78FFAB]">
            <span className="inline-block h-2.5 w-2.5 bg-[#78FFAB]" /> PLAYER
          </span>
          <span className="flex items-center gap-1.5 text-[#FF785C]">
            <span className="inline-block h-2.5 w-2.5 rotate-45 bg-[#FF785C]" /> HOSTILE ({enemies.length})
          </span>
          <span className="flex items-center gap-1.5 text-[#42D98B]">
            <span className="inline-block h-3 w-2 border border-[#78FFAB]" /> AIRFIELD
          </span>
          <span className="flex items-center gap-1.5 text-[#38c4e0]">
            <span className="inline-block h-2.5 w-2.5 bg-[#2db2cc]" /> RIVERS & LAKES
          </span>
          <span className="text-[#9ec5b5]">SCROLL ZOOM · DRAG PAN</span>
        </div>
      </div>
    </div>
  );
}
