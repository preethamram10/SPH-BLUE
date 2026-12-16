import { NextResponse } from "next/server";
import {
  branchService,
  appointmentService,
  staffAttendanceService,
  staffLeaveService,
  employeeService,
  formatToIST12Hour,
} from "@spiritualhomeo/database";

export interface BranchFollowUpPatientItem {
  id: string;
  patientName: string;
  phone: string;
  registrationId: string;
  token: string;
  doctorName: string;
  followUpDate?: string;
}

export interface BranchStat {
  id: string;
  name: string;
  shortName: string;
  phone: string;
  address: string;
  timings: string;
  status: string;
  todayPatients: number;
  todayRevenue: number;
  presentStaff: number;
  leaveStaff: number;
  totalStaff: number;
  optedFollowUp: number;
  notOptedFollowUp: number;
  optedFollowUpList: BranchFollowUpPatientItem[];
  notOptedFollowUpList: BranchFollowUpPatientItem[];
}

export interface TodayAttendanceItem {
  id: string;
  staffId: string;
  staffName: string;
  role: string;
  branch: string;
  reportTime?: string;
  shiftType?: string;
  shiftHours?: number | string;
  dailyHours?: number | string;
  shift1Start?: string;
  shift1End?: string;
  shift1PunchInTime?: string | null;
  shift1PunchOutTime?: string | null;
  shift1PunchInPhoto?: string;
  shift1PunchInLocation?: string;
  shift1PunchOutPhoto?: string;
  shift1PunchOutLocation?: string;
  shift2Start?: string;
  shift2End?: string;
  shift2PunchInTime?: string | null;
  shift2PunchOutTime?: string | null;
  shift2PunchInPhoto?: string;
  shift2PunchInLocation?: string;
  shift2PunchOutPhoto?: string;
  shift2PunchOutLocation?: string;
  punches?: Array<any>;
  punchInTime: string | null;
  punchOutTime: string | null;
  punchInPhoto?: string;
  punchOutPhoto?: string;
  punchInLocation?: string;
  punchOutLocation?: string;
  workingHours: string;
  status: "Present" | "Late" | "Half Day" | "Absent" | "On Leave" | "In Clinic";
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    const todayStr = searchParams.get("date") || `${y}-${m}-${d}`;

    // Parallel fetch from services (use decorate = false for stats to save CPU/RAM)
    const [branches, allAppointments, employees, attendanceRecords, allLeaves] =
      await Promise.all([
        branchService.getAllBranches(),
        appointmentService.getAppointments(undefined, undefined, undefined, false, false),
        employeeService.getAllEmployees(),
        staffAttendanceService.getAllRecords(undefined, todayStr),
        staffLeaveService.getAllLeaves(),
      ]);

    // Active branches
    const activeBranches = branches.filter((b) => b.isActive !== false);

    // Helper: clean branch name for matching (e.g. "Spiritual Homeopathy - KPHB Branch" -> "kphb")
    const cleanBranch = (name: string) => {
      return (name || "")
        .toLowerCase()
        .replace(/spiritual\s*homeopathy/gi, "")
        .replace(/branch/gi, "")
        .replace(/-/g, "")
        .trim();
    };

