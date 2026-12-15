import * as THREE from 'three';
import { AircraftController } from './AircraftController';
import { CombatBanner, CombatManager } from './CombatManager';
import { CameraMode, GameConfig, GameMode, GameState } from './config';
import { EnemyUnit } from './EnemyManager';
import { RadarSnapshot } from './RadarManager';

export interface EnemyScreenMarker {
  id: number;
  x: number; // 0..1 normalized viewport X
  y: number; // 0..1 normalized viewport Y
  inFront: boolean;
  onScreen: boolean;
  edgeAngle: number; // radians for off-screen directional arrow
  distance: number;
  healthPct: number;
}

export interface DebugTelemetry {
  fps: number;
  frameTimeMs: number;
  triangles: number;
  drawCalls: number;
  activeChunks: number;
  activeEnemies: number;
  activeProjectiles: number;
  velocity: [number, number, number];
  altitudeASL: number;
  altitudeAGL: number;
  rotationDeg: [number, number, number];
  seed: number;
  gameState: GameState;
}

export interface HUDSnapshot {
  state: GameState;
  mode: GameMode;
  cameraMode: CameraMode;
  muted: boolean;
  wave: number;
  score: number;
  enemiesRemaining: number;
  enemiesDefeated: number;
  flightTime: number;
  speedKmh: number;
  speedMs: number;
  altitudeASL: number;
  altitudeAGL: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  health: number;
  maxHealth: number;
  fuelPct: number;
  infiniteFuel: boolean;
  throttlePct: number;
  boosting: boolean;
  isStalling: boolean;
  hitConfirmed: boolean;
  hullHitFlash: boolean;
  warnings: Array<{ label: string; severity: 'warn' | 'danger' }>;
  banner: CombatBanner | null;
  enemyMarkers: EnemyScreenMarker[];
  radar: RadarSnapshot;
  playerWorldPos: [number, number, number];
  debug: DebugTelemetry;
  generationProgress: number;
  generationLabel: string;
}

const _proj = new THREE.Vector3();
const _toEnemy = new THREE.Vector3();
const _camFwd = new THREE.Vector3();

export class HUDManager {
  buildEnemyMarkers(
    camera: THREE.PerspectiveCamera,
    enemies: EnemyUnit[],
    playerPos: THREE.Vector3
  ): EnemyScreenMarker[] {
    camera.getWorldDirection(_camFwd);
    const markers: EnemyScreenMarker[] = [];

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      _toEnemy.subVectors(e.position, camera.position);
      const inFront = _toEnemy.dot(_camFwd) > 0;
      const dist = e.position.distanceTo(playerPos);

      _proj.copy(e.position).project(camera);
      let sx = _proj.x * 0.5 + 0.5;
      let sy = -_proj.y * 0.5 + 0.5;

      if (!inFront) {
        sx = 1 - sx;
        sy = 1 - sy;
      }

      const onScreen = inFront && sx >= 0.05 && sx <= 0.95 && sy >= 0.06 && sy <= 0.94;
      const dx = sx - 0.5;
      const dy = sy - 0.5;
      const edgeAngle = Math.atan2(dy, dx);

      if (!onScreen) {
        const radius = 0.42;
        sx = 0.5 + Math.cos(edgeAngle) * radius;
        sy = 0.5 + Math.sin(edgeAngle) * radius;
      }

      markers.push({
        id: e.id,
        x: THREE.MathUtils.clamp(sx, 0.04, 0.96),
        y: THREE.MathUtils.clamp(sy, 0.06, 0.94),
        inFront,
        onScreen,
        edgeAngle,
        distance: dist,
        healthPct: Math.max(0, e.health / Math.max(1, e.maxHealth)),
      });
    }
    return markers;
  }

  buildWarnings(
    aircraft: AircraftController,
    combat: CombatManager,
    config: GameConfig
  ): Array<{ label: string; severity: 'warn' | 'danger' }> {
    const s = aircraft.physics.state;
    const warnings: Array<{ label: string; severity: 'warn' | 'danger' }> = [];
    const healthPct = aircraft.health / Math.max(1, aircraft.maxHealth);
    const fuelPct = s.fuel / Math.max(1, config.aircraft.fuelCapacity);

    if (healthPct <= 0.3) {
      warnings.push({ label: 'CRITICAL DAMAGE', severity: 'danger' });
    } else if (combat.hullHitTimer > 0) {
      warnings.push({ label: 'HULL HIT', severity: 'danger' });
    }

    if (s.isStalling) {
      warnings.push({ label: 'STALL', severity: 'danger' });
    }

    if (!s.isGrounded && s.altitudeAGL < 22 && s.velocity.y < -6) {
      warnings.push({ label: 'TERRAIN — PULL UP', severity: 'danger' });
    } else if (!s.isGrounded && s.altitudeAGL < 38) {
      warnings.push({ label: 'LOW ALTITUDE', severity: 'warn' });
    }

    if (!config.aircraft.infiniteFuel && fuelPct < 0.2) {
      warnings.push({ label: fuelPct <= 0.001 ? 'FUEL DEPLETED' : 'LOW FUEL', severity: fuelPct <= 0.05 ? 'danger' : 'warn' });
    }

    return warnings;
  }
}

export class DebugManager {
  private smoothedFps = 60;
  private smoothedFrameMs = 16.6;

  sample(
    rawDt: number,
    renderer: THREE.WebGLRenderer,
    activeChunks: number,
    activeEnemies: number,
    activeProjectiles: number,
    aircraft: AircraftController,
    seed: number,
    gameState: GameState
  ): DebugTelemetry {
    const ms = Math.max(0.5, rawDt * 1000);
    this.smoothedFrameMs = this.smoothedFrameMs * 0.9 + ms * 0.1;
    this.smoothedFps = this.smoothedFps * 0.9 + (1000 / ms) * 0.1;
    const s = aircraft.physics.state;

    return {
      fps: Math.round(this.smoothedFps),
      frameTimeMs: Number(this.smoothedFrameMs.toFixed(1)),
      triangles: renderer.info.render.triangles,
      drawCalls: renderer.info.render.calls,
      activeChunks,
      activeEnemies,
      activeProjectiles,
      velocity: [
        Number(s.velocity.x.toFixed(1)),
        Number(s.velocity.y.toFixed(1)),
        Number(s.velocity.z.toFixed(1)),
      ],
      altitudeASL: Math.round(s.altitudeASL),
      altitudeAGL: Math.round(s.altitudeAGL),
      rotationDeg: [
        Math.round(s.pitchDeg),
        Math.round(s.headingDeg),
        Math.round(s.rollDeg),
      ],
      seed,
      gameState,
    };
  }
}
