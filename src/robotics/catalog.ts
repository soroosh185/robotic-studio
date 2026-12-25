import { PART_CATALOG } from './catalogData';
import type {
  BomRow,
  CatalogItem,
  CustomBomEntry,
  EngineeringSummary,
  MaterialId,
  MaterialSpec,
  PartCategory,
  PartType,
  RobotPart,
  RobotProject,
} from './types';

export { PART_CATALOG };

export const SCENE_UNIT_TO_MM = 100;

export const CATEGORY_LABELS: Record<PartCategory, string> = {
  chassis: 'بدنه و شاسی',
  drive: 'حرکت و محرک',
  sensor: 'سنسور و اپتیک',
  electronics: 'الکترونیک و تغذیه',
  custom: 'وارداتی / سفارشی',
};

export const MATERIALS: Record<MaterialId, MaterialSpec> = {
  anodized_dark: {
    id: 'anodized_dark',
    label: 'آلومینیوم آنودایز تیره',
    color: '#252d3a',
    roughness: 0.34,
    metalness: 0.86,
  },
  brushed_aluminum: {
    id: 'brushed_aluminum',
    label: 'آلومینیوم برس‌خورده',
    color: '#b8c2ce',
    roughness: 0.24,
    metalness: 0.92,
  },
  carbon_fiber: {
    id: 'carbon_fiber',
    label: 'فیبر کربن مات',
    color: '#1b1f26',
    roughness: 0.42,
    metalness: 0.38,
    clearcoat: 0.35,
  },
  pla_orange: {
    id: 'pla_orange',
    label: 'پرینت PLA نارنجی',
    color: '#e86a24',
    roughness: 0.52,
    metalness: 0.05,
  },
  abs_slate: {
    id: 'abs_slate',
    label: 'پلاستیک ABS صنعتی',
    color: '#465162',
    roughness: 0.58,
    metalness: 0.06,
  },
  brass: {
    id: 'brass',
    label: 'برنج تراش‌خورده',
    color: '#c9a14a',
    roughness: 0.22,
    metalness: 0.94,
  },
  rubber: {
    id: 'rubber',
    label: 'لاستیک آج‌دار',
    color: '#1c1f24',
    roughness: 0.9,
    metalness: 0.02,
  },
  pcb_green: {
    id: 'pcb_green',
    label: 'برد PCB سبز',
    color: '#1b5e3c',
    roughness: 0.46,
    metalness: 0.14,
  },
  acrylic_glass: {
    id: 'acrylic_glass',
    label: 'طلق آکریلیک شفاف',
    color: '#93c5fd',
    roughness: 0.12,
    metalness: 0.05,
    clearcoat: 1.0,
    opacity: 0.42,
    transparent: true,
  },
  titanium: {
    id: 'titanium',
    label: 'تیتانیوم ساتین',
    color: '#8f99a8',
    roughness: 0.28,
    metalness: 0.94,
  },
};

export const MATERIAL_LIST: MaterialSpec[] = Object.values(MATERIALS);

/** First entry of each PartType serves as its canonical default (backwards compatible). */
export const CATALOG_BY_TYPE: Record<string, CatalogItem> = PART_CATALOG.reduce(
  (acc, item) => {
    if (!acc[item.type]) {
      acc[item.type] = item;
    }
    return acc;
  },
  {} as Record<string, CatalogItem>,
);

/** Lookup every individual real-world SKU preset by its unique ID. */
export const CATALOG_BY_ID: Record<string, CatalogItem> = PART_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<string, CatalogItem>,
);

/** Canonical unique procedural part archetypes (excluding imported_mesh). */
export const ARCHETYPE_CATALOG_LIST: CatalogItem[] = Object.values(CATALOG_BY_TYPE);

export const VALID_PART_TYPES = new Set<PartType>([
  ...PART_CATALOG.map((item) => item.type),
  'imported_mesh',
]);

export const VALID_MATERIALS = new Set<MaterialId>(MATERIAL_LIST.map((m) => m.id));

let idCounter = 0;

