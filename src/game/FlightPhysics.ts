import * as THREE from 'three';
import { AircraftPhysicsConfig } from './config';

export interface FlightInput {
  pitch: number; // -1..1 (W = pitch down/nose down = -1, S = pitch up/pull back = +1)
  roll: number; // -1..1 (A = roll left = +1 CCW around -Z, D = roll right = -1)
  yaw: number; // -1..1 (Z = yaw left = +1, X = yaw right = -1)
  throttleDelta: number; // -1..1 (Q decrease, E increase)
  boost: boolean;
}

export interface FlightState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  quaternion: THREE.Quaternion;
  angularVelocity: THREE.Vector3; // local (pitch, yaw, roll) rad/s
  speed: number;
  throttle: number; // 0..1
  fuel: number; // 0..fuelCapacity
  boosting: boolean;
  isStalling: boolean;
  isGrounded: boolean;
  angleOfAttack: number;
  gForce: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  altitudeASL: number;
  altitudeAGL: number;
}

const _forward = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _velDir = new THREE.Vector3();
const _force = new THREE.Vector3();
const _liftDir = new THREE.Vector3();
const _dQuat = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

export class FlightPhysics {
  readonly state: FlightState;
  private config: AircraftPhysicsConfig;

  constructor(config: AircraftPhysicsConfig) {
    this.config = config;
    this.state = {
      position: new THREE.Vector3(0, 140, 0),
      velocity: new THREE.Vector3(0, 0, -config.startingSpeed),
      quaternion: new THREE.Quaternion(),
      angularVelocity: new THREE.Vector3(),
      speed: config.startingSpeed,
      throttle: config.startingThrottle,
      fuel: config.fuelCapacity,
      boosting: false,
      isStalling: false,
      isGrounded: false,
      angleOfAttack: 0,
      gForce: 1,
      headingDeg: 0,
      pitchDeg: 0,
      rollDeg: 0,
      altitudeASL: 140,
      altitudeAGL: 100,
    };
  }

  updateConfig(config: AircraftPhysicsConfig): void {
    this.config = config;
    this.state.fuel = Math.min(this.state.fuel, config.fuelCapacity);
  }

