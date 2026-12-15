import { NextRequest, NextResponse } from "next/server";
import {
  appointmentService,
  branchService,
  doctorNoShowService,
  doctorScheduleService,
  employeeService,
  temporarySlotsService,
  websiteEnquiryService,
} from "@spiritualhomeo/database";
import { sendFcmNotification } from "@/lib/fcm";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SLOT_CAPACITY = 3;

function normalizeBranch(name: string): string {
  return String(name || "")
    .toLowerCase()
    .replace(/spiritual\s*homeopathy/gi, "")
    .replace(/\s*branch$/i, "")
    .replace(/-/g, "")
    .trim();
}

function toYmd(raw: string): string {
  const s = String(raw || "").trim().split("T")[0].replace(/\//g, "-");
  const p = s.split("-");
  if (p.length === 3 && p[2].length === 4) {
    return `${p[2]}-${p[1].padStart(2, "0")}-${p[0].padStart(2, "0")}`;
  }
  if (p.length === 3 && p[0].length === 4) {
    return `${p[0]}-${p[1].padStart(2, "0")}-${p[2].padStart(2, "0")}`;
  }
  return s;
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

function parse12hToMinutes(label: string): number {
  const m = String(label || "").trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return -1;
  return toMinutes(m[1], m[2], m[3] || "AM");
}

function isDoctorNoShowForSlot(noShow: any, slotMins: number): boolean {
  if (!noShow) return false;
  if (noShow.isFullDay || noShow.type === "FULL_DAY" || (!noShow.startTime && !noShow.endTime)) {
    return true;
  }
  const s = parse12hToMinutes(noShow.startTime);
  const e = parse12hToMinutes(noShow.endTime);
  if (s >= 0 && e > s) {
    return slotMins >= s && slotMins < e;
  }
  return false;
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const action = searchParams.get("action") || "meta";
    const branch = (searchParams.get("branch") || "").trim();
    const dateRaw = (searchParams.get("date") || "").trim();
    const doctorId = (searchParams.get("doctorId") || "").trim();
    const mode = (searchParams.get("mode") || "In-Clinic").trim();
    const dateYmd = toYmd(dateRaw);

    if (action === "slots") {
      if (!dateYmd || !doctorId) {
        return NextResponse.json({ success: true, slots: [] }, { headers: CORS_HEADERS });
      }
      const [y, m, d] = dateYmd.split("-").map(Number);
      if (!y || !m || !d) {
        return NextResponse.json({ success: true, slots: [] }, { headers: CORS_HEADERS });
      }
      const dayShort = DAY_NAMES[new Date(y, m - 1, d).getDay()];
      const isOnline = mode.toLowerCase() === "online";
      const targetBranch = normalizeBranch(branch);

      const [schedules, noShows, tempSlots, appointments] = await Promise.all([
        doctorScheduleService.getAllSchedules(),
        doctorNoShowService.getAllNoShows(isOnline ? undefined : branch, dateYmd).catch(() => []),
        temporarySlotsService.getTemporarySlots(branch || "", doctorId, dateYmd).catch(() => []),
        appointmentService.getAppointments(isOnline ? undefined : branch, dateYmd, doctorId, false, false),
      ]);

      const docSchedule = schedules.find(
        (s: any) => String(s.doctorId) === doctorId || String(s.id) === doctorId
      );

      const docNoShows = (noShows || []).filter(
        (ns: any) =>
          String(ns.doctorId || "") === doctorId ||
          (docSchedule?.doctorName &&
            String(ns.doctorName || "").toLowerCase().trim() ===
              String(docSchedule.doctorName).toLowerCase().trim())
      );

      // If full-day no-show for this branch & date, return empty with noShow flag
      const fullDayNoShow = docNoShows.find(
        (ns: any) =>
          (isOnline || !branch || normalizeBranch(ns.branch) === targetBranch) &&
          (ns.isFullDay || ns.type === "FULL_DAY" || (!ns.startTime && !ns.endTime))
      );
      if (fullDayNoShow) {
        return NextResponse.json(
          {
            success: true,
            slots: [],
            doctorUnavailableReason: fullDayNoShow.reason || "Doctor is unavailable on this date",
          },
          { headers: CORS_HEADERS }
        );
      }

      const slotSet = new Set<string>();
      if (docSchedule) {
        const matchingBranches = isOnline
          ? docSchedule.branchSchedules || []
          : (docSchedule.branchSchedules || []).filter(
              (bs: any) => !targetBranch || normalizeBranch(bs.branchName) === targetBranch
            );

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
      }

      // Include any active temporary slots added by Admin/Reception for this doctor & date
      for (const ts of tempSlots || []) {
        if (ts?.time) slotSet.add(ts.time);
      }

      const countMap = new Map<string, number>();
      for (const a of appointments) {
        if (
          a.status === "CANCELLED" ||
          a.isDeleted ||
          a.consultationMode?.trim().toLowerCase() === "online"
        ) {
          continue;
        }
        const slot = (a.timeSlot || "").trim();
        if (slot) countMap.set(slot, (countMap.get(slot) || 0) + 1);
      }

      // Filter out past slots if dateYmd is today (IST)
      const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
      const todayIst = `${nowIst.getUTCFullYear()}-${String(nowIst.getUTCMonth() + 1).padStart(2, "0")}-${String(nowIst.getUTCDate()).padStart(2, "0")}`;
      const nowMinsIst = nowIst.getUTCHours() * 60 + nowIst.getUTCMinutes();

      const slots = Array.from(slotSet)
        .sort((a, b) => parse12hToMinutes(a) - parse12hToMinutes(b))
        .filter((time) => {
          const mins = parse12hToMinutes(time);
          if (dateYmd === todayIst && mins <= nowMinsIst) return false;
          const blockedByNoShow = docNoShows.some((ns: any) => isDoctorNoShowForSlot(ns, mins));
          return !blockedByNoShow;
        })
        .map((time) => {
          const bookedCount = countMap.get(time) || 0;
          const available = isOnline ? true : bookedCount < SLOT_CAPACITY;
          return {
            time,
            bookedCount,
            capacity: isOnline ? 99 : SLOT_CAPACITY,
            available,
          };
        });

      return NextResponse.json({ success: true, slots }, { headers: CORS_HEADERS });
    }

    // Default: action=meta -> branches + available doctors (filtered by branch, date, mode & no-show)
    const [branches, schedules, employees, noShows] = await Promise.all([
      branchService.getAllBranches(),
      doctorScheduleService.getAllSchedules(),
      employeeService.getAllEmployees("DOCTOR"),
      dateYmd ? doctorNoShowService.getAllNoShows(branch || undefined, dateYmd).catch(() => []) : Promise.resolve([]),
    ]);

    const activeBranches = branches
      .filter((b) => b.isActive !== false)
      .map((b) => ({ id: b.id, name: b.name, city: b.city || "" }));

    const targetBranch = normalizeBranch(branch);
    const isOnline = mode.toLowerCase() === "online";
    let dayShort = "";
    if (dateYmd) {
      const [y, m, d] = dateYmd.split("-").map(Number);
      if (y && m && d) dayShort = DAY_NAMES[new Date(y, m - 1, d).getDay()];
    }

    const scheduleByDocId = new Map<string, any>();
    for (const s of schedules) {
      if (s.doctorId) scheduleByDocId.set(String(s.doctorId), s);
    }

    const doctorsList = employees
      .filter((emp: any) => !emp.accessRevoked)
      .map((emp: any) => {
        const sched = scheduleByDocId.get(String(emp.id));
        const branchSchedules: any[] = sched?.branchSchedules || [];

        const branchMatch =
          !targetBranch ||
          isOnline ||
          branchSchedules.some((bs: any) => normalizeBranch(bs.branchName) === targetBranch);

        let availableOnDay = true;
        if (dayShort && sched) {
          const relevantBs = isOnline
            ? branchSchedules
            : branchSchedules.filter((bs: any) => !targetBranch || normalizeBranch(bs.branchName) === targetBranch);
          availableOnDay = relevantBs.some(
            (bs: any) => bs.days?.[dayShort]?.isAvailable && Array.isArray(bs.days[dayShort]?.slots) && bs.days[dayShort].slots.length > 0
          );
        }

        const fullDayNoShow = (noShows || []).find(
          (ns: any) =>
            (String(ns.doctorId || "") === String(emp.id) ||
              String(ns.doctorName || "").toLowerCase().trim() === String(emp.name || "").toLowerCase().trim()) &&
            (isOnline || !targetBranch || normalizeBranch(ns.branch) === targetBranch) &&
            (ns.isFullDay || ns.type === "FULL_DAY" || (!ns.startTime && !ns.endTime))
        );

        return {
          id: emp.id,
          name: emp.name,
          branchMatch,
          availableOnDay,
          isNoShow: Boolean(fullDayNoShow),
          noShowReason: fullDayNoShow?.reason || "",
        };
      })
      .filter((d) => d.branchMatch && d.availableOnDay && !d.isNoShow);

    return NextResponse.json(
      {
        success: true,
        branches: activeBranches,
        doctors: doctorsList,
      },
      { headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load booking options" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const patientName = String(body?.patientName || body?.name || "").trim();
    const phone = String(body?.phone || body?.phoneNumber || "").trim();
    const branch = String(body?.branch || "").trim();
    const appointmentDate = String(body?.appointmentDate || body?.date || "").trim();
    const timeSlot = String(body?.timeSlot || body?.selectedTimeSlot || "").trim();
    const doctorId = String(body?.doctorId || "").trim();
    const doctorName = String(body?.doctorName || "").trim();
    const consultationMode = String(body?.consultationMode || "In-Clinic").trim();
    const diseases = String(body?.diseases || body?.concern || "").trim();
    const notes = String(body?.notes || "").trim();

    if (!patientName || !phone || !branch || !appointmentDate) {
      return NextResponse.json(
        { success: false, error: "Name, mobile number, branch, and appointment date are required." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const cleanDigits = phone.replace(/\D/g, "");
    if (cleanDigits.length < 10) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid 10-digit mobile number." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    // Save Website Enquiry ONLY (No SPH ID generated, no direct clinic appointment created)
    const enquiry = await websiteEnquiryService.create({
      patientName,
      phone: cleanDigits.slice(-10),
      branch,
      doctorId: doctorId || undefined,
      doctorName: doctorName || undefined,
      appointmentDate: toYmd(appointmentDate),
      timeSlot: timeSlot || undefined,
      consultationMode,
      diseases: diseases || undefined,
      notes: notes || undefined,
      source: "Website",
    });

    // Notify that branch's Reception + HR + Admin
    await Promise.allSettled([
      sendFcmNotification({
        title: "New Website Enquiry 🌐",
        body: `${enquiry.patientName} (${enquiry.phone}) requested ${enquiry.consultationMode} on ${enquiry.appointmentDate}${enquiry.timeSlot ? ` at ${enquiry.timeSlot}` : ""} (${enquiry.branch}).`,
        roles: ["RECEPTION"],
        branch: enquiry.branch,
        includeAllBranchesForRoles: [],
        data: { type: "WEBSITE_ENQUIRY", enquiryId: enquiry.id, branch: enquiry.branch },
      }),
      sendFcmNotification({
        title: "New Website Enquiry 🌐",
        body: `${enquiry.patientName} (${enquiry.phone}) • ${enquiry.branch} • ${enquiry.appointmentDate}${enquiry.timeSlot ? ` (${enquiry.timeSlot})` : ""}`,
        roles: ["HR", "ADMIN"],
        includeAllBranchesForRoles: ["HR", "ADMIN"],
        data: { type: "WEBSITE_ENQUIRY", enquiryId: enquiry.id, branch: enquiry.branch },
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        enquiry,
        message: "Thank you! Your appointment request has been received. Our clinic reception will confirm shortly.",
      },
      { headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to submit website enquiry" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
