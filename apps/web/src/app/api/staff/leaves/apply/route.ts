import { NextResponse } from "next/server";
import { staffLeaveService } from "@spiritualhomeo/database";

function toLeaveYMD(dStr: string): string {
  const s = String(dStr || "").trim().split("T")[0].replace(/\//g, "-");
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return "";
}

function getTodayISTYMD(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      staffId,
      staffName,
      branch,
      leaveType,
      permissionFromTime,
      permissionToTime,
      halfDaySlot,
      fromDate,
      toDate,
      joiningDate,
      reason,
    } = body;

    if (!staffId || !leaveType || !fromDate || !toDate || !reason) {
      return NextResponse.json({ error: "Missing required leave fields" }, { status: 400 });
    }

    const fromYMD = toLeaveYMD(fromDate);
    const toYMD = toLeaveYMD(toDate);
    const todayYMD = getTodayISTYMD();
    if (!fromYMD || !toYMD) {
      return NextResponse.json({ error: "Invalid leave date format" }, { status: 400 });
    }
    if (fromYMD < todayYMD || toYMD < todayYMD) {
      return NextResponse.json(
        { error: "Past dates cannot be selected for leave or permission requests." },
        { status: 400 }
      );
    }
    if (toYMD < fromYMD) {
      return NextResponse.json({ error: "End date cannot be earlier than start date." }, { status: 400 });
    }

    const saved = await staffLeaveService.applyLeave({
      staffId,
      staffName: staffName || "Staff Member",
      branch: branch || "KPHB Branch",
      leaveType,
      permissionFromTime: permissionFromTime || undefined,
      permissionToTime: permissionToTime || undefined,
      halfDaySlot: halfDaySlot || undefined,
      fromDate,
      toDate,
      joiningDate: joiningDate || toDate,
      reason,
      status: "Pending",
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json(saved);
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to submit leave" }, { status: 500 });
  }
}

