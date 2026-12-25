import fs from 'node:fs/promises';
import path from 'node:path';
import mysql, { type Pool, type RowDataPacket } from 'mysql2/promise';
import type { ProjectSummary, RobotProject } from '../src/robotics/types';
import { buildBomRows, computeEngineeringSummary } from '../src/robotics/catalog';
import { createDefaultProject, ROBOT_TEMPLATES } from '../src/robotics/templates';
import { parseMysqlConfig, type MysqlConnectionConfig } from './dbConfig.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const FALLBACK_FILE = path.resolve(DATA_DIR, 'projects.json');
const AUTH_FILE = path.resolve(DATA_DIR, 'auth.json');
const ADMIN_HASH_KEY = 'admin_password_hash';

const RETRY_COOLDOWN_MS = 15_000;
const MAX_PROJECTS = 100;

let pool: Pool | null = null;
let mysqlSchemaReady = false;
let initPromise: Promise<void> | null = null;
let lastMysqlFailureAt = 0;

function getMysqlConfig(): MysqlConnectionConfig | null {
  return parseMysqlConfig(process.env);
}

export function getMysqlPool(): Pool | null {
  const config = getMysqlConfig();
  if (!config) return null;
  if (lastMysqlFailureAt && Date.now() - lastMysqlFailureAt < RETRY_COOLDOWN_MS) {
    return null;
  }
  if (!pool) {
    pool = mysql.createPool({
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      waitForConnections: true,
      connectionLimit: 8,
      connectTimeout: 5000,
      charset: 'utf8mb4',
      multipleStatements: false,
      ...(config.ssl ? { ssl: config.ssl } : {}),
    });
  }
  return pool;
}

