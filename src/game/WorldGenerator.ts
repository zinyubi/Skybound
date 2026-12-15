import { GameConfig } from './config';
import { clamp01, lerp, SeededNoise, smoothstep } from './noise';

export interface AirfieldInfo {
  x: number;
  z: number;
  elevation: number;
  headingRad: number;
  length: number;
  width: number;
}

export interface WorldData {
  seed: number;
  resolution: number; // Grid samples per side (N+1 vertices)
  worldWidth: number;
  worldLength: number;
  seaLevel: number;
  maxHeight: number;
  heights: Float32Array;
  temperatures: Float32Array;
  moistures: Float32Array;
  freshwater: Float32Array; // 0..1 rivers & lakes mask
  biomeIndices: Uint8Array;
  airfield: AirfieldInfo;
  configHash: string;
}

export function computeWorldConfigHash(config: GameConfig): string {
  const key = {
    s: config.general.seed,
    w: config.general.worldWidth,
    l: config.general.worldLength,
    sc: config.general.worldScale,
    mh: config.terrain.maxMountainHeight,
    r: config.terrain.resolution,
    nf: config.terrain.noiseFrequency,
    na: config.terrain.noiseAmplitude,
    md: config.terrain.mountainDensity,
    ic: config.terrain.islandCoverage,
    bw: config.terrain.beachWidth,
    sl: config.terrain.seaLevel,
    to: config.biomes.temperatureOffset,
    mo: config.biomes.moistureOffset,
    bs: config.biomes.biomeScale,
  };
  return JSON.stringify(key);
}

/**
 * Pure deterministic procedural island generator (runs cleanly inside Web Worker OR main thread).
 */
