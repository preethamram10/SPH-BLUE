import { NextRequest, NextResponse } from "next/server";
import { doctorNoShowService, doctorScheduleService, employeeService } from "@spiritualhomeo/database";
import { sendFcmNotification } from "@/lib/fcm";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const branch = searchParams.get("branch") || undefined;
    const date = searchParams.get("date") || undefined;

    const noShows = await doctorNoShowService.getAllNoShows(branch, date);

    const isSpecificBranch = branch && branch.toUpperCase() !== "ALL" && branch.toLowerCase() !== "all branches";

    // If branch is provided and specific, fetch doctors configured specifically for this branch
    let doctors: any[] = [];
    if (isSpecificBranch) {
      doctors = await doctorNoShowService.getDoctorsAvailableForBranch(branch);
      // Fallback: If no doctors are mapped yet in master doctor timings, load all doctor employees
      if (doctors.length === 0) {
        const allDocEmployees = await employeeService.getAllEmployees("DOCTOR");
        doctors = allDocEmployees.map((e) => ({
          doctorId: e.id,
          doctorName: e.name,
          phone: e.phone,
          scheduledDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
          scheduleSummary: "All Days (General Timings)",
          days: {},
        }));
      }
    } else {
      const allDocEmployees = await employeeService.getAllEmployees("DOCTOR");
      doctors = allDocEmployees.map((e) => ({
        doctorId: e.id,
        doctorName: e.name,
        phone: e.phone,
        scheduledDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
        scheduleSummary: "All Branches",
        days: {},
      }));
    }

    // Enrich each no-show with the doctor's next availability in this branch
    let enrichedNoShows = noShows;
    if (noShows.length > 0 && isSpecificBranch && date) {
      const allBranchNoShows = await doctorNoShowService.getAllNoShows(branch);
      const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

      const toYmd = (raw: string) => {
        const s = String(raw || "").trim().slice(0, 10);
        if (/^\d{2}[/-]\d{2}[/-]\d{4}$/.test(s)) {
          const [dd, mm, yyyy] = s.split(/[/-]/);
          return `${yyyy}-${mm}-${dd}`;
        }
        return s;
      };
      const toDmy = (ymd: string) => {
        const [yyyy, mm, dd] = ymd.split("-");
        return yyyy && mm && dd ? `${dd}/${mm}/${yyyy}` : ymd;
      };
      const parseClockMin = (t: string): number => {
        const m = String(t || "").trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
        if (!m) return -1;
        let h = parseInt(m[1], 10);
        const min = parseInt(m[2], 10);
        const ap = (m[3] || "").toUpperCase();
        if (ap === "PM" && h < 12) h += 12;
        if (ap === "AM" && h === 12) h = 0;
        return h * 60 + min;
      };
      const parseRange = (r: string): { start: number; end: number } | null => {
        const parts = String(r || "").split(/\s*-\s*/);
        if (parts.length < 2) return null;
        const start = parseClockMin(parts[0]);
        const end = parseClockMin(parts[1]);
        if (start < 0 || end < 0) return null;
        return { start, end };
      };

      const baseYmd = toYmd(date);

      enrichedNoShows = noShows.map((ns: any) => {
        const docSched = doctors.find(
          (d) =>
            d.doctorId === ns.doctorId ||
            String(d.doctorName || "").trim().toLowerCase() === String(ns.doctorName || "").trim().toLowerCase()
        );
        const daysMap: Record<string, { isAvailable: boolean; slots: string[] }> = docSched?.days || {};
        const hasConfiguredDays = Object.keys(daysMap).length > 0;

        let nextAvailability: {
          date: string;
          rawDate: string;
          day: string;
          time: string;
          isSameDay: boolean;
          label: string;
        } | null = null;

        // 1. Check later session on the SAME day if HALF_DAY or SPECIFIC_TIME
        if (ns.type !== "FULL_DAY" && baseYmd) {
          const baseDt = new Date(`${baseYmd}T00:00:00`);
          if (!isNaN(baseDt.getTime())) {
            const todayAbbr = dayNames[baseDt.getDay()];
            const todayInfo = daysMap[todayAbbr];
            const todaySlots = hasConfiguredDays
              ? todayInfo?.isAvailable
                ? todayInfo.slots || []
                : []
              : ["10:00 AM - 01:00 PM", "05:00 PM - 09:00 PM"];

            const laterSlots = todaySlots.filter((slotStr) => {
              const rng = parseRange(slotStr);
              if (!rng) return false;
              if (ns.type === "HALF_DAY") {
                return ns.halfDayType === "FIRST_HALF" ? rng.end > 840 : rng.start < 840;
              }
              if (ns.type === "SPECIFIC_TIME" && ns.endTime) {
                const nsEnd = parseClockMin(ns.endTime);
                return nsEnd >= 0 ? rng.end > nsEnd : false;
              }
              return false;
            });

            if (laterSlots.length > 0) {
              const dmy = toDmy(baseYmd);
              const timeStr = laterSlots.join(", ");
              nextAvailability = {
                date: dmy,
                rawDate: baseYmd,
                day: todayAbbr,
                time: timeStr,
                isSameDay: true,
                label: `Today (${dmy}) • ${timeStr}`,
              };
            }
          }
        }

        // 2. Otherwise scan up to 21 upcoming days for next available day in this branch
        if (!nextAvailability && baseYmd) {
          const baseDt = new Date(`${baseYmd}T00:00:00`);
          if (!isNaN(baseDt.getTime())) {
            for (let offset = 1; offset <= 21; offset++) {
              const cand = new Date(baseDt);
              cand.setDate(baseDt.getDate() + offset);
              const y = cand.getFullYear();
              const m = String(cand.getMonth() + 1).padStart(2, "0");
              const d = String(cand.getDate()).padStart(2, "0");
              const candYmd = `${y}-${m}-${d}`;
              const candAbbr = dayNames[cand.getDay()];

              let candSlots: string[] = [];
              if (hasConfiguredDays) {
                const info = daysMap[candAbbr];
                if (!info?.isAvailable || !info.slots?.length) continue;
                candSlots = info.slots;
              } else {
                if (candAbbr === "Sun") continue;
                candSlots = ["10:00 AM - 01:00 PM", "05:00 PM - 09:00 PM"];
              }

              // Skip if doctor also has a no-show on this candidate date
              const candNs = allBranchNoShows.find(
                (other: any) =>
                  toYmd(other.date) === candYmd &&
                  (other.doctorId === ns.doctorId ||
                    String(other.doctorName || "").trim().toLowerCase() === String(ns.doctorName || "").trim().toLowerCase())
              );
              if (candNs) {
                if (candNs.type === "FULL_DAY") continue;
                if (candNs.type === "HALF_DAY") {
                  candSlots = candSlots.filter((s) => {
                    const rng = parseRange(s);
                    if (!rng) return true;
                    return candNs.halfDayType === "FIRST_HALF" ? rng.end > 840 : rng.start < 840;
                  });
                } else if (candNs.type === "SPECIFIC_TIME" && candNs.startTime && candNs.endTime) {
                  const sMin = parseClockMin(candNs.startTime);
                  const eMin = parseClockMin(candNs.endTime);
                  candSlots = candSlots.filter((s) => {
                    const rng = parseRange(s);
                    if (!rng || sMin < 0 || eMin < 0) return true;
                    return !(rng.start >= sMin && rng.end <= eMin);
                  });
                }
                if (candSlots.length === 0) continue;
              }

              const dmy = toDmy(candYmd);
              const timeStr = candSlots.join(", ");
              nextAvailability = {
                date: dmy,
                rawDate: candYmd,
                day: candAbbr,
                time: timeStr,
                isSameDay: false,
                label: `${candAbbr}, ${dmy} (${timeStr})`,
              };
              break;
            }
          }
        }

        return {
          ...ns,
          nextAvailability,
        };
      });
    }

    return NextResponse.json({
      success: true,
      noShows: enrichedNoShows,
      doctors,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch doctor no-shows" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      doctorId,
      doctorName,
      branch,
      type,
      startDate,
      endDate,
      halfDayType,
      startTime,
      endTime,
      reason,
    } = body;

    if (!doctorId || !doctorName || !branch || !type || !startDate) {
      return NextResponse.json(
        { success: false, error: "Missing required fields (doctorId, doctorName, branch, type, startDate)" },
        { status: 400 }
      );
    }

    const record = await doctorNoShowService.addNoShow({
      doctorId,
      doctorName,
      branch,
      type,
      startDate,
      endDate: endDate || startDate,
      halfDayType: type === "HALF_DAY" ? halfDayType || "FIRST_HALF" : undefined,
      startTime: type === "SPECIFIC_TIME" ? startTime : undefined,
      endTime: type === "SPECIFIC_TIME" ? endTime : undefined,
      reason: reason || "",
    });

    sendFcmNotification({
      title: "Doctor No-Show Marked",
      body: `Dr. ${doctorName} (${branch}) marked ${type} no-show for ${startDate}`,
      roles: ["RECEPTION", "HR", "ADMIN"],
      branch,
      includeAllBranchesForRoles: ["HR", "ADMIN"],
      data: { type: "DOCTOR_NO_SHOW", doctorId: String(doctorId), branch: String(branch) },
    }).catch(() => {});

    return NextResponse.json({ success: true, record });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to save doctor no-show record" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Record ID is required" },
        { status: 400 }
      );
    }

    await doctorNoShowService.deleteNoShow(id);
    return NextResponse.json({ success: true, message: "Doctor no-show removed" });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to delete doctor no-show" },
      { status: 500 }
    );
  }
}

