export type BiomeId =
  | 'grassland'
  | 'temperate_forest'
  | 'pine_forest'
  | 'alpine'
  | 'snow'
  | 'dryland'
  | 'wetland'
  | 'beach'
  | 'tropical_forest';

export type TreeType = 'pine' | 'broadleaf' | 'palm';

export type CameraMode =
  | 'chase'
  | 'nose'
  | 'orbit'
  | 'cinematic'
  | 'topdown'
  | 'overview';

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'custom';

export type GameMode = 'combat' | 'freeflight';

export type GameState = 'MENU' | 'GENERATING' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export interface BiomeConfig {
  id: BiomeId;
  name: string;
  primaryColor: string;
  secondaryColor: string;
  groundRoughness: number;
  treeDensity: number;
  treeTypes: TreeType[];
  rockDensity: number;
  grassDensity: number;
  minElevation: number;
  maxElevation: number;
  minTemp: number;
  maxTemp: number;
  minMoisture: number;
  maxMoisture: number;
}

export interface WorldGeneralConfig {
  worldName: string;
  seed: number;
  worldWidth: number;
  worldLength: number;
  worldScale: number;
}

export interface TerrainConfig {
  maxMountainHeight: number;
  resolution: number; // Grid resolution for heightmap baking (e.g. 256, 384, 512)
  noiseFrequency: number;
  noiseAmplitude: number;
  mountainDensity: number;
  islandCoverage: number; // ~0.50 default
  beachWidth: number;
  seaLevel: number;
}

export interface BiomesGlobalConfig {
  temperatureOffset: number;
  moistureOffset: number;
  biomeScale: number;
  biomes: Record<BiomeId, BiomeConfig>;
}

export interface VegetationConfig {
  treeDensity: number;
  treeScale: number;
  forestCoverage: number;
  rockDensity: number;
}

export interface AircraftPhysicsConfig {
  mass: number;
  enginePower: number;
  maxThrust: number;
  liftCoefficient: number;
  dragCoefficient: number;
  pitchSensitivity: number;
  rollSensitivity: number;
  yawSensitivity: number;
  rotationDamping: number;
  stallSpeed: number;
  boostMultiplier: number;
  startingSpeed: number;
  startingAltitude: number;
  startingThrottle: number;
  fuelCapacity: number;
  fuelConsumption: number;
  infiniteFuel: boolean;
}

export interface CameraConfig {
  distance: number;
  height: number;
  fov: number;
  damping: number;
  pitchFollow: number;
  bankLimitDeg: number;
}

export interface CombatConfig {
  enabled: boolean;
  maxEnemies: number;
  playerHealth: number;
  enemyHealth: number;
  playerDamage: number;
  enemyDamage: number;
  scorePerEnemy: number;
  waveHealthRecovery: number;
  waveDelay: number;
  projectileSpeed: number;
  radarRange: number;
}

export interface GraphicsConfig {
  preset: GraphicsPreset;
  shadowQuality: 'off' | 'low' | 'medium' | 'high';
  renderDistance: number;
  vegetationDistance: number;
  waterQuality: 'low' | 'medium' | 'high';
  clouds: boolean;
  fog: boolean;
}

export interface GameConfig {
  general: WorldGeneralConfig;
  terrain: TerrainConfig;
  biomes: BiomesGlobalConfig;
  vegetation: VegetationConfig;
  aircraft: AircraftPhysicsConfig;
  camera: CameraConfig;
  combat: CombatConfig;
  graphics: GraphicsConfig;
}

