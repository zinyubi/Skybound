import * as THREE from 'three';
import { CameraConfig, CameraMode } from './config';
import { FlightState } from './FlightPhysics';

export const CAMERA_MODES: CameraMode[] = [
  'chase',
  'nose',
  'orbit',
  'cinematic',
  'topdown',
  'overview',
];

export const CAMERA_MODE_LABELS: Record<CameraMode, string> = {
  chase: 'CHASE CAM',
  nose: 'NOSE CAM',
  orbit: 'ORBIT CAM',
  cinematic: 'CINEMATIC',
  topdown: 'TOP-DOWN',
  overview: 'ISLAND VIEW',
};

const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _horizFwd = new THREE.Vector3();
const _desiredPos = new THREE.Vector3();
const _desiredLookAt = new THREE.Vector3();
const _camUp = new THREE.Vector3(0, 1, 0);
const _lookMat = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
const _worldUp = new THREE.Vector3(0, 1, 0);

export class CameraController {
  readonly camera: THREE.PerspectiveCamera;
  mode: CameraMode = 'chase';
  private config: CameraConfig;

  private currentPos = new THREE.Vector3(0, 150, 40);
  private currentLookAt = new THREE.Vector3(0, 140, 0);
  private smoothHeading = new THREE.Vector3(0, 0, -1);
  private lastValidHeading = new THREE.Vector3(0, 0, -1);
  private smoothPitchSin = 0;

  private orbitAngle = 0;
  private menuOrbitAngle = 0.35;
  private shakeIntensity = 0;
  private currentFov: number;
  private initialized = false;

  constructor(config: CameraConfig, aspect: number, renderDistance: number) {
    this.config = config;
    this.currentFov = config.fov;
    this.camera = new THREE.PerspectiveCamera(
      config.fov,
      aspect,
      0.6,
      Math.max(24000, renderDistance * 2.2)
    );
  }

  updateConfig(config: CameraConfig, renderDistance: number): void {
    this.config = config;
    this.camera.far = Math.max(28000, renderDistance * 2.2);
    this.camera.updateProjectionMatrix();
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  setMode(mode: CameraMode): void {
    this.mode = mode;
  }

  cycleMode(): CameraMode {
    const idx = CAMERA_MODES.indexOf(this.mode);
    this.mode = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
    return this.mode;
  }

  addShake(amount: number): void {
    this.shakeIntensity = Math.min(2.2, this.shakeIntensity + amount);
  }

  snapToAircraft(flight: FlightState): void {
    _fwd.set(0, 0, -1).applyQuaternion(flight.quaternion).normalize();
    const hLen = Math.hypot(_fwd.x, _fwd.z);
    if (hLen > 0.1) {
      this.lastValidHeading.set(_fwd.x / hLen, 0, _fwd.z / hLen);
      this.smoothHeading.copy(this.lastValidHeading);
    } else {
      this.lastValidHeading.set(0, 0, -1);
      this.smoothHeading.set(0, 0, -1);
    }
    this.smoothPitchSin = _fwd.y;

    this.currentPos
      .copy(flight.position)
      .addScaledVector(this.smoothHeading, -this.config.distance);
    this.currentPos.y += this.config.height;
    this.currentLookAt.copy(flight.position).addScaledVector(this.smoothHeading, 24);
    this.camera.position.copy(this.currentPos);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.currentLookAt);
    this.initialized = true;
  }

