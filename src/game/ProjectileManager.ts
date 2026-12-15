import * as THREE from 'three';
import { EffectsManager } from './EffectsManager';
import { WorldGenerator } from './WorldGenerator';

export interface Projectile {
  active: boolean;
  fromPlayer: boolean;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  damage: number;
}

export interface HitTarget {
  id: number;
  position: THREE.Vector3;
  radius: number;
}

const _seg = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _closest = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _upAxis = new THREE.Vector3(0, 1, 0);

export class ProjectileManager {
  readonly group = new THREE.Group();
  private pool: Projectile[] = [];
  private playerMesh: THREE.InstancedMesh;
  private enemyMesh: THREE.InstancedMesh;
  private boltGeo: THREE.CylinderGeometry;
  private playerMat: THREE.MeshBasicMaterial;
  private enemyMat: THREE.MeshBasicMaterial;
  private dummy = new THREE.Object3D();
  private activeCount = 0;

  constructor(maxPlayerBolts = 110, maxEnemyBolts = 90) {
    // Elongated glowing plasma bolt + trail silhouette
    this.boltGeo = new THREE.CylinderGeometry(0.28, 0.14, 14.0, 6);
    this.playerMat = new THREE.MeshBasicMaterial({
      color: 0x78ffab,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.enemyMat = new THREE.MeshBasicMaterial({
      color: 0xff623b,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.playerMesh = new THREE.InstancedMesh(this.boltGeo, this.playerMat, maxPlayerBolts);
    this.enemyMesh = new THREE.InstancedMesh(this.boltGeo, this.enemyMat, maxEnemyBolts);
    this.playerMesh.frustumCulled = false;
    this.enemyMesh.frustumCulled = false;
    this.group.add(this.playerMesh);
    this.group.add(this.enemyMesh);

    const total = maxPlayerBolts + maxEnemyBolts;
    for (let i = 0; i < total; i++) {
      this.pool.push({
        active: false,
        fromPlayer: i < maxPlayerBolts,
        pos: new THREE.Vector3(),
        prevPos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 3.0,
        damage: 20,
      });
    }
    this.hideAllInstances();
  }

  getActiveCount(): number {
    return this.activeCount;
  }

  private hideAllInstances(): void {
    this.dummy.scale.setScalar(0.0001);
    this.dummy.updateMatrix();
    for (let i = 0; i < this.playerMesh.count; i++) this.playerMesh.setMatrixAt(i, this.dummy.matrix);
    for (let i = 0; i < this.enemyMesh.count; i++) this.enemyMesh.setMatrixAt(i, this.dummy.matrix);
    this.playerMesh.instanceMatrix.needsUpdate = true;
    this.enemyMesh.instanceMatrix.needsUpdate = true;
  }

  spawn(
    fromPlayer: boolean,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    speed: number,
    carrierVelocity: THREE.Vector3,
    damage: number
  ): void {
    const slot = this.pool.find((p) => !p.active && p.fromPlayer === fromPlayer);
    if (!slot) return;
    slot.active = true;
    slot.pos.copy(origin);
    slot.prevPos.copy(origin);
    slot.vel.copy(direction).normalize().multiplyScalar(speed).addScaledVector(carrierVelocity, 0.35);
    slot.age = 0;
    slot.maxAge = fromPlayer ? 3.2 : 3.6;
    slot.damage = damage;
  }

  clear(): void {
    for (const p of this.pool) p.active = false;
    this.activeCount = 0;
    this.hideAllInstances();
  }

  /**
   * Advances pooled projectiles with gravity-curved trajectories and continuous
   * swept line-segment vs sphere collision checks between frames.
   */
  update(
    dt: number,
    worldGen: WorldGenerator,
    seaLevel: number,
    playerTarget: HitTarget,
    enemyTargets: HitTarget[],
    effects: EffectsManager,
    onEnemyHit: (enemyId: number, damage: number, hitPos: THREE.Vector3) => void,
    onPlayerHit: (damage: number, hitPos: THREE.Vector3) => void
  ): void {
    let pIdx = 0;
    let eIdx = 0;
    let totalActive = 0;

    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }

      p.prevPos.copy(p.pos);
      // Gravity-enabled subtle curved arcade arc
      p.vel.y -= 9.81 * dt;
      p.pos.addScaledVector(p.vel, dt);

      // Continuous swept segment collision checks
      let hit = false;

      if (p.fromPlayer) {
        for (let k = 0; k < enemyTargets.length; k++) {
          const target = enemyTargets[k];
          if (this.segmentHitsSphere(p.prevPos, p.pos, target.position, target.radius)) {
            p.active = false;
            hit = true;
            effects.spawnHitSparks(p.pos, true);
            onEnemyHit(target.id, p.damage, p.pos);
            break;
          }
        }
      } else {
        if (this.segmentHitsSphere(p.prevPos, p.pos, playerTarget.position, playerTarget.radius)) {
          p.active = false;
          hit = true;
          effects.spawnHitSparks(p.pos, false);
          onPlayerHit(p.damage, p.pos);
        }
      }

      if (hit) continue;

      // Terrain & water collision
      const groundY = worldGen.getHeightAt(p.pos.x, p.pos.z);
      if (p.pos.y <= seaLevel && groundY < seaLevel) {
        p.active = false;
        effects.spawnWaterSplash(new THREE.Vector3(p.pos.x, seaLevel, p.pos.z));
        continue;
      } else if (p.pos.y <= groundY) {
        p.active = false;
        effects.spawnHitSparks(new THREE.Vector3(p.pos.x, groundY + 0.5, p.pos.z), p.fromPlayer);
        continue;
      }

      // Render active glowing bolt aligned along its velocity vector
      _dir.copy(p.vel).normalize();
      _quat.setFromUnitVectors(_upAxis, _dir);
      this.dummy.position.copy(p.pos);
      this.dummy.quaternion.copy(_quat);
      this.dummy.scale.set(p.fromPlayer ? 1.0 : 1.15, p.fromPlayer ? 1.15 : 1.0, p.fromPlayer ? 1.0 : 1.15);
      this.dummy.updateMatrix();

      if (p.fromPlayer && pIdx < this.playerMesh.count) {
        this.playerMesh.setMatrixAt(pIdx++, this.dummy.matrix);
      } else if (!p.fromPlayer && eIdx < this.enemyMesh.count) {
        this.enemyMesh.setMatrixAt(eIdx++, this.dummy.matrix);
      }
      totalActive++;
    }

    // Hide unused pool slots
    this.dummy.scale.setScalar(0.0001);
    this.dummy.updateMatrix();
    for (let i = pIdx; i < this.playerMesh.count; i++) this.playerMesh.setMatrixAt(i, this.dummy.matrix);
    for (let i = eIdx; i < this.enemyMesh.count; i++) this.enemyMesh.setMatrixAt(i, this.dummy.matrix);

    this.playerMesh.instanceMatrix.needsUpdate = true;
    this.enemyMesh.instanceMatrix.needsUpdate = true;
    this.activeCount = totalActive;
  }

  private segmentHitsSphere(
    a: THREE.Vector3,
    b: THREE.Vector3,
    center: THREE.Vector3,
    radius: number
  ): boolean {
    _seg.subVectors(b, a);
    const segLenSq = _seg.lengthSq();
    if (segLenSq < 1e-6) {
      return a.distanceToSquared(center) <= radius * radius;
    }
    _toTarget.subVectors(center, a);
    const t = THREE.MathUtils.clamp(_toTarget.dot(_seg) / segLenSq, 0, 1);
    _closest.copy(a).addScaledVector(_seg, t);
    return _closest.distanceToSquared(center) <= radius * radius;
  }

  dispose(): void {
    this.boltGeo.dispose();
    this.playerMat.dispose();
    this.enemyMat.dispose();
  }
}
