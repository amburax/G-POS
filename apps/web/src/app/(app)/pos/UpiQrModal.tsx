"use client";

import { useEffect, useState } from "react";
import { Check, CheckCircle2, Copy, Pencil, QrCode, X } from "lucide-react";
import { formatMinor } from "@/server/sales/saleTotals";
import { playScanBeep } from "@/client/pos/posSound";
import { DigitalReceiptQr } from "./DigitalReceiptQr";
import type { PosLanguage } from "./posI18n";

const UPI_VPA_STORAGE_KEY = "amburax_store_upi_vpa";

interface UpiQrModalProps {
  open: boolean;
  onClose: () => void;
  lang?: PosLanguage;
  totalMinor: number;
  storeName: string;
  billNumber?: string;
  onSelectUpiTender?: () => void;
}

export function UpiQrModal({
  open,
  onClose,
  lang = "en",
  totalMinor,
  storeName,
  billNumber = "POS-BILL",
  onSelectUpiTender,
}: UpiQrModalProps) {
  const [copied, setCopied] = useState(false);
  const [merchantVpa, setMerchantVpa] = useState("");
  const [editingVpa, setEditingVpa] = useState(false);
  const [vpaDraft, setVpaDraft] = useState("");

  useEffect(() => {
    if (!open) return;
    try {
      const saved = window.localStorage.getItem(UPI_VPA_STORAGE_KEY) || "";
      setMerchantVpa(saved);
      setVpaDraft(saved);
      setEditingVpa(!saved);
    } catch {
      setEditingVpa(true);
    }
  }, [open]);

  if (!open) return null;

  const rupees = (totalMinor / 100).toFixed(2);
  const hasVpa = merchantVpa.trim().includes("@");
  const upiUrl = hasVpa
    ? `upi://pay?pa=${encodeURIComponent(merchantVpa.trim())}&pn=${encodeURIComponent(storeName)}&am=${rupees}&tn=${encodeURIComponent(billNumber)}&cu=INR`
    : "";

  const handleSaveVpa = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = vpaDraft.trim();
    if (!cleaned.includes("@")) return;
    setMerchantVpa(cleaned);
    setEditingVpa(false);
    try {
      window.localStorage.setItem(UPI_VPA_STORAGE_KEY, cleaned);
    } catch {
      // ignore storage failure
    }
  };

  const handleCopyLink = () => {
    if (!upiUrl) return;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(upiUrl);
      setCopied(true);
      playScanBeep();
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upi-qr-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div className="relative flex w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 text-white shadow-xs">
              <QrCode className="h-5 w-5" />
            </span>
            <div>
              <h2 id="upi-qr-title" className="text-sm font-bold">
                {lang === "hi" ? "UPI QR स्कैन व भुगतान" : "Scan & Pay via UPI"}
              </h2>
              <p className="text-[11px] text-emerald-100">{storeName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR modal"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-white/80 hover:bg-white/20 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col items-center p-6 text-center">
          <div className="mb-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {lang === "hi" ? "भुगतान राशि" : "Amount to Pay"}
            </p>
            <p className="text-3xl font-extrabold tabular-nums text-slate-900">
              {formatMinor(totalMinor)}
            </p>
          </div>

          {editingVpa || !hasVpa ? (
            <form onSubmit={handleSaveVpa} className="w-full space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left">
              <label htmlFor="store-upi-vpa" className="block text-xs font-bold text-slate-700">
                {lang === "hi" ? "दुकान की UPI ID दर्ज करें" : "Enter Store UPI ID (VPA)"}
              </label>
              <input
                id="store-upi-vpa"
                type="text"
                required
                value={vpaDraft}
                onChange={(e) => setVpaDraft(e.target.value)}
                placeholder="e.g., myshop@okicici"
                className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-11 w-full rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
              >
                {lang === "hi" ? "UPI QR दिखाएं" : "Save VPA & Show QR"}
              </button>
            </form>
          ) : (
            <>
              <div className="relative flex items-center justify-center rounded-2xl border-2 border-emerald-500 bg-white p-2 shadow-md">
                <DigitalReceiptQr value={upiUrl} size={196} />
              </div>

              <div className="mt-4 flex items-center justify-center gap-2 text-[11px] font-semibold text-slate-500">
                <span className="rounded-md bg-slate-100 px-2 py-0.5">PhonePe</span>
                <span>·</span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5">Google Pay</span>
                <span>·</span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5">Paytm</span>
              </div>

              <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
                <span>
                  VPA: <strong className="text-slate-800">{merchantVpa}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setEditingVpa(true)}
                  aria-label="Edit store UPI ID"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50 p-4">
          <button
            type="button"
            disabled={!upiUrl}
            onClick={handleCopyLink}
            className="amb-press flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? (lang === "hi" ? "कॉपी हो गया" : "Copied") : (lang === "hi" ? "लिंक कॉपी करें" : "Copy Link")}</span>
          </button>
          {onSelectUpiTender && (
            <button
              type="button"
              onClick={() => {
                onSelectUpiTender();
                onClose();
              }}
              className="amb-press flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-bold text-white shadow-md hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{lang === "hi" ? "UPI चुनें" : "Use UPI Tender"}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
