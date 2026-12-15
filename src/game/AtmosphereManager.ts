import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GameConfig } from './config';
import { mulberry32 } from './noise';

export class AtmosphereManager {
  readonly group = new THREE.Group();
  readonly sunDirection = new THREE.Vector3(0.58, 0.56, 0.59).normalize();
  readonly fogColor = new THREE.Color('#9cd4f5');

  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly rimLight: THREE.DirectionalLight;

  private skyMesh: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private cloudMesh: THREE.InstancedMesh | null = null;
  private cloudData: Array<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rotY: number;
    speed: number;
  }> = [];
  private dummy = new THREE.Object3D();
  private fog: THREE.FogExp2;

  constructor(scene: THREE.Scene) {
    // Horizon-matched atmospheric blue mountain haze
    this.fog = new THREE.FogExp2(this.fogColor.getHex(), 0.000085);
    scene.fog = this.fog;
    scene.background = this.fogColor.clone();

    // Warm golden directional sunlight (primary shadow caster)
    this.sunLight = new THREE.DirectionalLight('#fff2d4', 2.4);
    this.sunLight.position.copy(this.sunDirection).multiplyScalar(1200);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 100;
    this.sunLight.shadow.camera.far = 3200;
    const d = 260;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.04;
    this.group.add(this.sunLight);
    this.group.add(this.sunLight.target);

    // Cool sky / warm sunlit grass HemisphereLight (never flat white AmbientLight)
    this.hemiLight = new THREE.HemisphereLight('#8fd0ff', '#6c7d52', 1.15);
    this.group.add(this.hemiLight);

    // Subtle cool sky backlight rim so aircraft silhouette pops dramatically
    this.rimLight = new THREE.DirectionalLight('#8ecaff', 0.55);
    this.rimLight.position.set(-450, 220, -520);
    this.group.add(this.rimLight);

    // Stylized Studio Ghibli / Genshin atmospheric Sky Dome shader
    const skyGeo = new THREE.SphereGeometry(26000, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: this.sunDirection.clone() },
        uZenithColor: { value: new THREE.Color('#2072cc') },
        uMidSkyColor: { value: new THREE.Color('#64b8f5') },
        uHorizonColor: { value: this.fogColor.clone() },
        uSunColor: { value: new THREE.Color('#fff7dd') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uMidSkyColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        varying vec3 vWorldDir;

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);

          vec3 col = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.28, h));
          col = mix(col, uZenithColor, smoothstep(0.22, 0.85, h));

          // Warm horizon glow toward the sun
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float mieHalo = pow(sunDot, 7.0) * 0.32;
          float sunDisc = smoothstep(0.9975, 0.9993, sunDot);
          float sunCorona = pow(sunDot, 64.0) * 0.45;

          col += vec3(1.0, 0.92, 0.72) * (mieHalo + sunCorona);
          col = mix(col, uSunColor, sunDisc);

          // Soft lower hemisphere match to ocean haze
          if (dir.y < 0.0) {
            col = mix(uHorizonColor, vec3(0.45, 0.72, 0.88), clamp(-dir.y * 2.5, 0.0, 1.0));
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });

    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.skyMesh.frustumCulled = false;
    this.group.add(this.skyMesh);
  }

  buildClouds(seed: number, worldWidth: number, enabled: boolean): void {
    if (this.cloudMesh) {
      this.cloudMesh.geometry.dispose();
      (this.cloudMesh.material as THREE.Material).dispose();
      this.group.remove(this.cloudMesh);
      this.cloudMesh = null;
    }
    this.cloudData = [];
    if (!enabled) return;

    // Build a puffy, multi-lobe Studio Ghibli cumulus cloud cluster geometry
    const puffConfigs = [
      { x: 0, y: 8, z: 0, rx: 32, ry: 22, rz: 26 },
      { x: -26, y: 2, z: 4, rx: 24, ry: 16, rz: 20 },
      { x: 28, y: 3, z: -3, rx: 25, ry: 17, rz: 21 },
      { x: -10, y: 15, z: -8, rx: 22, ry: 18, rz: 20 },
      { x: 14, y: 13, z: 8, rx: 20, ry: 15, rz: 18 },
      { x: 0, y: -4, z: 0, rx: 46, ry: 10, rz: 30 },
    ];

    const parts: THREE.BufferGeometry[] = [];
    for (const p of puffConfigs) {
      const g = new THREE.IcosahedronGeometry(1, 1);
      g.scale(p.rx, p.ry, p.rz);
      g.translate(p.x, p.y, p.z);
      parts.push(g);
    }
    const cloudGeo = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    cloudGeo.computeVertexNormals();

    // Stylized warm-top / cool-blue-shadow cloud material
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.92,
      emissive: new THREE.Color('#c8e4ff'),
      emissiveIntensity: 0.22,
    });

    const count = 95;
    const mesh = new THREE.InstancedMesh(cloudGeo, cloudMat, count);
    mesh.frustumCulled = false;

    const rand = mulberry32(seed + 88211);
    const span = worldWidth * 1.25;
    const tint = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const x = (rand() - 0.5) * span;
      const z = (rand() - 0.5) * span;
      const y = 980 + rand() * 820;
      const scaleBase = 2.2 + rand() * 3.8;
      const sx = scaleBase * (0.9 + rand() * 0.5);
      const sy = scaleBase * (0.65 + rand() * 0.45);
      const sz = scaleBase * (0.85 + rand() * 0.45);
      const rotY = rand() * Math.PI * 2;
      const speed = 4.5 + rand() * 6.5;

      this.cloudData.push({ x, y, z, sx, sy, sz, rotY, speed });

      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, rotY, 0);
      this.dummy.scale.set(sx, sy, sz);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);

      // Subtle warm cream to crisp white tint variation
      tint.setHSL(0.09, 0.08 * rand(), 0.96 + rand() * 0.04);
      mesh.setColorAt(i, tint);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.cloudMesh = mesh;
    this.group.add(mesh);
  }

  applyGraphics(scene: THREE.Scene, config: GameConfig, isSoftwareGl: boolean): void {
    scene.fog = config.graphics.fog ? this.fog : null;

    if (isSoftwareGl || config.graphics.shadowQuality === 'off') {
      this.sunLight.castShadow = false;
    } else {
      this.sunLight.castShadow = true;
      const mapSize =
        config.graphics.shadowQuality === 'high'
          ? 2048
          : config.graphics.shadowQuality === 'medium'
          ? 1024
          : 512;
      if (this.sunLight.shadow.mapSize.x !== mapSize) {
        this.sunLight.shadow.mapSize.set(mapSize, mapSize);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
    }
  }

  update(cameraPos: THREE.Vector3, focusPos: THREE.Vector3, dt: number, worldWidth: number): void {
    // Keep sky dome centered on camera
    this.skyMesh.position.copy(cameraPos);

    // Snap directional shadow frustum to texel grid around aircraft to prevent shimmering or moving dark strips
    const snap = 4.0;
    const fx = Math.round(focusPos.x / snap) * snap;
    const fy = Math.round(focusPos.y / snap) * snap;
    const fz = Math.round(focusPos.z / snap) * snap;

    this.sunLight.target.position.set(fx, fy, fz);
    this.sunLight.position
      .copy(this.sunDirection)
      .multiplyScalar(1100)
      .add(this.sunLight.target.position);
    this.sunLight.target.updateMatrixWorld();

    // Gently drift procedural cumulus clouds
    if (this.cloudMesh && this.cloudData.length > 0) {
      const halfSpan = worldWidth * 0.65;
      for (let i = 0; i < this.cloudData.length; i++) {
        const c = this.cloudData[i];
        c.x += c.speed * dt;
        if (c.x > halfSpan) c.x = -halfSpan;
        this.dummy.position.set(c.x, c.y, c.z);
        this.dummy.rotation.set(0, c.rotY, 0);
        this.dummy.scale.set(c.sx, c.sy, c.sz);
        this.dummy.updateMatrix();
        this.cloudMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.cloudMesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.skyMesh.geometry.dispose();
    this.skyMat.dispose();
    if (this.cloudMesh) {
      this.cloudMesh.geometry.dispose();
      (this.cloudMesh.material as THREE.Material).dispose();
      this.group.remove(this.cloudMesh);
      this.cloudMesh = null;
    }
  }
}
