import { useMemo, useRef, useState } from 'react';
import {
  Cpu,
  Eye,
  EyeOff,
  Frame,
  Gauge,
  Layers,
  Plus,
  Radar,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CATEGORY_LABELS, formatNumber, PART_CATALOG } from '../robotics/catalog';
import type { CatalogItem, PartCategory, RobotPart } from '../robotics/types';

interface PartsCatalogDrawerProps {
  parts: RobotPart[];
  selectedPartId: string | null;
  onAddCatalogItem: (item: CatalogItem) => void;
  onSelectPart: (id: string) => void;
  onToggleVisibility: (id: string) => void;
  onDeletePart: (id: string) => void;
  onImportFiles: (files: FileList) => void;
  onClose: () => void;
}

const FILTER_TABS: Array<{ id: 'all' | Exclude<PartCategory, 'custom'>; label: string }> = [
  { id: 'all', label: 'همه' },
  { id: 'chassis', label: 'بدنه' },
  { id: 'drive', label: 'محرک' },
  { id: 'sensor', label: 'سنسور' },
  { id: 'electronics', label: 'الکترونیک' },
];

function CategoryGlyph({ category }: { category: PartCategory }) {
  switch (category) {
    case 'chassis':
      return <Frame className="h-4 w-4" />;
    case 'drive':
      return <Gauge className="h-4 w-4" />;
    case 'sensor':
      return <Radar className="h-4 w-4" />;
    case 'electronics':
      return <Cpu className="h-4 w-4" />;
    default:
      return <Layers className="h-4 w-4" />;
  }
}

