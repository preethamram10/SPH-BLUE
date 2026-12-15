import { NextRequest, NextResponse } from "next/server";
import { staffAttendanceService } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const days = Math.max(1, parseInt(searchParams.get("days") || "7", 10) || 7);
    const branch = searchParams.get("branch") || undefined;
    const approvalFilter = (searchParams.get("approvalFilter") || "ALL").toUpperCase() as
      | "ALL"
      | "PENDING"
      | "APPROVED";

    const [allForWindow, records] = await Promise.all([
      staffAttendanceService.getLatePunchRecords({ days, branch, approvalFilter: "ALL" }),
      staffAttendanceService.getLatePunchRecords({ days, branch, approvalFilter }),
    ]);

    return NextResponse.json({
      success: true,
      records,
      counts: {
        all: allForWindow.length,
        pending: allForWindow.filter((r) => !r.lateApproved).length,
        approved: allForWindow.filter((r) => Boolean(r.lateApproved)).length,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load late punch records" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const id = String(body?.id || "").trim();
    const approve = body?.approve !== false;
    const approvedBy = String(body?.approvedBy || "HR / Admin").trim();
    const reason = body?.reason ? String(body.reason).trim() : undefined;

    if (!id) {
      return NextResponse.json({ success: false, error: "Attendance record id is required" }, { status: 400 });
    }

    const updated = await staffAttendanceService.approveLatePunch(id, {
      approve,
      approvedBy,
      reason,
    });

    if (!updated) {
      return NextResponse.json({ success: false, error: "Attendance record not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      record: updated,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to update late punch approval" },
      { status: 500 }
    );
  }
}
