"use client";

import { useEffect, useState } from "react";
import { Calendar, CheckCircle2, Download, FileText, Printer, Scissors, User, X } from "lucide-react";
import { formatMinor } from "@/server/sales/saleTotals";
import { buildTwoPartTailorSlip } from "@/lib/hardware/escposBuilder";
import type { PosLanguage } from "./posI18n";

export interface AlterationDetails {
  serviceType: string;
  instructions: string;
  tailorName: string;
  readyDate: string;
  feeMinor: number;
}

export interface AlterableCartLine {
  variantId: string;
  productName: string;
  sku: string;
  size: string | null;
  colour: string | null;
  alteration?: AlterationDetails;
}

interface AlterationModalProps {
  open: boolean;
  onClose: () => void;
  lang?: PosLanguage;
  storeName?: string;
  customerName?: string | null;
  customerPhone?: string | null;
  cartLines: AlterableCartLine[];
  selectedVariantId?: string;
  onSaveAlteration: (variantId: string, details: AlterationDetails | null) => void;
}

const ALTERATION_SERVICES = [
  { id: "hemming", name: "Trouser Length / Hemming", defaultFeeMinor: 0 },
  { id: "waist", name: "Waist Adjustment (Take-in / Let-out)", defaultFeeMinor: 8000 },
  { id: "sleeve", name: "Sleeve Shortening", defaultFeeMinor: 10000 },
  { id: "chest", name: "Chest / Shoulder Fitting", defaultFeeMinor: 12000 },
  { id: "zipper", name: "Zipper / Button Replacement", defaultFeeMinor: 5000 },
  { id: "custom", name: "Custom Tailoring / Alteration", defaultFeeMinor: 15000 },
];

const TAILORS = [
  "Master Ramzan (Head Tailor)",
  "Master Ramesh",
  "Shop Floor Assistant",
  "External Tailoring Partner",
];

