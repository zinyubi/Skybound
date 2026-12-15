import * as THREE from 'three';
import { GameConfig } from './config';
import { WorldData } from './WorldGenerator';

export class WaterManager {
  readonly group = new THREE.Group();
  private mesh: THREE.Mesh | null = null;
  private material: THREE.ShaderMaterial | null = null;
  private heightTex: THREE.DataTexture | null = null;

  build(world: WorldData, config: GameConfig, sunDirection: THREE.Vector3, fogColor: THREE.Color): void {
    this.dispose();

    // Bake heightmap into RGBA DataTexture (R = normalized elevation above/below sea level)
    const size = 256;
    const data = new Uint8Array(size * size * 4);
    const stride = world.resolution + 1;

    for (let z = 0; z < size; z++) {
      const gz = Math.min(world.resolution, Math.floor((z / (size - 1)) * world.resolution));
      for (let x = 0; x < size; x++) {
        const gx = Math.min(world.resolution, Math.floor((x / (size - 1)) * world.resolution));
        const h = world.heights[gz * stride + gx] - world.seaLevel;
        // Map [-80m, +40m] -> [0, 255]
        const norm = Math.max(0, Math.min(1, (h + 80) / 120));
        const idx = (z * size + x) * 4;
        data[idx] = Math.round(norm * 255);
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 255;
      }
    }

    this.heightTex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    this.heightTex.magFilter = THREE.LinearFilter;
    this.heightTex.minFilter = THREE.LinearFilter;
    this.heightTex.wrapS = THREE.ClampToEdgeWrapping;
    this.heightTex.wrapT = THREE.ClampToEdgeWrapping;
    this.heightTex.needsUpdate = true;

    const qualitySegs = config.graphics.waterQuality === 'high' ? 120 : config.graphics.waterQuality === 'medium' ? 72 : 36;
    const oceanSize = Math.max(world.worldWidth, world.worldLength) * 3.4;
    const geo = new THREE.PlaneGeometry(oceanSize, oceanSize, qualitySegs, qualitySegs);
    geo.rotateX(-Math.PI / 2);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uHeightMap: { value: this.heightTex },
        uWorldSize: { value: new THREE.Vector2(world.worldWidth, world.worldLength) },
        uSunDir: { value: sunDirection.clone().normalize() },
        uFogColor: { value: fogColor.clone() },
        uFogDensity: { value: config.graphics.fog ? 0.000085 : 0.0 },
        uShallowColor: { value: new THREE.Color('#2ad4c9') },
        uMidColor: { value: new THREE.Color('#1386b8') },
        uDeepColor: { value: new THREE.Color('#0c4882') },
        uSkyReflect: { value: new THREE.Color('#a4dcff') },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vWave;

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w1 = sin(wp.x * 0.016 + uTime * 1.15) * cos(wp.z * 0.014 - uTime * 0.85);
          float w2 = sin((wp.x + wp.z) * 0.028 - uTime * 1.45) * 0.5;
          float wave = (w1 + w2) * 0.55;
          wp.y += wave;
          vWave = wave;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uHeightMap;
        uniform vec2 uWorldSize;
        uniform vec3 uSunDir;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uShallowColor;
        uniform vec3 uMidColor;
        uniform vec3 uDeepColor;
        uniform vec3 uSkyReflect;

        varying vec3 vWorldPos;
        varying float vWave;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          // Sample encoded terrain elevation for turquoise lagoon shallows & shore foam
          vec2 mapUv = (vWorldPos.xz / uWorldSize) + 0.5;
          float inside = step(0.0, mapUv.x) * step(mapUv.x, 1.0) * step(0.0, mapUv.y) * step(mapUv.y, 1.0);
          float encoded = texture2D(uHeightMap, clamp(mapUv, 0.0, 1.0)).r;
          float bedElev = mix(-80.0, encoded * 120.0 - 80.0, inside);
          float waterDepth = max(0.0, -bedElev);

          // Depth gradient: turquoise coastal shelf -> cerulean -> deep ocean blue
          float shallowT = smoothstep(0.0, 22.0, waterDepth);
          float deepT = smoothstep(14.0, 72.0, waterDepth);
          vec3 waterCol = mix(uShallowColor, uMidColor, shallowT);
          waterCol = mix(waterCol, uDeepColor, deepT);

          // Animated dual-layer stylized surface ripples
          vec2 uvA = vWorldPos.xz * 0.015 + vec2(uTime * 0.09, uTime * 0.06);
          vec2 uvB = vWorldPos.xz * 0.029 - vec2(uTime * 0.07, uTime * 0.11);
          float r1 = vnoise(uvA);
          float r2 = vnoise(uvB);
          float ripple = (r1 + r2) * 0.5;

          // Perturbed normal for shimmering sun specular & Fresnel sky reflections
          vec3 N = normalize(vec3((r1 - 0.5) * 0.24, 1.0, (r2 - 0.5) * 0.24));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);

          waterCol = mix(waterCol, uSkyReflect, clamp(fresnel * 0.62, 0.0, 0.72));
          waterCol += vec3(0.04, 0.09, 0.11) * (ripple - 0.5);

          // Crisp anime/Ghibli sun sparkle glints across waves
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 96.0);
          float broadSpec = pow(max(dot(N, H), 0.0), 14.0);
          waterCol += vec3(1.0, 0.96, 0.85) * (spec * 1.15 + broadSpec * 0.14);

          // Animated coastline foam rings where depth is shallow
          if (inside > 0.5 && waterDepth < 9.5) {
            float shoreWave = sin(waterDepth * 1.45 - uTime * 2.6 + ripple * 3.5);
            float foamEdge = smoothstep(4.2, 0.2, waterDepth);
            float foamLine = smoothstep(0.65, 0.92, shoreWave) * smoothstep(9.0, 1.5, waterDepth);
            float foam = clamp(foamEdge * 0.85 + foamLine * 0.55, 0.0, 1.0);
            waterCol = mix(waterCol, vec3(0.95, 0.99, 1.0), foam * 0.88);
          }

          // Smooth exponential horizon haze matching scene.fog
          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          waterCol = mix(waterCol, uFogColor, clamp(fogFactor, 0.0, 1.0));

          float alpha = mix(0.84, 0.98, smoothstep(0.0, 8.0, waterDepth));
          gl_FragColor = vec4(waterCol, alpha);
        }
      `,
      transparent: true,
      depthWrite: true,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.y = world.seaLevel;
    this.mesh.renderOrder = 1;
    this.group.add(this.mesh);
  }

  update(elapsedTime: number, fogEnabled: boolean): void {
    if (!this.material) return;
    this.material.uniforms.uTime.value = elapsedTime;
    this.material.uniforms.uFogDensity.value = fogEnabled ? 0.000085 : 0.0;
  }

  dispose(): void {
    if (this.mesh) {
      this.mesh.geometry.dispose();
      this.group.remove(this.mesh);
      this.mesh = null;
    }
    if (this.material) {
      this.material.dispose();
      this.material = null;
    }
    if (this.heightTex) {
      this.heightTex.dispose();
      this.heightTex = null;
    }
  }
}
