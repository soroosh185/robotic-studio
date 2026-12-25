import type { ProjectSummary, RobotProject } from './types';
import { triggerDownload } from './io';

export interface AuthStatus {
  protectionEnabled: boolean;
  source: 'env' | 'claimed' | 'none';
  authenticated: boolean;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

// Held strictly in JS memory (never written to localStorage or sessionStorage)
let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function hasAuthToken(): boolean {
  return Boolean(inMemoryAuthToken);
}

function apiBase(): string {
  const base = import.meta.env.BASE_URL || '/';
  const clean = base.endsWith('/') ? base.slice(0, -1) : base;
  return `${clean}/api`;
}

function apiHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'RaziRoboticStudio',
    ...extra,
  };
  if (inMemoryAuthToken) {
    headers.Authorization = `Bearer ${inMemoryAuthToken}`;
  }
  return headers;
}

async function parseError(res: Response, fallback: string): Promise<ApiError> {
  const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  return new ApiError(body.error || fallback, res.status, body.code);
}

export async function fetchAuthStatus(): Promise<AuthStatus> {
  const res = await fetch(`${apiBase()}/auth/status`, {
    headers: apiHeaders(),
  });
  if (!res.ok) {
    throw await parseError(res, 'خطا در بررسی وضعیت امنیت');
  }
  return (await res.json()) as AuthStatus;
}

export async function setupAdminPassword(password: string): Promise<AuthStatus> {
  const res = await fetch(`${apiBase()}/auth/setup`, {
    method: 'POST',
    headers: apiHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    throw await parseError(res, 'خطا در تنظیم رمز مدیریت');
  }
  const data = (await res.json()) as AuthStatus & { token: string };
  setAuthToken(data.token);
  return {
    protectionEnabled: data.protectionEnabled,
    source: data.source,
    authenticated: data.authenticated,
  };
}

export async function loginAdmin(password: string): Promise<AuthStatus> {
  const res = await fetch(`${apiBase()}/auth/login`, {
    method: 'POST',
    headers: apiHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    throw await parseError(res, 'رمز مدیریت نادرست است');
  }
  const data = (await res.json()) as AuthStatus & { token: string };
  setAuthToken(data.token);
  return {
    protectionEnabled: data.protectionEnabled,
    source: data.source,
    authenticated: data.authenticated,
  };
}

export async function logoutAdmin(): Promise<void> {
  try {
    await fetch(`${apiBase()}/auth/logout`, {
      method: 'POST',
      headers: apiHeaders(),
    });
  } finally {
    setAuthToken(null);
  }
}

export async function fetchProjects(): Promise<ProjectSummary[]> {
  const res = await fetch(`${apiBase()}/projects`, {
    headers: apiHeaders(),
  });
  if (!res.ok) {
    throw await parseError(res, 'خطا در دریافت لیست پروژه‌ها');
  }
  const data = (await res.json()) as { projects: ProjectSummary[] };
  return data.projects || [];
}

export async function fetchProject(id: string): Promise<RobotProject> {
  const res = await fetch(`${apiBase()}/projects/${encodeURIComponent(id)}`, {
    headers: apiHeaders(),
  });
  if (!res.ok) {
    throw await parseError(res, 'خطا در بارگذاری پروژه');
  }
  const data = (await res.json()) as { project: RobotProject };
  return data.project;
}

export async function persistProject(project: RobotProject): Promise<RobotProject> {
  const res = await fetch(`${apiBase()}/projects/${encodeURIComponent(project.id)}`, {
    method: 'PUT',
    headers: apiHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(project),
  });
  if (!res.ok) {
    throw await parseError(res, 'خطا در ذخیره‌سازی پروژه');
  }
  const data = (await res.json()) as { project: RobotProject };
  return data.project;
}

export async function removeProject(id: string): Promise<void> {
  const res = await fetch(`${apiBase()}/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: apiHeaders(),
  });
  if (!res.ok) {
    throw await parseError(res, 'خطا در حذف پروژه');
  }
}

export async function downloadMysqlBackup(projectId?: string): Promise<void> {
  const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  const res = await fetch(`${apiBase()}/export/mysql${query}`, {
    headers: apiHeaders(),
  });
  if (!res.ok) {
    throw await parseError(res, 'خطا در تولید فایل پشتیبان MySQL');
  }
  const blob = await res.blob();
  const filename = projectId
    ? `razi-robotic-${projectId}.sql`
    : 'razi-robotic-mysql-backup.sql';
  triggerDownload(blob, filename);
}

export async function requestAiBlueprint(payload: {
  idea: string;
  mode: 'replace' | 'merge';
  complexity: 'simple' | 'balanced' | 'detailed';
  scaleCm: number;
}): Promise<string> {
  const res = await fetch(`${apiBase()}/ai/generate-blueprint`, {
    method: 'POST',
    headers: apiHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw await parseError(res, 'تولید مستقیم انجام نشد.');
  }
  const data = (await res.json().catch(() => ({}))) as { rawJson?: string; error?: string };
  if (!data.rawJson) {
    throw new ApiError(data.error || 'تولید مستقیم انجام نشد.', 502);
  }
  return data.rawJson;
}
