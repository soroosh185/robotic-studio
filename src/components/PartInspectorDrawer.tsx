import { useState } from 'react';
import {
  AlignCenterHorizontal,
  ArrowDownToLine,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Layers,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  formatNumber,
  MATERIAL_LIST,
  SCENE_UNIT_TO_MM,
} from '../robotics/catalog';
import {
  centerPositionOnAxis,
  nudgePositionMm,
  rotateStep,
  setRotationAxis,
} from '../robotics/spatial';
import type { MaterialId, RobotPart } from '../robotics/types';

interface PartInspectorDrawerProps {
  part: RobotPart;
  partIndex: number;
  partCount: number;
  onSelectSibling: (direction: 'prev' | 'next') => void;
  onUpdate: (id: string, patch: Partial<RobotPart>) => void;
  onDuplicate: (id: string) => void;
  onMirror: (id: string) => void;
  onDelete: (id: string) => void;
  onSnapToGround: (id: string) => void;
  onSnapToChassis: (id: string) => void;
  onClose: () => void;
}

const COLOR_SWATCHES = [
  { hex: '#252d3a', label: 'ذغالی' },
  { hex: '#b8c2ce', label: 'آلومینیوم' },
  { hex: '#f97316', label: 'نارنجی' },
  { hex: '#ef4444', label: 'قرمز' },
  { hex: '#2563eb', label: 'آبی' },
  { hex: '#10b981', label: 'سبز' },
  { hex: '#eab308', label: 'زرد' },
  { hex: '#c9a14a', label: 'برنجی' },
];

const AXIS_META = [
  { axis: 0 as const, code: 'X', label: 'چپ / راست', color: 'text-red-400', canCenter: true },
  { axis: 1 as const, code: 'Y', label: 'ارتفاع از زمین', color: 'text-emerald-400', canCenter: false },
  { axis: 2 as const, code: 'Z', label: 'جلو / عقب', color: 'text-sky-400', canCenter: true },
];

