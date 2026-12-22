"use client";

import React, { useEffect, useState } from "react";
import { CalendarOff, CheckCircle2 } from "lucide-react";

interface BranchHolidayConfig {
  weeklyHolidays: Record<string, number[]>;
  dateHolidays: Record<string, { branch: string; date: string; reason?: string; markedBy?: string; markedAt: string }>;
}

const WEEKDAYS = [
  { idx: 0, short: "Sun" },
  { idx: 1, short: "Mon" },
  { idx: 2, short: "Tue" },
  { idx: 3, short: "Wed" },
  { idx: 4, short: "Thu" },
  { idx: 5, short: "Fri" },
  { idx: 6, short: "Sat" },
];

export default function BranchHolidayPanel({
  branches,
  selectedBranch,
  selectedDate,
  markedBy = "Admin",
}: {
  branches: string[];
  selectedBranch: string;
  selectedDate: string;
  markedBy?: string;
}) {
  const realBranches = branches.filter((b) => b && b !== "All Branches");
  const [targetBranch, setTargetBranch] = useState<string>(
    selectedBranch !== "All Branches" ? selectedBranch : realBranches[0] || "KPHB Branch"
  );
  const [config, setConfig] = useState<BranchHolidayConfig>({
    weeklyHolidays: {},
    dateHolidays: {},
  });
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (selectedBranch && selectedBranch !== "All Branches") {
      setTargetBranch(selectedBranch);
    } else if (!targetBranch && realBranches[0]) {
      setTargetBranch(realBranches[0]);
    }
  }, [selectedBranch, realBranches.length]);

  const loadConfig = async () => {
    try {
      const res = await fetch("/api/admin/branch-holidays", { cache: "no-store" });
      const data = await res.json();
      if (data?.success && data.config) {
        setConfig(data.config);
      }
    } catch {}
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const bKey = targetBranch.trim().toLowerCase();
  const dateKey = `${bKey}::${selectedDate}`;
  const isDateMarked = Boolean(selectedDate && config.dateHolidays?.[dateKey]);
  const weeklyDays: number[] = config.weeklyHolidays?.[bKey] || [];

  const selectedWeekdayIdx = (() => {
    if (!selectedDate) return -1;
    const parts = selectedDate.split("-").map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return -1;
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
  })();
  const isWeeklyHolidayOnDate = selectedWeekdayIdx >= 0 && weeklyDays.includes(selectedWeekdayIdx);
  const isHolidayEffective = isDateMarked || isWeeklyHolidayOnDate;

  const toggleDateHoliday = async () => {
    if (!targetBranch || !selectedDate) return;
    try {
      setSaving(true);
      const res = await fetch("/api/admin/branch-holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_date_holiday",
          branch: targetBranch,
          date: selectedDate,
          isHoliday: !isDateMarked,
          reason: reason.trim() || "Branch Holiday",
          markedBy,
        }),
      });
      const data = await res.json();
      if (data?.success && data.config) {
        setConfig(data.config);
      }
    } finally {
      setSaving(false);
    }
  };

  const toggleWeekday = async (dayIdx: number) => {
    if (!targetBranch) return;
    const next = weeklyDays.includes(dayIdx)
      ? weeklyDays.filter((d) => d !== dayIdx)
      : [...weeklyDays, dayIdx];
    try {
      setSaving(true);
      const res = await fetch("/api/admin/branch-holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_weekly_holidays",
          branch: targetBranch,
          weekdays: next,
        }),
      });
      const data = await res.json();
      if (data?.success && data.config) {
        setConfig(data.config);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
              isHolidayEffective
                ? "bg-rose-50 border-rose-200 text-rose-600"
                : "bg-slate-50 border-slate-200 text-slate-600"
            }`}
          >
            <CalendarOff className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-extrabold text-slate-900">
                Branch Holiday &amp; Weekly Off Control
              </h3>
              {isHolidayEffective && (
                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-extrabold">
                  HOLIDAY ACTIVE — Punch In Blocked
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Mark a specific date or weekly day (Sun–Sat) as a holiday for a branch. Staff of that branch cannot punch in on holiday days.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={targetBranch}
            onChange={(e) => setTargetBranch(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white"
          >
            <option value="All Branches">All Branches</option>
            {realBranches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <input
            type="text"
            placeholder="Holiday reason (optional)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-700 w-44"
          />

          <button
            type="button"
            disabled={saving || !selectedDate}
            onClick={toggleDateHoliday}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer disabled:opacity-50 ${
              isDateMarked
                ? "bg-rose-600 text-white border-rose-600 hover:bg-rose-700"
                : "bg-slate-900 text-white border-slate-900 hover:bg-slate-800"
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              {isDateMarked
                ? `Unmark ${selectedDate} Holiday`
                : `Mark ${selectedDate || "Date"} as Holiday`}
            </span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
        <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mr-1">
          Weekly Holiday ({targetBranch}):
        </span>
        {WEEKDAYS.map((wd) => {
          const active = weeklyDays.includes(wd.idx);
          return (
            <button
              key={wd.idx}
              type="button"
              disabled={saving}
              onClick={() => toggleWeekday(wd.idx)}
              className={`px-3 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer disabled:opacity-50 ${
                active
                  ? "bg-rose-600 text-white border-rose-600 shadow-2xs"
                  : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
              }`}
            >
              {wd.short}
            </button>
          );
        })}
      </div>
    </div>
  );
}
