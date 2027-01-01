"use client";

import React, { useEffect, type ReactNode } from "react";
import { ShoppingBag, X } from "lucide-react";
import { formatMinor } from "@/server/sales/saleTotals";
import type { PosLanguage } from "@/app/(app)/pos/posI18n";

export interface CartMobileDrawerProps {
  itemCount: number;
  totalMinor: number;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  lang?: PosLanguage;
  children: ReactNode;
}

export function CartMobileDrawer({
  itemCount,
  totalMinor,
  isOpen,
  onOpenChange,
  lang = "en",
  children,
}: CartMobileDrawerProps) {
  // Lock body scroll when mobile drawer is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  return (
    <>
      {/* Sticky Floating Bottom Bar for Mobile & Tablet screens (< 1024px) */}
      <div className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-between border-t border-slate-200 bg-white/95 px-4 py-2.5 shadow-lg backdrop-blur-md lg:hidden print:hidden">
        <div className="flex flex-col">
          <span className="text-[11px] font-medium text-slate-500">
            {itemCount} {itemCount === 1 ? "item" : "items"}
          </span>
          <span className="text-[16px] font-bold tabular-nums text-slate-900">
            {formatMinor(totalMinor)}
          </span>
        </div>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          onClick={() => onOpenChange(true)}
          className="amb-press flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-[14px] font-bold text-white shadow-md transition-colors hover:bg-emerald-700 active:bg-emerald-800"
        >
          <ShoppingBag className="h-4 w-4" />
          <span>{lang === "hi" ? "झोली देखें व भुगतान करें" : "Review Cart & Pay"}</span>
        </button>
      </div>

      {/* Slide-Up Bottom Sheet Drawer Overlay */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cart &amp; Checkout"
          className="fixed inset-0 z-50 flex flex-col justify-end lg:hidden print:hidden"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity"
            onClick={() => onOpenChange(false)}
            aria-hidden="true"
          />

          {/* Drawer Container */}
          <div className="relative flex max-h-[85vh] w-full flex-col rounded-t-2xl bg-white shadow-2xl transition-transform">
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <ShoppingBag className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-[15px] font-bold text-slate-900">
                    {lang === "hi" ? "मौजूदा झोली" : "Current Cart"}
                  </h2>
                  <p className="text-[11px] font-medium text-slate-500">
                    {itemCount} {lang === "hi" ? "सामान" : "items"} &middot; {formatMinor(totalMinor)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close cart drawer"
                onClick={() => onOpenChange(false)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Cart Content */}
            <div className="overflow-y-auto p-4">{children}</div>
          </div>
        </div>
      )}
    </>
  );
}