  reset(x: number, y: number, z: number, headingRad = 0): void {
    const cfg = this.config;
    this.state.position.set(x, y, z);
    this.state.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), headingRad);
    _forward.set(0, 0, -1).applyQuaternion(this.state.quaternion);
    this.state.velocity.copy(_forward).multiplyScalar(cfg.startingSpeed);
    this.state.angularVelocity.set(0, 0, 0);
    this.state.speed = cfg.startingSpeed;
    this.state.throttle = cfg.startingThrottle;
    this.state.fuel = cfg.fuelCapacity;
    this.state.boosting = false;
    this.state.isStalling = false;
    this.state.isGrounded = false;
    this.state.angleOfAttack = 0;
    this.state.gForce = 1;
  }

  step(
    dt: number,
    input: FlightInput,
    terrainHeightAt: (x: number, z: number) => number,
    seaLevel: number,
    isOnRunway: (x: number, z: number) => boolean
  ): { crashed: boolean; hardImpact: boolean } {
    const cfg = this.config;
    const s = this.state;

    // 1. Update throttle & fuel
    if (input.throttleDelta !== 0) {
      s.throttle = THREE.MathUtils.clamp(s.throttle + input.throttleDelta * 0.65 * dt, 0.0, 1.0);
    }

    const hasFuel = cfg.infiniteFuel || s.fuel > 0;
    s.boosting = input.boost && hasFuel && s.throttle > 0.05;

    if (!cfg.infiniteFuel && hasFuel) {
      const burnRate = cfg.fuelConsumption * (0.2 + s.throttle * 0.8) * (s.boosting ? 2.4 : 1.0);
      s.fuel = Math.max(0, s.fuel - burnRate * dt);
    }

    // Extract local aircraft basis vectors from quaternion
    _forward.set(0, 0, -1).applyQuaternion(s.quaternion).normalize();
    _up.set(0, 1, 0).applyQuaternion(s.quaternion).normalize();
    _right.set(1, 0, 0).applyQuaternion(s.quaternion).normalize();

    const speed = s.velocity.length();
    s.speed = speed;

    // 2. Speed-dependent control authority (smooth, responsive, allows crisp loops & rolls)
    const airspeedFactor = THREE.MathUtils.clamp((speed - 8) / 48, 0.22, 1.15);
    const highSpeedTightening = THREE.MathUtils.clamp(1.0 - Math.max(0, speed - 125) / 260, 0.62, 1.0);
    const authority = airspeedFactor * highSpeedTightening;

    // Target local angular velocities (rad/s)
    // Pitch: input.pitch > 0 pulls nose up (+X local rotation in right-handed -Z forward frame)
    const targetPitchRate = input.pitch * cfg.pitchSensitivity * authority;
    // Roll: input.roll > 0 rolls left (+Z local rotation in right-handed -Z forward frame)
    const targetRollRate = input.roll * cfg.rollSensitivity * authority;
    // Yaw: input.yaw > 0 yaws left (+Y local rotation)
    const targetYawRate = input.yaw * cfg.yawSensitivity * authority;

    // Subtle coordinated banking turn assistance so banking naturally carves graceful arcs
    const bankSin = _right.y; // negative when banked right, positive when banked left
    const levelFactor = Math.max(0, _up.y); // fades out cleanly during inverted flight & vertical loops!
    const coordYaw = bankSin * 0.42 * levelFactor * THREE.MathUtils.clamp(speed / 65, 0.2, 1.0);

    const dampAlpha = 1 - Math.exp(-cfg.rotationDamping * dt);
    s.angularVelocity.x = THREE.MathUtils.lerp(s.angularVelocity.x, targetPitchRate, dampAlpha);
    s.angularVelocity.y = THREE.MathUtils.lerp(s.angularVelocity.y, targetYawRate + coordYaw, dampAlpha);
    s.angularVelocity.z = THREE.MathUtils.lerp(s.angularVelocity.z, targetRollRate, dampAlpha);

    // Gentle nose-drop torque when deeply stalled (below stall speed & airborne)
    const stallThreshold = cfg.stallSpeed;
    s.isStalling = !s.isGrounded && speed < stallThreshold;
    if (s.isStalling && Math.abs(_forward.y) < 0.92) {
      const stallSeverity = 1.0 - speed / stallThreshold;
      // Nudge nose gently downward toward flight path
      s.angularVelocity.x -= stallSeverity * 0.75 * dt * Math.sign(_up.y || 1);
    }

    // 3. Integrate Quaternion rotation cleanly (no gimbal lock -> flawless vertical loops & rolls!)
    const wx = s.angularVelocity.x * dt;
    const wy = s.angularVelocity.y * dt;
    const wz = s.angularVelocity.z * dt;
    const angle = Math.sqrt(wx * wx + wy * wy + wz * wz);
    if (angle > 1e-6) {
      _axis.set(wx / angle, wy / angle, wz / angle);
      _dQuat.setFromAxisAngle(_axis, angle);
      s.quaternion.multiply(_dQuat).normalize();
    }

    // Refresh basis after rotation
    _forward.set(0, 0, -1).applyQuaternion(s.quaternion).normalize();
    _up.set(0, 1, 0).applyQuaternion(s.quaternion).normalize();
    _right.set(1, 0, 0).applyQuaternion(s.quaternion).normalize();

    // 4. Aerodynamic Forces: Thrust, Lift, Drag, Gravity, and Weathervane Alignment
    const altitude = s.position.y;
    const airDensity = Math.max(0.45, 1.225 * Math.exp(-Math.max(0, altitude) / 9500));

    // Effective thrust (enginePower * maxThrust * throttle * boost)
    const effectiveThrottle = hasFuel ? s.throttle : 0;
    const boostFactor = s.boosting ? cfg.boostMultiplier : 1.0;
    const thrustMag = cfg.maxThrust * cfg.enginePower * effectiveThrottle * boostFactor;

    // Velocity alignment & Angle of Attack
    let aoa = 0;
    if (speed > 1.0) {
      _velDir.copy(s.velocity).divideScalar(speed);
      const localVelY = _velDir.dot(_up);
      const localVelFwd = Math.max(0.1, _velDir.dot(_forward));
      aoa = Math.atan2(-localVelY, localVelFwd);
    }
    s.angleOfAttack = aoa;

    const gravity = 9.81;
    const weight = cfg.mass * gravity;

    // Dynamic pressure q = 0.5 * rho * v^2
    const q = 0.5 * airDensity * speed * speed;

    // Wing lift scales smoothly with speed & angle of attack, naturally balancing gravity near cruise (70 m/s)
    // and providing crisp upward centripetal pull during vertical loops!
    const cruiseRef = 65;
    const liftFactor = THREE.MathUtils.clamp((speed / cruiseRef) ** 1.65, 0, 2.2);
    const stallPenalty = s.isStalling ? THREE.MathUtils.clamp(speed / stallThreshold, 0.25, 1.0) : 1.0;
    const baseLift = weight * liftFactor * (0.94 + Math.sin(aoa * 2.2) * cfg.liftCoefficient * 2.1) * stallPenalty;

    // Drag: parasitic + induced drag proportional to AoA^2
    const cd = cfg.dragCoefficient + aoa * aoa * 0.22;
    const wingArea = 15.5;
    const dragMag = q * wingArea * cd;

    _force.set(0, -weight, 0);
    _force.addScaledVector(_forward, thrustMag);
    _liftDir.copy(_up);
    _force.addScaledVector(_liftDir, baseLift);
    if (speed > 0.5) {
      _force.addScaledVector(_velDir, -dragMag);
    }

    // Apply acceleration
    s.velocity.addScaledVector(_force, dt / cfg.mass);

    // Aerodynamic velocity vector alignment (airplanes fly where their nose points, with slight inertia lag)
    const newSpeed = s.velocity.length();
    if (newSpeed > 2.0) {
      const alignRate = s.isStalling ? 1.4 : 4.2;
      const alignAlpha = 1 - Math.exp(-alignRate * dt);
      _velDir.copy(s.velocity).divideScalar(newSpeed);
      _velDir.lerp(_forward, alignAlpha).normalize();
      s.velocity.copy(_velDir).multiplyScalar(newSpeed);
    }

    // Clamp max arcade velocity so physics remain crisp and exhilarating
    const maxSpeed = s.boosting ? 185 : 138;
    const curSpeed = s.velocity.length();
    if (curSpeed > maxSpeed) {
      s.velocity.multiplyScalar(maxSpeed / curSpeed);
    }
    s.speed = s.velocity.length();

    // 5. Integrate position
    s.position.addScaledVector(s.velocity, dt);

    // Keep within extended world skybox bounds smoothly
    const maxBound = 13500;
    if (Math.abs(s.position.x) > maxBound) s.position.x = Math.sign(s.position.x) * maxBound;
    if (Math.abs(s.position.z) > maxBound) s.position.z = Math.sign(s.position.z) * maxBound;
    if (s.position.y > 2600) {
      s.position.y = 2600;
      if (s.velocity.y > 0) s.velocity.y *= 0.5;
    }

    // 6. Terrain, Runway Landing & Ocean Collision Check
    const groundY = terrainHeightAt(s.position.x, s.position.z);
    const surfaceY = Math.max(groundY, seaLevel);
    const gearClearance = 1.45;
    s.altitudeASL = s.position.y - seaLevel;
    s.altitudeAGL = Math.max(0, s.position.y - surfaceY);

    let crashed = false;
    let hardImpact = false;
    s.isGrounded = false;

    if (s.position.y <= surfaceY + gearClearance) {
      const onRunway = isOnRunway(s.position.x, s.position.z);
      const upright = _up.y > 0.72;
      const gentleDescent = s.velocity.y > -16;

      if (onRunway && groundY >= seaLevel && upright && gentleDescent) {
        // Smooth runway landing / rolling takeoff!
        s.position.y = surfaceY + gearClearance;
        if (s.velocity.y < 0) s.velocity.y = 0;
        s.isGrounded = true;
        // Rolling friction & gentle nose-leveling on runway
        if (s.throttle < 0.15) {
          s.velocity.multiplyScalar(Math.max(0, 1 - 1.2 * dt));
        }
        // Level wings gently while rolling on runway
        s.angularVelocity.z *= 0.8;
      } else if (s.position.y <= seaLevel + gearClearance && groundY < seaLevel) {
        // Water splash impact — bounce back up with damage unless critical
        s.position.y = seaLevel + gearClearance + 4;
        s.velocity.y = Math.max(18, Math.abs(s.velocity.y) * 0.45);
        hardImpact = true;
      } else {
        // Terrain collision — deflect upward & inflict hull damage (or crash if steep/fast)
        s.position.y = groundY + gearClearance + 3.5;
        const impactSpeed = Math.abs(s.velocity.y);
        s.velocity.y = Math.max(16, impactSpeed * 0.35);
        s.velocity.multiplyScalar(0.72);
        hardImpact = true;
        if (impactSpeed > 42 || !upright) {
          crashed = true;
        }
      }
    }

    // 7. Compute HUD orientation telemetry (heading 0..360 clockwise: N=0/-Z, E=90/+X, S=180/+Z, W=270/-X)
    const headingRad = Math.atan2(_forward.x, -_forward.z);
    s.headingDeg = ((THREE.MathUtils.radToDeg(headingRad) % 360) + 360) % 360;
    _euler.setFromQuaternion(s.quaternion, 'YXZ');
    s.pitchDeg = THREE.MathUtils.radToDeg(_euler.x);
    s.rollDeg = THREE.MathUtils.radToDeg(_euler.z);
    s.gForce = 1.0 + (s.angularVelocity.x * s.speed) / 9.81;

    return { crashed, hardImpact };
  }
}
