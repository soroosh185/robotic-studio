import * as THREE from 'three';
import { CATALOG_BY_TYPE, MATERIALS, SCENE_UNIT_TO_MM } from './catalog';
import type { ProceduralTextureSet } from './textures';
import type { MaterialId, RobotPart } from './types';

function mm(value: number): number {
  return value / SCENE_UNIT_TO_MM;
}

function createMaterial(
  materialId: MaterialId,
  customColor: string | undefined,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial {
  const spec = MATERIALS[materialId] || MATERIALS.anodized_dark;
  const colorHex = customColor || spec.color;

  if (materialId === 'carbon_fiber') {
    return new THREE.MeshPhysicalMaterial({
      color: customColor ? new THREE.Color(customColor) : 0xffffff,
      map: customColor ? null : textures.carbonAlbedo,
      bumpMap: textures.carbonBump,
      bumpScale: 0.014,
      roughness: 0.56,
      metalness: 0.18,
      clearcoat: 0.25,
      clearcoatRoughness: 0.38,
    });
  }

  if (materialId === 'brushed_aluminum' || materialId === 'titanium' || materialId === 'anodized_dark') {
    return new THREE.MeshPhysicalMaterial({
      color: colorHex,
      bumpMap: textures.brushedBump,
      bumpScale: 0.004,
      roughness: spec.roughness,
      metalness: spec.metalness,
      anisotropy: isSoftwareGl ? 0 : 0.45,
    });
  }

  if (materialId === 'acrylic_glass') {
    return new THREE.MeshPhysicalMaterial({
      color: colorHex,
      roughness: spec.roughness,
      metalness: 0.04,
      clearcoat: 1.0,
      ior: 1.49,
      transparent: true,
      opacity: isSoftwareGl ? 0.38 : spec.opacity ?? 0.42,
      transmission: isSoftwareGl ? 0 : 0.65,
      thickness: 0.15,
      depthWrite: false,
    });
  }

  if (materialId === 'pcb_green') {
    const isBlueish = customColor && /^#(0e|02|1d|25|03)/i.test(customColor);
    const isReddish = customColor && /^#(7f|dc|ef|b9)/i.test(customColor);
    const map = isBlueish ? textures.pcbBlue : isReddish ? textures.pcbRed : textures.pcbAlbedo;
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map,
      roughness: spec.roughness,
      metalness: spec.metalness,
    });
  }

  return new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: spec.roughness,
    metalness: spec.metalness,
  });
}

function makeRoundedRectShape(w: number, d: number, r: number): THREE.Shape {
  const hw = w / 2;
  const hd = d / 2;
  const radius = Math.min(r, hw * 0.4, hd * 0.4);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + radius, -hd);
  shape.lineTo(hw - radius, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + radius);
  shape.lineTo(hw, hd - radius);
  shape.quadraticCurveTo(hw, hd, hw - radius, hd);
  shape.lineTo(-hw + radius, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - radius);
  shape.lineTo(-hw, -hd + radius);
  shape.quadraticCurveTo(-hw, -hd, -hw + radius, -hd);
  return shape;
}

function makePolygonShape(radius: number, sides: number, holeRadius = 0): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  if (holeRadius > 0) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, holeRadius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  return shape;
}

function makeGearShape(outerR: number, rootR: number, teeth: number, boreR: number): THREE.Shape {
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const base = i * step;
    const a0 = base;
    const a1 = base + step * 0.22;
    const a2 = base + step * 0.42;
    const a3 = base + step * 0.64;
    const p0x = Math.cos(a0) * rootR;
    const p0y = Math.sin(a0) * rootR;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);
    shape.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    shape.lineTo(Math.cos(a3) * rootR, Math.sin(a3) * rootR);
  }
  shape.closePath();
  if (boreR > 0.005) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  return shape;
}

function makeStadiumShape(length: number, height: number): THREE.Shape {
  const r = height / 2;
  const halfStraight = Math.max(0.05, (length - height) / 2);
  const shape = new THREE.Shape();
  shape.absarc(-halfStraight, 0, r, Math.PI / 2, (Math.PI * 3) / 2, false);
  shape.lineTo(halfStraight, -r);
  shape.absarc(halfStraight, 0, r, -Math.PI / 2, Math.PI / 2, false);
  shape.closePath();
  return shape;
}

/** Shifts a group's children vertically so its local bounding box bottom sits at y = 0. */
function groundGroupBottomCenter(group: THREE.Group) {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  if (Number.isFinite(box.min.y)) {
    const shiftY = -box.min.y;
    for (const child of group.children) {
      child.position.y += shiftY;
    }
  }
}

function addShadowFlags(group: THREE.Group, isSoftwareGl: boolean) {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = !isSoftwareGl;
      obj.receiveShadow = !isSoftwareGl;
    }
  });
}

