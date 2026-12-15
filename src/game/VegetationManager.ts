import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BIOME_ORDER, BiomeManager } from './BiomeManager';
import { GameConfig } from './config';
import { mulberry32, SeededNoise } from './noise';
import { WorldGenerator } from './WorldGenerator';

interface VegZone {
  centerX: number;
  centerZ: number;
  group: THREE.Group;
  detailGroup: THREE.Group; // Bushes, grass, fallen logs (shorter LOD distance)
}

interface VegAssets {
  pineTrunkGeo: THREE.BufferGeometry;
  pineFoliageGeo: THREE.BufferGeometry;
  broadTrunkGeo: THREE.BufferGeometry;
  broadFoliageGeo: THREE.BufferGeometry;
  palmTrunkGeo: THREE.BufferGeometry;
  palmFoliageGeo: THREE.BufferGeometry;
  bushGeo: THREE.BufferGeometry;
  grassGeo: THREE.BufferGeometry;
  rockGeo: THREE.BufferGeometry;
  logGeo: THREE.BufferGeometry;

  trunkMat: THREE.MeshStandardMaterial;
  pineMat: THREE.MeshStandardMaterial;
  broadMat: THREE.MeshStandardMaterial;
  palmMat: THREE.MeshStandardMaterial;
  bushMat: THREE.MeshStandardMaterial;
  grassMat: THREE.MeshStandardMaterial;
  rockMat: THREE.MeshStandardMaterial;
}

export class VegetationManager {
  readonly group = new THREE.Group();
  private zones: VegZone[] = [];
  private assets: VegAssets | null = null;

  private ensureAssets(): VegAssets {
    if (this.assets) return this.assets;

    // 1. Pine tree (trunk + 3-tiered stylized conical foliage, bottom-center pivoted at y=0)
    const pineTrunkGeo = new THREE.CylinderGeometry(0.45, 0.78, 5.2, 6);
    pineTrunkGeo.translate(0, 2.6, 0);

    const p1 = new THREE.ConeGeometry(4.4, 7.0, 7);
    p1.translate(0, 7.2, 0);
    const p2 = new THREE.ConeGeometry(3.4, 6.2, 7);
    p2.translate(0, 11.4, 0);
    const p3 = new THREE.ConeGeometry(2.2, 5.2, 7);
    p3.translate(0, 15.0, 0);
    const pineFoliageGeo = mergeGeometries([p1, p2, p3], false);
    p1.dispose();
    p2.dispose();
    p3.dispose();

    // 2. Broadleaf tree (tapered trunk + multi-cluster stylized Ghibli crown)
    const broadTrunkGeo = new THREE.CylinderGeometry(0.5, 0.92, 5.8, 6);
    broadTrunkGeo.translate(0, 2.9, 0);

    const b1 = new THREE.IcosahedronGeometry(3.9, 1);
    b1.scale(1.15, 0.88, 1.1);
    b1.translate(0, 8.8, 0);
    const b2 = new THREE.IcosahedronGeometry(2.8, 1);
    b2.translate(2.3, 7.8, 1.2);
    const b3 = new THREE.IcosahedronGeometry(2.6, 1);
    b3.translate(-2.2, 8.0, -1.1);
    const b4 = new THREE.IcosahedronGeometry(2.4, 1);
    b4.translate(0.3, 11.1, -0.5);
    const broadFoliageGeo = mergeGeometries([b1, b2, b3, b4], false);
    b1.dispose();
    b2.dispose();
    b3.dispose();
    b4.dispose();

    // 3. Palm tree (slightly curved segmented trunk + arched radial fronds)
    const tSeg1 = new THREE.CylinderGeometry(0.36, 0.56, 4.2, 6);
    tSeg1.translate(0, 2.1, 0);
    const tSeg2 = new THREE.CylinderGeometry(0.28, 0.38, 4.2, 6);
    tSeg2.rotateZ(-0.14);
    tSeg2.translate(0.32, 6.0, 0);
    const tSeg3 = new THREE.CylinderGeometry(0.22, 0.29, 3.8, 6);
    tSeg3.rotateZ(-0.24);
    tSeg3.translate(1.0, 9.6, 0);
    const palmTrunkGeo = mergeGeometries([tSeg1, tSeg2, tSeg3], false);
    tSeg1.dispose();
    tSeg2.dispose();
    tSeg3.dispose();

    const frondParts: THREE.BufferGeometry[] = [];
    for (let f = 0; f < 6; f++) {
      const ang = (f / 6) * Math.PI * 2;
      const frond = new THREE.ConeGeometry(1.15, 5.4, 4);
      frond.scale(1.0, 1.0, 0.22);
      frond.rotateZ(-1.18);
      frond.translate(2.4, 0, 0);
      frond.rotateY(ang);
      frond.translate(1.45, 11.2, 0);
      frondParts.push(frond);
    }
    const palmFoliageGeo = mergeGeometries(frondParts, false);
    frondParts.forEach((g) => g.dispose());

    // 4. Stylized Bush (multi-lobe shrub)
    const bu1 = new THREE.IcosahedronGeometry(1.7, 0);
    bu1.scale(1.2, 0.78, 1.1);
    bu1.translate(0, 1.05, 0);
    const bu2 = new THREE.IcosahedronGeometry(1.2, 0);
    bu2.translate(1.2, 0.85, 0.5);
    const bushGeo = mergeGeometries([bu1, bu2], false);
    bu1.dispose();
    bu2.dispose();

    // 5. Grass cluster (3 crossed tapered blades)
    const gParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.ConeGeometry(0.65, 2.2, 3);
      blade.rotateY((i / 3) * Math.PI);
      blade.translate((i - 1) * 0.45, 1.0, (i % 2) * 0.35);
      gParts.push(blade);
    }
    const grassGeo = mergeGeometries(gParts, false);
    gParts.forEach((g) => g.dispose());

