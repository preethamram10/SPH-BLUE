"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import TelecallerSidebar from "@/components/telecaller/TelecallerSidebar";
import { CallLogHistoryModal, CallLogUpdateModal } from "@/components/telecaller/CallLogModals";
import {
  ClipboardList,
  Search,
  RefreshCw,
  PhoneCall,
  Calendar,
  Building2,
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
  Clock,
  AlertCircle,
  CalendarPlus,
  MessageCircle,
  Phone,
  Info,
  Edit3,
} from "lucide-react";

const PAGE_SIZE = 26;

const OUTCOME_FILTER_OPTIONS = [
  "All Outcomes",
  "Interested",
  "Callback",
  "Not Interested",
  "No Response",
  "Switched Off / Busy",
  "Other",
];

function getOutcomeBadgeClass(outcome: string): string {
  const o = (outcome || "").toLowerCase();
  if (o.includes("not interested")) return "text-rose-700 bg-rose-50 border-rose-200";
  if (o.includes("interested")) return "text-emerald-700 bg-emerald-50 border-emerald-200";
  if (o.includes("callback")) return "text-sky-700 bg-sky-50 border-sky-200";
  if (o.includes("switched off") || o.includes("busy")) return "text-amber-700 bg-amber-50 border-amber-200";
  return "text-slate-700 bg-slate-100 border-slate-300";
}

function getLogDateYMD(log: any): string {
  const raw = String(log?.dateTime || log?.createdAt || "").trim();
  if (!raw) return "";
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const dmyMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, "0");
    const mon = dmyMatch[2].padStart(2, "0");
    const yr = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
    return `${yr}-${mon}-${day}`;
  }
  const dt = new Date(raw);
  if (!isNaN(dt.getTime())) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(dt);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  }
  return "";
}

