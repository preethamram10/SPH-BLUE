import { NextRequest, NextResponse } from "next/server";
import { patientService, appointmentService, normalizeDateStr, registrationSequenceService } from "@spiritualhomeo/database";

/** Returns YYYY-MM-DD in IST (Asia/Kolkata) for a given Date */
function toDateStr(d: Date): string {
  const ist = new Date(d.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

/** Converts a patient's createdAt timestamp into an IST YYYY-MM-DD date string */
function createdAtISTDateStr(createdAt?: string): string {
  if (!createdAt) return "";
  const parsed = new Date(createdAt);
  if (!isNaN(parsed.getTime())) return toDateStr(parsed);
  return normalizeDateStr(createdAt.slice(0, 10));
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const regId = searchParams.get("regId");
    const query = searchParams.get("query");
    const search = (searchParams.get("search") || "").trim();
    const rawBranch = (searchParams.get("branch") || "").trim();
    const branch =
      !rawBranch ||
      rawBranch.toUpperCase() === "ALL" ||
      rawBranch === "All Branches" ||
      rawBranch === "Spiritual Homeopathy Clinic"
        ? undefined
        : rawBranch;
    const strictBranch = searchParams.get("strictBranch") === "true";
    const session = searchParams.get("session") || "ALL"; // TODAY | YESTERDAY | ALL
    const sortBy = (searchParams.get("sortBy") || "").trim().toLowerCase(); // newest | oldest | az
    const page = parseInt(searchParams.get("page") || "1", 10);
    const pageSize = parseInt(searchParams.get("pageSize") || "25", 10);

    // Lookup by Registration ID (Exact)
    if (regId) {
      const patient = await patientService.getByRegId(regId);
      if (patient) {
        const srcInfo = patientService.resolveNextAppointmentSourceForProfile(patient.regId, patient);
        return NextResponse.json({
          success: true,
          patient: {
            ...patient,
            preserveOriginalSource: srcInfo.preserveOriginalSource,
            nextAppointmentSource: srcInfo.nextAppointmentSource,
          },
        });
      }
      return NextResponse.json({ success: true, patient });
    }

    // Autocomplete quick search (returns suggestions array capped at 15 items)
    if (query) {
      const suggestions = await patientService.searchPatients(query, branch, 15);
      return NextResponse.json({ success: true, suggestions });
    }

    // Fast session counts summary for the tabs (TODAY, YESTERDAY, ALL) in a single ultra-fast call
    if (searchParams.get("summary") === "true") {
      const [branchPatients, globalPatients, branchAppts] = await Promise.all([
        patientService.getAllPatients(branch),
        patientService.getAllPatients(undefined),
        appointmentService.getAppointments(branch, undefined, undefined, false, false),
      ]);
      const now = new Date();
      const todayStr = toDateStr(now);
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      const yesterdayStr = toDateStr(yesterday);

      const anyApptRegs = new Set<string>();
      const todayRegs = new Set<string>();
      const yesterdayRegs = new Set<string>();

      for (const a of branchAppts) {
        const key = (a.registrationId || "").trim().toUpperCase();
        if (!key) continue;
        anyApptRegs.add(key);
        const apptDate = normalizeDateStr(a.appointmentDate);
        if (apptDate === todayStr) todayRegs.add(key);
        if (apptDate === yesterdayStr) yesterdayRegs.add(key);
      }

      const isTodayPatient = (p: any) => {
        const key = (p.regId || "").trim().toUpperCase();
        if (todayRegs.has(key)) return true;
        // Only fall back to registration date if the patient has no appointments (e.g. future bookings wait for their booked date)
        if (!anyApptRegs.has(key)) {
          return createdAtISTDateStr(p.createdAt) === todayStr;
        }
        return false;
      };
      const isYesterdayPatient = (p: any) => {
        const key = (p.regId || "").trim().toUpperCase();
        if (yesterdayRegs.has(key)) return true;
        if (!anyApptRegs.has(key)) {
          return createdAtISTDateStr(p.createdAt) === yesterdayStr;
        }
        return false;
      };

      const todayCount = branchPatients.filter(isTodayPatient).length;
      const yesterdayCount = branchPatients.filter(isYesterdayPatient).length;
      const allCount = strictBranch ? branchPatients.length : globalPatients.length;

      return NextResponse.json({
        success: true,
        counts: {
          TODAY: todayCount,
          YESTERDAY: yesterdayCount,
          ALL: allCount,
        },
      });
    }

    // List patients: TODAY & YESTERDAY stay scoped to the selected branch; ALL respects branch when strictBranch=true
    let all: any[] = [];
    if (search) {
      all = await patientService.searchPatients(search, strictBranch || session !== "ALL" ? branch : undefined, 200);
    } else if (session === "ALL") {
      all = await patientService.getAllPatients(strictBranch ? branch : undefined);
    } else {
      all = await patientService.getAllPatients(branch);
    }

    // Session filter: for TODAY / YESTERDAY (only if not actively searching for a specific patient)
    if (!search && (session === "TODAY" || session === "YESTERDAY")) {
      const now = new Date();
      let targetDate: Date;
      if (session === "TODAY") {
        targetDate = now;
      } else {
        targetDate = new Date(now);
        targetDate.setDate(now.getDate() - 1);
      }
      const targetDateStr = toDateStr(targetDate);

      // Get all branch appointments (undecorated, fast) so future-booked patients only appear on their booked date
      const branchAppts = await appointmentService.getAppointments(branch, undefined, undefined, false, false);
      const anyApptRegs = new Set<string>();
      const regIdsWithAppt = new Set<string>();
      for (const a of branchAppts) {
        const key = (a.registrationId || "").trim().toUpperCase();
        if (!key) continue;
        anyApptRegs.add(key);
        if (normalizeDateStr(a.appointmentDate) === targetDateStr) {
          regIdsWithAppt.add(key);
        }
      }

      // Keep patients who have an appointment on targetDateStr, or unscheduled walk-ins created on targetDateStr
      all = all.filter((p) => {
        const key = (p.regId || "").trim().toUpperCase();
        if (regIdsWithAppt.has(key)) return true;
        if (!anyApptRegs.has(key)) {
          return createdAtISTDateStr(p.createdAt) === targetDateStr;
        }
        return false;
      });
    }

    // Optional sorting before pagination
    if (sortBy === "az") {
      all = [...all].sort((a, b) =>
        String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" })
      );
    } else if (sortBy === "oldest") {
      all = [...all].sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
    } else if (sortBy === "newest") {
      all = [...all].sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    }

    // Total count before pagination
    const totalCount = all.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const start = (page - 1) * pageSize;
    const pagedRaw = all.slice(start, start + pageSize);

    // If only requesting count (pageSize === 1) or empty page, return fast without heavy enrichment
    if (pageSize === 1 || pagedRaw.length === 0) {
      return NextResponse.json({
        success: true,
        patients: [],
        totalCount,
        totalPages,
        currentPage: page,
        pageSize,
      });
    }
    // High-performance targeted enrichment ONLY for the current page items
    // Use decorate = false so appointmentService does NOT decorate all 15,000 database appointments
    const pageRegIds = new Set(pagedRaw.map((p) => (p.regId || "").trim().toUpperCase()).filter(Boolean));
    const allAppts = await appointmentService.getAppointments(undefined, undefined, undefined, false, false);
    const apptsByRegId = new Map<string, any[]>();
    allAppts.forEach((a) => {
      if (a.isDeleted) return;
      const key = (a.registrationId || "").trim().toUpperCase();
      if (!key || !pageRegIds.has(key)) return;
      if (!apptsByRegId.has(key)) apptsByRegId.set(key, []);
      apptsByRegId.get(key)!.push(a);
    });

    const paged = pagedRaw.map((p) => {
      const pAppts = apptsByRegId.get((p.regId || "").trim().toUpperCase()) || [];
      const totalVisits = pAppts.length;
      const sorted = [...pAppts].sort((a, b) =>
        (b.appointmentDate || "").localeCompare(a.appointmentDate || "")
      );
      const latest = sorted[0];
      return {
        ...p,
        totalVisits,
        appointmentCount: totalVisits,
        source: (() => {
          const patSrc = String((p as any).source || (p as any).marketingSource || "").trim();
          if ((p as any).sourceLockedForStaff && patSrc) return patSrc;
          const isDefaultWalkIn =
            !patSrc || ["walk-in", "walk-in direct", "old patient"].includes(patSrc.toLowerCase());
          const optedFromAppts = sorted
            .map((a) => String(a.marketingSource || "").trim())
            .find((s) => s && !["walk-in", "walk-in direct", "old patient"].includes(s.toLowerCase()));
          if (isDefaultWalkIn && optedFromAppts) return optedFromAppts;
          return patSrc || latest?.marketingSource || "Walk-in";
        })(),
        subject:
          (p as any).subject ||
          (p as any).diseases ||
          latest?.diseases ||
          latest?.diagnosisNotes ||
          "",
        lastVisitDate: normalizeDateStr(
          latest?.appointmentDate || p.createdAt?.slice(0, 10) || ""
        ),
        lastDoctorName: latest?.doctorName || "",
      };
    });

    return NextResponse.json({
      success: true,
      patients: paged,
      totalCount,
      totalPages,
      currentPage: page,
      pageSize,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to query patients" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { regId, name, phone, email, diseases, branch } = body;

    if (!name || !phone) {
      return NextResponse.json(
        { success: false, error: "Missing required fields (name, phone)" },
        { status: 400 }
      );
    }

    const finalRegId = regId && regId.trim()
      ? regId.trim().toUpperCase()
      : await registrationSequenceService.getNextRegistrationId(branch || "KPB");

    const saved = await patientService.upsertPatient({
      regId: finalRegId,
      name,
      phone,
      email,
      diseases,
      branch: branch || "Clinic Branch",
    });

    return NextResponse.json({ success: true, patient: saved });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to save patient" },
      { status: 500 }
    );
  }
}

