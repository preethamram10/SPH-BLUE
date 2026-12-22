import { NextRequest, NextResponse } from "next/server";
import { branchHolidayService } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const branch = req.nextUrl.searchParams.get("branch") || "";
    const date = req.nextUrl.searchParams.get("date") || undefined;
    const config = await branchHolidayService.getConfig();
    const holidayStatus = branch
      ? await branchHolidayService.isBranchHoliday(branch, date)
      : null;

    return NextResponse.json({
      success: true,
      config,
      holidayStatus,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load branch holidays" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "toggle_date_holiday") {
      const branch = String(body.branch || "").trim();
      const date = String(body.date || "").trim();
      if (!branch || !date) {
        return NextResponse.json(
          { success: false, error: "Branch and date are required." },
          { status: 400 }
        );
      }
      const config = await branchHolidayService.setDateHoliday({
        branch,
        date,
        isHoliday: Boolean(body.isHoliday),
        reason: typeof body.reason === "string" ? body.reason : undefined,
        markedBy: typeof body.markedBy === "string" ? body.markedBy : "Admin",
      });
      return NextResponse.json({ success: true, config });
    }

    if (action === "set_weekly_holidays") {
      const branch = String(body.branch || "").trim();
      const weekdays = Array.isArray(body.weekdays)
        ? body.weekdays.map((n: any) => Number(n)).filter((n: number) => Number.isInteger(n) && n >= 0 && n <= 6)
        : [];
      if (!branch) {
        return NextResponse.json(
          { success: false, error: "Branch is required." },
          { status: 400 }
        );
      }
      const config = await branchHolidayService.setWeeklyHolidays(branch, weekdays);
      return NextResponse.json({ success: true, config });
    }

    return NextResponse.json({ success: false, error: "Invalid action" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to update branch holidays" },
      { status: 500 }
    );
  }
}
