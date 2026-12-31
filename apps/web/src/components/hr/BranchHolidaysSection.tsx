"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Calendar, Building2, UserCheck, Plus, Trash2, CheckCircle2, Sparkles } from "lucide-react";

interface BranchHolidaysSectionProps {
  roleLabel?: "ADMIN" | "HR";
}

function formatDDMMYYYY(ymd?: string): string {
  const s = String(ymd || "").trim().slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
}

export const BranchHolidaysSection: React.FC<BranchHolidaysSectionProps> = ({
  roleLabel = "ADMIN",
}) => {
  const [branches, setBranches] = useState<string[]>([
    "All Branches",
    "KPHB Branch",
    "Nallagandla Branch",
    "Chandanagar Branch",
    "Dilshuknagar Branch",
  ]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [dateHolidays, setDateHolidays] = useState<Record<string, any>>({});
  const [weeklyHolidays, setWeeklyHolidays] = useState<Record<string, number[]>>({});
  const [draftWeeklyHolidays, setDraftWeeklyHolidays] = useState<Record<string, number[]>>({});
  const [staffHolidays, setStaffHolidays] = useState<Record<string, any>>({});
  const [savingBranchKey, setSavingBranchKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const FULL_WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  const [scope, setScope] = useState<"BRANCH" | "STAFF">("BRANCH");
  const [selectedBranch, setSelectedBranch] = useState("KPHB Branch");
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [holidayDate, setHolidayDate] = useState(() =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date())
  );
  const [reason, setReason] = useState("");
  const [feedback, setFeedback] = useState("");

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const [hRes, bRes, eRes] = await Promise.all([
        fetch("/api/admin/branch-holidays", { cache: "no-store" }),
        fetch("/api/branches").catch(() => null),
        fetch("/api/admin/employees").catch(() => null),
      ]);
      const hData = await hRes.json();
      if (hData?.success && hData.config) {
        setDateHolidays(hData.config.dateHolidays || {});
        const loadedWeekly = hData.config.weeklyHolidays || {};
        setWeeklyHolidays(loadedWeekly);
        setDraftWeeklyHolidays(loadedWeekly);
        setStaffHolidays(hData.config.staffHolidays || {});
      }
      if (bRes) {
        const bData = await bRes.json().catch(() => null);
        const list = Array.isArray(bData?.data) ? bData.data : Array.isArray(bData?.branches) ? bData.branches : [];
        if (list.length > 0) {
          const names = list.map((b: any) => (typeof b === "string" ? b.trim() : b?.name?.trim())).filter(Boolean);
          if (names.length > 0) {
            setBranches(["All Branches", ...Array.from(new Set<string>(names))]);
          }
        }
      }
      if (eRes) {
        const eData = await eRes.json().catch(() => null);
        if (eData?.success && Array.isArray(eData.employees)) {
          setEmployees(eData.employees);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleToggleDraftWeekday = (branchName: string, dayIdx: number) => {
    const key = branchName.trim().toLowerCase();
    setDraftWeeklyHolidays((prev) => {
      const currentDays = Array.isArray(prev[key]) ? prev[key] : [];
      const nextDays = currentDays.includes(dayIdx)
        ? currentDays.filter((d) => d !== dayIdx)
        : [...currentDays, dayIdx].sort();
      return { ...prev, [key]: nextDays };
    });
    setFeedback("");
  };

  const handleSaveBranchWeekly = async (branchName: string) => {
    const key = branchName.trim().toLowerCase();
    const nextDays = Array.isArray(draftWeeklyHolidays[key]) ? draftWeeklyHolidays[key] : [];
    setSavingBranchKey(key);
    setFeedback("");
    try {
      const res = await fetch("/api/admin/branch-holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_weekly_holidays",
          branch: branchName,
          weekdays: nextDays,
        }),
      });
      const data = await res.json();
      if (data?.success && data.config) {
        const updated = data.config.weeklyHolidays || {};
        setWeeklyHolidays(updated);
        setDraftWeeklyHolidays((prev) => ({ ...prev, [key]: Array.isArray(updated[key]) ? updated[key] : [] }));
        const names = nextDays.map((d) => FULL_WEEKDAYS[d]).join(", ") || "None (Unselected)";
        setFeedback(`Saved weekly holiday for ${branchName}: ${names}`);
      }
    } finally {
      setSavingBranchKey(null);
    }
  };

  const handleAssignHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holidayDate) return;
    if (scope === "STAFF" && !selectedStaffId) {
      alert("Please select a staff member.");
      return;
    }

    try {
      setSaving(true);
      setFeedback("");
      if (scope === "BRANCH") {
        const res = await fetch("/api/admin/branch-holidays", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "toggle_date_holiday",
            branch: selectedBranch,
            date: holidayDate,
            isHoliday: true,
            reason: reason.trim() || "Company Paid Holiday",
            markedBy: roleLabel,
          }),
        });
        const data = await res.json();
        if (data?.success && data.config) {
          setDateHolidays(data.config.dateHolidays || {});
          setStaffHolidays(data.config.staffHolidays || {});
          setFeedback(`Assigned Free Holiday for ${selectedBranch} on ${formatDDMMYYYY(holidayDate)}.`);
          setReason("");
        }
      } else {
        const emp = employees.find((x) => x.id === selectedStaffId);
        const res = await fetch("/api/admin/branch-holidays", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "toggle_staff_holiday",
            staffId: selectedStaffId,
            staffName: emp?.name || "Staff Member",
            branch: emp?.branchName || emp?.branch || selectedBranch,
            date: holidayDate,
            isHoliday: true,
            reason: reason.trim() || "Company Paid Holiday",
            markedBy: roleLabel,
          }),
        });
        const data = await res.json();
        if (data?.success && data.config) {
          setDateHolidays(data.config.dateHolidays || {});
          setStaffHolidays(data.config.staffHolidays || {});
          setFeedback(`Assigned Free Holiday for ${emp?.name || "Staff"} on ${formatDDMMYYYY(holidayDate)}.`);
          setReason("");
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveBranchHoliday = async (branch: string, date: string) => {
    const res = await fetch("/api/admin/branch-holidays", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "toggle_date_holiday",
        branch,
        date,
        isHoliday: false,
      }),
    });
    const data = await res.json();
    if (data?.success && data.config) {
      setDateHolidays(data.config.dateHolidays || {});
    }
  };

  const handleRemoveStaffHoliday = async (staffId: string, date: string) => {
    const res = await fetch("/api/admin/branch-holidays", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "toggle_staff_holiday",
        staffId,
        date,
        isHoliday: false,
      }),
    });
    const data = await res.json();
    if (data?.success && data.config) {
      setStaffHolidays(data.config.staffHolidays || {});
    }
  };

  const branchHolidayList = Object.values(dateHolidays || {}).sort((a: any, b: any) =>
    String(b.date || "").localeCompare(String(a.date || ""))
  );
  const staffHolidayList = Object.values(staffHolidays || {}).sort((a: any, b: any) =>
    String(b.date || "").localeCompare(String(a.date || ""))
  );

  return (
    <div className="space-y-6">
      <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-start gap-3">
        <Sparkles className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
        <div className="text-xs text-emerald-900">
          <p className="font-extrabold">Company-Paid Free Holidays (Zero Salary Cut)</p>
          <p className="mt-0.5 text-emerald-800">
            Assign holidays branch-wise or staff-wise. Staff cannot Punch In/Out on an assigned holiday, and no salary or late penalty is deducted.
          </p>
        </div>
      </div>

      {/* Scope Switcher */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex items-center justify-between flex-wrap gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900">
            {scope === "BRANCH" ? "Weekly Day-Wise Holidays (All Branches)" : "Assign Staff-Wise Free Holiday"}
          </h3>
          <p className="text-[11px] text-slate-500">
            {scope === "BRANCH"
              ? "Click day(s) to select or click again to unselect, then click Save for that branch."
              : "Assign a free paid holiday to a specific staff member."}
          </p>
        </div>
        <div className="flex gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => {
              setScope("BRANCH");
              setFeedback("");
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              scope === "BRANCH" ? "bg-emerald-600 text-white" : "text-slate-600"
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Branch-Wise
          </button>
          <button
            type="button"
            onClick={() => {
              setScope("STAFF");
              setFeedback("");
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              scope === "STAFF" ? "bg-emerald-600 text-white" : "text-slate-600"
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            Staff-Wise
          </button>
        </div>
      </div>

      {/* Staff-Wise Assign Form */}
      {scope === "STAFF" && (
        <form
          onSubmit={handleAssignHoliday}
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-600 mb-1">Staff Member</label>
              <select
                value={selectedStaffId}
                onChange={(e) => setSelectedStaffId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold bg-white"
              >
                <option value="">Select Staff</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.branchName || emp.branch || "Clinic"})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-600 mb-1">Holiday Date</label>
              <input
                type="date"
                required
                value={holidayDate}
                onChange={(e) => setHolidayDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl font-semibold bg-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-600 mb-1">Holiday Name / Reason</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Festival / Company Paid Off..."
                  className="flex-1 px-3 py-2 border border-slate-200 rounded-xl font-semibold"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>{saving ? "Saving..." : "Add Holiday"}</span>
                </button>
              </div>
            </div>
          </div>

          {feedback && (
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl">
              <CheckCircle2 className="w-4 h-4" />
              <span>{feedback}</span>
            </div>
          )}
        </form>
      )}

      {/* Weekly Day-Wise Branch Holidays (All Branches Visible) */}
      {scope === "BRANCH" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          {feedback && (
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl">
              <CheckCircle2 className="w-4 h-4" />
              <span>{feedback}</span>
            </div>
          )}
          <div className="space-y-2.5">
            {branches
              .filter((b) => b !== "All Branches")
              .map((bName) => {
                const key = bName.trim().toLowerCase();
                const savedDays = Array.isArray(weeklyHolidays[key]) ? weeklyHolidays[key] : [];
                const draftDays = Array.isArray(draftWeeklyHolidays[key]) ? draftWeeklyHolidays[key] : [];
                const isDirty =
                  savedDays.length !== draftDays.length ||
                  savedDays.some((d, i) => d !== draftDays[i]);
                const isSavingThis = savingBranchKey === key;

                return (
                  <div
                    key={bName}
                    className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200"
                  >
                    <div className="min-w-[170px]">
                      <p className="text-xs font-extrabold text-slate-900">{bName}</p>
                      <p className="text-[10.5px] font-semibold text-emerald-700">
                        {draftDays.length > 0
                          ? `Off: ${draftDays.map((d) => FULL_WEEKDAYS[d]).join(", ")}`
                          : "No weekly off set"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {WEEKDAYS.map((day, idx) => {
                        const active = draftDays.includes(idx);
                        return (
                          <button
                            key={day}
                            type="button"
                            disabled={isSavingThis}
                            onClick={() => handleToggleDraftWeekday(bName, idx)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border cursor-pointer transition ${
                              active
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            {day}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        disabled={isSavingThis}
                        onClick={() => handleSaveBranchWeekly(bName)}
                        className={`ml-1 px-3 py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer transition ${
                          isDirty
                            ? "bg-slate-900 hover:bg-slate-800 text-white"
                            : "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                        }`}
                      >
                        {isSavingThis ? "Saving..." : isDirty ? "Save" : "Save"}
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-emerald-600" />
            <h4 className="text-sm font-extrabold text-slate-900">
              Branch Holidays ({branchHolidayList.length})
            </h4>
          </div>
          {loading ? (
            <p className="text-xs text-slate-400">Loading...</p>
          ) : branchHolidayList.length === 0 ? (
            <p className="text-xs text-slate-400">No branch-specific holidays assigned yet.</p>
          ) : (
            <div className="space-y-2">
              {branchHolidayList.map((h: any) => (
                <div
                  key={`${h.branch}-${h.date}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                >
                  <div>
                    <p className="font-extrabold text-slate-900">
                      {formatDDMMYYYY(h.date)} • {h.branch}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {h.reason || "Company Paid Holiday"} (Free Holiday)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveBranchHoliday(h.branch, h.date)}
                    className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer"
                    title="Remove Holiday"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-sky-600" />
            <h4 className="text-sm font-extrabold text-slate-900">
              Staff-Wise Holidays ({staffHolidayList.length})
            </h4>
          </div>
          {loading ? (
            <p className="text-xs text-slate-400">Loading...</p>
          ) : staffHolidayList.length === 0 ? (
            <p className="text-xs text-slate-400">No staff-specific holidays assigned yet.</p>
          ) : (
            <div className="space-y-2">
              {staffHolidayList.map((h: any) => (
                <div
                  key={`${h.staffId}-${h.date}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                >
                  <div>
                    <p className="font-extrabold text-slate-900">
                      {formatDDMMYYYY(h.date)} • {h.staffName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {h.branch} • {h.reason || "Company Paid Holiday"} (Free Holiday)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveStaffHoliday(h.staffId, h.date)}
                    className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer"
                    title="Remove Holiday"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
