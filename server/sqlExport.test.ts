import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMysqlDump, escapeSqlString } from './sqlExport';
import { createDefaultProject } from '../src/robotics/templates';

test('escapeSqlString neutralizes quotes, backslashes, control chars, and newlines', () => {
  assert.equal(
    escapeSqlString(`O'Brien\\"test\t\b\x1a\0\r\nline`),
    `O\\'Brien\\\\\\"test\\t\\b\\Z\\r\\nline`,
  );
});

test('buildMysqlDump outputs utf8mb4 schema and project insert statements', () => {
  const project = createDefaultProject();
  const sql = buildMysqlDump([project], 'razi_robotic_studio');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS `robot_projects`/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS `robot_bom_items`/);
  assert.match(sql, /INSERT INTO `robot_projects`/);
  assert.match(sql, /utf8mb4_unicode_ci/);
});

test('buildMysqlDump generates unique VARCHAR(64) BOM IDs even for 64-char project IDs', () => {
  const project = createDefaultProject();
  project.id = 'a'.repeat(64);
  const sql = buildMysqlDump([project], 'razi_robotic_studio');
  const bomIds = Array.from(
    sql.matchAll(/INSERT INTO `robot_bom_items` \([^)]+\) VALUES \('([^']+)'/g),
  ).map((m) => m[1]);
  assert.equal(bomIds.length > 2, true);
  assert.equal(new Set(bomIds).size, bomIds.length);
  for (const id of bomIds) {
    assert.equal(id.length <= 64, true, `BOM id exceeds 64 chars: ${id}`);
  }
});

test('buildMysqlDump skips invalid project IDs and sanitizes injected numeric fields', () => {
  const badIdProject = createDefaultProject();
  badIdProject.id = "bad'; DROP TABLE robot_projects; --";

  const injectedNumProject = createDefaultProject();
  injectedNumProject.id = 'safe-proj';
  injectedNumProject.parts[0].massG = '99); DROP TABLE robot_projects; --' as unknown as number;
  injectedNumProject.customBom = [
    {
      id: 'cb1',
      label: 'Test',
      category: 'custom',
      quantity: Number.NaN,
      unitMassG: -5,
      unitPriceToman: Number.POSITIVE_INFINITY,
      powerMa: '10; DELETE' as unknown as number,
    },
  ];

  const sql = buildMysqlDump([badIdProject, injectedNumProject], 'razi_robotic_studio');
  assert.doesNotMatch(sql, /bad'; DROP TABLE/);
  assert.match(sql, /'safe-proj'/);
  // First BOM item (chassis with injected massG) must emit numeric 0, not raw payload
  assert.match(sql, /'safe-proj-b-1', 'safe-proj', 'chassis_plate', '[^']+', 1, 0, 480000, 0, ''/);
  // Custom BOM item with NaN / negative / Infinity / string injection must emit numeric 0s
  assert.match(sql, /'safe-proj-b-13', 'safe-proj', 'custom_bom', 'Test', 1, 0, 0, 0, ''/);
});


