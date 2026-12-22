"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Phone,
  RefreshCw,
  Search,
  User,
} from "lucide-react";

interface IncompleteAppointmentItem {
  id: string;
  token?: string;
  registrationId?: string;
  patientName: string;
  phone: string;
  branch: string;
  doctorName?: string;
  appointmentDate: string;
  timeSlot?: string;
  diseases?: string;
  marketingSource?: string;
  consultationMode?: string;
  status: string;
  createdAt?: string;
}

type PeriodKey = "this_month" | "last_2_months" | "last_3_months" | "today" | "custom" | "all";

interface Props {
  role: "ADMIN" | "HR" | "RECEPTION";
}

function toYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getPresetDates(period: PeriodKey): { from: string; to: string } {
  const now = new Date();
  if (period === "today") {
    const t = toYMD(now);
    return { from: t, to: t };
  }
  if (period === "this_month") {
    return {
      from: toYMD(new Date(now.getFullYear(), now.getMonth(), 1)),
      to: toYMD(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
    };
  }
  if (period === "last_2_months") {
    return {
      from: toYMD(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
      to: toYMD(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
    };
  }
  if (period === "last_3_months") {
    return {
      from: toYMD(new Date(now.getFullYear(), now.getMonth() - 2, 1)),
      to: toYMD(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
    };
  }
  return { from: "", to: "" };
}

export default function IncompleteAppointmentsView({ role }: Props) {
  const isAdmin = role === "ADMIN";
  const isReception = role === "RECEPTION";

  const [lockedBranch, setLockedBranch] = useState<string>("");
  const [selectedBranch, setSelectedBranch] = useState<string>("ALL");
  const [branches, setBranches] = useState<string[]>([]);

  const [period, setPeriod] = useState<PeriodKey>("this_month");
  const initialRange = getPresetDates("this_month");
  const [fromDate, setFromDate] = useState<string>(initialRange.from);
  const [toDate, setToDate] = useState<string>(initialRange.to);
  const [search, setSearch] = useState<string>("");

  const [appointments, setAppointments] = useState<IncompleteAppointmentItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [exporting, setExporting] = useState<boolean>(false);

  const [page, setPage] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const pageSize = 25;

  useEffect(() => {
    if (isReception) {
      const b = localStorage.getItem("branch_name") || "Kphb Branch";
      setLockedBranch(b);
      setSelectedBranch(b);
    }
  }, [isReception]);

  const handlePeriodChange = (next: PeriodKey) => {
    setPeriod(next);
    setPage(1);
    if (next !== "custom") {
      const range = getPresetDates(next);
      setFromDate(range.from);
      setToDate(range.to);
    }
  };

  const fetchList = useCallback(async () => {
    if (isReception && !lockedBranch) return;
    try {
      setLoading(true);
      const params = new URLSearchParams();
      params.set("role", role);
      params.set("branch", isReception ? lockedBranch : selectedBranch);
      params.set("period", period);
      if (period === "custom") {
        if (fromDate) params.set("fromDate", fromDate);
        if (toDate) params.set("toDate", toDate);
      }
      if (search.trim()) params.set("search", search.trim());
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));

      const res = await fetch(`/api/incomplete-appointments?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (data.success) {
        setAppointments(Array.isArray(data.appointments) ? data.appointments : []);
        setTotalCount(Number(data.totalCount || 0));
        setTotalPages(Number(data.totalPages || 1));
        if (Array.isArray(data.branches) && data.branches.length > 0) {
          setBranches(data.branches);
        }
      }
    } catch (err) {
      console.error("Failed to load incomplete appointments:", err);
    } finally {
      setLoading(false);
    }
  }, [role, isReception, lockedBranch, selectedBranch, period, fromDate, toDate, search, page]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const handleExportCSV = async () => {
    if (!isAdmin) return;
    try {
      setExporting(true);
      const params = new URLSearchParams();
      params.set("role", role);
      params.set("branch", selectedBranch);
      params.set("period", period);
      if (period === "custom") {
        if (fromDate) params.set("fromDate", fromDate);
        if (toDate) params.set("toDate", toDate);
      }
      if (search.trim()) params.set("search", search.trim());
      params.set("exportAll", "true");

      const res = await fetch(`/api/incomplete-appointments?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      const rows: IncompleteAppointmentItem[] = Array.isArray(data.appointments) ? data.appointments : [];
      if (rows.length === 0) {
        alert("No incomplete appointments to export for the selected filters.");
        return;
      }

      const headers = [
        "Token",
        "Registration ID",
        "Patient Name",
        "Phone",
        "Branch",
        "Doctor",
        "Appointment Date",
        "Time Slot",
        "Condition",
        "Source",
        "Mode",
        "Status",
      ];
      const csvEscape = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const lines = [
        headers.map(csvEscape).join(","),
        ...rows.map((r) =>
          [
            r.token || "",
            r.registrationId || "",
            r.patientName,
            r.phone,
            r.branch,
            r.doctorName || "",
            r.appointmentDate,
            r.timeSlot || "",
            r.diseases || "",
            r.marketingSource || "",
            r.consultationMode || "",
            r.status,
          ]
            .map(csvEscape)
            .join(",")
        ),
      ];

      const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `incomplete-appointments-${toYMD(new Date())}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      alert("Export failed. Please try again.");
    } finally {
      setExporting(false);
    }
  };

  const startIndex = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(page * pageSize, totalCount);

  return (
    <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto bg-[#f8fafc]">
      <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-7 py-4 shadow-xs">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900">
                Incomplete Appointments
              </h1>
              <p className="text-[11.5px] text-slate-500">
                {isReception
                  ? `Starting-stage appointments (Waiting / Scheduled) for ${lockedBranch || "your branch"}`
                  : "Starting-stage appointments (Waiting / Scheduled) not yet completed across branches"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={fetchList}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={handleExportCSV}
                disabled={exporting || totalCount === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-extrabold shadow-xs cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exporting ? "Exporting..." : "Export CSV"}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="p-7 max-w-7xl space-y-5">
        {/* Filter Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search patient, phone, reg ID, token, doctor..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Branch Filter (Admin & HR) or Locked Badge (Reception) */}
            {isReception ? (
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-sky-50 border border-sky-200 text-xs font-extrabold text-sky-800">
                <Building2 className="w-3.5 h-3.5" />
                <span>{lockedBranch || "Branch"}</span>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-slate-400" />
                <select
                  value={selectedBranch}
                  onChange={(e) => {
                    setSelectedBranch(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="ALL">All Branches</option>
                  {branches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Date / Month Presets + From/To */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "today", label: "Today" },
                  { id: "this_month", label: "This Month" },
                  { id: "last_2_months", label: "Last 2 Months" },
                  { id: "last_3_months", label: "Last 3 Months" },
                  { id: "custom", label: "Custom From–To" },
                  { id: "all", label: "All Time" },
                ] as { id: PeriodKey; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handlePeriodChange(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-[11.5px] font-bold transition cursor-pointer ${
                    period === opt.id
                      ? "bg-[#0284c7] text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[11px] font-bold text-slate-500">From</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setPeriod("custom");
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
              />
              <span className="text-[11px] font-bold text-slate-500">To</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setPeriod("custom");
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
              />
            </div>
          </div>
        </div>

        {/* Results Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
            <div className="text-xs font-extrabold text-slate-800">
              Showing {startIndex}–{endIndex} of {totalCount} Incomplete Appointments
            </div>
            <div className="text-[11px] font-semibold text-slate-500">
              25 per page • Starting stage only (Waiting / Scheduled)
            </div>
          </div>

          {loading ? (
            <div className="p-10 text-center text-xs text-slate-400">
              Loading incomplete appointments...
            </div>
          ) : appointments.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              No incomplete appointments found for the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-[10.5px] font-extrabold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-4">Token / Reg ID</th>
                    <th className="py-3 px-4">Patient &amp; Phone</th>
                    {!isReception && <th className="py-3 px-4">Branch</th>}
                    <th className="py-3 px-4">Doctor</th>
                    <th className="py-3 px-4">Date &amp; Slot</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4">Stage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {appointments.map((appt, idx) => (
                    <tr key={appt.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-bold text-slate-400">
                        {(page - 1) * pageSize + idx + 1}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-extrabold text-slate-800">{appt.token || "—"}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {appt.registrationId || "—"}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 font-bold text-slate-900">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          <span>{appt.patientName}</span>
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5">
                          <Phone className="w-3 h-3" />
                          <span>{appt.phone}</span>
                        </div>
                      </td>
                      {!isReception && (
                        <td className="py-3 px-4 font-semibold text-slate-700">
                          {appt.branch}
                        </td>
                      )}
                      <td className="py-3 px-4 font-semibold text-slate-700">
                        {appt.doctorName || "—"}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-800">{appt.appointmentDate}</div>
                        <div className="text-[11px] text-slate-500">{appt.timeSlot || "—"}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-medium">
                        {appt.marketingSource || "—"}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200">
                          {appt.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-500">
                Page {page} of {totalPages}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
