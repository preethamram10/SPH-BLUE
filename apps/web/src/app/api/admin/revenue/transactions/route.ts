import { NextRequest, NextResponse } from "next/server";
import { appointmentService, patientService, matchPatientProfile } from "@spiritualhomeo/database";

export interface TransactionRecord {
  id: string;
  patientId: string;
  patientName: string;
  phone: string;
  branchName: string;
  doctorName: string;
  paymentType?: string;
  revenueSplit: string;
  source: string;
  consultationFee: number;
  medicineFee: number;
  packageFee: number;
  dietFee: number;
  totalAmount: number;
  paymentMethod: "cash" | "upi" | "card" | "split" | "counter_upi" | "free" | "acute";
  displayPaymentMethod?: string;
  splitDetails?: { cash?: number; upi?: number; card?: number; counterUpi?: number };
  consultationMode?: "In-Clinic" | "Online" | string;
  timestamp: string; // YYYY-MM-DD
  dateTime: string;
  status: "PAID" | "PENDING" | "COMPLETED";
}

function toISTParts(date: Date): { yyyy_mm_dd: string; dd_mm_yyyy: string; timeStr: string } {
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const day = parts.find((p) => p.type === "day")?.value || "01";
  const month = parts.find((p) => p.type === "month")?.value || "01";
  const year = parts.find((p) => p.type === "year")?.value || "2026";
  const timeStr = date
    .toLocaleTimeString("en-US", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
    .toUpperCase();
  return {
    yyyy_mm_dd: `${year}-${month}-${day}`,
    dd_mm_yyyy: `${day}/${month}/${year}`,
    timeStr,
  };
}

function normalizeClockTime12h(raw?: string): string {
  if (!raw || typeof raw !== "string") return "";
  const firstPart = raw.includes("-") ? raw.split("-")[0].trim() : raw.trim();
  const m = firstPart.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!m) return "";
  let h = parseInt(m[1], 10);
  const min = m[2];
  let ampm = m[3]?.toUpperCase();
  if (!ampm) {
    ampm = h >= 12 ? "PM" : "AM";
    if (h > 12) h -= 12;
    if (h === 0) h = 12;
  }
  return `${String(h).padStart(2, "0")}:${min} ${ampm}`;
}

function isFullIsoTimestamp(val: unknown): boolean {
  if (!val || typeof val !== "string") return false;
  const s = val.trim();
  return s.includes("T") && !s.includes("T00:00:00");
}

function formatTransactionDateTime(a: any): { timestamp: string; dateTime: string } {
  // 1. Prefer actual payment timestamp (paidAt) in IST when it has a real time component
  if (isFullIsoTimestamp(a.paidAt)) {
    const pDate = new Date(a.paidAt);
    if (!isNaN(pDate.getTime())) {
      const ist = toISTParts(pDate);
      return {
        timestamp: ist.yyyy_mm_dd,
        dateTime: `${ist.dd_mm_yyyy}, ${ist.timeStr}`,
      };
    }
  }

  // 2. Determine clean date (YYYY-MM-DD for sorting/filtering, and DD/MM/YYYY for display)
  let yyyy_mm_dd = "";
  let dd_mm_yyyy = "";

  const rawDateStr = a.appointmentDate || a.paidAt || a.createdAt;
  if (rawDateStr) {
    const trimmed = String(rawDateStr).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const [y, m, d] = trimmed.split("-");
      yyyy_mm_dd = trimmed;
      dd_mm_yyyy = `${d}/${m}/${y}`;
    } else if (/^\d{2}[/-]\d{2}[/-]\d{4}$/.test(trimmed)) {
      const parts = trimmed.split(/[/-]/);
      const [d, m, y] = parts;
      yyyy_mm_dd = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
      dd_mm_yyyy = `${d.padStart(2, "0")}/${m.padStart(2, "0")}/${y}`;
    } else {
      try {
        const pDate = new Date(trimmed);
        if (!isNaN(pDate.getTime())) {
          const ist = toISTParts(pDate);
          yyyy_mm_dd = ist.yyyy_mm_dd;
          dd_mm_yyyy = ist.dd_mm_yyyy;
        }
      } catch { }
    }
  }

  if (!yyyy_mm_dd) {
    const ist = toISTParts(new Date());
    yyyy_mm_dd = ist.yyyy_mm_dd;
    dd_mm_yyyy = ist.dd_mm_yyyy;
  }

  // 3. Fallback time in IST (prefer createdAt timestamp if full ISO, else valid clock timeSlot)
  let timeStr = "";
  if (isFullIsoTimestamp(a.createdAt)) {
    try {
      const cDate = new Date(a.createdAt);
      if (!isNaN(cDate.getTime())) {
        timeStr = toISTParts(cDate).timeStr;
      }
    } catch { }
  }

  if (!timeStr) {
    timeStr = normalizeClockTime12h(a.timeSlot);
  }

  if (!timeStr) {
    timeStr = "10:00 AM";
  }

  return {
    timestamp: yyyy_mm_dd,
    dateTime: `${dd_mm_yyyy}, ${timeStr}`,
  };
}

