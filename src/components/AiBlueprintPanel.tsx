import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileUp,
  Layers,
  Loader2,
  Play,
  RotateCcw,
  Wand2,
  X,
} from 'lucide-react';
import {
  AI_QUICK_IDEAS,
  buildAiPrompt,
  parseBlueprintJson,
} from '../robotics/blueprint';
import { requestAiBlueprint } from '../robotics/api';
import { CATEGORY_LABELS, computeEngineeringSummary, formatNumber } from '../robotics/catalog';
import type { ParsedBlueprintResult } from '../robotics/types';

interface AiBlueprintPanelProps {
  onApplyBlueprint: (result: ParsedBlueprintResult, mode: 'replace' | 'merge') => void;
  onClose: () => void;
}

const IDEA_SHORT_LABELS = [
  'ربات انباردار AGV',
  'ربات آتش‌نشان',
  'ربات کشاورزی',
  'بازوی ۶ محوره',
  'پهپاد نقشه‌برداری',
];

export function AiBlueprintPanel({ onApplyBlueprint, onClose }: AiBlueprintPanelProps) {
  const [mobileStep, setMobileStep] = useState<'prompt' | 'import'>('prompt');
  const [idea, setIdea] = useState(
    'ربات کاوشگر انباردار چهارچرخ با شاسی فلزی مقاوم، اسکنر لایدار، دوربین استریو و پک باتری بزرگ',
  );
  const [mode, setMode] = useState<'replace' | 'merge'>('replace');
  const [complexity, setComplexity] = useState<'simple' | 'balanced' | 'detailed'>('balanced');
  const [scaleCm, setScaleCm] = useState(35);
  const [copied, setCopied] = useState(false);

  const [jsonInput, setJsonInput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const generatedPrompt = useMemo(
    () => buildAiPrompt({ userIdea: idea, mode, complexity, scaleCm }),
    [idea, mode, complexity, scaleCm],
  );

  const validation = useMemo<ParsedBlueprintResult | null>(() => {
    if (!jsonInput.trim()) return null;
    return parseBlueprintJson(jsonInput);
  }, [jsonInput]);

  const previewMetrics = useMemo(() => {
    if (!validation?.ok) return null;
    return computeEngineeringSummary(validation.parts, validation.customBom ?? []);
  }, [validation]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(generatedPrompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      try {
        const el = document.createElement('textarea');
        el.value = generatedPrompt;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        el.remove();
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } catch {
        setGenError('کپی خودکار انجام نشد. لطفاً متن پرامپت را انتخاب و دستی کپی کنید.');
      }
    }
  };

  const handleDirectGenerate = async () => {
    setIsGenerating(true);
    setGenError(null);
    try {
      const rawJson = await requestAiBlueprint({ idea, mode, complexity, scaleCm });
      setJsonInput(rawJson);
      setMobileStep('import');
    } catch (err) {
      setGenError(
        err instanceof Error
          ? err.message
          : 'تولید مستقیم با خطا مواجه شد. پرامپت را کپی کرده و در هوش مصنوعی دلخواه استفاده کنید.',
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleLoadJsonFile = async (file: File) => {
    const MAX_JSON_BYTES = 2 * 1024 * 1024;
    if (file.size > MAX_JSON_BYTES) {
      setGenError('حجم فایل JSON بیش از حد مجاز است (حداکثر ۲ مگابایت).');
      return;
    }
    try {
      const text = await file.text();
      setJsonInput(text);
      setGenError(null);
      setMobileStep('import');
    } catch {
      setGenError('خواندن فایل JSON با خطا مواجه شد. لطفاً دوباره امتحان کنید.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="دستیار پرامپت و وارد کردن JSON هوش مصنوعی"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/72 backdrop-blur-[3px] md:items-center md:p-5"
    >
      <div className="animate-sheet-up md:animate-panel-fade studio-sheet pb-safe flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl shadow-2xl md:max-h-[88vh] md:rounded-2xl">
        {/* Mobile drag handle */}
        <div className="flex justify-center pt-2.5 pb-1 md:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f97316]/15 text-[#fb923c]">
              <Wand2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-white md:text-base">
                طراحی با هوش مصنوعی و JSON
              </h2>
              <p className="mt-0.5 truncate text-[11px] text-slate-400 md:text-xs">
                پرامپت آماده بسازید، به هر هوش مصنوعی بدهید و خروجی JSON را به مدل سه‌بعدی تبدیل کنید.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره هوش مصنوعی"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mobile Step Switcher */}
        <div className="border-b border-white/[0.07] px-5 py-2.5 lg:hidden">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#090c11] p-1">
            <button
              type="button"
              onClick={() => setMobileStep('prompt')}
              className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors ${
                mobileStep === 'prompt' ? 'bg-[#1a2230] text-white' : 'text-slate-400'
              }`}
            >
              ۱. ساخت پرامپت
            </button>
            <button
              type="button"
              onClick={() => setMobileStep('import')}
              className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors ${
                mobileStep === 'import' ? 'bg-[#1a2230] text-white' : 'text-slate-400'
              }`}
            >
              ۲. ورود JSON{validation?.ok ? ' ✓' : ''}
            </button>
          </div>
        </div>

        {/* Two-Column Body */}
        <div className="cad-scroll grid min-h-0 flex-1 grid-cols-1 gap-6 overflow-y-auto p-5 md:p-6 lg:grid-cols-2 lg:gap-8">
          {/* Step 1: Prompt Builder */}
          <section
            className={`flex flex-col space-y-4 ${
              mobileStep === 'prompt' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">۱. ساخت پرامپت استاندارد</h3>
              <span className="text-[11px] text-slate-500">سازگار با تمام مدل‌های AI</span>
            </div>

            <div>
              <label htmlFor="ai-idea-input" className="mb-1.5 block text-xs text-slate-300">
                توضیح ربات مورد نظر
              </label>
              <textarea
                id="ai-idea-input"
                rows={3}
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                placeholder="مثلاً: یک ربات کاوشگر شش‌چرخ با دوربین جلو و بازوی سبک..."
                className="w-full rounded-xl border border-white/[0.09] bg-[#090c11] px-3.5 py-2.5 text-xs leading-relaxed text-white placeholder:text-slate-500 focus:border-[#f97316] focus:outline-none"
              />
              <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto pb-0.5 lg:flex-wrap">
                {AI_QUICK_IDEAS.map((sample, idx) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setIdea(sample)}
                    className="shrink-0 whitespace-nowrap rounded-lg bg-white/[0.05] px-2.5 py-1.5 text-[11px] text-slate-300 transition-colors hover:bg-[#f97316]/20 hover:text-white"
                  >
                    {IDEA_SHORT_LABELS[idx] ?? sample.slice(0, 22)}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <label className="block">
                <span className="mb-1 block text-[11px] text-slate-400">نوع خروجی</span>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as 'replace' | 'merge')}
                  className="h-9 w-full rounded-xl border border-white/[0.09] bg-[#090c11] px-2 text-xs text-white focus:border-[#f97316] focus:outline-none"
                >
                  <option value="replace">ربات کامل</option>
                  <option value="merge">ماژول اضافه</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] text-slate-400">جزئیات</span>
                <select
                  value={complexity}
                  onChange={(e) =>
                    setComplexity(e.target.value as 'simple' | 'balanced' | 'detailed')
                  }
                  className="h-9 w-full rounded-xl border border-white/[0.09] bg-[#090c11] px-2 text-xs text-white focus:border-[#f97316] focus:outline-none"
                >
                  <option value="simple">ساده</option>
                  <option value="balanced">متعادل</option>
                  <option value="detailed">حرفه‌ای</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] text-slate-400">مقیاس (cm)</span>
                <input
                  type="number"
                  min={15}
                  max={250}
                  value={scaleCm}
                  onChange={(e) =>
                    setScaleCm(Math.max(15, Math.min(250, Number(e.target.value) || 35)))
                  }
                  className="cad-num font-mono-tech h-9 w-full rounded-xl border border-white/[0.09] bg-[#090c11] px-2.5 text-center text-xs text-white focus:border-[#f97316] focus:outline-none"
                />
              </label>
            </div>

            <div className="flex flex-1 flex-col">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-400">
                  پیش‌نمایش پرامپت آماده
                </span>
                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="flex min-h-[34px] items-center gap-1.5 rounded-lg bg-white/[0.08] px-3 text-xs font-medium text-white transition-colors hover:bg-[#f97316]"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <ClipboardCopy className="h-3.5 w-3.5" />
                  )}
                  {copied ? 'کپی شد' : 'کپی پرامپت'}
                </button>
              </div>
              <textarea
                readOnly
                value={generatedPrompt}
                aria-label="متن پرامپت آماده"
                className="cad-scroll min-h-[190px] w-full flex-1 rounded-xl border border-white/[0.07] bg-[#090c11] p-3.5 text-[11px] leading-relaxed text-slate-300 focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={isGenerating}
              onClick={handleDirectGenerate}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#161d28] px-4 text-xs font-semibold text-white transition-colors hover:border-[#f97316] hover:bg-[#1e2736] disabled:opacity-60"
            >
              {isGenerating ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#f97316]" />
              ) : (
                <Wand2 className="h-4 w-4 text-[#f97316]" />
              )}
              {isGenerating ? 'در حال تولید طرح سه‌بعدی...' : 'تولید مستقیم JSON در همین صفحه'}
            </button>

            {genError && (
              <p className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                {genError}
              </p>
            )}
          </section>

          {/* Step 2: JSON Importer & Live Validator */}
          <section
            className={`flex flex-col space-y-4 lg:border-r lg:border-white/[0.08] lg:pr-8 ${
              mobileStep === 'import' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">۲. وارد کردن JSON</h3>
              <div className="flex items-center gap-1.5">
                {jsonInput && (
                  <button
                    type="button"
                    onClick={() => setJsonInput('')}
                    aria-label="پاک کردن JSON"
                    className="flex min-h-[34px] items-center gap-1 rounded-lg bg-white/[0.05] px-2.5 text-[11px] text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                    پاک کردن
                  </button>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleLoadJsonFile(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex min-h-[34px] items-center gap-1.5 rounded-lg bg-white/[0.08] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-[#f97316] hover:text-white"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  آپلود فایل
                </button>
              </div>
            </div>

            <textarea
              dir="ltr"
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder={`{\n  "name": "ربات کاوشگر",\n  "parts": [\n    { "name": "شاسی", "type": "chassis_plate", "position": [0, 0.45, 0], "material": "anodized_dark" }\n  ]\n}`}
              aria-label="محل قرار دادن کد JSON ربات"
              className="font-mono-tech cad-scroll min-h-[180px] flex-1 rounded-xl border border-white/[0.09] bg-[#090c11] p-3.5 text-left text-xs leading-relaxed text-emerald-300 placeholder:text-slate-600 focus:border-[#f97316] focus:outline-none lg:min-h-[210px]"
            />

            {/* Validation Feedback */}
            {validation && !validation.ok && (
              <div className="flex items-start gap-2.5 rounded-xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs text-red-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{validation.error}</span>
              </div>
            )}

            {validation?.ok && previewMetrics && (
              <div className="space-y-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    طرح معتبر است{validation.name ? ` — ${validation.name}` : ''}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-200 tabular-nums">
                  <span>{formatNumber(previewMetrics.partCount)} قطعه</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatNumber(previewMetrics.totalMassG)} گرم</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    ابعاد:{' '}
                    <span dir="ltr" className="font-mono-tech inline-block">
                      {formatNumber(previewMetrics.boundsMm.width)}×
                      {formatNumber(previewMetrics.boundsMm.depth)}×
                      {formatNumber(previewMetrics.boundsMm.height)} mm
                    </span>
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-300">
                  {Object.entries(previewMetrics.massByCategory)
                    .filter(([, g]) => g > 0)
                    .map(([cat, g]) => (
                      <span key={cat}>
                        {CATEGORY_LABELS[cat as keyof typeof CATEGORY_LABELS]}: {formatNumber(g)} گرم
                      </span>
                    ))}
                </div>
                {validation.warnings.length > 0 && (
                  <div className="space-y-1 border-t border-white/[0.08] pt-2 text-[11px] text-amber-200">
                    {validation.warnings.slice(0, 3).map((w, idx) => (
                      <div key={idx}>• {w}</div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Apply Actions */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={!validation?.ok}
                onClick={() => validation?.ok && onApplyBlueprint(validation, 'replace')}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#f97316] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#ea580c] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Play className="h-3.5 w-3.5" />
                جایگزینی در صحنه
              </button>
              <button
                type="button"
                disabled={!validation?.ok}
                onClick={() => validation?.ok && onApplyBlueprint(validation, 'merge')}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#161d28] px-4 text-xs font-medium text-white transition-colors hover:border-[#f97316] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Layers className="h-3.5 w-3.5" />
                افزودن به ربات فعلی
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