export function PartsCatalogDrawer({
  parts,
  selectedPartId,
  onAddCatalogItem,
  onSelectPart,
  onToggleVisibility,
  onDeletePart,
  onImportFiles,
  onClose,
}: PartsCatalogDrawerProps) {
  const [subTab, setSubTab] = useState<'catalog' | 'scene'>('catalog');
  const [categoryFilter, setCategoryFilter] = useState<'all' | Exclude<PartCategory, 'custom'>>('all');
  const [subFilter, setSubFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: PART_CATALOG.length };
    for (const item of PART_CATALOG) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, []);

  const subcategories = useMemo(() => {
    if (categoryFilter === 'all') return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of PART_CATALOG) {
      if (item.category === categoryFilter && !seen.has(item.subcategory)) {
        seen.add(item.subcategory);
        list.push(item.subcategory);
      }
    }
    return list;
  }, [categoryFilter]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PART_CATALOG.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (subFilter !== 'all' && item.subcategory !== subFilter) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.modelCode.toLowerCase().includes(q) ||
        item.subcategory.toLowerCase().includes(q) ||
        item.shortDesc.toLowerCase().includes(q) ||
        (item.specs?.toLowerCase().includes(q) ?? false) ||
        (item.voltage?.toLowerCase().includes(q) ?? false) ||
        item.type.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, subFilter, query]);

  const handleCategoryChange = (next: 'all' | Exclude<PartCategory, 'custom'>) => {
    setCategoryFilter(next);
    setSubFilter('all');
  };

  return (
    <>
      {/* Subtle backdrop on mobile/tablet only */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 z-30 bg-black/55 backdrop-blur-[2px] lg:hidden"
      />

      <aside
        aria-label="کتابخانه قطعات و ساختار بدنه"
        className="animate-sheet-up lg:animate-drawer-right studio-glass pb-safe fixed right-0 bottom-0 left-0 z-40 flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-t-3xl shadow-2xl lg:top-[4.5rem] lg:right-5 lg:bottom-24 lg:left-auto lg:z-20 lg:max-h-none lg:w-[320px] lg:rounded-2xl xl:w-[360px]"
      >
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 pb-1 lg:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Layers className="h-4 w-4 text-[#f97316]" />
            <h2 className="text-sm font-semibold text-white">قطعات و بدنه</h2>
            <span className="text-[11px] font-medium text-slate-400 tabular-nums">
              {formatNumber(PART_CATALOG.length)} قطعه واقعی
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنل قطعات"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switch */}
        <div className="px-3.5 pt-3 pb-2">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#090c11]/80 p-1">
            <button
              type="button"
              onClick={() => setSubTab('catalog')}
              className={`min-h-[36px] whitespace-nowrap rounded-lg px-3 text-xs font-medium transition-colors ${
                subTab === 'catalog'
                  ? 'bg-[#1a2230] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              کتابخانه قطعات
            </button>
            <button
              type="button"
              onClick={() => setSubTab('scene')}
              className={`min-h-[36px] whitespace-nowrap rounded-lg px-3 text-xs font-medium transition-colors ${
                subTab === 'scene'
                  ? 'bg-[#1a2230] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              درخت صحنه ({formatNumber(parts.length)})
            </button>
          </div>
        </div>

        {subTab === 'catalog' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Import 3D model trigger */}
            <div className="px-3.5 pt-1">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".stl,.obj,.glb,.gltf,.json"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onImportFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-white/[0.03] px-3 text-xs font-medium text-slate-200 transition-colors hover:border-[#f97316] hover:bg-[#f97316]/[0.06] hover:text-white"
              >
                <Upload className="h-3.5 w-3.5 text-[#f97316]" />
                ورود مدل STL / OBJ / GLB / JSON
              </button>
            </div>

            {/* Search & Category Tabs */}
            <div className="space-y-2 border-b border-white/[0.06] px-3.5 pt-2.5 pb-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 right-3 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="جستجو: NEMA17، D435، مکانیوم، Jetson، 2020..."
                  className="h-9 w-full rounded-xl border border-white/[0.08] bg-[#090c11]/85 pr-9 pl-8 text-xs text-white placeholder:text-slate-500 focus:border-[#f97316] focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="پاک کردن جستجو"
                    className="absolute top-2 left-2 flex h-5 w-5 items-center justify-center rounded-md text-slate-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Primary categories — 5 balanced columns, zero clipping */}
              <div className="grid grid-cols-5 gap-1">
                {FILTER_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleCategoryChange(tab.id)}
                    className={`flex min-h-[34px] flex-col items-center justify-center rounded-lg px-1 py-1 text-[10.5px] font-medium leading-tight transition-colors tabular-nums ${
                      categoryFilter === tab.id
                        ? 'bg-[#f97316] text-white'
                        : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
                    }`}
                  >
                    <span className="truncate">{tab.label}</span>
                    <span
                      className={`text-[9.5px] leading-none ${
                        categoryFilter === tab.id ? 'text-white/90' : 'text-slate-300/80'
                      }`}
                    >
                      {formatNumber(categoryCounts[tab.id] || 0)}
                    </span>
                  </button>
                ))}
              </div>

              {/* Contextual subcategory filter strip */}
              {subcategories.length > 1 && (
                <div className="no-scrollbar flex gap-1 overflow-x-auto pt-0.5">
                  <button
                    type="button"
                    onClick={() => setSubFilter('all')}
                    className={`shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-[10px] font-medium transition-colors ${
                      subFilter === 'all'
                        ? 'bg-white/15 text-white'
                        : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
                    }`}
                  >
                    همه زیرشاخه‌ها
                  </button>
                  {subcategories.map((sub) => (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => setSubFilter(sub)}
                      className={`shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-[10px] font-medium transition-colors ${
                        subFilter === sub
                          ? 'bg-white/15 text-[#fb923c]'
                          : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
                      }`}
                    >
                      {sub}
                    </button>
                  ))}
                </div>
              )}

              {/* Results count */}
              <div className="flex items-center justify-between text-[10.5px] text-slate-400">
                <span>
                  نمایش {formatNumber(filteredCatalog.length)} از {formatNumber(PART_CATALOG.length)} قطعه
                </span>
                <span>ابعاد دقیق بر حسب میلی‌متر</span>
              </div>
            </div>

            {/* Catalog List — Clean hairline rows with real model codes & mm specs */}
            <div className="cad-scroll flex-1 divide-y divide-white/[0.06] overflow-y-auto px-3.5 pb-4">
              {filteredCatalog.map((item) => {
                const dim = item.defaultDimensionsMm;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onAddCatalogItem(item)}
                    aria-label={`افزودن ${item.label}`}
                    className="group flex w-full items-center justify-between gap-3 rounded-xl px-2 py-2.5 -mx-2 text-right transition-colors hover:bg-white/[0.05] active:bg-[#f97316]/15"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <div
                        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.05] text-slate-300 transition-colors group-hover:bg-[#f97316]/15 group-hover:text-[#fb923c]"
                        title={CATEGORY_LABELS[item.category]}
                      >
                        <CategoryGlyph category={item.category} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-white">
                          {item.label}
                        </div>
                        <div
                          dir="ltr"
                          className="font-mono-tech mt-0.5 flex items-center justify-end gap-1.5 text-[10px] text-slate-400"
                        >
                          <span className="truncate text-[#fb923c]/85">{item.modelCode}</span>
                          {item.voltage && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="shrink-0 text-slate-300">{item.voltage}</span>
                            </>
                          )}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-slate-400 tabular-nums">
                          <span dir="ltr" className="font-mono-tech shrink-0 text-slate-300">
                            {dim.width}×{dim.depth}×{dim.height} mm
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0">{formatNumber(item.defaultMassG)} گرم</span>
                        </div>
                        {item.specs && (
                          <div className="mt-0.5 truncate text-[10px] text-slate-400/90">
                            {item.specs}
                          </div>
                        )}
                      </div>
                    </div>
                    <span
                      aria-hidden="true"
                      className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[#f97316]/15 px-2.5 text-[11px] font-medium text-[#fb923c] transition-colors group-hover:bg-[#f97316] group-hover:text-white"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>افزودن</span>
                    </span>
                  </button>
                );
              })}
              {filteredCatalog.length === 0 && (
                <div className="py-12 text-center text-xs text-slate-500">
                  قطعه‌ای با این فیلتر یا جستجو پیدا نشد.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="cad-scroll flex-1 divide-y divide-white/[0.06] overflow-y-auto px-3.5 pb-4">
            {parts.map((part) => {
              const isSelected = part.id === selectedPartId;
              return (
                <div
                  key={part.id}
                  className={`flex items-center justify-between gap-2 py-2.5 transition-colors ${
                    isSelected ? 'rounded-xl bg-[#f97316]/12 px-2.5 -mx-2.5' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectPart(part.id)}
                    className="min-w-0 flex-1 text-right"
                  >
                    <div
                      className={`truncate text-xs font-medium ${
                        part.visible === false ? 'text-slate-500 line-through' : 'text-white'
                      }`}
                    >
                      {part.name}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums">
                      <span>{CATEGORY_LABELS[part.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatNumber(part.massG)} گرم</span>
                      {part.dimensionsMm && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span dir="ltr" className="font-mono-tech text-[10px] text-slate-500">
                            {part.dimensionsMm.width}×{part.dimensionsMm.depth}×{part.dimensionsMm.height}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleVisibility(part.id)}
                      aria-label={part.visible === false ? `نمایش ${part.name}` : `مخفی کردن ${part.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white"
                    >
                      {part.visible === false ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePart(part.id)}
                      aria-label={`حذف ${part.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-500/20 hover:text-red-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
            {parts.length === 0 && (
              <div className="py-12 text-center text-xs text-slate-500">
                هنوز قطعه‌ای روی میز کار نیست. از تب «کتابخانه قطعات» شروع کنید.
              </div>
            )}
          </div>
        )}
      </aside>
    </>
  );
}
