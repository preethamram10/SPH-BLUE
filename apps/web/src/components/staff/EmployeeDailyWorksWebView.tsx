"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { Briefcase, Search, RefreshCw } from "lucide-react";
import { DailyWorkReport } from "@/components/staff/StaffDailyWorkSubmission";

interface EmployeeDailyWorksWebViewProps {
  sidebar: React.ReactNode;
}

function getISTTodayYMD(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function getLastThreeMonths(): { key: string; label: string }[] {
  const today = getISTTodayYMD();
  const [y, m] = today.split("-").map(Number);
  const out: { key: string; label: string }[] = [];
  for (let i = 0; i < 3; i++) {
    const dt = new Date(Date.UTC(y, m - 1 - i, 1));
    const key = dt.toISOString().slice(0, 7);
    const label =
      i === 0
        ? "This Month"
        : i === 1
        ? "Last Month"
        : dt.toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
    out.push({ key, label });
  }
  return out;
}

function normalizeBranchKey(b?: string): string {
  return String(b || "")
    .toLowerCase()
    .replace(/spiritual\s*homeopathy/gi, "")
    .replace(/\bbranch\b/gi, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

export function EmployeeDailyWorksWebView({ sidebar }: EmployeeDailyWorksWebViewProps) {
  const todayYMD = useMemo(() => getISTTodayYMD(), []);
  const threeMonths = useMemo(() => getLastThreeMonths(), []);

  const [periodFilter, setPeriodFilter] = useState<"today" | string>("today");
  const [selectedBranch, setSelectedBranch] = useState("All Branches");
  const [selectedStaffId, setSelectedStaffId] = useState("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [reports, setReports] = useState<DailyWorkReport[]>([]);
  const [staffOptions, setStaffOptions] = useState<{ id: string; name: string }[]>([]);
  const [branches, setBranches] = useState<string[]>([
    "All Branches",
    "Kphb Branch",
    "Chandanagar Branch",
    "Nallagandla Branch",
    "Dilshuknagar Branch",
  ]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/branches")
      .then((res) => res.json())
      .then((data) => {
        const list = Array.isArray(data?.data) ? data.data : Array.isArray(data?.branches) ? data.branches : [];
        const names: string[] = list
          .map((b: any) => (typeof b === "string" ? b.trim() : b.name?.trim()))
          .filter(Boolean);
        if (names.length > 0) {
          setBranches(["All Branches", ...Array.from(new Set(names))]);
        }
      })
      .catch(() => {});

    fetch("/api/admin/employees")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.employees)) {
          const list = data.employees
            .filter((e: any) => e.category !== "DOCTOR")
            .map((e: any) => ({ id: String(e.id), name: String(e.name || "Staff") }));
          setStaffOptions(list);
        }
      })
      .catch(() => {});
  }, []);

  const fetchReports = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (periodFilter === "today") {
        params.set("date", todayYMD);
      } else {
        params.set("month", periodFilter);
      }
      if (selectedStaffId !== "ALL") {
        params.set("staffId", selectedStaffId);
      }
      const res = await fetch(`/api/staff/daily-work?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (data.success && Array.isArray(data.reports)) {
        setReports(data.reports);
      } else {
        setReports([]);
      }
    } catch (err) {
      console.error("Failed to fetch daily work reports:", err);
    } finally {
      setLoading(false);
    }
  }, [periodFilter, selectedStaffId, todayYMD]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const combinedStaffList = useMemo(() => {
    const map = new Map<string, string>();
    staffOptions.forEach((s) => map.set(s.id, s.name));
    reports.forEach((r) => {
      if (r.staffId && !map.has(r.staffId)) map.set(r.staffId, r.staffName || r.staffId);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [staffOptions, reports]);

  const filtered = useMemo(() => {
    const normSelBranch = normalizeBranchKey(selectedBranch);
    const q = searchTerm.trim().toLowerCase();
    return reports.filter((item) => {
      if (selectedBranch !== "All Branches") {
        const normItem = normalizeBranchKey(item.branch);
        if (normItem !== normSelBranch && !normItem.includes(normSelBranch) && !normSelBranch.includes(normItem)) {
          return false;
        }
      }
      if (selectedStaffId !== "ALL" && item.staffId !== selectedStaffId) {
        return false;
      }
      if (q) {
        const hay = `${item.staffName || ""} ${item.branch || ""} ${item.workNotes || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reports, selectedBranch, selectedStaffId, searchTerm]);

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      {sidebar}

      <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-7 py-4 shadow-xs">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-sky-50 text-[#0284c7] flex items-center justify-center font-bold">
                  <Briefcase className="w-4 h-4" />
                </div>
                <h1 className="text-base font-extrabold text-slate-900">Employee Daily Work Submissions</h1>
              </div>
              <p className="text-[11.5px] text-slate-500 mt-0.5">
                Branch-wise &amp; staff-wise daily work reports (Today &amp; last 3 months)
              </p>
            </div>

            <button
              type="button"
              onClick={fetchReports}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#0284c7]" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>
        </header>

        <div className="p-7 max-w-7xl w-full space-y-5">
          {/* 3-Month Period Filter + Branch + Staff + Search */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-black text-slate-400 uppercase tracking-wider mr-1">
                Period (Last 3 Months):
              </span>
              <button
                type="button"
                onClick={() => setPeriodFilter("today")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  periodFilter === "today"
                    ? "bg-[#0284c7] text-white shadow-2xs"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                Today ({todayYMD})
              </button>
              {threeMonths.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setPeriodFilter(m.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    periodFilter === m.key
                      ? "bg-[#0284c7] text-white shadow-2xs"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
              <select
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-slate-50 focus:bg-white focus:outline-none"
              >
                {branches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              <select
                value={selectedStaffId}
                onChange={(e) => setSelectedStaffId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-slate-50 focus:bg-white focus:outline-none"
              >
                <option value="ALL">All Staff Members</option>
                {combinedStaffList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search staff or digital work..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Summary Row */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs">
              <p className="text-[10.5px] font-extrabold text-slate-400 uppercase">Reports</p>
              <h3 className="text-lg font-extrabold text-slate-900 mt-1">{filtered.length}</h3>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs">
              <p className="text-[10.5px] font-extrabold text-slate-400 uppercase">Video Reviews</p>
              <h3 className="text-lg font-extrabold text-rose-600 mt-1">
                {filtered.reduce((acc, r) => acc + (r.videoReviews || 0), 0)}
              </h3>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs">
              <p className="text-[10.5px] font-extrabold text-slate-400 uppercase">No. of Calls</p>
              <h3 className="text-lg font-extrabold text-blue-600 mt-1">
                {filtered.reduce((acc, r) => acc + (r.totalCalls || 0), 0)}
              </h3>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs">
              <p className="text-[10.5px] font-extrabold text-slate-400 uppercase">Google Reviews</p>
              <h3 className="text-lg font-extrabold text-amber-600 mt-1">
                {filtered.reduce((acc, r) => acc + (r.gReviews || 0), 0)}
              </h3>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs">
              <p className="text-[10.5px] font-extrabold text-slate-400 uppercase">Contacts Added</p>
              <h3 className="text-lg font-extrabold text-purple-600 mt-1">
                {filtered.reduce((acc, r) => acc + (r.contacts || 0), 0)}
              </h3>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-extrabold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Branch</th>
                    <th className="py-3 px-3 text-center">Video Reviews</th>
                    <th className="py-3 px-3 text-center">No. of Calls</th>
                    <th className="py-3 px-3 text-center">Google Reviews</th>
                    <th className="py-3 px-3 text-center">Contacts Added</th>
                    <th className="py-3 px-4">Digital Work</th>
                    <th className="py-3 px-4">Submitted At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="text-center py-10 text-slate-400">
                        Loading daily work submissions...
                      </td>
                    </tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-12 text-slate-400">
                        <Briefcase className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="font-semibold text-slate-600">
                          No daily work submissions found for the selected filter.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filtered.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50 transition">
                        <td className="py-3.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {item.date}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                          {item.staffName}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-slate-700 whitespace-nowrap">
                          {item.branch}
                        </td>
                        <td className="py-3.5 px-3 text-center font-bold text-rose-600">
                          {item.videoReviews ?? 0}
                        </td>
                        <td className="py-3.5 px-3 text-center font-bold text-blue-600">
                          {item.totalCalls ?? 0}
                        </td>
                        <td className="py-3.5 px-3 text-center font-bold text-amber-600">
                          {item.gReviews ?? 0}
                        </td>
                        <td className="py-3.5 px-3 text-center font-bold text-purple-600">
                          {item.contacts ?? 0}
                        </td>
                        <td className="py-3.5 px-4 max-w-xs font-medium text-slate-800 whitespace-pre-wrap">
                          {item.workNotes || "—"}
                        </td>
                        <td className="py-3.5 px-4 text-[11px] text-slate-500 whitespace-nowrap">
                          {item.submittedAt
                            ? new Date(item.submittedAt).toLocaleTimeString("en-IN", {
                                hour: "2-digit",
                                minute: "2-digit",
                                hour12: true,
                              })
                            : "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
