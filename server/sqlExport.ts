import type { RobotProject } from '../src/robotics/types';
import { buildBomRows, computeEngineeringSummary } from '../src/robotics/catalog';
import { safeSqlNumber, sanitizeId } from './security.ts';

export function escapeSqlString(value: string): string {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(/\x08/g, '\\b')
    .replace(/\x1a/g, '\\Z')
    .replace(/\0/g, '');
}

export function buildMysqlDump(projects: RobotProject[], databaseName = 'razi_robotic_studio'): string {
  const safeDb = databaseName.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 64) || 'razi_robotic_studio';
  const lines: string[] = [
    `-- Razi Robotic Studio — MySQL Export`,
    `-- Target URL: https://razirobotic.ir/ert`,
    `-- Generated at: ${new Date().toISOString()}`,
    `SET NAMES utf8mb4;`,
    `CREATE DATABASE IF NOT EXISTS \`${safeDb}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`,
    `USE \`${safeDb}\`;`,
    ``,
    `CREATE TABLE IF NOT EXISTS \`robot_projects\` (`,
    `  \`id\` VARCHAR(64) NOT NULL,`,
    `  \`name\` VARCHAR(160) NOT NULL,`,
    `  \`description\` TEXT NULL,`,
    `  \`category\` VARCHAR(64) NOT NULL DEFAULT 'custom',`,
    `  \`scene_data\` LONGTEXT NOT NULL,`,
    `  \`part_count\` INT UNSIGNED NOT NULL DEFAULT 0,`,
    `  \`total_mass_g\` DOUBLE NOT NULL DEFAULT 0,`,
    `  \`estimated_cost_toman\` BIGINT UNSIGNED NOT NULL DEFAULT 0,`,
    `  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,`,
    `  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,`,
    `  PRIMARY KEY (\`id\`)`,
    `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    ``,
    `CREATE TABLE IF NOT EXISTS \`robot_bom_items\` (`,
    `  \`id\` VARCHAR(64) NOT NULL,`,
    `  \`project_id\` VARCHAR(64) NOT NULL,`,
    `  \`part_type\` VARCHAR(64) NOT NULL,`,
    `  \`label\` VARCHAR(160) NOT NULL,`,
    `  \`quantity\` INT UNSIGNED NOT NULL DEFAULT 1,`,
    `  \`unit_mass_g\` DOUBLE NOT NULL DEFAULT 0,`,
    `  \`unit_price_toman\` BIGINT UNSIGNED NOT NULL DEFAULT 0,`,
    `  \`power_ma\` DOUBLE NOT NULL DEFAULT 0,`,
    `  \`notes\` VARCHAR(255) NULL,`,
    `  PRIMARY KEY (\`id\`),`,
    `  CONSTRAINT \`fk_bom_project\` FOREIGN KEY (\`project_id\`) REFERENCES \`robot_projects\` (\`id\`) ON DELETE CASCADE`,
    `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    ``,
  ];

  for (const project of projects) {
    const safeProjectId = sanitizeId(project.id);
    if (!safeProjectId) continue;

    const metrics = computeEngineeringSummary(project.parts, project.customBom);
    const sceneJson = JSON.stringify({ parts: project.parts, customBom: project.customBom });

    lines.push(
      `INSERT INTO \`robot_projects\` (\`id\`, \`name\`, \`description\`, \`category\`, \`scene_data\`, \`part_count\`, \`total_mass_g\`, \`estimated_cost_toman\`) VALUES ('${escapeSqlString(safeProjectId)}', '${escapeSqlString(project.name)}', '${escapeSqlString(project.description || '')}', '${escapeSqlString(project.category || 'custom')}', '${escapeSqlString(sceneJson)}', ${safeSqlNumber(metrics.partCount, true)}, ${safeSqlNumber(metrics.totalMassG)}, ${safeSqlNumber(metrics.estimatedCostToman, true)}) ON DUPLICATE KEY UPDATE \`name\`=VALUES(\`name\`), \`description\`=VALUES(\`description\`), \`category\`=VALUES(\`category\`), \`scene_data\`=VALUES(\`scene_data\`), \`part_count\`=VALUES(\`part_count\`), \`total_mass_g\`=VALUES(\`total_mass_g\`), \`estimated_cost_toman\`=VALUES(\`estimated_cost_toman\`);`,
    );

    const bomRows = buildBomRows(project.parts, project.customBom);
    lines.push(`DELETE FROM \`robot_bom_items\` WHERE \`project_id\` = '${escapeSqlString(safeProjectId)}';`);
    bomRows.forEach((row, index) => {
      const bomId = `${safeProjectId.slice(0, 56)}-b-${index + 1}`;
      lines.push(
        `INSERT INTO \`robot_bom_items\` (\`id\`, \`project_id\`, \`part_type\`, \`label\`, \`quantity\`, \`unit_mass_g\`, \`unit_price_toman\`, \`power_ma\`, \`notes\`) VALUES ('${escapeSqlString(bomId)}', '${escapeSqlString(safeProjectId)}', '${escapeSqlString(row.type)}', '${escapeSqlString(row.label)}', ${safeSqlNumber(row.quantity, true)}, ${safeSqlNumber(row.unitMassG)}, ${safeSqlNumber(row.unitPriceToman, true)}, ${safeSqlNumber(row.unitPowerMa)}, '${escapeSqlString(row.notes || '')}');`,
      );
    });
    lines.push('');
  }

  return lines.join('\n');
}
