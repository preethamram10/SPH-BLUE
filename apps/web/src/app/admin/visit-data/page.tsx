"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import AdminSidebar from "@/components/AdminSidebar";
import {
  CalendarCheck,
  Search,
  Download,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Users,
  X,
  Building2,
  Calendar,
} from "lucide-react";

interface VisitDataRecord {
  id: string;
  regId: string;
  name: string;
  phone: string;
  branch: string;
  lastVisitYMD: string;
  lastVisitDate: string;
  totalVisits: number;
  lastDoctorName: string;
}

export default function AdminVisitDataPage() {
  const [records, setRecords] = useState<VisitDataRecord[]>([]);
  const [branches, setBranches] = useState<string[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<string>("ALL");
  const [selectedMonth, setSelectedMonth] = useState<string>(""); // "" = All Months, or "YYYY-MM"
  const [search, setSearch] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [exporting, setExporting] = useState<boolean>(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const fetchVisitData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        branch: selectedBranch,
        page: String(page),
        pageSize: String(pageSize),
      });
      if (selectedMonth) params.set("month", selectedMonth);
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());

      const res = await fetch(`/api/admin/visit-data?${params.toString()}`);
      const data = await res.json();
      if (data?.success) {
        setRecords(Array.isArray(data.records) ? data.records : []);
        setTotalCount(data.totalCount || 0);
        setTotalPages(data.totalPages || 1);
        if (Array.isArray(data.branches) && data.branches.length > 0) {
          setBranches(data.branches);
        }
      } else {
        setRecords([]);
        setTotalCount(0);
        setTotalPages(1);
      }
    } catch (err) {
      console.error("Failed to fetch visit data:", err);
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [selectedBranch, selectedMonth, debouncedSearch, page, pageSize]);

  useEffect(() => {
    fetchVisitData();
  }, [fetchVisitData]);

  const handleDownloadExcel = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams({
        branch: selectedBranch,
        exportAll: "true",
      });
      if (selectedMonth) params.set("month", selectedMonth);
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());

      const res = await fetch(`/api/admin/visit-data?${params.toString()}`);
      const data = await res.json();
      const rows: VisitDataRecord[] = Array.isArray(data?.records) ? data.records : [];
      if (rows.length === 0) return;

      const escHtml = (v: any) =>
        String(v ?? "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");

      const tableRows = rows
        .map(
          (r) =>
            `<tr><td>${escHtml(r.regId)}</td><td>${escHtml(r.name)}</td><td style="mso-number-format:'\\@';">${escHtml(r.phone)}</td><td>${escHtml(r.branch)}</td><td>${escHtml(r.lastVisitDate)}</td><td>${r.totalVisits}</td></tr>`
        )
        .join("");

      const html = `<html><head><meta charset="utf-8" /></head><body><table border="1"><thead><tr><th>Patient ID</th><th>Patient Name</th><th>Mobile Number</th><th>Branch</th><th>Last Visit Date</th><th>Total Visits</th></tr></thead><tbody>${tableRows}</tbody></table></body></html>`;

      const blob = new Blob([html], { type: "application/vnd.ms-excel;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `visit-data-${selectedMonth || "all-months"}-${selectedBranch === "ALL" ? "all-branches" : selectedBranch}.xls`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Excel download failed:", err);
    } finally {
      setExporting(false);
    }
  };

  const formatMonthLabel = (ym: string) => {
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return "All Months";
    const [y, m] = ym.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  };

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden">
      <AdminSidebar currentPath="/admin/visit-data" />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center text-[#0284c7]">
              <CalendarCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-slate-900">Visit Data</h1>
              <p className="text-xs text-slate-500 font-medium">
                Unique patient profiles sorted by their latest visit date ({totalCount} profiles)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadExcel}
            disabled={exporting || totalCount === 0}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            <span>Download Excel</span>
          </button>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-4">
          {/* Filters Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {/* Branch Filter */}
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                <Building2 className="w-4 h-4 text-[#0284c7]" />
                <select
                  value={selectedBranch}
                  onChange={(e) => {
                    setSelectedBranch(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by branch"
                  className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All Branches</option>
                  {branches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              {/* Calendar Month & Year Filter (Last Visit Month) */}
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                <Calendar className="w-4 h-4 text-[#0284c7]" />
                <span className="text-[11px] font-bold text-slate-500">Last Visit Month:</span>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => {
                    setSelectedMonth(e.target.value);
                    setPage(1);
                  }}
                  className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0284c7]"
                />
                {selectedMonth && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMonth("");
                      setPage(1);
                    }}
                    className="text-[11px] font-bold text-rose-600 hover:underline px-1 cursor-pointer"
                    title="Clear month filter"
                  >
                    All
                  </button>
                )}
              </div>

              {selectedMonth && (
                <span className="px-2.5 py-1 rounded-full bg-sky-50 text-[#0284c7] border border-sky-200 text-[11px] font-extrabold">
                  Showing last visits in {formatMonthLabel(selectedMonth)}
                </span>
              )}

              {/* Per Page Selector */}
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                <span className="text-[11px] font-bold text-slate-500">Per Page:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  aria-label="Rows per page"
                  className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
                >
                  {[25, 50, 75, 100].map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Search */}
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Name, Patient ID, or Mobile..."
                className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:bg-white focus:border-[#0284c7]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="px-5 py-3.5">Patient ID</th>
                    <th className="px-5 py-3.5">Patient Name</th>
                    <th className="px-5 py-3.5">Mobile Number</th>
                    <th className="px-5 py-3.5">Branch</th>
                    <th className="px-5 py-3.5">Last Visit Date</th>
                    <th className="px-5 py-3.5 text-center">Visits</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-16 text-center text-slate-400">
                        <div className="flex flex-col items-center gap-2">
                          <Loader2 className="w-6 h-6 animate-spin text-[#0284c7]" />
                          <span className="text-xs font-semibold">Loading visit data...</span>
                        </div>
                      </td>
                    </tr>
                  ) : records.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-16 text-center text-slate-400">
                        <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="font-bold text-slate-700 text-sm">No Profiles Found</p>
                        <p className="text-xs text-slate-400 mt-1">
                          Try changing the branch, last visit month, or search filter.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    records.map((rec) => {
                      const cleanPhone = (rec.phone || "").replace(/\D/g, "").slice(-10);
                      const historyUrl = `/admin/patient-history?id=${encodeURIComponent(rec.regId)}&phone=${encodeURIComponent(cleanPhone)}&name=${encodeURIComponent(rec.name)}`;
                      return (
                        <tr key={rec.regId || rec.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-5 py-3.5 font-mono font-bold text-[#0284c7]">
                            <Link href={historyUrl} className="hover:underline">
                              {rec.regId}
                            </Link>
                          </td>
                          <td className="px-5 py-3.5 font-bold text-slate-900">
                            <Link href={historyUrl} className="hover:text-[#0284c7] transition-colors">
                              {rec.name}
                            </Link>
                          </td>
                          <td className="px-5 py-3.5 font-semibold text-slate-700">
                            {rec.phone || "—"}
                          </td>
                          <td className="px-5 py-3.5 text-slate-600 font-medium">
                            {rec.branch || "—"}
                          </td>
                          <td className="px-5 py-3.5 font-bold text-slate-800">
                            {rec.lastVisitDate || "—"}
                          </td>
                          <td className="px-5 py-3.5 text-center">
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[11px]">
                              {rec.totalVisits}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {!loading && totalPages > 1 && (
              <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-500">
                  Page <strong className="text-slate-800">{page}</strong> of{" "}
                  <strong className="text-slate-800">{totalPages}</strong> ({totalCount} profiles)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page >= totalPages}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
