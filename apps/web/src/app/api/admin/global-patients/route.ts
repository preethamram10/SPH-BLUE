import { NextRequest, NextResponse } from "next/server";
import { patientService, appointmentService, branchService, normalizeDateStr } from "@spiritualhomeo/database";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const query = (searchParams.get("search") || "").trim().toLowerCase();
    const branchFilter = (searchParams.get("branch") || "").trim();
    const doctorFilter = (searchParams.get("doctor") || "").trim();
    const sortBy = (searchParams.get("sort") || "newest").trim().toLowerCase();
    const exportAll = searchParams.get("export") === "true";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const pageSize = Math.min(500, Math.max(1, parseInt(searchParams.get("pageSize") || "25", 10)));

    // 1. Fetch real patients and appointments from database (no 300-row search cap)
    const [rawPatients, rawAppointments, rawBranches] = await Promise.all([
      patientService.getAllPatients(),
      appointmentService.getAppointments(undefined, undefined, undefined, false, false),
      branchService.getAllBranches(),
    ]);

    // Build branch names set
    const branchSet = new Set<string>();
    rawBranches.forEach((b) => {
      if (b.name) branchSet.add(b.name);
    });

    // 2. Index appointments by registrationId and phone
    const apptsByRegId = new Map<string, any[]>();
    const apptsByPhone = new Map<string, any[]>();

    rawAppointments.forEach((a) => {
      if (a.isDeleted || a.status === "CANCELLED") return;

      const reg = String(a.registrationId || "").trim().toUpperCase();
      if (reg) {
        if (!apptsByRegId.has(reg)) apptsByRegId.set(reg, []);
        apptsByRegId.get(reg)!.push(a);
      }

      const ph = String(a.phone || "").replace(/\D/g, "").slice(-10);
      if (ph) {
        if (!apptsByPhone.has(ph)) apptsByPhone.set(ph, []);
        apptsByPhone.get(ph)!.push(a);
      }
    });

    const toSortableDate = (raw?: string) => {
      const s = String(raw || "").trim().split("T")[0].replace(/\//g, "-");
      const parts = s.split("-");
      if (parts.length === 3 && parts[2].length === 4) {
        return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
      }
      return s;
    };

    const isVisitedAppt = (a: any) =>
      Boolean(a.isFeeCollected) ||
      Boolean(a.paidAt) ||
      a.status === "COMPLETED" ||
      Boolean(a.isOldEntry) ||
      Boolean(a.isHistorical);

    // 3. Aggregate unique patients map
    const patientMap = new Map<string, any>();

    // Add registered patients
    rawPatients.forEach((p) => {
      const reg = String(p.regId || "").trim().toUpperCase() || `SPH-${p.id}`;
      const phoneDigits = String(p.phone || "").replace(/\D/g, "").slice(-10);

      const matchedAppts =
        apptsByRegId.get(reg) || (phoneDigits ? apptsByPhone.get(phoneDigits) : []) || [];
      const sortedAppts = [...matchedAppts].sort((a, b) =>
        toSortableDate(b.appointmentDate).localeCompare(toSortableDate(a.appointmentDate))
      );
      const visitedAppts = sortedAppts.filter(isVisitedAppt);
      const latest = visitedAppts[0] || sortedAppts[0];

      const rawB = String(p.branch || latest?.branch || "Kphb Branch");
      const normB = rawB.toLowerCase().replace(/spiritual\s*homeopathy/gi, "").replace(/\bbranch\b/gi, "").replace(/[^a-z0-9]/g, "").trim();
      const matchedB = rawBranches.find((rb) => {
        const normRb = (rb.name || "").toLowerCase().replace(/spiritual\s*homeopathy/gi, "").replace(/\bbranch\b/gi, "").replace(/[^a-z0-9]/g, "").trim();
        return normRb === normB || (normRb.length >= 3 && normB.length >= 3 && (normRb.startsWith(normB) || normB.startsWith(normRb)));
      });
      const cleanBranch = matchedB ? matchedB.name : rawB;

      patientMap.set(reg, {
        id: String(p.id || reg),
        mrn: reg,
        name: String(p.name || latest?.patientName || "Patient"),
        phone: String(p.phone || latest?.phone || "N/A"),
        ageGender:
          (p as any).ageGender ||
          ((latest as any)?.age ? `${(latest as any).age} / ${(latest as any).gender || "General"}` : "General"),
        registeredBranch: cleanBranch,
        lastDoctor: String(latest?.doctorName || "Dr. Prashant K Vaidya"),
        totalVisits: visitedAppts.length,
        lastVisitDate: normalizeDateStr(String(latest?.appointmentDate || p.createdAt?.slice(0, 10) || "Recent")),
        condition: String(p.diseases || (p as any).subject || latest?.diseases || latest?.diagnosisNotes || "Homeopathy Care"),
        subject: String((p as any).subject || p.diseases || latest?.diseases || latest?.diagnosisNotes || "Homeopathy Care"),
        source: (() => {
          const patSrc = String((p as any).source || (p as any).marketingSource || "").trim();
          if ((p as any).sourceLockedForStaff && patSrc) return patSrc;
          const isDefaultWalkIn =
            !patSrc ||
            ["walk-in", "walk-in direct", "old patient", "uploaded prescription record"].includes(
              patSrc.toLowerCase()
            );
          const optedFromAppts = sortedAppts
            .map((a) => String(a.marketingSource || "").trim())
            .find(
              (s) =>
                s &&
                !["walk-in", "walk-in direct", "old patient", "uploaded prescription record"].includes(
                  s.toLowerCase()
                )
            );
          if (isDefaultWalkIn && optedFromAppts) return optedFromAppts;
          if (patSrc.toLowerCase() === "uploaded prescription record") return "Old Patient";
          const fallbackSrc = String(latest?.marketingSource || "Walk-in");
          return fallbackSrc.toLowerCase() === "uploaded prescription record"
            ? "Old Patient"
            : patSrc || fallbackSrc;
        })(),
        sourceLogs: (p as any).sourceLogs || [],
        sourceLockedForStaff: Boolean((p as any).sourceLockedForStaff),
        phoneLogs: (p as any).phoneLogs || [],
        email: String(p.email || latest?.email || ""),
      });
    });

    // Also include any patients from appointments that didn't have a separate patientRecord entry
    rawAppointments.forEach((a) => {
      if (a.isDeleted || a.status === "CANCELLED") return;
      const reg = String(a.registrationId || "").trim().toUpperCase();
      const phoneDigits = String(a.phone || "").replace(/\D/g, "").slice(-10);
      const key = reg || (phoneDigits ? `PH-${phoneDigits}` : String(a.id));

      if (!patientMap.has(reg) && !patientMap.has(key)) {
        const matchedAppts =
          (reg ? apptsByRegId.get(reg) : null) ||
          (phoneDigits ? apptsByPhone.get(phoneDigits) : null) || [a];
        const sortedAppts = [...matchedAppts].sort((x, y) =>
          toSortableDate(y.appointmentDate).localeCompare(toSortableDate(x.appointmentDate))
        );
        const visitedAppts = sortedAppts.filter(isVisitedAppt);
        const latest = visitedAppts[0] || sortedAppts[0] || a;

        let rawB = String(a.branch || "Kphb Branch");
        if (rawB.toLowerCase().includes("chandanagar nagar")) rawB = "Chandanagar Branch";
        let normB = rawB.toLowerCase().replace(/spiritual\s*homeopathy/gi, "").replace(/\bbranch\b/gi, "").replace(/[^a-z0-9]/g, "").trim();
        if (normB.includes("chandanagar") || normB.includes("chanda")) normB = "chandanagar";
        const matchedB = rawBranches.find((rb) => {
          let normRb = (rb.name || "").toLowerCase().replace(/spiritual\s*homeopathy/gi, "").replace(/\bbranch\b/gi, "").replace(/[^a-z0-9]/g, "").trim();
          if (normRb.includes("chandanagar") || normRb.includes("chanda")) normRb = "chandanagar";
          return normRb === normB || (normRb.length >= 3 && normB.length >= 3 && (normRb.startsWith(normB) || normB.startsWith(normRb)));
        });
        const cleanBranch = matchedB ? matchedB.name : rawB;

        patientMap.set(key, {
          id: String(a.id || key),
          mrn: reg || `SPH-${String(a.token || a.id).slice(-5).toUpperCase()}`,
          name: String(a.patientName || "Patient"),
          phone: String(a.phone || "N/A"),
          ageGender: "General",
          registeredBranch: cleanBranch,
          lastDoctor: String(latest.doctorName || "Dr. Prashant K Vaidya"),
          totalVisits: visitedAppts.length,
          lastVisitDate: normalizeDateStr(String(latest.appointmentDate || "Recent")),
          condition: String(a.diseases || a.diagnosisNotes || "General Consultation"),
          subject: String(a.diseases || a.diagnosisNotes || "General Consultation"),
          source: String(a.marketingSource || "Walk-in"),
          email: String(a.email || ""),
        });
      }
    });

    let allPatients = Array.from(patientMap.values());

    // Collect distinct doctor names before doctor filter so dropdown stays complete
    const doctorSet = new Set<string>();
    allPatients.forEach((p) => {
      const doc = String(p.lastDoctor || "").trim();
      if (doc && doc.toLowerCase() !== "n/a" && doc.toLowerCase() !== "unassigned") {
        doctorSet.add(doc);
      }
    });
    const doctorsList = ["All Doctors", ...Array.from(doctorSet).sort((a, b) => a.localeCompare(b))];

    // Apply filtering if provided in query
    if (branchFilter && branchFilter !== "All Branches") {
      let bFilter = branchFilter;
      if (bFilter.toLowerCase().includes("chandanagar nagar")) bFilter = "Chandanagar Branch";
      let normFilter = bFilter
        .toLowerCase()
        .replace(/spiritual|homeopathy|branch/gi, "")
        .replace(/[^a-z0-9]/g, "")
        .trim();
      if (normFilter.includes("chandanagar") || normFilter.includes("chanda")) normFilter = "chandanagar";

      allPatients = allPatients.filter((p) => {
        let normP = String(p.registeredBranch || "")
          .toLowerCase()
          .replace(/spiritual|homeopathy|branch/gi, "")
          .replace(/[^a-z0-9]/g, "")
          .trim();
        if (normP.includes("chandanagar") || normP.includes("chanda")) normP = "chandanagar";
        return (
          normP === normFilter ||
          String(p.registeredBranch || "").toLowerCase().includes(bFilter.toLowerCase())
        );
      });
    }

    if (doctorFilter && doctorFilter !== "All Doctors") {
      const normDocFilter = doctorFilter.toLowerCase().replace(/^dr\.?\s*/i, "").trim();
      allPatients = allPatients.filter((p) => {
        const doc = String(p.lastDoctor || "").toLowerCase().replace(/^dr\.?\s*/i, "").trim();
        return doc === normDocFilter || doc.includes(normDocFilter) || normDocFilter.includes(doc);
      });
    }

    if (query) {
      allPatients = allPatients.filter(
        (p) =>
          String(p.name).toLowerCase().includes(query) ||
          String(p.phone).includes(query) ||
          String(p.mrn).toLowerCase().includes(query) ||
          String(p.condition).toLowerCase().includes(query) ||
          String(p.lastDoctor).toLowerCase().includes(query)
      );
    }

    // Apply requested sort order
    if (sortBy === "az") {
      allPatients.sort((a, b) => String(a.name || "").trim().localeCompare(String(b.name || "").trim()));
    } else if (sortBy === "za") {
      allPatients.sort((a, b) => String(b.name || "").trim().localeCompare(String(a.name || "").trim()));
    } else if (sortBy === "oldest") {
      allPatients.sort((a, b) => toSortableDate(a.lastVisitDate).localeCompare(toSortableDate(b.lastVisitDate)));
    } else {
      allPatients.sort((a, b) => toSortableDate(b.lastVisitDate).localeCompare(toSortableDate(a.lastVisitDate)));
    }

    const branchesList = ["All Branches", ...Array.from(new Set(rawBranches.map((b) => b.name).filter(Boolean)))];

    const totalCount = allPatients.length;
    const totalPages = Math.ceil(totalCount / pageSize) || 1;
    const startIndex = (page - 1) * pageSize;
    const paginatedPatients = exportAll
      ? allPatients
      : allPatients.slice(startIndex, startIndex + pageSize);

    return NextResponse.json({
      success: true,
      patients: paginatedPatients,
      totalCount,
      totalPages,
      currentPage: page,
      pageSize,
      branches: branchesList,
      doctors: doctorsList,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load global patients" },
      { status: 500 }
    );
  }
}

