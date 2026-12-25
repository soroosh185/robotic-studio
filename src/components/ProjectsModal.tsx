import { useState } from 'react';
import {
  Database,
  FolderOpen,
  Loader2,
  Lock,
  LogOut,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { formatNumber } from '../robotics/catalog';
import type { AuthStatus } from '../robotics/api';
import { ROBOT_TEMPLATES } from '../robotics/templates';
import type { ProjectSummary, RobotProject } from '../robotics/types';

interface ProjectsModalProps {
  projects: ProjectSummary[];
  isLoading?: boolean;
  activeProjectId: string;
  authStatus: AuthStatus;
  onSetupPassword: (password: string) => Promise<void>;
  onLogin: (password: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onDownloadMysqlBackup: () => void;
  onLoadProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onCreateFromTemplate: (project: RobotProject) => void;
  onClose: () => void;
}

function safePersianDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'نامشخص';
  return date.toLocaleDateString('fa-IR');
}

function TemplateDiagram({ id }: { id: string }) {
  if (id === 'rover_4wd') {
    return (
      <svg viewBox="0 0 120 64" className="h-14 w-full text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="28" y="20" width="64" height="24" rx="5" className="stroke-slate-300" />
        <rect x="16" y="12" width="14" height="16" rx="3" className="stroke-[#f97316]" />
        <rect x="90" y="12" width="14" height="16" rx="3" className="stroke-[#f97316]" />
        <rect x="16" y="36" width="14" height="16" rx="3" className="stroke-[#f97316]" />
        <rect x="90" y="36" width="14" height="16" rx="3" className="stroke-[#f97316]" />
        <circle cx="60" cy="32" r="9" className="stroke-slate-400" />
        <circle cx="60" cy="32" r="3" fill="#f97316" stroke="none" />
      </svg>
    );
  }
  if (id === 'robotic_arm_5dof') {
    return (
      <svg viewBox="0 0 120 64" className="h-14 w-full text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="24" y="48" width="44" height="8" rx="2" className="stroke-slate-300" />
        <path d="M46 48 L40 28 L76 18 L92 24" className="stroke-[#f97316]" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="46" cy="48" r="4" fill="#0f141c" className="stroke-slate-300" />
        <circle cx="40" cy="28" r="4" fill="#0f141c" className="stroke-slate-300" />
        <circle cx="76" cy="18" r="3.5" fill="#0f141c" className="stroke-slate-300" />
        <path d="M92 24 L100 18 M92 24 L100 30" className="stroke-slate-300" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === 'quadcopter') {
    return (
      <svg viewBox="0 0 120 64" className="h-14 w-full text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M36 16 L84 48 M84 16 L36 48" className="stroke-slate-400" strokeWidth="2" />
        <rect x="49" y="23" width="22" height="18" rx="4" fill="#0f141c" className="stroke-slate-200" />
        <circle cx="36" cy="16" r="10" className="stroke-[#f97316]" strokeDasharray="3 2" />
        <circle cx="84" cy="16" r="10" className="stroke-[#f97316]" strokeDasharray="3 2" />
        <circle cx="36" cy="48" r="10" className="stroke-[#f97316]" strokeDasharray="3 2" />
        <circle cx="84" cy="48" r="10" className="stroke-[#f97316]" strokeDasharray="3 2" />
      </svg>
    );
  }
  if (id === 'line_follower') {
    return (
      <svg viewBox="0 0 120 64" className="h-14 w-full text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M34 46 L44 16 L76 16 L86 46 Z" className="stroke-slate-300" strokeLinejoin="round" />
        <rect x="24" y="30" width="9" height="16" rx="2" className="stroke-[#f97316]" />
        <rect x="87" y="30" width="9" height="16" rx="2" className="stroke-[#f97316]" />
        <line x1="46" y1="12" x2="74" y2="12" className="stroke-emerald-400" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 64" className="h-14 w-full text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="30" y="18" width="60" height="28" rx="4" strokeDasharray="4 3" className="stroke-slate-400" />
      <path d="M60 25 V39 M53 32 H67" className="stroke-[#f97316]" strokeLinecap="round" />
    </svg>
  );
}

export function ProjectsModal({
  projects,
  isLoading = false,
  activeProjectId,
  authStatus,
  onSetupPassword,
  onLogin,
  onLogout,
  onDownloadMysqlBackup,
  onLoadProject,
  onDeleteProject,
  onCreateFromTemplate,
  onClose,
}: ProjectsModalProps) {
  const [tab, setTab] = useState<'saved' | 'templates'>('saved');
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showAuthForm, setShowAuthForm] = useState(
    () => authStatus.protectionEnabled && !authStatus.authenticated,
  );
  const [passwordInput, setPasswordInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const pwd = passwordInput;
    if (!authStatus.protectionEnabled && pwd.length < 8) {
      setAuthError('رمز مدیریت باید حداقل ۸ کاراکتر باشد.');
      return;
    }
    if (!pwd) {
      setAuthError('لطفاً رمز مدیریت را وارد کنید.');
      return;
    }
    setAuthBusy(true);
    try {
      if (authStatus.protectionEnabled) {
        await onLogin(pwd);
      } else {
        await onSetupPassword(pwd);
      }
      setPasswordInput('');
      setShowAuthForm(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'عملیات احراز هویت ناموفق بود.');
    } finally {
      setAuthBusy(false);
    }
  };

  const filtered = projects.filter(
    (p) =>
      !query.trim() ||
      p.name.toLowerCase().includes(query.trim().toLowerCase()) ||
      p.description.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="مدیریت پروژه‌ها و قالب‌های رباتیک"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/72 backdrop-blur-[3px] md:items-center md:p-5"
    >
      <div className="animate-sheet-up md:animate-panel-fade studio-sheet pb-safe flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl shadow-2xl md:max-h-[86vh] md:rounded-2xl">
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 pb-1 md:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f97316]/15 text-[#fb923c]">
              <FolderOpen className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-white md:text-base">
                پروژه‌های من و قالب‌های آماده
              </h2>
              <p className="mt-0.5 truncate text-[11px] text-slate-400 md:text-xs">
                مدیریت طرح‌های ذخیره‌شده و پشتیبان MySQL
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره پروژه‌ها"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs & MySQL Export */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.08] px-5 py-3 md:px-6">
          <div className="flex items-center gap-1 rounded-xl bg-[#090c11] p-1">
            <button
              type="button"
              onClick={() => setTab('saved')}
              className={`min-h-[36px] whitespace-nowrap rounded-lg px-3.5 text-xs font-medium transition-colors ${
                tab === 'saved' ? 'bg-[#1a2230] text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              ذخیره‌شده ({formatNumber(projects.length)})
            </button>
            <button
              type="button"
              onClick={() => setTab('templates')}
              className={`min-h-[36px] whitespace-nowrap rounded-lg px-3.5 text-xs font-medium transition-colors ${
                tab === 'templates'
                  ? 'bg-[#1a2230] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              قالب جدید
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {authStatus.protectionEnabled && authStatus.authenticated ? (
              <button
                type="button"
                onClick={() => void onLogout()}
                className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20"
              >
                <LogOut className="h-3.5 w-3.5" />
                قفل نشست
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setShowAuthForm((prev) => !prev);
                }}
                className={`flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-medium transition-colors ${
                  authStatus.protectionEnabled
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                    : 'border-white/10 bg-[#161d28] text-slate-300 hover:border-[#f97316] hover:text-white'
                }`}
              >
                <Lock className="h-3.5 w-3.5" />
                {authStatus.protectionEnabled ? 'ورود مدیریت' : 'تنظیم رمز'}
              </button>
            )}

            <button
              type="button"
              onClick={onDownloadMysqlBackup}
              className="flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/10 bg-[#161d28] px-3 text-xs font-medium text-slate-200 transition-colors hover:border-[#f97316] hover:text-white"
            >
              <Database className="h-3.5 w-3.5 text-[#f97316]" />
              خروجی MySQL (.sql)
            </button>
          </div>
        </div>

        {/* Compact Optional Admin Protection Panel */}
        {showAuthForm && (
          <form
            onSubmit={(e) => void handleAuthSubmit(e)}
            className="border-b border-white/[0.08] bg-[#0b0f16] px-5 py-3.5 md:px-6"
          >
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-slate-300">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#f97316]" />
                <span>
                  {authStatus.protectionEnabled
                    ? 'برای ذخیره، حذف یا دریافت پشتیبان MySQL رمز مدیریت را وارد کنید.'
                    : 'برای محافظت از ذخیره‌سازی و خروجی MySQL یک رمز مدیریت (حداقل ۸ کاراکتر) تعیین کنید.'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder={authStatus.protectionEnabled ? 'رمز مدیریت' : 'رمز جدید (۸+ کاراکتر)'}
                  autoComplete={authStatus.protectionEnabled ? 'current-password' : 'new-password'}
                  className="h-9 w-44 rounded-xl border border-white/12 bg-[#090c11] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[#f97316] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={authBusy}
                  className="flex h-9 shrink-0 items-center justify-center rounded-xl bg-[#f97316] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#ea580c] disabled:opacity-60"
                >
                  {authBusy ? '...' : authStatus.protectionEnabled ? 'ورود' : 'فعال‌سازی'}
                </button>
              </div>
            </div>
            {authError && (
              <p className="mt-2 text-[11px] text-red-300">{authError}</p>
            )}
          </form>
        )}

        {/* Content */}
        <div className="cad-scroll flex-1 overflow-y-auto p-5 md:p-6">
          {tab === 'saved' ? (
            <div className="space-y-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 right-3 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="جستجو در پروژه‌های ذخیره‌شده..."
                  className="h-10 w-full rounded-xl border border-white/[0.09] bg-[#090c11] pr-9 pl-3 text-xs text-white placeholder:text-slate-500 focus:border-[#f97316] focus:outline-none"
                />
              </div>

              {isLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin text-[#f97316]" />
                  در حال دریافت پروژه‌ها...
                </div>
              ) : (
                <div className="divide-y divide-white/[0.07]">
                  {filtered.map((p) => {
                    const isActive = p.id === activeProjectId;
                    const confirming = confirmDeleteId === p.id;
                    return (
                      <div
                        key={p.id}
                        className={`flex flex-wrap items-center justify-between gap-3 py-4 transition-colors ${
                          isActive ? 'rounded-2xl bg-[#f97316]/[0.07] px-3.5 -mx-3.5' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-white">
                              {p.name}
                            </span>
                            {isActive && (
                              <span className="shrink-0 text-[11px] font-medium text-[#fb923c]">
                                فعال
                              </span>
                            )}
                          </div>
                          {p.description && (
                            <p className="mt-1 line-clamp-1 text-xs text-slate-400">
                              {p.description}
                            </p>
                          )}
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 tabular-nums">
                            <span>{formatNumber(p.partCount)} قطعه</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatNumber(p.totalMassG)} گرم</span>
                            <span aria-hidden="true">·</span>
                            <span>{safePersianDate(p.updatedAt)}</span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {confirming ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  onDeleteProject(p.id);
                                }}
                                className="min-h-[38px] rounded-xl bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-500"
                              >
                                تایید حذف
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[38px] rounded-xl bg-white/[0.08] px-3 text-xs text-slate-200"
                              >
                                لغو
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => onLoadProject(p.id)}
                                className="min-h-[38px] rounded-xl bg-[#f97316] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#ea580c]"
                              >
                                باز کردن
                              </button>
                              {!isActive && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(p.id)}
                                  aria-label={`حذف پروژه ${p.name}`}
                                  className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-white/10 text-slate-400 transition-colors hover:border-red-500/40 hover:bg-red-500/15 hover:text-red-300"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {filtered.length === 0 && (
                    <div className="py-12 text-center text-xs text-slate-500">
                      پروژه‌ای با این جستجو یافت نشد.
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {ROBOT_TEMPLATES.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#090c11]/75 p-4 transition-colors hover:border-[#f97316]/50"
                >
                  <div>
                    <div className="mb-3 rounded-xl bg-[#0f141c] py-3">
                      <TemplateDiagram id={tpl.id} />
                    </div>
                    <h3 className="text-sm font-semibold text-white">{tpl.name}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {tpl.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const created = tpl.build();
                      created.id = `proj-${tpl.id}-${Date.now().toString(36)}`;
                      onCreateFromTemplate(created);
                    }}
                    className="mt-4 flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-white/[0.08] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#f97316]"
                  >
                    <Plus className="h-4 w-4" />
                    شروع با این قالب
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