function isHistoricalOrUploadPlaceholder(a: any): boolean {
  if (a.isHistorical) return true;
  const src = (a.marketingSource || "").toLowerCase();
  const notes = ((a.diagnosisNotes || "") + " " + (a.notes || "")).toLowerCase();
  if (
    src.includes("historical") ||
    src.includes("old record") ||
    src.includes("old entry") ||
    src.includes("uploaded") ||
    notes.includes("historical prescription") ||
    notes.includes("historical entry") ||
    notes.includes("uploaded prescription")
  ) {
    return true;
  }
  // If record has no completion/payment status and no fee declared, it's an unbilled placeholder
  const hasRealVisitOrPayment =
    a.isFeeCollected === true ||
    a.status === "COMPLETED" ||
    typeof a.totalPaid === "number" ||
    Boolean(a.invoiceId) ||
    Boolean(a.paidAt);
  const hasFeeDeclared =
    (typeof a.consultationFee === "number" && a.consultationFee > 0) ||
    (typeof a.medicineFee === "number" && a.medicineFee > 0) ||
    (typeof a.totalAmountDue === "number" && a.totalAmountDue > 0);

  if (!hasRealVisitOrPayment && !hasFeeDeclared) {
    return true;
  }
  return false;
}

function normalizeDoctorDisplayName(doc?: string): string {
  if (!doc || typeof doc !== "string") return "Dr. Prashant K Vaidya";
  const trimmed = doc.trim();
  const lower = trimmed.toLowerCase();
  if (lower.includes("vaidya") || lower.includes("prashant") || lower.includes("Prashant")) {
    return "Dr. Prashant K Vaidya";
  }
  if (lower.includes("ramakrishna") || lower.includes("chanduri")) {
    return "Dr. Ramakrishna Chanduri";
  }
  if (lower.includes("jobeadh") || lower.includes("parveej")) {
    return "Dr. Jobeadh Parveej";
  }
  if (lower.includes("padma") || lower.includes("priya")) {
    return "Dr. Padma Priya";
  }
  return trimmed;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get("startDate")?.trim();
    const endDate = searchParams.get("endDate")?.trim();
    const month = searchParams.get("month")?.trim();
    const year = searchParams.get("year")?.trim();
    const branchFilter = searchParams.get("branch")?.trim().toLowerCase();
    const limitParam = searchParams.get("limit");
    const limit = limitParam ? Math.max(1, parseInt(limitParam, 10)) : undefined;

    // Use decorate = false to bypass heavy visit history / package decoration for ledger calculation
    const [appointments, patients] = await Promise.all([
      appointmentService.getAppointments(undefined, undefined, undefined, false, false),
      patientService.getAllPatients().catch(() => []),
    ]);

    // Build chronological first-visit & Old-Entry lookup per patient profile
    const getProfileKey = (a: any) => {
      const reg = String(a.registrationId || "").trim().toUpperCase();
      if (reg && reg !== "SPH-GEN") return `REG:${reg}`;
      const ph = String(a.phone || "").replace(/\D/g, "").slice(-10);
      const nm = String(a.patientName || "").trim().toLowerCase();
      return `PH:${ph}:${nm}`;
    };
    const toSortableDate = (raw?: string) => {
      const s = String(raw || "").trim().slice(0, 10);
      if (/^\d{2}[/-]\d{2}[/-]\d{4}$/.test(s)) {
        const [dd, mm, yyyy] = s.split(/[/-]/);
        return `${yyyy}-${mm}-${dd}`;
      }
      return s;
    };

    const chronologicalAppts = [...appointments]
      .filter((a) => !a.isDeleted && a.status !== "CANCELLED")
      .sort((x, y) => {
        const dx = toSortableDate(x.appointmentDate || x.createdAt || "");
        const dy = toSortableDate(y.appointmentDate || y.createdAt || "");
        if (dx !== dy) return dx.localeCompare(dy);
        return String(x.createdAt || "").localeCompare(String(y.createdAt || ""));
      });

    const firstVisitIdByProfile = new Map<string, string>();
    const paidVisitIdsByProfile = new Map<string, string[]>();
    const firstMedOrPkgIdByProfile = new Map<string, string>();
    const firstApptSrcByProfile = new Map<string, string>();
    const apptChronIndexById = new Map<string, number>();
    const hasHistoricalByProfile = new Set<string>();
    const telecallerProfileKeys = new Set<string>();
    chronologicalAppts.forEach((ap, idx) => {
      apptChronIndexById.set(String(ap.id), idx);
      const key = getProfileKey(ap);
      const apSrc = String(ap.marketingSource || "").trim();
      if (
        apSrc &&
        !["old patient", "walk-in", "walk-in direct"].includes(apSrc.toLowerCase()) &&
        !firstApptSrcByProfile.has(key)
      ) {
        firstApptSrcByProfile.set(key, apSrc);
      }
      const apMethodUpper = String(ap.paymentMethod || (ap as any).paymentMode || "").toUpperCase();
      if (
        Boolean((ap as any).telecallerConsultationPaid) ||
        String((ap as any).bookedByRole || "").toUpperCase() === "TELECALLER" ||
        Boolean((ap as any).telecallerId) ||
        apMethodUpper.includes("TELECALLER")
      ) {
        telecallerProfileKeys.add(key);
      }
      const srcLower = String(ap.marketingSource || "").toLowerCase();
      const notesLower = String(ap.notes || "").toLowerCase();
      const isGenuineHistorical =
        Boolean((ap as any).isOldEntry) ||
        Boolean((ap as any).isHistorical) ||
        srcLower.includes("old entry") ||
        srcLower.includes("uploaded") ||
        notesLower.includes("historical prescription") ||
        notesLower.includes("historical entry") ||
        notesLower.includes("uploaded prescription");
      if (isGenuineHistorical) {
        hasHistoricalByProfile.add(key);
      }
      const isPaidAppt = Boolean(ap.isFeeCollected || ap.status === "COMPLETED" || ap.paidAt);
      if (isPaidAppt && !isHistoricalOrUploadPlaceholder(ap)) {
        if (!firstVisitIdByProfile.has(key)) {
          firstVisitIdByProfile.set(key, String(ap.id));
        }
        const list = paidVisitIdsByProfile.get(key) || [];
        list.push(String(ap.id));
        paidVisitIdsByProfile.set(key, list);
      }
      const medFee = Number((ap as any).medicineFee || 0);
      const pkgPaid = Number((ap as any).packageInstallmentPaid || 0);
      const hasMedOrPkg =
        medFee > 0 || Boolean((ap as any).hasPackage) || Boolean((ap as any).packageId) || pkgPaid > 0;
      if (isPaidAppt && hasMedOrPkg && !firstMedOrPkgIdByProfile.has(key)) {
        firstMedOrPkgIdByProfile.set(key, String(ap.id));
      }
    });

    const patByRegId = new Map<string, any>();
    const patByPhone = new Map<string, any[]>();
    for (const p of patients) {
      const reg = String((p as any).regId || (p as any).registrationId || "").trim().toUpperCase();
      if (reg && reg !== "SPH-GEN") patByRegId.set(reg, p);
      const ph = String(p.phone || "").replace(/\D/g, "").slice(-10);
      if (ph) {
        const arr = patByPhone.get(ph);
        if (arr) arr.push(p);
        else patByPhone.set(ph, [p]);
      }
    }

    // Filter appointments that have been completed or paid (including ₹0 paid / free / 100% discounted visits)
    // Exclude uploaded files & old historical placeholders
    const paidAppointments = appointments.filter((a) => {
      if (a.isDeleted || a.status === "CANCELLED") return false;

      // 1. Exclude all uploaded file placeholders & historical record entries
      if (isHistoricalOrUploadPlaceholder(a)) return false;

      // 2. Include paid, fee-collected (even ₹0), or completed consultations
      return (
        a.isFeeCollected === true ||
        Boolean(a.paidAt) ||
        Boolean(a.invoiceId) ||
        (typeof a.totalPaid === "number" && a.totalPaid >= 0) ||
        a.status === "COMPLETED"
      );
    });

    const realTransactions: TransactionRecord[] = paidAppointments.map((a) => {
      const cFee = Number(a.consultationFee) || 0;
      const mFee = Number(a.medicineFee) || 0;
      const dFee = Number(a.dietPlanFee || (a as any).dietFee) || 0;
      const oFee = Number(a.otherCharges) || 0;
      const disc = Number(a.discountApproved || a.discount) || 0;

      const isPkg = Boolean(
        (a as any).hasPackage ||
        (a as any).activePackage ||
        (a as any).packageTotalAmount ||
        (a as any).packageName ||
        (a as any).packageInstallmentPaid ||
        (a as any).billingMode === "package" ||
        (a as any).paymentType === "package"
      );
      const pkgAmount = Number((a as any).packageInstallmentPaid || (a as any).packageTotalAmount || 0);

      let total = 0;
      if (typeof a.totalPaid === "number" && (a.totalPaid > 0 || a.isFeeCollected === true || Boolean(a.paidAt))) {
        total = Math.max(0, a.totalPaid);
      } else if (typeof a.totalAmountDue === "number" && a.totalAmountDue > 0) {
        total = a.totalAmountDue;
      } else if (isPkg && pkgAmount > 0) {
        total = pkgAmount;
      } else {
        total = Math.max(0, cFee + mFee + dFee + oFee - disc);
      }

      const pType = (a as any).paymentType;
      let split = "Consultation";
      const rawMethod = (a.paymentMethod || (a as any).paymentMode || "").toUpperCase();
      if (pType === "package" || isPkg || (a.notes && a.notes.toLowerCase().includes("package"))) {
        split = "Package";
      } else if (pType === "acute" || rawMethod.includes("ACUTE")) {
        split = "Acute";
      } else if (pType === "split") {
        if (mFee > 0 && cFee > 0) {
          split = "Consultation & Medicine";
        } else if (mFee > 0) {
          split = "Medicine";
        } else if (dFee > 0) {
          split = "Diet Plan";
        } else {
          split = "Consultation";
        }
      } else if (mFee > 0 && cFee === 0) {
        split = "Medicine";
      } else if (pType === "consult_and_med" || (mFee > 0 && cFee > 0)) {
        split = "Consultation & Medicine";
      } else if (pType === "consultation") {
        split = "Consultation";
      } else if (dFee > 0 && cFee === 0 && mFee === 0) {
        split = "Diet Plan";
      } else if (dFee > 0) {
        split = "Diet Plan";
      } else if (total >= 5000) {
        split = "Package";
      } else {
        split = "Consultation";
      }

      let method: "cash" | "upi" | "card" | "split" | "counter_upi" | "free" | "acute" = "upi";
      if (rawMethod.includes("ACUTE")) {
        method = "acute";
      } else if (rawMethod.includes("FREE")) {
        method = "free";
      } else if (rawMethod.includes("COUNTER")) {
        method = "counter_upi";
      } else if (rawMethod.includes("CASH")) {
        method = "cash";
      } else if (rawMethod.includes("CARD")) {
        method = "card";
      } else if (rawMethod.includes("SPLIT")) {
        method = "split";
      } else if (
        rawMethod.includes("UPI") ||
        rawMethod.includes("ONLINE") ||
        rawMethod.includes("QR")
      ) {
        method = "upi";
      }

      let displayMethod = "UPI";
      if (rawMethod.includes("ACUTE")) {
        displayMethod = "Acute";
      } else if (rawMethod.includes("FREE")) {
        displayMethod = "Free";
      } else if (rawMethod.includes("COUNTER")) {
        displayMethod = "Counter UPI";
      } else if (rawMethod.includes("ONLINE") || rawMethod.includes("QR")) {
        displayMethod = "UPI / QR Code";
      } else if (rawMethod.includes("CASH")) {
        displayMethod = "Cash";
      } else if (rawMethod.includes("CARD")) {
        displayMethod = "Card";
      } else if (rawMethod.includes("SPLIT")) {
        displayMethod = "Split";
        if ((a as any).splitDetails) {
          const parts: string[] = [];
          if ((a as any).splitDetails.cash) parts.push(`Cash ₹${(a as any).splitDetails.cash}`);
          if ((a as any).splitDetails.counterUpi) parts.push(`Counter UPI ₹${(a as any).splitDetails.counterUpi}`);
          if ((a as any).splitDetails.upi) parts.push(`UPI ₹${(a as any).splitDetails.upi}`);
          if ((a as any).splitDetails.card) parts.push(`Card ₹${(a as any).splitDetails.card}`);
          if (parts.length > 0) {
            displayMethod = `Split (${parts.join(" + ")})`;
          }
        }
      } else if (rawMethod.includes("APP")) {
        displayMethod = "Send Pay to app";
      } else if (a.paymentMethod) {
        displayMethod = a.paymentMethod;
      }

      const isTelecallerAppt =
        Boolean((a as any).telecallerConsultationPaid) ||
        String((a as any).bookedByRole || "").toUpperCase() === "TELECALLER" ||
        Boolean((a as any).telecallerId) ||
        rawMethod.includes("TELECALLER");
      const pKeyForMethod = getProfileKey(a);
      const firstVisitIdForMethod = firstVisitIdByProfile.get(pKeyForMethod);
      const isFirstVisitForMethod = firstVisitIdForMethod ? String(a.id) === firstVisitIdForMethod : true;
      const isSecondMedAfterTelecaller =
        !isFirstVisitForMethod && split === "Medicine" && telecallerProfileKeys.has(pKeyForMethod);

      if ((isTelecallerAppt || isSecondMedAfterTelecaller) && !displayMethod.toLowerCase().includes("telecaller")) {
        displayMethod = `Telecaller (${displayMethod})`;
      }

      const { timestamp: dt, dateTime } = formatTransactionDateTime(a);

      const isPaid =
        a.isFeeCollected || Boolean(a.paidAt) || a.status === "COMPLETED";

      return {
        id: a.id || `TXN-${a.token || Math.random().toString(36).substring(2, 7)}`,
        patientId: a.registrationId || a.token || "SPH-PAT",
        patientName: a.patientName || "Patient",
        phone: a.phone || "N/A",
        branchName: a.branch || "Clinic Branch",
        doctorName: normalizeDoctorDisplayName(a.doctorName || (a as any).doctor),
        paymentType: pType || (isPkg ? "package" : (split === "Consultation & Medicine" ? "consult_and_med" : "consultation")),
        revenueSplit: split,
        source: (() => {
          const pKey = getProfileKey(a);
          const isOldEntryProfile = hasHistoricalByProfile.has(pKey);
          const paidVisits = paidVisitIdsByProfile.get(pKey) || [];
          const visitPos = paidVisits.indexOf(String(a.id));
          const isFirstVisit = visitPos <= 0;
          const isSecondVisit = visitPos === 1;
          const firstMedId = firstMedOrPkgIdByProfile.get(pKey);
          const currentIdx = apptChronIndexById.get(String(a.id)) ?? 0;
          const firstMedIdx = firstMedId ? (apptChronIndexById.get(firstMedId) ?? Infinity) : Infinity;
          // Visit 1 keeps original source; Visit 2 keeps original source if Visit 1 was Consultation Only
          // (no prior Medicine/Package visit exists), regardless of whether Visit 2 is Medicine, Consult+Med, or Package.
          // Visit 3+ or any visit after a prior Medicine/Package becomes "Old Patient".
          const hadPriorMedOrPkg = Boolean(firstMedId && firstMedIdx < currentIdx);
          const rawApptSrc = String(a.marketingSource || (a as any).source || (a as any).patientSource || "").trim();

          if (isOldEntryProfile || hadPriorMedOrPkg || (!isFirstVisit && !isSecondVisit)) {
            return "Old Patient";
          }

          const aRegKey = String(a.registrationId || "").trim().toUpperCase();
          const aPhKey = String(a.phone || "").replace(/\D/g, "").slice(-10);
          const matchedPat =
            (aRegKey && aRegKey !== "SPH-GEN" && patByRegId.get(aRegKey)) ||
            (aPhKey ? patByPhone.get(aPhKey)?.find((p) => matchPatientProfile(a, p)) : undefined);
          const patSrc = String(matchedPat?.source || matchedPat?.marketingSource || "").trim();
          // If staff/admin/HR explicitly updated & locked the patient's source, always prefer that updated source
          if ((matchedPat as any)?.sourceLockedForStaff && patSrc) {
            return patSrc;
          }

          const firstApptSrc = firstApptSrcByProfile.get(pKey);
          if (rawApptSrc && rawApptSrc.toLowerCase() !== "old patient") {
            return rawApptSrc;
          }
          if (
            patSrc &&
            patSrc.toLowerCase() !== "old patient" &&
            !(!(matchedPat as any)?.sourceLockedForStaff && ["walk-in", "walk-in direct"].includes(patSrc.toLowerCase()) && firstApptSrc)
          ) {
            return patSrc;
          }
          if (firstApptSrc) {
            return firstApptSrc;
          }
          return rawApptSrc || patSrc || "Walk-in";
        })(),
        consultationFee: split === "Package" ? 0 : cFee,
        medicineFee: split === "Package" ? 0 : mFee,
        packageFee: split === "Package" ? total : 0,
        dietFee: dFee,
        totalAmount: total,
        paymentMethod: method,
        displayPaymentMethod: displayMethod,
        splitDetails: (a as any).splitDetails,
        consultationMode: (a.consultationMode || (a as any).mode || "").toLowerCase().includes("online") ? "Online" : "In-Clinic",
        timestamp: dt,
        dateTime,
        status: isPaid ? "PAID" : "PENDING",
      };
    });

    // Sort newest transactions first
    realTransactions.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    let filtered = realTransactions;

    if (branchFilter && branchFilter !== "all" && branchFilter !== "all branches") {
      filtered = filtered.filter((t) => t.branchName.toLowerCase().includes(branchFilter));
    }

    if (startDate) {
      filtered = filtered.filter((t) => t.timestamp >= startDate);
    }
    if (endDate) {
      filtered = filtered.filter((t) => t.timestamp <= endDate);
    }
    if (month) {
      // YYYY-MM
      filtered = filtered.filter((t) => t.timestamp.startsWith(month));
    }
    if (year) {
      // YYYY
      filtered = filtered.filter((t) => t.timestamp.startsWith(year));
    }

    if (limit && limit > 0) {
      filtered = filtered.slice(0, limit);
    }

    return NextResponse.json(filtered);
  } catch (err: any) {
    return NextResponse.json([]);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json({ success: false, error: "Transaction ID is required" }, { status: 400 });
    }

    const deleted = await appointmentService.permanentlyDeleteAppointment(id);
    if (!deleted) {
      return NextResponse.json(
        { success: false, error: "Transaction / appointment record not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Transaction and appointment permanently deleted.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to delete transaction" },
      { status: 500 }
    );
  }
}