    // 6. Angular Stylized Boulder / Rock
    const rockGeo = new THREE.DodecahedronGeometry(2.6, 0);
    rockGeo.scale(1.25, 0.72, 1.05);
    rockGeo.translate(0, 1.15, 0);

    // 7. Fallen Log
    const logGeo = new THREE.CylinderGeometry(0.45, 0.58, 6.2, 6);
    logGeo.rotateZ(Math.PI / 2);
    logGeo.translate(0, 0.45, 0);

    // Shared PBR materials with varied roughness
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x73523a,
      roughness: 0.92,
      metalness: 0.02,
      flatShading: true,
    });
    const pineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.02,
      flatShading: true,
    });
    const broadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.02,
      flatShading: true,
    });
    const palmMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.76,
      metalness: 0.03,
      flatShading: true,
    });
    const bushMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
      flatShading: true,
    });
    const grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.0,
      flatShading: true,
    });
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.04,
      flatShading: true,
    });

    this.assets = {
      pineTrunkGeo,
      pineFoliageGeo,
      broadTrunkGeo,
      broadFoliageGeo,
      palmTrunkGeo,
      palmFoliageGeo,
      bushGeo,
      grassGeo,
      rockGeo,
      logGeo,
      trunkMat,
      pineMat,
      broadMat,
      palmMat,
      bushMat,
      grassMat,
      rockMat,
    };
    return this.assets;
  }

  build(worldGen: WorldGenerator, config: GameConfig, biomeManager: BiomeManager): void {
    this.clearZones();
    const world = worldGen.getWorldData();
    if (!world) return;

    const assets = this.ensureAssets();
    const zonesPerSide = 4;
    const zoneW = world.worldWidth / zonesPerSide;
    const zoneL = world.worldLength / zonesPerSide;
    const clusterNoise = new SeededNoise(world.seed + 31337);
    const rand = mulberry32(world.seed + 9973);

    const treeDensityMul = config.vegetation.treeDensity;
    const treeScale = config.vegetation.treeScale;
    const forestCov = config.vegetation.forestCoverage;
    const rockDensityMul = config.vegetation.rockDensity;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    // Budget per zone balanced for silky 60fps desktop & 30-60fps Android
    const maxCandidatesPerZone = Math.round(780 * Math.max(0.25, treeDensityMul));

    for (let zz = 0; zz < zonesPerSide; zz++) {
      for (let zx = 0; zx < zonesPerSide; zx++) {
        const minX = -world.worldWidth * 0.5 + zx * zoneW;
        const minZ = -world.worldLength * 0.5 + zz * zoneL;

        const pines: Array<{ x: number; y: number; z: number; s: number; r: number; c: number }> = [];
        const broads: Array<{ x: number; y: number; z: number; s: number; r: number; c: number }> = [];
        const palms: Array<{ x: number; y: number; z: number; s: number; r: number; c: number }> = [];
        const bushes: Array<{ x: number; y: number; z: number; s: number; r: number; c: number }> = [];
        const grasses: Array<{ x: number; y: number; z: number; s: number; r: number; c: number }> = [];
        const rocks: Array<{ x: number; y: number; z: number; s: number; r: number; c: number }> = [];
        const logs: Array<{ x: number; y: number; z: number; s: number; r: number }> = [];

        // Simple spatial cell hash to prevent overlapping trees
        const occupied = new Set<string>();

        for (let i = 0; i < maxCandidatesPerZone; i++) {
          const wx = minX + rand() * zoneW;
          const wz = minZ + rand() * zoneL;

          if (worldGen.isInsideRunway(wx, wz, 55)) continue;

          const s = worldGen.sampleAt(wx, wz);
          const elevAboveSea = s.height - world.seaLevel;
          if (elevAboveSea < 2.2) continue; // Never underwater
          if (s.freshwater > 0.45) continue; // Keep rivers/lakes clear
          if (s.slope > 0.44) continue; // Never on extreme cliffs

          const biomeId = BIOME_ORDER[s.biomeIndex] ?? 'grassland';
          const bCfg = biomeManager.getBiomeConfig(biomeId);

          // Forest cluster & clearing noise
          const grove = clusterNoise.fbm(wx * 0.0011, wz * 0.0011, 3) * 0.5 + 0.5;
          const inGrove = grove > 1.0 - forestCov;

          // Trees
          if (inGrove && rand() < bCfg.treeDensity * 0.85) {
            const cellKey = `${Math.floor(wx / 22)},${Math.floor(wz / 22)}`;
            if (!occupied.has(cellKey)) {
              occupied.add(cellKey);
              const tType = bCfg.treeTypes[Math.floor(rand() * bCfg.treeTypes.length)] ?? 'broadleaf';
              const sc = treeScale * (0.85 + rand() * 0.35) * 1.35;
              const rot = rand() * Math.PI * 2;
              const entry = {
                x: wx,
                y: s.height - 0.55,
                z: wz,
                s: sc,
                r: rot,
                c: rand(),
              };

              if (tType === 'pine') pines.push(entry);
              else if (tType === 'palm') palms.push(entry);
              else broads.push(entry);

              // Occasional fallen log near dense forest trees
              if (rand() < 0.06 && s.slope < 0.2) {
                logs.push({
                  x: wx + (rand() - 0.5) * 16,
                  y: worldGen.getHeightAt(wx + 6, wz) - 0.15,
                  z: wz + (rand() - 0.5) * 16,
                  s: 0.85 + rand() * 0.5,
                  r: rand() * Math.PI,
                });
              }
              continue;
            }
          }

          // Rocks & boulders
          if (rand() < bCfg.rockDensity * rockDensityMul * 0.22) {
            rocks.push({
              x: wx,
              y: s.height - 0.5,
              z: wz,
              s: (0.7 + rand() * 1.9) * treeScale,
              r: rand() * Math.PI * 2,
              c: rand(),
            });
            continue;
          }

          // Bushes & grass clusters
          if (rand() < bCfg.grassDensity * 0.25) {
            if (rand() < 0.45) {
              bushes.push({
                x: wx,
                y: s.height - 0.25,
                z: wz,
                s: (0.85 + rand() * 0.7) * treeScale,
                r: rand() * Math.PI * 2,
                c: rand(),
              });
            } else {
              grasses.push({
                x: wx,
                y: s.height - 0.15,
                z: wz,
                s: (1.0 + rand() * 0.8) * treeScale,
                r: rand() * Math.PI * 2,
                c: rand(),
              });
            }
          }
        }

        const zoneGroup = new THREE.Group();
        const detailGroup = new THREE.Group();

        const makeInstanced = (
          geo: THREE.BufferGeometry,
          mat: THREE.Material,
          list: Array<{ x: number; y: number; z: number; s: number; r: number; c?: number }>,
          paletteFn?: (t: number, target: THREE.Color) => void,
          castShadow = false
        ): THREE.InstancedMesh | null => {
          if (list.length === 0) return null;
          const im = new THREE.InstancedMesh(geo, mat, list.length);
          im.castShadow = castShadow;
          im.receiveShadow = true;
          for (let k = 0; k < list.length; k++) {
            const it = list[k];
            dummy.position.set(it.x, it.y, it.z);
            dummy.rotation.set(0, it.r, 0);
            dummy.scale.setScalar(it.s);
            dummy.updateMatrix();
            im.setMatrixAt(k, dummy.matrix);
            if (paletteFn) {
              paletteFn(it.c ?? 0.5, color);
              im.setColorAt(k, color);
            }
          }
          im.instanceMatrix.needsUpdate = true;
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
          im.computeBoundingSphere();
          return im;
        };

        // Add trees to primary zone group
        const pineTrunks = makeInstanced(assets.pineTrunkGeo, assets.trunkMat, pines);
        const pineLeaves = makeInstanced(assets.pineFoliageGeo, assets.pineMat, pines, (t, c) =>
          c.setHSL(0.37 + t * 0.05, 0.42 + t * 0.14, 0.25 + t * 0.12)
        );
        if (pineTrunks) zoneGroup.add(pineTrunks);
        if (pineLeaves) zoneGroup.add(pineLeaves);

        const broadTrunks = makeInstanced(assets.broadTrunkGeo, assets.trunkMat, broads);
        const broadLeaves = makeInstanced(assets.broadFoliageGeo, assets.broadMat, broads, (t, c) => {
          // Vibrant Genshin/Ghibli lush greens with occasional golden-lime sunlit canopy
          c.setHSL(0.24 + t * 0.12, 0.52 + t * 0.16, 0.34 + t * 0.14);
        });
        if (broadTrunks) zoneGroup.add(broadTrunks);
        if (broadLeaves) zoneGroup.add(broadLeaves);

        const palmTrunks = makeInstanced(assets.palmTrunkGeo, assets.trunkMat, palms);
        const palmLeaves = makeInstanced(assets.palmFoliageGeo, assets.palmMat, palms, (t, c) =>
          c.setHSL(0.29 + t * 0.06, 0.58, 0.36 + t * 0.1)
        );
        if (palmTrunks) zoneGroup.add(palmTrunks);
        if (palmLeaves) zoneGroup.add(palmLeaves);

        const rockMesh = makeInstanced(assets.rockGeo, assets.rockMat, rocks, (t, c) =>
          c.setHSL(0.57, 0.08, 0.42 + t * 0.18)
        );
        if (rockMesh) zoneGroup.add(rockMesh);

        // Detail vegetation (closer LOD)
        const bushMesh = makeInstanced(assets.bushGeo, assets.bushMat, bushes, (t, c) =>
          c.setHSL(0.28 + t * 0.08, 0.5, 0.32 + t * 0.14)
        );
        const grassMesh = makeInstanced(assets.grassGeo, assets.grassMat, grasses, (t, c) =>
          c.setHSL(0.25 + t * 0.07, 0.56, 0.44 + t * 0.12)
        );
        const logMesh = makeInstanced(assets.logGeo, assets.trunkMat, logs);
        if (bushMesh) detailGroup.add(bushMesh);
        if (grassMesh) detailGroup.add(grassMesh);
        if (logMesh) detailGroup.add(logMesh);

        this.group.add(zoneGroup);
        this.group.add(detailGroup);

        this.zones.push({
          centerX: minX + zoneW * 0.5,
          centerZ: minZ + zoneL * 0.5,
          group: zoneGroup,
          detailGroup,
        });
      }
    }
  }

  update(cameraPos: THREE.Vector3, vegetationDistance: number): void {
    const treeDistSq = (vegetationDistance + 2400) ** 2;
    const detailDistSq = (vegetationDistance * 0.65 + 1400) ** 2;

    for (let i = 0; i < this.zones.length; i++) {
      const z = this.zones[i];
      const dx = z.centerX - cameraPos.x;
      const dz = z.centerZ - cameraPos.z;
      const dSq = dx * dx + dz * dz;
      z.group.visible = dSq < treeDistSq;
      z.detailGroup.visible = dSq < detailDistSq;
    }
  }

  private clearZones(): void {
    for (const z of this.zones) {
      this.group.remove(z.group);
      this.group.remove(z.detailGroup);
      // Shared geometries & materials are kept in this.assets until full dispose
    }
    this.zones = [];
  }

  dispose(): void {
    this.clearZones();
    if (this.assets) {
      this.assets.pineTrunkGeo.dispose();
      this.assets.pineFoliageGeo.dispose();
      this.assets.broadTrunkGeo.dispose();
      this.assets.broadFoliageGeo.dispose();
      this.assets.palmTrunkGeo.dispose();
      this.assets.palmFoliageGeo.dispose();
      this.assets.bushGeo.dispose();
      this.assets.grassGeo.dispose();
      this.assets.rockGeo.dispose();
      this.assets.logGeo.dispose();
      this.assets.trunkMat.dispose();
      this.assets.pineMat.dispose();
      this.assets.broadMat.dispose();
      this.assets.palmMat.dispose();
      this.assets.bushMat.dispose();
      this.assets.grassMat.dispose();
      this.assets.rockMat.dispose();
      this.assets = null;
    }
  }
}
