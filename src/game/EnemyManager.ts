import * as THREE from 'three';
import { createEnemyAircraftModel } from './AircraftModel';
import { CombatConfig } from './config';
import { HitTarget, ProjectileManager } from './ProjectileManager';
import { WorldGenerator } from './WorldGenerator';

export type EnemyAIState = 'PATROL' | 'PURSUIT' | 'ATTACK_PASS' | 'EVADE';

export interface EnemyUnit {
  id: number;
  mesh: THREE.Group;
  thruster: THREE.Mesh;
  materials: THREE.MeshStandardMaterial[];
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  quaternion: THREE.Quaternion;
  health: number;
  maxHealth: number;
  aiState: EnemyAIState;
  stateTimer: number;
  fireCooldown: number;
  hitFlashTimer: number;
  patrolCenter: THREE.Vector3;
  patrolAngle: number;
  evadeSide: number;
  speed: number;
}

const _toPlayer = new THREE.Vector3();
const _desiredDir = new THREE.Vector3();
const _curFwd = new THREE.Vector3();
const _steerAxis = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();
const _lookMat = new THREE.Matrix4();
const _upVec = new THREE.Vector3();
const _zero = new THREE.Vector3();
const _leadPos = new THREE.Vector3();

export class EnemyManager {
  readonly group = new THREE.Group();
  readonly enemies: EnemyUnit[] = [];
  private nextId = 1;
  private hitTargetsCache: HitTarget[] = [];

  spawnWave(
    count: number,
    playerPos: THREE.Vector3,
    playerForward: THREE.Vector3,
    worldGen: WorldGenerator,
    seaLevel: number,
    combatConfig: CombatConfig,
    graceDelaySeconds: number
  ): void {
    for (let i = 0; i < count; i++) {
      const model = createEnemyAircraftModel();
      const angle = (i / Math.max(1, count)) * Math.PI * 1.4 - Math.PI * 0.7;
      // Spawn ahead and around the player at comfortable visual engagement distance (680-1050m)
      const baseHeading = Math.atan2(playerForward.x, playerForward.z) + angle;
      const dist = 700 + i * 110 + Math.random() * 140;
      const sx = THREE.MathUtils.clamp(playerPos.x + Math.sin(baseHeading) * dist, -6400, 6400);
      const sz = THREE.MathUtils.clamp(playerPos.z + Math.cos(baseHeading) * dist, -6400, 6400);
      const groundY = Math.max(worldGen.getHeightAt(sx, sz), seaLevel);
      const sy = Math.max(groundY + 140, playerPos.y + 40 + (Math.random() - 0.5) * 90);

      const pos = new THREE.Vector3(sx, sy, sz);
      const dirToPlayer = new THREE.Vector3().subVectors(playerPos, pos).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), dirToPlayer);
      const speed = 62 + Math.random() * 14;

      model.root.position.copy(pos);
      model.root.quaternion.copy(quat);
      this.group.add(model.root);