async function ensureMysqlDatabaseExists(config: MysqlConnectionConfig): Promise<void> {
  let bootstrapConn: mysql.Connection | null = null;
  try {
    bootstrapConn = await mysql.createConnection({
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      connectTimeout: 5000,
      charset: 'utf8mb4',
      multipleStatements: false,
      ...(config.ssl ? { ssl: config.ssl } : {}),
    });
    await bootstrapConn.execute(
      `CREATE DATABASE IF NOT EXISTS \`${config.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } catch {
    // Shared hosting accounts often pre-create the database without CREATE DATABASE privilege.
    // Continue and connect directly to the configured database.
  } finally {
    if (bootstrapConn) {
      await bootstrapConn.end().catch(() => undefined);
    }
  }
}

async function writeProjectTransaction(db: Pool, project: RobotProject): Promise<RobotProject> {
  const now = new Date().toISOString();
  const normalized: RobotProject = {
    ...project,
    createdAt: project.createdAt || now,
    updatedAt: project.updatedAt || now,
  };
  const metrics = computeEngineeringSummary(normalized.parts, normalized.customBom);
  const sceneJson = JSON.stringify({
    parts: normalized.parts,
    customBom: normalized.customBom,
  });

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute(
      `INSERT INTO robot_projects (id, name, description, category, scene_data, part_count, total_mass_g, estimated_cost_toman)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         description = VALUES(description),
         category = VALUES(category),
         scene_data = VALUES(scene_data),
         part_count = VALUES(part_count),
         total_mass_g = VALUES(total_mass_g),
         estimated_cost_toman = VALUES(estimated_cost_toman)`,
      [
        normalized.id,
        normalized.name,
        normalized.description || '',
        normalized.category || 'custom',
        sceneJson,
        metrics.partCount,
        metrics.totalMassG,
        metrics.estimatedCostToman,
      ],
    );

    await conn.execute(`DELETE FROM robot_bom_items WHERE project_id = ?`, [normalized.id]);
    const bomRows = buildBomRows(normalized.parts, normalized.customBom);
    for (let i = 0; i < bomRows.length; i++) {
      const row = bomRows[i];
      const bomId = `${normalized.id.slice(0, 56)}-b-${i + 1}`;
      await conn.execute(
        `INSERT INTO robot_bom_items (id, project_id, part_type, label, quantity, unit_mass_g, unit_price_toman, power_ma, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          bomId,
          normalized.id,
          row.type,
          row.label,
          row.quantity,
          row.unitMassG,
          Math.round(row.unitPriceToman),
          row.unitPowerMa,
          (row.notes || '').slice(0, 255),
        ],
      );
    }

    await conn.commit();
    return normalized;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

async function readExistingLocalProjects(): Promise<RobotProject[] | null> {
  try {
    const raw = await fs.readFile(FALLBACK_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.slice(0, MAX_PROJECTS) as RobotProject[];
    }
  } catch {
    // No local projects file yet
  }
  return null;
}

async function migrateLocalDataToMysql(db: Pool): Promise<void> {
  // 1. Migrate claimed admin password hash once if present locally and missing in MySQL
  try {
    const authRaw = await fs.readFile(AUTH_FILE, 'utf8');
    const parsedAuth = JSON.parse(authRaw) as { passwordHash?: unknown };
    if (typeof parsedAuth.passwordHash === 'string' && parsedAuth.passwordHash.startsWith('scrypt:')) {
      await db.execute(
        `INSERT IGNORE INTO studio_settings (setting_key, setting_value) VALUES (?, ?)`,
        [ADMIN_HASH_KEY, parsedAuth.passwordHash],
      );
    }
  } catch {
    // No local auth file to migrate
  }

  // 2. Migrate local projects once when MySQL has no projects yet, or seed defaults
  const [countRows] = await db.execute<RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt FROM robot_projects`,
  );
  const existingCount = Number(countRows[0]?.cnt || 0);
  if (existingCount > 0) return;

  const localProjects = await readExistingLocalProjects();
  const initialProjects = localProjects && localProjects.length > 0 ? localProjects : seedProjects();
  for (const proj of initialProjects) {
    await writeProjectTransaction(db, proj);
  }
}

export async function ensureMysqlSchema(db: Pool): Promise<void> {
  if (mysqlSchemaReady) return;
  if (initPromise) {
    await initPromise;
    return;
  }

  initPromise = (async () => {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS robot_projects (
        id VARCHAR(64) NOT NULL,
        name VARCHAR(160) NOT NULL,
        description TEXT NULL,
        category VARCHAR(64) NOT NULL DEFAULT 'custom',
        scene_data LONGTEXT NOT NULL,
        part_count INT UNSIGNED NOT NULL DEFAULT 0,
        total_mass_g DOUBLE NOT NULL DEFAULT 0,
        estimated_cost_toman BIGINT UNSIGNED NOT NULL DEFAULT 0,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        INDEX idx_robot_projects_updated_at (updated_at DESC),
        INDEX idx_robot_projects_category (category)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS robot_bom_items (
        id VARCHAR(64) NOT NULL,
        project_id VARCHAR(64) NOT NULL,
        part_type VARCHAR(64) NOT NULL,
        label VARCHAR(160) NOT NULL,
        quantity INT UNSIGNED NOT NULL DEFAULT 1,
        unit_mass_g DOUBLE NOT NULL DEFAULT 0,
        unit_price_toman BIGINT UNSIGNED NOT NULL DEFAULT 0,
        power_ma DOUBLE NOT NULL DEFAULT 0,
        notes VARCHAR(255) NULL,
        PRIMARY KEY (id),
        INDEX idx_bom_project_id (project_id),
        CONSTRAINT fk_bom_project_runtime
          FOREIGN KEY (project_id) REFERENCES robot_projects (id)
          ON DELETE CASCADE
          ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS robot_ai_history (
        id VARCHAR(64) NOT NULL,
        project_id VARCHAR(64) NULL,
        user_prompt TEXT NOT NULL,
        blueprint_json LONGTEXT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        INDEX idx_ai_history_project_id (project_id),
        CONSTRAINT fk_ai_history_project_runtime
          FOREIGN KEY (project_id) REFERENCES robot_projects (id)
          ON DELETE SET NULL
          ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS studio_settings (
        setting_key VARCHAR(64) NOT NULL,
        setting_value TEXT NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (setting_key)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await migrateLocalDataToMysql(db);
    mysqlSchemaReady = true;
    lastMysqlFailureAt = 0;
  })().finally(() => {
    initPromise = null;
  });

  await initPromise;
}

function markMysqlFailure(error: unknown): void {
  lastMysqlFailureAt = Date.now();
  mysqlSchemaReady = false;
  const code =
    error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code) : 'unknown';
  console.warn(`MySQL temporarily unavailable (${code}); using local storage until retry.`);
}

export async function initializeDatabase(): Promise<void> {
  const config = getMysqlConfig();
  if (!config) {
    await readLocalStore();
    console.log('Database ready: local storage (.data/projects.json)');
    return;
  }

  try {
    await ensureMysqlDatabaseExists(config);
    lastMysqlFailureAt = 0;
    const db = getMysqlPool();
    if (!db) throw new Error('Pool unavailable');
    await ensureMysqlSchema(db);
    console.log(`Database ready: MySQL (${config.host}:${config.port}/${config.database})`);
  } catch (error) {
    markMysqlFailure(error);
    await readLocalStore();
  }
}

export async function recordAiHistory(
  projectId: string | null,
  userPrompt: string,
  blueprintJson: string,
): Promise<void> {
  const db = await getReadyMysqlPool();
  if (!db) return;
  try {
    const id = `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    await db.execute(
      `INSERT INTO robot_ai_history (id, project_id, user_prompt, blueprint_json) VALUES (?, ?, ?, ?)`,
      [id, projectId, userPrompt.slice(0, 1500), blueprintJson.slice(0, 200_000)],
    );
  } catch {
    // Non-critical history logging must never interrupt the user's request
  }
}