function getLogMonthKey(log: any): string {
  const ymd = getLogDateYMD(log);
  return ymd ? ymd.slice(0, 7) : "";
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

function addDaysYMD(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export default function TelecallerLoggedCallsPage() {
  const router = useRouter();
  const [logs, setLogs] = useState<any[]>([]);
  const [branches, setBranches] = useState<string[]>(["All Branches"]);
  const [loading, setLoading] = useState(true);
  const [historyLog, setHistoryLog] = useState<any | null>(null);
  const [updatingLog, setUpdatingLog] = useState<any | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [periodFilter, setPeriodFilter] = useState<
    "all" | "due_today" | "due_tomorrow" | "this_month" | "next_month" | "overdue" | "month" | "range"
  >("all");
  const [selectedMonth, setSelectedMonth] = useState(() => getISTTodayYMD().slice(0, 7));
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedBranch, setSelectedBranch] = useState("All Branches");
  const [selectedOutcome, setSelectedOutcome] = useState("All Outcomes");

  // Pagination (26 per page)
  const [currentPage, setCurrentPage] = useState(1);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const [logsRes, branchRes] = await Promise.all([
        fetch("/api/telecaller/call-logs", { cache: "no-store" }),
        fetch("/api/branches").catch(() => null),
      ]);
      const data = await logsRes.json();
      if (data.success && Array.isArray(data.logs)) {
        setLogs(data.logs);
      } else {
        setLogs([]);
      }
      if (branchRes && branchRes.ok) {
        try {
          const bData = await branchRes.json();
          const list = Array.isArray(bData?.data) ? bData.data : [];
          const names = list.map((b: any) => String(b.name || "").trim()).filter(Boolean);
          if (names.length > 0) {
            setBranches(["All Branches", ...Array.from(new Set<string>(names))]);
          }
        } catch {}
      }
    } catch (err) {
      console.error("Failed to fetch logged call updates:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, periodFilter, selectedMonth, startDate, endDate, selectedBranch, selectedOutcome]);

  const todayYMD = useMemo(() => getISTTodayYMD(), []);
  const tomorrowYMD = useMemo(() => addDaysYMD(todayYMD, 1), [todayYMD]);
  const thisMonthKey = useMemo(() => todayYMD.slice(0, 7), [todayYMD]);
  const nextMonthKey = useMemo(() => {
    const [y, m] = todayYMD.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m, 1));
    return dt.toISOString().slice(0, 7);
  }, [todayYMD]);

  // Base logs filtered by branch, outcome, search (used to compute period counts)
  const baseFilteredLogs = useMemo(() => {
    return logs.filter((log) => {
      if (selectedBranch !== "All Branches") {
        const bLog = (log.branch || "").toLowerCase().replace(/branch/gi, "").trim();
        const bTarget = selectedBranch.toLowerCase().replace(/branch/gi, "").trim();
        if (bLog !== bTarget && !bLog.includes(bTarget) && !bTarget.includes(bLog)) {
          return false;
        }
      }

      if (selectedOutcome !== "All Outcomes") {
        const oc = (log.callOutcome || "").toLowerCase();
        if (selectedOutcome === "Other") {
          const standard = ["interested", "callback", "callback requested", "not interested", "no response", "switched off / busy"];
          if (standard.includes(oc)) return false;
        } else if (selectedOutcome === "Callback") {
          if (!oc.includes("callback")) return false;
        } else {
          if (oc !== selectedOutcome.toLowerCase()) return false;
        }
      }

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matches =
          (log.patientName || "").toLowerCase().includes(q) ||
          (log.phone || "").includes(q) ||
          (log.notes || "").toLowerCase().includes(q) ||
          (log.agentName || "").toLowerCase().includes(q) ||
          (log.callOutcome || "").toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [logs, selectedBranch, selectedOutcome, searchQuery]);

  const periodStats = useMemo(() => {
    let dueToday = 0;
    let dueTomorrow = 0;
    let thisMonth = 0;
    let nextMonth = 0;
    let overdue = 0;
    baseFilteredLogs.forEach((log) => {
      const ymd = getLogDateYMD(log);
      if (!ymd) return;
      if (ymd === todayYMD) dueToday++;
      if (ymd === tomorrowYMD) dueTomorrow++;
      if (ymd.slice(0, 7) === thisMonthKey) thisMonth++;
      if (ymd.slice(0, 7) === nextMonthKey) nextMonth++;
      if (ymd < todayYMD) overdue++;
    });
    return {
      total: baseFilteredLogs.length,
      dueToday,
      dueTomorrow,
      thisMonth,
      nextMonth,
      overdue,
    };
  }, [baseFilteredLogs, todayYMD, tomorrowYMD, thisMonthKey, nextMonthKey]);

  const outcomeStats = useMemo(() => {
    const counts: Record<string, number> = {
      "All Outcomes": 0,
      Interested: 0,
      Callback: 0,
      "Not Interested": 0,
      "No Response": 0,
      "Switched Off / Busy": 0,
      Other: 0,
    };
    const standard = ["interested", "callback", "callback requested", "not interested", "no response", "switched off / busy"];
    logs.forEach((log) => {
      if (selectedBranch !== "All Branches") {
        const bLog = (log.branch || "").toLowerCase().replace(/branch/gi, "").trim();
        const bTarget = selectedBranch.toLowerCase().replace(/branch/gi, "").trim();
        if (bLog !== bTarget && !bLog.includes(bTarget) && !bTarget.includes(bLog)) return;
      }
      counts["All Outcomes"]++;
      const oc = (log.callOutcome || "").trim().toLowerCase();
      if (oc === "interested") counts["Interested"]++;
      else if (oc.includes("callback")) counts["Callback"]++;
      else if (oc === "not interested") counts["Not Interested"]++;
      else if (oc === "no response") counts["No Response"]++;
      else if (oc === "switched off / busy") counts["Switched Off / Busy"]++;
      else if (!standard.includes(oc)) counts["Other"]++;
    });
    return counts;
  }, [logs, selectedBranch]);

  const filteredLogs = useMemo(() => {
    if (periodFilter === "all") return baseFilteredLogs;
    return baseFilteredLogs.filter((log) => {
      const ymd = getLogDateYMD(log);
      if (!ymd) return false;
      if (periodFilter === "due_today") return ymd === todayYMD;
      if (periodFilter === "due_tomorrow") return ymd === tomorrowYMD;
      if (periodFilter === "this_month") return ymd.slice(0, 7) === thisMonthKey;
      if (periodFilter === "next_month") return ymd.slice(0, 7) === nextMonthKey;
      if (periodFilter === "overdue") return ymd < todayYMD;
      if (periodFilter === "month") return selectedMonth ? ymd.slice(0, 7) === selectedMonth : true;
      if (periodFilter === "range") {
        if (startDate && ymd < startDate) return false;
        if (endDate && ymd > endDate) return false;
        return true;
      }
      return true;
    });
  }, [baseFilteredLogs, periodFilter, todayYMD, tomorrowYMD, thisMonthKey, nextMonthKey, selectedMonth, startDate, endDate]);

  const handleWhatsApp = (log: any) => {
    const digits = String(log.phone || "").replace(/\D/g, "");
    const clean10 = digits.length > 10 ? digits.slice(-10) : digits;
    if (!clean10) return;
    const msg = `Hello ${log.patientName || "Patient"}, following up from Spiritual Homeopathy Clinic (${log.branch || "Clinic"}).`;
    window.open(`https://wa.me/91${clean10}?text=${encodeURIComponent(msg)}`, "_blank");
  };

  const totalCount = filteredLogs.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = totalCount === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const endIndex = Math.min(safePage * PAGE_SIZE, totalCount);
  const paginatedLogs = filteredLogs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    const maxVisible = 5;
    let start = Math.max(1, safePage - Math.floor(maxVisible / 2));
    let end = Math.min(totalPages, start + maxVisible - 1);
    if (end - start + 1 < maxVisible) {
      start = Math.max(1, end - maxVisible + 1);
    }
    for (let i = start; i <= end; i++) pages.push(i);
    return pages;
  }, [safePage, totalPages]);

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      <TelecallerSidebar activeTab="logged_calls" />

      <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        {/* Header */}
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 shadow-xs">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#0284c7] border border-sky-200 flex items-center justify-center">
                <ClipboardList className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-extrabold text-slate-900">Logged Call Updates</h1>
                  <span className="px-2.5 py-0.5 rounded-full bg-sky-50 text-[#0284c7] border border-sky-200 text-xs font-extrabold">
                    {totalCount} Records
                  </span>
                </div>
                <p className="text-[11.5px] text-slate-500">
                  Filter by month, branch, call outcome, or search (26 records per page)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fetchLogs}
                disabled={loading}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#0284c7]" : ""}`} />
                <span>Refresh</span>
              </button>

              <Link
                href="/telecaller/dashboard?tab=log_call"
                className="px-3.5 py-2 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log New Call</span>
              </Link>
            </div>
          </div>
        </header>

        <div className="p-6 max-w-7xl w-full mx-auto space-y-4">
          {/* Period Filter Bar (Same UI as Follow-ups) */}
          <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-black text-slate-400 uppercase tracking-wider mr-1">
                Period Filter:
              </span>

              <button
                type="button"
                onClick={() => setPeriodFilter("due_today")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  periodFilter === "due_today"
                    ? "bg-amber-600 text-white shadow-2xs shadow-amber-200"
                    : "bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200"
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Today</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-black ${periodFilter === "due_today" ? "bg-white/25 text-white" : "bg-amber-200 text-amber-900"}`}>
                  {periodStats.dueToday}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPeriodFilter("due_tomorrow")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  periodFilter === "due_tomorrow"
                    ? "bg-emerald-600 text-white shadow-2xs shadow-emerald-200"
                    : "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200"
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Tomorrow</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-black ${periodFilter === "due_tomorrow" ? "bg-white/25 text-white" : "bg-emerald-200 text-emerald-900"}`}>
                  {periodStats.dueTomorrow}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPeriodFilter("this_month")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  periodFilter === "this_month"
                    ? "bg-sky-600 text-white shadow-2xs shadow-sky-200"
                    : "bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200"
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>This Month</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-black ${periodFilter === "this_month" ? "bg-white/25 text-white" : "bg-sky-200 text-sky-800"}`}>
                  {periodStats.thisMonth}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPeriodFilter("next_month")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  periodFilter === "next_month"
                    ? "bg-indigo-600 text-white shadow-2xs shadow-indigo-200"
                    : "bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200"
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Next Month</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-black ${periodFilter === "next_month" ? "bg-white/25 text-white" : "bg-indigo-200 text-indigo-800"}`}>
                  {periodStats.nextMonth}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPeriodFilter("overdue")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  periodFilter === "overdue"
                    ? "bg-rose-600 text-white shadow-2xs shadow-rose-200"
                    : "bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200"
                }`}
              >
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Overdue</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-black ${periodFilter === "overdue" ? "bg-white/25 text-white" : "bg-rose-200 text-rose-800"}`}>
                  {periodStats.overdue}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPeriodFilter("month")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  periodFilter === "month"
                    ? "bg-purple-600 text-white shadow-2xs shadow-purple-200"
                    : "bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200"
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Custom Month</span>
              </button>

              <button
                type="button"
                onClick={() => setPeriodFilter("range")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  periodFilter === "range"
                    ? "bg-teal-600 text-white shadow-2xs shadow-teal-200"
                    : "bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200"
                }`}
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Custom Date</span>
              </button>

              <button
                type="button"
                onClick={() => setPeriodFilter("all")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  periodFilter === "all"
                    ? "bg-slate-900 text-white shadow-2xs"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                <span>All Logs</span>
                <span className="px-1.5 py-0.2 rounded-full text-[9.5px] bg-white/20 text-current font-extrabold">
                  {periodStats.total}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedBranch("All Branches");
                  setSelectedOutcome("All Outcomes");
                  setSelectedMonth(getISTTodayYMD().slice(0, 7));
                  setPeriodFilter("all");
                  setStartDate("");
                  setEndDate("");
                }}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-all cursor-pointer"
              >
                Reset Filters
              </button>
            </div>

            {/* Call Outcome Filter Pills */}
            <div className="w-full pt-2.5 mt-1 border-t border-slate-100 flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-black text-slate-400 uppercase tracking-wider mr-1">
                Call Outcome:
              </span>
              {OUTCOME_FILTER_OPTIONS.map((oc) => {
                const active = selectedOutcome === oc;
                const count = outcomeStats[oc] ?? 0;
                const pillColor =
                  oc === "Interested"
                    ? active
                      ? "bg-emerald-600 text-white"
                      : "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200"
                    : oc === "Callback"
                    ? active
                      ? "bg-sky-600 text-white"
                      : "bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200"
                    : oc === "Not Interested"
                    ? active
                      ? "bg-rose-600 text-white"
                      : "bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200"
                    : oc === "No Response"
                    ? active
                      ? "bg-slate-700 text-white"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200"
                    : oc === "Switched Off / Busy"
                    ? active
                      ? "bg-amber-600 text-white"
                      : "bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200"
                    : active
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700";

                return (
                  <button
                    key={oc}
                    type="button"
                    onClick={() => setSelectedOutcome(oc)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer ${pillColor}`}
                  >
                    <span>{oc}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-black ${
                        active ? "bg-white/25 text-white" : "bg-white text-slate-700"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {periodFilter === "month" && (
              <div className="w-full pt-2.5 mt-1 border-t border-slate-100 flex items-center gap-3 flex-wrap bg-purple-50/50 p-2.5 rounded-lg">
                <span className="text-[11px] font-bold text-purple-900">Select Month:</span>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-purple-200 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
            )}

            {periodFilter === "range" && (
              <div className="w-full pt-2.5 mt-1 border-t border-slate-100 flex items-center gap-3 flex-wrap bg-teal-50/50 p-2.5 rounded-lg">
                <span className="text-[11px] font-bold text-teal-900">Date Range:</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-500">From:</span>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-teal-200 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-500">To:</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-teal-200 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                {(startDate || endDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate("");
                      setEndDate("");
                    }}
                    className="px-2.5 py-1 rounded-md text-[11px] font-bold text-rose-600 bg-white hover:bg-rose-50 border border-rose-200 cursor-pointer"
                  >
                    Clear Range
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Search, Branch & Outcome Filters Toolbar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search patient, phone, notes..."
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0284c7]/20 focus:border-[#0284c7]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Branch Filter */}
            <div className="relative">
              <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0284c7]/20 focus:border-[#0284c7] cursor-pointer"
              >
                {branches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            {/* Call Outcome Filter */}
            <div>
              <select
                value={selectedOutcome}
                onChange={(e) => setSelectedOutcome(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0284c7]/20 focus:border-[#0284c7] cursor-pointer"
              >
                {OUTCOME_FILTER_OPTIONS.map((oc) => (
                  <option key={oc} value={oc}>
                    {oc}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Logs Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            {loading ? (
              <div className="p-12 text-center text-xs font-semibold text-slate-400 flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-[#0284c7]" />
                <span>Loading logged call updates...</span>
              </div>
            ) : paginatedLogs.length === 0 ? (
              <div className="p-12 text-center text-slate-400 space-y-2">
                <PhoneCall className="w-8 h-8 mx-auto text-slate-300" />
                <p className="text-sm font-bold text-slate-600">No logged call updates found</p>
                <p className="text-xs text-slate-400">Try adjusting your month, branch, outcome filter, or search query.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                      <th className="py-3 px-4">Patient Info</th>
                      <th className="py-3 px-3">Branch</th>
                      <th className="py-3 px-3">Call Outcome</th>
                      <th className="py-3 px-4">Notes &amp; Discussion</th>
                      <th className="py-3 px-4">Logged Date / Agent</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedLogs.map((log: any) => {
                      const cleanPhone = String(log.phone || "").replace(/\D/g, "");
                      return (
                        <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4 font-semibold text-slate-900">
                            <div className="font-extrabold text-slate-900">{log.patientName}</div>
                            <div className="text-[11px] text-slate-500 font-mono">📞 {log.phone}</div>
                          </td>
                          <td className="py-3 px-3 text-slate-600 font-medium">
                            <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10.5px] font-bold">
                              {log.branch || "Clinic"}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold border ${getOutcomeBadgeClass(
                                log.callOutcome
                              )}`}
                            >
                              {log.callOutcome}
                            </span>
                          </td>
                          <td className="py-3 px-4 max-w-md text-slate-600 text-[11px] break-words">
                            {log.notes || "—"}
                          </td>
                          <td className="py-3 px-4 text-[11px] text-slate-500 whitespace-nowrap">
                            <div className="font-medium text-slate-700">
                              {log.dateTime
                                ? new Date(log.dateTime).toLocaleString("en-IN", {
                                    day: "2-digit",
                                    month: "short",
                                    year: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                    hour12: true,
                                  })
                                : "—"}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              {log.agentName || "Telecaller"} ({log.telecallerId || "TC"})
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => setHistoryLog(log)}
                                className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-sky-100 text-slate-700 hover:text-[#0284c7] border border-slate-200 flex items-center justify-center transition cursor-pointer"
                                title="View Update History"
                              >
                                <Info className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setUpdatingLog(log)}
                                className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                                title="Update Call Status"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Update</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const qp = new URLSearchParams({
                                    tab: "book_appointment",
                                    name: log.patientName || "",
                                    phone: cleanPhone || "",
                                    branch: log.branch || "",
                                  });
                                  router.push(`/telecaller/dashboard?${qp.toString()}`);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                                title="Book Appointment"
                              >
                                <CalendarPlus className="w-3 h-3" />
                                <span>Book</span>
                              </button>
                              {cleanPhone ? (
                                <>
                                  <a
                                    href={`tel:${cleanPhone}`}
                                    className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-[11px] font-bold flex items-center gap-1 transition"
                                    title="Call Patient"
                                  >
                                    <Phone className="w-3 h-3" />
                                    <span>Call</span>
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => handleWhatsApp(log)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                                    title="WhatsApp Patient"
                                  >
                                    <MessageCircle className="w-3 h-3" />
                                    <span>WhatsApp</span>
                                  </button>
                                </>
                              ) : (
                                <span className="text-[10px] text-slate-400">No Phone</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination Footer (26 per page) */}
            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-slate-500 font-medium">
                Showing <span className="font-bold text-slate-800">{startIndex}</span> to{" "}
                <span className="font-bold text-slate-800">{endIndex}</span> of{" "}
                <span className="font-bold text-slate-800">{totalCount}</span> records (26 per page)
              </div>

              {totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={safePage <= 1}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                      safePage <= 1
                        ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 cursor-pointer"
                    }`}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>

                  {pageNumbers.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setCurrentPage(p)}
                      className={`w-7 h-7 rounded-lg text-xs font-bold transition cursor-pointer ${
                        p === safePage
                          ? "bg-[#0284c7] text-white shadow-xs"
                          : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {p}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={safePage >= totalPages}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                      safePage >= totalPages
                        ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 cursor-pointer"
                    }`}
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <CallLogHistoryModal log={historyLog} onClose={() => setHistoryLog(null)} />
      <CallLogUpdateModal
        log={updatingLog}
        updatedByName={typeof window !== "undefined" ? localStorage.getItem("telecaller_name") || "Telecaller" : "Telecaller"}
        onClose={() => setUpdatingLog(null)}
        onUpdated={(updated) => {
          setLogs((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        }}
      />
    </div>
  );
}
