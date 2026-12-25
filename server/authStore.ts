import fs from 'node:fs/promises';
import path from 'node:path';
import type { RowDataPacket } from 'mysql2/promise';
import { getReadyMysqlPool } from './db.ts';
import { hashPassword, timingSafeStringEqual, verifyPasswordHash } from './security.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const AUTH_FILE = path.resolve(DATA_DIR, 'auth.json');
const ADMIN_HASH_KEY = 'admin_password_hash';

interface AuthStateFile {
  passwordHash: string;
  updatedAt: string;
}

let writeQueue: Promise<void> = Promise.resolve();

function getEnvAdminPassword(): string | null {
  const raw = process.env.STUDIO_ADMIN_PASSWORD?.trim();
  return raw && raw.length > 0 ? raw : null;
}

async function readClaimedHash(): Promise<string | null> {
  const db = await getReadyMysqlPool();
  if (db) {
    const [rows] = await db.execute<RowDataPacket[]>(
      `SELECT setting_value FROM studio_settings WHERE setting_key = ? LIMIT 1`,
      [ADMIN_HASH_KEY],
    );
    return rows.length > 0 && rows[0].setting_value ? String(rows[0].setting_value) : null;
  }

  try {
    const raw = await fs.readFile(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AuthStateFile>;
    return typeof parsed.passwordHash === 'string' && parsed.passwordHash.startsWith('scrypt:')
      ? parsed.passwordHash
      : null;
  } catch {
    return null;
  }
}

async function writeClaimedHashAtomic(passwordHash: string): Promise<boolean> {
  const db = await getReadyMysqlPool();
  if (db) {
    const [result] = await db.execute(
      `INSERT IGNORE INTO studio_settings (setting_key, setting_value) VALUES (?, ?)`,
      [ADMIN_HASH_KEY, passwordHash],
    );
    return (result as { affectedRows?: number }).affectedRows === 1;
  }

  const run = async (): Promise<boolean> => {
    const existing = await readClaimedHash();
    if (existing) return false;
    await fs.mkdir(DATA_DIR, { recursive: true });
    const nonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const tmpFile = path.resolve(DATA_DIR, `auth.${process.pid}.${nonce}.tmp`);
    if (!tmpFile.startsWith(DATA_DIR + path.sep)) {
      throw new Error('Invalid auth storage path');
    }
    const payload: AuthStateFile = {
      passwordHash,
      updatedAt: new Date().toISOString(),
    };
    await fs.writeFile(tmpFile, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
    await fs.rename(tmpFile, AUTH_FILE);
    return true;
  };

  let created = false;
  const next = writeQueue.then(async () => {
    created = await run();
  }, async () => {
    created = await run();
  });
  writeQueue = next.catch(() => undefined);
  await next;
  return created;
}

export async function getAuthStatus(): Promise<{
  protectionEnabled: boolean;
  source: 'env' | 'claimed' | 'none';
}> {
  if (getEnvAdminPassword()) {
    return { protectionEnabled: true, source: 'env' };
  }
  const claimed = await readClaimedHash();
  if (claimed) {
    return { protectionEnabled: true, source: 'claimed' };
  }
  return { protectionEnabled: false, source: 'none' };
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  const envPass = getEnvAdminPassword();
  // Configured environment passcode always overrides any claimed fallback hash
  if (envPass) {
    return timingSafeStringEqual(password, envPass);
  }
  const claimed = await readClaimedHash();
  if (!claimed) return false;
  return verifyPasswordHash(password, claimed);
}

export async function claimInitialAdminPassword(password: string): Promise<boolean> {
  if (getEnvAdminPassword()) return false;
  const hash = hashPassword(password);
  return writeClaimedHashAtomic(hash);
}
