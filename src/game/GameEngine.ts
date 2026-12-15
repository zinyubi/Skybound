import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AircraftController } from './AircraftController';
import { AtmosphereManager } from './AtmosphereManager';
import { AudioManager } from './AudioManager';
import { BiomeManager } from './BiomeManager';
import { CameraController } from './CameraController';
import { CombatManager } from './CombatManager';
import { CameraMode, GameConfig, GameMode, SettingsManager } from './config';
import { EffectsManager } from './EffectsManager';
import { EnemyManager } from './EnemyManager';
import { GameStateManager } from './GameStateManager';
import { DebugManager, HUDManager, HUDSnapshot } from './HUDManager';
import { InputManager } from './InputManager';
import { ProjectileManager } from './ProjectileManager';
import { RadarManager } from './RadarManager';
import { SavedGameSnapshot, SaveManager } from './SaveManager';
import { TerrainManager } from './TerrainManager';
import { VegetationManager } from './VegetationManager';
import { WaterManager } from './WaterManager';
import { WorldData, WorldGenerator } from './WorldGenerator';

export interface EngineEventCallbacks {
  onHUDUpdate: (snapshot: HUDSnapshot) => void;
  onToggleMap: () => void;
  onToggleDebug: () => void;
}

const FIXED_DT = 1 / 60;
const _playerForward = new THREE.Vector3();
const _tailPos = new THREE.Vector3();

