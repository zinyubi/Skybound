import { BiomeConfig, BiomeId, BiomesGlobalConfig } from './config';
import { clamp01, lerp, smoothstep } from './noise';

export const BIOME_ORDER: BiomeId[] = [
  'beach',
  'wetland',
  'tropical_forest',
  'dryland',
  'grassland',
  'temperate_forest',
  'pine_forest',
  'alpine',
  'snow',
];

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return {
    r: ((n >> 16) & 255) / 255,
    g: ((n >> 8) & 255) / 255,
    b: (n & 255) / 255,
  };
}

export interface BiomeSample {
  dominantBiome: BiomeId;
  dominantIndex: number;
  color: RGB;
  roughness: number;
  treeDensity: number;
  rockDensity: number;
  grassDensity: number;
}

export class BiomeManager {
  private biomeColorsPrimary: Record<BiomeId, RGB>;
  private biomeColorsSecondary: Record<BiomeId, RGB>;
  private config: BiomesGlobalConfig;
  private cliffColor: RGB = { r: 0.44, g: 0.47, b: 0.49 };
  private riverBedColor: RGB = { r: 0.16, g: 0.62, b: 0.66 };
  private deepSandColor: RGB = { r: 0.72, g: 0.79, b: 0.68 };

  constructor(config: BiomesGlobalConfig) {
    this.config = config;
    this.biomeColorsPrimary = {} as Record<BiomeId, RGB>;
    this.biomeColorsSecondary = {} as Record<BiomeId, RGB>;
    this.rebuildPalette();
  }

  updateConfig(config: BiomesGlobalConfig): void {
    this.config = config;
    this.rebuildPalette();
  }

  private rebuildPalette(): void {
    for (const id of BIOME_ORDER) {
      const b = this.config.biomes[id];
      this.biomeColorsPrimary[id] = hexToRgb(b.primaryColor);
      this.biomeColorsSecondary[id] = hexToRgb(b.secondaryColor);
    }
  }

  getBiomeConfig(id: BiomeId): BiomeConfig {
    return this.config.biomes[id];
  }

