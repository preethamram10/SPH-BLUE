"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DoctorSidebar from "@/components/doctor/DoctorSidebar";
import { Clock, Briefcase, Calendar, ShieldAlert } from "lucide-react";
import {
  StaffAttendancePunchCard,
  AttendanceRecord,
} from "@/components/staff/StaffAttendancePunchCard";
import {
  StaffLeaveRequestSection,
  LeaveRequest,
} from "@/components/staff/StaffLeaveRequestSection";
import {
  StaffDailyWorkSubmission,
  DailyWorkReport,
} from "@/components/staff/StaffDailyWorkSubmission";

export default function DoctorMyDutyPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"attendance" | "daily_work" | "leaves">("attendance");
  const [loading, setLoading] = useState(true);
  const [isHeadBlocked, setIsHeadBlocked] = useState(false);

  const [doctorEmp, setDoctorEmp] = useState<{
    id: string;
    name: string;
    branch: string;
    shiftStartTime?: string;
    shiftHours?: string;
    shiftType?: "SINGLE_STRICT" | "MULTI_STRICT";
    shift1Start?: string;
    shift1End?: string;
    shift2Start?: string;
    shift2End?: string;
  }>({
    id: "",
    name: "Doctor",
    branch: "KPHB Branch",
    shiftStartTime: "09:00 AM",
  });

  const [todayAttendance, setTodayAttendance] = useState<AttendanceRecord | null>(null);
  const [leavesList, setLeavesList] = useState<LeaveRequest[]>([]);
  const [todayWorkReport, setTodayWorkReport] = useState<DailyWorkReport | null>(null);

  useEffect(() => {
    const init = async () => {
      try {
        const storedName = localStorage.getItem("doctor_name") || "";
        const storedId = localStorage.getItem("doctor_id") || "";
        const storedBranch = localStorage.getItem("branch_name") || "KPHB Branch";
        const savedIsHead = localStorage.getItem("is_head_doctor") === "true";
        const savedCat = localStorage.getItem("doctor_category") || "";
        const nameLower = storedName.toLowerCase();

        if (
          savedIsHead ||
          savedCat === "HEAD" ||
          nameLower.includes("prashant") ||
          nameLower.includes("prashanth") ||
          nameLower.includes("vaidya")
        ) {
          setIsHeadBlocked(true);
          setLoading(false);
          router.replace("/doctor/dashboard");
          return;
        }

        let resolvedId = storedId;
        let resolvedName = storedName || "Doctor";
        let resolvedBranch = storedBranch;
        let shiftInfo: any = {};

        const empRes = await fetch("/api/admin/employees?category=DOCTOR");
        const empData = await empRes.json();
        const list = Array.isArray(empData) ? empData : empData?.employees || [];
        const match = list.find(
          (e: any) =>
            (storedId && e.id === storedId) ||
            (storedName && e.name && e.name.toLowerCase().trim() === nameLower.trim())
        );

        if (match) {
          if (match.doctorCategory === "HEAD") {
            setIsHeadBlocked(true);
            setLoading(false);
            router.replace("/doctor/dashboard");
            return;
          }
          resolvedId = match.id;
          resolvedName = match.name;
          resolvedBranch = match.branchName || resolvedBranch;
          shiftInfo = {
            shiftStartTime: match.shiftStartTime || "09:00 AM",
            shiftHours: match.shiftHours,
            shiftType: match.shiftType,
            shift1Start: match.shift1Start,
            shift1End: match.shift1End,
            shift2Start: match.shift2Start,
            shift2End: match.shift2End,
          };
        }

        if (!resolvedId) resolvedId = resolvedName;

        setDoctorEmp({
          id: resolvedId,
          name: resolvedName,
          branch: resolvedBranch,
          ...shiftInfo,
        });

        const [attRes, lvRes, workRes] = await Promise.all([
          fetch(`/api/staff/attendance/today?staffId=${encodeURIComponent(resolvedId)}`),
          fetch(`/api/staff/leaves?staffId=${encodeURIComponent(resolvedId)}`),
          fetch(`/api/staff/daily-work?staffId=${encodeURIComponent(resolvedId)}`),
        ]);

        const attData = await attRes.json().catch(() => ({}));
        if (attData?.success && attData.record) {
          setTodayAttendance(attData.record);
        }

        const lvData = await lvRes.json().catch(() => ({}));
        if (lvData?.success && Array.isArray(lvData.leaves)) {
          setLeavesList(lvData.leaves);
        }

        const workData = await workRes.json().catch(() => ({}));
        if (workData?.success && Array.isArray(workData.reports)) {
          const todayStr = new Date().toISOString().split("T")[0];
          const matchReport = workData.reports.find((r: any) => r.date === todayStr);
          if (matchReport) setTodayWorkReport(matchReport);
        }
      } catch (err) {
        console.warn("Doctor My Duty load error:", err);
      } finally {
        setLoading(false);
      }
    };

    init();
  }, [router]);

  if (isHeadBlocked) {
    return (
      <div className="flex h-screen bg-[#f8fafc] items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center max-w-sm space-y-2">
          <ShieldAlert className="w-8 h-8 text-amber-500 mx-auto" />
          <p className="text-sm font-bold text-slate-800">Head Doctors do not require Punch In/Out</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-[#f8fafc] text-slate-800 overflow-hidden font-sans">
      <DoctorSidebar activePage="my-duty" />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-black text-slate-900">My Attendance, Leave &amp; Activity</h1>
            <p className="text-xs font-semibold text-slate-500">
              {doctorEmp.name} • {doctorEmp.branch}
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab("attendance")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                activeTab === "attendance" ? "bg-[#0284c7] text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Attendance</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("daily_work")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                activeTab === "daily_work" ? "bg-[#0284c7] text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Briefcase className="w-3.5 h-3.5" />
              <span>Daily Activity</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("leaves")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                activeTab === "leaves" ? "bg-[#0284c7] text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Apply Leave</span>
            </button>
          </div>
        </header>

        <main className="p-4 md:p-6 max-w-4xl w-full mx-auto">
          {loading ? (
            <div className="p-12 text-center text-xs font-bold text-slate-400">Loading doctor duty profile...</div>
          ) : activeTab === "attendance" ? (
            <StaffAttendancePunchCard
              staff={doctorEmp}
              todayRecord={todayAttendance}
              onPunchSuccess={(rec) => setTodayAttendance(rec)}
            />
          ) : activeTab === "daily_work" ? (
            <StaffDailyWorkSubmission
              staff={doctorEmp}
              existingSubmission={todayWorkReport}
              onWorkSubmitted={(rep) => setTodayWorkReport(rep)}
            />
          ) : (
            <StaffLeaveRequestSection
              staff={doctorEmp}
              leavesList={leavesList}
              onLeaveSubmitted={(lv) => setLeavesList((prev) => [lv, ...prev])}
            />
          )}
        </main>
      </div>
    </div>
  );
}
