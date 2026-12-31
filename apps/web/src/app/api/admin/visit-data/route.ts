import { NextRequest, NextResponse } from "next/server";
import {
  patientService,
  appointmentService,
  branchService,
  matchBranch,
  normalizeDateStr,
} from "@spiritualhomeo/database";
import { requireRoleSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

function toDDMMYYYY(ymd: string): string {
  const m = (ymd || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ymd || "";
}

export async function GET(req: NextRequest) {
  const auth = requireRoleSession(req, ["ADMIN", "HR"]);
  if (auth.error) return auth.error;

  try {
    const { searchParams } = new URL(req.url);
    const branch = (searchParams.get("branch") || "ALL").trim();
    const month = (searchParams.get("month") || "").trim(); // YYYY-MM or empty/ALL
    const search = (searchParams.get("search") || "").trim().toLowerCase();
    const exportAll = searchParams.get("exportAll") === "true";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize") || "25", 10) || 25));

    const [allPatients, allAppts, branchesList] = await Promise.all([
      patientService.getAllPatients(undefined),
      appointmentService.getAppointments(undefined, undefined, undefined, false, false),
      branchService.getAllBranches(),
    ]);

    // Build map of unique profiles keyed by normalized regId (fallback to id)
    type ProfileVisitRow = {
      id: string;
      regId: string;
      name: string;
      phone: string;
      branch: string;
      lastVisitYMD: string;
      lastVisitDate: string;
      totalVisits: number;
      lastDoctorName: string;
    };

    const todayYMD = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const profileMap = new Map<string, ProfileVisitRow>();

    for (const p of allPatients) {
      if ((p as any).isDeleted) continue;
      const regKey = (p.regId || "").trim().toUpperCase() || String(p.id || "");
      if (!regKey) continue;
      const createdYMD = normalizeDateStr(String(p.createdAt || "").slice(0, 10));
      const rawPatLastYMD = normalizeDateStr(String((p as any).lastVisitDate || ""));
      const patLastYMD = rawPatLastYMD && rawPatLastYMD <= todayYMD ? rawPatLastYMD : "";
      const initialYMD =
        patLastYMD && (!createdYMD || patLastYMD >= createdYMD) ? patLastYMD : createdYMD;

      profileMap.set(regKey, {
        id: String(p.id || regKey),
        regId: p.regId || regKey,
        name: p.name || "Unknown",
        phone: p.phone || "",
        branch: p.branch || "",
        lastVisitYMD: initialYMD || "",
        lastVisitDate: toDDMMYYYY(initialYMD || ""),
        totalVisits: 0,
        lastDoctorName: "",
      });
    }

    // Track ONLY completed/paid visits (exclude upcoming/scheduled/cancelled/no-show)
    for (const a of allAppts) {
      const upperStatus = String(a.status || "").toUpperCase();
      if (a.isDeleted || upperStatus === "CANCELLED" || upperStatus === "NO_SHOW") continue;
      const isCompletedVisit =
        Boolean(a.isFeeCollected) ||
        Boolean(a.paidAt) ||
        upperStatus === "COMPLETED" ||
        Boolean((a as any).isOldEntry) ||
        Boolean((a as any).isHistorical);
      if (!isCompletedVisit) continue;

      const regKey = (a.registrationId || "").trim().toUpperCase();
      if (!regKey) continue;

      const visitYMD = normalizeDateStr(a.appointmentDate || String(a.createdAt || "").slice(0, 10));
      if (!visitYMD || visitYMD > todayYMD) continue;
      const existing = profileMap.get(regKey);

      if (!existing) {
        profileMap.set(regKey, {
          id: String(a.id || regKey),
          regId: a.registrationId || regKey,
          name: a.patientName || "Unknown",
          phone: a.phone || "",
          branch: a.branch || "",
          lastVisitYMD: visitYMD || "",
          lastVisitDate: toDDMMYYYY(visitYMD || ""),
          totalVisits: 1,
          lastDoctorName: a.doctorName || "",
        });
      } else {
        existing.totalVisits += 1;
        if (visitYMD && (!existing.lastVisitYMD || visitYMD >= existing.lastVisitYMD)) {
          existing.lastVisitYMD = visitYMD;
          existing.lastVisitDate = toDDMMYYYY(visitYMD);
          if (a.doctorName) existing.lastDoctorName = a.doctorName;
          if (a.branch) existing.branch = a.branch;
        }
      }
    }

    let rows = Array.from(profileMap.values());

    // Branch filter
    if (branch && branch.toUpperCase() !== "ALL" && branch !== "All Branches") {
      rows = rows.filter((r) => matchBranch(r.branch, branch));
    }

    // Calendar Month-Year filter (based strictly on each profile's LAST visit date)
    if (month && month.toUpperCase() !== "ALL" && /^\d{4}-\d{2}$/.test(month)) {
      rows = rows.filter((r) => r.lastVisitYMD.startsWith(month));
    }

    // Search filter (name, regId, or mobile)
    if (search) {
      const searchDigits = search.replace(/\D/g, "");
      rows = rows.filter((r) => {
        const nameMatch = r.name.toLowerCase().includes(search);
        const regMatch = r.regId.toLowerCase().includes(search);
        const phoneMatch =
          r.phone.toLowerCase().includes(search) ||
          (searchDigits.length >= 3 && r.phone.replace(/\D/g, "").includes(searchDigits));
        return nameMatch || regMatch || phoneMatch;
      });
    }

    // Sort newest lastVisit first, then name A-Z
    rows.sort((a, b) => {
      const cmp = (b.lastVisitYMD || "").localeCompare(a.lastVisitYMD || "");
      if (cmp !== 0) return cmp;
      return a.name.localeCompare(b.name);
    });

    const totalCount = rows.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    const paginated = exportAll ? rows : rows.slice(start, start + pageSize);

    return NextResponse.json({
      success: true,
      records: paginated,
      totalCount,
      totalPages,
      currentPage: safePage,
      pageSize,
      branches: branchesList.map((b: any) => b.name).filter(Boolean),
    });
  } catch (error: any) {
    console.error("Admin visit-data error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load visit data" },
      { status: 500 }
    );
  }
}
