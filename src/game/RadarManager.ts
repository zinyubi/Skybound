import * as THREE from 'three';
import { EnemyUnit } from './EnemyManager';
import { AirfieldInfo } from './WorldGenerator';

export interface RadarBlip {
  id: number;
  nx: number; // -1..1 heading-up radar coordinates (+x right, -y forward)
  ny: number;
  clamped: boolean;
  distance: number;
  altitudeDiff: number;
}

export interface RadarAirfieldBlip {
  nx: number;
  ny: number;
  clamped: boolean;
  distance: number;
}

export interface RadarSnapshot {
  range: number;
  headingDeg: number;
  enemies: RadarBlip[];
  airfield: RadarAirfieldBlip | null;
}

export class RadarManager {
  buildSnapshot(
    playerPos: THREE.Vector3,
    headingDeg: number,
    enemies: EnemyUnit[],
    airfield: AirfieldInfo | null,
    range: number
  ): RadarSnapshot {
    const rad = THREE.MathUtils.degToRad(headingDeg);
    const cosH = Math.cos(rad);
    const sinH = Math.sin(rad);

    // Project world XZ delta into heading-up radar frame where:
    // North = (0, -1) at 0 deg, East = (1, 0) at 90 deg
    const projectXZ = (tx: number, tz: number) => {
      const dx = tx - playerPos.x;
      const dz = tz - playerPos.z;
      const dist = Math.hypot(dx, dz);
      // Forward axis = (sinH, -cosH), Right axis = (cosH, sinH)
      const right = dx * cosH + dz * sinH;
      const forward = dx * sinH - dz * cosH;

      let nx = right / range;
      let ny = -forward / range; // Canvas Y-down: forward is negative Y
      const mag = Math.hypot(nx, ny);
      let clamped = false;
      if (mag > 0.94) {
        nx = (nx / mag) * 0.94;
        ny = (ny / mag) * 0.94;
        clamped = true;
      }
      return { nx, ny, clamped, distance: dist };
    };

    const enemyBlips: RadarBlip[] = enemies.map((e) => {
      const p = projectXZ(e.position.x, e.position.z);
      return {
        id: e.id,
        nx: p.nx,
        ny: p.ny,
        clamped: p.clamped,
        distance: p.distance,
        altitudeDiff: e.position.y - playerPos.y,
      };
    });

    const airfieldBlip: RadarAirfieldBlip | null = airfield ? projectXZ(airfield.x, airfield.z) : null;

    return {
      range,
      headingDeg,
      enemies: enemyBlips,
      airfield: airfieldBlip,
    };
  }
}