export function buildWorldDataSync(
  config: GameConfig,
  onProgress?: (pct: number, label: string) => void
): WorldData {
  const res = Math.max(128, Math.min(512, Math.round(config.terrain.resolution)));
  const gridSide = res + 1;
  const total = gridSide * gridSide;

  const worldWidth = config.general.worldWidth;
  const worldLength = config.general.worldLength;
  const halfW = worldWidth * 0.5;
  const halfL = worldLength * 0.5;
  const scale = config.general.worldScale;
  const seaLevel = config.terrain.seaLevel;
  const maxMountainHeight = config.terrain.maxMountainHeight;
  const freq = config.terrain.noiseFrequency / Math.max(0.25, scale);
  const amp = config.terrain.noiseAmplitude;
  const mountainDensity = config.terrain.mountainDensity;
  const coverage = config.terrain.islandCoverage;

  const seed = config.general.seed;
  const baseNoise = new SeededNoise(seed);
  const ridgeNoise = new SeededNoise(seed + 1013);
  const warpNoise = new SeededNoise(seed + 2741);
  const tempNoise = new SeededNoise(seed + 4937);
  const moistNoise = new SeededNoise(seed + 7919);
  const archipelagoNoise = new SeededNoise(seed + 104729);

  const heights = new Float32Array(total);
  const temperatures = new Float32Array(total);
  const moistures = new Float32Array(total);
  const freshwater = new Float32Array(total);
  const biomeIndices = new Uint8Array(total);

  onProgress?.(0.12, 'Sculpting mountain chains & coastlines...');

  // Island coverage maps radius threshold so ~50% of world is vibrant land + bays + small outer islets
  const coverageShift = (coverage - 0.52) * 0.42;

  for (let gz = 0; gz < gridSide; gz++) {
    const v = gz / res;
    const wz = (v - 0.5) * worldLength;
    const nz = (v - 0.5) * 2.0; // -1..1

    for (let gx = 0; gx < gridSide; gx++) {
      const u = gx / res;
      const wx = (u - 0.5) * worldWidth;
      const nx = (u - 0.5) * 2.0; // -1..1

      const idx = gz * gridSide + gx;

      // Domain-warped coordinates for organic peninsulas, bays, and valleys
      const sx = (wx / worldWidth) * 2.6 * freq;
      const sz = (wz / worldLength) * 2.6 * freq;

      const warpX = warpNoise.fbm(sx * 0.85 + 3.1, sz * 0.85 - 1.7, 3) * 0.36;
      const warpZ = warpNoise.fbm(sx * 0.85 - 4.4, sz * 0.85 + 2.8, 3) * 0.36;

      // Radial distance from center with warped coastline silhouette
      const rx = nx + warpX * 0.52;
      const rz = nz + warpZ * 0.52;
      const radialDist = Math.sqrt(rx * rx + rz * rz);

      // Smooth main island mask with dramatic peninsulas and bays
      const coastJitter = baseNoise.fbm(sx * 1.45 + 7.2, sz * 1.45 - 2.4, 4) * 0.28;
      const mainIslandMask = 1.0 - smoothstep(0.52 + coverageShift, 1.02 + coverageShift, radialDist - coastJitter);

      // Small surrounding satellite islands around outer ring
      const outerRing = smoothstep(0.58, 0.72, radialDist) * (1.0 - smoothstep(0.84, 0.96, radialDist));
      const isletRaw = archipelagoNoise.fbm(sx * 3.1, sz * 3.1, 4) * 0.5 + 0.5;
      const isletMask = outerRing * smoothstep(0.56, 0.74, isletRaw) * 0.55;

      // Strict outer ocean margin so island is cleanly finite & surrounded by ocean
      const edgeFade = 1.0 - smoothstep(0.86, 0.985, Math.max(Math.abs(nx), Math.abs(nz)));

      const landMask = clamp01(Math.max(mainIslandMask, isletMask)) * edgeFade;

      // Multi-frequency terrain synthesis:
      // 1. Rolling countryside hills & plains
      const rolling = baseNoise.warpedFbm(sx * 1.3, sz * 1.3, 0.32, 5) * 0.5 + 0.5;

      // 2. Plateaus & mesas via subtle terrace shaping
      const plateauNoise = baseNoise.fbm(sx * 0.9 + 11.4, sz * 0.9 - 6.1, 3) * 0.5 + 0.5;
      const plateauMask = smoothstep(0.56, 0.78, plateauNoise);
      const terraced = Math.floor(rolling * 5.0) / 5.0 + smoothstep(0.25, 0.75, (rolling * 5.0) % 1) / 5.0;
      const baseLandform = lerp(rolling, terraced, plateauMask * 0.38);

      // 3. Dramatic mountain chains (ridged noise) concentrated inland
      const ridgePrimary = ridgeNoise.ridged(sx * 1.15 + warpX, sz * 1.15 + warpZ, 5, 2.08, 0.52);
      const ridgeDetail = ridgeNoise.ridged(sx * 2.8 - 2.3, sz * 2.8 + 4.1, 3, 2.1, 0.45);
      const mountainRegion = smoothstep(0.55 - mountainDensity * 0.38, 0.88 - mountainDensity * 0.25,
        baseNoise.fbm(sx * 0.75 - 5.0, sz * 0.75 + 3.2, 3) * 0.5 + 0.5
      );
      const inlandFactor = smoothstep(0.28, 0.74, landMask);
      const mountainHeight =
        Math.pow(clamp01(ridgePrimary * 0.82 + ridgeDetail * 0.24), 1.55) *
        mountainRegion *
        inlandFactor *
        maxMountainHeight *
        amp;

      // 4. Coastal cliffs on selected headlands
      const cliffHeadland = smoothstep(0.55, 0.82, warpNoise.fbm(sx * 2.1, sz * 2.1, 3) * 0.5 + 0.5);
      const cliffBoost = smoothstep(0.08, 0.22, landMask) * (1.0 - smoothstep(0.3, 0.55, landMask)) * cliffHeadland * 68;

      // Combine seabed + hills + cliffs + dramatic mountains
      let h: number;
      if (landMask < 0.09) {
        // Underwater continental shelf & deep ocean basin
        const shelfT = smoothstep(0.0, 0.09, landMask);
        h = seaLevel + lerp(-125, -1.2, Math.pow(shelfT, 0.75));
      } else {
        const landT = smoothstep(0.09, 0.45, landMask);
        const hills = (baseLandform * 165 + 14) * landT * amp;
        h = seaLevel - 1.2 + hills + cliffBoost + mountainHeight;
      }

      heights[idx] = h;

      // Temperature (latitude + elevation lapse rate + macro noise)
      const latFactor = 1.0 - Math.abs(nz) * 0.32;
      const elevCooling = clamp01((h - seaLevel) / Math.max(400, maxMountainHeight)) * 0.72;
      const tNoise = tempNoise.fbm(sx * 0.7 * config.biomes.biomeScale, sz * 0.7 * config.biomes.biomeScale, 3) * 0.22;
      temperatures[idx] = clamp01(0.64 * latFactor + tNoise - elevCooling + config.biomes.temperatureOffset);

      // Moisture (coastal humidity + rain shadow + macro noise)
      const coastalHumidity = (1.0 - inlandFactor) * 0.16;
      const mNoise = moistNoise.fbm(sx * 0.85 * config.biomes.biomeScale + 4.1, sz * 0.85 * config.biomes.biomeScale - 3.3, 4) * 0.36;
      moistures[idx] = clamp01(0.52 + mNoise + coastalHumidity + config.biomes.moistureOffset);
    }
  }

  onProgress?.(0.52, 'Carving rivers, highland lakes & valleys...');

  // Carve procedural rivers from high mountain springs down to the sea via steepest-descent tracing
  const numRivers = 7;
  const springCandidates: Array<{ gx: number; gz: number; h: number }> = [];
  for (let gz = Math.floor(res * 0.22); gz < Math.floor(res * 0.78); gz += 6) {
    for (let gx = Math.floor(res * 0.22); gx < Math.floor(res * 0.78); gx += 6) {
      const h = heights[gz * gridSide + gx];
      if (h > seaLevel + 240 && h < seaLevel + maxMountainHeight * 0.75) {
        springCandidates.push({ gx, gz, h });
      }
    }
  }
  springCandidates.sort((a, b) => b.h - a.h);

  const chosenSprings: Array<{ gx: number; gz: number }> = [];
  const minSpringDistSq = (res * 0.14) * (res * 0.14);

  for (const cand of springCandidates) {
    if (chosenSprings.length >= numRivers) break;
    let tooClose = false;
    for (const s of chosenSprings) {
      const dx = cand.gx - s.gx;
      const dz = cand.gz - s.gz;
      if (dx * dx + dz * dz < minSpringDistSq) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) chosenSprings.push({ gx: cand.gx, gz: cand.gz });
  }

  const dirs = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [1, -1], [-1, 1], [1, 1],
  ];

  for (const spring of chosenSprings) {
    let cx = spring.gx;
    let cz = spring.gz;
    let prevDx = 0;
    let prevDz = 0;
    const maxSteps = res;

    for (let step = 0; step < maxSteps; step++) {
      const cIdx = cz * gridSide + cx;
      const curH = heights[cIdx];
      if (curH <= seaLevel + 1.0) break;

      // River widens gently as it approaches the coast
      const progress = clamp01(step / (res * 0.45));
      const riverRadius = Math.round(lerp(1.5, 3.2, progress));
      const carveDepth = lerp(5, 14, progress);

      for (let oz = -riverRadius; oz <= riverRadius; oz++) {
        const rz = cz + oz;
        if (rz < 1 || rz >= res) continue;
        for (let ox = -riverRadius; ox <= riverRadius; ox++) {
          const rx = cx + ox;
          if (rx < 1 || rx >= res) continue;
          const dist = Math.sqrt(ox * ox + oz * oz);
          if (dist > riverRadius + 0.5) continue;
          const falloff = 1.0 - smoothstep(0, riverRadius + 0.5, dist);
          const nIdx = rz * gridSide + rx;
          heights[nIdx] = Math.max(seaLevel - 2, heights[nIdx] - carveDepth * falloff * 0.45);
          freshwater[nIdx] = Math.max(freshwater[nIdx], falloff);
          moistures[nIdx] = clamp01(moistures[nIdx] + falloff * 0.25);
        }
      }

      // Find steepest downhill neighbor (with mild momentum to avoid oscillation)
      let bestX = cx;
      let bestZ = cz;
      let bestScore = Infinity;

      for (const [dx, dz] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx <= 1 || nx >= res - 1 || nz <= 1 || nz >= res - 1) continue;
        const nh = heights[nz * gridSide + nx];
        const momentumBonus = (dx * prevDx + dz * prevDz) * 3.5;
        const score = nh - momentumBonus;
        if (score < bestScore) {
          bestScore = score;
          bestX = nx;
          bestZ = nz;
        }
      }

      if (bestX === cx && bestZ === cz) {
        // Basin reached -> form a scenic highland lake!
        const lakeR = 5;
        const lakeLevel = curH - 2.5;
        for (let oz = -lakeR; oz <= lakeR; oz++) {
          const rz = cz + oz;
          if (rz < 1 || rz >= res) continue;
          for (let ox = -lakeR; ox <= lakeR; ox++) {
            const rx = cx + ox;
            if (rx < 1 || rx >= res) continue;
            const d = Math.sqrt(ox * ox + oz * oz);
            if (d <= lakeR) {
              const fall = 1.0 - smoothstep(lakeR * 0.45, lakeR, d);
              const lIdx = rz * gridSide + rx;
              heights[lIdx] = lerp(heights[lIdx], lakeLevel, fall * 0.85);
              freshwater[lIdx] = Math.max(freshwater[lIdx], fall);
            }
          }
        }
        break;
      }

      prevDx = bestX - cx;
      prevDz = bestZ - cz;
      cx = bestX;
      cz = bestZ;
    }
  }

  onProgress?.(0.75, 'Constructing coastal airfield & plateau...');

  // Find a scenic, relatively flat lowland meadow near the southern/central coast for the Airfield
  let bestAirfieldX = 0;
  let bestAirfieldZ = worldLength * 0.14;
  let bestAirfieldElev = seaLevel + 32;
  let bestScore = Infinity;

  const searchMin = Math.floor(res * 0.25);
  const searchMax = Math.floor(res * 0.75);
  for (let gz = searchMin; gz <= searchMax; gz += 4) {
    for (let gx = searchMin; gx <= searchMax; gx += 4) {
      const idx = gz * gridSide + gx;
      const h = heights[idx];
      if (h < seaLevel + 18 || h > seaLevel + 135) continue;
      if (freshwater[idx] > 0.15) continue;

      // Check local flatness across 3x3 neighborhood
      const hL = heights[gz * gridSide + (gx - 2)];
      const hR = heights[gz * gridSide + (gx + 2)];
      const hU = heights[(gz - 2) * gridSide + gx];
      const hD = heights[(gz + 2) * gridSide + gx];
      const roughness = Math.abs(hL - hR) + Math.abs(hU - hD);

      const wx = (gx / res - 0.5) * worldWidth;
      const wz = (gz / res - 0.5) * worldLength;
      const distCenter = Math.sqrt(wx * wx + wz * wz) / (worldWidth * 0.5);
      const score = roughness * 2.8 + Math.abs(distCenter - 0.28) * 90 + Math.abs(h - (seaLevel + 45)) * 0.4;

      if (score < bestScore) {
        bestScore = score;
        bestAirfieldX = wx;
        bestAirfieldZ = wz;
        bestAirfieldElev = h;
      }
    }
  }

  const airfield: AirfieldInfo = {
    x: bestAirfieldX,
    z: bestAirfieldZ,
    elevation: Math.max(seaLevel + 16, bestAirfieldElev),
    headingRad: 0, // Aligned North-South (-Z forward) for crisp runway takeoff
    length: 520,
    width: 64,
  };

  // Smoothly grade and flatten terrain around the airfield runway so it sits cleanly without abrupt cliffs
  const padHalfX = airfield.width * 1.45;
  const padHalfZ = airfield.length * 0.65;
  const blendMargin = 220;

  for (let gz = 0; gz < gridSide; gz++) {
    const wz = (gz / res) * worldLength - halfL;
    const dz = Math.abs(wz - airfield.z);
    if (dz > padHalfZ + blendMargin) continue;

    for (let gx = 0; gx < gridSide; gx++) {
      const wx = (gx / res) * worldWidth - halfW;
      const dx = Math.abs(wx - airfield.x);
      if (dx > padHalfX + blendMargin) continue;

      const overX = Math.max(0, dx - padHalfX);
      const overZ = Math.max(0, dz - padHalfZ);
      const dist = Math.sqrt(overX * overX + overZ * overZ);
      if (dist >= blendMargin) continue;

      const flattenT = 1.0 - smoothstep(0, blendMargin, dist);
      const idx = gz * gridSide + gx;
      heights[idx] = lerp(heights[idx], airfield.elevation, flattenT);
      if (flattenT > 0.65) {
        freshwater[idx] = 0;
      }
    }
  }

  onProgress?.(0.92, 'Classifying biomes...');

  // Precompute dominant biome index for fast map & vegetation queries
  const cellSizeX = worldWidth / res;
  const cellSizeZ = worldLength / res;

  for (let gz = 0; gz < gridSide; gz++) {
    for (let gx = 0; gx < gridSide; gx++) {
      const idx = gz * gridSide + gx;
      const h = heights[idx] - seaLevel;
      const temp = temperatures[idx];
      const moist = moistures[idx];

      const gxL = Math.max(0, gx - 1);
      const gxR = Math.min(res, gx + 1);
      const gzU = Math.max(0, gz - 1);
      const gzD = Math.min(res, gz + 1);
      const dhdx = (heights[gz * gridSide + gxR] - heights[gz * gridSide + gxL]) / (2 * cellSizeX);
      const dhdz = (heights[gzD * gridSide + gx] - heights[gzU * gridSide + gx]) / (2 * cellSizeZ);
      const slope = clamp01(Math.sqrt(dhdx * dhdx + dhdz * dhdz));

      let bIdx = 4; // grassland
      if (h < config.terrain.beachWidth && slope < 0.35) bIdx = 0; // beach
      else if (h > 920) bIdx = 8; // snow
      else if (h > 660) bIdx = 7; // alpine
      else if (h > 310 && temp < 0.52) bIdx = 6; // pine_forest
      else if (h < 100 && moist > 0.7) bIdx = 1; // wetland
      else if (h < 250 && temp > 0.66 && moist > 0.56) bIdx = 2; // tropical_forest
      else if (moist < 0.33 && temp > 0.48) bIdx = 3; // dryland
      else if (moist > 0.52) bIdx = 5; // temperate_forest
      else bIdx = 4; // grassland

      biomeIndices[idx] = bIdx;
    }
  }

  onProgress?.(1.0, 'World ready');

  return {
    seed,
    resolution: res,
    worldWidth,
    worldLength,
    seaLevel,
    maxHeight: maxMountainHeight,
    heights,
    temperatures,
    moistures,
    freshwater,
    biomeIndices,
    airfield,
    configHash: computeWorldConfigHash(config),
  };
}

