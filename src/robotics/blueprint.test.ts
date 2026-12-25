import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAiPrompt,
  extractJsonString,
  parseBlueprintJson,
} from './blueprint';
import {
  buildBomRows,
  computeEngineeringSummary,
  createPartFromCatalog,
} from './catalog';

test('extractJsonString strips markdown fences cleanly', () => {
  const input = 'این هم طرح شما:\n```json\n{"name":"تست","parts":[]}\n```\nموفق باشید!';
  assert.equal(extractJsonString(input), '{"name":"تست","parts":[]}');
});

test('parseBlueprintJson parses valid fenced robot blueprint', () => {
  const fenced = `\`\`\`json
  {
    "name": "ربات تست",
    "description": "نمونه چهارچرخ",
    "category": "rover",
    "parts": [
      { "name": "شاسی", "type": "chassis_plate", "position": [0, 0.45, 0], "material": "carbon_fiber", "massG": 250 },
      { "name": "چرخ", "type": "wheel_assembly", "position": [1.2, 0, 0], "material": "rubber", "massG": 100 }
    ]
  }
  \`\`\``;
  const result = parseBlueprintJson(fenced);
  assert.equal(result.ok, true);
  assert.equal(result.name, 'ربات تست');
  assert.equal(result.parts.length, 2);
  assert.equal(result.parts[0].material, 'carbon_fiber');
  assert.equal(result.warnings.length, 0);
});

test('parseBlueprintJson warns on unknown partType and falls back cleanly', () => {
  const raw = JSON.stringify({
    name: 'ربات ناشناخته',
    parts: [{ name: 'قطعه خاص', type: 'quantum_thruster', position: [0, 0, 0], material: 'unknown_mat' }],
  });
  const result = parseBlueprintJson(raw);
  assert.equal(result.ok, true);
  assert.equal(result.parts[0].type, 'enclosure_box');
  assert.equal(result.warnings.length >= 2, true);
});

test('parseBlueprintJson rejects empty or malformed input', () => {
  assert.equal(parseBlueprintJson('').ok, false);
  assert.equal(parseBlueprintJson('{broken json').ok, false);
  assert.equal(parseBlueprintJson('{"name":"empty","parts":[]}').ok, false);
});

test('buildAiPrompt includes catalog types and scale instructions', () => {
  const prompt = buildAiPrompt({
    userIdea: 'ربات انباردار',
    mode: 'replace',
    complexity: 'balanced',
    scaleCm: 45,
  });
  assert.match(prompt, /chassis_plate/);
  assert.match(prompt, /lidar_turret/);
  assert.match(prompt, /45 سانتی‌متر/);
});

test('computeEngineeringSummary calculates mass, center of gravity, and bounds', () => {
  const p1 = createPartFromCatalog('chassis_plate', { position: [0, 0, 0], massG: 100 });
  const p2 = createPartFromCatalog('chassis_plate', { position: [2, 0, 0], massG: 100 });
  const summary = computeEngineeringSummary([p1, p2], []);
  assert.equal(summary.partCount, 2);
  assert.equal(summary.totalMassG, 200);
  // Midpoint between x=0mm and x=200mm should be 100mm
  assert.equal(summary.centerOfGravityMm[0], 100);
});

test('buildBomRows groups identical part types and includes custom BOM entries', () => {
  const w1 = createPartFromCatalog('wheel_assembly', { unitPriceToman: 200000 });
  const w2 = createPartFromCatalog('wheel_assembly', { unitPriceToman: 200000 });
  const rows = buildBomRows(
    [w1, w2],
    [
      {
        id: 'c1',
        label: 'پیچ M3',
        category: 'chassis',
        quantity: 2,
        unitMassG: 10,
        unitPriceToman: 5000,
        powerMa: 0,
      },
    ],
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].quantity, 2);
  assert.equal(rows[0].totalPriceToman, 400000);
  assert.equal(rows[1].isCustom, true);
  assert.equal(rows[1].totalPriceToman, 10000);
});

test('extractJsonString strips trailing commas emitted by LLMs', () => {
  const input = '{"name":"تست","parts":[{"name":"شاسی","type":"chassis_plate","position":[0,0,0],},],}';
  const parsed = parseBlueprintJson(input);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.parts.length, 1);
});

test('parseBlueprintJson preserves customBom entries on project JSON re-import', () => {
  const raw = JSON.stringify({
    name: 'پروژه با BOM',
    parts: [{ name: 'شاسی', type: 'chassis_plate', position: [0, 0, 0], material: 'anodized_dark' }],
    customBom: [
      { id: 'bom-1', label: 'کابل XT60', category: 'electronics', quantity: 2, unitMassG: 15, unitPriceToman: 90000, powerMa: 0 },
    ],
  });
  const parsed = parseBlueprintJson(raw);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.customBom?.length, 1);
  assert.equal(parsed.customBom?.[0].label, 'کابل XT60');
});

test('buildBomRows keeps parts of same type separate when material or mass differs', () => {
  const lower = createPartFromCatalog('chassis_plate', { name: 'طبقه پایین', material: 'anodized_dark', massG: 360 });
  const upper = createPartFromCatalog('chassis_plate', { name: 'طبقه بالا', material: 'carbon_fiber', massG: 210 });
  const rows = buildBomRows([lower, upper], []);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].label, 'طبقه پایین');
  assert.equal(rows[0].unitMassG, 360);
  assert.equal(rows[1].label, 'طبقه بالا');
  assert.equal(rows[1].unitMassG, 210);
});

