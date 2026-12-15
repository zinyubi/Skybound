import * as THREE from 'three';
import { createPlayerAircraftModel, PlayerAircraftRig } from './AircraftModel';
import { GameConfig } from './config';
import { FlightInput, FlightPhysics } from './FlightPhysics';
import { WorldGenerator } from './WorldGenerator';

const _muzzleWorld = new THREE.Vector3();
const _forward = new THREE.Vector3();

export class AircraftController {
  readonly rig: PlayerAircraftRig;
  readonly physics: FlightPhysics;
  health: number;
  maxHealth: number;
  private hitFlashTimer = 0;
  private invulnTimer = 0;
  private fireCooldown = 0;
  private muzzleToggle = 0;
  private propAngle = 0;
  private vibrationPhase = 0;
  private smoothInput = { pitch: 0, roll: 0, yaw: 0 };
  private baseColors: THREE.Color[];

  constructor(config: GameConfig) {
    this.rig = createPlayerAircraftModel();
    this.physics = new FlightPhysics(config.aircraft);
    this.maxHealth = config.combat.playerHealth;
    this.health = this.maxHealth;
    this.baseColors = this.rig.hitFlashMaterials.map((m) => m.color.clone());
  }

  updateConfig(config: GameConfig): void {
    this.physics.updateConfig(config.aircraft);
    this.maxHealth = config.combat.playerHealth;
    this.health = Math.min(this.health, this.maxHealth);
  }

  reset(worldGen: WorldGenerator, config: GameConfig): void {
    const world = worldGen.getWorldData();
    const af = world?.airfield;
    const startX = af ? af.x : 0;
    const startZ = af ? af.z + 240 : 0;
    const groundY = worldGen.getHeightAt(startX, startZ);
    const startY = Math.max(groundY, config.terrain.seaLevel) + config.aircraft.startingAltitude;

    this.physics.reset(startX, startY, startZ, 0);
    this.maxHealth = config.combat.playerHealth;
    this.health = this.maxHealth;
    this.hitFlashTimer = 0;
    this.invulnTimer = 1.0;
    this.fireCooldown = 0;
    this.syncVisuals(0.016);
  }

  restoreSaved(
    pos: [number, number, number],
    vel: [number, number, number],
    quat: [number, number, number, number],
    health: number,
    fuel: number,
    throttle: number
  ): void {
    const s = this.physics.state;
    s.position.set(pos[0], pos[1], pos[2]);
    s.velocity.set(vel[0], vel[1], vel[2]);
    s.quaternion.set(quat[0], quat[1], quat[2], quat[3]).normalize();
    s.speed = s.velocity.length();
    s.fuel = fuel;
    s.throttle = throttle;
    this.health = Math.min(this.maxHealth, Math.max(1, health));
    this.syncVisuals(0.016);
  }

  applyDamage(amount: number): boolean {
    if (this.invulnTimer > 0 || this.health <= 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.hitFlashTimer = 0.16;
    this.invulnTimer = 0.25;
    return true;
  }

  heal(amount: number): void {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  step(
    dt: number,
    input: FlightInput,
    worldGen: WorldGenerator,
    seaLevel: number
  ): { crashed: boolean; hardImpact: boolean } {
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    // Smooth visual deflection tracking for control surfaces
    const surfLerp = 1 - Math.exp(-14 * dt);
    this.smoothInput.pitch = THREE.MathUtils.lerp(this.smoothInput.pitch, input.pitch, surfLerp);
    this.smoothInput.roll = THREE.MathUtils.lerp(this.smoothInput.roll, input.roll, surfLerp);
    this.smoothInput.yaw = THREE.MathUtils.lerp(this.smoothInput.yaw, input.yaw, surfLerp);

    const res = this.physics.step(
      dt,
      input,
      (x, z) => worldGen.getHeightAt(x, z),
      seaLevel,
      (x, z) => worldGen.isInsideRunway(x, z, 10)
    );

    this.syncVisuals(dt);
    return res;
  }

  tryConsumeFire(): { position: THREE.Vector3; direction: THREE.Vector3 } | null {
    if (this.fireCooldown > 0) return null;
    this.fireCooldown = 0.135; // Snappy arcade fire cadence (~7.4 shots/sec)
    const muzzleLocal = this.rig.gunMuzzles[this.muzzleToggle];
    this.muzzleToggle = 1 - this.muzzleToggle;

    _muzzleWorld.copy(muzzleLocal).applyQuaternion(this.physics.state.quaternion).add(this.physics.state.position);
    _forward.set(0, 0, -1).applyQuaternion(this.physics.state.quaternion).normalize();

    return {
      position: _muzzleWorld.clone(),
      direction: _forward.clone(),
    };
  }

  syncVisuals(dt: number): void {
    const s = this.physics.state;
    this.rig.root.position.copy(s.position);
    this.rig.root.quaternion.copy(s.quaternion);

    // Propeller rotation proportional to throttle + boost
    const rpm = 14 + s.throttle * 42 + (s.boosting ? 26 : 0);
    this.propAngle += rpm * dt;
    this.rig.propeller.rotation.z = this.propAngle;
    const blurMat = this.rig.propBlurDisc.material as THREE.MeshBasicMaterial;
    blurMat.opacity = THREE.MathUtils.clamp(0.06 + s.throttle * 0.24, 0.05, 0.32);

    // Animated control surfaces
    const aileronDeflect = this.smoothInput.roll * 0.45;
    this.rig.leftAileron.rotation.x = aileronDeflect;
    this.rig.rightAileron.rotation.x = -aileronDeflect;
    this.rig.elevator.rotation.x = -this.smoothInput.pitch * 0.42;
    this.rig.rudder.rotation.y = this.smoothInput.yaw * 0.42;

    // Subtle engine vibration & stall buffet
    this.vibrationPhase += dt * (45 + s.throttle * 35);
    const vibAmp = (0.008 + s.throttle * 0.012) * (s.isStalling ? 3.8 : 1.0);
    this.rig.bodyGroup.position.set(
      Math.sin(this.vibrationPhase * 1.3) * vibAmp,
      Math.cos(this.vibrationPhase * 1.7) * vibAmp,
      0
    );

    // Boost exhaust flame glow
    const targetFlame = s.boosting ? 1.0 + Math.sin(this.vibrationPhase * 2.1) * 0.18 : 0.001;
    const curScale = this.rig.boostFlame.scale.x;
    const nextScale = THREE.MathUtils.lerp(curScale, targetFlame, 1 - Math.exp(-18 * dt));
    this.rig.boostFlame.scale.set(nextScale, nextScale * (s.boosting ? 1.45 : 0.01), nextScale);

    // Hit flash feedback
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      const flash = this.hitFlashTimer > 0;
      for (let i = 0; i < this.rig.hitFlashMaterials.length; i++) {
        const mat = this.rig.hitFlashMaterials[i];
        if (flash) {
          mat.emissive.setHex(0xff3322);
          mat.emissiveIntensity = 0.75;
        } else {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
          mat.color.copy(this.baseColors[i]);
        }
      }
    }
  }

  dispose(): void {
    this.rig.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material.dispose();
      }
    });
  }
}
