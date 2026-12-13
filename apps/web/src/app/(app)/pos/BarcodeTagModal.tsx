"use client";

import { useState } from "react";
import { Download, Printer, QrCode, Shirt, Tag, X } from "lucide-react";
import { formatMinor } from "@/server/sales/saleTotals";
import {
  buildTspl50x25Sticker,
  buildTspl75x50HangTag,
  buildZpl75x50HangTag,
} from "@/lib/hardware/tsplHangTagBuilder";
import type { PosLanguage } from "./posI18n";

export interface GarmentTagData {
  productName: string;
  sku: string;
  barcode: string;
  size: string;
  colour: string;
  priceMinor: number;
  brandName?: string;
  fabricComposition?: string;
  hsnCode?: string;
}

interface BarcodeTagModalProps {
  open: boolean;
  onClose: () => void;
  lang?: PosLanguage;
  tagData: GarmentTagData | null;
  storeName?: string;
}

export function BarcodeTagModal({
  open,
  onClose,
  lang = "en",
  tagData,
  storeName = "AMBURAX Fashion",
}: BarcodeTagModalProps) {
  const [tagCount, setTagCount] = useState<number>(1);
  const [tagFormat, setTagFormat] = useState<"card" | "sticker">("card");

  if (!open || !tagData) return null;

  const downloadLabelCommand = (printerLang: "tspl" | "zpl") => {
    const specs = {
      brandName: tagData.brandName || storeName,
      productName: tagData.productName,
      sku: tagData.sku,
      barcode: tagData.barcode || tagData.sku,
      size: tagData.size,
      colour: tagData.colour,
      fabric: tagData.fabricComposition || null,
      mrpMinor: tagData.priceMinor,
      hsnCode: tagData.hsnCode || null,
      storeCode: storeName,
    };

    const rawBytes =
      printerLang === "zpl"
        ? buildZpl75x50HangTag(specs, tagCount)
        : tagFormat === "sticker"
          ? buildTspl50x25Sticker(specs, tagCount)
          : buildTspl75x50HangTag(specs, tagCount);

    const copy = new Uint8Array(rawBytes.length);
    copy.set(rawBytes);
    const blob = new Blob([copy.buffer], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${tagData.sku || "tag"}-${printerLang}.prn`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tag-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl animate-in fade-in zoom-in-95 duration-150">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 bg-slate-50/80 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
              <Tag className="h-5 w-5" />
            </div>
            <div>
              <h2 id="tag-modal-title" className="text-base font-bold text-slate-900">
                {lang === "hi"
                  ? "बारकोड व एमआरपी टैग प्रिंट (Hang-Tag)"
                  : "Apparel Hang-Tag & Barcode Printer"}
              </h2>
              <p className="text-xs text-slate-500">
                {lang === "hi"
                  ? "TSC / TVS / Zebra लेबल प्रिंटर के लिए टैग बनाएं"
                  : "Print MRP card hang-tags (75×50mm) or adhesive stickers (50×25mm)"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close barcode tag printer"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                {lang === "hi" ? "टैग प्रकार" : "Label Format"}
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTagFormat("card")}
                  className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-all ${
                    tagFormat === "card"
                      ? "border-sky-500 bg-sky-50 text-sky-900"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <Shirt className="h-3.5 w-3.5" /> Hang-Tag Card
                </button>
                <button
                  type="button"
                  onClick={() => setTagFormat("sticker")}
                  className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-all ${
                    tagFormat === "sticker"
                      ? "border-sky-500 bg-sky-50 text-sky-900"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5" /> Sticker
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="hangtag-qty" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
                {lang === "hi" ? "टैग संख्या" : "Quantity to Print"}
              </label>
              <input
                id="hangtag-qty"
                type="number"
                min="1"
                max="100"
                value={tagCount}
                onChange={(e) => setTagCount(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6">
            <span className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Preview ({tagFormat === "card" ? "Hang-Tag 75×50mm" : "Label 50×25mm"})
            </span>

            <div
              className={`w-64 rounded-xl border-2 border-slate-900 bg-white p-4 text-slate-900 shadow-md ${
                tagFormat === "card" ? "min-h-[260px]" : "min-h-[150px]"
              }`}
            >
              {tagFormat === "card" && (
                <div className="mx-auto mb-3 h-3 w-3 rounded-full border-2 border-slate-400 bg-slate-100" />
              )}

              <p className="text-center font-mono text-[11px] font-extrabold uppercase tracking-widest text-slate-900">
                {tagData.brandName || storeName}
              </p>

              <div className="my-2 border-b border-dashed border-slate-300 pb-2">
                <p className="line-clamp-2 text-xs font-bold text-slate-900">{tagData.productName}</p>
                <div className="mt-1 flex items-center justify-between text-[11px] font-semibold text-slate-600">
                  <span>
                    Size: <strong className="text-slate-900">{tagData.size || "Free"}</strong>
                  </span>
                  <span>Colour: {tagData.colour || "Std"}</span>
                </div>
              </div>

              <div className="my-2 flex flex-col items-center justify-center">
                <div className="flex h-10 w-44 items-center justify-center border border-slate-300 bg-slate-100 font-mono text-xs font-bold tracking-widest">
                  ||| | |||| | ||| || |||
                </div>
                <p className="mt-1 font-mono text-[10px] font-semibold text-slate-700">
                  {tagData.barcode || tagData.sku}
                </p>
              </div>

              <div className="mt-2 border-t border-dashed border-slate-300 pt-2 text-center">
                <p className="text-[10px] font-bold uppercase text-slate-500">
                  Maximum Retail Price (MRP)
                </p>
                <p className="text-lg font-extrabold text-slate-900">{formatMinor(tagData.priceMinor)}</p>
                <p className="text-[9px] text-slate-500">(Inclusive of all taxes)</p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/80 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {lang === "hi" ? "बंद करें" : "Cancel"}
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadLabelCommand("tspl")}
              className="flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Download className="h-4 w-4 text-sky-600" />
              <span>TSPL (.prn)</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex min-h-11 items-center gap-2 rounded-xl bg-sky-600 px-5 text-xs font-bold text-white shadow-md shadow-sky-600/20 hover:bg-sky-700"
            >
              <Printer className="h-4 w-4" />
              <span>
                {lang === "hi"
                  ? `${tagCount} टैग प्रिंट करें`
                  : `Print ${tagCount} ${tagCount > 1 ? "Tags" : "Tag"}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
