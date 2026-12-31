"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import AdminSidebar from "@/components/AdminSidebar";
import { CallLogHistoryModal, CallLogUpdateModal } from "@/components/telecaller/CallLogModals";
import {
  PhoneCall,
  Search,
  RefreshCw,
  Download,
  FileSpreadsheet,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  Trash2,
  Info,
  Edit3,
  CalendarPlus,
} from "lucide-react";

interface CallLogItem {
  id: string;
  telecallerId?: string;
  agentName: string;
  patientName: string;
  phone: string;
  branch: string;
  callOutcome: string;
  followUpDate?: string;
  followUpTime?: string;
  notes: string;
  dateTime: string;
  duration?: string;
  createdAt: string;
}

function formatCallDateTimeIST(createdAt?: string, fallback?: string): string {
  const raw = (createdAt && !isNaN(new Date(createdAt).getTime()))
    ? createdAt
    : (fallback && !isNaN(new Date(fallback).getTime()))
      ? fallback
      : "";
  if (raw) {
    const d = new Date(raw);
    const datePart = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
      .format(d)
      .replace(/\//g, "-");
    const timePart = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(d);
    return `${datePart} • ${timePart} IST`;
  }
  const s = String(fallback || "").trim();
  return s.replace(/^(\d{4})-(\d{2})-(\d{2})/, "$3-$2-$1") || "—";
}

export default function TelecallerUpdatesPage() {
  const router = useRouter();
  const [logs, setLogs] = useState<CallLogItem[]>([]);
  const [historyLog, setHistoryLog] = useState<any | null>(null);
  const [updatingLog, setUpdatingLog] = useState<any | null>(null);
  const [telecallerFilter, setTelecallerFilter] = useState("All");
  const [stats, setStats] = useState({
    total: 0,
    interested: 0,
    callback: 0,
    notInterested: 0,
    noResponse: 0,
  });
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("All");
  const [branchFilter, setBranchFilter] = useState("All");
  const [branchOptions, setBranchOptions] = useState<string[]>([
    "All Branches",
    "KPHB Branch",
    "Chandanagar Branch",
    "Dilshuknagar Branch",
    "Nallagandla Branch",
  ]);
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "patient" | "outcome">("newest");
  const [datePeriod, setDatePeriod] = useState<
    "all" | "today" | "tomorrow" | "this_month" | "next_month" | "overdue" | "custom_month" | "custom"
  >("all");
  const [customMonth, setCustomMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 25;

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchLogs = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/telecaller/call-logs");
      const data = await res.json();
      if (data.success && Array.isArray(data.logs)) {
        setLogs(data.logs);
        if (data.stats) setStats(data.stats);
      }
    } catch (e) {
      console.error("Failed to fetch telecaller logs:", e);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteLog = async (id: string, patientName: string) => {
    if (!confirm(`Are you sure you want to permanently delete the call log record for "${patientName}"?`)) {
      return;
    }
    setDeletingId(id);
    try {
      const res = await fetch(`/api/telecaller/call-logs?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setLogs((prev) => prev.filter((l) => l.id !== id));
        if (data.stats) {
          setStats(data.stats);
        } else {
          fetchLogs();
        }
      } else {
        alert(data.error || "Failed to delete call log record.");
      }
    } catch (e: any) {
      alert(e.message || "Error deleting call log record.");
    } finally {
      setDeletingId(null);
    }
  };

  useEffect(() => {
    fetchLogs();
    fetch("/api/branches")
      .then((r) => r.json())
      .then((d) => {
        const list = Array.isArray(d?.data) ? d.data : [];
        if (list.length > 0) {
          const names: string[] = list.map((b: any) => String(b.name || "").trim()).filter(Boolean);
          setBranchOptions(["All Branches", ...Array.from(new Set(names))]);
        }
      })
      .catch(() => { });
  }, []);

  // Reset to page 1 on search or filter change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, outcomeFilter, branchFilter, telecallerFilter, sortBy, datePeriod, customMonth, fromDate, toDate]);

  const toYMD = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const parseToYMD = (raw?: string): string => {
    if (!raw) return "";
    const s = String(raw).trim();
    const dmy = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
    if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymd) return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) return toYMD(parsed);
    return "";
  };

  const getLogYMD = (item: CallLogItem): string => {
    return parseToYMD(item.followUpDate) || parseToYMD(item.createdAt) || parseToYMD(item.dateTime);
  };

  const matchesPeriodKey = (
    item: CallLogItem,
    periodKey: "all" | "today" | "tomorrow" | "this_month" | "next_month" | "overdue" | "custom_month" | "custom"
  ): boolean => {
    if (periodKey === "all") return true;
    const now = new Date();
    const todayYMD = toYMD(now);
    const tomorrowDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const tomorrowYMD = toYMD(tomorrowDate);
    const thisMonthYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const nextMonthDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const nextMonthYM = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, "0")}`;

    const ymd = getLogYMD(item);
    if (!ymd) return false;

    if (periodKey === "today") return ymd === todayYMD;
    if (periodKey === "tomorrow") return ymd === tomorrowYMD;
    if (periodKey === "this_month") return ymd.slice(0, 7) === thisMonthYM;
    if (periodKey === "next_month") return ymd.slice(0, 7) === nextMonthYM;
    if (periodKey === "overdue") {
      const fYmd = parseToYMD(item.followUpDate);
      const targetYmd = fYmd || ymd;
      return targetYmd < todayYMD && (item.callOutcome || "").toLowerCase() !== "not interested";
    }
    if (periodKey === "custom_month") {
      return customMonth ? ymd.slice(0, 7) === customMonth : true;
    }
    if (periodKey === "custom") {
      if (fromDate && ymd < fromDate) return false;
      if (toDate && ymd > toDate) return false;
      return true;
    }
    return true;
  };

  const matchesOutcomeKey = (outcome: string, key: string): boolean => {
    if (key === "All") return true;
    const o = String(outcome || "").trim().toLowerCase();
    if (key === "Interested") return o === "interested";
    if (key === "Callback") return o.includes("callback");
    if (key === "Not Interested") return o === "not interested";
    if (key === "No Response") return o === "no response";
    if (key === "Switched Off / Busy") return o.includes("switched off") || o.includes("busy");
    if (key === "Other") {
      return (
        o !== "interested" &&
        !o.includes("callback") &&
        o !== "not interested" &&
        o !== "no response" &&
        !o.includes("switched off") &&
        !o.includes("busy")
      );
    }
    return o === key.toLowerCase();
  };

  const telecallerOptions = useMemo(() => {
    const names = Array.from(
      new Set(logs.map((l) => String(l.agentName || "").trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));
    return ["All", ...names];
  }, [logs]);

  // Base filtered (Search + Branch + Telecaller) before Period & Outcome for live counts
  const scopeFiltered = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return logs.filter((item) => {
      const matchesSearch =
        !q ||
        item.patientName.toLowerCase().includes(q) ||
        item.agentName.toLowerCase().includes(q) ||
        (item.telecallerId || "").toLowerCase().includes(q) ||
        item.phone.includes(q) ||
        item.branch.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q);

      const matchesBranch =
        branchFilter === "All" ||
        item.branch.toLowerCase().includes(branchFilter.toLowerCase());

      const matchesTelecaller =
        telecallerFilter === "All" ||
        String(item.agentName || "").trim().toLowerCase() === telecallerFilter.toLowerCase();

      return matchesSearch && matchesBranch && matchesTelecaller;
    });
  }, [logs, searchTerm, branchFilter, telecallerFilter]);

  const periodCounts = useMemo(() => {
    return {
      today: scopeFiltered.filter((i) => matchesPeriodKey(i, "today")).length,
      tomorrow: scopeFiltered.filter((i) => matchesPeriodKey(i, "tomorrow")).length,
      this_month: scopeFiltered.filter((i) => matchesPeriodKey(i, "this_month")).length,
      next_month: scopeFiltered.filter((i) => matchesPeriodKey(i, "next_month")).length,
      overdue: scopeFiltered.filter((i) => matchesPeriodKey(i, "overdue")).length,
      all: scopeFiltered.length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeFiltered]);

  // Base filtered (Branch + Telecaller + Period + Search, before Outcome filter) for Outcome counts & cards
  const baseFiltered = useMemo(() => {
    return scopeFiltered.filter((item) => matchesPeriodKey(item, datePeriod));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeFiltered, datePeriod, customMonth, fromDate, toDate]);

  const filteredStats = useMemo(() => {
    return {
      total: baseFiltered.length,
      interested: baseFiltered.filter((l) => matchesOutcomeKey(l.callOutcome, "Interested")).length,
      callback: baseFiltered.filter((l) => matchesOutcomeKey(l.callOutcome, "Callback")).length,
      notInterested: baseFiltered.filter((l) => matchesOutcomeKey(l.callOutcome, "Not Interested")).length,
      noResponse: baseFiltered.filter((l) => matchesOutcomeKey(l.callOutcome, "No Response")).length,
      switchedOffBusy: baseFiltered.filter((l) => matchesOutcomeKey(l.callOutcome, "Switched Off / Busy")).length,
      other: baseFiltered.filter((l) => matchesOutcomeKey(l.callOutcome, "Other")).length,
    };
  }, [baseFiltered]);

  // Filtered and Sorted Logs
  const sortedAndFiltered = useMemo(() => {
    const filtered = baseFiltered.filter((item) => matchesOutcomeKey(item.callOutcome, outcomeFilter));

    return filtered.sort((a, b) => {
      if (sortBy === "newest") {
        const timeA = new Date(a.createdAt || a.dateTime).getTime() || 0;
        const timeB = new Date(b.createdAt || b.dateTime).getTime() || 0;
        return timeB - timeA;
      }
      if (sortBy === "oldest") {
        const timeA = new Date(a.createdAt || a.dateTime).getTime() || 0;
        const timeB = new Date(b.createdAt || b.dateTime).getTime() || 0;
        return timeA - timeB;
      }
      if (sortBy === "patient") {
        return (a.patientName || "").localeCompare(b.patientName || "");
      }
      if (sortBy === "outcome") {
        return (a.callOutcome || "").localeCompare(b.callOutcome || "");
      }
      return 0;
    });
  }, [baseFiltered, outcomeFilter, sortBy]);

  // Pagination slice (25 per page)
  const totalEntries = sortedAndFiltered.length;
  const totalPages = Math.max(1, Math.ceil(totalEntries / PAGE_SIZE));
  const paginatedLogs = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return sortedAndFiltered.slice(start, start + PAGE_SIZE);
  }, [sortedAndFiltered, currentPage]);

  // Excel Export
  const exportToExcel = () => {
    if (sortedAndFiltered.length === 0) {
      alert("No call logs to export.");
      return;
    }

    const headers = [
      "Log ID",
      "Patient Name",
      "Contact Phone",
      "Telecaller Agent",
      "Unique TC ID",
      "Hospital Branch",
      "Date & Time",
      "Call Duration",
      "Call Outcome / Status",
      "Conversation Notes & Remarks",
    ];

    const rows = sortedAndFiltered.map((l) => [
      `"${(l.id || "").replace(/"/g, '""')}"`,
      `"${(l.patientName || "").replace(/"/g, '""')}"`,
      `"${(l.phone || "").replace(/"/g, '""')}"`,
      `"${(l.agentName || "").replace(/"/g, '""')}"`,
      `"${(l.telecallerId || "").replace(/"/g, '""')}"`,
      `"${(l.branch || "").replace(/"/g, '""')}"`,
      `"${formatCallDateTimeIST(l.createdAt, l.dateTime).replace(/"/g, '""')}"`,
      `"${(l.duration || "").replace(/"/g, '""')}"`,
      `"${(l.callOutcome || "").replace(/"/g, '""')}"`,
      `"${(l.notes || "").replace(/"/g, '""')}"`,
    ]);

    const csvContent =
      "\uFEFF" + [headers.join(","), ...rows.map((e) => e.join(","))].join("\r\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute(
      "download",
      `Telecaller_Call_Logs_${new Date().toISOString().split("T")[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getOutcomeBadge = (outcome: string) => {
    const o = outcome.toLowerCase();
    if (o.includes("interested") && !o.includes("not")) {
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    }
    if (o.includes("callback")) {
      return "bg-sky-50 text-[#0284c7] border-sky-200";
    }
    if (o.includes("not")) {
      return "bg-rose-50 text-rose-700 border-rose-200";
    }
    return "bg-slate-100 text-slate-600 border-slate-200";
  };

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      <AdminSidebar currentPath="/admin/telecaller-updates" />

      <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        {/* Header */}
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-7 py-4 shadow-xs">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-sky-50 text-[#0284c7] flex items-center justify-center font-bold">
                  <PhoneCall className="w-4 h-4" />
                </div>
                <h1 className="text-base font-extrabold text-slate-900">
                  Live Telecaller Activity &amp; Call Logs
                </h1>
              </div>
              <p className="text-[11.5px] text-slate-500 mt-0.5">
                Real-time stream of patient call updates, outcomes, lead interest &amp; follow-up notes
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              {/* Search Bar */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search caller, patient, phone or note..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-[#0284c7]/30 min-w-[220px]"
                />
              </div>

              {/* Outcome Filter */}
              <select
                value={outcomeFilter}
                onChange={(e) => setOutcomeFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 bg-white focus:outline-none"
              >
                <option value="All">All Outcomes</option>
                <option value="Interested">Interested</option>
                <option value="Callback Requested">Callback Requested</option>
                <option value="Not Interested">Not Interested</option>
                <option value="No Response">No Response</option>
              </select>

              {/* Telecaller-Wise Filter */}
              <select
                value={telecallerFilter}
                onChange={(e) => setTelecallerFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 bg-white focus:outline-none"
              >
                {telecallerOptions.map((tc) => (
                  <option key={tc} value={tc}>
                    {tc === "All" ? "All Telecallers" : tc}
                  </option>
                ))}
              </select>

              {/* Branch Filter */}
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 bg-white focus:outline-none"
              >
                {branchOptions.map((b) => (
                  <option key={b} value={b === "All Branches" ? "All" : b}>
                    {b}
                  </option>
                ))}
              </select>

              {/* Sort By Dropdown */}
              <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2.5 py-1">
                <ArrowUpDown className="w-3 h-3 text-slate-400" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="text-xs font-bold text-slate-700 bg-transparent focus:outline-none cursor-pointer"
                >
                  <option value="newest">Sort: Newest First</option>
                  <option value="oldest">Sort: Oldest First</option>
                  <option value="patient">Sort: Patient Name (A-Z)</option>
                  <option value="outcome">Sort: Call Outcome</option>
                </select>
              </div>

              {/* Excel Export Button */}
              <button
                onClick={exportToExcel}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors cursor-pointer"
                title="Export filtered logs to Excel sheet"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>

              {/* Live Refresh */}
              <button
                onClick={fetchLogs}
                className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-slate-700 text-xs font-bold hover:bg-slate-50 transition-colors"
                title="Refresh Stream"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#0284c7]" : ""}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </header>

        {/* Content */}
        <div className="p-6 w-full">
          {/* Period Filter & Call Outcome Pill Bars */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs mb-5 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mr-1">
                Period Filter:
              </span>
              {(
                [
                  { id: "today", label: "Today", count: periodCounts.today },
                  { id: "tomorrow", label: "Tomorrow", count: periodCounts.tomorrow },
                  { id: "this_month", label: "This Month", count: periodCounts.this_month },
                  { id: "next_month", label: "Next Month", count: periodCounts.next_month },
                  { id: "overdue", label: "Overdue", count: periodCounts.overdue },
                  { id: "custom_month", label: "Custom Month" },
                  { id: "custom", label: "Custom Date" },
                  { id: "all", label: "All Logs", count: periodCounts.all },
                ] as { id: typeof datePeriod; label: string; count?: number }[]
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setDatePeriod(p.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] font-bold border transition cursor-pointer ${
                    datePeriod === p.id
                      ? p.id === "overdue"
                        ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                        : "bg-[#0284c7] text-white border-[#0284c7] shadow-xs"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <span>{p.label}</span>
                  {typeof p.count === "number" && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                        datePeriod === p.id ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {p.count}
                    </span>
                  )}
                </button>
              ))}

              <button
                type="button"
                onClick={() => {
                  setSearchTerm("");
                  setBranchFilter("All");
                  setTelecallerFilter("All");
                  setOutcomeFilter("All");
                  setDatePeriod("all");
                  setFromDate("");
                  setToDate("");
                  setSortBy("newest");
                }}
                className="ml-auto px-3 py-1.5 rounded-lg text-[11.5px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                Reset Filters
              </button>
            </div>

            {datePeriod === "custom_month" && (
              <div className="flex items-center gap-2 pt-1">
                <span className="text-[11px] font-bold text-slate-500">Select Month:</span>
                <input
                  type="month"
                  value={customMonth}
                  onChange={(e) => setCustomMonth(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold text-slate-700"
                />
              </div>
            )}

            {datePeriod === "custom" && (
              <div className="flex items-center gap-2 pt-1">
                <span className="text-[11px] font-bold text-slate-500">From:</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold text-slate-700"
                />
                <span className="text-[11px] font-bold text-slate-500">To:</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold text-slate-700"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mr-1">
                Call Outcome:
              </span>
              {(
                [
                  { key: "All", label: "All Outcomes", count: filteredStats.total },
                  { key: "Interested", label: "Interested", count: filteredStats.interested },
                  { key: "Callback", label: "Callback", count: filteredStats.callback },
                  { key: "Not Interested", label: "Not Interested", count: filteredStats.notInterested },
                  { key: "No Response", label: "No Response", count: filteredStats.noResponse },
                  { key: "Switched Off / Busy", label: "Switched Off / Busy", count: filteredStats.switchedOffBusy },
                  { key: "Other", label: "Other", count: filteredStats.other },
                ] as const
              ).map((o) => (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => setOutcomeFilter(o.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] font-bold border transition cursor-pointer ${
                    outcomeFilter === o.key
                      ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <span>{o.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                      outcomeFilter === o.key ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {o.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Metrics summary banner */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3.5 mb-6">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-xs">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Calls Logged</p>
              <p className="text-xl font-extrabold text-slate-900 mt-1">{filteredStats.total}</p>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-emerald-100 bg-emerald-50/20 shadow-xs">
              <p className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">Interested</p>
              <p className="text-xl font-extrabold text-emerald-700 mt-1">
                {filteredStats.interested}
              </p>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-sky-100 bg-sky-50/20 shadow-xs">
              <p className="text-[10px] font-bold text-[#0284c7] uppercase tracking-wider">Callback Requested</p>
              <p className="text-xl font-extrabold text-[#0284c7] mt-1">
                {filteredStats.callback}
              </p>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-rose-100 bg-rose-50/20 shadow-xs">
              <p className="text-[10px] font-bold text-rose-700 uppercase tracking-wider">Not Interested</p>
              <p className="text-xl font-extrabold text-rose-700 mt-1">
                {filteredStats.notInterested}
              </p>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-xs">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">No Response</p>
              <p className="text-xl font-extrabold text-slate-600 mt-1">
                {filteredStats.noResponse}
              </p>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[10.5px] font-extrabold text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-4">Patient &amp; Phone</th>
                    <th className="py-3 px-4">Telecaller Agent</th>
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4">Branch</th>
                    <th className="py-3 px-4">Call Outcome</th>
                    <th className="py-3 px-4">Conversation Notes &amp; Remarks</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs font-medium text-slate-700">
                  {paginatedLogs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        {loading ? "Loading live activity..." : "No call updates match your search."}
                      </td>
                    </tr>
                  ) : (
                    paginatedLogs.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4">
                          <p className="font-extrabold text-slate-900">{item.patientName}</p>
                          <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 font-mono">
                            <PhoneCall className="w-3 h-3 text-[#0284c7]" />
                            <span>{item.phone}</span>
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-slate-800">{item.agentName}</span>
                            {item.telecallerId && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-50 text-[#0284c7] font-mono text-[10px] font-black border border-sky-100">
                                {item.telecallerId}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-slate-800 whitespace-nowrap">
                            {formatCallDateTimeIST(item.createdAt, item.dateTime)}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-slate-100 text-slate-700">
                            {item.branch}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${getOutcomeBadge(
                              item.callOutcome
                            )}`}
                          >
                            {item.callOutcome}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-slate-700 max-w-md leading-relaxed">
                          {item.notes}
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setHistoryLog(item)}
                              className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-sky-100 text-slate-700 hover:text-[#0284c7] border border-slate-200 inline-flex items-center justify-center transition cursor-pointer"
                              title="View Update History"
                            >
                              <Info className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setUpdatingLog(item)}
                              className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                              title="Update Call Status"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Update</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const qp = new URLSearchParams({
                                  name: item.patientName || "",
                                  phone: String(item.phone || "").replace(/\D/g, ""),
                                  branch: item.branch || "",
                                });
                                router.push(`/hr/appointments?${qp.toString()}`);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                              title="Book Appointment"
                            >
                              <CalendarPlus className="w-3 h-3" />
                              <span>Book</span>
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => handleDeleteLog(item.id, item.patientName)}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                              title="Delete this call log record"
                            >
                              {deletingId === item.id ? (
                                <RefreshCw className="w-3 h-3 animate-spin text-rose-600" />
                              ) : (
                                <Trash2 className="w-3 h-3 text-rose-600" />
                              )}
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls (25 per page) */}
            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between flex-wrap gap-3 bg-slate-50/50">
              <p className="text-xs font-bold text-slate-500">
                Showing{" "}
                <span className="text-slate-900 font-extrabold">
                  {totalEntries === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1}
                </span>{" "}
                to{" "}
                <span className="text-slate-900 font-extrabold">
                  {Math.min(currentPage * PAGE_SIZE, totalEntries)}
                </span>{" "}
                of <span className="text-slate-900 font-extrabold">{totalEntries}</span> call updates (25 / page)
              </p>

              <div className="flex items-center gap-2">
                <button
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>

                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }, (_, i) => i + 1)
                    .filter(
                      (p) =>
                        p === 1 ||
                        p === totalPages ||
                        (p >= currentPage - 2 && p <= currentPage + 2)
                    )
                    .map((p, idx, arr) => {
                      const prev = arr[idx - 1];
                      return (
                        <React.Fragment key={p}>
                          {prev && p - prev > 1 && (
                            <span className="px-1 text-slate-400 text-xs font-bold">...</span>
                          )}
                          <button
                            onClick={() => setCurrentPage(p)}
                            className={`w-7 h-7 rounded-lg text-xs font-extrabold transition-colors ${currentPage === p
                                ? "bg-[#0284c7] text-white shadow-xs"
                                : "text-slate-600 hover:bg-slate-200/60"
                              }`}
                          >
                            {p}
                          </button>
                        </React.Fragment>
                      );
                    })}
                </div>

                <button
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      <CallLogHistoryModal log={historyLog} onClose={() => setHistoryLog(null)} />
      <CallLogUpdateModal
        log={updatingLog}
        updatedByName="Admin"
        onClose={() => setUpdatingLog(null)}
        onUpdated={(updated) => {
          setLogs((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        }}
      />
    </div>
  );
}
