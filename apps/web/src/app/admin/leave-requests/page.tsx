"use client";

import React, { useState, useEffect } from "react";
import AdminSidebar from "@/components/AdminSidebar";
import { HRLeaveApprovalManagement } from "@/components/hr/HRLeaveApprovalManagement";
import { LatePunchApprovalSection } from "@/components/hr/LatePunchApprovalSection";
import { BranchHolidaysSection } from "@/components/hr/BranchHolidaysSection";
import { LeaveRequest } from "@/components/staff/StaffLeaveRequestSection";
import { CalendarX, Clock, Sparkles } from "lucide-react";

export default function LeaveRequestsPage() {
  const [activeTab, setActiveTab] = useState<"leaves" | "late" | "holidays">("leaves");
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchLeaves = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/staff/leaves");
      const data = await res.json();
      if (data.success && Array.isArray(data.leaves)) {
        setLeaves(data.leaves);
      }
    } catch (err) {
      console.error("Failed to fetch leaves:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaves();
  }, []);

  const handleActionComplete = (updated: LeaveRequest) => {
    setLeaves((prev) =>
      prev.some((l) => l.id === updated.id)
        ? prev.map((l) => (l.id === updated.id ? { ...l, ...updated } : l))
        : [updated, ...prev]
    );
  };

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      <AdminSidebar currentPath="/admin/leave-requests" />

      <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-7 py-4 shadow-xs">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-sky-50 text-[#0284c7] flex items-center justify-center font-bold">
                  <CalendarX className="w-4 h-4" />
                </div>
                <h1 className="text-base font-extrabold text-slate-900">Staff Leave Requests</h1>
              </div>
              <p className="text-[11.5px] text-slate-500 mt-0.5">
                {activeTab === "leaves"
                  ? "Review, accept, or reject staff leave submissions across clinic branches"
                  : "Approve late Shift 1 / Shift 2 punch-ins (Field Work) to allow regular time & skip pay cut"}
              </p>
            </div>

            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setActiveTab("leaves")}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                  activeTab === "leaves" ? "bg-sky-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <CalendarX className="w-3.5 h-3.5" />
                <span>Leave Requests</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("late")}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                  activeTab === "late" ? "bg-amber-500 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Late Punch Approvals</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("holidays")}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                  activeTab === "holidays" ? "bg-emerald-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Holidays</span>
              </button>
            </div>
          </div>
        </header>

        <div className="p-7 max-w-7xl space-y-6">
          {activeTab === "late" ? (
            <LatePunchApprovalSection roleLabel="ADMIN" />
          ) : activeTab === "holidays" ? (
            <BranchHolidaysSection roleLabel="ADMIN" />
          ) : loading ? (
            <div className="p-12 text-center text-slate-400">Loading leave requests...</div>
          ) : (
            <HRLeaveApprovalManagement
              requests={leaves}
              onActionComplete={handleActionComplete}
            />
          )}
        </div>
      </main>
    </div>
  );
}