import { useRef } from 'react';
import {
  Box,
  Camera,
  Database,
  Download,
  FileCode2,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';

interface ExportModalProps {
  projectName: string;
  onExportStl: () => void;
  onExportObj: () => void;
  onExportGlb: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onExportPng: () => void;
  onDownloadMysqlBackup: () => void;
  onImportFiles: (files: FileList) => void;
  onClose: () => void;
}

export function ExportModal({
  projectName,
  onExportStl,
  onExportObj,
  onExportGlb,
  onExportJson,
  onExportCsv,
  onExportPng,
  onDownloadMysqlBackup,
  onImportFiles,
  onClose,
}: ExportModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const export3dItems = [
    {
      label: 'خروجی STL',
      desc: 'پرینت سه‌بعدی (Cura / PrusaSlicer)',
      icon: Box,
      onClick: onExportStl,
    },
    {
      label: 'خروجی GLB',
      desc: 'مدل کامل PBR برای وب و Blender',
      icon: Box,
      onClick: onExportGlb,
    },
    {
      label: 'خروجی OBJ',
      desc: 'مناسب نرم‌افزارهای مهندسی CAD',
      icon: Box,
      onClick: onExportObj,
    },
  ];

  const exportDataItems = [
    {
      label: 'پروژه JSON',
      desc: 'مختصات، متریال، وزن و BOM',
      icon: FileCode2,
      onClick: onExportJson,
    },
    {
      label: 'لیست مواد CSV',
      desc: 'سازگار با اکسل و گوگل شیت',
      icon: FileSpreadsheet,
      onClick: onExportCsv,
    },
    {
      label: 'تصویر PNG',
      desc: 'رندر فعلی نمای استودیو',
      icon: Camera,
      onClick: onExportPng,
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ورود و خروج مدل‌های سه‌بعدی و فایل‌ها"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/72 backdrop-blur-[3px] md:items-center md:p-5"
    >
      <div className="animate-sheet-up md:animate-panel-fade studio-sheet pb-safe flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl shadow-2xl md:max-h-[88vh] md:rounded-2xl">
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 pb-1 md:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4 md:px-6">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-white md:text-base">
              ورود و خروج مدل و داده‌ها
            </h2>
            <p className="mt-0.5 truncate text-[11px] text-slate-400 md:text-xs">{projectName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره ورود و خروج"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body (Bug fix: previously lacked overflow-y-auto and clipped on mobile) */}
        <div className="cad-scroll flex-1 space-y-5 overflow-y-auto p-5 md:p-6">
          {/* Import Dropzone */}
          <div>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".stl,.obj,.glb,.gltf,.json"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onImportFiles(e.target.files);
                  e.target.value = '';
                  onClose();
                }
              }}
            />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex min-h-[76px] w-full items-center justify-center gap-3.5 rounded-2xl border border-dashed border-white/20 bg-[#090c11]/85 px-4 py-4 text-right text-xs font-medium text-white transition-colors hover:border-[#f97316] hover:bg-[#f97316]/[0.05]"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f97316]/15 text-[#fb923c]">
                <Upload className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="font-semibold">ورود فایل مدل سه‌بعدی یا پروژه</div>
                <div className="mt-0.5 text-[11px] font-normal text-slate-400">
                  پشتیبانی از STL، OBJ، GLB، GLTF و JSON
                </div>
              </div>
            </button>
          </div>

          {/* 3D Exports */}
          <div className="space-y-2.5">
            <h3 className="text-[11px] font-semibold text-slate-400">خروجی مدل سه‌بعدی</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {export3dItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    className="flex min-h-[68px] flex-col items-start justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#090c11]/75 p-3.5 text-right transition-colors hover:border-[#f97316]"
                  >
                    <div className="flex w-full items-center justify-between">
                      <Icon className="h-4 w-4 text-[#f97316]" />
                      <Download className="h-3.5 w-3.5 text-slate-500" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-white">{item.label}</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">{item.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Data Exports */}
          <div className="space-y-2.5">
            <h3 className="text-[11px] font-semibold text-slate-400">خروجی داده و تصویر</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {exportDataItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    className="flex min-h-[68px] flex-col items-start justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#090c11]/75 p-3.5 text-right transition-colors hover:border-[#f97316]"
                  >
                    <div className="flex w-full items-center justify-between">
                      <Icon className="h-4 w-4 text-[#f97316]" />
                      <Download className="h-3.5 w-3.5 text-slate-500" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-white">{item.label}</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">{item.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Authenticated MySQL Dump Download */}
          <button
            type="button"
            onClick={onDownloadMysqlBackup}
            className="flex min-h-[60px] w-full items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#161d28] px-4 py-3 text-right text-xs font-medium text-white transition-colors hover:border-[#f97316]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Database className="h-5 w-5 shrink-0 text-[#f97316]" />
              <div className="min-w-0">
                <div className="truncate font-semibold">خروجی MySQL (.sql)</div>
                <div className="mt-0.5 text-[11px] font-normal text-slate-400">
                  شامل CREATE TABLE و INSERT این پروژه با utf8mb4
                </div>
              </div>
            </div>
            <span className="shrink-0 font-semibold text-[#fb923c]">دانلود</span>
          </button>
        </div>
      </div>
    </div>
  );
}