export function createDefaultBiomes(): Record<BiomeId, BiomeConfig> {
  return {
    beach: {
      id: 'beach',
      name: 'Coastal Beach',
      primaryColor: '#eed8a4',
      secondaryColor: '#dfbe82',
      groundRoughness: 0.92,
      treeDensity: 0.14,
      treeTypes: ['palm'],
      rockDensity: 0.16,
      grassDensity: 0.08,
      minElevation: -2,
      maxElevation: 16,
      minTemp: 0.35,
      maxTemp: 1.0,
      minMoisture: 0.0,
      maxMoisture: 1.0,
    },
    wetland: {
      id: 'wetland',
      name: 'Wetland',
      primaryColor: '#508e5a',
      secondaryColor: '#3f7653',
      groundRoughness: 0.78,
      treeDensity: 0.28,
      treeTypes: ['broadleaf'],
      rockDensity: 0.12,
      grassDensity: 0.75,
      minElevation: 4,
      maxElevation: 90,
      minTemp: 0.35,
      maxTemp: 0.85,
      minMoisture: 0.72,
      maxMoisture: 1.0,
    },
    tropical_forest: {
      id: 'tropical_forest',
      name: 'Tropical Forest',
      primaryColor: '#3ea84b',
      secondaryColor: '#2c8a3e',
      groundRoughness: 0.86,
      treeDensity: 0.82,
      treeTypes: ['palm', 'broadleaf'],
      rockDensity: 0.15,
      grassDensity: 0.8,
      minElevation: 12,
      maxElevation: 260,
      minTemp: 0.68,
      maxTemp: 1.0,
      minMoisture: 0.56,
      maxMoisture: 1.0,
    },
    dryland: {
      id: 'dryland',
      name: 'Dryland',
      primaryColor: '#c9b36b',
      secondaryColor: '#b09152',
      groundRoughness: 0.95,
      treeDensity: 0.09,
      treeTypes: ['broadleaf'],
      rockDensity: 0.38,
      grassDensity: 0.25,
      minElevation: 14,
      maxElevation: 380,
      minTemp: 0.55,
      maxTemp: 1.0,
      minMoisture: 0.0,
      maxMoisture: 0.34,
    },
    grassland: {
      id: 'grassland',
      name: 'Grassland',
      primaryColor: '#75c24f',
      secondaryColor: '#5da83e',
      groundRoughness: 0.88,
      treeDensity: 0.18,
      treeTypes: ['broadleaf'],
      rockDensity: 0.12,
      grassDensity: 0.9,
      minElevation: 12,
      maxElevation: 420,
      minTemp: 0.3,
      maxTemp: 0.78,
      minMoisture: 0.28,
      maxMoisture: 0.68,
    },
    temperate_forest: {
      id: 'temperate_forest',
      name: 'Temperate Forest',
      primaryColor: '#4da347',
      secondaryColor: '#39863c',
      groundRoughness: 0.88,
      treeDensity: 0.78,
      treeTypes: ['broadleaf', 'pine'],
      rockDensity: 0.18,
      grassDensity: 0.65,
      minElevation: 24,
      maxElevation: 560,
      minTemp: 0.32,
      maxTemp: 0.72,
      minMoisture: 0.5,
      maxMoisture: 0.88,
    },
    pine_forest: {
      id: 'pine_forest',
      name: 'Pine Forest',
      primaryColor: '#3b7b4e',
      secondaryColor: '#2d6344',
      groundRoughness: 0.9,
      treeDensity: 0.84,
      treeTypes: ['pine'],
      rockDensity: 0.26,
      grassDensity: 0.35,
      minElevation: 280,
      maxElevation: 780,
      minTemp: 0.1,
      maxTemp: 0.52,
      minMoisture: 0.3,
      maxMoisture: 0.9,
    },
    alpine: {
      id: 'alpine',
      name: 'Alpine Mountains',
      primaryColor: '#7d8a86',
      secondaryColor: '#636e70',
      groundRoughness: 0.94,
      treeDensity: 0.14,
      treeTypes: ['pine'],
      rockDensity: 0.65,
      grassDensity: 0.12,
      minElevation: 680,
      maxElevation: 1080,
      minTemp: 0.0,
      maxTemp: 0.4,
      minMoisture: 0.0,
      maxMoisture: 1.0,
    },
    snow: {
      id: 'snow',
      name: 'Snow Mountains',
      primaryColor: '#f0f6fc',
      secondaryColor: '#d3e4f4',
      groundRoughness: 0.82,
      treeDensity: 0.02,
      treeTypes: ['pine'],
      rockDensity: 0.35,
      grassDensity: 0.0,
      minElevation: 960,
      maxElevation: 1600,
      minTemp: 0.0,
      maxTemp: 0.28,
      minMoisture: 0.0,
      maxMoisture: 1.0,
    },
  };
}