export class GameEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly isSoftwareGl: boolean;

  config: GameConfig;
  readonly stateManager = new GameStateManager();
  readonly worldGenerator = new WorldGenerator();
  readonly biomeManager: BiomeManager;
  readonly terrainManager = new TerrainManager();
  readonly waterManager = new WaterManager();
  readonly atmosphereManager: AtmosphereManager;
  readonly vegetationManager = new VegetationManager();
  readonly aircraftController: AircraftController;
  readonly cameraController: CameraController;
  readonly enemyManager = new EnemyManager();
  readonly combatManager = new CombatManager();
  readonly projectileManager = new ProjectileManager();
  readonly effectsManager = new EffectsManager();
  readonly radarManager = new RadarManager();
  readonly hudManager = new HUDManager();
  readonly debugManager = new DebugManager();
  readonly audioManager = new AudioManager();
  readonly inputManager: InputManager;

  private container: HTMLElement;
  private callbacks: EngineEventCallbacks;
  private envTexture: THREE.Texture | null = null;
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private accumulator = 0;
  private elapsedTime = 0;
  private hitstopTimer = 0;
  private hudEmitTimer = 0;
  private boostTrailTimer = 0;
  private generationProgress = 0;
  private generationLabel = 'Initializing...';
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, initialConfig: GameConfig, callbacks: EngineEventCallbacks) {
    this.container = container;
    this.config = structuredClone(initialConfig);
    this.callbacks = callbacks;

    // Detect software WebGL (SwiftShader/llvmpipe) to keep rendering responsive everywhere
    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.config.graphics.shadowQuality !== 'off';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Procedural Studio Environment reflections (RoomEnvironment) for crisp metallic & glossy canopy highlights
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    this.biomeManager = new BiomeManager(this.config.biomes);
    this.atmosphereManager = new AtmosphereManager(this.scene);
    this.aircraftController = new AircraftController(this.config);
    this.cameraController = new CameraController(
      this.config.camera,
      w / h,
      this.config.graphics.renderDistance
    );

    this.scene.add(this.atmosphereManager.group);
    this.scene.add(this.terrainManager.group);
    this.scene.add(this.waterManager.group);
    this.scene.add(this.vegetationManager.group);
    this.scene.add(this.aircraftController.rig.root);
    this.scene.add(this.enemyManager.group);
    this.scene.add(this.projectileManager.group);
    this.scene.add(this.effectsManager.group);

    this.aircraftController.rig.root.visible = false;

    this.inputManager = new InputManager({
      onAnyInteraction: () => this.audioManager.unlock(),
      onTogglePause: () => {
        if (this.stateManager.state === 'PLAYING') {
          this.pauseGame();
        } else if (this.stateManager.state === 'PAUSED') {
          this.resumeGame();
        }
      },
      onCycleCamera: () => {
        if (this.stateManager.state === 'PLAYING') {
          this.cycleCameraMode();
        }
      },
      onToggleMap: () => {
        if (this.stateManager.state === 'PLAYING' || this.stateManager.state === 'PAUSED') {
          this.callbacks.onToggleMap();
        }
      },
      onToggleDebug: () => {
        this.callbacks.onToggleDebug();
      },
    });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.atmosphereManager.applyGraphics(this.scene, this.config, this.isSoftwareGl);
    this.startLoop();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.cameraController.resize(w, h);
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
  }

  async generateWorld(skipCache = false): Promise<WorldData> {
    const prevState = this.stateManager.state;
    this.stateManager.setState('GENERATING');
    this.generationProgress = 0.04;
    this.generationLabel = 'Preparing terrain synthesis...';
    this.emitHUD(0.016);

    this.biomeManager.updateConfig(this.config.biomes);

    const world = await this.worldGenerator.generate(this.config, {
      skipCache,
      onProgress: (pct, label) => {
        this.generationProgress = pct * 0.65;
        this.generationLabel = label;
        this.emitHUD(0.016);
      },
    });

    if (this.disposed) return world;

    this.generationProgress = 0.72;
    this.generationLabel = 'Building seamless terrain chunks & airfield...';
    this.emitHUD(0.016);
    await new Promise((r) => setTimeout(r, 12));

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.terrainManager.build(world, this.config, this.biomeManager, maxAniso);

    this.generationProgress = 0.84;
    this.generationLabel = 'Shaping coastal waters & clouds...';
    this.emitHUD(0.016);
    await new Promise((r) => setTimeout(r, 12));

    this.waterManager.build(
      world,
      this.config,
      this.atmosphereManager.sunDirection,
      this.atmosphereManager.fogColor
    );
    this.atmosphereManager.buildClouds(
      world.seed,
      world.worldWidth,
      this.config.graphics.clouds
    );
    this.atmosphereManager.applyGraphics(this.scene, this.config, this.isSoftwareGl);

    this.generationProgress = 0.93;
    this.generationLabel = 'Populating forests, palms & boulders...';
    this.emitHUD(0.016);
    await new Promise((r) => setTimeout(r, 12));

    this.vegetationManager.build(this.worldGenerator, this.config, this.biomeManager);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cameraController.camera);
    }

    this.generationProgress = 1.0;
    this.generationLabel = 'Island ready';

    this.stateManager.setState(prevState === 'PLAYING' ? 'PLAYING' : 'MENU');
    this.emitHUD(0.016);
    return world;
  }

  applyConfig(nextConfig: GameConfig): void {
    this.config = structuredClone(nextConfig);
    SettingsManager.save(this.config);
    this.biomeManager.updateConfig(this.config.biomes);
    this.aircraftController.updateConfig(this.config);
    this.cameraController.updateConfig(this.config.camera, this.config.graphics.renderDistance);
    this.atmosphereManager.applyGraphics(this.scene, this.config, this.isSoftwareGl);
    this.renderer.shadowMap.enabled =
      !this.isSoftwareGl && this.config.graphics.shadowQuality !== 'off';
    const world = this.worldGenerator.getWorldData();
    if (world) {
      this.atmosphereManager.buildClouds(
        world.seed,
        world.worldWidth,
        this.config.graphics.clouds
      );
    }
    this.emitHUD(0.016);
  }

  startFlight(mode: GameMode): void {
    this.audioManager.unlock();
    this.stateManager.setMode(mode);
    this.enemyManager.clear();
    this.projectileManager.clear();
    this.effectsManager.clear();

    this.aircraftController.reset(this.worldGenerator, this.config);
    this.aircraftController.rig.root.visible = true;
    this.cameraController.setMode('chase');
    this.cameraController.snapToAircraft(this.aircraftController.physics.state);

    this.combatManager.reset(mode, this.config);
    this.inputManager.clearAll();
    this.stateManager.setState('PLAYING');
    this.emitHUD(0.016);
  }

  restartFlight(): void {
    this.startFlight(this.stateManager.mode);
  }

  pauseGame(): void {
    if (this.stateManager.state !== 'PLAYING') return;
    this.stateManager.setState('PAUSED');
    this.inputManager.clearAll();
    this.audioManager.updateEngine(false, 0, 0, false);
    this.emitHUD(0.016);
  }

  resumeGame(): void {
    if (this.stateManager.state !== 'PAUSED') return;
    this.audioManager.unlock();
    this.stateManager.setState('PLAYING');
    this.lastTimestamp = performance.now();
    this.emitHUD(0.016);
  }

  returnToMenu(): void {
    this.enemyManager.clear();
    this.projectileManager.clear();
    this.effectsManager.clear();
    this.aircraftController.rig.root.visible = false;
    this.inputManager.clearAll();
    this.audioManager.updateEngine(false, 0, 0, false);
    this.stateManager.setState('MENU');
    this.emitHUD(0.016);
  }

  cycleCameraMode(): CameraMode {
    const mode = this.cameraController.cycleMode();
    this.emitHUD(0.016);
    return mode;
  }

  toggleMute(): boolean {
    this.audioManager.unlock();
    const muted = this.audioManager.toggleMute();
    this.emitHUD(0.016);
    return muted;
  }

  saveCurrentGame(): boolean {
    const s = this.aircraftController.physics.state;
    const snap: SavedGameSnapshot = {
      savedAt: Date.now(),
      worldName: this.config.general.worldName,
      seed: this.config.general.seed,
      mode: this.stateManager.mode,
      wave: this.combatManager.wave,
      score: this.combatManager.score,
      enemiesDefeated: this.combatManager.enemiesDefeated,
      flightTime: this.combatManager.flightTime,
      health: this.aircraftController.health,
      fuel: s.fuel,
      throttle: s.throttle,
      position: [s.position.x, s.position.y, s.position.z],
      velocity: [s.velocity.x, s.velocity.y, s.velocity.z],
      quaternion: [s.quaternion.x, s.quaternion.y, s.quaternion.z, s.quaternion.w],
      config: structuredClone(this.config),
    };
    return SaveManager.save(snap);
  }

  async loadSavedGame(): Promise<boolean> {
    const snap = SaveManager.load();
    if (!snap) return false;
    this.audioManager.unlock();

    const needsWorldRebuild =
      !this.worldGenerator.getWorldData() ||
      this.worldGenerator.getWorldData()!.seed !== snap.seed;

    this.applyConfig(snap.config);
    if (needsWorldRebuild) {
      await this.generateWorld(false);
    }

    this.stateManager.setMode(snap.mode);
    this.enemyManager.clear();
    this.projectileManager.clear();
    this.effectsManager.clear();

    this.aircraftController.restoreSaved(
      snap.position,
      snap.velocity,
      snap.quaternion,
      snap.health,
      snap.fuel,
      snap.throttle
    );
    this.aircraftController.rig.root.visible = true;
    this.cameraController.setMode('chase');
    this.cameraController.snapToAircraft(this.aircraftController.physics.state);
    this.combatManager.restoreSaved(
      snap.wave,
      snap.score,
      snap.enemiesDefeated,
      snap.flightTime,
      snap.mode
    );
    this.stateManager.setState('PLAYING');
    this.emitHUD(0.016);
    return true;
  }

  private startLoop(): void {
    this.lastTimestamp = performance.now();
    const tick = () => {
      if (this.disposed) return;

      const now = performance.now();
      const rawDt = Math.max(0.001, (now - this.lastTimestamp) / 1000);
      this.lastTimestamp = now;
      const clampedDt = Math.min(rawDt, 0.05);

      this.update(clampedDt, rawDt);
      this.renderer.render(this.scene, this.cameraController.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private update(dt: number, rawDt: number): void {
    const state = this.stateManager.state;
    const world = this.worldGenerator.getWorldData();

    if (state === 'PAUSED') {
      this.hudEmitTimer += dt;
      if (this.hudEmitTimer >= 0.12) {
        this.hudEmitTimer = 0;
        this.emitHUD(rawDt);
      }
      return;
    }

    // Brief celebratory hitstop on enemy destruction
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.effectsManager.update(dt * 0.25, this.cameraController.camera.position);
      return;
    }

    this.elapsedTime += dt;

    if (world) {
      this.waterManager.update(this.elapsedTime, this.config.graphics.fog);
    }

    if (state === 'PLAYING' && world) {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < 4) {
        this.fixedStep(FIXED_DT, world);
        this.accumulator -= FIXED_DT;
        steps++;
      }

      this.cameraController.updateGameplay(
        dt,
        this.aircraftController.physics.state,
        world.worldWidth,
        world.seaLevel,
        (x, z) => this.worldGenerator.getHeightAt(x, z)
      );

      this.effectsManager.update(dt, this.cameraController.camera.position);
      this.terrainManager.update(
        this.cameraController.camera.position,
        this.config.graphics.renderDistance,
        this.elapsedTime
      );
      this.vegetationManager.update(
        this.cameraController.camera.position,
        this.config.graphics.vegetationDistance
      );
      this.atmosphereManager.update(
        this.cameraController.camera.position,
        this.aircraftController.physics.state.position,
        dt,
        world.worldWidth
      );

      const fs = this.aircraftController.physics.state;
      this.audioManager.updateEngine(true, fs.throttle, fs.speed, fs.boosting);
    } else if (world) {
      // Slow sweeping cinematic island orbit on Menu / Game Over
      this.cameraController.updateMenuCinematic(
        dt,
        world.worldWidth,
        world.seaLevel,
        (x, z) => this.worldGenerator.getHeightAt(x, z)
      );
      this.effectsManager.update(dt, this.cameraController.camera.position);
      this.terrainManager.update(
        this.cameraController.camera.position,
        this.config.graphics.renderDistance,
        this.elapsedTime
      );
      this.vegetationManager.update(
        this.cameraController.camera.position,
        this.config.graphics.vegetationDistance
      );
      this.atmosphereManager.update(
        this.cameraController.camera.position,
        new THREE.Vector3(0, 120, 0),
        dt,
        world.worldWidth
      );
      this.audioManager.updateEngine(false, 0, 0, false);
    }

    // Emit HUD state smoothly at ~25Hz so WebGL stays 60fps without React overhead
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.04) {
      this.hudEmitTimer = 0;
      this.emitHUD(rawDt);
    }
  }

  private fixedStep(dt: number, world: WorldData): void {
    const flightInput = this.inputManager.getFlightInput();
    const { crashed, hardImpact } = this.aircraftController.step(
      dt,
      flightInput,
      this.worldGenerator,
      world.seaLevel
    );

    const fs = this.aircraftController.physics.state;

    // Subtle boost exhaust trail particles
    if (fs.boosting) {
      this.boostTrailTimer += dt;
      if (this.boostTrailTimer >= 0.03) {
        this.boostTrailTimer = 0;
        _playerForward.set(0, 0, -1).applyQuaternion(fs.quaternion);
        _tailPos.copy(fs.position).addScaledVector(_playerForward, -5.8);
        this.effectsManager.spawnBoostTrail(_tailPos);
      }
    }

    if (crashed) {
      this.aircraftController.health = 0;
      this.effectsManager.spawnExplosion(fs.position);
      this.audioManager.playExplosion();
      this.cameraController.addShake(1.6);
      this.triggerGameOver();
      return;
    } else if (hardImpact) {
      if (this.aircraftController.applyDamage(18)) {
        this.combatManager.triggerHullHit();
        this.audioManager.playPlayerHit();
        this.cameraController.addShake(0.95);
        if (this.aircraftController.health <= 0) {
          this.effectsManager.spawnExplosion(fs.position);
          this.audioManager.playExplosion();
          this.triggerGameOver();
          return;
        }
      }
    }

    // Continuous player arcade blaster firing when holding Fire
    if (this.inputManager.isFiring()) {
      const shot = this.aircraftController.tryConsumeFire();
      if (shot) {
        this.projectileManager.spawn(
          true,
          shot.position,
          shot.direction,
          this.config.combat.projectileSpeed,
          fs.velocity,
          this.config.combat.playerDamage
        );
        this.audioManager.playPlayerShoot();
      }
    }

    // Advance combat wave & enemy AI
    this.combatManager.update(
      dt,
      this.config,
      this.aircraftController,
      this.enemyManager,
      this.projectileManager,
      this.worldGenerator,
      this.audioManager
    );

    // Advance projectiles & continuous swept collision checks
    this.projectileManager.update(
      dt,
      this.worldGenerator,
      world.seaLevel,
      { id: 0, position: fs.position, radius: 6.2 },
      this.enemyManager.getHitTargets(),
      this.effectsManager,
      (enemyId, dmg) => {
        this.combatManager.triggerHitConfirm();
        this.audioManager.playHitConfirm();
        const res = this.enemyManager.damageEnemy(enemyId, dmg);
        if (res.killed && res.position) {
          this.combatManager.onEnemyDestroyed(
            res.position,
            this.config,
            this.effectsManager,
            this.audioManager
          );
          this.cameraController.addShake(0.65);
          this.hitstopTimer = 0.045; // Crisp 45ms arcade destruction hitstop
        }
      },
      (dmg) => {
        if (this.aircraftController.applyDamage(dmg)) {
          this.combatManager.triggerHullHit();
          this.audioManager.playPlayerHit();
          this.cameraController.addShake(0.75);
          if (this.aircraftController.health <= 0) {
            this.effectsManager.spawnExplosion(fs.position);
            this.audioManager.playExplosion();
            this.triggerGameOver();
          }
        }
      }
    );
  }

  private triggerGameOver(): void {
    this.aircraftController.rig.root.visible = false;
    this.inputManager.clearAll();
    this.audioManager.updateEngine(false, 0, 0, false);
    this.stateManager.setState('GAME_OVER');
    this.emitHUD(0.016);
  }

  private emitHUD(rawDt: number): void {
    const fs = this.aircraftController.physics.state;
    const world = this.worldGenerator.getWorldData();
    const radar = this.radarManager.buildSnapshot(
      fs.position,
      fs.headingDeg,
      this.enemyManager.enemies,
      world?.airfield ?? null,
      this.config.combat.radarRange
    );

    const enemyMarkers =
      this.stateManager.state === 'PLAYING' || this.stateManager.state === 'PAUSED'
        ? this.hudManager.buildEnemyMarkers(
            this.cameraController.camera,
            this.enemyManager.enemies,
            fs.position
          )
        : [];

    const warnings =
      this.stateManager.state === 'PLAYING'
        ? this.hudManager.buildWarnings(this.aircraftController, this.combatManager, this.config)
        : [];

    const debug = this.debugManager.sample(
      rawDt,
      this.renderer,
      this.terrainManager.getActiveChunkCount(),
      this.enemyManager.enemies.length,
      this.projectileManager.getActiveCount(),
      this.aircraftController,
      this.config.general.seed,
      this.stateManager.state
    );

    this.callbacks.onHUDUpdate({
      state: this.stateManager.state,
      mode: this.stateManager.mode,
      cameraMode: this.cameraController.mode,
      muted: this.audioManager.muted,
      wave: this.combatManager.wave,
      score: this.combatManager.score,
      enemiesRemaining: this.enemyManager.enemies.length,
      enemiesDefeated: this.combatManager.enemiesDefeated,
      flightTime: this.combatManager.flightTime,
      speedKmh: Math.round(fs.speed * 3.6),
      speedMs: Math.round(fs.speed),
      altitudeASL: Math.round(fs.altitudeASL),
      altitudeAGL: Math.round(fs.altitudeAGL),
      headingDeg: Math.round(fs.headingDeg),
      pitchDeg: Math.round(fs.pitchDeg),
      rollDeg: Math.round(fs.rollDeg),
      health: Math.round(this.aircraftController.health),
      maxHealth: Math.round(this.aircraftController.maxHealth),
      fuelPct: Math.round((fs.fuel / Math.max(1, this.config.aircraft.fuelCapacity)) * 100),
      infiniteFuel: this.config.aircraft.infiniteFuel,
      throttlePct: Math.round(fs.throttle * 100),
      boosting: fs.boosting,
      isStalling: fs.isStalling,
      hitConfirmed: this.combatManager.hitConfirmTimer > 0,
      hullHitFlash: this.combatManager.hullHitTimer > 0.65,
      warnings,
      banner: this.combatManager.activeBanner,
      enemyMarkers,
      radar,
      playerWorldPos: [fs.position.x, fs.position.y, fs.position.z],
      debug,
      generationProgress: this.generationProgress,
      generationLabel: this.generationLabel,
    });
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.inputManager.dispose();
    this.audioManager.dispose();
    this.worldGenerator.dispose();
    this.terrainManager.dispose();
    this.waterManager.dispose();
    this.atmosphereManager.dispose();
    this.vegetationManager.dispose();
    this.aircraftController.dispose();
    this.enemyManager.clear();
    this.projectileManager.dispose();
    this.effectsManager.dispose();
    this.envTexture?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
