import { useState } from 'react';
import {
  Crosshair,
  Download,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildBomCsv,
  buildBomRows,
  CATEGORY_LABELS,
  formatNumber,
  generateId,
} from '../robotics/catalog';
import { triggerDownload } from '../robotics/io';
import type {
  CustomBomEntry,
  EngineeringSummary,
  PartCategory,
  RobotProject,
} from '../robotics/types';

interface BomPanelProps {
  project: RobotProject;
  summary: EngineeringSummary;
  showCoG: boolean;
  onToggleCoG: () => void;
  onAddCustomBom: (entry: CustomBomEntry) => void;
  onDeleteCustomBom: (id: string) => void;
  onClose: () => void;
}

const CAT_COLORS: Record<PartCategory, string> = {
  chassis: '#64748b',
  drive: '#f97316',
  sensor: '#38bdf8',
  electronics: '#10b981',
  custom: '#a855f7',
};

export function BomPanel({
  project,
  summary,
  showCoG,
  onToggleCoG,
  onAddCustomBom,
  onDeleteCustomBom,
  onClose,
}: BomPanelProps) {
  const rows = buildBomRows(project.parts, project.customBom);

  const [label, setLabel] = useState('');
  const [category, setCategory] = useState<PartCategory>('electronics');
  const [quantity, setQuantity] = useState(1);
  const [unitMassG, setUnitMassG] = useState(15);
  const [powerMa, setPowerMa] = useState(0);
  const [unitPriceToman, setUnitPriceToman] = useState(50000);
  const [notes, setNotes] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    onAddCustomBom({
      id: generateId('bom'),
      label: label.trim(),
      category,
      quantity: Math.max(1, Math.round(quantity) || 1),
      unitMassG: Math.max(0, unitMassG || 0),
      unitPriceToman: Math.max(0, unitPriceToman || 0),
      powerMa: Math.max(0, powerMa || 0),
      notes: notes.trim(),
    });
    setLabel('');
    setNotes('');
    setPowerMa(0);
  };

  const handleDownloadCsv = () => {
    const csv = buildBomCsv(rows, project.name);
    triggerDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `${project.id}-bom.csv`,
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="لیست مواد و تحلیل مهندسی"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/72 backdrop-blur-[3px] md:items-center md:p-5"
    >
      <div className="animate-sheet-up md:animate-panel-fade studio-sheet pb-safe flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl shadow-2xl md:max-h-[88vh] md:rounded-2xl">
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 pb-1 md:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="border-b border-white/[0.08] px-5 py-4 md:px-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-semibold text-white md:text-base">
                لیست مواد (BOM) و تحلیل مهندسی
              </h2>
              <p className="mt-0.5 truncate text-[11px] text-slate-400 md:text-xs">{project.name}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={onToggleCoG}
                className={`hidden min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-medium transition-colors sm:flex ${
                  showCoG
                    ? 'border-[#f97316] bg-[#f97316]/15 text-[#fb923c]'
                    : 'border-white/10 bg-[#161d28] text-slate-200 hover:border-white/25'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                نمایش مرکز جرم
              </button>
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="hidden min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#f97316] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#ea580c] sm:flex"
              >
                <Download className="h-3.5 w-3.5" />
                خروجی CSV
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="بستن لیست مواد"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Mobile compact action row */}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:hidden">
            <button
              type="button"
              onClick={onToggleCoG}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border text-xs font-medium transition-colors ${
                showCoG
                  ? 'border-[#f97316] bg-[#f97316]/15 text-[#fb923c]'
                  : 'border-white/10 bg-[#161d28] text-slate-200'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              نمایش مرکز جرم
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#f97316] text-xs font-semibold text-white transition-colors active:bg-[#ea580c]"
            >
              <Download className="h-3.5 w-3.5" />
              خروجی CSV
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="cad-scroll flex-1 space-y-6 overflow-y-auto p-5 md:p-6">
          {/* Unboxed KPI Engineering Strip */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-5 border-b border-white/[0.08] pb-5 md:grid-cols-4">
            <div>
              <div className="text-[11px] text-slate-400">وزن کل</div>
              <div className="mt-1 text-xl font-semibold text-white tabular-nums">
                {formatNumber(summary.totalMassG)}{' '}
                <span className="text-xs font-normal text-slate-400">گرم</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">ابعاد کلی (mm)</div>
              <div dir="ltr" className="font-mono-tech mt-1 inline-block text-base font-semibold text-white md:text-lg">
                {summary.boundsMm.width}×{summary.boundsMm.depth}×{summary.boundsMm.height}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">مرکز جرم (mm)</div>
              <div dir="ltr" className="font-mono-tech mt-1 inline-block text-sm font-semibold text-[#fb923c]">
                ({summary.centerOfGravityMm[0]}, {summary.centerOfGravityMm[1]},{' '}
                {summary.centerOfGravityMm[2]})
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">برآورد هزینه کل</div>
              <div className="mt-1 text-xl font-semibold text-white tabular-nums">
                {formatNumber(summary.estimatedCostToman)}{' '}
                <span className="text-xs font-normal text-slate-400">تومان</span>
              </div>
            </div>
          </div>

          {/* Mass Distribution Bar */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
              <span>توزیع وزن بر اساس زیرسیستم</span>
              <span className="tabular-nums text-slate-400">
                جریان مصرفی:{' '}
                <strong dir="ltr" className="font-mono-tech inline-block text-white">
                  {formatNumber(summary.totalPowerMa)} mA
                </strong>
              </span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
              {(Object.keys(summary.massByCategory) as PartCategory[]).map((cat) => {
                const mass = summary.massByCategory[cat];
                const pct = summary.totalMassG > 0 ? (mass / summary.totalMassG) * 100 : 0;
                if (pct <= 0) return null;
                return (
                  <div
                    key={cat}
                    title={`${CATEGORY_LABELS[cat]}: ${Math.round(mass)}g (${Math.round(pct)}%)`}
                    style={{ width: `${pct}%`, backgroundColor: CAT_COLORS[cat] }}
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-slate-400 tabular-nums">
              {(Object.keys(summary.massByCategory) as PartCategory[])
                .filter((cat) => summary.massByCategory[cat] > 0)
                .map((cat) => (
                  <span key={cat} className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 rounded-sm"
                      style={{ backgroundColor: CAT_COLORS[cat] }}
                    />
                    {CATEGORY_LABELS[cat]}: {formatNumber(summary.massByCategory[cat])} گرم
                  </span>
                ))}
            </div>
          </div>

          {/* Mobile Card List (< md) */}
          <div className="divide-y divide-white/[0.07] md:hidden">
            {rows.map((row) => (
              <div key={row.key} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-white">{row.label}</div>
                  {row.notes && (
                    <div className="mt-0.5 truncate text-[11px] text-slate-500">{row.notes}</div>
                  )}
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 tabular-nums">
                    <span>{CATEGORY_LABELS[row.category]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatNumber(row.quantity)} عدد</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatNumber(row.totalMassG)} گرم</span>
                    {row.totalPowerMa > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatNumber(row.totalPowerMa)} mA</span>
                      </>
                    )}
                  </div>
                  <div className="mt-1 text-xs font-medium text-[#fb923c] tabular-nums">
                    {formatNumber(row.totalPriceToman)} تومان
                  </div>
                </div>
                {row.isCustom && row.customId && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomBom(row.customId!)}
                    aria-label={`حذف ${row.label}`}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-red-500/20 hover:text-red-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden overflow-x-auto rounded-xl border border-white/[0.08] md:block">
            <table className="w-full min-w-[680px] text-right text-xs">
              <thead className="border-b border-white/[0.08] bg-[#090c11] text-[11px] text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">نام قطعه</th>
                  <th className="px-3 py-3 font-medium">دسته</th>
                  <th className="px-3 py-3 font-medium">تعداد</th>
                  <th className="px-3 py-3 font-medium">وزن کل (g)</th>
                  <th className="px-3 py-3 font-medium">جریان (mA)</th>
                  <th className="px-3 py-3 font-medium">قیمت واحد</th>
                  <th className="px-3 py-3 font-medium">قیمت کل (تومان)</th>
                  <th className="px-3 py-3 font-medium">نوع</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {rows.map((row) => (
                  <tr key={row.key} className="transition-colors hover:bg-white/[0.03]">
                    <td className="px-4 py-3 font-medium text-white">
                      {row.label}
                      {row.notes && (
                        <div className="mt-0.5 text-[10px] font-normal text-slate-500">
                          {row.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-slate-300">
                      {CATEGORY_LABELS[row.category]}
                    </td>
                    <td className="px-3 py-3 tabular-nums text-white">
                      {formatNumber(row.quantity)}
                    </td>
                    <td className="px-3 py-3 tabular-nums text-slate-200">
                      {formatNumber(row.totalMassG)}
                    </td>
                    <td className="px-3 py-3 tabular-nums text-slate-300">
                      {formatNumber(row.totalPowerMa)}
                    </td>
                    <td className="px-3 py-3 tabular-nums text-slate-300">
                      {formatNumber(row.unitPriceToman)}
                    </td>
                    <td className="px-3 py-3 font-semibold tabular-nums text-white">
                      {formatNumber(row.totalPriceToman)}
                    </td>
                    <td className="px-3 py-3">
                      {row.isCustom && row.customId ? (
                        <button
                          type="button"
                          onClick={() => onDeleteCustomBom(row.customId!)}
                          aria-label={`حذف ${row.label}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-500/20 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-500">سه‌بعدی</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Add Custom BOM Item (properly labeled, now includes powerMa!) */}
          <form
            onSubmit={handleAdd}
            className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#090c11]/75 p-4"
          >
            <div className="text-xs font-semibold text-white">افزودن قلم مصرفی یا خریدنی خارج از مدل</div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
              <label className="block md:col-span-2">
                <span className="mb-1 block text-[10px] text-slate-400">نام قطعه / مورد</span>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="مثلاً کابل سیلیکونی، پیچ M3"
                  className="h-9 w-full rounded-xl border border-white/[0.09] bg-[#0f141c] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[#f97316] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] text-slate-400">دسته</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as PartCategory)}
                  className="h-9 w-full rounded-xl border border-white/[0.09] bg-[#0f141c] px-2.5 text-xs text-white focus:border-[#f97316] focus:outline-none"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] text-slate-400">تعداد</span>
                <input
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                  className="cad-num font-mono-tech h-9 w-full rounded-xl border border-white/[0.09] bg-[#0f141c] px-2.5 text-xs text-white focus:border-[#f97316] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] text-slate-400">وزن واحد (g)</span>
                <input
                  type="number"
                  min={0}
                  value={unitMassG}
                  onChange={(e) => setUnitMassG(Math.max(0, Number(e.target.value) || 0))}
                  className="cad-num font-mono-tech h-9 w-full rounded-xl border border-white/[0.09] bg-[#0f141c] px-2.5 text-xs text-white focus:border-[#f97316] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] text-slate-400">جریان (mA)</span>
                <input
                  type="number"
                  min={0}
                  value={powerMa}
                  onChange={(e) => setPowerMa(Math.max(0, Number(e.target.value) || 0))}
                  className="cad-num font-mono-tech h-9 w-full rounded-xl border border-white/[0.09] bg-[#0f141c] px-2.5 text-xs text-white focus:border-[#f97316] focus:outline-none"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
              <label className="block md:col-span-2">
                <span className="mb-1 block text-[10px] text-slate-400">قیمت واحد (تومان)</span>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  value={unitPriceToman}
                  onChange={(e) => setUnitPriceToman(Math.max(0, Number(e.target.value) || 0))}
                  className="cad-num font-mono-tech h-9 w-full rounded-xl border border-white/[0.09] bg-[#0f141c] px-3 text-xs text-white focus:border-[#f97316] focus:outline-none"
                />
              </label>
              <label className="block md:col-span-3">
                <span className="mb-1 block text-[10px] text-slate-400">یادداشت یا تامین‌کننده</span>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="توضیح کوتاه یا کد کالا"
                  className="h-9 w-full rounded-xl border border-white/[0.09] bg-[#0f141c] px-3 text-xs text-white placeholder:text-slate-500 focus:border-[#f97316] focus:outline-none"
                />
              </label>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#f97316] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#ea580c] md:h-9"
                >
                  <Plus className="h-3.5 w-3.5" />
                  افزودن
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
