import {
  ARCHETYPE_CATALOG_LIST,
  CATALOG_BY_TYPE,
  generateId,
  MATERIAL_LIST,
  VALID_MATERIALS,
  VALID_PART_TYPES,
} from './catalog';
import type {
  MaterialId,
  ParsedBlueprintResult,
  PartType,
  RobotPart,
  RobotProject,
} from './types';

export interface AiPromptOptions {
  userIdea: string;
  mode: 'replace' | 'merge';
  complexity: 'simple' | 'balanced' | 'detailed';
  scaleCm: number;
}

export const AI_QUICK_IDEAS = [
  'ربات انباردار AGV چهارچرخ با اسکنر لایدار، سنسورهای فاصله و صفحه حمل بار بزرگ',
  'ربات آتش‌نشان مقاوم با شاسی فلزی تقویت‌شده، دوربین دید حرارتی جلو و بازوی کوچک',
  'ربات کشاورزی هوشمند برای حرکت بین ردیف‌ها با دوربین استریو و پک باتری بزرگ',
  'بازوی رباتیک صنعتی ۶ محوره با پایه سنگین و گریپر دو‌انگشتی',
  'پهپاد نقشه‌برداری سنگین با فریم فیبر کربن و دوربین استریو زیر بدنه',
];

export function buildAiPrompt(options: AiPromptOptions): string {
  const partListLines = ARCHETYPE_CATALOG_LIST.map(
    (p) =>
      `  - "${p.type}": ${p.label} (ابعاد پیش‌فرض: ${p.defaultDimensionsMm.width}×${p.defaultDimensionsMm.height}×${p.defaultDimensionsMm.depth} mm، جرم: ${p.defaultMassG}g)`,
  ).join('\n');

  const materialKeys = MATERIAL_LIST.map((m) => `"${m.id}" (${m.label})`).join(', ');
  const complexityNote =
    options.complexity === 'simple'
      ? 'تعداد قطعات: ۶ تا ۱۰ قطعه اصلی و تمیز.'
      : options.complexity === 'detailed'
        ? 'تعداد قطعات: ۱۶ تا ۲۸ قطعه با جزئیات کامل (اسپیسرها، موتورها، درایورها، سنسورها و نمایشگر).'
        : 'تعداد قطعات: ۱۰ تا ۱۸ قطعه متعادل و کاملاً کاربردی.';

  const modeNote =
    options.mode === 'merge'
      ? 'فقط مجموعه قطعات اضافه/ماژول جدیدی که روی ربات فعلی نصب می‌شود را خروجی بده.'
      : 'یک ربات کامل و مستقل با تمام قطعات اصلی بدنه، حرکت، تغذیه و سنسورها طراحی کن.';

  return `تو یک مهندس طراح مکانیک و رباتیک حرفه‌ای هستی. می‌خواهم بر اساس توضیح زیر، طرح کامل سه‌بعدی یک ربات را **فقط و فقط به صورت JSON معتبر** برای نرم‌افزار «استودیوی طراحی رباتیک رازی» خروجی بدهی.

توضیح ربات مورد نظر:
"${options.userIdea.trim() || 'یک ربات چهارچرخ خودران کاوشگر با لایدار و دوربین'}"

محدودیت‌های مهندسی و ابعاد:
- ${modeNote}
- ${complexityNote}
- مقیاس حدودی بدنه: حدود ${options.scaleCm} سانتی‌متر.
- سیستم مختصات: راست‌دست، محور Y رو به بالا (زمین روی Y = 0). **هر واحد صحنه معادل 100 میلی‌متر (10 سانتی‌متر) است**.
- نقطه اتکای هر قطعه کف آن قطعه (bottom-center) است؛ مثلاً چرخ‌های روی زمین باید position[1] = 0 داشته باشند.
- چیدمان قطعات باید کاملاً متقارن، واقعی، بدون شناور بودن و بدون تداخل نامعقول باشد.

فقط از مقادیر زیر برای فیلد "type" استفاده کن:
${partListLines}

فقط از مقادیر زیر برای فیلد "material" استفاده کن:
  ${materialKeys}

ساختار دقیق JSON خروجی (هیچ متن اضافه‌ای بیرون از بلوک JSON ننویس):
\`\`\`json
{
  "name": "نام فارسی ربات",
  "description": "توضیح کوتاه فنی به فارسی",
  "category": "rover",
  "parts": [
    {
      "name": "شاسی اصلی",
      "type": "chassis_plate",
      "position": [0, 0.45, 0],
      "rotation": [0, 0, 0],
      "scale": [1, 1, 1],
      "dimensionsMm": { "width": 220, "height": 10, "depth": 320 },
      "material": "anodized_dark",
      "color": "#252d3a",
      "massG": 340,
      "unitPriceToman": 480000,
      "powerMa": 0,
      "notes": "توضیح کوتاه مونتاژ"
    }
  ]
}
\`\`\``;
}

