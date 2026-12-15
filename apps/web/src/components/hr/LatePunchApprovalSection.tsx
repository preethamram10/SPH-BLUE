"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock, RefreshCw, Search, ShieldCheck, Undo2 } from "lucide-react";
import { formatDateDDMMYYYYSlash } from "@/utils/dateFormat";

interface LatePunchRow {
  id: string;
  staffId: string;
  staffName: string;
  role?: string;
  branch: string;
  date: string;
  reportTime?: string;
  shiftType?: string;
  shift1Start?: string;
  shift1PunchInTime?: string;
  shift2Start?: string;
  shift2PunchInTime?: string;
  punchInTime?: string;
  status: string;
  lateMinutes?: number;
  lateShiftLabel?: string;
  lateApproved?: boolean;
  skipPayCut?: boolean;
  lateApprovedBy?: string;
  lateApprovedAt?: string;
  lateApprovalReason?: string;
}

export function LatePunchApprovalSection({ roleLabel }: { roleLabel: "HR" | "ADMIN" }) {
  const [records, setRecords] = useState<LatePunchRow[]>([]);
  const [counts, setCounts] = useState({ all: 0, pending: 0, approved: 0 });
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState<1 | 7 | 30>(7);
  const [approvalFilter, setApprovalFilter] = useState<"ALL" | "PENDING" | "APPROVED">("ALL");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [branches, setBranches] = useState<string[]>([]);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/branches")
      .then((r) => r.json())
      .then((d) => {
        const rows = Array.isArray(d?.data) ? d.data : Array.isArray(d?.branches) ? d.branches : [];
        setBranches(rows.map((b: any) => b.name).filter(Boolean));
      })
      .catch(() => {});
  }, []);

  const fetchLateRecords = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        days: String(days),
        approvalFilter,
      });
      if (branchFilter !== "ALL") params.set("branch", branchFilter);
      const res = await fetch(`/api/admin/attendance/late-approvals?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (data?.success) {
        setRecords(Array.isArray(data.records) ? data.records : []);
        if (data.counts) setCounts(data.counts);
      }
    } catch (err) {
      console.error("Failed to fetch late punch records:", err);
    } finally {
      setLoading(false);
    }
  }, [days, approvalFilter, branchFilter]);

  useEffect(() => {
    fetchLateRecords();
  }, [fetchLateRecords]);

  const filteredRecords = useMemo(() => {
    if (!search.trim()) return records;
    const q = search.trim().toLowerCase();
    return records.filter(
      (r) =>
        (r.staffName || "").toLowerCase().includes(q) ||
        (r.branch || "").toLowerCase().includes(q) ||
        (r.role || "").toLowerCase().includes(q) ||
        (r.date || "").toLowerCase().includes(q)
    );
  }, [records, search]);

  const handleToggleApproval = async (row: LatePunchRow, approve: boolean) => {
    setUpdatingId(row.id);
    try {
      let approver: string = roleLabel;
      try {
        approver = localStorage.getItem("staff_name") || localStorage.getItem("user_name") || roleLabel;
      } catch {}
      const res = await fetch("/api/admin/attendance/late-approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: row.id,
          approve,
          approvedBy: approver,
          reason: approve ? "Allowed regular time (Field Work / Approved)" : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        alert(data?.error || "Failed to update approval");
        return;
      }
      fetchLateRecords();
    } catch {
      alert("Network error while updating approval");
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Date Window */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            {(
              [
                { d: 7 as const, label: "Last 1 Week" },
                { d: 1 as const, label: "Today" },
                { d: 30 as const, label: "Last 30 Days" },
              ]
            ).map((opt) => (
              <button
                key={opt.d}
                type="button"
                onClick={() => setDays(opt.d)}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                  days === opt.d ? "bg-sky-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Approval Filter */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setApprovalFilter("ALL")}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                approvalFilter === "ALL" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              All ({counts.all})
            </button>
            <button
              type="button"
              onClick={() => setApprovalFilter("PENDING")}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                approvalFilter === "PENDING" ? "bg-amber-500 text-white shadow-xs" : "text-slate-600"
              }`}
            >
              Pending ({counts.pending})
            </button>
            <button
              type="button"
              onClick={() => setApprovalFilter("APPROVED")}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                approvalFilter === "APPROVED" ? "bg-emerald-600 text-white shadow-xs" : "text-slate-600"
              }`}
            >
              Regular Allowed ({counts.approved})
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff name, branch, date..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:outline-none"
            />
          </div>
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800"
          >
            <option value="ALL">All Branches</option>
            {branches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={fetchLateRecords}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 text-xs font-extrabold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs font-bold text-slate-500">Loading late punch-ins...</div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Clock className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">No late punch-in records found</p>
            <p className="text-xs text-slate-400">
              Staff with late Shift 1 or Shift 2 punch-ins in the selected window will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase font-extrabold text-[10.5px] border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Date &amp; Branch</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Shift 1 Punch-In</th>
                  <th className="py-3 px-4">Shift 2 Punch-In</th>
                  <th className="py-3 px-4">Late Summary</th>
                  <th className="py-3 px-4">Pay Cut Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 transition">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-extrabold text-slate-900">{formatDateDDMMYYYYSlash(r.date)}</div>
                      <div className="text-[11px] text-slate-500 font-semibold">{r.branch}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-extrabold text-slate-900">{r.staffName}</div>
                      <div className="text-[10.5px] text-slate-500 font-semibold">{r.role || "Staff"}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-bold text-slate-800">{r.shift1PunchInTime || r.punchInTime || "-"}</div>
                      <div className="text-[10px] text-slate-400">Sched: {r.shift1Start || r.reportTime || "09:00 AM"}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {r.shift2PunchInTime ? (
                        <>
                          <div className="font-bold text-slate-800">{r.shift2PunchInTime}</div>
                          <div className="text-[10px] text-slate-400">Sched: {r.shift2Start || "-"}</div>
                        </>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10.5px] font-extrabold">
                        <Clock className="w-3 h-3" />
                        {r.lateShiftLabel || `${r.lateMinutes || 0}m late`}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {r.lateApproved ? (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold">
                            <CheckCircle2 className="w-3 h-3" />
                            Regular Time (Pay Cut Skipped)
                          </span>
                          {r.lateApprovedBy && (
                            <div className="text-[10px] text-slate-400 mt-0.5">Approved by {r.lateApprovedBy}</div>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-extrabold">
                          Late (Counts in Pay Cut)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {r.lateApproved ? (
                        <button
                          type="button"
                          disabled={updatingId === r.id}
                          onClick={() => handleToggleApproval(r, false)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-extrabold cursor-pointer disabled:opacity-60"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                          <span>{updatingId === r.id ? "Saving..." : "Revoke"}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={updatingId === r.id}
                          onClick={() => handleToggleApproval(r, true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer shadow-xs disabled:opacity-60"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{updatingId === r.id ? "Approving..." : "Allow Regular Time"}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