// ---------- IndexedDB Terrain Cache ----------
const DB_NAME = 'skybound_world_cache_v1';
const STORE_NAME = 'worlds';

function openCacheDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'configHash' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function loadCachedWorld(configHash: string): Promise<WorldData | null> {
  const db = await openCacheDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(configHash);
      req.onsuccess = () => {
        const data = req.result as WorldData | undefined;
        resolve(data && data.heights instanceof Float32Array ? data : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveCachedWorld(data: WorldData): Promise<void> {
  const db = await openCacheDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(data);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export class WorldGenerator {
  private currentWorld: WorldData | null = null;
  private worker: Worker | null = null;

  getWorldData(): WorldData | null {
    return this.currentWorld;
  }

  async generate(
    config: GameConfig,
    options: { skipCache?: boolean; onProgress?: (pct: number, label: string) => void } = {}
  ): Promise<WorldData> {
    const hash = computeWorldConfigHash(config);

    if (!options.skipCache) {
      options.onProgress?.(0.05, 'Checking terrain cache...');
      const cached = await loadCachedWorld(hash);
      if (cached) {
        this.currentWorld = cached;
        options.onProgress?.(1.0, 'Loaded cached island');
        return cached;
      }
    }

    // Generate off the main thread with a Web Worker when available
    const world = await this.generateInWorkerOrSync(config, options.onProgress);
    this.currentWorld = world;
    // Save asynchronously in background
    void saveCachedWorld(world);
    return world;
  }

  private generateInWorkerOrSync(
    config: GameConfig,
    onProgress?: (pct: number, label: string) => void
  ): Promise<WorldData> {
    return new Promise((resolve) => {
      try {
        if (this.worker) {
          this.worker.terminate();
          this.worker = null;
        }
        const worker = new Worker(new URL('./terrainWorker.ts', import.meta.url), {
          type: 'module',
        });
        this.worker = worker;

        worker.onmessage = (ev: MessageEvent) => {
          const msg = ev.data;
          if (msg.type === 'progress') {
            onProgress?.(msg.pct, msg.label);
          } else if (msg.type === 'done') {
            worker.terminate();
            this.worker = null;
            resolve(msg.world as WorldData);
          }
        };

        worker.onerror = () => {
          worker.terminate();
          this.worker = null;
          resolve(buildWorldDataSync(config, onProgress));
        };

        worker.postMessage({ type: 'generate', config });
      } catch {
        resolve(buildWorldDataSync(config, onProgress));
      }
    });
  }

  /** Fast O(1) bilinear height interpolation in world space */
  getHeightAt(wx: number, wz: number): number {
    const w = this.currentWorld;
    if (!w) return 0;

    const u = (wx / w.worldWidth + 0.5) * w.resolution;
    const v = (wz / w.worldLength + 0.5) * w.resolution;

    if (u < 0 || u >= w.resolution || v < 0 || v >= w.resolution) {
      return w.seaLevel - 120;
    }

    const x0 = Math.floor(u);
    const z0 = Math.floor(v);
    const x1 = Math.min(w.resolution, x0 + 1);
    const z1 = Math.min(w.resolution, z0 + 1);
    const tx = u - x0;
    const tz = v - z0;

    const stride = w.resolution + 1;
    const h00 = w.heights[z0 * stride + x0];
    const h10 = w.heights[z0 * stride + x1];
    const h01 = w.heights[z1 * stride + x0];
    const h11 = w.heights[z1 * stride + x1];

    const h0 = h00 + (h10 - h00) * tx;
    const h1 = h01 + (h11 - h01) * tx;
    return h0 + (h1 - h0) * tz;
  }

  /** Fast bilinear sampling of temperature, moisture, freshwater, slope, and biome */
  sampleAt(wx: number, wz: number): {
    height: number;
    temperature: number;
    moisture: number;
    freshwater: number;
    slope: number;
    biomeIndex: number;
  } {
    const w = this.currentWorld;
    if (!w) {
      return { height: 0, temperature: 0.5, moisture: 0.5, freshwater: 0, slope: 0, biomeIndex: 4 };
    }

    const u = (wx / w.worldWidth + 0.5) * w.resolution;
    const v = (wz / w.worldLength + 0.5) * w.resolution;

    if (u < 0 || u >= w.resolution || v < 0 || v >= w.resolution) {
      return {
        height: w.seaLevel - 120,
        temperature: 0.5,
        moisture: 0.8,
        freshwater: 0,
        slope: 0,
        biomeIndex: 0,
      };
    }

    const x0 = Math.floor(u);
    const z0 = Math.floor(v);
    const x1 = Math.min(w.resolution, x0 + 1);
    const z1 = Math.min(w.resolution, z0 + 1);
    const tx = u - x0;
    const tz = v - z0;
    const stride = w.resolution + 1;

    const i00 = z0 * stride + x0;
    const i10 = z0 * stride + x1;
    const i01 = z1 * stride + x0;
    const i11 = z1 * stride + x1;

    const bilerp = (arr: Float32Array) => {
      const a = arr[i00] + (arr[i10] - arr[i00]) * tx;
      const b = arr[i01] + (arr[i11] - arr[i01]) * tx;
      return a + (b - a) * tz;
    };

    const height = bilerp(w.heights);
    const temperature = bilerp(w.temperatures);
    const moisture = bilerp(w.moistures);
    const freshwater = bilerp(w.freshwater);

    const step = w.worldWidth / w.resolution;
    const dhdx = (w.heights[i10] - w.heights[i00]) / step;
    const dhdz = (w.heights[i01] - w.heights[i00]) / step;
    const slope = clamp01(Math.sqrt(dhdx * dhdx + dhdz * dhdz));

    return {
      height,
      temperature,
      moisture,
      freshwater,
      slope,
      biomeIndex: w.biomeIndices[i00],
    };
  }

  isInsideRunway(wx: number, wz: number, margin = 22): boolean {
    const w = this.currentWorld;
    if (!w) return false;
    const af = w.airfield;
    return (
      Math.abs(wx - af.x) <= af.width * 0.5 + margin &&
      Math.abs(wz - af.z) <= af.length * 0.5 + margin
    );
  }

  dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}
