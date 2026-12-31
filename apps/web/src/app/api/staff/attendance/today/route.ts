import { NextResponse } from "next/server";
import { staffAttendanceService, employeeService, staffLeaveService, branchHolidayService } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const staffId = searchParams.get("staffId");
    const date = searchParams.get("date") || undefined;

    if (!staffId) {
      return NextResponse.json({ error: "staffId is required" }, { status: 400 });
    }

    const branchParam = searchParams.get("branch") || "";

    const [record, allEmployees, approvedLeaveToday, approvedPermissionToday] = await Promise.all([
      staffAttendanceService.getTodayRecord(staffId, date),
      employeeService.getAllEmployees().catch(() => []),
      staffLeaveService.hasApprovedLeaveOnDate(staffId, date).catch(() => null),
      staffLeaveService.getApprovedPermissionOnDate(staffId, date).catch(() => null),
    ]);

    const cleanTarget = staffId.replace(/\D/g, "").slice(-10);
    const emp = allEmployees.find(
      (e: any) =>
        e.id === staffId ||
        (cleanTarget.length >= 10 && String(e.phone || "").replace(/\D/g, "").slice(-10) === cleanTarget)
    );

    const resolvedBranch = String((emp as any)?.branch || branchParam || "KPHB Branch").trim();
    const holidayCheck = await branchHolidayService
      .isBranchHoliday(resolvedBranch, date, staffId)
      .catch(() => ({ isHoliday: false, reason: undefined }));

    const employeeShift = emp
      ? {
          salary: Number((emp as any).salary) || 0,
          shiftType: (emp as any).shiftType || "SINGLE_STRICT",
          shiftHours: (emp as any).shiftHours || "",
          shiftStartTime: (emp as any).shiftStartTime || "",
          shiftEndTime: (emp as any).shiftEndTime || "",
          shift1Start: (emp as any).shift1Start || "",
          shift1End: (emp as any).shift1End || "",
          shift2Start: (emp as any).shift2Start || "",
          shift2End: (emp as any).shift2End || "",
        }
      : null;

    return NextResponse.json({
      success: true,
      record,
      employeeShift,
      isOnApprovedLeaveToday: Boolean(approvedLeaveToday),
      approvedLeaveToday,
      approvedPermissionToday,
      isBranchHoliday: Boolean(holidayCheck.isHoliday),
      branchHolidayReason: holidayCheck.reason || null,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to fetch attendance" }, { status: 500 });
  }
}

