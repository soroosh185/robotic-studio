import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowDownUp,
  Box,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Copy,
  Crosshair,
  FlipHorizontal2,
  FolderKanban,
  Grid3X3,
  Layers,
  Magnet,
  Maximize2,
  MousePointer2,
  Move3D,
  Pencil,
  Plus,
  Redo2,
  Rotate3D,
  RotateCw,
  Save,
  Scale3D,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  buildBomCsv,
  buildBomRows,
  computeEngineeringSummary,
  createPartFromCatalogItem,
  formatNumber,
  generateId,
} from './robotics/catalog';
import {
  createMirroredPart,
  getHighestChassisTopY,
  isGroundContactType,
  rotateStep,
  snapPositionToChassis,
  snapPositionToGround,
} from './robotics/spatial';
import { parseBlueprintJson, serializeProjectBlueprint } from './robotics/blueprint';
import { createDefaultProject } from './robotics/templates';
import { importExternalModelFile, triggerDownload } from './robotics/io';
import {
  ApiError,
  type AuthStatus,
  downloadMysqlBackup,
  fetchAuthStatus,
  fetchProject,
  fetchProjects,
  loginAdmin,
  logoutAdmin,
  persistProject,
  removeProject,
  setupAdminPassword,
} from './robotics/api';
import {
  RobotViewport,
  type RobotViewportHandle,
} from './components/RobotViewport';
import { PartsCatalogDrawer } from './components/PartsCatalogDrawer';
import { PartInspectorDrawer } from './components/PartInspectorDrawer';
import { AiBlueprintPanel } from './components/AiBlueprintPanel';
import { BomPanel } from './components/BomPanel';
import { ProjectsModal } from './components/ProjectsModal';
import { ExportModal } from './components/ExportModal';
import type {
  CameraPreset,
  CatalogItem,
  CustomBomEntry,
  ParsedBlueprintResult,
  ProjectSummary,
  RobotPart,
  RobotProject,
  TransformMode,
  Vec3,
  ViewportTheme,
} from './robotics/types';

type ActiveModal = 'none' | 'ai' | 'bom' | 'projects' | 'export';

const LOCAL_DRAFT_KEY = 'razi_robotic_active_project_v1';
const MAX_JSON_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_PARTS = 200;

function safeGetDraftId(): string | null {
  try {
    return window.localStorage.getItem(LOCAL_DRAFT_KEY);
  } catch {
    return null;
  }
}