  /**
   * Computes smoothly blended biome shading and ecological rules from elevation,
   * temperature, moisture, slope (0=flat, 1=vertical), coastline height, river proximity, and detail noise.
   */
  evaluate(
    elevation: number,
    temperature: number,
    moisture: number,
    slope: number,
    freshwater: number,
    detailNoise: number,
    beachWidth: number,
    seaLevel: number
  ): BiomeSample {
    const elevAboveSea = elevation - seaLevel;
    const temp = clamp01(temperature + this.config.temperatureOffset);
    const moist = clamp01(moisture + this.config.moistureOffset + freshwater * 0.35);

    // Underwater seabed tint
    if (elevAboveSea < -1.5) {
      const depthT = smoothstep(-45, -1.5, elevAboveSea);
      return {
        dominantBiome: 'beach',
        dominantIndex: 0,
        color: {
          r: lerp(0.11, this.deepSandColor.r, depthT),
          g: lerp(0.32, this.deepSandColor.g, depthT),
          b: lerp(0.46, this.deepSandColor.b, depthT),
        },
        roughness: 0.9,
        treeDensity: 0,
        rockDensity: 0,
        grassDensity: 0,
      };
    }

    // Smooth biome weights
    const beachBand = Math.max(6, beachWidth);
    const wBeach = (1.0 - smoothstep(beachBand * 0.35, beachBand * 1.15, elevAboveSea)) * (1.0 - smoothstep(0.28, 0.52, slope));
    const wSnow = smoothstep(820, 1040, elevAboveSea) * (1.0 - smoothstep(0.55, 0.85, slope));
    const wAlpine = smoothstep(560, 740, elevAboveSea) * (1.0 - wSnow * 0.85);
    const lowMidMask = (1.0 - wBeach) * (1.0 - smoothstep(540, 760, elevAboveSea));

    const wPine =
      smoothstep(220, 390, elevAboveSea) *
      (1.0 - smoothstep(680, 860, elevAboveSea)) *
      (1.0 - smoothstep(0.48, 0.68, temp));

    const wWetland =
      lowMidMask *
      (1.0 - smoothstep(55, 130, elevAboveSea)) *
      smoothstep(0.64, 0.84, moist) *
      (1.0 - smoothstep(0.15, 0.35, slope));

    const wTropical =
      lowMidMask *
      (1.0 - smoothstep(180, 320, elevAboveSea)) *
      smoothstep(0.62, 0.8, temp) *
      smoothstep(0.52, 0.72, moist);

    const wDryland =
      lowMidMask *
      smoothstep(0.46, 0.68, temp) *
      (1.0 - smoothstep(0.22, 0.42, moist));

    const wTempForest =
      lowMidMask *
      smoothstep(0.46, 0.68, moist) *
      (1.0 - wTropical * 0.75) *
      (1.0 - wWetland * 0.7) *
      (1.0 - wPine * 0.6);

    const wGrassland =
      lowMidMask *
      Math.max(0.05, 1.0 - (wDryland + wTempForest + wTropical + wWetland + wPine) * 0.8);

    const weights: Record<BiomeId, number> = {
      beach: wBeach,
      wetland: wWetland,
      tropical_forest: wTropical,
      dryland: wDryland,
      grassland: wGrassland,
      temperate_forest: wTempForest,
      pine_forest: wPine,
      alpine: wAlpine,
      snow: wSnow,
    };

    let totalW = 0;
    let dominantBiome: BiomeId = 'grassland';
    let dominantIndex = 4;
    let bestW = -1;

    for (let i = 0; i < BIOME_ORDER.length; i++) {
      const id = BIOME_ORDER[i];
      const w = weights[id];
      totalW += w;
      if (w > bestW) {
        bestW = w;
        dominantBiome = id;
        dominantIndex = i;
      }
    }

    if (totalW < 1e-5) {
      totalW = 1;
      weights.grassland = 1;
    }

    let r = 0;
    let g = 0;
    let b = 0;
    let treeDensity = 0;
    let rockDensity = 0;
    let grassDensity = 0;
    let roughness = 0;

    const shadeMix = clamp01(detailNoise * 0.5 + 0.5);

    for (const id of BIOME_ORDER) {
      const w = weights[id] / totalW;
      if (w <= 0.001) continue;
      const cfg = this.config.biomes[id];
      const c1 = this.biomeColorsPrimary[id];
      const c2 = this.biomeColorsSecondary[id];
      r += lerp(c1.r, c2.r, shadeMix) * w;
      g += lerp(c1.g, c2.g, shadeMix) * w;
      b += lerp(c1.b, c2.b, shadeMix) * w;
      treeDensity += cfg.treeDensity * w;
      rockDensity += cfg.rockDensity * w;
      grassDensity += cfg.grassDensity * w;
      roughness += cfg.groundRoughness * w;
    }

    // Coastal cliffs and steep mountain rock strata (Genshin/Ghibli painterly contrast)
    const cliffFactor = smoothstep(0.36, 0.68, slope);
    if (cliffFactor > 0.001) {
      // Warm coastal limestone near sea, cooler slate rock high up
      const highFactor = smoothstep(180, 750, elevAboveSea);
      const cliffR = lerp(0.56, this.cliffColor.r, highFactor);
      const cliffG = lerp(0.53, this.cliffColor.g, highFactor);
      const cliffB = lerp(0.48, this.cliffColor.b + 0.04, highFactor);
      r = lerp(r, cliffR, cliffFactor * 0.88);
      g = lerp(g, cliffG, cliffFactor * 0.88);
      b = lerp(b, cliffB, cliffFactor * 0.88);
      treeDensity *= 1.0 - cliffFactor;
    }

    // Lush emerald riverbank & turquoise freshwater shimmer
    if (freshwater > 0.02) {
      const bankLush = smoothstep(0.05, 0.45, freshwater) * (1.0 - smoothstep(0.55, 0.85, freshwater));
      r = lerp(r, 0.25, bankLush * 0.4);
      g = lerp(g, 0.68, bankLush * 0.4);
      b = lerp(b, 0.34, bankLush * 0.4);

      const waterFill = smoothstep(0.58, 0.92, freshwater);
      r = lerp(r, this.riverBedColor.r, waterFill);
      g = lerp(g, this.riverBedColor.g, waterFill);
      b = lerp(b, this.riverBedColor.b, waterFill);
    }

    return {
      dominantBiome,
      dominantIndex,
      color: { r, g, b },
      roughness,
      treeDensity,
      rockDensity,
      grassDensity,
    };
  }
}