export function createDefaultConfig(): GameConfig {
  const isMobile =
    typeof window !== 'undefined' &&
    (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth < 768);

  return {
    general: {
      worldName: 'Aurelia Archipelago',
      seed: 48291,
      worldWidth: 16000,
      worldLength: 16000,
      worldScale: 1.0,
    },
    terrain: {
      maxMountainHeight: 1400,
      resolution: isMobile ? 256 : 384,
      noiseFrequency: 1.0,
      noiseAmplitude: 1.0,
      mountainDensity: 0.58,
      islandCoverage: 0.52,
      beachWidth: 16,
      seaLevel: 0,
    },
    biomes: {
      temperatureOffset: 0,
      moistureOffset: 0,
      biomeScale: 1.0,
      biomes: createDefaultBiomes(),
    },
    vegetation: {
      treeDensity: isMobile ? 0.65 : 1.0,
      treeScale: 1.0,
      forestCoverage: 0.62,
      rockDensity: 0.7,
    },
    aircraft: {
      mass: 1150,
      enginePower: 1.0,
      maxThrust: 54000,
      liftCoefficient: 0.58,
      dragCoefficient: 0.024,
      pitchSensitivity: 1.85,
      rollSensitivity: 2.85,
      yawSensitivity: 1.1,
      rotationDamping: 5.5,
      stallSpeed: 30,
      boostMultiplier: 1.65,
      startingSpeed: 70,
      startingAltitude: 100,
      startingThrottle: 0.5,
      fuelCapacity: 100,
      fuelConsumption: 0.45,
      infiniteFuel: false,
    },
    camera: {
      distance: 19,
      height: 5,
      fov: 62,
      damping: 12,
      pitchFollow: 0.55,
      bankLimitDeg: 0,
    },
    combat: {
      enabled: true,
      maxEnemies: 6,
      playerHealth: 100,
      enemyHealth: 80,
      playerDamage: 20,
      enemyDamage: 8,
      scorePerEnemy: 100,
      waveHealthRecovery: 10,
      waveDelay: 3,
      projectileSpeed: 420,
      radarRange: 1000,
    },
    graphics: isMobile
      ? {
          preset: 'low',
          shadowQuality: 'low',
          renderDistance: 9500,
          vegetationDistance: 1700,
          waterQuality: 'medium',
          clouds: true,
          fog: true,
        }
      : {
          preset: 'high',
          shadowQuality: 'high',
          renderDistance: 16000,
          vegetationDistance: 2800,
          waterQuality: 'high',
          clouds: true,
          fog: true,
        },
  };
}

export function applyGraphicsPreset(config: GameConfig, preset: GraphicsPreset): GameConfig {
  const next = structuredClone(config);
  next.graphics.preset = preset;
  if (preset === 'low') {
    next.graphics.shadowQuality = 'off';
    next.graphics.renderDistance = 8500;
    next.graphics.vegetationDistance = 1400;
    next.graphics.waterQuality = 'low';
    next.graphics.clouds = true;
    next.graphics.fog = true;
  } else if (preset === 'medium') {
    next.graphics.shadowQuality = 'medium';
    next.graphics.renderDistance = 12500;
    next.graphics.vegetationDistance = 2100;
    next.graphics.waterQuality = 'medium';
    next.graphics.clouds = true;
    next.graphics.fog = true;
  } else if (preset === 'high') {
    next.graphics.shadowQuality = 'high';
    next.graphics.renderDistance = 17500;
    next.graphics.vegetationDistance = 3000;
    next.graphics.waterQuality = 'high';
    next.graphics.clouds = true;
    next.graphics.fog = true;
  }
  return next;
}

const CONFIG_STORAGE_KEY = 'skybound_config_v1';

export class SettingsManager {
  static load(): GameConfig {
    const defaults = createDefaultConfig();
    try {
      const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return SettingsManager.mergeWithDefaults(defaults, parsed);
    } catch {
      return defaults;
    }
  }

  static save(config: GameConfig): void {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }

  static exportJSON(config: GameConfig): string {
    return JSON.stringify(config, null, 2);
  }

  static importJSON(jsonStr: string): GameConfig {
    const parsed = JSON.parse(jsonStr);
    return SettingsManager.mergeWithDefaults(createDefaultConfig(), parsed);
  }

  static mergeWithDefaults(defaults: GameConfig, partial: Partial<GameConfig>): GameConfig {
    const merged: GameConfig = {
      general: { ...defaults.general, ...(partial.general ?? {}) },
      terrain: { ...defaults.terrain, ...(partial.terrain ?? {}) },
      biomes: {
        ...defaults.biomes,
        ...(partial.biomes ?? {}),
        biomes: { ...defaults.biomes.biomes },
      },
      vegetation: { ...defaults.vegetation, ...(partial.vegetation ?? {}) },
      aircraft: { ...defaults.aircraft, ...(partial.aircraft ?? {}) },
      camera: { ...defaults.camera, ...(partial.camera ?? {}) },
      combat: { ...defaults.combat, ...(partial.combat ?? {}) },
      graphics: { ...defaults.graphics, ...(partial.graphics ?? {}) },
    };
    if (partial.biomes?.biomes) {
      for (const key of Object.keys(defaults.biomes.biomes) as BiomeId[]) {
        if (partial.biomes.biomes[key]) {
          merged.biomes.biomes[key] = {
            ...defaults.biomes.biomes[key],
            ...partial.biomes.biomes[key],
          };
        }
      }
    }
    return merged;
  }
}