test('expanded real-world catalog has 100+ unique SKUs with valid dimensions and distinct BOM grouping', async () => {
  const { ARCHETYPE_CATALOG_LIST, CATALOG_BY_ID, createPartFromCatalogItem, PART_CATALOG } = await import('./catalog');
  assert.equal(PART_CATALOG.length >= 100, true);
  assert.equal(ARCHETYPE_CATALOG_LIST.length >= 45, true);

  const seenIds = new Set<string>();
  for (const item of PART_CATALOG) {
    assert.equal(seenIds.has(item.id), false, `Duplicate SKU id: ${item.id}`);
    seenIds.add(item.id);
    assert.equal(item.defaultDimensionsMm.width > 0, true);
    assert.equal(item.defaultDimensionsMm.height > 0, true);
    assert.equal(item.defaultDimensionsMm.depth > 0, true);
    assert.equal(item.modelCode.length > 0, true);
    assert.equal(item.subcategory.length > 0, true);
  }

  const nema17 = CATALOG_BY_ID.nema17_42x40;
  const nema23 = CATALOG_BY_ID.nema23_57x56;
  assert.ok(nema17 && nema23);
  const p1 = createPartFromCatalogItem(nema17);
  const p2 = createPartFromCatalogItem(nema23);
  const rows = buildBomRows([p1, p2], []);
  assert.equal(rows.length, 2);
  assert.equal(p1.dimensionsMm?.width, 42);
  assert.equal(p2.dimensionsMm?.width, 57);
});

test('extractJsonString preserves commas followed by braces inside quoted strings', () => {
  const input = '{"name":"تست, } مهم","parts":[{"name":"قطعه [1, ]","type":"chassis_plate","position":[0,0,0],"notes":"a, } b",},]}';
  const parsed = parseBlueprintJson(input);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.name, 'تست, } مهم');
  assert.equal(parsed.parts[0].name, 'قطعه [1, ]');
  assert.equal(parsed.parts[0].notes, 'a, } b');
});

test('serializeProjectBlueprint and parseBlueprintJson round-trip sku, modelCode, visible, and locked', async () => {
  const { serializeProjectBlueprint } = await import('./blueprint');
  const { CATALOG_BY_ID, createPartFromCatalogItem } = await import('./catalog');
  const part = createPartFromCatalogItem(CATALOG_BY_ID.nema17_42x40, {
    visible: false,
    locked: true,
  });
  const json = serializeProjectBlueprint({
    id: 'p-roundtrip',
    name: 'تست ذخیره',
    description: '',
    category: 'rover',
    parts: [part],
    customBom: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  const parsed = parseBlueprintJson(json);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.parts[0].sku, 'nema17_42x40');
  assert.equal(parsed.parts[0].modelCode, part.modelCode);
  assert.equal(parsed.parts[0].visible, false);
  assert.equal(parsed.parts[0].locked, true);
});

test('computeEngineeringSummary keeps CoG unaffected by customBom and totals aligned with BOM for hidden parts', () => {
  const visible = createPartFromCatalog('chassis_plate', { position: [2, 0, 0], massG: 100, powerMa: 50, unitPriceToman: 1000 });
  const hidden = createPartFromCatalog('chassis_plate', { position: [-4, 0, 0], massG: 200, powerMa: 70, unitPriceToman: 2000, visible: false });
  const summary = computeEngineeringSummary([visible, hidden], [
    { id: 'cb1', label: 'پیچ‌ها', category: 'chassis', quantity: 10, unitMassG: 100, unitPriceToman: 500, powerMa: 0 },
  ]);
  // CoG uses only visible 3D parts (200mm on X), unaffected by customBom or hidden parts
  assert.equal(summary.centerOfGravityMm[0], 200);
  // Totals include hidden + customBom so KPI cards always match BOM table
  assert.equal(summary.partCount, 2);
  assert.equal(summary.totalMassG, 1300);
  assert.equal(summary.totalPowerMa, 120);
  assert.equal(summary.estimatedCostToman, 8000);
});

test('buildBomRows separates identical parts with different powerMa and uses distinct names', () => {
  const a = createPartFromCatalog('controller_pcb', { name: 'برد کم‌مصرف', powerMa: 150 });
  const b = createPartFromCatalog('controller_pcb', { name: 'برد پرمصرف', powerMa: 800 });
  const rows = buildBomRows([a, b], []);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].label, 'برد کم‌مصرف');
  assert.equal(rows[1].label, 'برد پرمصرف');
  assert.equal(rows[0].unitPowerMa, 150);
  assert.equal(rows[1].unitPowerMa, 800);
});

test('buildBomCsv strips header newlines and neutralizes formula injection prefixes', async () => {
  const { buildBomCsv } = await import('./catalog');
  const csv = buildBomCsv(
    [
      {
        key: 'k1',
        type: 'custom_bom',
        label: '=CMD|calc',
        category: 'custom',
        quantity: 1,
        unitMassG: 10,
        totalMassG: 10,
        unitPriceToman: 100,
        totalPriceToman: 100,
        unitPowerMa: 0,
        totalPowerMa: 0,
        notes: '+SUM(1,2)',
      },
    ],
    'ربات\r\nتزریق',
  );
  assert.match(csv, /^﻿# ربات تزریق\r\n/);
  assert.match(csv, /'=CMD\|calc/);
  assert.match(csv, /'\+SUM\(1,2\)/);
});

