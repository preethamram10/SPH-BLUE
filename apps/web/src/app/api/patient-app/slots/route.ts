import { NextRequest, NextResponse } from "next/server";
import { appointmentService, doctorScheduleService } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SLOT_CAPACITY = 3;

function normalizeBranch(name: string): string {
  return String(name || "").toLowerCase().replace(/\s*branch$/i, "").trim();
}

function toMinutes(hourStr: string, minStr: string, amPm: string): number {
  let h = parseInt(hourStr, 10);
  const m = parseInt(minStr || "0", 10);
  if (isNaN(h) || isNaN(m)) return -1;
  const period = String(amPm || "AM").toUpperCase();
  if (period === "PM" && h < 12) h += 12;
  if (period === "AM" && h === 12) h = 0;
  return h * 60 + m;
}

function minutesTo12Hour(totalMins: number): string {
  const h24 = Math.floor(totalMins / 60) % 24;
  const m = totalMins % 60;
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${period}`;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const branch = searchParams.get("branch") || "";
    const date = searchParams.get("date") || "";
    const doctorId = searchParams.get("doctorId") || "";
    const mode = searchParams.get("mode") || "In-Clinic";

    if (!date || !doctorId) {
      return NextResponse.json({ success: true, slots: [] });
    }

    const [y, m, d] = date.split("-").map(Number);
    if (!y || !m || !d) {
      return NextResponse.json({ success: true, slots: [] });
    }
    const dayShort = DAY_NAMES[new Date(y, m - 1, d).getDay()];

    const schedules = await doctorScheduleService.getAllSchedules();
    const docSchedule = schedules.find(
      (s: any) => String(s.doctorId) === doctorId || String(s.id) === doctorId
    );

    if (!docSchedule) {
      return NextResponse.json({ success: true, slots: [] });
    }

    const isOnline = mode.trim().toLowerCase() === "online";
    const targetBranch = normalizeBranch(branch);

    const matchingBranches = isOnline
      ? docSchedule.branchSchedules || []
      : (docSchedule.branchSchedules || []).filter(
          (bs: any) => normalizeBranch(bs.branchName) === targetBranch
        );

    const slotSet = new Set<string>();
    for (const bs of matchingBranches) {
      const dayEntry = bs.days?.[dayShort];
      if (!dayEntry || !dayEntry.isAvailable || !Array.isArray(dayEntry.slots)) continue;

      for (const range of dayEntry.slots) {
        if (!range.startHour || !range.endHour) continue;
        const startMins = toMinutes(range.startHour, range.startMin, range.startAmPm);
        const endMins = toMinutes(range.endHour, range.endMin, range.endAmPm);
        if (startMins < 0 || endMins <= startMins) continue;

        for (let t = startMins; t < endMins; t += 15) {
          slotSet.add(minutesTo12Hour(t));
        }
      }
    }

    const slotLabels = Array.from(slotSet);
    if (slotLabels.length === 0) {
      return NextResponse.json({ success: true, slots: [] });
    }

    const appointments = await appointmentService.getAppointments(
      isOnline ? undefined : branch,
      date,
      doctorId
    );

    const countMap = new Map<string, number>();
    for (const a of appointments) {
      if (
        a.status === "CANCELLED" ||
        a.isDeleted ||
        a.consultationMode?.trim().toLowerCase() === "online"
      ) {
        continue;
      }
      const key = String(a.timeSlot || "").trim().toUpperCase();
      countMap.set(key, (countMap.get(key) || 0) + 1);
    }

    const slots = slotLabels.map((label) => {
      const bookedCount = countMap.get(label.toUpperCase()) || 0;
      const remaining = Math.max(0, SLOT_CAPACITY - bookedCount);
      return {
        time: label,
        bookedCount,
        capacity: SLOT_CAPACITY,
        remaining,
        isFull: !isOnline && bookedCount >= SLOT_CAPACITY,
      };
    });

    return NextResponse.json({ success: true, slots });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load 15-min slots" },
      { status: 500 }
    );
  }
}
