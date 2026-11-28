import { NextRequest, NextResponse } from "next/server";
import { doctorScheduleService, employeeService } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

function formatTime12(hhmm: string): string {
  if (!hhmm || !hhmm.includes(":")) return hhmm;
  const [hStr, mStr] = hhmm.split(":");
  const h = parseInt(hStr, 10);
  if (isNaN(h)) return hhmm;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${mStr} ${suffix}`;
}

function formatSlot(slot: any): string {
  if (!slot) return "";
  if (slot.startHour && slot.endHour) {
    const sHr = String(slot.startHour).padStart(2, "0");
    const sMin = String(slot.startMin || "00").padStart(2, "0");
    const eHr = String(slot.endHour).padStart(2, "0");
    const eMin = String(slot.endMin || "00").padStart(2, "0");
    return `${sHr}:${sMin} ${slot.startAmPm || "AM"} to ${eHr}:${eMin} ${slot.endAmPm || "PM"}`;
  }
  if (slot.displayText) {
    return String(slot.displayText).replace(/\s*-\s*/g, " to ");
  }
  const start = slot.start || slot.startTime || "";
  const end = slot.end || slot.endTime || "";
  if (start && end) {
    return `${formatTime12(start)} to ${formatTime12(end)}`;
  }
  return "";
}

export async function GET() {
  try {
    const [schedules, allDoctors] = await Promise.all([
      doctorScheduleService.getAllSchedules(),
      employeeService.getAllEmployees("DOCTOR"),
    ]);

    const scheduleById = new Map<string, any>();
    const scheduleByName = new Map<string, any>();
    for (const s of schedules) {
      if (s.doctorId) scheduleById.set(String(s.doctorId), s);
      if (s.doctorName) {
        scheduleByName.set(String(s.doctorName).trim().toLowerCase(), s);
      }
    }

    const seenIds = new Set<string>();
    const doctors: any[] = [];

    const mapBranchSchedules = (rawSchedules: any[]) =>
      (rawSchedules || []).map((bs: any) => {
        const dayEntries = Object.values(bs.days || {}) as any[];
        const availableDays = dayEntries
          .filter((d) => d && d.isAvailable && Array.isArray(d.slots) && d.slots.length > 0)
          .map((d) => ({
            day: d.day,
            slots: d.slots.map(formatSlot).filter(Boolean),
          }))
          .filter((d) => d.slots.length > 0);

        return {
          branchName: bs.branchName || bs.branch || "Clinic Branch",
          availableDays,
        };
      });

    for (const doc of allDoctors as any[]) {
      if (doc.isDeleted || doc.status === "INACTIVE") continue;
      const id = String(doc.id);
      seenIds.add(id);

      const matchedSchedule =
        scheduleById.get(id) ||
        scheduleByName.get(String(doc.name || "").trim().toLowerCase());

      const branchSchedules = matchedSchedule
        ? mapBranchSchedules(matchedSchedule.branchSchedules)
        : [];

      doctors.push({
        id,
        name: doc.name || "Doctor",
        qualification: doc.qualification || "BHMS, MD (Homeo)",
        specialty:
          matchedSchedule?.specialty ||
          doc.specialization ||
          doc.designation ||
          "Homeopathic Physician",
        experience: doc.experience || "10+ Years",
        rating: "4.8 (120)",
        photoUrl: doc.photoUrl || "",
        branch: doc.branch || branchSchedules[0]?.branchName || "Spiritual Homeopathy",
        hasActiveSchedule: branchSchedules.some((b: any) => b.availableDays.length > 0),
        branchSchedules,
      });
    }

    // Include any scheduled doctors not already in allDoctors
    for (const s of schedules) {
      const id = String(s.doctorId || s.id);
      if (seenIds.has(id)) continue;
      const branchSchedules = mapBranchSchedules(s.branchSchedules);
      doctors.push({
        id,
        name: s.doctorName || "Doctor",
        qualification: "BHMS, MD (Homeo)",
        specialty: s.specialty || "Homeopathic Physician",
        experience: "10+ Years",
        rating: "4.8 (120)",
        photoUrl: "",
        branch: branchSchedules[0]?.branchName || "Spiritual Homeopathy",
        hasActiveSchedule: branchSchedules.some((b: any) => b.availableDays.length > 0),
        branchSchedules,
      });
    }

    return NextResponse.json({ success: true, doctors });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load doctors" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, photoUrl } = body;
    if (!id) {
      return NextResponse.json({ success: false, error: "Doctor ID is required" }, { status: 400 });
    }
    const updated = await employeeService.updateEmployee(String(id), {
      photoUrl: String(photoUrl || "").trim(),
    });
    if (!updated) {
      return NextResponse.json({ success: false, error: "Doctor not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, doctor: updated });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update doctor photo" },
      { status: 500 }
    );
  }
}
