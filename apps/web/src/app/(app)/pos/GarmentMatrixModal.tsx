"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Grid, Loader2, Package, Search, X } from "lucide-react";
import { formatMinor } from "@/server/sales/saleTotals";
import type { PosLanguage } from "./posI18n";

export interface MatrixCatalogHit {
  variantId: string;
  productId?: string;
  productName: string;
  imageUrl: string | null;
  sku: string;
  barcode: string | null;
  size: string | null;
  colour: string | null;
  priceMinor: number;
  mrpMinor?: number | null;
  taxRateBp: number;
  taxRateMode?: "FIXED" | "APPAREL_SLAB";
  taxTreatment: string;
  stockQuantity: number | null;
  reservedQuantity?: number | null;
  category?: string | null;
  pendingPrices?: {
    id: string;
    priceMinor: number;
    mrpMinor: number | null;
    unitsAhead: number;
    oldStockRemaining?: number;
    newStockRemaining?: number;
  }[];
}

interface MatrixStyleGroup {
  productId: string;
  name: string;
  basePriceMinor: number;
  sizes: string[];
  colours: string[];
  variants: Record<string, MatrixCatalogHit>;
}

interface GarmentMatrixModalProps {
  open: boolean;
  onClose: () => void;
  lang?: PosLanguage;
  onSelectVariant: (hit: MatrixCatalogHit) => void;
  cartVariants?: Record<string, number>;
}

function colourBadgeHex(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("white") || n.includes("ivory") || n.includes("cream")) return "#f8fafc";
  if (n.includes("black") || n.includes("charcoal")) return "#0f172a";
  if (n.includes("navy") || n.includes("indigo")) return "#1e3a8a";
  if (n.includes("sky") || n.includes("blue")) return "#38bdf8";
  if (n.includes("pink") || n.includes("rose")) return "#f472b6";
  if (n.includes("red") || n.includes("maroon") || n.includes("burgundy")) return "#9f1239";
  if (n.includes("green") || n.includes("olive")) return "#166534";
  if (n.includes("beige") || n.includes("khaki") || n.includes("tan")) return "#d6c3a5";
  if (n.includes("yellow") || n.includes("gold") || n.includes("mustard")) return "#eab308";
  if (n.includes("grey") || n.includes("gray") || n.includes("silver")) return "#94a3b8";
  return "#cbd5e1";
}

export function buildStyleGroups(hits: MatrixCatalogHit[]): MatrixStyleGroup[] {
  const map = new Map<
    string,
    {
      productId: string;
      name: string;
      basePriceMinor: number;
      sizesSet: Set<string>;
      coloursSet: Set<string>;
      variants: Record<string, MatrixCatalogHit>;
    }
  >();

  for (const hit of hits) {
    const pid = hit.productId || hit.productName.toLowerCase();
    let group = map.get(pid);
    if (!group) {
      group = {
        productId: pid,
        name: hit.productName,
        basePriceMinor: hit.priceMinor,
        sizesSet: new Set(),
        coloursSet: new Set(),
        variants: {},
      };
      map.set(pid, group);
    }
    if (hit.priceMinor < group.basePriceMinor) {
      group.basePriceMinor = hit.priceMinor;
    }
    const sz = hit.size?.trim() || "Free";
    const col = hit.colour?.trim() || "Standard";
    group.sizesSet.add(sz);
    group.coloursSet.add(col);
    group.variants[`${sz}_${col}`] = hit;
  }

  return Array.from(map.values()).map((g) => ({
    productId: g.productId,
    name: g.name,
    basePriceMinor: g.basePriceMinor,
    sizes: Array.from(g.sizesSet),
    colours: Array.from(g.coloursSet),
    variants: g.variants,
  }));
}