      this.enemies.push({
        id: this.nextId++,
        mesh: model.root,
        thruster: model.thruster,
        materials: model.materials,
        position: pos,
        velocity: dirToPlayer.multiplyScalar(speed),
        quaternion: quat,
        health: combatConfig.enemyHealth,
        maxHealth: combatConfig.enemyHealth,
        aiState: 'PATROL',
        stateTimer: graceDelaySeconds + Math.random() * 2.5,
        fireCooldown: graceDelaySeconds + 1.8 + Math.random() * 1.5,
        hitFlashTimer: 0,
        patrolCenter: pos.clone(),
        patrolAngle: Math.random() * Math.PI * 2,
        evadeSide: Math.random() > 0.5 ? 1 : -1,
        speed,
      });
    }
  }

  getHitTargets(): HitTarget[] {
    this.hitTargetsCache.length = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      this.hitTargetsCache.push({
        id: e.id,
        position: e.position,
        radius: 13.5, // Generous arcade dogfight hit sphere
      });
    }
    return this.hitTargetsCache;
  }

  damageEnemy(
    enemyId: number,
    amount: number
  ): { killed: boolean; position: THREE.Vector3 | null } {
    const idx = this.enemies.findIndex((e) => e.id === enemyId);
    if (idx === -1) return { killed: false, position: null };
    const e = this.enemies[idx];
    e.health -= amount;
    e.hitFlashTimer = 0.14;
    if (e.health <= 0) {
      const pos = e.position.clone();
      this.removeEnemyAt(idx);
      return { killed: true, position: pos };
    }
    // Trigger evasive break when taking heavy fire
    if (e.aiState === 'ATTACK_PASS' && Math.random() < 0.35) {
      e.aiState = 'EVADE';
      e.stateTimer = 2.6;
      e.evadeSide = Math.random() > 0.5 ? 1 : -1;
    }
    return { killed: false, position: e.position.clone() };
  }

  private removeEnemyAt(idx: number): void {
    const e = this.enemies[idx];
    this.group.remove(e.mesh);
    e.mesh.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material.dispose();
      }
    });
    this.enemies.splice(idx, 1);
  }

  clear(): void {
    while (this.enemies.length > 0) {
      this.removeEnemyAt(this.enemies.length - 1);
    }
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    worldGen: WorldGenerator,
    seaLevel: number,
    combatConfig: CombatConfig,
    projectiles: ProjectileManager
  ): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      e.stateTimer -= dt;
      e.fireCooldown -= dt;

      _toPlayer.subVectors(playerPos, e.position);
      const dist = _toPlayer.length();
      _curFwd.set(0, 0, -1).applyQuaternion(e.quaternion).normalize();

      // State transitions
      if (e.stateTimer <= 0) {
        if (e.aiState === 'PATROL') {
          e.aiState = 'PURSUIT';
          e.stateTimer = 5.5 + Math.random() * 2.5;
        } else if (e.aiState === 'PURSUIT') {
          e.aiState = dist < 520 ? 'ATTACK_PASS' : 'PURSUIT';
          e.stateTimer = 4.2 + Math.random() * 2.0;
        } else if (e.aiState === 'ATTACK_PASS') {
          e.aiState = 'EVADE';
          e.stateTimer = 3.0 + Math.random() * 1.5;
          e.evadeSide = Math.random() > 0.5 ? 1 : -1;
        } else {
          e.aiState = 'PURSUIT';
          e.stateTimer = 5.0;
        }
      }

      if (dist < 145 && e.aiState !== 'EVADE') {
        e.aiState = 'EVADE';
        e.stateTimer = 3.2;
        e.evadeSide = Math.random() > 0.5 ? 1 : -1;
      }

      // Compute desired direction per AI behavior
      if (e.aiState === 'PATROL') {
        e.patrolAngle += dt * 0.45;
        _desiredDir.set(
          e.patrolCenter.x + Math.cos(e.patrolAngle) * 320 - e.position.x,
          Math.max(e.patrolCenter.y, playerPos.y + 40) - e.position.y,
          e.patrolCenter.z + Math.sin(e.patrolAngle) * 320 - e.position.z
        ).normalize();
      } else if (e.aiState === 'PURSUIT') {
        _leadPos.copy(playerPos).addScaledVector(playerVel, 0.5);
        _desiredDir.subVectors(_leadPos, e.position).normalize();
      } else if (e.aiState === 'ATTACK_PASS') {
        const timeToTarget = Math.min(1.4, dist / Math.max(120, combatConfig.projectileSpeed * 0.72));
        _leadPos.copy(playerPos).addScaledVector(playerVel, timeToTarget * 0.55);
        _desiredDir.subVectors(_leadPos, e.position).normalize();
      } else {
        // EVADE: bank hard away and climb slightly
        _steerAxis.set(-_curFwd.z * e.evadeSide, 0.35, _curFwd.x * e.evadeSide).normalize();
        _desiredDir.copy(_curFwd).addScaledVector(_steerAxis, 0.9).normalize();
      }

      // Proactive terrain & sea avoidance (look ahead 180m & 340m)
      const look1X = e.position.x + _curFwd.x * 180;
      const look1Z = e.position.z + _curFwd.z * 180;
      const look2X = e.position.x + _curFwd.x * 340;
      const look2Z = e.position.z + _curFwd.z * 340;
      const groundHere = Math.max(worldGen.getHeightAt(e.position.x, e.position.z), seaLevel);
      const groundAhead = Math.max(
        worldGen.getHeightAt(look1X, look1Z),
        worldGen.getHeightAt(look2X, look2Z),
        seaLevel
      );
      const safeFloor = Math.max(groundHere, groundAhead) + 95;
      if (e.position.y < safeFloor) {
        const urgency = THREE.MathUtils.clamp((safeFloor - e.position.y) / 90, 0.25, 1.0);
        _desiredDir.y = Math.max(_desiredDir.y, 0.65 * urgency + 0.25);
        _desiredDir.normalize();
      }
      if (e.position.y > 1450) {
        _desiredDir.y = Math.min(_desiredDir.y, -0.35);
        _desiredDir.normalize();
      }

      // Keep inside island airspace
      if (Math.abs(e.position.x) > 6800 || Math.abs(e.position.z) > 6800) {
        _desiredDir.set(-e.position.x, 0, -e.position.z).normalize();
      }

      // Smooth banking orientation toward desired flight direction
      const turnSpeed = e.aiState === 'EVADE' ? 2.4 : 1.75;
      _curFwd.lerp(_desiredDir, 1 - Math.exp(-turnSpeed * dt)).normalize();

      // Bank visually into turns
      const sideTurn = _curFwd.x * _desiredDir.z - _curFwd.z * _desiredDir.x;
      _upVec.set(sideTurn * 1.8, 1.0, 0).normalize();
      _lookMat.lookAt(_zero, _curFwd, _upVec);
      _targetQuat.setFromRotationMatrix(_lookMat);
      e.quaternion.slerp(_targetQuat, 1 - Math.exp(-6 * dt));

      // Move enemy aircraft
      const targetSpeed = e.aiState === 'ATTACK_PASS' ? 76 : e.aiState === 'EVADE' ? 84 : 66;
      e.speed = THREE.MathUtils.damp(e.speed, targetSpeed, 2.5, dt);
      e.velocity.copy(_curFwd).multiplyScalar(e.speed);
      e.position.addScaledVector(e.velocity, dt);

      // Hard terrain floor guard so enemies never clip underground
      const minY = groundHere + 26;
      if (e.position.y < minY) e.position.y = minY;

      e.mesh.position.copy(e.position);
      e.mesh.quaternion.copy(e.quaternion);

      // Animate glowing jet thruster
      const pulse = 0.85 + Math.sin(performance.now() * 0.025 + e.id) * 0.2;
      e.thruster.scale.set(1, pulse * 1.15, 1);

      // Hit flash feedback
      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
        const on = e.hitFlashTimer > 0;
        for (const m of e.materials) {
          m.emissive.setHex(on ? 0xffffff : 0x000000);
          m.emissiveIntensity = on ? 0.85 : 0;
        }
      }

      // Fire orange-red arcade energy projectiles when lined up on player
      if (
        (e.aiState === 'ATTACK_PASS' || e.aiState === 'PURSUIT') &&
        e.fireCooldown <= 0 &&
        dist < 580 &&
        dist > 95
      ) {
        const aimDot = _curFwd.dot(_toPlayer.clone().normalize());
        if (aimDot > 0.88) {
          e.fireCooldown = 1.25 + Math.random() * 0.75;
          const fireDir = _toPlayer.clone().normalize();
          // Slight arcade spread so player can actively dodge
          fireDir.x += (Math.random() - 0.5) * 0.045;
          fireDir.y += (Math.random() - 0.5) * 0.045;
          fireDir.z += (Math.random() - 0.5) * 0.045;
          fireDir.normalize();
          const muzzlePos = e.position.clone().addScaledVector(_curFwd, 8);
          projectiles.spawn(
            false,
            muzzlePos,
            fireDir,
            combatConfig.projectileSpeed * 0.7,
            e.velocity,
            combatConfig.enemyDamage
          );
        }
      }
    }
  }
}