function safeSetDraftId(id: string): void {
  try {
    window.localStorage.setItem(LOCAL_DRAFT_KEY, id);
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export default function App() {
  const viewportRef = useRef<RobotViewportHandle | null>(null);

  const [project, setProject] = useState<RobotProject>(() => createDefaultProject());
  const [projectsList, setProjectsList] = useState<ProjectSummary[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(true);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    protectionEnabled: false,
    source: 'none',
    authenticated: false,
  });

  // Undo / Redo stacks for parts
  const [undoStack, setUndoStack] = useState<RobotPart[][]>([]);
  const [redoStack, setRedoStack] = useState<RobotPart[][]>([]);
  const partsRef = useRef(project.parts);
  partsRef.current = project.parts;
  const projectRef = useRef(project);
  projectRef.current = project;

  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [showPartsDrawer, setShowPartsDrawer] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : false),
  );
  const [activeModal, setActiveModal] = useState<ActiveModal>('none');

  // Viewport tool states
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [explodedAmount, setExplodedAmount] = useState(0);
  const [viewportTheme, setViewportTheme] = useState<ViewportTheme>('graphite');
  const [showGrid, setShowGrid] = useState(true);
  const [showCoG, setShowCoG] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [desktopViewMenuOpen, setDesktopViewMenuOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<{ message: string; tone: 'ok' | 'error' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const summary = useMemo(
    () => computeEngineeringSummary(project.parts, project.customBom),
    [project.parts, project.customBom],
  );

  const selectedPartIndex = useMemo(
    () => (selectedPartId ? project.parts.findIndex((p) => p.id === selectedPartId) : -1),
    [project.parts, selectedPartId],
  );

  const selectedPart = selectedPartIndex >= 0 ? project.parts[selectedPartIndex] : null;

  // On desktop (>=1024px) open the floating side inspector; on mobile/tablet keep the canvas clear so users can drag directly with touch.
  const handleSelectPart = useCallback((id: string | null) => {
    setSelectedPartId(id);
    if (!id) {
      setInspectorOpen(false);
      return;
    }
    if (window.innerWidth >= 1024) {
      setInspectorOpen(true);
    } else {
      setShowPartsDrawer(false);
      setInspectorOpen(false);
    }
  }, []);

  const handleTogglePartsDrawer = useCallback(() => {
    setShowPartsDrawer((prev) => {
      const next = !prev;
      if (next && window.innerWidth < 1024) {
        setInspectorOpen(false);
      }
      return next;
    });
  }, []);

  // Load saved projects list, auth status & last active project from server/DB on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [list, status] = await Promise.all([
          fetchProjects(),
          fetchAuthStatus().catch(() => ({
            protectionEnabled: false,
            source: 'none' as const,
            authenticated: false,
          })),
        ]);
        if (cancelled) return;
        setProjectsList(list);
        setAuthStatus(status);

        const lastId = safeGetDraftId();
        const targetId =
          lastId && list.some((p) => p.id === lastId) ? lastId : list[0]?.id;

        if (targetId) {
          const loaded = await fetchProject(targetId);
          if (!cancelled && loaded && Array.isArray(loaded.parts)) {
            setProject(loaded);
            setIsDirty(false);
            window.setTimeout(() => viewportRef.current?.fitToView(), 140);
          }
        }
      } catch {
        // Keep seeded default template if backend is temporarily unreachable
      } finally {
        if (!cancelled) setIsLoadingProjects(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAuthFailure = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError && err.status === 401) {
        setAuthStatus((prev) => ({
          ...prev,
          protectionEnabled: true,
          authenticated: false,
        }));
        setActiveModal('projects');
        showToast(err.message || 'برای انجام این عملیات رمز مدیریت لازم است.', 'error');
        return;
      }
      showToast(err instanceof Error ? err.message : fallback, 'error');
    },
    [showToast],
  );

  const handleSetupAdmin = useCallback(
    async (password: string) => {
      const next = await setupAdminPassword(password);
      setAuthStatus(next);
      showToast('قفل مدیریت فعال شد و نشست شما باز است.');
    },
    [showToast],
  );

  const handleLoginAdmin = useCallback(
    async (password: string) => {
      const next = await loginAdmin(password);
      setAuthStatus(next);
      showToast('قفل مدیریت با موفقیت باز شد.');
    },
    [showToast],
  );

  const handleLogoutAdmin = useCallback(async () => {
    await logoutAdmin();
    setAuthStatus((prev) => ({ ...prev, authenticated: false }));
    showToast('نشست مدیریت قفل شد.');
  }, [showToast]);

  const handleDownloadMysql = useCallback(
    async (projectId?: string) => {
      try {
        await downloadMysqlBackup(projectId);
        showToast('فایل پشتیبان MySQL دانلود شد.');
      } catch (err) {
        handleAuthFailure(err, 'خطا در تولید فایل پشتیبان MySQL.');
      }
    },
    [handleAuthFailure, showToast],
  );

  const commitParts = useCallback((updater: RobotPart[] | ((prev: RobotPart[]) => RobotPart[])) => {
    setProject((prev) => {
      const nextParts = typeof updater === 'function' ? updater(prev.parts) : updater;
      if (nextParts === prev.parts) return prev;
      setUndoStack((stack) => [...stack.slice(-24), prev.parts]);
      setRedoStack([]);
      return {
        ...prev,
        parts: nextParts,
        updatedAt: new Date().toISOString(),
      };
    });
    setIsDirty(true);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setRedoStack((r) => [...r, partsRef.current]);
      setProject((curr) => ({ ...curr, parts: previous }));
      setSelectedPartId((sel) =>
        sel && previous.some((p) => p.id === sel) ? sel : null,
      );
      setIsDirty(true);
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u, partsRef.current]);
      setProject((curr) => ({ ...curr, parts: next }));
      setSelectedPartId((sel) =>
        sel && next.some((p) => p.id === sel) ? sel : null,
      );
      setIsDirty(true);
      return prev.slice(0, -1);
    });
  }, []);

  const handleSaveProject = useCallback(
    async (options?: { silent?: boolean }) => {
      if (isSaving) return;
      const snapshot = projectRef.current;
      const trimmedName = snapshot.name.trim();
      if (!trimmedName) {
        if (!options?.silent) {
          showToast('لطفاً ابتدا نام پروژه را وارد کنید.', 'error');
        }
        return;
      }
      setIsSaving(true);
      try {
        const normalizedParts = snapshot.parts.map((p) => ({
          ...p,
          name: p.name.trim() || 'قطعه بدون نام',
        }));
        const saved = await persistProject({
          ...snapshot,
          name: trimmedName,
          parts: normalizedParts,
        });
        // Only clear dirty flag & update metadata if the user hasn't edited or switched projects while saving
        if (projectRef.current.id === saved.id) {
          if (projectRef.current.updatedAt === snapshot.updatedAt && projectRef.current.name === snapshot.name) {
            setIsDirty(false);
          }
          safeSetDraftId(saved.id);
        }
        const list = await fetchProjects();
        setProjectsList(list);
        if (!options?.silent) {
          showToast('پروژه با موفقیت ذخیره شد.');
        }
      } catch (err) {
        if (options?.silent) {
          if (err instanceof ApiError && err.status === 401) {
            setAuthStatus((prev) => ({
              ...prev,
              protectionEnabled: true,
              authenticated: false,
            }));
          }
          return;
        }
        handleAuthFailure(err, 'خطا در ذخیره‌سازی پروژه.');
      } finally {
        setIsSaving(false);
      }
    },
    [handleAuthFailure, isSaving, showToast],
  );

  // Automatic silent database save shortly after any edit (only when saving is unlocked)
  useEffect(() => {
    if (!isDirty || isSaving || isLoadingProjects) return;
    if (authStatus.protectionEnabled && !authStatus.authenticated) return;
    if (!project.name.trim()) return;

    const timer = window.setTimeout(() => {
      void handleSaveProject({ silent: true });
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [
    isDirty,
    isSaving,
    isLoadingProjects,
    authStatus.protectionEnabled,
    authStatus.authenticated,
    project.id,
    project.name,
    project.updatedAt,
    handleSaveProject,
  ]);

  const handleAddCatalogItem = useCallback(
    (item: CatalogItem) => {
      const currentParts = partsRef.current;
      const offsetIndex = currentParts.length % 5;
      const isGroundPart = isGroundContactType(item.type);
      const spawnY = isGroundPart
        ? 0
        : Math.max(0.08, getHighestChassisTopY(currentParts));
      const newPart = createPartFromCatalogItem(item, {
        position: [(offsetIndex - 2) * 0.28, Number(spawnY.toFixed(2)), 0],
      });
      commitParts((prev) => [...prev, newPart]);
      handleSelectPart(newPart.id);
      showToast(`«${newPart.name}» اضافه شد.`);
    },
    [commitParts, handleSelectPart, showToast],
  );

  const handleUpdatePart = useCallback(
    (id: string, patch: Partial<RobotPart>) => {
      commitParts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    },
    [commitParts],
  );

  const handleTransformPart = useCallback(
    (id: string, next: { position: Vec3; rotation: Vec3; scale: Vec3 }) => {
      commitParts((prev) =>
        prev.map((p) => (p.id === id && !p.locked ? { ...p, ...next } : p)),
      );
    },
    [commitParts],
  );

  const handleDuplicatePart = useCallback(
    (id: string) => {
      const source = partsRef.current.find((p) => p.id === id);
      if (!source) return;
      const copy: RobotPart = {
        ...source,
        id: generateId('p'),
        name: `${source.name} (کپی)`,
        locked: false,
        position: [source.position[0] + 0.35, source.position[1], source.position[2] + 0.2],
      };
      commitParts((prev) => [...prev, copy]);
      handleSelectPart(copy.id);
      showToast(`«${copy.name}» ساخته شد.`);
    },
    [commitParts, handleSelectPart, showToast],
  );

  const handleDeletePart = useCallback(
    (id: string) => {
      const target = partsRef.current.find((p) => p.id === id);
      if (!target) return;
      if (target.locked) {
        showToast('این قطعه قفل است. برای حذف ابتدا قفل آن را باز کنید.', 'error');
        return;
      }
      commitParts((prev) => prev.filter((p) => p.id !== id));
      setSelectedPartId((curr) => (curr === id ? null : curr));
      showToast(`«${target.name}» حذف شد.`);
    },
    [commitParts, showToast],
  );

  const handleMirrorPart = useCallback(
    (id: string) => {
      const source = partsRef.current.find((p) => p.id === id);
      if (!source) return;
      const mirrored = createMirroredPart(source, generateId('p'));
      commitParts((prev) => [...prev, mirrored]);
      handleSelectPart(mirrored.id);
      showToast(`نسخه قرینه «${source.name}» ساخته شد.`);
    },
    [commitParts, handleSelectPart, showToast],
  );

  const handleSnapToGround = useCallback(
    (id: string) => {
      const target = partsRef.current.find((p) => p.id === id);
      if (!target) return;
      if (target.locked) {
        showToast('این قطعه قفل است.', 'error');
        return;
      }
      handleUpdatePart(id, { position: snapPositionToGround(target.position) });
      showToast('قطعه روی سطح زمین قرار گرفت.');
    },
    [handleUpdatePart, showToast],
  );

  const handleSnapToChassis = useCallback(
    (id: string) => {
      const target = partsRef.current.find((p) => p.id === id);
      if (!target) return;
      if (target.locked) {
        showToast('این قطعه قفل است.', 'error');
        return;
      }
      handleUpdatePart(id, { position: snapPositionToChassis(target, partsRef.current) });
      showToast('قطعه روی سطح شاسی قرار گرفت.');
    },
    [handleUpdatePart, showToast],
  );

  const handleSelectSiblingPart = useCallback(
    (direction: 'prev' | 'next') => {
      const list = partsRef.current;
      if (list.length === 0) return;
      const idx = list.findIndex((p) => p.id === selectedPartId);
      const nextIdx =
        idx < 0
          ? 0
          : direction === 'next'
            ? (idx + 1) % list.length
            : (idx - 1 + list.length) % list.length;
      setSelectedPartId(list[nextIdx].id);
    },
    [selectedPartId],
  );

  const handleImportFiles = useCallback(
    async (files: FileList) => {
      const addedParts: RobotPart[] = [];
      let importedProjectCount = 0;

      for (const file of Array.from(files)) {
        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        try {
          if (ext === 'json') {
            if (file.size > MAX_JSON_BYTES) {
              showToast('حجم فایل JSON بیش از حد مجاز است (حداکثر ۲ مگابایت).', 'error');
              continue;
            }
            const text = await file.text();
            const parsed = parseBlueprintJson(text);
            if (!parsed.ok) {
              showToast(parsed.error || 'فایل JSON معتبر نیست.', 'error');
              continue;
            }
            if (parsed.parts.length > 0) {
              setUndoStack((prev) => [...prev.slice(-24), partsRef.current]);
              setRedoStack([]);
              setProject((prev) => ({
                ...prev,
                name: parsed.name || prev.name,
                description: parsed.description || prev.description,
                category: parsed.category || prev.category,
                parts: parsed.parts.slice(0, MAX_TOTAL_PARTS),
                customBom: (parsed.customBom ?? []).slice(0, MAX_TOTAL_PARTS),
                updatedAt: new Date().toISOString(),
              }));
              setSelectedPartId(null);
              setExplodedAmount(0);
              setIsDirty(true);
              importedProjectCount += 1;
              showToast(`طرح «${parsed.name || file.name}» با موفقیت وارد شد.`);
              window.setTimeout(() => viewportRef.current?.fitToView(), 140);
            }
          } else {
            const part = await importExternalModelFile(file);
            addedParts.push(part);
          }
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : `خطا در ورود فایل ${file.name}`,
            'error',
          );
        }
      }

      if (addedParts.length > 0) {
        const remainingSlots = Math.max(0, MAX_TOTAL_PARTS - partsRef.current.length);
        if (remainingSlots === 0) {
          showToast('سقف تعداد قطعات صحنه (۲۰۰ قطعه) پر است.', 'error');
          return;
        }
        const capped = addedParts.slice(0, remainingSlots);
        commitParts((prev) => [...prev, ...capped].slice(0, MAX_TOTAL_PARTS));
        handleSelectPart(capped[capped.length - 1].id);
        showToast(
          importedProjectCount > 0
            ? `طرح JSON و ${formatNumber(capped.length)} مدل سه‌بعدی وارد شد.`
            : `${formatNumber(capped.length)} مدل سه‌بعدی وارد صحنه شد.`,
        );
        window.setTimeout(() => viewportRef.current?.fitToView(), 140);
      }
    },
    [commitParts, handleSelectPart, showToast],
  );

  const handleApplyBlueprint = useCallback(
    (result: ParsedBlueprintResult, mode: 'replace' | 'merge') => {
      if (!result.ok || result.parts.length === 0) return;
      if (mode === 'replace') {
        setUndoStack((prev) => [...prev.slice(-24), partsRef.current]);
        setRedoStack([]);
        setProject((prev) => ({
          ...prev,
          name: result.name || prev.name,
          description: result.description || prev.description,
          category: result.category || prev.category,
          parts: result.parts.slice(0, MAX_TOTAL_PARTS),
          customBom: (result.customBom ?? []).slice(0, MAX_TOTAL_PARTS),
          updatedAt: new Date().toISOString(),
        }));
      } else {
        if (partsRef.current.length + result.parts.length > MAX_TOTAL_PARTS) {
          showToast('تعداد کل قطعات پس از ترکیب از سقف مجاز (۲۰۰ قطعه) بیشتر می‌شود.', 'error');
          return;
        }
        setUndoStack((prev) => [...prev.slice(-24), partsRef.current]);
        setRedoStack([]);
        setProject((prev) => ({
          ...prev,
          parts: [...prev.parts, ...result.parts].slice(0, MAX_TOTAL_PARTS),
          customBom: result.customBom?.length
            ? [...prev.customBom, ...result.customBom].slice(0, MAX_TOTAL_PARTS)
            : prev.customBom,
          updatedAt: new Date().toISOString(),
        }));
      }
      setSelectedPartId(null);
      setExplodedAmount(0);
      setIsDirty(true);
      setActiveModal('none');
      showToast(
        mode === 'replace'
          ? `طرح جدید با ${formatNumber(result.parts.length)} قطعه ساخته شد.`
          : `${formatNumber(result.parts.length)} قطعه به ربات فعلی افزوده شد.`,
      );
      window.setTimeout(() => viewportRef.current?.fitToView(), 140);
    },
    [showToast],
  );

  const handleLoadProject = useCallback(
    async (id: string) => {
      try {
        const loaded = await fetchProject(id);
        setProject(loaded);
        setUndoStack([]);
        setRedoStack([]);
        setSelectedPartId(null);
        setExplodedAmount(0);
        setIsDirty(false);
        setActiveModal('none');
        safeSetDraftId(loaded.id);
        showToast(`پروژه «${loaded.name}» بارگذاری شد.`);
        window.setTimeout(() => viewportRef.current?.fitToView(), 140);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'خطا در باز کردن پروژه', 'error');
      }
    },
    [showToast],
  );

  const handleDeleteProject = useCallback(
    async (id: string) => {
      try {
        await removeProject(id);
        const list = await fetchProjects();
        setProjectsList(list);
        showToast('پروژه حذف شد.');
      } catch (err) {
        handleAuthFailure(err, 'خطا در حذف پروژه');
      }
    },
    [handleAuthFailure, showToast],
  );

  const handleCreateFromTemplate = useCallback(
    (created: RobotProject) => {
      setProject(created);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedPartId(null);
      setExplodedAmount(0);
      setIsDirty(true);
      setActiveModal('none');
      showToast(`قالب «${created.name}» آماده طراحی است.`);
      window.setTimeout(() => viewportRef.current?.fitToView(), 140);
    },
    [showToast],
  );

  const handleAddCustomBom = useCallback((entry: CustomBomEntry) => {
    setProject((prev) => ({
      ...prev,
      customBom: [...prev.customBom, entry],
      updatedAt: new Date().toISOString(),
    }));
    setIsDirty(true);
  }, []);

  const handleDeleteCustomBom = useCallback((id: string) => {
    setProject((prev) => ({
      ...prev,
      customBom: prev.customBom.filter((item) => item.id !== id),
      updatedAt: new Date().toISOString(),
    }));
    setIsDirty(true);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveProject();
        return;
      }

      if (e.key === 'Escape') {
        if (activeModal !== 'none') setActiveModal('none');
        else if (desktopViewMenuOpen) setDesktopViewMenuOpen(false);
        else if (mobileToolsOpen) setMobileToolsOpen(false);
        else if (inspectorOpen && window.innerWidth < 1024) setInspectorOpen(false);
        else if (selectedPartId) {
          setSelectedPartId(null);
          setInspectorOpen(false);
        } else if (showPartsDrawer) setShowPartsDrawer(false);
        return;
      }

      if (isInput) return;

      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && key === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (key === 'v') {
        setTransformMode('select');
      } else if (key === 'g') {
        setTransformMode('translate');
      } else if (key === 'r') {
        setTransformMode('rotate');
      } else if (key === 's') {
        setTransformMode('scale');
      } else if (key === 'f') {
        viewportRef.current?.fitToView();
      } else if (key === 'h') {
        setDockCollapsed((prev) => !prev);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedPartId) {
        handleDeletePart(selectedPartId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeModal,
    desktopViewMenuOpen,
    mobileToolsOpen,
    inspectorOpen,
    selectedPartId,
    showPartsDrawer,
    handleUndo,
    handleRedo,
    handleDeletePart,
    handleSaveProject,
  ]);

  const cameraButtons: Array<{ id: CameraPreset; label: string }> = [
    { id: 'iso', label: 'ایزومتریک' },
    { id: 'front', label: 'روبرو' },
    { id: 'top', label: 'بالا' },
    { id: 'side', label: 'کنار' },
  ];

  const isLightViewport = viewportTheme === 'white';

  const toolItems: Array<{ id: TransformMode; label: string; keyHint: string; icon: typeof MousePointer2 }> = [
    { id: 'select', label: 'انتخاب', keyHint: 'V', icon: MousePointer2 },
    { id: 'translate', label: 'جابجایی', keyHint: 'G', icon: Move3D },
    { id: 'rotate', label: 'چرخش', keyHint: 'R', icon: Rotate3D },
    { id: 'scale', label: 'مقیاس', keyHint: 'S', icon: Scale3D },
  ];

  return (
    <div
      className="relative flex h-dvh w-full flex-col overflow-hidden bg-[#090c11] text-[#f4f7fb]"
      data-part-count={summary.partCount}
      data-project-id={project.id}
    >
      {/* Top Bar — Strict 3-Zone Single-Row Contract */}
      <header className="z-30 flex h-12 shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] bg-[#090c11]/95 px-4 backdrop-blur-md md:h-14 md:gap-8 md:px-6">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => {
            setActiveModal('none');
            viewportRef.current?.fitToView();
          }}
          className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[15px] font-bold tracking-tight text-white transition-colors hover:text-[#fb923c] md:text-base"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#f97316]/15 text-[#f97316]">
            <Box className="h-3.5 w-3.5" />
          </span>
          استودیوی رباتیک
        </button>

        {/* Zone 2: Desktop Primary Navigation (4 concise single-line links) */}
        <nav
          aria-label="منوی اصلی استودیو"
          className="hidden items-center gap-7 text-sm font-medium text-slate-300 md:flex"
        >
          <button
            type="button"
            onClick={handleTogglePartsDrawer}
            className={`shrink-0 whitespace-nowrap border-b-2 py-4 transition-colors ${
              showPartsDrawer
                ? 'border-[#f97316] text-white'
                : 'border-transparent hover:text-white'
            }`}
          >
            قطعات و بدنه
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('ai')}
            className={`shrink-0 whitespace-nowrap border-b-2 py-4 transition-colors ${
              activeModal === 'ai'
                ? 'border-[#f97316] text-white'
                : 'border-transparent hover:text-white'
            }`}
          >
            هوش مصنوعی
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('bom')}
            className={`shrink-0 whitespace-nowrap border-b-2 py-4 transition-colors ${
              activeModal === 'bom'
                ? 'border-[#f97316] text-white'
                : 'border-transparent hover:text-white'
            }`}
          >
            لیست مواد
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('projects')}
            className={`shrink-0 whitespace-nowrap border-b-2 py-4 transition-colors ${
              activeModal === 'projects'
                ? 'border-[#f97316] text-white'
                : 'border-transparent hover:text-white'
            }`}
          >
            پروژه‌ها
          </button>
        </nav>

        {/* Zone 3: Single Primary Action (+ compact Export trigger on mobile only) */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveModal('export')}
            aria-label="ورود و خروج مدل"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#141a24] text-slate-200 transition-colors hover:border-[#f97316]/60 hover:text-white md:hidden"
          >
            <ArrowDownUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleSaveProject()}
            disabled={isSaving}
            className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#f97316] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#ea580c] disabled:opacity-60 md:px-4"
          >
            <Save className="h-3.5 w-3.5" />
            <span>
              {isSaving ? 'در حال ذخیره...' : isDirty ? 'ذخیره تغییرات' : 'ذخیره پروژه'}
            </span>
          </button>
        </div>
      </header>

      {/* Main 3D Studio Canvas Area */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <RobotViewport
          ref={viewportRef}
          parts={project.parts}
          selectedPartId={selectedPartId}
          transformMode={transformMode}
          snapEnabled={snapEnabled}
          explodedAmount={explodedAmount}
          viewportTheme={viewportTheme}
          showGrid={showGrid}
          showCoG={showCoG}
          centerOfGravityMm={summary.centerOfGravityMm}
          onSelectPart={handleSelectPart}
          onTransformPart={handleTransformPart}
          onDropFiles={(files) => void handleImportFiles(files)}
        />

        {/* Minimal Unboxed Project Title & Inline Engineering Metrics Overlay */}
        <div
          className={`pointer-events-auto absolute top-3 right-3 z-10 max-w-[calc(100vw-9.5rem)] rounded-xl px-2.5 py-1.5 transition-all duration-150 md:top-4 md:right-6 md:max-w-[min(420px,calc(100vw-2rem))] ${
            isLightViewport ? 'bg-white/80 backdrop-blur-sm' : 'bg-[#0b0f16]/55 backdrop-blur-[2px]'
          } ${
            showPartsDrawer
              ? `pointer-events-none opacity-0 lg:pointer-events-auto lg:right-[352px] xl:right-[392px] lg:opacity-100 ${
                  inspectorOpen ? 'lg:max-w-[calc(100vw-680px)] xl:max-w-[min(420px,calc(100vw-760px))]' : ''
                }`
              : 'opacity-100'
          }`}
        >
          <label className="group flex cursor-text items-center gap-1.5">
            <input
              type="text"
              aria-label="نام پروژه"
              value={project.name}
              onChange={(e) => {
                setProject((prev) => ({ ...prev, name: e.target.value }));
                setIsDirty(true);
              }}
              className={`w-full min-w-0 bg-transparent text-sm font-semibold outline-none focus:underline focus:decoration-[#f97316] md:text-base ${
                isLightViewport ? 'text-slate-900' : 'text-white'
              }`}
            />
            <Pencil
              aria-hidden="true"
              className={`h-3 w-3 shrink-0 opacity-40 transition-opacity group-hover:opacity-90 ${
                isLightViewport ? 'text-slate-600' : 'text-slate-300'
              }`}
            />
          </label>
          <div
            className={`mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] tabular-nums md:text-xs ${
              isLightViewport ? 'text-slate-600' : 'text-slate-400'
            }`}
          >
            <span>{formatNumber(summary.partCount)} قطعه</span>
            <span aria-hidden="true">·</span>
            <span>{formatNumber(summary.totalMassG)} گرم</span>
            <span aria-hidden="true">·</span>
            <span dir="ltr" className="font-mono-tech inline-block">
              {summary.boundsMm.width}×{summary.boundsMm.depth}×{summary.boundsMm.height} mm
            </span>
          </div>
        </div>

        {/* Floating Quick "+ افزودن قطعه" button whenever Parts drawer is closed */}
        {!showPartsDrawer && (
          <button
            type="button"
            onClick={handleTogglePartsDrawer}
            className="studio-glass absolute top-3 left-3 z-20 flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-white shadow-xl transition-colors hover:bg-[#f97316] md:top-[4.85rem] md:right-6 md:left-auto md:h-10 md:px-3.5"
          >
            <Plus className="h-4 w-4 text-[#fb923c]" />
            <span>افزودن قطعه</span>
          </button>
        )}

        {/* Quick Camera Zoom Controls for trackpad & touch users */}
        <div
          className={`studio-glass absolute left-3 z-20 flex-col gap-0.5 rounded-2xl p-1 shadow-xl transition-all duration-150 md:left-5 ${
            selectedPart && !inspectorOpen && !showPartsDrawer && !mobileToolsOpen
              ? 'bottom-[9.35rem] md:bottom-[9.75rem] lg:bottom-5'
              : 'bottom-[4.75rem] md:bottom-5'
          } ${
            inspectorOpen
              ? 'hidden'
              : mobileToolsOpen || showPartsDrawer
                ? 'hidden lg:flex'
                : 'flex'
          }`}
        >
          <button
            type="button"
            onClick={() => viewportRef.current?.zoomIn()}
            aria-label="بزرگ‌نمایی"
            title="بزرگ‌نمایی"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => viewportRef.current?.zoomOut()}
            aria-label="کوچک‌نمایی"
            title="کوچک‌نمایی"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <div className="mx-1.5 h-px bg-white/[0.08]" aria-hidden="true" />
          <button
            type="button"
            onClick={() => viewportRef.current?.fitToView()}
            aria-label="نمایش کل ربات"
            title="نمایش کل ربات (F)"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>

        {/* Toast Notification */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={`animate-panel-fade fixed top-14 left-1/2 z-50 max-w-[92vw] -translate-x-1/2 truncate rounded-xl border px-4 py-2.5 text-xs font-medium shadow-2xl md:top-[4.25rem] ${
              toast.tone === 'error'
                ? 'border-red-500/40 bg-[#251215]/95 text-red-200'
                : 'border-white/12 bg-[#141b26]/95 text-white backdrop-blur-md'
            }`}
          >
            {toast.message}
          </div>
        )}

        {/* Parts Catalog Side Drawer (Desktop open by default) / Bottom Sheet (Mobile) */}
        {showPartsDrawer && (
          <PartsCatalogDrawer
            parts={project.parts}
            selectedPartId={selectedPartId}
            onAddCatalogItem={handleAddCatalogItem}
            onSelectPart={(id) => handleSelectPart(id)}
            onToggleVisibility={(id) => {
              const target = partsRef.current.find((p) => p.id === id);
              if (!target) return;
              handleUpdatePart(id, { visible: target.visible === false });
            }}
            onDeletePart={handleDeletePart}
            onImportFiles={(files) => void handleImportFiles(files)}
            onClose={() => setShowPartsDrawer(false)}
          />
        )}

        {/* Selected Part Inspector Drawer (Desktop side panel) / Bottom Sheet (Mobile only when user taps Edit) */}
        {selectedPart && inspectorOpen && (
          <PartInspectorDrawer
            part={selectedPart}
            partIndex={selectedPartIndex}
            partCount={project.parts.length}
            onSelectSibling={handleSelectSiblingPart}
            onUpdate={handleUpdatePart}
            onDuplicate={handleDuplicatePart}
            onMirror={handleMirrorPart}
            onDelete={handleDeletePart}
            onSnapToGround={handleSnapToGround}
            onSnapToChassis={handleSnapToChassis}
            onClose={() => {
              setInspectorOpen(false);
              if (window.innerWidth >= 1024) setSelectedPartId(null);
            }}
          />
        )}

        {/* Non-blocking selected part pill on mobile/tablet so users can drag freely and open Edit only when needed */}
        {selectedPart && !inspectorOpen && !showPartsDrawer && !mobileToolsOpen && (
          <div className="pointer-events-none absolute right-3 bottom-[4.75rem] left-3 z-20 flex justify-center md:bottom-[5.25rem] lg:hidden">
            <div className="studio-glass pointer-events-auto flex max-w-full items-center gap-2 rounded-2xl border border-[#f97316]/35 px-3 py-2 shadow-2xl">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#f97316]" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="max-w-[160px] truncate text-xs font-semibold text-white">
                  {selectedPart.name}
                </p>
                <p className="text-[10px] leading-tight text-slate-300">
                  {selectedPart.locked
                    ? 'قفل‌شده'
                    : explodedAmount > 0.001
                      ? 'برای جابجایی، نمای انفجاری را صفر کنید'
                      : transformMode === 'translate'
                        ? 'برای جابجایی، روی قطعه بکشید'
                        : transformMode === 'rotate'
                          ? 'از حلقه‌ها برای چرخش استفاده کنید'
                          : transformMode === 'scale'
                            ? 'از دستگیره‌ها برای تغییر اندازه استفاده کنید'
                            : 'حالت انتخاب فعال است'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectorOpen(true)}
                className="flex h-8 shrink-0 items-center gap-1 rounded-xl bg-[#f97316] px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#ea580c]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>ویرایش</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedPartId(null);
                  setInspectorOpen(false);
                }}
                aria-label="لغو انتخاب قطعه"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-slate-300 hover:bg-white/[0.15] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Mobile Floating Viewport Controls Strip (sits cleanly above mobile tab bar) */}
        <div className="pointer-events-none absolute right-3 bottom-3 left-3 z-20 flex flex-col items-center gap-2 md:hidden">
          {mobileToolsOpen && (
            <div className="animate-sheet-up studio-glass pointer-events-auto w-full max-w-sm space-y-3 rounded-2xl p-3.5 shadow-2xl">
              {/* Exploded view */}
              <div className="flex items-center gap-3">
                <label
                  htmlFor="mobile-exploded-slider"
                  className="shrink-0 text-[11px] font-medium text-slate-300"
                >
                  نمای انفجاری
                </label>
                <input
                  id="mobile-exploded-slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={explodedAmount}
                  onChange={(e) => setExplodedAmount(Number(e.target.value))}
                  className="cad-slider flex-1"
                />
                <span className="font-mono-tech w-9 text-left text-[11px] text-slate-300">
                  {Math.round(explodedAmount * 100)}%
                </span>
              </div>

              {/* Camera presets */}
              <div className="grid grid-cols-5 gap-1">
                {cameraButtons.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => viewportRef.current?.setCameraPreset(cam.id)}
                    className="min-h-[38px] rounded-lg bg-white/[0.05] text-[11px] font-medium text-slate-200 transition-colors active:bg-[#f97316]"
                  >
                    {cam.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => viewportRef.current?.fitToView()}
                  aria-label="نمایش کل ربات"
                  className="flex min-h-[38px] items-center justify-center rounded-lg bg-white/[0.05] text-slate-200 transition-colors active:bg-[#f97316]"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
              </div>

              {/* Scene toggles */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowGrid((prev) => !prev)}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-[11px] font-medium ${
                    showGrid ? 'bg-[#f97316]/20 text-[#fb923c]' : 'bg-white/[0.05] text-slate-300'
                  }`}
                >
                  <Grid3X3 className="h-3.5 w-3.5" />
                  شبکه
                </button>
                <button
                  type="button"
                  onClick={() => setShowCoG((prev) => !prev)}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-[11px] font-medium ${
                    showCoG ? 'bg-[#f97316]/20 text-[#fb923c]' : 'bg-white/[0.05] text-slate-300'
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  مرکز جرم
                </button>
                <select
                  aria-label="پس‌زمینه صحنه"
                  value={viewportTheme}
                  onChange={(e) => setViewportTheme(e.target.value as ViewportTheme)}
                  className="min-h-[38px] rounded-lg border border-white/10 bg-[#0b0f16] px-2 text-center text-[11px] text-slate-200"
                >
                  <option value="graphite">تیره</option>
                  <option value="studio">استودیو</option>
                  <option value="white">روشن</option>
                </select>
              </div>
            </div>
          )}

          {/* Compact single-row mobile tool pill */}
          <div className="studio-glass pointer-events-auto flex w-full max-w-sm items-center justify-between gap-1 rounded-2xl px-2 py-1.5 shadow-2xl">
            <div className="flex items-center gap-0.5">
              {toolItems.map((tool) => {
                const Icon = tool.icon;
                const active = transformMode === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => setTransformMode(tool.id)}
                    aria-label={tool.label}
                    className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                      active ? 'bg-[#f97316] text-white' : 'text-slate-300 active:bg-white/10'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                );
              })}
            </div>
            <div className="h-6 w-px bg-white/10" aria-hidden="true" />
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                aria-label="واگرد"
                className="flex h-10 w-9 items-center justify-center rounded-xl text-slate-300 disabled:opacity-30"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                aria-label="بازگردان"
                className="flex h-10 w-9 items-center justify-center rounded-xl text-slate-300 disabled:opacity-30"
              >
                <Redo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSnapEnabled((prev) => !prev)}
                aria-pressed={snapEnabled}
                aria-label="چسبش به شبکه"
                className={`flex h-10 w-9 items-center justify-center rounded-xl transition-colors ${
                  snapEnabled ? 'bg-[#f97316]/20 text-[#fb923c]' : 'text-slate-300 active:bg-white/10'
                }`}
              >
                <Magnet className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setMobileToolsOpen((prev) => !prev)}
                aria-expanded={mobileToolsOpen}
                aria-label="تنظیمات صحنه"
                className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                  mobileToolsOpen ? 'bg-white/15 text-[#fb923c]' : 'text-slate-300 active:bg-white/10'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Desktop Simplified, Labeled Bottom CAD Dock + Quick Selected-Part Strip */}
        <div className="pointer-events-none absolute right-0 bottom-4 left-0 z-20 hidden flex-col items-center gap-2 px-4 md:flex">
          {/* Selected-part floating quick action strip (hidden on lg+ when Inspector drawer is open to prevent overlapping side drawers) */}
          {selectedPart && !dockCollapsed && !desktopViewMenuOpen && (
            <div
              className={`animate-panel-fade studio-glass pointer-events-auto max-w-[min(700px,92vw)] items-center gap-1 rounded-2xl px-2.5 py-1.5 shadow-2xl ${
                inspectorOpen ? 'flex lg:hidden' : 'flex'
              }`}
            >
              <span className="max-w-[150px] truncate border-l border-white/[0.09] pl-2.5 text-[11px] font-semibold text-white">
                {selectedPart.name}
              </span>
              <button
                type="button"
                disabled={Boolean(selectedPart.locked)}
                onClick={() => handleSnapToGround(selectedPart.id)}
                className="flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ArrowDownToLine className="h-3.5 w-3.5 text-[#f97316]" />
                زمین
              </button>
              <button
                type="button"
                disabled={Boolean(selectedPart.locked)}
                onClick={() => handleSnapToChassis(selectedPart.id)}
                className="flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Layers className="h-3.5 w-3.5 text-[#f97316]" />
                شاسی
              </button>
              <button
                type="button"
                disabled={Boolean(selectedPart.locked)}
                onClick={() =>
                  handleUpdatePart(selectedPart.id, {
                    rotation: rotateStep(selectedPart.rotation, 1, 90),
                  })
                }
                className="flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <RotateCw className="h-3.5 w-3.5 text-[#f97316]" />
                چرخش ۹۰°
              </button>
              <button
                type="button"
                onClick={() => handleMirrorPart(selectedPart.id)}
                className="flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <FlipHorizontal2 className="h-3.5 w-3.5 text-[#f97316]" />
                قرینه
              </button>
              <button
                type="button"
                onClick={() => handleDuplicatePart(selectedPart.id)}
                className="flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <Copy className="h-3.5 w-3.5 text-[#f97316]" />
                کپی
              </button>
              <button
                type="button"
                disabled={Boolean(selectedPart.locked)}
                onClick={() => handleDeletePart(selectedPart.id)}
                aria-label="حذف قطعه انتخاب‌شده"
                className="flex items-center justify-center rounded-lg p-1.5 text-red-300 transition-colors hover:bg-red-500/20 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* View & Scene Popover (Exploded view, Camera presets, Grid, CoG, Backdrop) */}
          {desktopViewMenuOpen && !dockCollapsed && (
            <div className="animate-panel-fade studio-glass pointer-events-auto w-[420px] max-w-[94vw] space-y-3 rounded-2xl p-4 shadow-2xl">
              <div className="flex items-center gap-3">
                <label
                  htmlFor="exploded-slider"
                  className="shrink-0 text-xs font-medium text-slate-200"
                >
                  نمای انفجاری
                </label>
                <input
                  id="exploded-slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={explodedAmount}
                  onChange={(e) => setExplodedAmount(Number(e.target.value))}
                  className="cad-slider flex-1"
                />
                <span className="font-mono-tech w-9 text-left text-xs text-slate-300">
                  {Math.round(explodedAmount * 100)}%
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] text-slate-400">زاویه دوربین</div>
                <div className="grid grid-cols-5 gap-1">
                  {cameraButtons.map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => viewportRef.current?.setCameraPreset(cam.id)}
                      className="min-h-[34px] rounded-lg bg-white/[0.06] text-[11px] font-medium text-slate-200 transition-colors hover:bg-[#f97316] hover:text-white"
                    >
                      {cam.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => viewportRef.current?.fitToView()}
                    title="نمایش کل ربات (F)"
                    aria-label="نمایش کل ربات"
                    className="flex min-h-[34px] items-center justify-center rounded-lg bg-white/[0.06] text-slate-200 transition-colors hover:bg-[#f97316] hover:text-white"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5 border-t border-white/[0.08] pt-3">
                <button
                  type="button"
                  onClick={() => setShowGrid((prev) => !prev)}
                  className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                    showGrid
                      ? 'bg-[#f97316]/20 text-[#fb923c]'
                      : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
                  }`}
                >
                  <Grid3X3 className="h-3.5 w-3.5" />
                  شبکه زمین
                </button>
                <button
                  type="button"
                  onClick={() => setShowCoG((prev) => !prev)}
                  className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                    showCoG
                      ? 'bg-[#f97316]/20 text-[#fb923c]'
                      : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  مرکز جرم
                </button>
                <select
                  aria-label="پس‌زمینه صحنه"
                  value={viewportTheme}
                  onChange={(e) => setViewportTheme(e.target.value as ViewportTheme)}
                  className="min-h-[36px] rounded-lg border border-white/10 bg-[#0b0f16] px-2.5 text-center text-[11px] text-slate-200 focus:border-[#f97316] focus:outline-none"
                >
                  <option value="graphite">پس‌زمینه تیره</option>
                  <option value="studio">استودیو</option>
                  <option value="white">پس‌زمینه روشن</option>
                </select>
              </div>
            </div>
          )}

          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={() => {
                setDockCollapsed((prev) => !prev);
                setDesktopViewMenuOpen(false);
              }}
              aria-expanded={!dockCollapsed}
              className="studio-glass pointer-events-auto mb-1 flex items-center gap-1 rounded-t-lg border-b-0 px-3 py-0.5 text-[10.5px] font-medium text-slate-400 transition-colors hover:text-white"
            >
              {dockCollapsed ? (
                <>
                  <ChevronUp className="h-3 w-3" />
                  نمایش ابزار
                </>
              ) : (
                <>
                  <ChevronDown className="h-3 w-3" />
                  مخفی‌سازی
                </>
              )}
            </button>

            {!dockCollapsed && (
              <div className="studio-glass pointer-events-auto flex max-w-[min(920px,96vw)] items-center gap-2 rounded-2xl px-2.5 py-1.5 shadow-2xl">
                {/* Labeled Primary Transform Tools */}
                <div className="flex shrink-0 items-center gap-1 border-l border-white/[0.08] pl-2">
                  {toolItems.map((tool) => {
                    const Icon = tool.icon;
                    const active = transformMode === tool.id;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => setTransformMode(tool.id)}
                        title={`${tool.label} (${tool.keyHint})`}
                        aria-label={tool.label}
                        className={`flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-[#f97316] text-white'
                            : 'text-slate-300 hover:bg-white/[0.07] hover:text-white'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{tool.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Undo / Redo */}
                <div className="flex shrink-0 items-center gap-0.5 border-l border-white/[0.08] pl-2">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={undoStack.length === 0}
                    title="واگرد (Ctrl+Z)"
                    aria-label="واگرد"
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-30"
                  >
                    <Undo2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={redoStack.length === 0}
                    title="بازگردان (Ctrl+Y)"
                    aria-label="بازگردان"
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-30"
                  >
                    <Redo2 className="h-4 w-4" />
                  </button>
                </div>

                {/* Snap-to-Grid Toggle */}
                <button
                  type="button"
                  onClick={() => setSnapEnabled((prev) => !prev)}
                  aria-pressed={snapEnabled}
                  title="چسبش خودکار به شبکه ۱۰ میلی‌متری و زاویه ۱۵ درجه"
                  className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-medium transition-colors ${
                    snapEnabled
                      ? 'bg-[#f97316]/18 text-[#fb923c]'
                      : 'text-slate-400 hover:bg-white/[0.07] hover:text-white'
                  }`}
                >
                  <Magnet className="h-3.5 w-3.5" />
                  <span>چسبش</span>
                </button>

                {/* View & Scene Menu Toggle */}
                <button
                  type="button"
                  onClick={() => setDesktopViewMenuOpen((prev) => !prev)}
                  aria-expanded={desktopViewMenuOpen}
                  className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-medium transition-colors ${
                    desktopViewMenuOpen
                      ? 'bg-white/15 text-white'
                      : 'text-slate-300 hover:bg-white/[0.07] hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>نما و صحنه</span>
                </button>

                {/* Import / Export */}
                <button
                  type="button"
                  onClick={() => {
                    setDesktopViewMenuOpen(false);
                    setActiveModal('export');
                  }}
                  className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-white/[0.08] px-3 text-xs font-medium text-white transition-colors hover:bg-[#f97316]"
                >
                  <ArrowDownUp className="h-3.5 w-3.5" />
                  ورود / خروج
                </button>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (Thumb Zone, combined sticky height <= 15% of 844px) */}
      <nav
        aria-label="ناوبری موبایل"
        className="pb-safe z-30 grid h-16 shrink-0 grid-cols-5 items-center border-t border-white/[0.08] bg-[#090c11]/95 px-1 backdrop-blur-md md:hidden"
      >
        {[
          {
            id: 'parts',
            label: 'قطعات',
            icon: Layers,
            active: showPartsDrawer,
            onClick: handleTogglePartsDrawer,
          },
          {
            id: 'inspector',
            label: 'ویرایش',
            icon: SlidersHorizontal,
            active: Boolean(selectedPart && inspectorOpen),
            onClick: () => {
              if (selectedPart && inspectorOpen) {
                setInspectorOpen(false);
              } else if (selectedPart) {
                setShowPartsDrawer(false);
                setInspectorOpen(true);
              } else if (project.parts.length > 0) {
                setShowPartsDrawer(false);
                setSelectedPartId(project.parts[0].id);
                setInspectorOpen(true);
              } else {
                showToast('ابتدا یک قطعه اضافه کنید.', 'error');
              }
            },
          },
          {
            id: 'ai',
            label: 'هوش مصنوعی',
            icon: Wand2,
            active: activeModal === 'ai',
            onClick: () => setActiveModal('ai'),
          },
          {
            id: 'bom',
            label: 'مواد',
            icon: ClipboardList,
            active: activeModal === 'bom',
            onClick: () => setActiveModal('bom'),
          },
          {
            id: 'projects',
            label: 'پروژه‌ها',
            icon: FolderKanban,
            active: activeModal === 'projects',
            onClick: () => setActiveModal('projects'),
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
                item.active ? 'text-[#fb923c]' : 'text-slate-400 active:text-white'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="whitespace-nowrap text-[10px] font-medium leading-none">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      {activeModal === 'ai' && (
        <AiBlueprintPanel
          onApplyBlueprint={handleApplyBlueprint}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'bom' && (
        <BomPanel
          project={project}
          summary={summary}
          showCoG={showCoG}
          onToggleCoG={() => setShowCoG((prev) => !prev)}
          onAddCustomBom={handleAddCustomBom}
          onDeleteCustomBom={handleDeleteCustomBom}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'projects' && (
        <ProjectsModal
          projects={projectsList}
          isLoading={isLoadingProjects}
          activeProjectId={project.id}
          authStatus={authStatus}
          onSetupPassword={handleSetupAdmin}
          onLogin={handleLoginAdmin}
          onLogout={handleLogoutAdmin}
          onDownloadMysqlBackup={() => void handleDownloadMysql()}
          onLoadProject={(id) => void handleLoadProject(id)}
          onDeleteProject={(id) => void handleDeleteProject(id)}
          onCreateFromTemplate={handleCreateFromTemplate}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'export' && (
        <ExportModal
          projectName={project.name}
          onDownloadMysqlBackup={() => void handleDownloadMysql(project.id)}
          onExportStl={() => {
            const ok = viewportRef.current?.exportStl(`${project.id}.stl`);
            if (ok) showToast('فایل STL دانلود شد.');
            else showToast('هیچ قطعه نمایش‌داده‌شده‌ای برای خروجی وجود ندارد.', 'error');
          }}
          onExportObj={() => {
            const ok = viewportRef.current?.exportObj(`${project.id}.obj`);
            if (ok) showToast('فایل OBJ دانلود شد.');
            else showToast('هیچ قطعه نمایش‌داده‌شده‌ای برای خروجی وجود ندارد.', 'error');
          }}
          onExportGlb={() => {
            void viewportRef.current
              ?.exportGlb(`${project.id}.glb`)
              .then((ok) => {
                if (ok) showToast('فایل GLB دانلود شد.');
                else showToast('هیچ قطعه نمایش‌داده‌شده‌ای برای خروجی وجود ندارد.', 'error');
              })
              .catch(() => showToast('خطا در تولید فایل GLB.', 'error'));
          }}
          onExportJson={() => {
            const json = serializeProjectBlueprint(project);
            triggerDownload(
              new Blob([json], { type: 'application/json;charset=utf-8' }),
              `${project.id}.json`,
            );
            showToast('فایل پروژه JSON دانلود شد.');
          }}
          onExportCsv={() => {
            const csv = buildBomCsv(buildBomRows(project.parts, project.customBom), project.name);
            triggerDownload(
              new Blob([csv], { type: 'text/csv;charset=utf-8' }),
              `${project.id}-bom.csv`,
            );
            showToast('فایل لیست مواد CSV دانلود شد.');
          }}
          onExportPng={() => {
            viewportRef.current?.capturePng(`${project.id}.png`);
            showToast('تصویر رندر PNG ذخیره شد.');
          }}
          onImportFiles={(files) => void handleImportFiles(files)}
          onClose={() => setActiveModal('none')}
        />
      )}
    </div>
  );
}