export function buildProceduralPartGroup(
  part: RobotPart,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): THREE.Group {
  const group = new THREE.Group();
  group.name = part.id;
  group.userData.partId = part.id;

  const catalog = CATALOG_BY_TYPE[part.type];
  const w = mm(part.dimensionsMm?.width ?? catalog?.defaultDimensionsMm.width ?? 60);
  const h = mm(part.dimensionsMm?.height ?? catalog?.defaultDimensionsMm.height ?? 30);
  const d = mm(part.dimensionsMm?.depth ?? catalog?.defaultDimensionsMm.depth ?? 60);

  const primaryMat = createMaterial(part.material, part.color, textures, isSoftwareGl);
  const darkMetal = new THREE.MeshStandardMaterial({
    color: '#1f2630',
    roughness: 0.35,
    metalness: 0.85,
  });
  const brightSteel = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.22,
    metalness: 0.94,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: '#181b20',
    roughness: 0.92,
    metalness: 0.02,
  });
  const accentOrange = new THREE.MeshStandardMaterial({
    color: part.color || '#f97316',
    roughness: 0.36,
    metalness: 0.72,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#c9a14a',
    roughness: 0.22,
    metalness: 0.92,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: '#b87333',
    roughness: 0.28,
    metalness: 0.88,
  });
  const glassLens = new THREE.MeshPhysicalMaterial({
    color: '#0f172a',
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1.0,
    reflectivity: 1.0,
  });
  const whitePlastic = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.45,
    metalness: 0.05,
  });

  switch (part.type) {
    // =========================================================================
    // CHASSIS, FRAME & MECHANICAL
    // =========================================================================
    case 'chassis_plate': {
      const shape = makeRoundedRectShape(w, d, Math.min(w, d) * 0.11);
      const bevel = Math.min(h * 0.24, 0.022);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(h - bevel * 2, 0.015),
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 2,
      });
      geo.rotateX(-Math.PI / 2);
      const plate = new THREE.Mesh(geo, primaryMat);
      plate.position.y = bevel;
      group.add(plate);

      const stripGeo = new THREE.BoxGeometry(w * 0.68, Math.max(h * 0.44, 0.018), 0.024);
      const frontStrip = new THREE.Mesh(stripGeo, accentOrange);
      frontStrip.position.set(0, h * 0.5, d / 2 - 0.008);
      const rearStrip = new THREE.Mesh(stripGeo, accentOrange);
      rearStrip.position.set(0, h * 0.5, -d / 2 + 0.008);
      group.add(frontStrip, rearStrip);

      const boltGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.018, 6);
      const washerGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.007, 14);
      for (const bx of [-w * 0.41, w * 0.41]) {
        for (const bz of [-d * 0.41, d * 0.41]) {
          const washer = new THREE.Mesh(washerGeo, darkMetal);
          washer.position.set(bx, h + 0.004, bz);
          const bolt = new THREE.Mesh(boltGeo, brightSteel);
          bolt.position.set(bx, h + 0.013, bz);
          group.add(washer, bolt);
        }
      }
      break;
    }

    case 'octagonal_chassis': {
      const r = Math.max(Math.min(w, d) / 2, 0.35);
      const holeR = r * 0.14;
      const shape = makePolygonShape(r, 8, holeR);
      const bevel = Math.min(h * 0.25, 0.016);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(h - bevel * 2, 0.015),
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 2,
      });
      geo.rotateX(-Math.PI / 2);
      const plate = new THREE.Mesh(geo, primaryMat);
      plate.position.y = bevel;
      group.add(plate);

      // Inner cable grommet ring
      const grommet = new THREE.Mesh(new THREE.TorusGeometry(holeR * 1.08, 0.015, 8, 20), rubberMat);
      grommet.rotation.x = Math.PI / 2;
      grommet.position.y = h * 0.55;
      group.add(grommet);

      // 8 perimeter M3 hex bolts
      const boltGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.018, 6);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const bolt = new THREE.Mesh(boltGeo, brightSteel);
        bolt.position.set(Math.cos(a) * r * 0.8, h + 0.008, Math.sin(a) * r * 0.8);
        group.add(bolt);
      }
      break;
    }

    case 'extrusion_rail': {
      const core = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), primaryMat);
      core.position.y = h / 2;
      group.add(core);
      const grooveH = h * 0.24;
      const gSide = new THREE.Mesh(new THREE.BoxGeometry(w + 0.008, grooveH, d * 0.99), darkMetal);
      gSide.position.y = h / 2;
      const gTop = new THREE.Mesh(new THREE.BoxGeometry(w * 0.24, h + 0.008, d * 0.99), darkMetal);
      gTop.position.y = h / 2;
      group.add(gSide, gTop);
      const capGeo = new THREE.BoxGeometry(w * 1.02, h * 1.02, 0.022);
      const c1 = new THREE.Mesh(capGeo, darkMetal);
      c1.position.set(0, h / 2, d / 2);
      const c2 = new THREE.Mesh(capGeo, darkMetal);
      c2.position.set(0, h / 2, -d / 2);
      group.add(c1, c2);
      break;
    }

    case 'carbon_tube': {
      const r = Math.max(Math.min(w, h) / 2, 0.06);
      const tubeGeo = new THREE.CylinderGeometry(r, r, d, 20);
      tubeGeo.rotateX(Math.PI / 2);
      const tube = new THREE.Mesh(tubeGeo, primaryMat);
      tube.position.y = r;
      group.add(tube);

      // Machined aluminum clamping collars near both ends
      const collarGeo = new THREE.CylinderGeometry(r * 1.24, r * 1.24, Math.min(d * 0.09, 0.16), 20);
      collarGeo.rotateX(Math.PI / 2);
      for (const sz of [-d * 0.42, d * 0.42]) {
        const collar = new THREE.Mesh(collarGeo, brightSteel);
        collar.position.set(0, r, sz);
        group.add(collar);
      }

      // Dark hollow end bores
      const boreGeo = new THREE.CylinderGeometry(r * 0.78, r * 0.78, d + 0.008, 16);
      boreGeo.rotateX(Math.PI / 2);
      const bore = new THREE.Mesh(boreGeo, rubberMat);
      bore.position.y = r;
      group.add(bore);
      break;
    }

    case 'hex_standoff': {
      const r = Math.max(w * 0.55, 0.032);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h * 0.88, 6), primaryMat);
      shaft.position.y = h / 2;
      const botNut = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.25, r * 1.25, Math.max(h * 0.08, 0.02), 6), brightSteel);
      botNut.position.y = h * 0.04;
      const topNut = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.25, r * 1.25, Math.max(h * 0.08, 0.02), 6), brightSteel);
      topNut.position.y = h - h * 0.04;
      group.add(shaft, botNut, topNut);
      break;
    }

    case 'l_bracket': {
      const thick = Math.max(Math.min(w, h) * 0.14, 0.028);
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, thick, d), primaryMat);
      base.position.set(0, thick / 2, 0);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(thick, h, d), primaryMat);
      wall.position.set(-w / 2 + thick / 2, h / 2, 0);
      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(Math.hypot(w, h) * 0.48, thick * 0.65, thick),
        brightSteel,
      );
      rib.position.set(-w * 0.22, h * 0.34, 0);
      rib.rotation.z = -Math.PI / 4;
      group.add(base, wall, rib);
      break;
    }

    case 'enclosure_box': {
      const bodyShape = makeRoundedRectShape(w, d, Math.min(w, d) * 0.08);
      const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
        depth: h * 0.82,
        bevelEnabled: true,
        bevelSize: 0.018,
        bevelThickness: 0.018,
        bevelSegments: 2,
      });
      bodyGeo.rotateX(-Math.PI / 2);
      const body = new THREE.Mesh(bodyGeo, primaryMat);
      body.position.y = 0.018;
      group.add(body);

      const lid = new THREE.Mesh(new THREE.BoxGeometry(w * 1.03, h * 0.16, d * 1.03), darkMetal);
      lid.position.y = h - h * 0.08;
      group.add(lid);

      for (let i = -2; i <= 2; i++) {
        const vent = new THREE.Mesh(new THREE.BoxGeometry(w * 0.12, h * 0.42, 0.018), rubberMat);
        vent.position.set(i * w * 0.15, h * 0.44, d / 2 + 0.012);
        group.add(vent);
      }
      break;
    }

    case 'bearing_block': {
      const archR = Math.max(h * 0.48, 0.12);
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.3, d), primaryMat);
      base.position.y = h * 0.15;
      const archGeo = new THREE.CylinderGeometry(archR, archR, d, 20);
      archGeo.rotateX(Math.PI / 2);
      const arch = new THREE.Mesh(archGeo, primaryMat);
      arch.position.y = h * 0.52;
      const raceGeo = new THREE.CylinderGeometry(archR * 0.68, archR * 0.68, d * 1.08, 18);
      raceGeo.rotateX(Math.PI / 2);
      const race = new THREE.Mesh(raceGeo, brightSteel);
      race.position.y = h * 0.52;
      const boreGeo = new THREE.CylinderGeometry(archR * 0.38, archR * 0.38, d * 1.18, 16);
      boreGeo.rotateX(Math.PI / 2);
      const bore = new THREE.Mesh(boreGeo, darkMetal);
      bore.position.y = h * 0.52;
      // Mounting bolt ears
      for (const sx of [-w * 0.39, w * 0.39]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, h * 0.38, 8), darkMetal);
        bolt.position.set(sx, h * 0.19, 0);
        group.add(bolt);
      }
      group.add(base, arch, race, bore);
      break;
    }

    case 'shaft_coupler': {
      const r = Math.max(Math.min(w, d) / 2, 0.08);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), primaryMat);
      cyl.position.y = h / 2;
      group.add(cyl);

      // Flex relief rings simulating helical CNC cuts
      for (let i = -2; i <= 2; i++) {
        const groove = new THREE.Mesh(
          new THREE.TorusGeometry(r * 0.99, 0.008, 6, 20),
          darkMetal,
        );
        groove.rotation.x = Math.PI / 2;
        groove.position.y = h * 0.5 + i * h * 0.095;
        group.add(groove);
      }

      // Set screws on upper and lower hubs
      for (const sy of [h * 0.16, h * 0.84]) {
        const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6), brightSteel);
        screw.rotation.z = Math.PI / 2;
        screw.position.set(r + 0.006, sy, 0);
        group.add(screw);
      }
      break;
    }

    case 'spur_gear': {
      const outerR = Math.max(Math.min(w, d) / 2, 0.14);
      const rootR = outerR * 0.83;
      const boreR = outerR * 0.22;
      const teeth = Math.max(12, Math.min(28, Math.round(outerR * 110)));
      const shape = makeGearShape(outerR, rootR, teeth, boreR);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: h * 0.65,
        bevelEnabled: true,
        bevelSize: 0.005,
        bevelThickness: 0.005,
        bevelSegments: 1,
      });
      geo.rotateX(-Math.PI / 2);
      const gear = new THREE.Mesh(geo, primaryMat);
      gear.position.y = 0.005;
      group.add(gear);

      // Stepped locking hub boss
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(outerR * 0.44, outerR * 0.44, h * 0.35, 20),
        darkMetal,
      );
      hub.position.y = h * 0.65 + h * 0.175;
      group.add(hub);
      break;
    }

    case 'timing_pulley': {
      const r = Math.max(Math.min(w, d) / 2, 0.08);
      // Bottom flange
      const f1 = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.12, r * 1.12, h * 0.12, 22), brightSteel);
      f1.position.y = h * 0.06;
      // Toothed belt core
      const coreShape = makeGearShape(r * 0.94, r * 0.84, 20, r * 0.28);
      const coreGeo = new THREE.ExtrudeGeometry(coreShape, { depth: h * 0.48, bevelEnabled: false });
      coreGeo.rotateX(-Math.PI / 2);
      const core = new THREE.Mesh(coreGeo, darkMetal);
      core.position.y = h * 0.12;
      // Top flange
      const f2 = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.12, r * 1.12, h * 0.12, 22), brightSteel);
      f2.position.y = h * 0.66;
      // Clamping collar boss
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.72, h * 0.28, 18), primaryMat);
      hub.position.y = h * 0.86;
      group.add(f1, core, f2, hub);
      break;
    }

    case 'pan_tilt_bracket': {
      // Base turntable disk
      const base = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.42, w * 0.46, h * 0.12, 20), darkMetal);
      base.position.y = h * 0.06;
      // Lower U-yoke
      const lowerBar = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.08, d * 0.6), primaryMat);
      lowerBar.position.y = h * 0.22;
      for (const sx of [-w * 0.46, w * 0.46]) {
        const ear = new THREE.Mesh(new THREE.BoxGeometry(w * 0.08, h * 0.48, d * 0.56), primaryMat);
        ear.position.set(sx, h * 0.48, 0);
        const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, w * 0.14, 12), brightSteel);
        pivot.rotation.z = Math.PI / 2;
        pivot.position.set(sx, h * 0.64, 0);
        group.add(ear, pivot);
      }
      // Upper tilt camera cradle
      const cradle = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, h * 0.08, d * 0.72), darkMetal);
      cradle.position.y = h * 0.76;
      group.add(base, lowerBar, cradle);
      break;
    }

    // =========================================================================
    // DRIVE, WHEELS & ACTUATORS
    // =========================================================================
    case 'wheel_assembly': {
      const radius = Math.max(h / 2, 0.2);
      const width = Math.max(w, 0.18);
      const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 28);
      tireGeo.rotateZ(Math.PI / 2);
      const tire = new THREE.Mesh(tireGeo, rubberMat);
      tire.position.y = radius;
      group.add(tire);

      const treadCount = 16;
      const treadGeo = new THREE.BoxGeometry(width * 0.96, radius * 0.09, radius * 0.14);
      for (let i = 0; i < treadCount; i++) {
        const angle = (i / treadCount) * Math.PI * 2;
        const tread = new THREE.Mesh(treadGeo, rubberMat);
        tread.position.set(
          0,
          radius + Math.sin(angle) * (radius * 0.98),
          Math.cos(angle) * (radius * 0.98),
        );
        tread.rotation.x = -angle;
        group.add(tread);
      }

      const rimGeo = new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width * 1.04, 20);
      rimGeo.rotateZ(Math.PI / 2);
      const rim = new THREE.Mesh(rimGeo, accentOrange);
      rim.position.y = radius;
      const hubGeo = new THREE.CylinderGeometry(radius * 0.44, radius * 0.44, width * 1.08, 12);
      hubGeo.rotateZ(Math.PI / 2);
      const hub = new THREE.Mesh(hubGeo, darkMetal);
      hub.position.y = radius;
      const capGeo = new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, width * 1.15, 6);
      capGeo.rotateZ(Math.PI / 2);
      const cap = new THREE.Mesh(capGeo, brightSteel);
      cap.position.y = radius;
      group.add(rim, hub, cap);
      break;
    }

    case 'mecanum_wheel': {
      const radius = Math.max(h / 2, 0.22);
      const width = Math.max(w, 0.24);
      // Twin anodized aluminum side plates
      const plateGeo = new THREE.CylinderGeometry(radius * 0.82, radius * 0.82, width * 0.11, 20);
      plateGeo.rotateZ(Math.PI / 2);
      const pL = new THREE.Mesh(plateGeo, brightSteel);
      pL.position.set(-width * 0.41, radius, 0);
      const pR = new THREE.Mesh(plateGeo, brightSteel);
      pR.position.set(width * 0.41, radius, 0);
      // Center core drum
      const drumGeo = new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, width * 0.76, 18);
      drumGeo.rotateZ(Math.PI / 2);
      const drum = new THREE.Mesh(drumGeo, darkMetal);
      drum.position.y = radius;
      group.add(pL, pR, drum);

      // 9 angled 45° barrel rollers around circumference
      const rollerCount = 9;
      const rollerR = radius * 0.16;
      const rollerLen = width * 0.82;
      const rollerGeo = new THREE.CylinderGeometry(rollerR * 0.72, rollerR * 0.72, rollerLen, 10);
      for (let i = 0; i < rollerCount; i++) {
        const a = (i / rollerCount) * Math.PI * 2;
        const holder = new THREE.Group();
        holder.position.set(0, radius + Math.sin(a) * radius * 0.8, Math.cos(a) * radius * 0.8);
        holder.rotation.x = -a;
        const roller = new THREE.Mesh(rollerGeo, i % 2 === 0 ? rubberMat : accentOrange);
        roller.rotation.z = Math.PI / 4; // iconic 45-degree mecanum slant
        holder.add(roller);
        group.add(holder);
      }

      // Hex hub cap
      const hubGeo = new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, width * 1.12, 6);
      hubGeo.rotateZ(Math.PI / 2);
      const hub = new THREE.Mesh(hubGeo, accentOrange);
      hub.position.y = radius;
      group.add(hub);
      break;
    }

    case 'omni_wheel': {
      const radius = Math.max(h / 2, 0.2);
      const width = Math.max(w, 0.2);
      // Dual rim discs
      const rimGeo = new THREE.CylinderGeometry(radius * 0.78, radius * 0.78, width * 0.22, 20);
      rimGeo.rotateZ(Math.PI / 2);
      const r1 = new THREE.Mesh(rimGeo, primaryMat);
      r1.position.set(-width * 0.22, radius, 0);
      const r2 = new THREE.Mesh(rimGeo, primaryMat);
      r2.position.set(width * 0.22, radius, 0);
      const hubGeo = new THREE.CylinderGeometry(radius * 0.34, radius * 0.34, width * 1.04, 12);
      hubGeo.rotateZ(Math.PI / 2);
      const hub = new THREE.Mesh(hubGeo, darkMetal);
      hub.position.y = radius;
      group.add(r1, r2, hub);

      // Transverse staggered rollers (two rings)
      const rollerCount = 8;
      const rollerR = radius * 0.16;
      const rollerGeo = new THREE.CylinderGeometry(rollerR * 0.85, rollerR * 0.85, radius * 0.42, 10);
      rollerGeo.rotateX(Math.PI / 2);
      for (const ring of [
        { x: -width * 0.22, offset: 0 },
        { x: width * 0.22, offset: Math.PI / rollerCount },
      ]) {
        for (let i = 0; i < rollerCount; i++) {
          const a = (i / rollerCount) * Math.PI * 2 + ring.offset;
          const rMesh = new THREE.Mesh(rollerGeo, rubberMat);
          rMesh.position.set(
            ring.x,
            radius + Math.sin(a) * radius * 0.84,
            Math.cos(a) * radius * 0.84,
          );
          rMesh.rotation.x = -a;
          group.add(rMesh);
        }
      }
      break;
    }

    case 'caster_wheel': {
      // Top square mounting plate
      const plate = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.1, d), brightSteel);
      plate.position.y = h * 0.95;
      // Swivel collar
      const swivel = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.28, w * 0.32, h * 0.14, 16), darkMetal);
      swivel.position.y = h * 0.83;
      // Side steel yoke forks
      for (const sx of [-w * 0.28, w * 0.28]) {
        const fork = new THREE.Mesh(new THREE.BoxGeometry(w * 0.08, h * 0.56, d * 0.34), brightSteel);
        fork.position.set(sx, h * 0.5, 0);
        group.add(fork);
      }
      // Roller wheel
      const wr = h * 0.34;
      const wheelGeo = new THREE.CylinderGeometry(wr, wr, w * 0.44, 18);
      wheelGeo.rotateZ(Math.PI / 2);
      const wheel = new THREE.Mesh(wheelGeo, primaryMat);
      wheel.position.y = wr;
      const axleGeo = new THREE.CylinderGeometry(0.025, 0.025, w * 0.72, 8);
      axleGeo.rotateZ(Math.PI / 2);
      const axle = new THREE.Mesh(axleGeo, darkMetal);
      axle.position.y = wr;
      group.add(plate, swivel, wheel, axle);
      break;
    }

    case 'tank_track': {
      // Outer rubber stadium track loop
      const shape = makeStadiumShape(d, h);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 });
      geo.rotateY(Math.PI / 2);
      geo.translate(-w / 2, h / 2, 0);
      const belt = new THREE.Mesh(geo, rubberMat);
      group.add(belt);

      // Drive sprocket & idler wheels sticking slightly proud on sides
      const wr = h * 0.38;
      const wheelGeo = new THREE.CylinderGeometry(wr, wr, w * 1.06, 16);
      wheelGeo.rotateZ(Math.PI / 2);
      const halfSpan = Math.max(0.1, (d - h) / 2);
      for (const sz of [-halfSpan, halfSpan]) {
        const spr = new THREE.Mesh(wheelGeo, accentOrange);
        spr.position.set(0, h / 2, sz);
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(wr * 0.34, wr * 0.34, w * 1.14, 6),
          brightSteel,
        );
        cap.rotation.z = Math.PI / 2;
        cap.position.set(0, h / 2, sz);
        group.add(spr, cap);
      }

      // 3 bottom bogie guide rollers
      const bogieR = h * 0.22;
      const bogieGeo = new THREE.CylinderGeometry(bogieR, bogieR, w * 1.06, 12);
      bogieGeo.rotateZ(Math.PI / 2);
      for (let i = -1; i <= 1; i++) {
        const bogie = new THREE.Mesh(bogieGeo, darkMetal);
        bogie.position.set(0, h * 0.28, i * halfSpan * 0.56);
        group.add(bogie);
      }

      // Outer rubber grouser tread bars along top and bottom
      const treadGeo = new THREE.BoxGeometry(w * 1.03, 0.025, 0.05);
      const count = 8;
      for (let i = 0; i < count; i++) {
        const z = -halfSpan + (i / (count - 1)) * (halfSpan * 2);
        const topT = new THREE.Mesh(treadGeo, darkMetal);
        topT.position.set(0, h + 0.014, z);
        const botT = new THREE.Mesh(treadGeo, darkMetal);
        botT.position.set(0, 0.01, z);
        group.add(topT, botT);
      }
      break;
    }

    case 'dc_motor': {
      const isYellowTT = part.color?.toLowerCase() === '#eab308';
      if (isYellowTT) {
        // Authentic yellow TT geared hobby motor shape
        const gb = new THREE.Mesh(new THREE.BoxGeometry(w * 0.54, h, d), primaryMat);
        gb.position.set(-w * 0.12, h / 2, 0);
        const canGeo = new THREE.CylinderGeometry(d * 0.48, d * 0.48, w * 0.44, 14);
        canGeo.rotateZ(Math.PI / 2);
        const can = new THREE.Mesh(canGeo, brightSteel);
        can.position.set(w * 0.34, h / 2, 0);
        const shaftGeo = new THREE.CylinderGeometry(h * 0.14, h * 0.14, d * 1.9, 10);
        shaftGeo.rotateX(Math.PI / 2);
        const shaft = new THREE.Mesh(shaftGeo, whitePlastic);
        shaft.position.set(-w * 0.24, h / 2, 0);
        group.add(gb, can, shaft);
        break;
      }

      const motorR = h * 0.46;
      const motorGeo = new THREE.CylinderGeometry(motorR, motorR, w * 0.72, 20);
      motorGeo.rotateZ(Math.PI / 2);
      const body = new THREE.Mesh(motorGeo, primaryMat);
      body.position.set(w * 0.12, motorR, 0);
      const gearGeo = new THREE.CylinderGeometry(motorR * 1.04, motorR * 1.04, w * 0.24, 18);
      gearGeo.rotateZ(Math.PI / 2);
      const gear = new THREE.Mesh(gearGeo, darkMetal);
      gear.position.set(-w * 0.34, motorR, 0);
      const shaftGeo = new THREE.CylinderGeometry(motorR * 0.22, motorR * 0.22, w * 0.26, 12);
      shaftGeo.rotateZ(Math.PI / 2);
      const shaft = new THREE.Mesh(shaftGeo, brightSteel);
      shaft.position.set(-w * 0.56, motorR, 0);
      const encGeo = new THREE.CylinderGeometry(motorR * 0.92, motorR * 0.88, w * 0.14, 16);
      encGeo.rotateZ(Math.PI / 2);
      const enc = new THREE.Mesh(encGeo, accentOrange);
      enc.position.set(w * 0.52, motorR, 0);
      group.add(body, gear, shaft, enc);
      break;
    }

    case 'stepper_motor': {
      const bodyLen = d * 0.66;
      const shape = makeRoundedRectShape(w, h, w * 0.1);
      // Front aluminum endbell
      const capGeo = new THREE.ExtrudeGeometry(shape, { depth: bodyLen * 0.22, bevelEnabled: false });
      const frontCap = new THREE.Mesh(capGeo, brightSteel);
      frontCap.position.set(0, h / 2, bodyLen * 0.28);
      // Black laminated stator core
      const coreGeo = new THREE.ExtrudeGeometry(shape, { depth: bodyLen * 0.56, bevelEnabled: false });
      const stator = new THREE.Mesh(coreGeo, darkMetal);
      stator.position.set(0, h / 2, -bodyLen * 0.28);
      // Rear aluminum endbell
      const rearCap = new THREE.Mesh(capGeo, brightSteel);
      rearCap.position.set(0, h / 2, -bodyLen * 0.5);
      // Front circular pilot boss
      const bossGeo = new THREE.CylinderGeometry(w * 0.26, w * 0.26, 0.035, 18);
      bossGeo.rotateX(Math.PI / 2);
      const boss = new THREE.Mesh(bossGeo, brightSteel);
      boss.position.set(0, h / 2, bodyLen * 0.51);
      // Output steel D-shaft
      const shaftLen = d * 0.34;
      const shaftGeo = new THREE.CylinderGeometry(w * 0.06, w * 0.06, shaftLen, 12);
      shaftGeo.rotateX(Math.PI / 2);
      const shaft = new THREE.Mesh(shaftGeo, brightSteel);
      shaft.position.set(0, h / 2, bodyLen * 0.5 + shaftLen / 2);
      // White JST connector header
      const jst = new THREE.Mesh(new THREE.BoxGeometry(w * 0.34, h * 0.14, 0.08), whitePlastic);
      jst.position.set(0, h * 0.07, -bodyLen * 0.44);
      // 4 corner M3 hole screws
      for (const sx of [-w * 0.36, w * 0.36]) {
        for (const sy of [h * 0.14, h * 0.86]) {
          const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.025, 6), darkMetal);
          bolt.rotation.x = Math.PI / 2;
          bolt.position.set(sx, sy, bodyLen * 0.51);
          group.add(bolt);
        }
      }
      group.add(frontCap, stator, rearCap, boss, shaft, jst);
      break;
    }

    case 'servo_motor': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.78, d), primaryMat);
      body.position.y = h * 0.39;
      const ears = new THREE.Mesh(new THREE.BoxGeometry(w * 1.32, h * 0.12, d * 0.98), primaryMat);
      ears.position.y = h * 0.56;
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(d * 0.42, d * 0.42, h * 0.18, 16),
        darkMetal,
      );
      collar.position.set(w * 0.24, h * 0.86, 0);
      const horn = new THREE.Mesh(new THREE.BoxGeometry(w * 0.52, h * 0.08, d * 0.42), accentOrange);
      horn.position.set(w * 0.24, h * 0.96, 0);
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, h * 0.12, 8), brightSteel);
      screw.position.set(w * 0.24, h * 0.97, 0);
      group.add(body, ears, collar, horn, screw);
      break;
    }

    case 'brushless_motor': {
      const bellR = Math.max(Math.min(w, d) * 0.09, 0.13);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(bellR * 0.95, bellR, 0.08, 18), darkMetal);
      base.position.y = 0.04;
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(bellR, bellR * 0.96, 0.17, 20), accentOrange);
      bell.position.y = 0.165;
      const stator = new THREE.Mesh(
        new THREE.CylinderGeometry(bellR * 0.86, bellR * 0.86, 0.06, 16),
        copperMat,
      );
      stator.position.y = 0.09;
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.1, 14), brightSteel);
      spinner.position.y = 0.34;
      const bladeLen = Math.max(w * 0.48, 0.55);
      const bladeMat = new THREE.MeshStandardMaterial({
        color: '#1b2029',
        roughness: 0.36,
        metalness: 0.18,
      });
      for (const dir of [-1, 1]) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(bladeLen, 0.014, 0.11), bladeMat);
        blade.position.set(dir * (bladeLen / 2 + 0.02), 0.275, 0);
        blade.rotation.x = dir * 0.14;
        group.add(blade);
      }
      group.add(base, bell, stator, spinner);
      break;
    }

    case 'linear_actuator': {
      const tubeR = d * 0.42;
      // Outer aluminum barrel
      const barrelGeo = new THREE.CylinderGeometry(tubeR, tubeR, w * 0.56, 18);
      barrelGeo.rotateZ(Math.PI / 2);
      const barrel = new THREE.Mesh(barrelGeo, primaryMat);
      barrel.position.set(-w * 0.12, h * 0.72, 0);
      // Gearbox block at rear
      const gb = new THREE.Mesh(new THREE.BoxGeometry(w * 0.18, h * 0.62, d * 0.94), darkMetal);
      gb.position.set(-w * 0.42, h * 0.48, 0);
      // Perpendicular motor cylinder tucked below
      const mGeo = new THREE.CylinderGeometry(tubeR * 0.95, tubeR * 0.95, w * 0.34, 16);
      mGeo.rotateZ(Math.PI / 2);
      const motor = new THREE.Mesh(mGeo, darkMetal);
      motor.position.set(-w * 0.22, tubeR * 0.95, 0);
      // Chrome telescopic piston rod extending right
      const rodGeo = new THREE.CylinderGeometry(tubeR * 0.48, tubeR * 0.48, w * 0.36, 14);
      rodGeo.rotateZ(Math.PI / 2);
      const rod = new THREE.Mesh(rodGeo, brightSteel);
      rod.position.set(w * 0.32, h * 0.72, 0);
      // Clevis mount eyes at both ends
      const eyeGeo = new THREE.CylinderGeometry(0.06, 0.06, d * 0.45, 14);
      eyeGeo.rotateX(Math.PI / 2);
      const eye1 = new THREE.Mesh(eyeGeo, darkMetal);
      eye1.position.set(-w * 0.52, h * 0.72, 0);
      const eye2 = new THREE.Mesh(eyeGeo, darkMetal);
      eye2.position.set(w * 0.5, h * 0.72, 0);
      group.add(barrel, gb, motor, rod, eye1, eye2);
      break;
    }

    case 'arm_link': {
      const r = w * 0.52;
      const len = Math.max(h - r * 2, 0.2);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, len, d * 0.78), primaryMat);
      beam.position.y = r + len / 2;
      const bossGeo = new THREE.CylinderGeometry(r, r, d * 1.04, 20);
      bossGeo.rotateX(Math.PI / 2);
      const botBoss = new THREE.Mesh(bossGeo, darkMetal);
      botBoss.position.y = r;
      const topBoss = new THREE.Mesh(bossGeo, darkMetal);
      topBoss.position.y = r + len;
      const bearingGeo = new THREE.CylinderGeometry(r * 0.56, r * 0.56, d * 1.12, 16);
      bearingGeo.rotateX(Math.PI / 2);
      const b1 = new THREE.Mesh(bearingGeo, brightSteel);
      b1.position.y = r;
      const b2 = new THREE.Mesh(bearingGeo, brightSteel);
      b2.position.y = r + len;
      group.add(beam, botBoss, topBoss, b1, b2);
      break;
    }

    case 'gripper': {
      const palm = new THREE.Mesh(new THREE.BoxGeometry(w * 0.85, h * 0.65, d * 0.42), primaryMat);
      palm.position.set(0, h * 0.325, -d * 0.25);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, h * 0.16, d * 0.18), brightSteel);
      rail.position.set(0, h * 0.36, 0.02);
      group.add(palm, rail);
      for (const side of [-1, 1]) {
        const jaw = new THREE.Mesh(new THREE.BoxGeometry(w * 0.14, h * 0.56, d * 0.64), darkMetal);
        jaw.position.set(side * w * 0.34, h * 0.34, d * 0.28);
        const pad = new THREE.Mesh(new THREE.BoxGeometry(w * 0.06, h * 0.42, d * 0.32), rubberMat);
        pad.position.set(side * w * 0.25, h * 0.34, d * 0.44);
        group.add(jaw, pad);
      }
      break;
    }

    // =========================================================================
    // SENSORS & VISION
    // =========================================================================
    case 'lidar_turret': {
      const rad = Math.max(w * 0.48, 0.22);
      const flange = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.24, d), darkMetal);
      flange.position.y = h * 0.12;
      const glassMat = createMaterial('acrylic_glass', '#1e293b', textures, isSoftwareGl);
      const windowBand = new THREE.Mesh(
        new THREE.CylinderGeometry(rad * 0.92, rad * 0.92, h * 0.46, 24),
        glassMat,
      );
      windowBand.position.y = h * 0.47;
      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(rad * 0.58, rad * 0.58, h * 0.42, 14),
        accentOrange,
      );
      core.position.y = h * 0.46;
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.18, rad * 0.18, 0.06, 12), glassLens);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, h * 0.46, rad * 0.55);
      const topCap = new THREE.Mesh(
        new THREE.CylinderGeometry(rad * 0.95, rad * 0.96, h * 0.26, 24),
        primaryMat,
      );
      topCap.position.y = h * 0.84;
      group.add(flange, windowBand, core, lens, topCap);
      break;
    }

    case 'ultrasonic_sensor': {
      const pcb = new THREE.Mesh(new THREE.BoxGeometry(w, h, d * 0.22), primaryMat);
      pcb.position.set(0, h / 2, -d * 0.25);
      const r = h * 0.36;
      const canGeo = new THREE.CylinderGeometry(r, r, d * 0.62, 18);
      canGeo.rotateX(Math.PI / 2);
      for (const sx of [-w * 0.26, w * 0.26]) {
        const can = new THREE.Mesh(canGeo, brightSteel);
        can.position.set(sx, h * 0.52, d * 0.12);
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r * 0.8, 0.015, 16), darkMetal);
        mesh.rotation.x = Math.PI / 2;
        mesh.position.set(sx, h * 0.52, d * 0.44);
        group.add(can, mesh);
      }
      const xtal = new THREE.Mesh(new THREE.BoxGeometry(w * 0.18, h * 0.2, d * 0.24), brightSteel);
      xtal.position.set(0, h * 0.2, 0.02);
      group.add(pcb, xtal);
      break;
    }

    case 'camera_module': {
      const barShape = makeRoundedRectShape(w, d, Math.min(d * 0.22, 0.08));
      const barGeo = new THREE.ExtrudeGeometry(barShape, {
        depth: h * 0.9,
        bevelEnabled: true,
        bevelSize: 0.012,
        bevelThickness: 0.012,
        bevelSegments: 2,
      });
      barGeo.rotateX(-Math.PI / 2);
      const bar = new THREE.Mesh(barGeo, primaryMat);
      bar.position.y = 0.012;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, h * 0.62, 0.02), rubberMat);
      visor.position.set(0, h * 0.52, d / 2 + 0.006);
      group.add(bar, visor);

      const lensPositions = w > 0.5 ? [-w * 0.3, w * 0.3] : [0];
      for (const sx of lensPositions) {
        const bezel = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.28, h * 0.3, 0.036, 16), brightSteel);
        bezel.rotation.x = Math.PI / 2;
        bezel.position.set(sx, h * 0.52, d / 2 + 0.018);
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.2, h * 0.2, 0.044, 14), glassLens);
        lens.rotation.x = Math.PI / 2;
        lens.position.set(sx, h * 0.52, d / 2 + 0.022);
        group.add(bezel, lens);
      }
      break;
    }

    case 'depth_camera': {
      // Sleek RealSense D435 / OAK-D brushed aluminum rounded capsule
      const barShape = makeRoundedRectShape(w, d, d * 0.44);
      const barGeo = new THREE.ExtrudeGeometry(barShape, {
        depth: h * 0.88,
        bevelEnabled: true,
        bevelSize: 0.014,
        bevelThickness: 0.014,
        bevelSegments: 2,
      });
      barGeo.rotateX(-Math.PI / 2);
      const bar = new THREE.Mesh(barGeo, primaryMat);
      bar.position.y = 0.014;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, h * 0.68, 0.016), glassLens);
      visor.position.set(0, h * 0.5, d / 2 + 0.008);
      group.add(bar, visor);

      // Trio of IR/depth/RGB lenses + emitter dot
      const xs = [-w * 0.31, -w * 0.05, w * 0.24];
      xs.forEach((sx, idx) => {
        const lr = idx === 1 ? h * 0.16 : h * 0.22;
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(lr, lr, 0.024, 14), brightSteel);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(sx, h * 0.5, d / 2 + 0.016);
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(lr * 0.72, lr * 0.72, 0.03, 12), glassLens);
        lens.rotation.x = Math.PI / 2;
        lens.position.set(sx, h * 0.5, d / 2 + 0.02);
        group.add(ring, lens);
      });
      // Side USB-C port
      const usb = new THREE.Mesh(new THREE.BoxGeometry(0.02, h * 0.26, d * 0.34), darkMetal);
      usb.position.set(-w / 2 - 0.008, h * 0.45, 0);
      group.add(usb);
      break;
    }

    case 'line_sensor': {
      const pcb = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.45, d), primaryMat);
      pcb.position.y = h * 0.7;
      group.add(pcb);
      for (let i = 0; i < 8; i++) {
        const x = -w * 0.42 + (i / 7) * (w * 0.84);
        const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.045, h * 0.48, 0.075), darkMetal);
        emitter.position.set(x, h * 0.26, 0);
        group.add(emitter);
      }
      break;
    }

    case 'imu_module': {
      const board = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.38, d), primaryMat);
      board.position.y = h * 0.2;
      const chip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.26, h * 0.35, d * 0.34), darkMetal);
      chip.position.y = h * 0.54;
      const pins = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, h * 0.42, 0.026), brassMat);
      pins.position.set(0, h * 0.62, -d * 0.38);
      // Printed X/Y orientation indicator
      const axisBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.3, 0.008, 0.015), whitePlastic);
      axisBar.position.set(w * 0.22, h * 0.42, d * 0.22);
      group.add(board, chip, pins, axisBar);
      break;
    }

    case 'gps_module': {
      // Protective circular puck or square base
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.42, d), primaryMat);
      base.position.y = h * 0.21;
      // Iconic beige ceramic GPS patch antenna
      const patchMat = new THREE.MeshStandardMaterial({ color: '#d6c5a3', roughness: 0.4, metalness: 0.05 });
      const patch = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, h * 0.48, d * 0.62), patchMat);
      patch.position.y = h * 0.66;
      const feedDot = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, h * 0.08, 12), brightSteel);
      feedDot.position.y = h * 0.92;
      group.add(base, patch, feedDot);
      break;
    }

    case 'load_cell': {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), primaryMat);
      bar.position.y = h / 2;
      // Dual dark shear-relief holes hinting figure-8 strain gauge
      const holeGeo = new THREE.CylinderGeometry(h * 0.28, h * 0.28, d * 1.06, 14);
      holeGeo.rotateX(Math.PI / 2);
      const h1 = new THREE.Mesh(holeGeo, darkMetal);
      h1.position.set(-w * 0.14, h / 2, 0);
      const h2 = new THREE.Mesh(holeGeo, darkMetal);
      h2.position.set(w * 0.14, h / 2, 0);
      // White silicone strain-gauge coating patch
      const patch = new THREE.Mesh(new THREE.BoxGeometry(w * 0.26, h * 1.06, d * 1.02), whitePlastic);
      patch.position.y = h / 2;
      group.add(bar, h1, h2, patch);
      break;
    }

    case 'rotary_encoder': {
      const r = Math.max(Math.min(w, h) / 2, 0.14);
      const bodyGeo = new THREE.CylinderGeometry(r, r, d * 0.62, 22);
      bodyGeo.rotateX(Math.PI / 2);
      const body = new THREE.Mesh(bodyGeo, primaryMat);
      body.position.set(0, r, -d * 0.08);
      const flangeGeo = new THREE.CylinderGeometry(r * 1.06, r * 1.06, d * 0.1, 22);
      flangeGeo.rotateX(Math.PI / 2);
      const flange = new THREE.Mesh(flangeGeo, brightSteel);
      flange.position.set(0, r, d * 0.24);
      const shaftGeo = new THREE.CylinderGeometry(r * 0.18, r * 0.18, d * 0.34, 12);
      shaftGeo.rotateX(Math.PI / 2);
      const shaft = new THREE.Mesh(shaftGeo, brightSteel);
      shaft.position.set(0, r, d * 0.44);
      const gland = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.22, r * 0.26, d * 0.18, 12), rubberMat);
      gland.position.set(0, r * 0.9, -d * 0.42);
      group.add(body, flange, shaft, gland);
      break;
    }

    // =========================================================================
    // ELECTRONICS, COMPUTE & POWER
    // =========================================================================
    case 'controller_pcb': {
      const board = new THREE.Mesh(new THREE.BoxGeometry(w, Math.max(h * 0.16, 0.02), d), primaryMat);
      board.position.y = Math.max(h * 0.08, 0.01);
      const sink = new THREE.Mesh(new THREE.BoxGeometry(w * 0.28, h * 0.55, d * 0.42), darkMetal);
      sink.position.set(-w * 0.06, h * 0.42, 0.02);
      group.add(board, sink);
      for (let i = -2; i <= 2; i++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.28, h * 0.14, 0.016), brightSteel);
        fin.position.set(-w * 0.06, h * 0.74, 0.02 + i * (d * 0.075));
        group.add(fin);
      }
      const header = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, h * 0.36, 0.055), rubberMat);
      header.position.set(-w * 0.06, h * 0.34, -d * 0.38);
      const port1 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, h * 0.72, d * 0.26), brightSteel);
      port1.position.set(w * 0.38, h * 0.48, -d * 0.22);
      const port2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, h * 0.68, d * 0.26), brightSteel);
      port2.position.set(w * 0.38, h * 0.46, d * 0.2);
      group.add(header, port1, port2);
      break;
    }

    case 'sbc_board': {
      // Jetson Orin Nano / Pi Zero matte board with finned heatsink + fan
      const boardMat = new THREE.MeshStandardMaterial({
        map: part.material === 'pcb_green' ? textures.pcbAlbedo : textures.pcbBlack,
        roughness: 0.46,
        metalness: 0.14,
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(w, Math.max(h * 0.12, 0.018), d), boardMat);
      board.position.y = Math.max(h * 0.06, 0.009);
      group.add(board);

      if (h > 0.18) {
        // Heatsink block with fins + recessed micro cooling fan
        const sinkH = h * 0.76;
        const sink = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, sinkH, d * 0.62), darkMetal);
        sink.position.set(-w * 0.12, sinkH / 2 + h * 0.12, 0);
        group.add(sink);
        for (let i = -3; i <= 3; i++) {
          const fin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, sinkH * 0.18, 0.016), brightSteel);
          fin.position.set(-w * 0.12, sinkH + h * 0.06, i * (d * 0.075));
          group.add(fin);
        }
        const fanRing = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.2, d * 0.2, 0.025, 16), rubberMat);
        fanRing.position.set(-w * 0.12, sinkH + h * 0.17, 0);
        group.add(fanRing);

        // Stacked USB & RJ45 ports
        for (const sz of [-d * 0.26, 0, d * 0.26]) {
          const port = new THREE.Mesh(new THREE.BoxGeometry(w * 0.2, h * 0.58, d * 0.2), brightSteel);
          port.position.set(w * 0.39, h * 0.4, sz);
          group.add(port);
        }
      } else {
        // Minimal Pi Zero 2W layout
        const soc = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, h * 0.38, d * 0.42), brightSteel);
        soc.position.set(0, h * 0.32, 0);
        const hdr = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, h * 0.35, 0.04), brassMat);
        hdr.position.set(0, h * 0.3, -d * 0.35);
        group.add(soc, hdr);
      }
      break;
    }

    case 'arduino_board': {
      const boardMat = new THREE.MeshStandardMaterial({
        map: textures.pcbBlue,
        roughness: 0.46,
        metalness: 0.14,
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.14, d), boardMat);
      board.position.y = h * 0.07;
      // Metallic USB-B port
      const usb = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, h * 0.76, d * 0.22), brightSteel);
      usb.position.set(-w * 0.39, h * 0.5, -d * 0.2);
      // Black DC barrel jack
      const barrel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.2, h * 0.68, d * 0.18), rubberMat);
      barrel.position.set(-w * 0.38, h * 0.46, d * 0.28);
      // Dual long black female header rows
      const hdrTop = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, h * 0.46, 0.036), rubberMat);
      hdrTop.position.set(w * 0.08, h * 0.36, -d * 0.42);
      const hdrBot = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, h * 0.46, 0.036), rubberMat);
      hdrBot.position.set(w * 0.08, h * 0.36, d * 0.42);
      // ATmega microcontroller IC
      const ic = new THREE.Mesh(new THREE.BoxGeometry(w * 0.4, h * 0.24, d * 0.18), darkMetal);
      ic.position.set(w * 0.14, h * 0.24, d * 0.1);
      // Red reset button
      const rst = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 0.03, 12),
        new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4 }),
      );
      rst.position.set(-w * 0.42, h * 0.28, -d * 0.4);
      group.add(board, usb, barrel, hdrTop, hdrBot, ic, rst);
      break;
    }

    case 'esp32_board': {
      const boardMat = new THREE.MeshStandardMaterial({
        map: part.material === 'pcb_green' ? textures.pcbBlue : textures.pcbBlack,
        roughness: 0.48,
        metalness: 0.14,
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.16, d), boardMat);
      board.position.y = h * 0.08;
      // Stainless steel RF shield can (iconic ESP32-WROOM look)
      const shield = new THREE.Mesh(new THREE.BoxGeometry(w * 0.36, h * 0.34, d * 0.62), brightSteel);
      shield.position.set(w * 0.06, h * 0.33, 0);
      // USB-C / micro-USB port
      const usb = new THREE.Mesh(new THREE.BoxGeometry(w * 0.14, h * 0.34, d * 0.28), brightSteel);
      usb.position.set(-w * 0.44, h * 0.32, 0);
      // Dual gold pin header rows
      for (const sz of [-d * 0.42, d * 0.42]) {
        const pins = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, h * 0.38, 0.026), brassMat);
        pins.position.set(0, h * 0.3, sz);
        group.add(pins);
      }
      group.add(board, shield, usb);
      break;
    }

    case 'motor_driver': {
      const boardMat = new THREE.MeshStandardMaterial({
        map: textures.pcbRed,
        roughness: 0.48,
        metalness: 0.12,
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(w, Math.max(h * 0.15, 0.02), d), boardMat);
      board.position.y = Math.max(h * 0.075, 0.01);
      const sink = new THREE.Mesh(new THREE.BoxGeometry(w * 0.45, h * 0.78, d * 0.38), brightSteel);
      sink.position.set(0, h * 0.5, 0);
      group.add(board, sink);
      for (const sz of [-d * 0.36, d * 0.36]) {
        const term = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.52, h * 0.44, d * 0.18),
          new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.48, metalness: 0.08 }),
        );
        term.position.set(0, h * 0.36, sz);
        group.add(term);
      }
      break;
    }

    case 'relay_module': {
      const board = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.12, d), new THREE.MeshStandardMaterial({ map: textures.pcbAlbedo, roughness: 0.48 }));
      board.position.y = h * 0.06;
      group.add(board);

      const relayCount = w > 0.6 ? 4 : 2;
      const relayMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.38, metalness: 0.06 });
      const termMat = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.5, metalness: 0.05 });
      for (let i = 0; i < relayCount; i++) {
        const x = -w * 0.36 + (i / Math.max(1, relayCount - 1)) * (w * 0.72);
        const cube = new THREE.Mesh(new THREE.BoxGeometry(w / (relayCount + 0.6), h * 0.82, d * 0.36), relayMat);
        cube.position.set(x, h * 0.5, -d * 0.08);
        const term = new THREE.Mesh(new THREE.BoxGeometry(w / (relayCount + 0.5), h * 0.48, d * 0.18), termMat);
        term.position.set(x, h * 0.34, d * 0.36);
        group.add(cube, term);
      }
      break;
    }

    case 'buck_converter': {
      const board = new THREE.Mesh(new THREE.BoxGeometry(w, Math.max(h * 0.15, 0.018), d), primaryMat);
      board.position.y = Math.max(h * 0.075, 0.009);
      // Twin aluminum electrolytic capacitor cans
      for (const sx of [-w * 0.3, w * 0.3]) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.16, d * 0.16, h * 0.72, 14), brightSteel);
        cap.position.set(sx, h * 0.48, -d * 0.1);
        group.add(cap);
      }
      // Shielded inductor coil
      const ind = new THREE.Mesh(new THREE.BoxGeometry(w * 0.24, h * 0.6, d * 0.42), darkMetal);
      ind.position.set(0, h * 0.42, 0.02);
      // Iconic blue multi-turn trim pot with brass screw
      const pot = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.18, h * 0.56, d * 0.18),
        new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.4 }),
      );
      pot.position.set(-w * 0.08, h * 0.42, d * 0.3);
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.025, 8), brassMat);
      screw.position.set(-w * 0.08, h * 0.72, d * 0.3);
      group.add(board, ind, pot, screw);
      break;
    }

    case 'lipo_battery': {
      const packShape = makeRoundedRectShape(w, d, Math.min(w, d) * 0.14);
      const packGeo = new THREE.ExtrudeGeometry(packShape, {
        depth: h * 0.88,
        bevelEnabled: true,
        bevelSize: 0.018,
        bevelThickness: 0.018,
        bevelSegments: 2,
      });
      packGeo.rotateX(-Math.PI / 2);
      const pack = new THREE.Mesh(packGeo, primaryMat);
      pack.position.y = 0.018;
      group.add(pack);
      for (const sx of [-w * 0.25, w * 0.25]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.075, h * 1.04, d * 1.04), rubberMat);
        strap.position.set(sx, h * 0.5, 0);
        group.add(strap);
      }
      const xt60 = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, h * 0.48, 0.12),
        new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.42, metalness: 0.08 }),
      );
      xt60.position.set(w / 2 + 0.07, h * 0.5, 0);
      group.add(xt60);
      break;
    }

    case 'battery_18650_pack': {
      // Cylindrical 18650 Li-ion cells shrink-wrapped side-by-side
      const cellCount = Math.max(2, Math.min(6, Math.round(d / 0.18)));
      const cellR = d / (cellCount * 2);
      const cellGeo = new THREE.CylinderGeometry(cellR * 0.96, cellR * 0.96, w * 0.9, 16);
      cellGeo.rotateZ(Math.PI / 2);
      for (let i = 0; i < cellCount; i++) {
        const z = -d / 2 + cellR + i * cellR * 2;
        const cell = new THREE.Mesh(cellGeo, primaryMat);
        cell.position.set(0, cellR, z);
        group.add(cell);
        if (h > cellR * 2.5) {
          const cellTop = new THREE.Mesh(cellGeo, primaryMat);
          cellTop.position.set(0, cellR * 3, z);
          group.add(cellTop);
        }
      }
      // Dark end insulation holders
      for (const sx of [-w * 0.46, w * 0.46]) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, d * 1.02), rubberMat);
        cap.position.set(sx, h / 2, 0);
        group.add(cap);
      }
      // XT60 output connector
      const xt60 = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.1, 0.12),
        new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.4 }),
      );
      xt60.position.set(w / 2 + 0.06, h * 0.4, 0);
      group.add(xt60);
      break;
    }

    case 'oled_display': {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), primaryMat);
      stand.position.y = h / 2;
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.84, h * 0.72),
        new THREE.MeshStandardMaterial({
          map: textures.oledScreen,
          emissiveMap: textures.oledScreen,
          emissive: new THREE.Color('#ffffff'),
          emissiveIntensity: 0.55,
          roughness: 0.2,
          metalness: 0.05,
        }),
      );
      screen.position.set(0, h * 0.5, d / 2 + 0.008);
      group.add(stand, screen);
      break;
    }

    case 'character_lcd': {
      const pcb = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.18, d), primaryMat);
      pcb.position.y = h * 0.09;
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, h * 0.65, d * 0.74), darkMetal);
      bezel.position.y = h * 0.48;
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.8, d * 0.56),
        new THREE.MeshStandardMaterial({
          map: textures.lcdScreen,
          emissiveMap: textures.lcdScreen,
          emissive: new THREE.Color('#a3e635'),
          emissiveIntensity: 0.25,
          roughness: 0.25,
        }),
      );
      screen.rotation.x = -Math.PI / 2;
      screen.position.y = h * 0.82;
      group.add(pcb, bezel, screen);
      break;
    }

    case 'cooling_fan': {
      // Square chamfered housing frame
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), primaryMat);
      frame.position.y = h / 2;
      group.add(frame);
      // Dark circular recess representing airflow shroud
      const shroud = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.min(w, h) * 0.43, Math.min(w, h) * 0.43, d * 1.04, 24),
        rubberMat,
      );
      shroud.rotation.x = Math.PI / 2;
      shroud.position.y = h / 2;
      group.add(shroud);
      // Center rotor hub + 7 angled blades
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.min(w, h) * 0.16, Math.min(w, h) * 0.16, d * 1.08, 16),
        accentOrange,
      );
      hub.rotation.x = Math.PI / 2;
      hub.position.y = h / 2;
      group.add(hub);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(Math.min(w, h) * 0.26, 0.04, d * 0.22), darkMetal);
        blade.position.set(
          Math.cos(a) * Math.min(w, h) * 0.26,
          h / 2 + Math.sin(a) * Math.min(w, h) * 0.26,
          0,
        );
        blade.rotation.z = a + 0.45;
        blade.rotation.x = 0.5;
        group.add(blade);
      }
      break;
    }

    case 'estop_button': {
      // Industrial contact block below panel
      const block = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, h * 0.44, d * 0.72), darkMetal);
      block.position.y = h * 0.22;
      // Iconic bright yellow warning collar
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(w * 0.5, w * 0.52, h * 0.18, 20),
        new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.35 }),
      );
      collar.position.y = h * 0.52;
      // Shaft stem
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.22, w * 0.22, h * 0.22, 16), brightSteel);
      stem.position.y = h * 0.68;
      // Bright red mushroom dome plunger
      const redMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.28, metalness: 0.08 });
      const cap = new THREE.Mesh(new THREE.SphereGeometry(w * 0.48, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), redMat);
      cap.scale.y = 0.62;
      cap.position.y = h * 0.78;
      group.add(block, collar, stem, cap);
      break;
    }

    case 'solar_panel': {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), primaryMat);
      frame.position.y = h / 2;
      const cellPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.92, d * 0.9),
        new THREE.MeshPhysicalMaterial({
          map: textures.solarCell,
          roughness: 0.16,
          metalness: 0.2,
          clearcoat: 0.9,
        }),
      );
      cellPlane.rotation.x = -Math.PI / 2;
      cellPlane.position.y = h + 0.004;
      group.add(frame, cellPlane);
      break;
    }

    case 'antenna_module': {
      // Gold knurled SMA hex nut base
      const sma = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, h * 0.1, 6), brassMat);
      sma.position.y = h * 0.05;
      // Hinged base boot
      const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.05, h * 0.12, 14), rubberMat);
      boot.position.y = h * 0.16;
      // Tapered rubber dipole whip
      const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.055, h * 0.74, 14), rubberMat);
      whip.position.y = h * 0.58;
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 10), rubberMat);
      tip.position.y = h * 0.96;
      group.add(sma, boot, whip, tip);
      break;
    }

    default: {
      const fallback = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), primaryMat);
      fallback.position.y = h / 2;
      group.add(fallback);
    }
  }

  groundGroupBottomCenter(group);
  addShadowFlags(group, isSoftwareGl);

  group.position.set(part.position[0], part.position[1], part.position[2]);
  group.rotation.set(
    THREE.MathUtils.degToRad(part.rotation[0]),
    THREE.MathUtils.degToRad(part.rotation[1]),
    THREE.MathUtils.degToRad(part.rotation[2]),
  );
  group.scale.set(part.scale[0], part.scale[1], part.scale[2]);
  group.visible = part.visible !== false;

  return group;
}

export function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m) m.dispose();
      }
    }
  });
}
