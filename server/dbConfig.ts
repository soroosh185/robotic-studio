export interface MysqlConnectionConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  ssl?: { rejectUnauthorized: boolean };
}

export function safeDatabaseName(raw: string | undefined): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 64);
  return cleaned || 'razi_robotic_studio';
}

export function parseMysqlConfig(env: NodeJS.ProcessEnv): MysqlConnectionConfig | null {
  const urlRaw = (env.MYSQL_URL || env.DATABASE_URL || '').trim();
  if (urlRaw) {
    try {
      const parsed = new URL(urlRaw);
      if (parsed.protocol === 'mysql:' || parsed.protocol === 'mysql2:') {
        const dbFromPath = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
        const user = decodeURIComponent(parsed.username || '');
        if (parsed.hostname && user && dbFromPath) {
          const portNum = Number(parsed.port || 3306);
          const sslFlag = (parsed.searchParams.get('ssl') || '').toLowerCase();
          const useSsl = sslFlag === 'true' || sslFlag === '1' || sslFlag === 'required';
          return {
            host: parsed.hostname,
            port: Number.isFinite(portNum) && portNum > 0 && portNum <= 65535 ? portNum : 3306,
            user,
            password: decodeURIComponent(parsed.password || ''),
            database: safeDatabaseName(dbFromPath),
            ...(useSsl ? { ssl: { rejectUnauthorized: true } } : {}),
          };
        }
      }
    } catch {
      // Fall through to discrete MYSQL_* variables
    }
  }

  const host = (env.MYSQL_HOST || '').trim();
  const user = (env.MYSQL_USER || '').trim();
  const dbRaw = (env.MYSQL_DATABASE || '').trim();
  if (!host || !user || !dbRaw) return null;

  const portNum = Number(env.MYSQL_PORT || 3306);
  const useSsl = ['true', '1', 'required'].includes((env.MYSQL_SSL || '').trim().toLowerCase());

  return {
    host,
    port: Number.isFinite(portNum) && portNum > 0 && portNum <= 65535 ? portNum : 3306,
    user,
    password: env.MYSQL_PASSWORD || '',
    database: safeDatabaseName(dbRaw),
    ...(useSsl ? { ssl: { rejectUnauthorized: true } } : {}),
  };
}
