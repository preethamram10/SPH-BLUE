"use client";

import React, { useState, useEffect, useMemo } from "react";
import { ChevronLeft, ChevronRight, Camera, Clock, MapPin, ListChecks } from "lucide-react";

interface WebFullAttendanceCalendarProps {
  selectedMonth: string; // YYYY-MM
  onChangeMonth: (month: string) => void;
  logs: any[];
  staffId: string;
  branchName: string;
  loading?: boolean;
  onPreviewPhoto: (photo: {
    url: string;
    title: string;
    location?: string;
    time?: string;
    coords?: any;
  }) => void;
  onViewPunches?: (dayLog: any) => void;
}

function getISTTodayParts() {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [y, m, d] = ymd.split("-").map((n) => parseInt(n, 10));
  return { ymd, year: y, month: m - 1, day: d };
}

function formatDDMMYYYY(ymd: string): string {
  const parts = String(ymd || "").slice(0, 10).split("-");
  return parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : ymd;
}

export const WebFullAttendanceCalendar: React.FC<WebFullAttendanceCalendarProps> = ({
  selectedMonth,
  onChangeMonth,
  logs,
  staffId,
  branchName,
  loading = false,
  onPreviewPhoto,
  onViewPunches,
}) => {
  const [istNow, setIstNow] = useState(getISTTodayParts);
  const [selectedDate, setSelectedDate] = useState<string>(() => getISTTodayParts().ymd);
  const [holidayConfig, setHolidayConfig] = useState<{
    dateHolidays: Record<string, any>;
    weeklyHolidays: Record<string, number[]>;
    staffHolidays: Record<string, any>;
  }>({ dateHolidays: {}, weeklyHolidays: {}, staffHolidays: {} });
  const [leavesList, setLeavesList] = useState<any[]>([]);

  // Auto-roll if month/date changes while page is open
  useEffect(() => {
    const timer = setInterval(() => {
      const fresh = getISTTodayParts();
      setIstNow((prev) => {
        if (prev.ymd === fresh.ymd) return prev;
        const prevYm = `${prev.year}-${String(prev.month + 1).padStart(2, "0")}`;
        const freshYm = `${fresh.year}-${String(fresh.month + 1).padStart(2, "0")}`;
        if (selectedMonth === prevYm) {
          onChangeMonth(freshYm);
          setSelectedDate(fresh.ymd);
        }
        return fresh;
      });
    }, 60000);
    return () => clearInterval(timer);
  }, [selectedMonth, onChangeMonth]);

  // Fetch branch/staff holidays and employee leaves
  useEffect(() => {
    let active = true;
    fetch("/api/admin/branch-holidays", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (active && data?.success && data.config) {
          setHolidayConfig({
            dateHolidays: data.config.dateHolidays || {},
            weeklyHolidays: data.config.weeklyHolidays || {},
            staffHolidays: data.config.staffHolidays || {},
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!staffId) return;
    let active = true;
    fetch(`/api/staff/leaves?staffId=${encodeURIComponent(staffId)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (active && data?.success && Array.isArray(data.leaves)) {
          setLeavesList(data.leaves);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [staffId]);

  const { year, monthIdx } = useMemo(() => {
    const [yStr, mStr] = (selectedMonth || "").split("-");
    const y = parseInt(yStr, 10) || istNow.year;
    const m = (parseInt(mStr, 10) || istNow.month + 1) - 1;
    return { year: y, monthIdx: m };
  }, [selectedMonth, istNow]);

  // Ensure selectedDate stays inside the active month
  useEffect(() => {
    const prefix = `${year}-${String(monthIdx + 1).padStart(2, "0")}`;
    if (!selectedDate.startsWith(prefix)) {
      if (year === istNow.year && monthIdx === istNow.month) {
        setSelectedDate(istNow.ymd);
      } else {
        setSelectedDate(`${prefix}-01`);
      }
    }
  }, [year, monthIdx, selectedDate, istNow]);

  const monthsBack = (istNow.year * 12 + istNow.month) - (year * 12 + monthIdx);
  const canGoPrev = monthsBack < 2;
  const canGoNext =
    year < istNow.year || (year === istNow.year && monthIdx < istNow.month);

  const handlePrevMonth = () => {
    if (!canGoPrev) return;
    const nextM = monthIdx === 0 ? 11 : monthIdx - 1;
    const nextY = monthIdx === 0 ? year - 1 : year;
    const ym = `${nextY}-${String(nextM + 1).padStart(2, "0")}`;
    onChangeMonth(ym);
    setSelectedDate(
      nextY === istNow.year && nextM === istNow.month ? istNow.ymd : `${ym}-01`
    );
  };

  const handleNextMonth = () => {
    if (!canGoNext) return;
    const nextM = monthIdx === 11 ? 0 : monthIdx + 1;
    const nextY = monthIdx === 11 ? year + 1 : year;
    const ym = `${nextY}-${String(nextM + 1).padStart(2, "0")}`;
    onChangeMonth(ym);
    setSelectedDate(
      nextY === istNow.year && nextM === istNow.month ? istNow.ymd : `${ym}-01`
    );
  };

  const logByDate = useMemo(() => {
    const map = new Map<string, any>();
    (logs || []).forEach((l: any) => {
      if (l?.date) map.set(String(l.date).slice(0, 10), l);
    });
    return map;
  }, [logs]);

  const branchKey = (branchName || "").trim().toLowerCase();
  const weeklyOffDays = Array.isArray(holidayConfig.weeklyHolidays[branchKey])
    ? holidayConfig.weeklyHolidays[branchKey]
    : [];

  const getDayInfo = (ymd: string, weekday: number) => {
    const log = logByDate.get(ymd);
    const dateHoliday =
      holidayConfig.dateHolidays[`${branchKey}::${ymd}`] ||
      holidayConfig.dateHolidays[`all branches::${ymd}`];
    const staffHoliday = holidayConfig.staffHolidays[`${staffId}::${ymd}`];
    const isWeeklyOff = weeklyOffDays.includes(weekday);
    const isHoliday = Boolean(dateHoliday || staffHoliday || isWeeklyOff);
    const holidayLabel =
      staffHoliday?.reason ||
      dateHoliday?.reason ||
      (isWeeklyOff ? "Hospital Weekly Off" : "Hospital Holiday");

    const approvedLeave = leavesList.find((l) => {
      if (String(l.status || "").toLowerCase() !== "approved") return false;
      const f = String(l.fromDate || "").slice(0, 10);
      const t = String(l.toDate || l.fromDate || "").slice(0, 10);
      return Boolean(f && ymd >= f && ymd <= t);
    });

    const leaveTypeLower = String(approvedLeave?.leaveType || "").toLowerCase();
    const isHourPerm =
      Boolean(approvedLeave) &&
      (leaveTypeLower.includes("hour") || leaveTypeLower.includes("permission"));
    const isHalfDay = Boolean(approvedLeave) && leaveTypeLower.includes("half");
    const isFullDayLeave = Boolean(approvedLeave) && !isHourPerm && !isHalfDay;

    const punchIn = log?.shift1PunchInTime || log?.punchInTime || "";
    const punchOut = log?.shift2PunchOutTime || log?.shift1PunchOutTime || log?.punchOutTime || "";
    const hasPunchIn = Boolean(punchIn && punchIn !== "—" && punchIn !== "-");
    const isLate = log?.status === "Late" || Number(log?.lateMinutes || 0) > 0;
    const isNotLogin = ymd < istNow.ymd && !hasPunchIn && !isHoliday && !approvedLeave;
    const isPresent =
      !isHoliday && !isFullDayLeave && !isHalfDay && !isHourPerm && hasPunchIn;

    return {
      log,
      punchIn,
      punchOut,
      isHoliday,
      holidayLabel,
      approvedLeave,
      isFullDayLeave,
      isHalfDay,
      isHourPerm,
      isLate,
      isNotLogin,
      isPresent,
    };
  };

  const firstWeekday = new Date(year, monthIdx, 1).getDay();
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const cells: Array<{ day: number | null; ymd: string; weekday: number }> = [];
  for (let i = 0; i < firstWeekday; i++) {
    cells.push({ day: null, ymd: `empty-${i}`, weekday: i });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const ymd = `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({ day: d, ymd, weekday: new Date(year, monthIdx, d).getDay() });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ day: null, ymd: `tail-${cells.length}`, weekday: cells.length % 7 });
  }

  const selParts = selectedDate.split("-").map((n) => parseInt(n, 10));
  const selWeekday =
    selParts.length === 3
      ? new Date(selParts[0], selParts[1] - 1, selParts[2]).getDay()
      : 0;
  const selWeekdayName = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ][selWeekday];
  const selectedInfo = getDayInfo(selectedDate, selWeekday);

  // Collect all photos for selected date
  const selectedPhotos = useMemo(() => {
    const l = selectedInfo.log;
    if (!l) return [];
    const list: Array<{ url: string; title: string; time?: string; location?: string; coords?: any }> = [];
    if (l.shift1PunchInPhoto) {
      list.push({
        url: l.shift1PunchInPhoto,
        title: l.shiftType === "MULTI_STRICT" ? "Shift 1 Punch In" : "Punch In Selfie",
        time: l.shift1PunchInTime || l.punchInTime,
        location: l.shift1PunchInLocation || l.punchInLocation,
        coords: l.shift1PunchInCoords || l.punchInCoords,
      });
    }
    if (l.shift1PunchOutPhoto) {
      list.push({
        url: l.shift1PunchOutPhoto,
        title: l.shiftType === "MULTI_STRICT" ? "Shift 1 Punch Out" : "Punch Out Selfie",
        time: l.shift1PunchOutTime || l.punchOutTime,
        location: l.shift1PunchOutLocation || l.punchOutLocation,
        coords: l.shift1PunchOutCoords || l.punchOutCoords,
      });
    }
    if (l.shift2PunchInPhoto) {
      list.push({
        url: l.shift2PunchInPhoto,
        title: "Shift 2 Punch In",
        time: l.shift2PunchInTime,
        location: l.shift2PunchInLocation,
        coords: l.shift2PunchInCoords,
      });
    }
    if (l.shift2PunchOutPhoto) {
      list.push({
        url: l.shift2PunchOutPhoto,
        title: "Shift 2 Punch Out",
        time: l.shift2PunchOutTime,
        location: l.shift2PunchOutLocation,
        coords: l.shift2PunchOutCoords,
      });
    }
    if (list.length === 0 && l.punchInPhoto) {
      list.push({
        url: l.punchInPhoto,
        title: "Punch In Selfie",
        time: l.punchInTime,
        location: l.punchInLocation,
        coords: l.punchInCoords,
      });
    }
    if (list.length <= 1 && l.punchOutPhoto && !list.some((x) => x.url === l.punchOutPhoto)) {
      list.push({
        url: l.punchOutPhoto,
        title: "Punch Out Selfie",
        time: l.punchOutTime,
        location: l.punchOutLocation,
        coords: l.punchOutCoords,
      });
    }
    return list;
  }, [selectedInfo.log]);

  const monthLabel = new Date(year, monthIdx, 1).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Calendar Grid */}
      <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            disabled={!canGoPrev}
            onClick={handlePrevMonth}
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 flex items-center justify-center text-slate-700 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="text-center">
            <h3 className="text-sm font-black text-slate-900">{monthLabel}</h3>
            <p className="text-[11px] font-semibold text-slate-400">
              Click any date to view Login/Logout time &amp; Selfie Photos (Last 3 months)
            </p>
          </div>
          <button
            type="button"
            disabled={!canGoNext}
            onClick={handleNextMonth}
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 flex items-center justify-center text-slate-700 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-16 text-center text-xs text-slate-400">
            <Clock className="w-6 h-6 text-sky-500 animate-spin mx-auto mb-2" />
            Loading attendance calendar...
          </div>
        ) : (
          <>
            <div className="grid grid-cols-7 gap-1.5 text-center">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((wd) => (
                <div
                  key={wd}
                  className={`py-1 text-[11px] font-extrabold ${
                    wd === "Sun" ? "text-emerald-700" : "text-slate-500"
                  }`}
                >
                  {wd}
                </div>
              ))}

              {cells.map((cell) => {
                if (!cell.day) {
                  return <div key={cell.ymd} className="h-12" />;
                }
                const info = getDayInfo(cell.ymd, cell.weekday);
                const isSelected = selectedDate === cell.ymd;
                const isToday = cell.ymd === istNow.ymd;

                let cellStyle = "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100";
                if (info.isHoliday) {
                  cellStyle = "bg-emerald-100 border-emerald-500 text-emerald-800";
                } else if (info.isFullDayLeave) {
                  cellStyle = "bg-red-100 border-red-500 text-red-700";
                } else if (info.isHalfDay) {
                  cellStyle = "bg-orange-100 border-orange-500 text-orange-700";
                } else if (info.isHourPerm) {
                  cellStyle = "bg-yellow-100 border-yellow-500 text-yellow-800";
                } else if (info.isPresent) {
                  cellStyle = "bg-[#15803d] border-[#166534] text-white";
                }

                return (
                  <button
                    key={cell.ymd}
                    type="button"
                    onClick={() => setSelectedDate(cell.ymd)}
                    className={`relative h-12 rounded-xl border flex flex-col items-center justify-center cursor-pointer transition ${cellStyle} ${
                      isSelected ? "ring-2 ring-sky-600 ring-offset-1" : ""
                    }`}
                  >
                    <span className="text-xs font-extrabold leading-none">{cell.day}</span>
                    {isToday && (
                      <span
                        className={`text-[8px] font-extrabold mt-0.5 ${
                          info.isPresent ? "text-emerald-100" : "text-sky-600"
                        }`}
                      >
                        TODAY
                      </span>
                    )}
                    {info.isLate && (
                      <span
                        title="Late Login"
                        className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-600"
                      />
                    )}
                    {!info.isLate && info.isNotLogin && (
                      <span
                        title="Not Logged In"
                        className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-yellow-500"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Color Legend */}
            <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100 text-[11px] font-bold text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-[#15803d] border border-[#166534]" /> Present
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-500" /> Holiday
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-red-100 border border-red-500" /> Full Day
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-orange-100 border border-orange-500" /> Half Day
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-yellow-100 border border-yellow-500" /> Hour Perm
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-red-600" /> Late Login
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-yellow-500" /> Not Login
              </span>
            </div>
          </>
        )}
      </div>

      {/* Selected Date Details + Selfie Images */}
      <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <h4 className="text-sm font-black text-slate-900">
              {formatDDMMYYYY(selectedDate)} • {selWeekdayName}
            </h4>
            <p className="text-xs font-semibold text-slate-500 mt-0.5">
              Hours Worked:{" "}
              <span className="font-extrabold text-slate-800">
                {selectedInfo.log?.workingHours && selectedInfo.log.workingHours !== "-"
                  ? selectedInfo.log.workingHours
                  : "—"}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {selectedInfo.isLate && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-red-100 text-red-700">
                Late (+{selectedInfo.log?.lateMinutes || 0}m)
              </span>
            )}
            {selectedInfo.isNotLogin && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-yellow-100 text-yellow-800">
                Not Logged In
              </span>
            )}
            {selectedInfo.isHoliday && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-800">
                {selectedInfo.holidayLabel}
              </span>
            )}
            {selectedInfo.approvedLeave && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-orange-100 text-orange-800">
                {selectedInfo.approvedLeave.leaveType} (Approved)
              </span>
            )}
          </div>
        </div>

        {/* Login & Logout Times */}
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="text-[10.5px] font-extrabold text-emerald-700 uppercase">Login Time</div>
            <div className="text-sm font-black text-slate-900 mt-1">
              {selectedInfo.punchIn || "—"}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
            <div className="text-[10.5px] font-extrabold text-rose-700 uppercase">Logout Time</div>
            <div className="text-sm font-black text-slate-900 mt-1">
              {selectedInfo.punchOut || "—"}
            </div>
          </div>
        </div>

        {/* Multi-shift breakdown if applicable */}
        {selectedInfo.log?.shiftType === "MULTI_STRICT" && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
            <div className="font-extrabold text-slate-700">Split Shift Breakdown</div>
            <div className="flex justify-between text-slate-600">
              <span>Shift 1:</span>
              <span className="font-bold text-slate-800">
                {selectedInfo.log.shift1PunchInTime || "—"} → {selectedInfo.log.shift1PunchOutTime || "—"}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Shift 2:</span>
              <span className="font-bold text-slate-800">
                {selectedInfo.log.shift2PunchInTime || "—"} → {selectedInfo.log.shift2PunchOutTime || "—"}
              </span>
            </div>
          </div>
        )}

        {/* Attendance Selfie Images */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
              <Camera className="w-4 h-4 text-sky-600" />
              <span>Attendance Photos ({selectedPhotos.length})</span>
            </div>
            {onViewPunches && selectedInfo.log?.punches?.length > 0 && (
              <button
                type="button"
                onClick={() => onViewPunches(selectedInfo.log)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 hover:text-sky-800 bg-sky-50 px-2.5 py-1 rounded-lg border border-sky-200 cursor-pointer"
              >
                <ListChecks className="w-3.5 h-3.5" />
                All Punches ({selectedInfo.log.punches.length})
              </button>
            )}
          </div>

          {selectedPhotos.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-400">
              No selfie photos recorded for {formatDDMMYYYY(selectedDate)}.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {selectedPhotos.map((p, idx) => (
                <button
                  key={`${p.title}-${idx}`}
                  type="button"
                  onClick={() => onPreviewPhoto(p)}
                  className="group text-left rounded-xl border border-slate-200 overflow-hidden bg-slate-50 hover:border-sky-400 transition cursor-pointer"
                >
                  <div className="h-24 w-full bg-slate-900 overflow-hidden relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.url}
                      alt={p.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition"
                    />
                  </div>
                  <div className="p-2">
                    <div className="text-[11px] font-extrabold text-slate-800 truncate">{p.title}</div>
                    <div className="text-[10px] font-bold text-sky-600">{p.time || "—"}</div>
                    {p.location && (
                      <div className="text-[9.5px] text-slate-400 truncate flex items-center gap-0.5 mt-0.5">
                        <MapPin className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{p.location}</span>
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