export function PartInspectorDrawer({
  part,
  partIndex,
  partCount,
  onSelectSibling,
  onUpdate,
  onDuplicate,
  onMirror,
  onDelete,
  onSnapToGround,
  onSnapToChassis,
  onClose,
}: PartInspectorDrawerProps) {
  const [stepMm, setStepMm] = useState<5 | 10 | 25>(10);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const isLocked = Boolean(part.locked);

  const posMm: [number, number, number] = [
    Math.round(part.position[0] * SCENE_UNIT_TO_MM),
    Math.round(part.position[1] * SCENE_UNIT_TO_MM),
    Math.round(part.position[2] * SCENE_UNIT_TO_MM),
  ];

  const updatePosMm = (axis: 0 | 1 | 2, rawValue: string) => {
    const num = Number(rawValue);
    if (!Number.isFinite(num)) return;
    const clampedMm = Math.max(-5000, Math.min(5000, axis === 1 ? Math.max(0, num) : num));
    const next: [number, number, number] = [...part.position];
    next[axis] = clampedMm / SCENE_UNIT_TO_MM;
    onUpdate(part.id, { position: next });
  };

  const updateRot = (axis: 0 | 1 | 2, rawValue: string) => {
    const num = Number(rawValue);
    if (!Number.isFinite(num)) return;
    const clampedDeg = Math.max(-360, Math.min(360, num));
    const next: [number, number, number] = [...part.rotation];
    next[axis] = clampedDeg;
    onUpdate(part.id, { rotation: next });
  };

  const updateDim = (key: 'width' | 'height' | 'depth', rawValue: string) => {
    const num = Number(rawValue);
    if (!Number.isFinite(num)) return;
    const minMm = key === 'height' ? 2 : 5;
    const clamped = Math.max(minMm, Math.min(2500, num));
    onUpdate(part.id, {
      dimensionsMm: {
        ...part.dimensionsMm,
        [key]: clamped,
      },
    });
  };

  return (
    <>
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 z-30 bg-black/55 backdrop-blur-[2px] lg:hidden"
      />

      <aside
        aria-label="ویژگی‌های قطعه انتخاب‌شده"
        className="animate-sheet-up lg:animate-drawer-left studio-glass pb-safe fixed right-0 bottom-0 left-0 z-40 flex max-h-[80dvh] w-full flex-col overflow-hidden rounded-t-3xl shadow-2xl lg:top-[4.5rem] lg:right-auto lg:bottom-24 lg:left-5 lg:z-20 lg:max-h-none lg:w-[292px] lg:rounded-2xl xl:w-[320px]"
      >
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 pb-1 lg:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {/* Header with Prev/Next Part Switcher */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold text-white">ویرایش قطعه</h2>
            <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
              {CATEGORY_LABELS[part.category]}
              <span aria-hidden="true"> · </span>
              {formatNumber(partIndex + 1)} از {formatNumber(partCount)}
              {part.locked ? ' · قفل‌شده' : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {partCount > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => onSelectSibling('prev')}
                  aria-label="قطعه قبلی"
                  title="قطعه قبلی"
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.05] text-slate-300 transition-colors hover:bg-white/[0.12] hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onSelectSibling('next')}
                  aria-label="قطعه بعدی"
                  title="قطعه بعدی"
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.05] text-slate-300 transition-colors hover:bg-white/[0.12] hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن پنل ویژگی‌ها"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="cad-scroll flex-1 space-y-4 overflow-y-auto px-4 py-3.5 text-xs">
          {/* Name & Visibility/Lock */}
          <div className="flex items-center gap-1.5">
            <input
              id="part-name-input"
              aria-label="نام قطعه"
              type="text"
              value={part.name}
              onChange={(e) => onUpdate(part.id, { name: e.target.value })}
              className="h-9 min-w-0 flex-1 rounded-xl border border-white/[0.09] bg-[#090c11]/85 px-3 text-xs font-medium text-white focus:border-[#f97316] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => onUpdate(part.id, { visible: part.visible === false })}
              title={part.visible === false ? 'نمایش قطعه' : 'مخفی کردن قطعه'}
              aria-label={part.visible === false ? 'نمایش قطعه' : 'مخفی کردن قطعه'}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                part.visible === false
                  ? 'bg-[#f97316]/20 text-[#fb923c]'
                  : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1] hover:text-white'
              }`}
            >
              {part.visible === false ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => onUpdate(part.id, { locked: !part.locked })}
              title={part.locked ? 'باز کردن قفل' : 'قفل کردن جابجایی'}
              aria-label={part.locked ? 'باز کردن قفل' : 'قفل کردن جابجایی'}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                part.locked
                  ? 'bg-[#f97316]/20 text-[#fb923c]'
                  : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1] hover:text-white'
              }`}
            >
              {part.locked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
            </button>
          </div>

          {/* One-Click Placement Actions with Clear Persian Labels */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={isLocked}
              onClick={() => onSnapToGround(part.id)}
              className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-white/[0.05] px-2.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/[0.1] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowDownToLine className="h-3.5 w-3.5 text-[#f97316]" />
              روی زمین
            </button>
            <button
              type="button"
              disabled={isLocked}
              onClick={() => onSnapToChassis(part.id)}
              className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-white/[0.05] px-2.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/[0.1] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Layers className="h-3.5 w-3.5 text-[#f97316]" />
              روی شاسی
            </button>
            <button
              type="button"
              onClick={() => onMirror(part.id)}
              className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-white/[0.05] px-2.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/[0.1] hover:text-white"
            >
              <FlipHorizontal2 className="h-3.5 w-3.5 text-[#f97316]" />
              قرینه‌سازی
            </button>
            <button
              type="button"
              onClick={() => onDuplicate(part.id)}
              className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-white/[0.05] px-2.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/[0.1] hover:text-white"
            >
              <Copy className="h-3.5 w-3.5 text-[#f97316]" />
              کپی قطعه
            </button>
          </div>

          <fieldset disabled={isLocked} className="space-y-4 disabled:opacity-55">
          {/* Easy Position Steppers (mm) */}
          <div className="space-y-2.5 border-t border-white/[0.07] pt-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-200">جابجایی دقیق (mm)</span>
              <div className="flex items-center gap-0.5 rounded-lg bg-[#090c11]/85 p-0.5">
                {([5, 10, 25] as const).map((step) => (
                  <button
                    key={step}
                    type="button"
                    onClick={() => setStepMm(step)}
                    className={`rounded-md px-2 py-0.5 font-mono-tech text-[10px] transition-colors ${
                      stepMm === step
                        ? 'bg-[#f97316] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {step}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              {AXIS_META.map(({ axis, code, label, color, canCenter }) => (
                <div key={code} className="space-y-1">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="text-slate-400">
                      <span className={`font-mono-tech font-semibold ${color}`}>{code}</span>
                      {' · '}
                      {label}
                    </span>
                    {canCenter && posMm[axis] !== 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdate(part.id, { position: centerPositionOnAxis(part.position, axis) })
                        }
                        className="flex items-center gap-1 text-[10px] text-[#fb923c] hover:text-white"
                      >
                        <AlignCenterHorizontal className="h-3 w-3" />
                        وسط
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1" dir="ltr">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate(part.id, {
                          position: nudgePositionMm(part.position, axis, -stepMm),
                        })
                      }
                      aria-label={`کاهش ${label} به اندازه ${stepMm} میلی‌متر`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-slate-200 transition-colors hover:bg-[#f97316] hover:text-white"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="number"
                      step={stepMm}
                      value={posMm[axis]}
                      onChange={(e) => updatePosMm(axis, e.target.value)}
                      aria-label={`موقعیت ${label}`}
                      className="cad-num font-mono-tech h-9 min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-[#090c11]/85 px-2 text-center text-xs text-white focus:border-[#f97316] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate(part.id, {
                          position: nudgePositionMm(part.position, axis, stepMm),
                        })
                      }
                      aria-label={`افزایش ${label} به اندازه ${stepMm} میلی‌متر`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-slate-200 transition-colors hover:bg-[#f97316] hover:text-white"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Easy Rotation Controls */}
          <div className="space-y-2.5 border-t border-white/[0.07] pt-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-200">چرخش (درجه)</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onUpdate(part.id, { rotation: rotateStep(part.rotation, 1, -90) })}
                  title="چرخش ۹۰ درجه به چپ"
                  className="flex h-7 items-center gap-1 rounded-lg bg-white/[0.06] px-2 text-[10px] font-medium text-slate-200 transition-colors hover:bg-[#f97316] hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  ۹۰°
                </button>
                <button
                  type="button"
                  onClick={() => onUpdate(part.id, { rotation: rotateStep(part.rotation, 1, 90) })}
                  title="چرخش ۹۰ درجه به راست"
                  className="flex h-7 items-center gap-1 rounded-lg bg-white/[0.06] px-2 text-[10px] font-medium text-slate-200 transition-colors hover:bg-[#f97316] hover:text-white"
                >
                  <RotateCw className="h-3 w-3" />
                  ۹۰°
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1" dir="ltr">
              {[0, 90, 180, -90].map((deg) => {
                const active = Math.round(part.rotation[1]) === deg;
                return (
                  <button
                    key={deg}
                    type="button"
                    onClick={() =>
                      onUpdate(part.id, { rotation: setRotationAxis(part.rotation, 1, deg) })
                    }
                    className={`min-h-[30px] rounded-lg font-mono-tech text-[10.5px] font-medium transition-colors ${
                      active
                        ? 'bg-[#f97316] text-white'
                        : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
                    }`}
                  >
                    {deg}°
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-2" dir="ltr">
              {(['RX', 'RY', 'RZ'] as const).map((axis, idx) => (
                <label
                  key={axis}
                  className="flex h-9 items-center overflow-hidden rounded-xl border border-white/[0.08] bg-[#090c11]/85 focus-within:border-[#f97316]"
                >
                  <span className={`px-1.5 text-[10px] font-semibold ${AXIS_META[idx].color}`}>
                    {axis}
                  </span>
                  <input
                    type="number"
                    step={15}
                    value={Math.round(part.rotation[idx])}
                    onChange={(e) => updateRot(idx as 0 | 1 | 2, e.target.value)}
                    className="cad-num font-mono-tech w-full bg-transparent pr-1.5 text-center text-xs text-white focus:outline-none"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Parametric Dimensions (mm) */}
          {part.type !== 'imported_mesh' && part.dimensionsMm && (
            <div className="space-y-2 border-t border-white/[0.07] pt-3.5">
              <div className="text-[11px] font-semibold text-slate-200">اندازه قطعه (میلی‌متر)</div>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { key: 'width', label: 'عرض', min: 5, fallback: 60 },
                  { key: 'height', label: 'ارتفاع', min: 2, fallback: 30 },
                  { key: 'depth', label: 'طول', min: 5, fallback: 60 },
                ] as const).map((d) => (
                  <label key={d.key} className="block">
                    <span className="mb-1 block text-[10px] text-slate-400">{d.label}</span>
                    <input
                      type="number"
                      min={d.min}
                      max={2500}
                      value={Math.round(part.dimensionsMm?.[d.key] ?? d.fallback)}
                      onChange={(e) => updateDim(d.key, e.target.value)}
                      className="cad-num font-mono-tech h-9 w-full rounded-xl border border-white/[0.08] bg-[#090c11]/85 px-2 text-center text-xs text-white focus:border-[#f97316] focus:outline-none"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
          </fieldset>

          {/* Material & Color */}
          <div className="space-y-2.5 border-t border-white/[0.07] pt-3.5">
            <label className="block text-[11px] font-semibold text-slate-200" htmlFor="part-material-select">
              جنس و رنگ
            </label>
            <select
              id="part-material-select"
              value={part.material}
              onChange={(e) => onUpdate(part.id, { material: e.target.value as MaterialId, color: undefined })}
              className="h-9 w-full rounded-xl border border-white/[0.08] bg-[#090c11]/85 px-3 text-xs text-white focus:border-[#f97316] focus:outline-none"
            >
              {MATERIAL_LIST.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap items-center justify-between gap-2">
              {COLOR_SWATCHES.map((swatch) => {
                const selected = part.color?.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    title={swatch.label}
                    aria-label={`انتخاب رنگ ${swatch.label}`}
                    onClick={() => onUpdate(part.id, { color: swatch.hex })}
                    style={{ backgroundColor: swatch.hex }}
                    className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${
                      selected ? 'scale-110 border-white shadow-md' : 'border-white/15'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Collapsible Advanced Engineering Specs so panel stays calm & simple */}
          <div className="border-t border-white/[0.07] pt-3">
            <button
              type="button"
              onClick={() => setShowAdvanced((prev) => !prev)}
              aria-expanded={showAdvanced}
              className="flex w-full items-center justify-between py-1 text-[11px] font-medium text-slate-300 transition-colors hover:text-white"
            >
              <span>مشخصات مهندسی (وزن، جریان، قیمت)</span>
              <ChevronDown
                className={`h-4 w-4 text-slate-400 transition-transform ${
                  showAdvanced ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showAdvanced && (
              <div className="mt-2.5 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="mb-1 block text-[10px] text-slate-400">جرم (گرم)</span>
                    <input
                      type="number"
                      min={0}
                      value={part.massG}
                      onChange={(e) => onUpdate(part.id, { massG: Math.max(0, Number(e.target.value) || 0) })}
                      className="cad-num font-mono-tech h-9 w-full rounded-xl border border-white/[0.08] bg-[#090c11]/85 px-2.5 text-xs text-white focus:border-[#f97316] focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] text-slate-400">جریان (mA)</span>
                    <input
                      type="number"
                      min={0}
                      value={part.powerMa}
                      onChange={(e) => onUpdate(part.id, { powerMa: Math.max(0, Number(e.target.value) || 0) })}
                      className="cad-num font-mono-tech h-9 w-full rounded-xl border border-white/[0.08] bg-[#090c11]/85 px-2.5 text-xs text-white focus:border-[#f97316] focus:outline-none"
                    />
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-400">قیمت واحد (تومان)</span>
                  <input
                    type="number"
                    min={0}
                    step={10000}
                    value={part.unitPriceToman}
                    onChange={(e) =>
                      onUpdate(part.id, { unitPriceToman: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="cad-num font-mono-tech h-9 w-full rounded-xl border border-white/[0.08] bg-[#090c11]/85 px-2.5 text-xs text-white focus:border-[#f97316] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-400">یادداشت فنی</span>
                  <input
                    type="text"
                    value={part.notes || ''}
                    onChange={(e) => onUpdate(part.id, { notes: e.target.value })}
                    placeholder="مثلاً: نصب با پیچ M3x12"
                    className="h-9 w-full rounded-xl border border-white/[0.08] bg-[#090c11]/85 px-2.5 text-xs text-white placeholder:text-slate-500 focus:border-[#f97316] focus:outline-none"
                  />
                </label>
              </div>
            )}
          </div>
        </div>

        {/* Footer Delete */}
        <div className="border-t border-white/[0.08] p-3">
          <button
            type="button"
            disabled={isLocked}
            onClick={() => onDelete(part.id)}
            className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-4 w-4" />
            {isLocked ? 'برای حذف ابتدا قفل را باز کنید' : 'حذف قطعه'}
          </button>
        </div>
      </aside>
    </>
  );
}
