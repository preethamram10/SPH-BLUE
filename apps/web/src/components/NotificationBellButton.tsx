"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Bell, CheckCheck, X } from "lucide-react";

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  branch?: string;
  createdAt: string;
  isRead: boolean;
}

interface NotificationBellButtonProps {
  role: string;
  branch?: string;
  userId?: string;
  readerKey?: string;
}

function formatNotificationTime(isoStr: string): string {
  if (!isoStr) return "";
  const dt = new Date(isoStr);
  if (isNaN(dt.getTime())) return "";
  const now = new Date();
  const isToday =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  const timePart = dt.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  if (isToday) return `Today, ${timePart}`;
  const datePart = dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
  });
  return `${datePart}, ${timePart}`;
}

export function NotificationBellButton({
  role,
  branch = "",
  userId = "",
  readerKey,
}: NotificationBellButtonProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);

  const effectiveReaderKey = readerKey || `${role}_${userId || branch || "STAFF"}`;

  const fetchNotifications = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const qs = new URLSearchParams({
        role: role || "",
        branch: branch || "",
        userId: userId || "",
        readerKey: effectiveReaderKey,
      }).toString();
      const res = await fetch(`/api/notifications?${qs}`, { cache: "no-store" });
      const data = await res.json();
      if (data.success && Array.isArray(data.notifications)) {
        setItems(data.notifications.slice(0, 10));
        setUnreadCount(Number(data.unreadCount) || 0);
      }
    } catch {
      // Keep existing state
    } finally {
      if (!silent) setLoading(false);
    }
  }, [role, branch, userId, effectiveReaderKey]);

  useEffect(() => {
    fetchNotifications(true);
    const interval = setInterval(() => fetchNotifications(true), 30000);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const handleMarkRead = async (id: string) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, isRead: true } : it)));
    setUnreadCount((c) => Math.max(0, c - 1));
    try {
      await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mark_read",
          id,
          readerKey: effectiveReaderKey,
          role,
          branch,
          userId,
        }),
      });
    } catch {}
  };

  const handleMarkAllRead = async () => {
    setItems((prev) => prev.map((it) => ({ ...it, isRead: true })));
    setUnreadCount(0);
    try {
      await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mark_all_read",
          readerKey: effectiveReaderKey,
          role,
          branch,
          userId,
        }),
      });
    } catch {}
  };

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) fetchNotifications(false);
        }}
        className="relative w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 flex items-center justify-center transition cursor-pointer"
        title="Notifications"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-slate-900 text-white text-[9.5px] font-bold flex items-center justify-center">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-xl border border-slate-200 shadow-lg z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-white">
            <div>
              <h3 className="text-xs font-bold text-slate-900">Notifications</h3>
              <p className="text-[10.5px] text-slate-500">Latest 10 updates</p>
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10.5px] font-semibold text-slate-800 cursor-pointer"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {loading && items.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">Loading notifications...</div>
            ) : items.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">No recent notifications</div>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  className={`px-4 py-3 text-xs ${item.isRead ? "bg-white" : "bg-slate-50"}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 flex-1">
                      {!item.isRead && (
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-900 mt-1.5 shrink-0" />
                      )}
                      <span className={`font-semibold ${item.isRead ? "text-slate-600" : "text-slate-900"}`}>
                        {item.title}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 whitespace-nowrap">
                      {formatNotificationTime(item.createdAt)}
                    </span>
                  </div>

                  {item.body && (
                    <p className={`mt-1 text-[11px] leading-relaxed ${item.isRead ? "text-slate-400" : "text-slate-600"}`}>
                      {item.body}
                    </p>
                  )}

                  {!item.isRead && (
                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleMarkRead(item.id)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[10.5px] font-medium text-slate-700 cursor-pointer"
                      >
                        <CheckCheck className="w-3 h-3" />
                        <span>Mark as read</span>
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