  /** Slowly orbiting panoramic cinematic view over the procedural island for Main Menu */
  updateMenuCinematic(
    dt: number,
    worldWidth: number,
    seaLevel: number,
    getHeightAt: (x: number, z: number) => number
  ): void {
    this.menuOrbitAngle += dt * 0.055;
    const radius = worldWidth * 0.28;
    const cx = Math.cos(this.menuOrbitAngle) * radius;
    const cz = Math.sin(this.menuOrbitAngle) * radius;
    const groundY = Math.max(getHeightAt(cx, cz), seaLevel);
    const cy = Math.max(groundY + 260, seaLevel + 520 + Math.sin(this.menuOrbitAngle * 2.0) * 110);

    _desiredPos.set(cx, cy, cz);
    _desiredLookAt.set(
      Math.cos(this.menuOrbitAngle + 0.55) * worldWidth * 0.07,
      seaLevel + 165,
      Math.sin(this.menuOrbitAngle + 0.55) * worldWidth * 0.07
    );

    if (!this.initialized) {
      this.currentPos.copy(_desiredPos);
      this.currentLookAt.copy(_desiredLookAt);
      this.initialized = true;
    } else {
      const alpha = 1 - Math.exp(-2.8 * dt);
      this.currentPos.lerp(_desiredPos, alpha);
      this.currentLookAt.lerp(_desiredLookAt, alpha);
    }

    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 56, 4, dt);
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.currentPos);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.currentLookAt);
  }

  /**
   * Horizon-stabilized third-person chase camera + alternate camera modes.
   * Separates camera orientation completely from aircraft roll and handles vertical loops smoothly.
   */
  updateGameplay(
    dt: number,
    flight: FlightState,
    worldWidth: number,
    seaLevel: number,
    getHeightAt: (x: number, z: number) => number
  ): void {
    const cfg = this.config;

    _fwd.set(0, 0, -1).applyQuaternion(flight.quaternion).normalize();
    _up.set(0, 1, 0).applyQuaternion(flight.quaternion).normalize();
    _right.set(1, 0, 0).applyQuaternion(flight.quaternion).normalize();

    // Horizon-stabilized heading tracker:
    // Preserves lastValidHeading during near-vertical climbs/dives (vertical loops!)
    // so there is NEVER a gimbal flip, sudden 180-degree snap, or unwanted sideways swing.
    const horizLen = Math.hypot(_fwd.x, _fwd.z);
    if (horizLen > 0.22) {
      _horizFwd.set(_fwd.x / horizLen, 0, _fwd.z / horizLen);
      // Smoothly transition toward new horizontal heading (handles loop apex crossover gracefully)
      const alignDot = this.lastValidHeading.dot(_horizFwd);
      const turnRate = alignDot < -0.2 ? 3.2 : 8.5;
      this.lastValidHeading
        .lerp(_horizFwd, 1 - Math.exp(-turnRate * dt))
        .normalize();
    }

    const headingAlpha = 1 - Math.exp(-Math.max(4, cfg.damping * 0.72) * dt);
    this.smoothHeading.lerp(this.lastValidHeading, headingAlpha).normalize();
    this.smoothPitchSin = THREE.MathUtils.damp(
      this.smoothPitchSin,
      THREE.MathUtils.clamp(_fwd.y, -0.88, 0.88),
      Math.max(4, cfg.damping * 0.65),
      dt
    );

    // Dynamic FOV subtly widens during boost for exhilarating speed sensation
    const targetFov =
      this.mode === 'overview'
        ? 55
        : this.mode === 'nose'
        ? cfg.fov + 8
        : cfg.fov + (flight.boosting ? 7.5 : 0) + THREE.MathUtils.clamp((flight.speed - 70) * 0.05, -2, 5);
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 7, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.02) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    _camUp.copy(_worldUp);

    if (this.mode === 'chase') {
      // Partial pitch follow (default 0.55) keeps the aircraft cleanly framed during climbs/dives/loops
      const pitchFollowY = this.smoothPitchSin * cfg.pitchFollow;
      const horizBack = Math.sqrt(Math.max(0.25, 1.0 - pitchFollowY * pitchFollowY));

      _desiredPos.copy(flight.position);
      _desiredPos.x -= this.smoothHeading.x * cfg.distance * horizBack;
      _desiredPos.z -= this.smoothHeading.z * cfg.distance * horizBack;
      _desiredPos.y += cfg.height - pitchFollowY * cfg.distance * 0.82;

      // Look slightly ahead of the aircraft along its stabilized forward line
      _desiredLookAt.copy(flight.position);
      _desiredLookAt.x += this.smoothHeading.x * 28;
      _desiredLookAt.z += this.smoothHeading.z * 28;
      _desiredLookAt.y += 1.2 + pitchFollowY * 18;

      // Optional user-configurable bank limit (default 0 degrees = pure stable horizon!)
      if (cfg.bankLimitDeg > 0.1) {
        const maxRad = THREE.MathUtils.degToRad(cfg.bankLimitDeg);
        const aircraftBank = Math.atan2(-_right.y, Math.max(0.2, Math.abs(_up.y)));
        const clampedBank = THREE.MathUtils.clamp(aircraftBank * 0.35, -maxRad, maxRad);
        _camUp.set(0, 1, 0).applyAxisAngle(this.smoothHeading, clampedBank).normalize();
      }
    } else if (this.mode === 'nose') {
      // Nose-mounted cockpit perspective (follows full aircraft attitude)
      _desiredPos.copy(flight.position).addScaledVector(_fwd, 4.9).addScaledVector(_up, 0.55);
      _desiredLookAt.copy(_desiredPos).addScaledVector(_fwd, 120);
      _camUp.copy(_up);
    } else if (this.mode === 'orbit') {
      this.orbitAngle += dt * 0.42;
      const dist = cfg.distance * 1.45;
      _desiredPos.set(
        flight.position.x + Math.cos(this.orbitAngle) * dist,
        flight.position.y + 7.5,
        flight.position.z + Math.sin(this.orbitAngle) * dist
      );
      _desiredLookAt.copy(flight.position);
    } else if (this.mode === 'cinematic') {
      this.orbitAngle += dt * 0.18;
      const sideSign = Math.sin(this.orbitAngle) >= 0 ? 1 : -1;
      const sideX = -this.smoothHeading.z * sideSign;
      const sideZ = this.smoothHeading.x * sideSign;
      _desiredPos.set(
        flight.position.x - this.smoothHeading.x * 16 + sideX * 15,
        flight.position.y + 6.5 + Math.sin(this.orbitAngle * 1.7) * 4.5,
        flight.position.z - this.smoothHeading.z * 16 + sideZ * 15
      );
      _desiredLookAt.copy(flight.position).addScaledVector(this.smoothHeading, 12);
    } else if (this.mode === 'topdown') {
      _desiredPos.set(
        flight.position.x - this.smoothHeading.x * 22,
        flight.position.y + 135,
        flight.position.z - this.smoothHeading.z * 22
      );
      _desiredLookAt.copy(flight.position).addScaledVector(this.smoothHeading, 25);
    } else {
      // Complete island overview
      this.orbitAngle += dt * 0.08;
      const r = worldWidth * 0.48;
      _desiredPos.set(
        Math.cos(this.orbitAngle) * r,
        seaLevel + 2650,
        Math.sin(this.orbitAngle) * r
      );
      _desiredLookAt.set(0, seaLevel + 180, 0);
    }

    // Prevent camera from dipping below terrain or ocean surface
    if (this.mode !== 'nose') {
      const camGround = Math.max(getHeightAt(_desiredPos.x, _desiredPos.z), seaLevel);
      if (_desiredPos.y < camGround + 4.0) {
        _desiredPos.y = camGround + 4.0;
      }
    }

    // Smooth frame-rate independent damping (instantaneous tightness for nose cam)
    const posLambda = this.mode === 'nose' ? 42 : Math.max(3, cfg.damping);
    const lookLambda = this.mode === 'nose' ? 42 : Math.max(4, cfg.damping * 1.15);
    const posAlpha = 1 - Math.exp(-posLambda * dt);
    const lookAlpha = 1 - Math.exp(-lookLambda * dt);

    this.currentPos.lerp(_desiredPos, posAlpha);
    this.currentLookAt.lerp(_desiredLookAt, lookAlpha);

    // Apply decaying combat/boost camera shake
    let sx = 0;
    let sy = 0;
    if (this.shakeIntensity > 0.005) {
      sx = (Math.random() - 0.5) * this.shakeIntensity;
      sy = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity *= Math.exp(-9.5 * dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.position.set(this.currentPos.x + sx, this.currentPos.y + sy, this.currentPos.z);

    // Smooth quaternion orientation to keep horizon silky-smooth
    _lookMat.lookAt(this.camera.position, this.currentLookAt, _camUp);
    _targetQuat.setFromRotationMatrix(_lookMat);
    if (this.mode === 'nose') {
      this.camera.quaternion.copy(_targetQuat);
    } else {
      this.camera.quaternion.slerp(_targetQuat, 1 - Math.exp(-18 * dt));
    }
  }
}