export async function getReadyMysqlPool(): Promise<Pool | null> {
  const db = getMysqlPool();
  if (!db) return null;
  try {
    await ensureMysqlSchema(db);
    return db;
  } catch (error) {
    markMysqlFailure(error);
    return null;
  }
}

function toSummary(project: RobotProject): ProjectSummary {
  const metrics = computeEngineeringSummary(project.parts, project.customBom);
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    category: project.category,
    partCount: metrics.partCount,
    totalMassG: metrics.totalMassG,
    estimatedCostToman: metrics.estimatedCostToman,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

function seedProjects(): RobotProject[] {
  const base = Date.now();
  const rover = createDefaultProject();
  rover.updatedAt = new Date(base).toISOString();
  const arm = ROBOT_TEMPLATES[1].build();
  arm.updatedAt = new Date(base - 60_000).toISOString();
  const drone = ROBOT_TEMPLATES[2].build();
  drone.updatedAt = new Date(base - 120_000).toISOString();
  return [rover, arm, drone];
}

async function readLocalStore(): Promise<RobotProject[]> {
  try {
    const raw = await fs.readFile(FALLBACK_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as RobotProject[];
    }
  } catch {
    // Initialize store below
  }
  const seeded = seedProjects();
  await writeLocalStore(seeded);
  return seeded;
}

let localWriteQueue: Promise<void> = Promise.resolve();

function safeIsoDate(value: unknown): string {
  const date = new Date(value as string | number | Date);
  if (Number.isNaN(date.getTime())) return new Date().toISOString();
  return date.toISOString();
}

function safeParseSceneData(raw: unknown): {
  parts: RobotProject['parts'];
  customBom: RobotProject['customBom'];
} {
  try {
    const parsed = JSON.parse(String(raw || '{}'));
    return {
      parts: Array.isArray(parsed?.parts) ? parsed.parts : [],
      customBom: Array.isArray(parsed?.customBom) ? parsed.customBom : [],
    };
  } catch {
    return { parts: [], customBom: [] };
  }
}

async function writeLocalStore(projects: RobotProject[]): Promise<void> {
  const run = async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const nonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const tmpFile = path.resolve(DATA_DIR, `projects.${process.pid}.${nonce}.tmp`);
    if (!tmpFile.startsWith(DATA_DIR + path.sep)) {
      throw new Error('Invalid storage path');
    }
    await fs.writeFile(tmpFile, JSON.stringify(projects, null, 2), { encoding: 'utf8', mode: 0o600 });
    await fs.rename(tmpFile, FALLBACK_FILE);
  };
  const next = localWriteQueue.then(run, run);
  localWriteQueue = next.catch(() => undefined);
  return next;
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const db = await getReadyMysqlPool();
  if (db) {
    try {
      const [rows] = await db.execute<RowDataPacket[]>(
        `SELECT id, name, description, category, part_count, total_mass_g, estimated_cost_toman, created_at, updated_at
         FROM robot_projects
         ORDER BY updated_at DESC
         LIMIT 100`,
      );
      if (rows.length === 0) {
        const seeded = seedProjects();
        for (const proj of seeded) {
          await writeProjectTransaction(db, proj);
        }
        return seeded.map(toSummary);
      }
      return rows.map((row) => ({
        id: String(row.id),
        name: String(row.name),
        description: String(row.description || ''),
        category: String(row.category || 'custom'),
        partCount: Number(row.part_count || 0),
        totalMassG: Number(row.total_mass_g || 0),
        estimatedCostToman: Number(row.estimated_cost_toman || 0),
        createdAt: safeIsoDate(row.created_at),
        updatedAt: safeIsoDate(row.updated_at),
      }));
    } catch (error) {
      markMysqlFailure(error);
    }
  }

  const projects = await readLocalStore();
  return [...projects]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .map(toSummary);
}