export function GarmentMatrixModal({
  open,
  onClose,
  lang = "en",
  onSelectVariant,
  cartVariants = {},
}: GarmentMatrixModalProps) {
  const [hits, setHits] = useState<MatrixCatalogHit[]>([]);
  const [categories, setCategories] = useState<string[]>(["All"]);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastAddedVariantId, setLastAddedVariantId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => searchInputRef.current?.focus(), 50);

    let alive = true;
    setLoading(true);
    setLoadError(null);

    const searchParams = new URLSearchParams({ limit: "300" });
    if (searchQuery.trim()) searchParams.set("q", searchQuery.trim());
    if (selectedCategory !== "All") searchParams.set("category", selectedCategory);

    Promise.all([
      fetch(`/api/v1/catalog/search?${searchParams.toString()}`).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/v1/catalog/facets").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([searchData, facetsData]) => {
        if (!alive) return;
        if (searchData?.results && Array.isArray(searchData.results)) {
          setHits(searchData.results);
        } else {
          setLoadError(lang === "hi" ? "कैटलॉग लोड नहीं हो पाया।" : "Could not load store catalog.");
        }
        if (facetsData?.categories && Array.isArray(facetsData.categories)) {
          setCategories(["All", ...facetsData.categories.map((c: { value: string }) => c.value)]);
        }
      })
      .catch(() => {
        if (alive) {
          setLoadError(lang === "hi" ? "कैटलॉग लोड नहीं हो पाया।" : "Could not load store catalog.");
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [open, searchQuery, selectedCategory, lang]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const styleGroups = useMemo(() => buildStyleGroups(hits), [hits]);
  const selectedProduct =
    styleGroups.find((g) => g.productId === selectedProductId) || styleGroups[0] || null;

  if (!open) return null;

  const handleCellClick = (v: MatrixCatalogHit) => {
    onSelectVariant(v);
    setLastAddedVariantId(v.variantId);
    setTimeout(() => {
      setLastAddedVariantId((cur) => (cur === v.variantId ? null : cur));
    }, 1400);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="matrix-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div className="flex h-[90vh] max-h-[720px] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200">
              <Grid className="h-5 w-5" />
            </span>
            <div>
              <h2 id="matrix-title" className="text-base font-bold text-slate-900">
                {lang === "hi" ? "2D कपड़े साइज़ × रंग ग्रिड" : "2D Garment Size × Colour Matrix"}
              </h2>
              <p className="text-xs text-slate-500">
                {lang === "hi"
                  ? "बारकोड न होने पर सीधे साइज़ और रंग चुनें (लाइव स्टोर स्टॉक)"
                  : "Quick-select Size × Colour from live store catalogue when barcode tag is missing"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close matrix"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50 px-6 py-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === "hi" ? "कपड़े का नाम या कोड लिखें..." : "Filter garment styles by name or SKU..."}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear style filter"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selectedCategory === cat
                    ? "bg-sky-600 text-white shadow-sm"
                    : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {loading && hits.length === 0 ? (
          <div className="flex flex-1 items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-sky-600" />
            <span>{lang === "hi" ? "स्टोर स्टॉक लोड हो रहा है..." : "Loading store catalogue matrix..."}</span>
          </div>
        ) : loadError ? (
          <div className="flex flex-1 items-center justify-center p-6 text-sm text-rose-600">
            {loadError}
          </div>
        ) : !selectedProduct ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-500">
            <Package className="mb-2 h-8 w-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">
              {lang === "hi" ? "कोई कपड़ा नहीं मिला" : "No matching garment styles"}
            </p>
            <p className="mt-1 text-xs">
              {lang === "hi" ? "खोज या कैटेगरी बदल कर देखें।" : "Try clearing your search filter."}
            </p>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:grid md:grid-cols-[240px_1fr] lg:grid-cols-[280px_1fr]">
            <div className="shrink-0 border-b border-slate-200 bg-white p-3 md:hidden">
              <label htmlFor="mobile-style-select" className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {lang === "hi" ? "कपड़ा चुनें" : "Active Style"}
              </label>
              <select
                id="mobile-style-select"
                value={selectedProduct.productId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800"
              >
                {styleGroups.map((p) => (
                  <option key={p.productId} value={p.productId}>
                    {p.name} — {formatMinor(p.basePriceMinor)}
                  </option>
                ))}
              </select>
            </div>

            <div className="hidden shrink-0 space-y-1.5 overflow-y-auto border-r border-slate-200 bg-white p-3 md:block">
              <p className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {lang === "hi" ? `स्टाइल (${styleGroups.length})` : `Garment Styles (${styleGroups.length})`}
              </p>
              {styleGroups.map((p) => {
                const active = selectedProduct.productId === p.productId;
                return (
                  <button
                    key={p.productId}
                    type="button"
                    onClick={() => setSelectedProductId(p.productId)}
                    className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-all ${
                      active
                        ? "border-sky-500 bg-sky-50/70 shadow-sm ring-1 ring-sky-500"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                      <Package className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-900">{p.name}</p>
                      <div className="mt-0.5 flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">
                          {Object.keys(p.variants).length} {lang === "hi" ? "विकल्प" : "variants"}
                        </span>
                        <span className="font-semibold text-slate-800">{formatMinor(p.basePriceMinor)}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-slate-50 p-4 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{selectedProduct.name}</h3>
                  <p className="text-xs text-slate-500">
                    {lang === "hi" ? "शुरुआती दाम:" : "From"}{" "}
                    <span className="font-semibold text-slate-800">{formatMinor(selectedProduct.basePriceMinor)}</span>
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                  <Check className="h-3 w-3" />{" "}
                  {lang === "hi" ? "कार्ट में जोड़ने के लिए बॉक्स पर टच करें" : "Tap cell to add variant to bill"}
                </span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full border-collapse text-center">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-100/70">
                      <th className="border-r border-slate-200 p-3 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
                        {lang === "hi" ? "साइज़ \\ रंग" : "Size \\ Colour"}
                      </th>
                      {selectedProduct.colours.map((col) => (
                        <th key={col} className="border-r border-slate-200 p-3 last:border-r-0">
                          <div className="flex flex-col items-center gap-1">
                            <span
                              className="h-4 w-4 rounded-full border border-slate-300 shadow-xs"
                              style={{ backgroundColor: colourBadgeHex(col) }}
                            />
                            <span className="text-xs font-bold text-slate-700">{col}</span>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {selectedProduct.sizes.map((s) => (
                      <tr key={s} className="border-b border-slate-100 last:border-b-0 hover:bg-slate-50/50">
                        <td className="border-r border-slate-200 bg-slate-50/50 p-3 text-left text-sm font-bold text-slate-800">
                          {s}
                        </td>
                        {selectedProduct.colours.map((col) => {
                          const v = selectedProduct.variants[`${s}_${col}`];
                          if (!v) {
                            return (
                              <td key={col} className="border-r border-slate-100 p-2 text-slate-300 last:border-r-0">
                                —
                              </td>
                            );
                          }

                          const inCartQty = cartVariants[v.variantId] ?? 0;
                          const isOos = v.stockQuantity !== null && v.stockQuantity <= 0;
                          const isRecentlyAdded = lastAddedVariantId === v.variantId;

                          return (
                            <td key={col} className="border-r border-slate-100 p-1.5 sm:p-2 last:border-r-0">
                              <button
                                type="button"
                                onClick={() => handleCellClick(v)}
                                disabled={isOos}
                                className={`group relative flex min-h-12 min-w-[64px] w-full flex-col items-center justify-center rounded-lg border p-1.5 transition-all ${
                                  isRecentlyAdded
                                    ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500"
                                    : inCartQty > 0
                                      ? "border-sky-400 bg-sky-50 ring-1 ring-sky-400"
                                      : isOos
                                        ? "cursor-not-allowed border-slate-200 bg-slate-100 opacity-50"
                                        : "border-slate-200 bg-white hover:border-sky-400 hover:bg-sky-50/40"
                                }`}
                              >
                                <span className="text-xs font-bold text-slate-900">
                                  {formatMinor(v.priceMinor)}
                                </span>
                                <span
                                  className={`text-[10px] font-semibold ${
                                    isOos
                                      ? "text-rose-600"
                                      : v.stockQuantity !== null && v.stockQuantity <= 5
                                        ? "text-amber-600"
                                        : "text-slate-500"
                                  }`}
                                >
                                  {v.stockQuantity == null ? "In Catalog" : isOos ? "OOS" : `${v.stockQuantity} left`}
                                </span>
                                {inCartQty > 0 && (
                                  <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-sky-600 px-1 text-[10px] font-bold text-white shadow">
                                    {inCartQty}
                                  </span>
                                )}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
