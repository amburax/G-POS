"use client";

import React, { useMemo } from "react";
import { formatMinor } from "@/server/sales/saleTotals";

export interface QuickCashCalculatorProps {
  totalMinor: number;
  amountReceived: number | null;
  onAmountChange: (amount: number | null) => void;
}

/**
 * Calculates common Indian currency cash tender suggestions above the bill total.
 */
export function calculateCashSuggestions(totalMinor: number): number[] {
  const totalRupees = totalMinor / 100;
  if (totalRupees <= 0) return [100, 200, 500];

  const suggestions = new Set<number>();

  // Nearest ₹50 increment above total
  const next50 = Math.ceil(totalRupees / 50) * 50;
  if (next50 > totalRupees) suggestions.add(next50);

  // Nearest ₹100 increment above total
  const next100 = Math.ceil(totalRupees / 100) * 100;
  if (next100 > totalRupees) suggestions.add(next100);

  // Common currency note benchmarks (₹200, ₹500, ₹1000, ₹2000, ₹5000)
  const notes = [200, 500, 1000, 2000, 5000];
  for (const note of notes) {
    if (note > totalRupees && suggestions.size < 4) {
      suggestions.add(note);
    }
  }

  // Next round thousand if large bill
  if (totalRupees > 1000) {
    const next1000 = Math.ceil(totalRupees / 1000) * 1000;
    if (next1000 > totalRupees) suggestions.add(next1000);
  }

  return Array.from(suggestions).sort((a, b) => a - b).slice(0, 4);
}

export function QuickCashCalculator({
  totalMinor,
  amountReceived,
  onAmountChange,
}: QuickCashCalculatorProps) {
  const suggestions = useMemo(() => calculateCashSuggestions(totalMinor), [totalMinor]);
  const exactAmount = totalMinor / 100;

  const tenderedMinor = amountReceived == null ? null : Math.round(amountReceived * 100);
  const deltaMinor = tenderedMinor == null ? null : tenderedMinor - totalMinor;

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/50 p-2.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="quick-cash-amount" className="text-[12px] font-semibold text-slate-800">
          Cash Tendered
        </label>
        <div className="relative">
          <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
            ₹
          </span>
          <input
            id="quick-cash-amount"
            type="number"
            value={amountReceived ?? ""}
            onChange={(e) => onAmountChange(e.target.value ? parseFloat(e.target.value) : null)}
            placeholder="0.00"
            inputMode="decimal"
            className="min-h-11 w-36 rounded-lg border border-slate-300 bg-white pl-7 pr-3 text-right text-[15px] font-bold tabular-nums text-slate-900 outline-none transition-colors focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
          />
        </div>
      </div>

      {/* Quick Denomination Chips (Generous 44px hit areas) */}
      <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Quick cash suggestions">
        <button
          type="button"
          onClick={() => onAmountChange(exactAmount)}
          className="amb-press amb-focus min-h-11 cursor-pointer rounded-md border border-emerald-300 bg-emerald-50 text-[12px] font-bold text-emerald-800 transition-colors hover:bg-emerald-100"
        >
          Exact
        </button>
        {suggestions.map((amount) => (
          <button
            key={amount}
            type="button"
            onClick={() => onAmountChange(amount)}
            className="amb-press amb-focus min-h-11 cursor-pointer rounded-md border border-slate-200 bg-white text-[12px] font-bold tabular-nums text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-50"
          >
            ₹{amount.toLocaleString("en-IN")}
          </button>
        ))}
      </div>

      {/* Real-Time Balance & Guidance Box */}
      <div
        aria-live="polite"
        className={`flex items-center justify-between rounded-md px-3 py-2 text-[13px] font-bold ${
          deltaMinor == null
            ? "bg-slate-100 text-slate-600"
            : deltaMinor > 0
            ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
            : deltaMinor < 0
            ? "border border-rose-200 bg-rose-50 text-rose-700"
            : "border border-emerald-200 bg-emerald-50 text-emerald-800"
        }`}
      >
        <span>
          {deltaMinor == null
            ? "Change Due"
            : deltaMinor > 0
            ? "Change to Return"
            : deltaMinor < 0
            ? "Short by"
            : "Exact Amount"}
        </span>
        <span className="text-[15px] tabular-nums tracking-tight">
          {deltaMinor == null
            ? "₹0.00"
            : deltaMinor === 0
            ? "Settled (₹0.00)"
            : formatMinor(Math.abs(deltaMinor))}
        </span>
      </div>
    </div>
  );
}
