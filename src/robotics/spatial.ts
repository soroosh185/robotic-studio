import { CATALOG_BY_TYPE, SCENE_UNIT_TO_MM } from './catalog';
import type { RobotPart, Vec3 } from './types';

export const POSITION_LIMIT_MM = 5000;
export const DEFAULT_GRID_SNAP_MM = 10;
export const DEFAULT_ROTATE_SNAP_DEG = 15;

export function roundCoord(value: number, precision = 3): number {
  const factor = 10 ** precision;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function normalizeAngleDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let wrapped = ((deg + 180) % 360 + 360) % 360 - 180;
  if (wrapped === -180 && deg > 0) wrapped = 180;
  return roundCoord(wrapped, 1);
}

export function isGroundContactType(type: RobotPart['type']): boolean {
  return (
    type === 'wheel_assembly' ||
    type === 'mecanum_wheel' ||
    type === 'omni_wheel' ||
    type === 'caster_wheel' ||
    type === 'tank_track' ||
    type === 'hex_standoff'
  );
}

export function getHighestChassisTopY(parts: RobotPart[], excludeId?: string): number {
  let highestTop = 0;
  let found = false;

  for (const p of parts) {
    if (p.id === excludeId) continue;
    if (p.visible === false) continue;
    if (p.type !== 'chassis_plate' && p.type !== 'octagonal_chassis') continue;

    const hMm =
      p.dimensionsMm?.height ??
      CATALOG_BY_TYPE[p.type]?.defaultDimensionsMm.height ??
      10;
    const heightUnits = (hMm * Math.abs(p.scale[1] || 1)) / SCENE_UNIT_TO_MM;
    const top = p.position[1] + heightUnits;
    if (!found || top > highestTop) {
      highestTop = top;
      found = true;
    }
  }

  return found ? roundCoord(highestTop, 3) : 0;
}

export function snapPositionToGround(position: Vec3): Vec3 {
  return [roundCoord(position[0]), 0, roundCoord(position[2])];
}

export function snapPositionToChassis(part: RobotPart, parts: RobotPart[]): Vec3 {
  const topY = getHighestChassisTopY(parts, part.id);
  return [roundCoord(part.position[0]), Math.max(0, topY), roundCoord(part.position[2])];
}

export function nudgePositionMm(position: Vec3, axis: 0 | 1 | 2, deltaMm: number): Vec3 {
  const next: Vec3 = [...position];
  const currentMm = next[axis] * SCENE_UNIT_TO_MM;
  let targetMm = Math.max(-POSITION_LIMIT_MM, Math.min(POSITION_LIMIT_MM, currentMm + deltaMm));
  if (axis === 1) {
    targetMm = Math.max(0, targetMm);
  }
  next[axis] = roundCoord(targetMm / SCENE_UNIT_TO_MM, 3);
  return next;
}

export function centerPositionOnAxis(position: Vec3, axis: 0 | 1 | 2): Vec3 {
  const next: Vec3 = [...position];
  next[axis] = 0;
  return next;
}

export function rotateStep(rotation: Vec3, axis: 0 | 1 | 2, deltaDeg: number): Vec3 {
  const next: Vec3 = [...rotation];
  next[axis] = normalizeAngleDeg(next[axis] + deltaDeg);
  return next;
}

export function setRotationAxis(rotation: Vec3, axis: 0 | 1 | 2, targetDeg: number): Vec3 {
  const next: Vec3 = [...rotation];
  next[axis] = normalizeAngleDeg(targetDeg);
  return next;
}

export function createMirroredPart(source: RobotPart, newId: string): RobotPart {
  const xIsCenter = Math.abs(source.position[0]) < 0.005;
  const baseName = source.name.replace(/\s*\(قرینه\)\s*$/, '');
  const nextPos: Vec3 = xIsCenter
    ? [roundCoord(source.position[0]), roundCoord(source.position[1]), roundCoord(-source.position[2])]
    : [roundCoord(-source.position[0]), roundCoord(source.position[1]), roundCoord(source.position[2])];

  const nextRot: Vec3 = xIsCenter
    ? [
        normalizeAngleDeg(-source.rotation[0]),
        normalizeAngleDeg(source.rotation[1] + 180),
        normalizeAngleDeg(source.rotation[2]),
      ]
    : [
        normalizeAngleDeg(source.rotation[0]),
        normalizeAngleDeg(-source.rotation[1]),
        normalizeAngleDeg(-source.rotation[2]),
      ];

  return {
    ...source,
    id: newId,
    name: `${baseName} (قرینه)`,
    position: nextPos,
    rotation: nextRot,
    locked: false,
  };
}