export async function listAllProjectsFull(): Promise<RobotProject[]> {
  const db = await getReadyMysqlPool();
  if (db) {
    try {
      const [rows] = await db.execute<RowDataPacket[]>(
        `SELECT id, name, description, category, scene_data, created_at, updated_at
         FROM robot_projects
         ORDER BY updated_at DESC
         LIMIT 100`,
      );
      return rows.map((row) => {
        const sceneData = safeParseSceneData(row.scene_data);
        return {
          id: String(row.id),
          name: String(row.name),
          description: String(row.description || ''),
          category: String(row.category || 'custom'),
          parts: sceneData.parts,
          customBom: sceneData.customBom,
          createdAt: safeIsoDate(row.created_at),
          updatedAt: safeIsoDate(row.updated_at),
        };
      });
    } catch (error) {
      markMysqlFailure(error);
    }
  }

  return readLocalStore();
}

export async function getProjectById(id: string): Promise<RobotProject | null> {
  const db = await getReadyMysqlPool();
  if (db) {
    try {
      const [rows] = await db.execute<RowDataPacket[]>(
        `SELECT id, name, description, category, scene_data, created_at, updated_at
         FROM robot_projects
         WHERE id = ?
         LIMIT 1`,
        [id],
      );
      if (rows.length === 0) return null;
      const row = rows[0];
      const sceneData = safeParseSceneData(row.scene_data);
      return {
        id: String(row.id),
        name: String(row.name),
        description: String(row.description || ''),
        category: String(row.category || 'custom'),
        parts: sceneData.parts,
        customBom: sceneData.customBom,
        createdAt: safeIsoDate(row.created_at),
        updatedAt: safeIsoDate(row.updated_at),
      };
    } catch (error) {
      markMysqlFailure(error);
    }
  }

  const projects = await readLocalStore();
  return projects.find((p) => p.id === id) ?? null;
}

export async function saveProject(project: RobotProject): Promise<RobotProject> {
  const now = new Date().toISOString();
  const normalized: RobotProject = {
    ...project,
    createdAt: project.createdAt || now,
    updatedAt: now,
  };

  const db = await getReadyMysqlPool();
  if (db) {
    try {
      return await writeProjectTransaction(db, normalized);
    } catch (error) {
      markMysqlFailure(error);
    }
  }

  const projects = await readLocalStore();
  const idx = projects.findIndex((p) => p.id === normalized.id);
  if (idx >= 0) {
    projects[idx] = normalized;
  } else {
    if (projects.length >= MAX_PROJECTS) {
      throw new Error('حداکثر ظرفیت ذخیره‌سازی پروژه‌ها (۱۰۰ پروژه) پر شده است.');
    }
    projects.unshift(normalized);
  }
  await writeLocalStore(projects);
  return normalized;
}

export async function deleteProject(id: string): Promise<boolean> {
  const db = await getReadyMysqlPool();
  if (db) {
    try {
      const [result] = await db.execute<mysql.ResultSetHeader>(
        `DELETE FROM robot_projects WHERE id = ?`,
        [id],
      );
      return result.affectedRows > 0;
    } catch (error) {
      markMysqlFailure(error);
    }
  }

  const projects = await readLocalStore();
  const next = projects.filter((p) => p.id !== id);
  if (next.length === projects.length) return false;
  await writeLocalStore(next);
  return true;
}
