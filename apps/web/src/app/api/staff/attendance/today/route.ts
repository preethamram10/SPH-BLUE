import { NextResponse } from "next/server";
import { staffAttendanceService, employeeService, staffLeaveService } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const staffId = searchParams.get("staffId");
    const date = searchParams.get("date") || undefined;

    if (!staffId) {
      return NextResponse.json({ error: "staffId is required" }, { status: 400 });
    }

    const [record, allEmployees, approvedLeaveToday] = await Promise.all([
      staffAttendanceService.getTodayRecord(staffId, date),
      employeeService.getAllEmployees().catch(() => []),
      staffLeaveService.hasApprovedLeaveOnDate(staffId, date).catch(() => null),
    ]);

    const cleanTarget = staffId.replace(/\D/g, "").slice(-10);
    const emp = allEmployees.find(
      (e: any) =>
        e.id === staffId ||
        (cleanTarget.length >= 10 && String(e.phone || "").replace(/\D/g, "").slice(-10) === cleanTarget)
    );

    const employeeShift = emp
      ? {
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
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to fetch attendance" }, { status: 500 });
  }
}