export function generateId(prefix = 'part'): string {
  idCounter += 1;
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now().toString(36)}-${idCounter}-${rand}`;
}

export function createPartFromCatalogItem(
  item: CatalogItem,
  overrides: Partial<RobotPart> = {},
): RobotPart {
  return {
    id: overrides.id ?? generateId('p'),
    name: overrides.name ?? item.label,
    type: item.type,
    category: item.category,
    position: overrides.position ?? [0, 0.25, 0],
    rotation: overrides.rotation ?? [0, 0, 0],
    scale: overrides.scale ?? [1, 1, 1],
    dimensionsMm: overrides.dimensionsMm ?? { ...item.defaultDimensionsMm },
    material: overrides.material ?? item.defaultMaterial,
    color: overrides.color ?? item.defaultColor,
    massG: overrides.massG ?? item.defaultMassG,
    unitPriceToman: overrides.unitPriceToman ?? item.defaultPriceToman,
    powerMa: overrides.powerMa ?? item.defaultPowerMa,
    notes:
      overrides.notes !== undefined
        ? overrides.notes
        : [item.modelCode, item.voltage, item.specs].filter(Boolean).join(' · '),
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    sku: overrides.sku ?? item.id,
    modelCode: overrides.modelCode ?? item.modelCode,
  };
}

export function createPartFromCatalog(
  type: Exclude<PartType, 'imported_mesh'>,
  overrides: Partial<RobotPart> = {},
): RobotPart {
  const item = CATALOG_BY_TYPE[type];
  return createPartFromCatalogItem(item, {
    ...overrides,
    notes: overrides.notes ?? '',
  });
}

export function computeEngineeringSummary(
  parts: RobotPart[],
  customBom: CustomBomEntry[] = [],
): EngineeringSummary {
  const massByCategory: Record<PartCategory, number> = {
    chassis: 0,
    drive: 0,
    sensor: 0,
    electronics: 0,
    custom: 0,
  };

  let totalMassG = 0;
  let totalPowerMa = 0;
  let estimatedCostToman = 0;
  let weightedX = 0;
  let weightedY = 0;
  let weightedZ = 0;
  let positionedMassG = 0;

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const part of parts) {
    const mass = Math.max(0, Number(part.massG) || 0);
    const price = Math.max(0, Number(part.unitPriceToman) || 0);
    const power = Math.max(0, Number(part.powerMa) || 0);

    // Totals always include all parts so KPI cards match the BOM table exactly
    totalMassG += mass;
    totalPowerMa += power;
    estimatedCostToman += price;
    massByCategory[part.category] = (massByCategory[part.category] || 0) + mass;

    if (part.visible === false) continue;

    const pxMm = part.position[0] * SCENE_UNIT_TO_MM;
    const pyMm = part.position[1] * SCENE_UNIT_TO_MM;
    const pzMm = part.position[2] * SCENE_UNIT_TO_MM;

    positionedMassG += mass;
    weightedX += pxMm * mass;
    weightedY += pyMm * mass;
    weightedZ += pzMm * mass;

    const catalogItem = (part.sku && CATALOG_BY_ID[part.sku]) || CATALOG_BY_TYPE[part.type];
    const baseW = part.dimensionsMm?.width ?? catalogItem?.defaultDimensionsMm.width ?? 60;
    const baseH = part.dimensionsMm?.height ?? catalogItem?.defaultDimensionsMm.height ?? 60;
    const baseD = part.dimensionsMm?.depth ?? catalogItem?.defaultDimensionsMm.depth ?? 60;

    const halfW = (baseW * Math.abs(part.scale[0] || 1)) / 2;
    const halfD = (baseD * Math.abs(part.scale[2] || 1)) / 2;
    const fullH = baseH * Math.abs(part.scale[1] || 1);

    minX = Math.min(minX, pxMm - halfW);
    maxX = Math.max(maxX, pxMm + halfW);
    minY = Math.min(minY, pyMm);
    maxY = Math.max(maxY, pyMm + fullH);
    minZ = Math.min(minZ, pzMm - halfD);
    maxZ = Math.max(maxZ, pzMm + halfD);
  }

  for (const entry of customBom) {
    const qty = Math.max(0, Math.round(Number(entry.quantity) || 0));
    const mass = Math.max(0, Number(entry.unitMassG) || 0) * qty;
    totalMassG += mass;
    totalPowerMa += Math.max(0, Number(entry.powerMa) || 0) * qty;
    estimatedCostToman += Math.max(0, Number(entry.unitPriceToman) || 0) * qty;
    massByCategory[entry.category] = (massByCategory[entry.category] || 0) + mass;
  }

  const hasParts = Number.isFinite(minX);
  const centerOfGravityMm: [number, number, number] =
    positionedMassG > 0 && hasParts
      ? [
          Math.round((weightedX / positionedMassG) * 10) / 10,
          Math.round((weightedY / positionedMassG) * 10) / 10,
          Math.round((weightedZ / positionedMassG) * 10) / 10,
        ]
      : [0, 0, 0];

  return {
    partCount: parts.length,
    totalMassG: Math.round(totalMassG),
    totalPowerMa: Math.round(totalPowerMa),
    estimatedCostToman: Math.round(estimatedCostToman),
    centerOfGravityMm,
    boundsMm: hasParts
      ? {
          width: Math.round(maxX - minX),
          height: Math.round(maxY - minY),
          depth: Math.round(maxZ - minZ),
          min: [Math.round(minX), Math.round(minY), Math.round(minZ)],
          max: [Math.round(maxX), Math.round(maxY), Math.round(maxZ)],
        }
      : { width: 0, height: 0, depth: 0, min: [0, 0, 0], max: [0, 0, 0] },
    massByCategory,
  };
}

export function buildBomRows(
  parts: RobotPart[],
  customBom: CustomBomEntry[] = [],
): BomRow[] {
  const grouped = new Map<string, BomRow>();

  for (const part of parts) {
    const mass = Math.max(0, Number(part.massG) || 0);
    const price = Math.max(0, Number(part.unitPriceToman) || 0);
    const power = Math.max(0, Number(part.powerMa) || 0);
    const key =
      part.type === 'imported_mesh'
        ? `imported:${part.id}`
        : `type:${part.sku || part.type}|${part.material}|${Math.round(mass)}|${Math.round(price)}|${Math.round(power)}`;
    const skuItem = part.sku ? CATALOG_BY_ID[part.sku] : undefined;
    const baseLabel =
      part.type === 'imported_mesh'
        ? part.name || part.importedFileName || 'مدل وارداتی'
        : skuItem?.label || CATALOG_BY_TYPE[part.type]?.label || part.name;
    const label =
      part.type === 'imported_mesh'
        ? baseLabel
        : part.name &&
            part.name !== baseLabel &&
            parts.some(
              (other) =>
                other.type === part.type &&
                (other.massG !== part.massG ||
                  other.material !== part.material ||
                  other.sku !== part.sku ||
                  other.powerMa !== part.powerMa ||
                  other.unitPriceToman !== part.unitPriceToman),
            )
          ? part.name
          : baseLabel;
    const existing = grouped.get(key);

    if (existing) {
      existing.quantity += 1;
      existing.totalMassG += mass;
      existing.totalPriceToman += price;
      existing.totalPowerMa += power;
    } else {
      grouped.set(key, {
        key,
        type: part.type,
        label,
        category: part.category,
        quantity: 1,
        unitMassG: mass,
        totalMassG: mass,
        unitPriceToman: price,
        totalPriceToman: price,
        unitPowerMa: power,
        totalPowerMa: power,
        notes: part.notes || '',
      });
    }
  }

  const rows = Array.from(grouped.values());

  for (const entry of customBom) {
    const qty = Math.max(1, Math.round(Number(entry.quantity) || 1));
    rows.push({
      key: `custom:${entry.id}`,
      type: 'custom_bom',
      label: entry.label,
      category: entry.category,
      quantity: qty,
      unitMassG: entry.unitMassG,
      totalMassG: entry.unitMassG * qty,
      unitPriceToman: entry.unitPriceToman,
      totalPriceToman: entry.unitPriceToman * qty,
      unitPowerMa: entry.powerMa,
      totalPowerMa: entry.powerMa * qty,
      notes: entry.notes,
      isCustom: true,
      customId: entry.id,
    });
  }

  return rows;
}

export function buildBomCsv(rows: BomRow[], projectName: string): string {
  const header = [
    'نام قطعه',
    'دسته',
    'تعداد',
    'وزن واحد (گرم)',
    'وزن کل (گرم)',
    'جریان واحد (mA)',
    'قیمت واحد (تومان)',
    'قیمت کل (تومان)',
    'توضیحات',
  ];

  const escapeCsv = (val: string | number) => {
    let str = String(val ?? '');
    if (typeof val === 'string' && /^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const safeProjectName = String(projectName ?? '').replace(/[\r\n]+/g, ' ').trim();
  const lines = [
    `# ${safeProjectName}`,
    header.map(escapeCsv).join(','),
    ...rows.map((r) =>
      [
        r.label,
        CATEGORY_LABELS[r.category] || r.category,
        r.quantity,
        r.unitMassG,
        r.totalMassG,
        r.unitPowerMa,
        r.unitPriceToman,
        r.totalPriceToman,
        r.notes || '',
      ]
        .map(escapeCsv)
        .join(','),
    ),
  ];

  return '\uFEFF' + lines.join('\r\n');
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('fa-IR').format(Math.round(n));
}

export function getProjectMetrics(project: Pick<RobotProject, 'parts' | 'customBom'>) {
  return computeEngineeringSummary(project.parts, project.customBom);
}
