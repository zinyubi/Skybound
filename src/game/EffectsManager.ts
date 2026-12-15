import * as THREE from 'three';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  color: THREE.Color;
  gravity: number;
}

interface ImpactRing {
  active: boolean;
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxScale: number;
}

export class EffectsManager {
  readonly group = new THREE.Group();
  private particles: Particle[] = [];
  private particleMesh: THREE.InstancedMesh;
  private rings: ImpactRing[] = [];
  private dummy = new THREE.Object3D();
  private ringGeo: THREE.RingGeometry;
  private particleGeo: THREE.IcosahedronGeometry;
  private particleMat: THREE.MeshBasicMaterial;
  private cursor = 0;

  constructor(maxParticles = 320, maxRings = 28) {
    this.particleGeo = new THREE.IcosahedronGeometry(1, 0);
    this.particleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
    });
    this.particleMesh = new THREE.InstancedMesh(this.particleGeo, this.particleMat, maxParticles);
    this.particleMesh.frustumCulled = false;
    this.group.add(this.particleMesh);

    for (let i = 0; i < maxParticles; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 1,
        startScale: 1,
        endScale: 0,
        color: new THREE.Color(0xffffff),
        gravity: 0,
      });
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;

    this.ringGeo = new THREE.RingGeometry(0.65, 1.0, 20);
    for (let i = 0; i < maxRings; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x78ffab,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({
        active: false,
        mesh,
        age: 0,
        maxAge: 0.35,
        maxScale: 10,
      });
    }
  }

  private spawnParticle(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    colorHex: number,
    startScale: number,
    endScale: number,
    maxAge: number,
    gravity = 0
  ): void {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % this.particles.length;
    p.active = true;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.age = 0;
    p.maxAge = maxAge;
    p.startScale = startScale;
    p.endScale = endScale;
    p.color.setHex(colorHex);
    p.gravity = gravity;
  }

  private spawnRing(pos: THREE.Vector3, colorHex: number, maxScale: number, maxAge: number, horizontal = false): void {
    const r = this.rings.find((item) => !item.active) ?? this.rings[0];
    r.active = true;
    r.age = 0;
    r.maxAge = maxAge;
    r.maxScale = maxScale;
    r.mesh.visible = true;
    r.mesh.position.copy(pos);
    if (horizontal) {
      r.mesh.rotation.set(-Math.PI / 2, 0, 0);
    } else {
      r.mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
    }
    r.mesh.scale.setScalar(0.5);
    const mat = r.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 0.9;
  }

  spawnHitSparks(pos: THREE.Vector3, isPlayerShot: boolean): void {
    const mainColor = isPlayerShot ? 0x78ffab : 0xff785c;
    const tmpVel = new THREE.Vector3();
    for (let i = 0; i < 10; i++) {
      tmpVel.set(
        (Math.random() - 0.5) * 48,
        (Math.random() - 0.5) * 48,
        (Math.random() - 0.5) * 48
      );
      this.spawnParticle(pos, tmpVel, i % 3 === 0 ? 0xffffff : mainColor, 0.85, 0.05, 0.32, 18);
    }
    this.spawnRing(pos, mainColor, 7.5, 0.25, false);
  }

  spawnExplosion(pos: THREE.Vector3): void {
    const tmpVel = new THREE.Vector3();
    // Bright incandescent fireball core
    for (let i = 0; i < 16; i++) {
      tmpVel.set(
        (Math.random() - 0.5) * 65,
        (Math.random() - 0.35) * 65,
        (Math.random() - 0.5) * 65
      );
      const col = i < 5 ? 0xfff5c0 : i < 11 ? 0xff7c38 : 0xff3c28;
      this.spawnParticle(pos, tmpVel, col, 3.2 + Math.random() * 2.5, 0.1, 0.55 + Math.random() * 0.25, 8);
    }
    // Stylized smoke puffs
    for (let i = 0; i < 12; i++) {
      tmpVel.set(
        (Math.random() - 0.5) * 32,
        8 + Math.random() * 22,
        (Math.random() - 0.5) * 32
      );
      this.spawnParticle(pos, tmpVel, 0x3b4450, 2.5, 7.2, 0.85 + Math.random() * 0.35, -3);
    }
    this.spawnRing(pos, 0xffaa44, 26, 0.42, false);
    this.spawnRing(pos, 0xffffff, 18, 0.28, false);
  }

  spawnWaterSplash(pos: THREE.Vector3): void {
    const tmpVel = new THREE.Vector3();
    for (let i = 0; i < 10; i++) {
      tmpVel.set(
        (Math.random() - 0.5) * 26,
        14 + Math.random() * 24,
        (Math.random() - 0.5) * 26
      );
      this.spawnParticle(pos, tmpVel, 0xdffbff, 1.3, 0.2, 0.55, 38);
    }
    this.spawnRing(new THREE.Vector3(pos.x, pos.y + 0.6, pos.z), 0xc8f6ff, 16, 0.55, true);
  }

  spawnBoostTrail(pos: THREE.Vector3): void {
    this.spawnParticle(
      pos,
      new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2),
      0x9effc8,
      0.52,
      0.02,
      0.24,
      0
    );
  }

  clear(): void {
    for (let i = 0; i < this.particles.length; i++) {
      this.particles[i].active = false;
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
  }

  update(dt: number, cameraPos: THREE.Vector3): void {
    let anyDirty = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyDirty = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      const t = p.age / p.maxAge;
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      const s = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      this.dummy.position.copy(p.pos);
      this.dummy.scale.setScalar(Math.max(0.001, s));
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.age / r.maxAge;
      const ease = 1 - (1 - t) * (1 - t);
      r.mesh.scale.setScalar(THREE.MathUtils.lerp(0.8, r.maxScale, ease));
      if (Math.abs(r.mesh.rotation.x + Math.PI / 2) > 0.05) {
        r.mesh.lookAt(cameraPos);
      }
      const mat = r.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - t) * 0.85;
    }
  }

  dispose(): void {
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.ringGeo.dispose();
    for (const r of this.rings) {
      (r.mesh.material as THREE.Material).dispose();
    }
  }
}
