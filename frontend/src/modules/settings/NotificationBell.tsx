"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { BellNotificationItem, BellNotificationsResponse } from "@kawan-lrs/shared";
import { useAdminAuth } from "@/lib/auth-context";
import { fetchBellNotifications, markBellNotificationsRead } from "./api";

const EMPTY_BELL: BellNotificationsResponse = {
  unreadCount: 0,
  unreadSurveyCount: 0,
  unreadComplaintCount: 0,
  items: [],
};

export function NotificationBell() {
  const router = useRouter();
  const { hasAnyPermission } = useAdminAuth();
  const canUseBell = hasAnyPermission([
    "notifications.survey.receive",
    "notifications.complaint.receive",
    "survey.view",
    "complaint.view",
  ]);

  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<BellNotificationsResponse>(EMPTY_BELL);
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => {
    if (!canUseBell) return;
    let cancelled = false;

    const load = () => {
      fetchBellNotifications()
        .then((res) => {
          if (!cancelled) setData(res);
        })
        .catch(() => undefined);
    };

    load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [canUseBell]);

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(e: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  if (!canUseBell) return null;

  async function toggleOpen() {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      fetchBellNotifications()
        .then((res) => setData(res))
        .catch(() => undefined);
    }
  }

  async function handleItemClick(item: BellNotificationItem) {
    try {
      await markBellNotificationsRead({
        scope: "ITEM",
        itemType: item.type,
        itemId: item.id,
      });
      setData((prev) => ({
        ...prev,
        unreadCount: Math.max(0, prev.unreadCount - 1),
        unreadSurveyCount:
          item.type === "SURVEY" ? Math.max(0, prev.unreadSurveyCount - 1) : prev.unreadSurveyCount,
        unreadComplaintCount:
          item.type === "COMPLAINT"
            ? Math.max(0, prev.unreadComplaintCount - 1)
            : prev.unreadComplaintCount,
        items: prev.items.filter((i) => !(i.id === item.id && i.type === item.type)),
      }));
    } catch {
      // Tetap lanjutkan navigasi
    }
    setOpen(false);
    if (item.targetPath) {
      router.push(item.targetPath);
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    try {
      await markBellNotificationsRead({ scope: "ALL" });
      setData(EMPTY_BELL);
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={toggleOpen}
        aria-label="Lonceng Notifikasi Dashboard"
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-[var(--c-lrs-blue)]"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {data.unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#D32F2F] px-1 text-[10px] font-black text-white shadow-xs">
            {data.unreadCount > 99 ? "99+" : data.unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Daftar Notifikasi Belum Dibaca"
          className="fixed top-16 right-3 left-3 z-50 rounded-2xl border border-slate-200 bg-white shadow-2xl sm:absolute sm:top-full sm:right-0 sm:left-auto sm:mt-2 sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <p className="text-xs font-extrabold text-slate-900">
                Notifikasi Masuk ({data.unreadCount})
              </p>
              <p className="text-[10px] text-slate-500">
                Survei: {data.unreadSurveyCount} · Keluhan: {data.unreadComplaintCount}
              </p>
            </div>
            {data.unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAllRead}
                className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[var(--c-lrs-blue)] hover:bg-blue-100 disabled:opacity-50"
              >
                {markingAll ? "..." : "Tandai semua dibaca"}
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {data.items.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-slate-500">
                Tidak ada notifikasi baru yang belum dibaca.
              </p>
            ) : (
              data.items.map((item) => (
                <button
                  key={`${item.type}-${item.id}`}
                  type="button"
                  onClick={() => handleItemClick(item)}
                  className="block w-full px-4 py-3 text-left transition-colors hover:bg-slate-50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={[
                        "rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold",
                        item.severity === "CRITICAL"
                          ? "border-rose-200 bg-rose-50 text-[#D32F2F]"
                          : item.severity === "WARNING"
                            ? "border-amber-200 bg-amber-50 text-amber-800"
                            : "border-blue-200 bg-blue-50 text-[var(--c-lrs-blue)]",
                      ].join(" ")}
                    >
                      {item.type === "COMPLAINT" ? "KELUHAN" : "SURVEI"} · {item.referenceNo}
                    </span>
                    <span className="text-[10px] text-slate-400">{item.createdAtWib}</span>
                  </div>
                  <p className="mt-1 line-clamp-1 text-xs font-bold text-slate-900">{item.title}</p>
                  <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">{item.subtitle}</p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