/**
 * Extracts raw JSON from plain JSON text or markdown ```json ... ``` code fences.
 */
export function extractJsonString(rawInput: string): string {
  const trimmed = rawInput.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let candidate = trimmed;
  if (fenced && fenced[1]) {
    candidate = fenced[1].trim();
  } else {
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      candidate = trimmed.slice(firstBrace, lastBrace + 1);
    }
  }
  // Remove trailing commas commonly emitted by LLMs (strictly outside quoted strings)
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < candidate.length; i++) {
    const ch = candidate[i];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < candidate.length && /\s/.test(candidate[j])) j++;
      if (candidate[j] === '}' || candidate[j] === ']') {
        continue;
      }
    }
    out += ch;
  }
  return out;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(min, Math.min(max, value));
}

function toVec3(
  input: unknown,
  fallback: [number, number, number],
  min: number,
  max: number,
): [number, number, number] {
  if (!Array.isArray(input) || input.length < 3) return fallback;
  return [
    clamp(Number(input[0]), min, max),
    clamp(Number(input[1]), min, max),
    clamp(Number(input[2]), min, max),
  ];
}

function safeHexColor(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : undefined;
}

export function parseBlueprintJson(rawInput: string): ParsedBlueprintResult {
  const warnings: string[] = [];
  if (!rawInput || !rawInput.trim()) {
    return { ok: false, error: 'لطفاً ابتدا متن JSON تولیدشده توسط هوش مصنوعی را وارد کنید.', warnings, parts: [] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonString(rawInput));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'فرمت نامعتبر';
    return {
      ok: false,
      error: `ساختار JSON معتبر نیست: ${msg}`,
      warnings,
      parts: [],
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'ریشه JSON باید یک آبجکت باشد.', warnings, parts: [] };
  }

  const obj = parsed as Record<string, unknown>;
  const rawParts = Array.isArray(obj.parts)
    ? obj.parts
    : Array.isArray(parsed)
      ? (parsed as unknown[])
      : null;

  if (!rawParts || rawParts.length === 0) {
    return {
      ok: false,
      error: 'فیلد "parts" یافت نشد یا هیچ قطعه‌ای در JSON تعریف نشده است.',
      warnings,
      parts: [],
    };
  }

  const maxParts = 120;
  if (rawParts.length > maxParts) {
    warnings.push(`تعداد قطعات بیش از حد مجاز (${maxParts}) بود و فقط ${maxParts} قطعه اول وارد می‌شود.`);
  }

  const parts: RobotPart[] = [];
  for (let i = 0; i < Math.min(rawParts.length, maxParts); i++) {
    const item = rawParts[i];
    if (!item || typeof item !== 'object') {
      warnings.push(`قطعه شماره ${i + 1} ساختار آبجکت نداشت و نادیده گرفته شد.`);
      continue;
    }

    const r = item as Record<string, unknown>;
    let type = typeof r.type === 'string' ? (r.type.trim() as PartType) : 'chassis_plate';
    if (!VALID_PART_TYPES.has(type) || type === 'imported_mesh') {
      warnings.push(`نوع قطعه «${String(r.type)}» در کاتالوگ نبود و به صفحه شاسی/محفظه تبدیل شد.`);
      type = 'enclosure_box';
    }

    const catalogItem = CATALOG_BY_TYPE[type];
    let material = typeof r.material === 'string' ? (r.material.trim() as MaterialId) : catalogItem.defaultMaterial;
    if (!VALID_MATERIALS.has(material)) {
      material = catalogItem.defaultMaterial;
      warnings.push(`متریال «${String(r.material)}» ناشناخته بود و با مقدار پیش‌فرض جایگزین شد.`);
    }

    const dimObj =
      r.dimensionsMm && typeof r.dimensionsMm === 'object'
        ? (r.dimensionsMm as Record<string, unknown>)
        : undefined;

    const dimensionsMm = {
      width: clamp(Number(dimObj?.width ?? catalogItem.defaultDimensionsMm.width), 5, 2500),
      height: clamp(Number(dimObj?.height ?? catalogItem.defaultDimensionsMm.height), 2, 2500),
      depth: clamp(Number(dimObj?.depth ?? catalogItem.defaultDimensionsMm.depth), 5, 2500),
    };

    const name =
      typeof r.name === 'string' && r.name.trim()
        ? r.name.trim().slice(0, 80)
        : catalogItem.label;

    parts.push({
      id: generateId('ai'),
      name,
      type,
      category: catalogItem.category,
      position: toVec3(r.position, [0, 0, 0], -50, 50),
      rotation: toVec3(r.rotation, [0, 0, 0], -360, 360),
      scale: toVec3(r.scale, [1, 1, 1], 0.1, 20),
      dimensionsMm,
      material,
      color: safeHexColor(r.color) ?? catalogItem.defaultColor,
      massG: clamp(Number(r.massG ?? catalogItem.defaultMassG), 0, 500000),
      unitPriceToman: clamp(Number(r.unitPriceToman ?? catalogItem.defaultPriceToman), 0, 500_000_000),
      powerMa: clamp(Number(r.powerMa ?? catalogItem.defaultPowerMa), 0, 200000),
      notes: typeof r.notes === 'string' ? r.notes.trim().slice(0, 200) : '',
      sku: typeof r.sku === 'string' && r.sku.trim() ? r.sku.trim().slice(0, 80) : undefined,
      modelCode:
        typeof r.modelCode === 'string' && r.modelCode.trim()
          ? r.modelCode.trim().slice(0, 80)
          : undefined,
      visible: typeof r.visible === 'boolean' ? r.visible : true,
      locked: typeof r.locked === 'boolean' ? r.locked : false,
    });
  }

  if (parts.length === 0) {
    return { ok: false, error: 'هیچ قطعه معتبری در JSON یافت نشد.', warnings, parts: [] };
  }

  const customBom: RobotProject['customBom'] = [];
  if (Array.isArray(obj.customBom)) {
    for (const rawEntry of obj.customBom.slice(0, 100)) {
      if (!rawEntry || typeof rawEntry !== 'object') continue;
      const e = rawEntry as Record<string, unknown>;
      const label = typeof e.label === 'string' ? e.label.trim().slice(0, 120) : '';
      if (!label) continue;
      const cat = typeof e.category === 'string' && ['chassis', 'drive', 'sensor', 'electronics', 'custom'].includes(e.category)
        ? (e.category as RobotProject['customBom'][number]['category'])
        : 'custom';
      customBom.push({
        id: typeof e.id === 'string' && e.id.trim() ? e.id.trim().slice(0, 64) : generateId('bom'),
        label,
        category: cat,
        quantity: Math.max(1, Math.round(clamp(Number(e.quantity ?? 1), 1, 10000))),
        unitMassG: clamp(Number(e.unitMassG ?? 0), 0, 500000),
        unitPriceToman: clamp(Number(e.unitPriceToman ?? 0), 0, 500_000_000),
        powerMa: clamp(Number(e.powerMa ?? 0), 0, 200000),
        notes: typeof e.notes === 'string' ? e.notes.trim().slice(0, 200) : '',
      });
    }
  }

  return {
    ok: true,
    warnings,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 120) : undefined,
    description:
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim().slice(0, 500)
        : undefined,
    category:
      typeof obj.category === 'string' && obj.category.trim() ? obj.category.trim().slice(0, 40) : 'custom',
    parts,
    customBom: customBom.length > 0 ? customBom : undefined,
  };
}

export function serializeProjectBlueprint(project: RobotProject): string {
  return JSON.stringify(
    {
      name: project.name,
      description: project.description,
      category: project.category,
      customBom: project.customBom,
      parts: project.parts.map((p) => ({
        id: p.id,
        name: p.name,
        type: p.type,
        category: p.category,
        position: p.position.map((v) => Number(v.toFixed(3))),
        rotation: p.rotation.map((v) => Number(v.toFixed(1))),
        scale: p.scale.map((v) => Number(v.toFixed(3))),
        dimensionsMm: p.dimensionsMm,
        material: p.material,
        color: p.color,
        massG: p.massG,
        unitPriceToman: p.unitPriceToman,
        powerMa: p.powerMa,
        notes: p.notes || '',
        ...(p.sku ? { sku: p.sku } : {}),
        ...(p.modelCode ? { modelCode: p.modelCode } : {}),
        visible: p.visible !== false,
        locked: Boolean(p.locked),
      })),
    },
    null,
    2,
  );
}
