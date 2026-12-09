"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Clock, RefreshCw } from "lucide-react";
import TelecallerSidebar from "@/components/telecaller/TelecallerSidebar";

function getMonthKey(offsetMonths = 0) {
  const d = new Date();
  d.setMonth(d.getMonth() + offsetMonths);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function TelecallerWorkingHoursPage() {
  const [staffId, setStaffId] = useState("");
  const [month, setMonth] = useState(getMonthKey(0));
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      setStaffId(localStorage.getItem("telecaller_id") || "");
    } catch {}
  }, []);

  const fetchHistory = useCallback(async () => {
    if (!staffId) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/admin/attendance?view=full&staffId=${encodeURIComponent(staffId)}&month=${encodeURIComponent(month)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      const list = Array.isArray(data?.records)
        ? data.records
        : Array.isArray(data?.attendance)
          ? data.attendance
          : [];
      setRecords(list);
    } catch {
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [staffId, month]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      <TelecallerSidebar activeTab="working_hours" />

      <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 shadow-2xs flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#0284c7] border border-sky-200 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900">My Working Hours</h1>
              <p className="text-[11.5px] text-slate-500">
                Monthly attendance logs, punch timings & worked hours
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-800"
            />
            <button
              type="button"
              onClick={fetchHistory}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-sky-600" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>
        </header>

        <div className="p-6 max-w-5xl w-full mx-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            {loading ? (
              <div className="p-10 text-center text-xs font-semibold text-slate-500">
                Loading working hours...
              </div>
            ) : records.length === 0 ? (
              <div className="p-10 text-center text-xs font-semibold text-slate-500">
                No attendance records found for {month}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-3">Punch In</th>
                      <th className="py-2.5 px-3">Punch Out</th>
                      <th className="py-2.5 px-3">Working Hours</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {records.map((r, idx) => (
                      <tr key={r.id || idx} className="hover:bg-sky-50/30">
                        <td className="py-2.5 px-4 font-bold text-slate-900">
                          {r.date || r.attendanceDate || "—"}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-emerald-700 font-semibold">
                          {r.punchInTime || r.inTime || "—"}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-rose-700 font-semibold">
                          {r.punchOutTime || r.outTime || "—"}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-800">
                          {r.workingHours || r.totalHours || "—"}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-50 text-sky-700 border border-sky-200">
                            {r.status || "PRESENT"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
