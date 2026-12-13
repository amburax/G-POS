"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Coins,
  ExternalLink,
  Loader2,
  Lock,
  Share2,
  Unlock,
  Wallet,
  X,
} from "lucide-react";
import { formatMinor } from "@/server/sales/saleTotals";
import { playScanBeep, playSuccessChime } from "@/client/pos/posSound";
import { POS_TRANSLATIONS, type PosLanguage } from "./posI18n";

export interface TillSessionState {
  sessionId: string;
  deviceId: string;
  deviceName: string;
  deviceCode: string;
  openedAt: string;
  openingFloatMinor: number | null;
}

interface PosDeviceOption {
  id: string;
  name: string;
  code: string;
  status: string;
}

interface TillShiftModalProps {
  open: boolean;
  onClose: () => void;
  lang: PosLanguage;
  storeName: string;
  cashierName: string;
  activeSession: TillSessionState | null;
  onSessionUpdated: (session: TillSessionState | null) => void;
}

export function TillShiftModal({
  open,
  onClose,
  lang,
  storeName,
  cashierName,
  activeSession,
  onSessionUpdated,
}: TillShiftModalProps) {
  const t = POS_TRANSLATIONS[lang];
  const [devices, setDevices] = useState<PosDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [floatInput, setFloatInput] = useState<string>("2000");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || activeSession) return;
    let alive = true;
    setLoading(true);
    setError(null);

    fetch("/api/v1/pos/devices")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive) return;
        const activeDevs = ((d?.devices as PosDeviceOption[]) || []).filter(
          (dev) => dev.status === "ACTIVE",
        );
        setDevices(activeDevs);
        if (activeDevs[0] && !selectedDeviceId) {
          setSelectedDeviceId(activeDevs[0].id);
        }
      })
      .catch(() => {
        if (alive) setError("Could not load store terminals.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [open, activeSession, selectedDeviceId]);

  if (!open) return null;

  const handleOpenTill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDeviceId) {
      setError(
        lang === "hi"
          ? "कृपया सेटिंग्स से एक टर्मिनल जोड़ें या चुनें।"
          : "No active terminal found. Pair a terminal in Settings -> Terminals first.",
      );
      return;
    }

    const floatRupees = parseFloat(floatInput) || 0;
    const floatMinor = Math.max(0, Math.round(floatRupees * 100));
    setSubmitting(true);
    setError(null);

    try {
      const openRes = await fetch("/api/v1/pos/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ posDeviceId: selectedDeviceId }),
      });
      const openData = await openRes.json().catch(() => null);
      if (!openRes.ok || !openData?.session?.id) {
        throw new Error(openData?.error?.message || "Could not open POS shift.");
      }

      const session = openData.session as { id: string; openedAt: string; posDeviceId: string };
      let recordedFloat: number | null = floatMinor;

      if (floatMinor >= 0) {
        const cashRes = await fetch(`/api/v1/pos/sessions/${session.id}/opening-cash`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amountMinor: floatMinor }),
        });
        if (!cashRes.ok) {
          recordedFloat = null;
        }
      }

      const dev = devices.find((d) => d.id === selectedDeviceId);
      playSuccessChime();
      onSessionUpdated({
        sessionId: session.id,
        deviceId: selectedDeviceId,
        deviceName: dev?.name ?? "POS Till",
        deviceCode: dev?.code ?? "POS",
        openedAt: session.openedAt,
        openingFloatMinor: recordedFloat,
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to open till.");
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappSummaryText = activeSession
    ? encodeURIComponent(
        `🏪 *${storeName.toUpperCase()} — TILL SHIFT STATUS*\n` +
          `🖥️ *Terminal:* ${activeSession.deviceName} (${activeSession.deviceCode})\n` +
          `👤 *Cashier:* ${cashierName}\n` +
          `💼 *Opening Float:* ${activeSession.openingFloatMinor !== null ? formatMinor(activeSession.openingFloatMinor) : "Not recorded"}\n` +
          `⏱️ *Opened:* ${new Date(activeSession.openedAt).toLocaleString("en-IN")}`,
      )
    : "";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="till-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl animate-in fade-in zoom-in-95 duration-150">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 bg-slate-50/80 px-6 py-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                activeSession ? "bg-emerald-100 text-emerald-700" : "bg-sky-100 text-sky-700"
              }`}
            >
              {activeSession ? <Lock className="h-5 w-5" /> : <Unlock className="h-5 w-5" />}
            </div>
            <div>
              <h2 id="till-modal-title" className="text-base font-bold text-slate-900">
                {activeSession
                  ? lang === "hi"
                    ? "गल्ला चालू स्थिति व दिन समाप्ति"
                    : "Active Till Shift & Cash Drawer"
                  : lang === "hi"
                    ? "दुकान गल्ला शुरुआत (Morning Till Open)"
                    : "Open Till Shift & Opening Float"}
              </h2>
              <p className="text-xs text-slate-500">
                {activeSession
                  ? `${t.tillActive} · ${cashierName} · ${storeName}`
                  : `${t.tillClosed} · ${storeName}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close till modal"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {error && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {!activeSession ? (
            loading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
                <span>{lang === "hi" ? "टर्मिनल लोड हो रहे हैं..." : "Loading store terminals..."}</span>
              </div>
            ) : devices.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-5 text-center">
                <Wallet className="mx-auto mb-2 h-8 w-8 text-amber-600" />
                <p className="text-sm font-bold text-slate-900">
                  {lang === "hi" ? "कोई सक्रिय टर्मिनल नहीं मिला" : "No Active POS Terminal Found"}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {lang === "hi"
                    ? "गल्ला शुरू करने के लिए पहले सेटिंग्स -> टर्मिनल में कम से कम एक टर्मिनल जोड़ें।"
                    : "Register and activate a till terminal before opening a shift."}
                </p>
                <Link
                  href="/settings/terminals"
                  onClick={onClose}
                  className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-sky-600 px-4 text-xs font-bold text-white hover:bg-sky-700"
                >
                  <span>Go to Terminal Settings</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : (
              <form onSubmit={handleOpenTill} className="space-y-5">
                <div>
                  <label htmlFor="till-device-select" className="block text-xs font-semibold text-slate-700">
                    {lang === "hi" ? "काउंटर / टर्मिनल चुनें" : "Select Terminal"}
                  </label>
                  <select
                    id="till-device-select"
                    value={selectedDeviceId}
                    onChange={(e) => setSelectedDeviceId(e.target.value)}
                    className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900 focus:border-sky-500 focus:outline-none"
                  >
                    {devices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="rounded-xl border border-sky-100 bg-sky-50/60 p-4">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-sky-950">
                    <Coins className="h-4 w-4 text-sky-600" />
                    <span>{t.openingFloat}</span>
                  </h3>
                  <p className="mt-1 text-xs text-sky-800">
                    {lang === "hi"
                      ? "दिन की शुरुआत में गल्ले में रखे जाने वाले सिक्के और नोट दर्ज करें।"
                      : "Specify opening drawer cash balance before billing."}
                  </p>

                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {["1000", "2000", "5000"].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          playScanBeep();
                          setFloatInput(preset);
                        }}
                        className={`min-h-11 rounded-lg border px-2 text-xs font-bold transition-all ${
                          floatInput === preset
                            ? "border-sky-500 bg-sky-600 text-white shadow-xs"
                            : "border-slate-200 bg-white text-slate-700 hover:border-sky-300"
                        }`}
                      >
                        ₹{Number(preset).toLocaleString("en-IN")}
                      </button>
                    ))}
                  </div>

                  <div className="mt-3">
                    <label htmlFor="float-input" className="block text-xs font-semibold text-slate-700">
                      {lang === "hi" ? "रोकड़ा रकम दर्ज करें (₹)" : "Opening Cash Float (₹)"}
                    </label>
                    <div className="relative mt-1">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                        ₹
                      </span>
                      <input
                        id="float-input"
                        type="number"
                        min="0"
                        step="1"
                        required
                        value={floatInput}
                        onChange={(e) => setFloatInput(e.target.value)}
                        className="h-12 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-4 text-base font-bold text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-4 focus:ring-sky-500/15"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-bold text-white shadow-md shadow-sky-600/20 transition-all hover:bg-sky-700 disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlock className="h-4 w-4" />}
                  <span>
                    {lang === "hi"
                      ? `₹${parseFloat(floatInput) || 0} के साथ गल्ला शुरू करें`
                      : `Open Shift with ₹${parseFloat(floatInput) || 0} Float`}
                  </span>
                </button>
              </form>
            )
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <span className="block text-[11px] font-semibold uppercase text-slate-500">
                    {lang === "hi" ? "टर्मिनल" : "Terminal"}
                  </span>
                  <span className="mt-1 block text-sm font-extrabold text-slate-900">
                    {activeSession.deviceName} ({activeSession.deviceCode})
                  </span>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                  <span className="block text-[11px] font-semibold uppercase text-emerald-800">
                    {t.openingFloat}
                  </span>
                  <span className="mt-1 block text-sm font-extrabold text-emerald-900">
                    {activeSession.openingFloatMinor !== null
                      ? formatMinor(activeSession.openingFloatMinor)
                      : "Pending"}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                {lang === "hi"
                  ? "गल्ला बंद करने, नोटों की गिनती और नकद मिलाने के लिए सुरक्षित कैश रजिस्टर पर जाएं।"
                  : "Drawer cash counting, pay-in/out entries, and manager-approved Z-Report closing happen in the Cash Register screen so drawer integrity is always verified."}
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <a
                  href={`https://wa.me/?text=${whatsappSummaryText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  <Share2 className="h-4 w-4 text-emerald-700" />
                  <span>{t.sendOwnerReport}</span>
                </a>
                <Link
                  href={`/cash/${activeSession.sessionId}`}
                  onClick={onClose}
                  className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white shadow-md hover:bg-slate-800"
                >
                  <Lock className="h-4 w-4 text-rose-400" />
                  <span>{t.closeTill}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