    const normalizeDateToYYYYMMDD = (dt?: string | null): string => {
      if (!dt) return "";
      const trimmed = dt.trim();
      if (trimmed.includes("T")) return trimmed.split("T")[0];
      const clean = trimmed.replace(/\//g, "-");
      const parts = clean.split("-");
      if (parts.length === 3 && parts[0].length === 4) {
        return `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
      }
      if (parts.length === 3 && parts[2].length === 4) {
        return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
      }
      return clean;
    };

    // Pre-filter today's actual appointments (for Today Patients & Follow-up Opted/Not Opted, matching Reception)
    const todayAppointments = allAppointments.filter((a) => {
      if (a.isDeleted || a.status === "CANCELLED" || (a as any).isHistorical) return false;
      const aDate = normalizeDateToYYYYMMDD(a.appointmentDate || a.createdAt);
      return aDate === todayStr;
    });

    // Pre-filter revenue appointments (includes today's appointments + Pay Later / pending fees collected today)
    const todayRevenueAppointments = allAppointments.filter((a) => {
      if (a.isDeleted || a.status === "CANCELLED" || (a as any).isHistorical) return false;
      const aDate = normalizeDateToYYYYMMDD(a.appointmentDate || a.createdAt);
      const aPaidDate = a.paidAt ? normalizeDateToYYYYMMDD(a.paidAt) : "";
      return aDate === todayStr || aPaidDate === todayStr;
    });

    // Calculate Branch Stats
    const branchStats: BranchStat[] = activeBranches.map((branch) => {
      const bKey = cleanBranch(branch.name);

      // Appointments today for this branch from the pre-filtered todayAppointments pool
      const branchApptsToday = todayAppointments.filter((a) => {
        const aBranchKey = cleanBranch(a.branch || "");
        return !bKey || aBranchKey.includes(bKey) || bKey.includes(aBranchKey);
      });

      const branchRevenueApptsToday = todayRevenueAppointments.filter((a) => {
        const aBranchKey = cleanBranch(a.branch || "");
        return !bKey || aBranchKey.includes(bKey) || bKey.includes(aBranchKey);
      });

      const todayPatients = branchApptsToday.length;

      // Revenue today for this branch (excluding historical / uploaded records)
      const todayRevenue = branchRevenueApptsToday.reduce((sum, a) => {
        if ((a as any).isHistorical) return sum;
        const src = (a.marketingSource || "").toLowerCase();
        const notes = ((a.diagnosisNotes || "") + " " + (a.notes || "")).toLowerCase();
        if (
          src.includes("historical") ||
          src.includes("old record") ||
          src.includes("old entry") ||
          src.includes("uploaded") ||
          notes.includes("historical prescription") ||
          notes.includes("historical entry") ||
          notes.includes("uploaded prescription")
        ) {
          return sum;
        }

        const isPaid =
          a.isFeeCollected ||
          Boolean(a.paidAt) ||
          Boolean(a.invoiceId) ||
          (typeof a.totalPaid === "number" && a.totalPaid > 0) ||
          (typeof a.totalAmountDue === "number" && a.totalAmountDue > 0);
        if (!isPaid) return sum;

        let total = 0;
        if (typeof a.totalPaid === "number" && a.totalPaid > 0) {
          total = a.totalPaid;
        } else if (typeof a.totalAmountDue === "number" && a.totalAmountDue > 0) {
          total = a.totalAmountDue;
        } else {
          const cFee = Number(a.consultationFee) || 0;
          const mFee = Number(a.medicineFee) || 0;
          const dFee = Number(a.dietPlanFee) || 0;
          total = cFee + mFee + dFee;
        }
        return sum + Math.max(0, total);
      }, 0);

      // Staff assigned to this branch
      const branchStaff = employees.filter((e) => {
        if (e.category === "DOCTOR") return false; // Doctors are multi-branch or head
        const eBranch = cleanBranch(e.branchName || "");
        return eBranch.includes(bKey) || bKey.includes(eBranch);
      });

      // Present staff today in this branch
      const presentStaffCount = attendanceRecords.filter((att) => {
        const attBranch = cleanBranch(att.branch || "");
        return (
          (attBranch.includes(bKey) || bKey.includes(attBranch)) &&
          att.punchInTime &&
          att.status !== "Absent"
        );
      }).length;

      // Leaves today in this branch (only Approved leaves where staff has not punched in today)
      const presentStaffIdsInBranch = new Set(
        attendanceRecords
          .filter((att) => {
            const attBranch = cleanBranch(att.branch || "");
            return (
              (attBranch.includes(bKey) || bKey.includes(attBranch)) &&
              att.punchInTime &&
              att.status !== "Absent"
            );
          })
          .map((att) => String(att.staffId || ""))
      );
      const leaveStaffCount = allLeaves.filter((l) => {
        const lBranch = cleanBranch(l.branch || "");
        const matchesBranch = lBranch.includes(bKey) || bKey.includes(lBranch);
        const isOnLeaveToday =
          l.fromDate <= todayStr && (!l.toDate || l.toDate >= todayStr);
        const isApproved = String(l.status || "").toLowerCase() === "approved";
        const punchedInToday = presentStaffIdsInBranch.has(String(l.staffId || ""));
        return matchesBranch && isOnLeaveToday && isApproved && !punchedInToday;
      }).length;

      const shortName =
        branch.name
          .replace(/Spiritual Homeopathy/gi, "")
          .replace(/Branch/gi, "")
          .replace(/Clinic/gi, "")
          .replace(/-/g, "")
          .trim() || branch.name;

      const optedFollowUpList: BranchFollowUpPatientItem[] = [];
      const notOptedFollowUpList: BranchFollowUpPatientItem[] = [];

      for (const a of branchApptsToday) {
        if ((a as any).isHistorical) continue;
        const fuRaw = String(a.followUpDate || "").trim();
        const fuParts = fuRaw.split(/[-/]/);
        const fuYmd =
          fuParts.length === 3
            ? fuParts[0].length === 4
              ? `${fuParts[0]}-${fuParts[1].padStart(2, "0")}-${fuParts[2].padStart(2, "0")}`
              : `${fuParts[2]}-${fuParts[1].padStart(2, "0")}-${fuParts[0].padStart(2, "0")}`
            : "";
        const apptParts = String(a.appointmentDate || todayStr || "").trim().split(/[-/]/);
        const apptYmd =
          apptParts.length === 3
            ? apptParts[0].length === 4
              ? `${apptParts[0]}-${apptParts[1].padStart(2, "0")}-${apptParts[2].padStart(2, "0")}`
              : `${apptParts[2]}-${apptParts[1].padStart(2, "0")}-${apptParts[0].padStart(2, "0")}`
            : todayStr;
        const isActiveInDur = Boolean((a as any).inheritedFollowUp && fuYmd && apptYmd && fuYmd > apptYmd);
        if (isActiveInDur) continue;

        const interval = String(a.followUpInterval || "").trim().toLowerCase();
        const hasValidFollowUpDate =
          !(a as any).inheritedFollowUp &&
          Boolean(a.followUpDate && a.followUpDate.trim().length > 0) &&
          interval !== "no follow-up" &&
          interval !== "none" &&
          interval !== "no_followup";
        const isOpted =
          !(a as any).inheritedFollowUp &&
          (Boolean((a as any).isFollowUpBooked) ||
            Boolean((a as any).followUpOpted === true) ||
            hasValidFollowUpDate);

        const item: BranchFollowUpPatientItem = {
          id: a.id,
          patientName: a.patientName || "Patient",
          phone: (a.phone || "").replace(/\D/g, "").slice(-10),
          registrationId: a.registrationId || "SPH-GEN",
          token: String(a.token || ""),
          doctorName: a.doctorName || "Doctor",
          followUpDate: a.followUpDate || "",
        };

        if (isOpted) {
          optedFollowUpList.push(item);
        } else {
          notOptedFollowUpList.push(item);
        }
      }

      return {
        id: branch.id,
        name: branch.name,
        shortName,
        phone: branch.phone,
        address: branch.address,
        timings: branch.timings || "9:00 AM - 8:30 PM",
        status: branch.isActive !== false ? "Active" : "Inactive",
        todayPatients,
        todayRevenue,
        presentStaff: presentStaffCount,
        leaveStaff: leaveStaffCount,
        totalStaff: branchStaff.length,
        optedFollowUp: optedFollowUpList.length,
        notOptedFollowUp: notOptedFollowUpList.length,
        optedFollowUpList,
        notOptedFollowUpList,
      };
    });

    // Summary aggregates
    const totalTodayPatients = branchStats.reduce((s, b) => s + b.todayPatients, 0);
    const totalTodayRevenue = branchStats.reduce((s, b) => s + b.todayRevenue, 0);
    const presentStaffIdsToday = new Set(
      attendanceRecords
        .filter((a) => a.punchInTime && a.status !== "Absent")
        .map((a) => String(a.staffId || ""))
    );
    const totalPresentStaff = attendanceRecords.filter(
      (a) => a.punchInTime && a.status !== "Absent"
    ).length;
    const totalLeaveStaff = allLeaves.filter(
      (l) =>
        l.fromDate <= todayStr &&
        (!l.toDate || l.toDate >= todayStr) &&
        String(l.status || "").toLowerCase() === "approved" &&
        !presentStaffIdsToday.has(String(l.staffId || ""))
    ).length;

    // Today's All Branches Staff Punch In & Out Records
    const attendanceItems: TodayAttendanceItem[] = [];

    // Map existing attendance punch records
    attendanceRecords.forEach((att) => {
      const emp = employees.find((e) => e.id === att.staffId || e.name === att.staffName);
      if (emp?.category === "TELECALLER") return;
      let role = emp ? emp.category : "Staff";
      if (role === "STAFF") role = "Staff Member";
      if (role === "DOCTOR") role = "Doctor";

      let statusDisplay: TodayAttendanceItem["status"] = att.status || "Present";
      if (att.punchInTime && !att.punchOutTime) {
        statusDisplay = "In Clinic";
      }

      const repTime = formatToIST12Hour(att.reportTime || att.shiftStartTime || emp?.shiftStartTime || "09:00 AM");
      attendanceItems.push({
        id: att.id || `ATT-${att.staffId}`,
        staffId: att.staffId,
        staffName: att.staffName,
        role,
        branch: att.branch || emp?.branchName || "KPHB Branch",
        reportTime: repTime,
        shiftType: att.shiftType || emp?.shiftType || "SINGLE_STRICT",
        shiftHours: att.shiftHours || emp?.shiftHours,
        dailyHours: att.dailyHours || emp?.dailyHours,
        shift1Start: att.shift1Start || (emp?.shift1Start ? formatToIST12Hour(emp.shift1Start) : repTime),
        shift1End: att.shift1End || (emp?.shift1End ? formatToIST12Hour(emp.shift1End) : undefined),
        shift1PunchInTime: att.shift1PunchInTime ? formatToIST12Hour(att.shift1PunchInTime) : (att.punchInTime ? formatToIST12Hour(att.punchInTime) : null),
        shift1PunchOutTime: att.shift1PunchOutTime ? formatToIST12Hour(att.shift1PunchOutTime) : null,
        shift1PunchInPhoto: att.shift1PunchInPhoto || (att.punches?.find((p: any) => p.shift === "shift1" && p.type === "in")?.photo) || att.punchInPhoto,
        shift1PunchInLocation: att.shift1PunchInLocation || (att.punches?.find((p: any) => p.shift === "shift1" && p.type === "in")?.location) || att.punchInLocation,
        shift1PunchOutPhoto: att.shift1PunchOutPhoto || (att.punches?.find((p: any) => p.shift === "shift1" && p.type === "out")?.photo),
        shift1PunchOutLocation: att.shift1PunchOutLocation || (att.punches?.find((p: any) => p.shift === "shift1" && p.type === "out")?.location),
        shift2Start: att.shift2Start || (emp?.shift2Start ? formatToIST12Hour(emp.shift2Start) : undefined),
        shift2End: att.shift2End || (emp?.shift2End ? formatToIST12Hour(emp.shift2End) : undefined),
        shift2PunchInTime: att.shift2PunchInTime ? formatToIST12Hour(att.shift2PunchInTime) : null,
        shift2PunchOutTime: att.shift2PunchOutTime ? formatToIST12Hour(att.shift2PunchOutTime) : null,
        shift2PunchInPhoto: att.shift2PunchInPhoto || (att.punches?.find((p: any) => p.shift === "shift2" && p.type === "in")?.photo),
        shift2PunchInLocation: att.shift2PunchInLocation || (att.punches?.find((p: any) => p.shift === "shift2" && p.type === "in")?.location),
        shift2PunchOutPhoto: att.shift2PunchOutPhoto || (att.punches?.find((p: any) => p.shift === "shift2" && p.type === "out")?.photo),
        shift2PunchOutLocation: att.shift2PunchOutLocation || (att.punches?.find((p: any) => p.shift === "shift2" && p.type === "out")?.location),
        punchInTime: att.punchInTime ? formatToIST12Hour(att.punchInTime) : null,
        punchOutTime: att.punchOutTime ? formatToIST12Hour(att.punchOutTime) : null,
        punchInPhoto: att.punchInPhoto,
        punchOutPhoto: att.punchOutPhoto,
        workingHours: att.workingHours || (att.punchInTime && !att.punchOutTime ? "In Clinic" : "-"),
        status: statusDisplay,
        punchInLocation: att.punchInLocation || "Clinic Biometric",
        punchOutLocation: att.punchOutLocation,
        punches: att.punches || [],
      });
    });

    // Check staff on leave who didn't punch in
    allLeaves.forEach((l) => {
      const isOnLeaveToday =
        l.fromDate <= todayStr && (!l.toDate || l.toDate >= todayStr);
      if (isOnLeaveToday && l.status !== "Rejected") {
        const alreadyListed = attendanceItems.some((item) => item.staffId === l.staffId);
        if (!alreadyListed) {
          const emp = employees.find((e) => e.id === l.staffId || e.name === l.staffName);
          const repTime = formatToIST12Hour(emp?.shiftStartTime || "09:00 AM");
          attendanceItems.push({
            id: `LEAVE-${l.id || l.staffId}`,
            staffId: l.staffId,
            staffName: l.staffName,
            role: emp?.category || "Staff Member",
            branch: l.branch || emp?.branchName || "KPHB Branch",
            reportTime: repTime,
            punchInTime: null,
            punchOutTime: null,
            workingHours: "-",
            status: "On Leave",
            punchInLocation: `Approved Leave (${l.leaveType})`,
          });
        }
      }
    });

    // Add any staff members who haven't punched in yet today
    employees.forEach((emp) => {
      if (emp.category === "TELECALLER") return; // Telecallers do not use Punch In / Daily Attendance
      if (emp.category === "DOCTOR" && emp.doctorCategory === "HEAD") return; // Skip Head doctors from strict attendance
      const alreadyListed = attendanceItems.some(
        (item) => item.staffId === emp.id || item.staffName === emp.name
      );
      if (!alreadyListed) {
        const repTime = formatToIST12Hour(emp.shiftStartTime || "09:00 AM");
        attendanceItems.push({
          id: `PENDING-${emp.id}`,
          staffId: emp.id,
          staffName: emp.name,
          role: emp.category === "DOCTOR" ? "Doctor" : emp.category === "HR" ? "HR Staff" : "Staff Member",
          branch: emp.branchName || "KPHB Branch",
          reportTime: repTime,
          punchInTime: null,
          punchOutTime: null,
          workingHours: "-",
          status: "Absent",
          punchInLocation: "Not Punched In Yet",
        });
      }
    });

    return NextResponse.json({
      success: true,
      todayStr,
      summary: {
        totalBranches: activeBranches.length,
        totalTodayPatients,
        totalTodayRevenue,
        totalPresentStaff,
        totalLeaveStaff,
        totalDoctors: employees.filter((e) => e.category === "DOCTOR").length,
      },
      branchStats,
      todayAttendance: attendanceItems,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load dashboard stats" },
      { status: 500 }
    );
  }
}
