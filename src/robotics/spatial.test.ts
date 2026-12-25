import test from 'node:test';
import assert from 'node:assert/strict';
import {
  centerPositionOnAxis,
  createMirroredPart,
  getHighestChassisTopY,
  normalizeAngleDeg,
  nudgePositionMm,
  rotateStep,
  snapPositionToChassis,
  snapPositionToGround,
} from './spatial';
import type { RobotPart } from './types';

function makePart(overrides: Partial<RobotPart> = {}): RobotPart {
  return {
    id: 'p1',
    name: 'قطعه تست',
    type: 'dc_motor',
    category: 'drive',
    position: [0.5, 0.25, -0.3],
    rotation: [0, 30, 0],
    scale: [1, 1, 1],
    material: 'anodized_dark',
    dimensionsMm: { width: 40, height: 20, depth: 60 },
    massG: 120,
    powerMa: 300,
    unitPriceToman: 250000,
    ...overrides,
  };
}

test('getHighestChassisTopY finds top of highest visible chassis plate', () => {
  const parts: RobotPart[] = [
    makePart({
      id: 'c1',
      type: 'chassis_plate',
      position: [0, 0.3, 0],
      dimensionsMm: { width: 200, height: 6, depth: 200 },
    }),
    makePart({
      id: 'c2',
      type: 'octagonal_chassis',
      position: [0, 0.8, 0],
      dimensionsMm: { width: 180, height: 10, depth: 180 },
    }),
    makePart({
      id: 'c_hidden',
      type: 'chassis_plate',
      visible: false,
      position: [0, 2.0, 0],
      dimensionsMm: { width: 180, height: 10, depth: 180 },
    }),
  ];
  assert.equal(getHighestChassisTopY(parts), 0.9);
  assert.equal(getHighestChassisTopY(parts, 'c2'), 0.36);
});

test('snapPositionToGround and snapPositionToChassis preserve X and Z', () => {
  const chassis = makePart({
    id: 'c1',
    type: 'chassis_plate',
    position: [0, 0.4, 0],
    dimensionsMm: { width: 220, height: 12, depth: 220 },
  });
  const sensor = makePart({ id: 's1', type: 'lidar_turret', position: [0.25, 1.2, -0.45] });
  assert.deepEqual(snapPositionToGround(sensor.position), [0.25, 0, -0.45]);
  assert.deepEqual(snapPositionToChassis(sensor, [chassis, sensor]), [0.25, 0.52, -0.45]);
});

test('nudgePositionMm shifts in exact millimeters and clamps Y >= 0', () => {
  assert.deepEqual(nudgePositionMm([0.2, 0.1, 0], 0, 15), [0.35, 0.1, 0]);
  assert.deepEqual(nudgePositionMm([0.2, 0.05, 0], 1, -20), [0.2, 0, 0]);
  assert.deepEqual(nudgePositionMm([49.95, 0, 0], 0, 200), [50, 0, 0]);
});

test('centerPositionOnAxis zeros selected axis', () => {
  assert.deepEqual(centerPositionOnAxis([0.75, 0.4, -0.25], 0), [0, 0.4, -0.25]);
  assert.deepEqual(centerPositionOnAxis([0.75, 0.4, -0.25], 2), [0.75, 0.4, 0]);
});

test('rotateStep and normalizeAngleDeg wrap cleanly', () => {
  assert.equal(normalizeAngleDeg(270), -90);
  assert.equal(normalizeAngleDeg(-270), 90);
  assert.deepEqual(rotateStep([0, 135, 0], 1, 90), [0, -135, 0]);
  assert.deepEqual(rotateStep([0, -90, 0], 1, 90), [0, 0, 0]);
});

test('createMirroredPart mirrors X position for off-center parts and Z for centered parts', () => {
  const wheel = makePart({
    id: 'w_l',
    name: 'چرخ چپ',
    position: [-1.1, 0, 0.7],
    rotation: [0, 15, 0],
    locked: true,
  });
  const mirroredWheel = createMirroredPart(wheel, 'w_r');
  assert.equal(mirroredWheel.id, 'w_r');
  assert.equal(mirroredWheel.name, 'چرخ چپ (قرینه)');
  assert.equal(mirroredWheel.locked, false);
  assert.deepEqual(mirroredWheel.position, [1.1, 0, 0.7]);
  assert.deepEqual(mirroredWheel.rotation, [0, -15, 0]);

  const frontCam = makePart({
    id: 'cam_f',
    name: 'دوربین جلو',
    position: [0, 0.5, 0.8],
    rotation: [0, 0, 0],
  });
  const rearCam = createMirroredPart(frontCam, 'cam_r');
  assert.deepEqual(rearCam.position, [0, 0.5, -0.8]);
  assert.deepEqual(rearCam.rotation, [0, 180, 0]);
});