export function AlterationModal({
  open,
  onClose,
  lang = "en",
  storeName = "AMBURAX Store",
  customerName,
  customerPhone,
  cartLines,
  selectedVariantId,
  onSaveAlteration,
}: AlterationModalProps) {
  const [activeVariantId, setActiveVariantId] = useState<string>(
    selectedVariantId || (cartLines[0]?.variantId ?? ""),
  );

  const activeLine = cartLines.find((l) => l.variantId === activeVariantId) || cartLines[0];

  const [serviceType, setServiceType] = useState<string>(
    activeLine?.alteration?.serviceType || ALTERATION_SERVICES[0]!.name,
  );
  const [instructions, setInstructions] = useState<string>(
    activeLine?.alteration?.instructions || "",
  );
  const [tailorName, setTailorName] = useState<string>(
    activeLine?.alteration?.tailorName || TAILORS[0]!,
  );
  const [readyDate, setReadyDate] = useState<string>(
    activeLine?.alteration?.readyDate ||
      new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 16),
  );
  const [feeMinor, setFeeMinor] = useState<number>(activeLine?.alteration?.feeMinor || 0);
  const [showPrintSlip, setShowPrintSlip] = useState(false);

  const tokenNumber = activeLine
    ? `TK-${activeLine.sku.slice(0, 4)}-${activeLine.variantId.slice(-4).toUpperCase()}`
    : "TK-001";

  useEffect(() => {
    if (selectedVariantId) {
      setActiveVariantId(selectedVariantId);
    } else if (cartLines.length > 0 && !cartLines.some((l) => l.variantId === activeVariantId)) {
      const first = cartLines[0];
      if (first) setActiveVariantId(first.variantId);
    }
  }, [selectedVariantId, cartLines, activeVariantId]);

  useEffect(() => {
    if (activeLine?.alteration) {
      setServiceType(activeLine.alteration.serviceType);
      setInstructions(activeLine.alteration.instructions);
      setTailorName(activeLine.alteration.tailorName);
      setReadyDate(activeLine.alteration.readyDate);
      setFeeMinor(activeLine.alteration.feeMinor);
    } else {
      setServiceType(ALTERATION_SERVICES[0]!.name);
      setInstructions("");
      setFeeMinor(0);
    }
  }, [activeLine]);

  if (!open) return null;

  const handleSave = () => {
    if (!activeLine) return;
    onSaveAlteration(activeLine.variantId, {
      serviceType,
      instructions: instructions.trim() || `${serviceType} - Standard fitting`,
      tailorName,
      readyDate,
      feeMinor,
    });
    onClose();
  };

  const handleRemoveAlteration = () => {
    if (!activeLine) return;
    onSaveAlteration(activeLine.variantId, null);
    onClose();
  };

  const handleDownloadEscPos = () => {
    if (!activeLine) return;
    const rawBytes = buildTwoPartTailorSlip({
      tokenNumber,
      billNumber: "DRAFT-ALT",
      storeName,
      customerName: customerName || "Walk-in Customer",
      customerPhone: customerPhone || null,
      garmentName: activeLine.productName,
      sku: activeLine.sku,
      size: activeLine.size || "Free",
      colour: activeLine.colour || "Standard",
      serviceType,
      measurements: instructions || "Standard Fitting",
      feeMinor,
      bookedAt: new Date(),
      promisedDelivery: new Date(readyDate),
      tailorName,
    });
    const copyBytes = new Uint8Array(rawBytes.length);
    copyBytes.set(rawBytes);
    const blob = new Blob([copyBytes.buffer], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${tokenNumber}-tailor-slip.bin`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="alteration-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div className="flex h-[85vh] max-h-[640px] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200">
              <Scissors className="h-5 w-5" />
            </span>
            <div>
              <h2 id="alteration-title" className="text-base font-bold text-slate-900">
                {lang === "hi"
                  ? "कपड़ा सिलाई व फिटिंग सेवा (Alteration)"
                  : "Garment Alteration & Tailoring Service"}
              </h2>
              <p className="text-xs text-slate-500">
                {lang === "hi"
                  ? "नाप, डिलीवरी समय और दो-भाग दर्जी टोकन पर्ची तैयार करें"
                  : "Attach fitting notes, delivery promise, and 2-part tailor token slip"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close alteration modal"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {showPrintSlip ? (
          <div className="flex flex-1 flex-col items-center overflow-y-auto bg-slate-100 p-6">
            <div className="w-full max-w-sm rounded-xl border-2 border-dashed border-slate-300 bg-white p-5 text-slate-900 shadow-sm print:m-0 print:border-none print:p-0 print:shadow-none">
              <div className="border-b-2 border-dashed border-slate-400 pb-4">
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700">
                    PART 1: MASTER TAILOR JOB CARD
                  </span>
                  <span className="text-xs font-extrabold text-slate-900">{tokenNumber}</span>
                </div>
                <div className="mt-2 space-y-1 text-xs">
                  <p className="text-sm font-bold text-slate-900">{activeLine?.productName}</p>
                  <p className="text-slate-600">
                    SKU: {activeLine?.sku} · Size: {activeLine?.size || "Free"} · Colour: {activeLine?.colour || "Standard"}
                  </p>
                  <p className="text-slate-800">
                    <strong>Tailor:</strong> {tailorName}
                  </p>
                  <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <p className="text-[11px] font-bold text-slate-700">Service: {serviceType}</p>
                    <p className="mt-0.5 text-xs font-medium text-slate-900">
                      Instructions: {instructions || "Standard adjustment"}
                    </p>
                  </div>
                  <p className="mt-2 text-[11px] font-semibold text-rose-700">
                    Promise Date:{" "}
                    {new Date(readyDate).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </p>
                </div>
              </div>

              <div className="my-3 flex items-center justify-center gap-2 font-mono text-[10px] text-slate-400">
                <Scissors className="h-3.5 w-3.5" />
                <span>---------------- CUT HERE ----------------</span>
              </div>

              <div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="rounded bg-sky-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-700">
                    PART 2: CUSTOMER CLAIM TOKEN
                  </span>
                  <span className="text-xs font-extrabold text-slate-900">{tokenNumber}</span>
                </div>
                <div className="mt-2 space-y-1 text-xs">
                  <p className="font-bold text-slate-900">{activeLine?.productName}</p>
                  <p className="text-slate-600">Service: {serviceType}</p>
                  <p className="text-slate-800">
                    Alteration Fee: {feeMinor === 0 ? "Complimentary (₹0)" : formatMinor(feeMinor)}
                  </p>
                  <p className="mt-2 text-[11px] font-semibold text-emerald-700">
                    Ready By:{" "}
                    {new Date(readyDate).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </p>
                  <p className="mt-2 text-[10px] italic text-slate-400">
                    Present this token at the alteration desk upon collection.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex min-h-11 items-center gap-2 rounded-xl bg-sky-600 px-5 text-xs font-bold text-white shadow-sm hover:bg-sky-700"
              >
                <Printer className="h-4 w-4" /> Print Browser Slip
              </button>
              <button
                type="button"
                onClick={handleDownloadEscPos}
                className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-4 w-4" /> Export ESC/POS (.bin)
              </button>
              <button
                type="button"
                onClick={() => setShowPrintSlip(false)}
                className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Back to Details
              </button>
            </div>
          </div>
        ) : cartLines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-500">
            <Scissors className="mb-3 h-10 w-10 text-slate-300" />
            <p className="text-sm font-semibold text-slate-800">
              {lang === "hi" ? "झोली में कोई कपड़ा नहीं है" : "No garments in cart to alter"}
            </p>
            <p className="mt-1 text-xs">
              {lang === "hi"
                ? "सिलाई निर्देश जोड़ने के लिए पहले बिल में कपड़ा जोड़ें।"
                : "Scan or select an apparel item first to book tailoring."}
            </p>
          </div>
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">
                1. {lang === "hi" ? "कपड़ा चुनें" : "Select Garment Item"}
              </label>
              <div className="grid gap-2 sm:grid-cols-2">
                {cartLines.map((l) => {
                  const selected = l.variantId === activeLine?.variantId;
                  return (
                    <button
                      key={l.variantId}
                      type="button"
                      onClick={() => setActiveVariantId(l.variantId)}
                      className={`flex min-h-11 items-center justify-between rounded-xl border p-3 text-left transition-all ${
                        selected
                          ? "border-amber-500 bg-amber-50/70 ring-1 ring-amber-500"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <p className="truncate text-xs font-bold text-slate-900">{l.productName}</p>
                        <p className="text-[11px] text-slate-500">
                          {l.size || "Free"} {l.colour ? `· ${l.colour}` : ""}
                        </p>
                      </div>
                      {l.alteration && (
                        <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          Added
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  2. {lang === "hi" ? "सिलाई का प्रकार" : "Alteration Service"}
                </label>
                <select
                  value={serviceType}
                  onChange={(e) => {
                    const name = e.target.value;
                    setServiceType(name);
                    const found = ALTERATION_SERVICES.find((s) => s.name === name);
                    if (found) setFeeMinor(found.defaultFeeMinor);
                  }}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:border-sky-500 focus:outline-none"
                >
                  {ALTERATION_SERVICES.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name} ({s.defaultFeeMinor === 0 ? "Free" : formatMinor(s.defaultFeeMinor)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <User className="h-3.5 w-3.5 text-slate-400" />{" "}
                  {lang === "hi" ? "मास्टर दर्जी चुनें" : "Assign Master Tailor"}
                </label>
                <select
                  value={tailorName}
                  onChange={(e) => setTailorName(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:border-sky-500 focus:outline-none"
                >
                  {TAILORS.map((tailor) => (
                    <option key={tailor} value={tailor}>
                      {tailor}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <FileText className="h-3.5 w-3.5 text-slate-400" /> 3.{" "}
                {lang === "hi" ? "नाप व खास निर्देश" : "Exact Measurements & Notes"}
              </label>
              <textarea
                rows={3}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="e.g., Trouser length minus 2 inches with blind hem. Waist reduce by 0.5 inch."
                className="w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" /> 4.{" "}
                  {lang === "hi" ? "तैयार मिलने का समय" : "Delivery Promise Date & Time"}
                </label>
                <input
                  type="datetime-local"
                  value={readyDate}
                  onChange={(e) => setReadyDate(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  5. {lang === "hi" ? "सिलाई शुल्क (₹)" : "Tailoring Fee Note (₹)"}
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    ₹
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={Math.round(feeMinor / 100)}
                    onChange={(e) => setFeeMinor(Math.max(0, Number(e.target.value) * 100))}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-7 pr-3 text-xs font-bold tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-2">
            {activeLine?.alteration && (
              <button
                type="button"
                onClick={handleRemoveAlteration}
                className="min-h-11 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                {lang === "hi" ? "हटाएं" : "Remove Note"}
              </button>
            )}
            {activeLine && !showPrintSlip && (
              <button
                type="button"
                onClick={() => setShowPrintSlip(true)}
                className="flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Printer className="h-4 w-4 text-sky-600" />
                {lang === "hi" ? "टोकन पर्ची देखें" : "Preview Tailor Slip"}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              {lang === "hi" ? "रद्द करें" : "Cancel"}
            </button>
            {activeLine && (
              <button
                type="button"
                onClick={handleSave}
                className="flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-600 px-5 text-xs font-bold text-white shadow-sm hover:bg-amber-700"
              >
                <CheckCircle2 className="h-4 w-4" />
                {lang === "hi" ? "बिल पर जोड़ें" : "Save Alteration Note"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
