import * as THREE from 'three';
import { BiomeManager } from './BiomeManager';
import { GameConfig } from './config';
import { SeededNoise } from './noise';
import { WorldData } from './WorldGenerator';

interface TerrainChunk {
  cx: number;
  cz: number;
  centerX: number;
  centerZ: number;
  lodHigh: THREE.Mesh;
  lodLow: THREE.Mesh;
  activeLod: 'high' | 'low' | 'hidden';
}

export class TerrainManager {
  readonly group = new THREE.Group();
  private chunks: TerrainChunk[] = [];
  private terrainMaterial: THREE.MeshStandardMaterial | null = null;
  private airfieldGroup: THREE.Group | null = null;
  private windsockCone: THREE.Mesh | null = null;
  private activeChunkCount = 0;

  getActiveChunkCount(): number {
    return this.activeChunkCount;
  }

  build(
    world: WorldData,
    config: GameConfig,
    biomeManager: BiomeManager,
    maxAnisotropy: number
  ): void {
    this.dispose();

    const chunksPerSide = 8;
    const chunkWorldW = world.worldWidth / chunksPerSide;
    const chunkWorldL = world.worldLength / chunksPerSide;
    const detailNoise = new SeededNoise(world.seed + 55117);

    // Stylized painterly terrain material with vertex colors + subtle micro-shading
    this.terrainMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
      flatShading: false,
    });

    this.terrainMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vTerrainWorldPos;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vTerrainWorldPos;
          float tHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }
          float tNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = tHash(i);
            float b = tHash(i + vec2(1.0, 0.0));
            float c = tHash(i + vec2(0.0, 1.0));
            float d = tHash(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // Subtle painterly brushwork micro-variation so hills never look plastic
          float brush1 = tNoise(vTerrainWorldPos.xz * 0.018);
          float brush2 = tNoise(vTerrainWorldPos.xz * 0.075);
          float painterly = (brush1 * 0.65 + brush2 * 0.35 - 0.5) * 0.11;
          diffuseColor.rgb *= (1.0 + painterly);
          // Soft aerial blue-lavender mountain lift at high altitudes
          float elevTint = smoothstep(380.0, 1250.0, vTerrainWorldPos.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.95, 0.99, 1.06), elevTint * 0.35);`
        );
    };

    const highSegs = config.terrain.resolution >= 384 ? 32 : 24;
    const lowSegs = 12;

    for (let cz = 0; cz < chunksPerSide; cz++) {
      for (let cx = 0; cx < chunksPerSide; cx++) {
        const minX = -world.worldWidth * 0.5 + cx * chunkWorldW;
        const minZ = -world.worldLength * 0.5 + cz * chunkWorldL;

        const geoHigh = this.buildChunkGeometry(
          world,
          config,
          biomeManager,
          detailNoise,
          minX,
          minZ,
          chunkWorldW,
          chunkWorldL,
          highSegs
        );
        const geoLow = this.buildChunkGeometry(
          world,
          config,
          biomeManager,
          detailNoise,
          minX,
          minZ,
          chunkWorldW,
          chunkWorldL,
          lowSegs
        );

        const meshHigh = new THREE.Mesh(geoHigh, this.terrainMaterial);
        meshHigh.receiveShadow = true;
        meshHigh.castShadow = false;
        meshHigh.frustumCulled = true;

        const meshLow = new THREE.Mesh(geoLow, this.terrainMaterial);
        meshLow.receiveShadow = true;
        meshLow.castShadow = false;
        meshLow.frustumCulled = true;
        meshLow.visible = false;

        this.group.add(meshHigh);
        this.group.add(meshLow);

        this.chunks.push({
          cx,
          cz,
          centerX: minX + chunkWorldW * 0.5,
          centerZ: minZ + chunkWorldL * 0.5,
          lodHigh: meshHigh,
          lodLow: meshLow,
          activeLod: 'high',
        });
      }
    }

    this.buildAirfield(world, maxAnisotropy);
  }

  private sampleGrid(
    world: WorldData,
    arr: Float32Array,
    wx: number,
    wz: number,
    fallback: number
  ): number {
    const u = (wx / world.worldWidth + 0.5) * world.resolution;
    const v = (wz / world.worldLength + 0.5) * world.resolution;
    if (u < 0 || u >= world.resolution || v < 0 || v >= world.resolution) return fallback;
    const x0 = Math.floor(u);
    const z0 = Math.floor(v);
    const x1 = Math.min(world.resolution, x0 + 1);
    const z1 = Math.min(world.resolution, z0 + 1);
    const tx = u - x0;
    const tz = v - z0;
    const stride = world.resolution + 1;
    const a = arr[z0 * stride + x0] + (arr[z0 * stride + x1] - arr[z0 * stride + x0]) * tx;
    const b = arr[z1 * stride + x0] + (arr[z1 * stride + x1] - arr[z1 * stride + x0]) * tx;
    return a + (b - a) * tz;
  }

  private buildChunkGeometry(
    world: WorldData,
    config: GameConfig,
    biomeManager: BiomeManager,
    detailNoise: SeededNoise,
    minX: number,
    minZ: number,
    width: number,
    length: number,
    segs: number
  ): THREE.BufferGeometry {
    const vertsPerSide = segs + 1;
    const gridVerts = vertsPerSide * vertsPerSide;
    // Add perimeter skirt vertices along all 4 edges so LOD differences never create gaps
    const skirtVerts = vertsPerSide * 4;
    const totalVerts = gridVerts + skirtVerts;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const colors = new Float32Array(totalVerts * 3);

    const eps = Math.max(12, world.worldWidth / world.resolution);
    const tmpColor = new THREE.Color();

    for (let iz = 0; iz <= segs; iz++) {
      const wz = minZ + (iz / segs) * length;
      for (let ix = 0; ix <= segs; ix++) {
        const wx = minX + (ix / segs) * width;
        const idx = iz * vertsPerSide + ix;
        const p3 = idx * 3;

        const h = this.sampleGrid(world, world.heights, wx, wz, world.seaLevel - 120);
        const hL = this.sampleGrid(world, world.heights, wx - eps, wz, h);
        const hR = this.sampleGrid(world, world.heights, wx + eps, wz, h);
        const hU = this.sampleGrid(world, world.heights, wx, wz - eps, h);
        const hD = this.sampleGrid(world, world.heights, wx, wz + eps, h);

        // Exact continuous world-space normal (seamless across adjacent chunks!)
        const dhdx = (hR - hL) / (2 * eps);
        const dhdz = (hD - hU) / (2 * eps);
        let nx = -dhdx;
        let ny = 1.0;
        let nz = -dhdz;
        const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        nx *= invLen;
        ny *= invLen;
        nz *= invLen;

        const slope = Math.min(1, Math.sqrt(dhdx * dhdx + dhdz * dhdz));
        const temp = this.sampleGrid(world, world.temperatures, wx, wz, 0.5);
        const moist = this.sampleGrid(world, world.moistures, wx, wz, 0.5);
        const fresh = this.sampleGrid(world, world.freshwater, wx, wz, 0);
        const dNoise = detailNoise.noise2D(wx * 0.0045, wz * 0.0045);

        const sample = biomeManager.evaluate(
          h,
          temp,
          moist,
          slope,
          fresh,
          dNoise,
          config.terrain.beachWidth,
          world.seaLevel
        );

        // Convert sRGB biome colors into linear vertex color space for Three.js PBR pipeline
        tmpColor.setRGB(sample.color.r, sample.color.g, sample.color.b, THREE.SRGBColorSpace);

        positions[p3] = wx;
        positions[p3 + 1] = h;
        positions[p3 + 2] = wz;

        normals[p3] = nx;
        normals[p3 + 1] = ny;
        normals[p3 + 2] = nz;

        colors[p3] = tmpColor.r;
        colors[p3 + 1] = tmpColor.g;
        colors[p3 + 2] = tmpColor.b;
      }
    }

    // Build grid triangle indices
    const gridIndicesCount = segs * segs * 6;
    const skirtIndicesCount = segs * 4 * 6;
    const indices = new Uint32Array(gridIndicesCount + skirtIndicesCount);
    let ptr = 0;

    for (let iz = 0; iz < segs; iz++) {
      for (let ix = 0; ix < segs; ix++) {
        const a = iz * vertsPerSide + ix;
        const b = a + 1;
        const c = a + vertsPerSide;
        const d = c + 1;
        indices[ptr++] = a;
        indices[ptr++] = c;
        indices[ptr++] = b;
        indices[ptr++] = b;
        indices[ptr++] = c;
        indices[ptr++] = d;
      }
    }

    // Add 24m vertical skirts along the 4 edges to eliminate any possible LOD cracks
    const skirtDrop = 24;
    let sVert = gridVerts;

    const addSkirtEdge = (edgeIndices: number[], flipWinding: boolean) => {
      const startSkirt = sVert;
      for (let i = 0; i < edgeIndices.length; i++) {
        const src = edgeIndices[i] * 3;
        const dst = sVert * 3;
        positions[dst] = positions[src];
        positions[dst + 1] = positions[src + 1] - skirtDrop;
        positions[dst + 2] = positions[src + 2];
        normals[dst] = normals[src];
        normals[dst + 1] = normals[src + 1];
        normals[dst + 2] = normals[src + 2];
        colors[dst] = colors[src];
        colors[dst + 1] = colors[src + 1];
        colors[dst + 2] = colors[src + 2];
        sVert++;
      }
      for (let i = 0; i < edgeIndices.length - 1; i++) {
        const a = edgeIndices[i];
        const b = edgeIndices[i + 1];
        const c = startSkirt + i;
        const d = startSkirt + i + 1;
        if (flipWinding) {
          indices[ptr++] = a;
          indices[ptr++] = b;
          indices[ptr++] = c;
          indices[ptr++] = b;
          indices[ptr++] = d;
          indices[ptr++] = c;
        } else {
          indices[ptr++] = a;
          indices[ptr++] = c;
          indices[ptr++] = b;
          indices[ptr++] = b;
          indices[ptr++] = c;
          indices[ptr++] = d;
        }
      }
    };

    const topEdge: number[] = [];
    const bottomEdge: number[] = [];
    const leftEdge: number[] = [];
    const rightEdge: number[] = [];
    for (let i = 0; i < vertsPerSide; i++) {
      topEdge.push(i);
      bottomEdge.push(segs * vertsPerSide + i);
      leftEdge.push(i * vertsPerSide);
      rightEdge.push(i * vertsPerSide + segs);
    }
    addSkirtEdge(topEdge, true);
    addSkirtEdge(bottomEdge, false);
    addSkirtEdge(leftEdge, false);
    addSkirtEdge(rightEdge, true);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }

  private buildAirfield(world: WorldData, maxAnisotropy: number): void {
    const af = world.airfield;
    const g = new THREE.Group();
    g.position.set(af.x, af.elevation, af.z);

    // Procedural asphalt runway texture with crisp threshold bars & centerline
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#313842';
    ctx.fillRect(0, 0, 512, 1024);

    // Subtle aggregate asphalt speckle
    for (let i = 0; i < 4000; i++) {
      const rx = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      const ry = (Math.sin(i * 78.233) * 19341.213) % 1;
      const x = Math.abs(rx) * 512;
      const y = Math.abs(ry) * 1024;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(x, y, 3, 3);
    }

    // Side edge lines
    ctx.fillStyle = '#e5eef5';
    ctx.fillRect(28, 16, 10, 992);
    ctx.fillRect(474, 16, 10, 992);

    // Threshold piano keys (both ends)
    for (let i = 0; i < 6; i++) {
      const x = 66 + i * 64;
      ctx.fillRect(x, 28, 36, 76);
      ctx.fillRect(x, 920, 36, 76);
    }

    // Center dashed stripe
    for (let y = 160; y < 860; y += 72) {
      ctx.fillRect(249, y, 14, 42);
    }

    // Runway numbers
    ctx.fillStyle = '#f0f7fc';
    ctx.font = 'bold 54px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('36', 256, 150);
    ctx.save();
    ctx.translate(256, 874);
    ctx.rotate(Math.PI);
    ctx.fillText('18', 0, 0);
    ctx.restore();

    const runwayTex = new THREE.CanvasTexture(canvas);
    runwayTex.colorSpace = THREE.SRGBColorSpace;
    runwayTex.anisotropy = maxAnisotropy;

    // Concrete apron shoulder
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0x6b747a,
      roughness: 0.92,
      metalness: 0.05,
    });
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(af.width + 18, 1.4, af.length + 28),
      apronMat
    );
    apron.position.y = -0.35;
    apron.receiveShadow = true;
    g.add(apron);

    // Runway strip slightly elevated above apron (no Z-fighting)
    const runwayMat = new THREE.MeshStandardMaterial({
      map: runwayTex,
      roughness: 0.85,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const runway = new THREE.Mesh(
      new THREE.PlaneGeometry(af.width, af.length),
      runwayMat
    );
    runway.rotation.x = -Math.PI / 2;
    runway.position.y = 0.42;
    runway.receiveShadow = true;
    g.add(runway);

    // Hangar building beside runway (composite multi-part architectural structure)
    const hangarGroup = new THREE.Group();
    hangarGroup.position.set(af.width * 0.5 + 48, 0, -45);

    const hangarWallMat = new THREE.MeshStandardMaterial({
      color: 0xecf2f6,
      roughness: 0.72,
      metalness: 0.12,
    });
    const hangarRoofMat = new THREE.MeshStandardMaterial({
      color: 0xd95f36,
      roughness: 0.5,
      metalness: 0.25,
    });
    const hangarDoorMat = new THREE.MeshStandardMaterial({
      color: 0x263447,
      roughness: 0.42,
      metalness: 0.55,
    });

    const hangarBody = new THREE.Mesh(new THREE.BoxGeometry(34, 13, 42), hangarWallMat);
    hangarBody.position.y = 6.5;
    hangarBody.castShadow = true;
    hangarBody.receiveShadow = true;
    hangarGroup.add(hangarBody);

    const hangarRoof = new THREE.Mesh(
      new THREE.CylinderGeometry(17.6, 17.6, 43, 14, 1, false, 0, Math.PI),
      hangarRoofMat
    );
    hangarRoof.rotation.z = Math.PI / 2;
    hangarRoof.rotation.y = Math.PI / 2;
    hangarRoof.position.y = 12.5;
    hangarRoof.castShadow = true;
    hangarGroup.add(hangarRoof);

    const hangarDoor = new THREE.Mesh(new THREE.BoxGeometry(1.2, 10.5, 28), hangarDoorMat);
    hangarDoor.position.set(-16.8, 5.25, 0);
    hangarGroup.add(hangarDoor);
    g.add(hangarGroup);

    // Control Tower beside hangar
    const towerGroup = new THREE.Group();
    towerGroup.position.set(af.width * 0.5 + 46, 0, 26);

    const towerShaft = new THREE.Mesh(new THREE.BoxGeometry(8, 22, 8), hangarWallMat);
    towerShaft.position.y = 11;
    towerShaft.castShadow = true;
    towerGroup.add(towerShaft);

    const towerDeck = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 5.8, 5.5, 8), hangarDoorMat);
    towerDeck.position.y = 24.5;
    towerDeck.castShadow = true;
    towerGroup.add(towerDeck);

    const towerCap = new THREE.Mesh(new THREE.ConeGeometry(7.6, 3.2, 8), hangarRoofMat);
    towerCap.position.y = 28.8;
    towerGroup.add(towerCap);

    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(1.0, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x78ffab })
    );
    beacon.position.y = 31.0;
    towerGroup.add(beacon);
    g.add(towerGroup);

    // Animated Windsock
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xd0d8e0, metalness: 0.6, roughness: 0.35 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 10, 8), poleMat);
    pole.position.set(-af.width * 0.5 - 16, 5, 80);
    g.add(pole);

    const sockMat = new THREE.MeshStandardMaterial({ color: 0xff6e38, roughness: 0.85, side: THREE.DoubleSide });
    const sock = new THREE.Mesh(new THREE.ConeGeometry(1.1, 5.5, 10, 1, true), sockMat);
    sock.rotation.z = Math.PI / 2;
    sock.position.set(-af.width * 0.5 - 13.2, 9.5, 80);
    g.add(sock);
    this.windsockCone = sock;

    this.airfieldGroup = g;
    this.group.add(g);
  }

  update(cameraPos: THREE.Vector3, renderDistance: number, elapsedTime: number): void {
    const highDistSq = Math.min(renderDistance * 0.55, 6200) ** 2;
    const maxDistSq = (renderDistance + 2400) ** 2;
    let active = 0;

    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      const dx = c.centerX - cameraPos.x;
      const dz = c.centerZ - cameraPos.z;
      const distSq = dx * dx + dz * dz;

      if (distSq > maxDistSq) {
        c.lodHigh.visible = false;
        c.lodLow.visible = false;
        c.activeLod = 'hidden';
      } else if (distSq < highDistSq) {
        c.lodHigh.visible = true;
        c.lodLow.visible = false;
        c.activeLod = 'high';
        active++;
      } else {
        c.lodHigh.visible = false;
        c.lodLow.visible = true;
        c.activeLod = 'low';
        active++;
      }
    }

    this.activeChunkCount = active;

    if (this.windsockCone) {
      this.windsockCone.rotation.y = Math.sin(elapsedTime * 2.2) * 0.22;
      this.windsockCone.rotation.z = Math.PI / 2 + Math.sin(elapsedTime * 4.5) * 0.08;
    }
  }

  dispose(): void {
    for (const c of this.chunks) {
      c.lodHigh.geometry.dispose();
      c.lodLow.geometry.dispose();
      this.group.remove(c.lodHigh);
      this.group.remove(c.lodLow);
    }
    this.chunks = [];

    if (this.terrainMaterial) {
      this.terrainMaterial.dispose();
      this.terrainMaterial = null;
    }

    if (this.airfieldGroup) {
      this.airfieldGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            const std = m.material as THREE.MeshStandardMaterial;
            if (std.map) std.map.dispose();
            m.material.dispose();
          }
        }
      });
      this.group.remove(this.airfieldGroup);
      this.airfieldGroup = null;
      this.windsockCone = null;
    }
  }
}
