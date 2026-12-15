import * as THREE from 'three';
import { AircraftController } from './AircraftController';
import { AudioManager } from './AudioManager';
import { GameConfig, GameMode } from './config';
import { EffectsManager } from './EffectsManager';
import { EnemyManager } from './EnemyManager';
import { ProjectileManager } from './ProjectileManager';
import { WorldGenerator } from './WorldGenerator';

export interface CombatBanner {
  text: string;
  severity: 'info' | 'warn' | 'danger';
  timer: number;
}

export class CombatManager {
  wave = 1;
  score = 0;
  enemiesDefeated = 0;
  flightTime = 0;
  waveDelayTimer = 0;
  hitConfirmTimer = 0;
  hullHitTimer = 0;
  activeBanner: CombatBanner | null = null;
  private waveInProgress = false;
  private mode: GameMode = 'combat';

  reset(mode: GameMode, config: GameConfig): void {
    this.mode = mode;
    this.wave = 1;
    this.score = 0;
    this.enemiesDefeated = 0;
    this.flightTime = 0;
    this.waveInProgress = false;
    // Give player comfortable opening flight window (4.5s) before Wave 1 enemies arrive
    this.waveDelayTimer = mode === 'combat' && config.combat.enabled ? 4.5 : 0;
    this.hitConfirmTimer = 0;
    this.hullHitTimer = 0;
    this.activeBanner =
      mode === 'combat' && config.combat.enabled
        ? { text: 'AIRSPACE ACTIVE — PREPARE FOR WAVE 1', severity: 'info', timer: 3.4 }
        : { text: 'FREE FLIGHT — EXPLORE THE ARCHIPELAGO', severity: 'info', timer: 3.4 };
  }

  restoreSaved(wave: number, score: number, enemiesDefeated: number, flightTime: number, mode: GameMode): void {
    this.mode = mode;
    this.wave = wave;
    this.score = score;
    this.enemiesDefeated = enemiesDefeated;
    this.flightTime = flightTime;
    this.waveInProgress = false;
    this.waveDelayTimer = mode === 'combat' ? 2.5 : 0;
  }

  getEnemyCountForWave(waveNum: number, maxEnemies: number): number {
    // Wave 1: 1, Wave 2: 2, ..., Wave 5: 5, Wave 6+: up to maxEnemies (default 6)
    return Math.min(Math.max(1, maxEnemies), Math.max(1, waveNum));
  }

  triggerHitConfirm(): void {
    this.hitConfirmTimer = 0.22;
  }

  triggerHullHit(): void {
    this.hullHitTimer = 0.9;
  }

  onEnemyDestroyed(
    pos: THREE.Vector3,
    config: GameConfig,
    effects: EffectsManager,
    audio: AudioManager
  ): void {
    this.score += config.combat.scorePerEnemy;
    this.enemiesDefeated += 1;
    effects.spawnExplosion(pos);
    audio.playExplosion();
  }

  update(
    dt: number,
    config: GameConfig,
    aircraft: AircraftController,
    enemyManager: EnemyManager,
    projectiles: ProjectileManager,
    worldGen: WorldGenerator,
    audio: AudioManager
  ): void {
    this.flightTime += dt;
    if (this.hitConfirmTimer > 0) this.hitConfirmTimer = Math.max(0, this.hitConfirmTimer - dt);
    if (this.hullHitTimer > 0) this.hullHitTimer = Math.max(0, this.hullHitTimer - dt);

    if (this.activeBanner) {
      this.activeBanner.timer -= dt;
      if (this.activeBanner.timer <= 0) this.activeBanner = null;
    }

    const combatActive = this.mode === 'combat' && config.combat.enabled;
    if (!combatActive) {
      if (enemyManager.enemies.length > 0) enemyManager.clear();
      return;
    }

    if (this.waveInProgress) {
      if (enemyManager.enemies.length === 0) {
        // Wave cleared!
        this.waveInProgress = false;
        this.wave += 1;
        this.waveDelayTimer = config.combat.waveDelay;
        aircraft.heal(config.combat.waveHealthRecovery);
        audio.playWaveClear();
        this.activeBanner = {
          text: `WAVE CLEAR  +${config.combat.waveHealthRecovery} HULL`,
          severity: 'info',
          timer: Math.max(2.2, config.combat.waveDelay - 0.3),
        };
      }
    } else {
      this.waveDelayTimer -= dt;
      if (this.waveDelayTimer <= 0) {
        const count = this.getEnemyCountForWave(this.wave, config.combat.maxEnemies);
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(aircraft.physics.state.quaternion);
        const graceSeconds = this.wave === 1 ? 4.0 : 2.2;
        enemyManager.spawnWave(
          count,
          aircraft.physics.state.position,
          fwd,
          worldGen,
          config.terrain.seaLevel,
          config.combat,
          graceSeconds
        );
        this.waveInProgress = true;
        this.activeBanner = {
          text: `INCOMING ENEMIES — WAVE ${this.wave}`,
          severity: 'warn',
          timer: 2.8,
        };
      }
    }

    // Update enemy AI & firing
    enemyManager.update(
      dt,
      aircraft.physics.state.position,
      aircraft.physics.state.velocity,
      worldGen,
      config.terrain.seaLevel,
      config.combat,
      projectiles
    );
  }
}
