import { NextRequest, NextResponse } from "next/server";
import { appointmentService, branchService, registrationSequenceService, matchPatientProfile, patientService, normalizeBranchName } from "@spiritualhomeo/database";
import { sendFcmNotification } from "@/lib/fcm";

export const dynamic = "force-dynamic";

// Helper: Normalize date string to DD-MM-YYYY
function normalizeToDDMMYYYY(dateStr: string): string {
  if (!dateStr) return "";
  const trimmed = dateStr.trim().split("T")[0].replace(/\//g, "-");

  if (/^\d{1,2}-\d{1,2}-\d{4}$/.test(trimmed)) {
    const [d, m, y] = trimmed.split("-");
    return `${d.padStart(2, "0")}-${m.padStart(2, "0")}-${y}`;
  }

  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-");
    return `${d.padStart(2, "0")}-${m.padStart(2, "0")}-${y}`;
  }

  const parsed = new Date(dateStr.trim());
  if (!isNaN(parsed.getTime())) {
    const ist = new Date(parsed.getTime() + 5.5 * 60 * 60 * 1000);
    const d = String(ist.getUTCDate()).padStart(2, "0");
    const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
    const y = ist.getUTCFullYear();
    return `${d}-${m}-${y}`;
  }

  return trimmed;
}

// Convert DD-MM-YYYY to timestamp for comparison
function parseDDMMYYYYToTime(dateStr: string): number {
  const norm = normalizeToDDMMYYYY(dateStr);
  const parts = norm.split("-");
  if (parts.length === 3) {
    const d = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const y = parseInt(parts[2], 10);
    return new Date(y, m, d).getTime();
  }
  return 0;
}

// Convert DD-MM-YYYY to { month: 1..12, year: 2026 }
function parseMonthYear(dateStr: string): { month: number; year: number } | null {
  const norm = normalizeToDDMMYYYY(dateStr);
  const parts = norm.split("-");
  if (parts.length === 3) {
    return {
      month: parseInt(parts[1], 10),
      year: parseInt(parts[2], 10),
    };
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const query = (searchParams.get("search") || searchParams.get("query") || "").toLowerCase().trim();
    const branchFilter = searchParams.get("branch") || "";
    const statusFilter = searchParams.get("status") || "All";
    const periodFilter = searchParams.get("period") || "all"; // "all" | "overdue" | "this_month" | "next_month" | "due_today" | "month" | "range"
    const selectedMonth = (searchParams.get("selectedMonth") || "").trim(); // YYYY-MM
    const startDate = (searchParams.get("startDate") || "").trim();
    const endDate = (searchParams.get("endDate") || "").trim();
    const dateParam = searchParams.get("date") || "";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const pageSize = Math.max(1, parseInt(searchParams.get("pageSize") || "35", 10));
    const exportAll = searchParams.get("export") === "true";

    const [all, rawBranches]: [any[], any[]] = await Promise.all([
      appointmentService.getAppointments(undefined, undefined, undefined, false, false),
      branchService.getAllBranches(),
    ]);

    const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    const currentYear = nowIst.getUTCFullYear();
    const currentMonth = nowIst.getUTCMonth() + 1; // 1-12
    const nextMonthYear = currentMonth === 12 ? currentYear + 1 : currentYear;
    const nextMonth = currentMonth === 12 ? 1 : currentMonth + 1;

    const todayDDMMYYYY = `${String(nowIst.getUTCDate()).padStart(2, "0")}-${String(currentMonth).padStart(2, "0")}-${currentYear}`;
    const todayTime = new Date(currentYear, currentMonth - 1, nowIst.getUTCDate()).getTime();

    const tomorrowIst = new Date(nowIst.getTime() + 86400000);
    const tomorrowDDMMYYYY = `${String(tomorrowIst.getUTCDate()).padStart(2, "0")}-${String(tomorrowIst.getUTCMonth() + 1).padStart(2, "0")}-${tomorrowIst.getUTCFullYear()}`;
    const tomorrowTime = new Date(tomorrowIst.getUTCFullYear(), tomorrowIst.getUTCMonth(), tomorrowIst.getUTCDate()).getTime();

    // PERFORMANCE INDEX: Build O(1) patient lookup buckets by phone & regId
    const patientBuckets = new Map<string, any[]>();
    for (const appt of all) {
      const reg = (appt.registrationId || appt.regId || appt.patientId || "").trim().toUpperCase();
      if (reg.length >= 3) {
        const k = `reg:${reg}`;
        const b = patientBuckets.get(k);
        if (b) b.push(appt);
        else patientBuckets.set(k, [appt]);
      }
      const rawPhone = String(appt.phone || appt.phoneNumber || "").replace(/\D/g, "");
      if (rawPhone.length >= 10) {
        const k = `ph:${rawPhone.slice(-10)}`;
        const b = patientBuckets.get(k);
        if (b) b.push(appt);
        else patientBuckets.set(k, [appt]);
      }
    }

    const getCandidateSiblings = (a: any) => {
      const candidates: any[] = [];
      const seenIds = new Set<string>();
      const reg = (a.registrationId || a.regId || a.patientId || "").trim().toUpperCase();
      if (reg.length >= 3) {
        const list = patientBuckets.get(`reg:${reg}`);
        if (list) {
          for (const item of list) {
            if (item.id !== a.id && !seenIds.has(item.id)) {
              seenIds.add(item.id);
              candidates.push(item);
            }
          }
        }
      }
      const rawPhone = String(a.phone || a.phoneNumber || "").replace(/\D/g, "");
      if (rawPhone.length >= 10) {
        const list = patientBuckets.get(`ph:${rawPhone.slice(-10)}`);
        if (list) {
          for (const item of list) {
            if (item.id !== a.id && !seenIds.has(item.id)) {
              seenIds.add(item.id);
              candidates.push(item);
            }
          }
        }
      }
      return candidates;
    };

interface FollowUpRecordItem {
  id: string;
  appointmentId: string;
  mrn: string;
  patientName: string;
  phone: string;
  doctorName: string;
  doctorId: string;
  branch: string;
  dueDate: string;
  dueTime: number;
  dueMonth: number;
  dueYear: number;
  isOverdue: boolean;
  isDueToday: boolean;
  isDueTomorrow: boolean;
  isThisMonth: boolean;
  isNextMonth: boolean;
  followUpInterval: string;
  status: string;
  notes: string;
  consultationFee: number;
  prescriptionImages: string[];
}

    // Filter appointments that have followUpDate or followUpInterval, are NOT deleted/cancelled, and NOT already booked into an upcoming appointment
    const withFollowUp = (all as any[]).filter((a: any) => {
      if (a.isDeleted || a.status === "CANCELLED") return false;
      if (a.isFollowUpBooked) return false;
      if ((a as any).inheritedFollowUp) return false;
      const intervalLower = String(a.followUpInterval || "").trim().toLowerCase();
      if (intervalLower === "no follow-up" || intervalLower === "none" || intervalLower === "no_followup") {
        return false;
      }
      if (!a.followUpDate && !a.followUpInterval) return false;

      // If this appointment itself is prospective (not completed yet), it belongs to appointments, not follow-up queue
      if (a.status === "SCHEDULED" || a.status === "CONFIRMED" || a.status === "WAITING") {
        return false;
      }

      const siblingAppts = getCandidateSiblings(a);

      // Check if patient already has an active upcoming appointment booked/confirmed (takes them off the follow-up list)
      const hasUpcomingBooked = siblingAppts.some(
        (other: any) =>
          !other.isDeleted &&
          other.status !== "CANCELLED" &&
          other.status !== "COMPLETED" &&
          ["SCHEDULED", "CONFIRMED", "WAITING", "IN_CONSULTATION", "COLLECT_FEE"].includes(other.status) &&
          matchPatientProfile(a, other)
      );
      if (hasUpcomingBooked) {
        return false;
      }

      // If there is ANY newer appointment for this patient (by appointment date, breaking same-day ties by createdAt),
      // then this older appointment's follow-up was already attended and superseded!
      const aCreated = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const aApptTime = a.appointmentDate ? parseDDMMYYYYToTime(a.appointmentDate) : 0;

      const hasNewerAppointment = siblingAppts.some((other: any) => {
        if (other.isDeleted || other.status === "CANCELLED") return false;
        if (!matchPatientProfile(a, other)) return false;
        const otherCreated = other.createdAt ? new Date(other.createdAt).getTime() : 0;
        const otherApptTime = other.appointmentDate ? parseDDMMYYYYToTime(other.appointmentDate) : 0;
        if (otherApptTime && aApptTime && otherApptTime !== aApptTime) {
          return otherApptTime > aApptTime;
        }
        return otherCreated > aCreated;
      });
      if (hasNewerAppointment) {
        return false;
      }

      return true;
    });

    const followUpsList: FollowUpRecordItem[] = withFollowUp
      .map((a: any) => {
        const normA = normalizeBranchName(a.branch || "");
        const matchedBranch = (rawBranches as any[]).find((rb: any) => {
          const normRb = normalizeBranchName(rb.name || "");
          return (
            normRb === normA ||
            (normRb.length >= 3 &&
              normA.length >= 3 &&
              (normRb.startsWith(normA) || normA.startsWith(normRb)))
          );
        });
        const branchName = matchedBranch ? matchedBranch.name : String(a.branch || "Kphb Branch");

        const normFollowUp = normalizeToDDMMYYYY(a.followUpDate || a.appointmentDate || todayDDMMYYYY);
        const dueTime = parseDDMMYYYYToTime(normFollowUp);
        const my = parseMonthYear(normFollowUp);
        const dueMonth = my?.month || currentMonth;
        const dueYear = my?.year || currentYear;

        const isOverdue = dueTime > 0 && dueTime < todayTime;
        const isDueToday = normFollowUp === todayDDMMYYYY;
        const isDueTomorrow = normFollowUp === tomorrowDDMMYYYY || dueTime === tomorrowTime;
        const isThisMonth = dueMonth === currentMonth && dueYear === currentYear;
        const isNextMonth = dueMonth === nextMonth && dueYear === nextMonthYear;

        let computedStatus: "Due Today" | "Overdue" | "Upcoming" | "Confirmed" | "Scheduled" | "Completed" = "Upcoming";
        if (isDueToday) {
          computedStatus = "Due Today";
        } else if (isDueTomorrow) {
          computedStatus = "Due Tomorrow" as any;
        } else if (isOverdue) {
          computedStatus = "Overdue";
        } else if ((a.status as string) === "CONFIRMED" || a.status === "WAITING") {
          computedStatus = "Confirmed";
        } else {
          computedStatus = "Upcoming";
        }

        let interval = String(a.followUpInterval || "").trim();
        if (!interval || interval === "Custom Date" || interval === "No Follow-up") {
          interval = normFollowUp || "1 Month";
        }
        const mrn = a.registrationId || (a as any).regId || "";
        const notes = a.diagnosisNotes || a.notes || a.diseases || "";

        return {
          id: a.id,
          appointmentId: a.id,
          mrn,
          registrationId: mrn,
          patientName: a.patientName || "",
          phone: a.phone || (a as any).mobileNumber || "",
          doctorName: a.doctorName || "",
          doctorId: a.doctorId || "",
          branch: branchName,
          dueDate: normFollowUp,
          dueTime,
          dueMonth,
          dueYear,
          isOverdue,
          isDueToday,
          isDueTomorrow,
          isThisMonth,
          isNextMonth,
          followUpInterval: interval,
          status: computedStatus,
          notes,
          consultationFee: a.consultationFee || 0,
          prescriptionImages: a.prescriptionImages || [],
        };
      });

    // Strictly ONE follow-up per patient profile (latest active follow-up)
    const latestByPatient = new Map<string, FollowUpRecordItem>();
    for (const item of followUpsList) {
      const patKey = item.mrn && item.mrn !== "SPH-REG" && item.mrn !== "SPH-GEN"
        ? item.mrn.trim().toUpperCase()
        : `${(item.phone || "").replace(/\D/g, "").slice(-10)}_${item.patientName.trim().toLowerCase()}`;

      const existing = latestByPatient.get(patKey);
      if (!existing || item.dueTime > existing.dueTime) {
        latestByPatient.set(patKey, item);
      }
    }
    const deduplicatedFollowUps = Array.from(latestByPatient.values());

    // Branch filter first (scoped to Reception branch)
    let branchFollowUps = deduplicatedFollowUps;
    if (branchFilter && branchFilter !== "All Branches" && branchFilter !== "ALL") {
      const normFilter = normalizeBranchName(branchFilter);
      branchFollowUps = branchFollowUps.filter((f) => {
        const normF = normalizeBranchName(f.branch);
        return normF === normFilter || f.branch.toLowerCase().includes(branchFilter.toLowerCase());
      });
    }

    // Compute aggregate stats scoped to the branch
    const stats = {
      total: branchFollowUps.length,
      dueToday: branchFollowUps.filter((f) => f.isDueToday).length,
      dueTomorrow: branchFollowUps.filter((f) => f.isDueTomorrow).length,
      overdue: branchFollowUps.filter((f) => f.isOverdue).length,
      nextMonth: branchFollowUps.filter((f) => f.isNextMonth).length,
      thisMonth: branchFollowUps.filter((f) => f.isThisMonth).length,
      completed: branchFollowUps.filter((f) => f.status === "Completed").length,
    };

    let filtered = branchFollowUps;

    // Direct date match if dateParam provided
    if (dateParam && dateParam !== "ALL") {
      const targetDateNorm = normalizeToDDMMYYYY(dateParam);
      filtered = filtered.filter((f) => f.dueDate === targetDateNorm);
    } else {
      // Period / Month / Range filter: due_today, due_tomorrow, overdue, next_month, this_month, month, range, all
      if (periodFilter === "due_today" || periodFilter === "today") {
        filtered = filtered.filter((f) => f.isDueToday);
      } else if (periodFilter === "due_tomorrow" || periodFilter === "tomorrow") {
        filtered = filtered.filter((f) => f.isDueTomorrow);
      } else if (periodFilter === "overdue" || periodFilter === "over_due") {
        filtered = filtered.filter((f) => f.isOverdue);
      } else if (periodFilter === "next_month") {
        filtered = filtered.filter((f) => f.isNextMonth);
      } else if (periodFilter === "this_month") {
        filtered = filtered.filter((f) => f.isThisMonth);
      } else if (periodFilter === "month" && selectedMonth) {
        const [sYear, sMonth] = selectedMonth.split("-").map(Number);
        filtered = filtered.filter(
          (f) => f.dueYear === sYear && f.dueMonth === sMonth
        );
      } else if (periodFilter === "range" || periodFilter === "custom_date" || (startDate && endDate)) {
        const startTime = startDate ? parseDDMMYYYYToTime(startDate) : 0;
        const endTime = endDate ? parseDDMMYYYYToTime(endDate) + 86399999 : Infinity;
        filtered = filtered.filter((f) => f.dueTime >= startTime && f.dueTime <= endTime);
      }
    }



    // Status filter
    if (statusFilter && statusFilter !== "All") {
      filtered = filtered.filter((f) =>
        f.status.toLowerCase() === statusFilter.toLowerCase()
      );
    }

    // Search query
    if (query) {
      filtered = filtered.filter(
        (f) =>
          f.patientName.toLowerCase().includes(query) ||
          f.phone.includes(query) ||
          f.mrn.toLowerCase().includes(query) ||
          f.doctorName.toLowerCase().includes(query) ||
          f.branch.toLowerCase().includes(query) ||
          f.notes.toLowerCase().includes(query)
      );
    }

    // Sort: Overdue & Due Today first, then sorted by dueTime ascending
    filtered.sort((a, b) => {
      const priority = (s: string) => {
        if (s === "Overdue") return 1;
        if (s === "Due Today") return 2;
        if (s === "Upcoming") return 3;
        if (s === "Scheduled") return 4;
        if (s === "Confirmed") return 5;
        return 6;
      };
      const pDiff = priority(a.status) - priority(b.status);
      if (pDiff !== 0) return pDiff;
      return a.dueTime - b.dueTime;
    });

    const totalCount = filtered.length;
    const totalPages = Math.ceil(totalCount / pageSize) || 1;
    const startIndex = (page - 1) * pageSize;
    const paginatedItems = exportAll
      ? filtered
      : filtered.slice(startIndex, startIndex + pageSize);

    const branchesList = ["All Branches", ...Array.from(new Set((rawBranches as any[]).map((b: any) => b.name).filter(Boolean)))];

    return NextResponse.json({
      success: true,
      followUps: paginatedItems,
      totalCount,
      totalPages,
      currentPage: page,
      pageSize,
      branches: branchesList,
      stats,
      today: todayDDMMYYYY,
    });
  } catch (error: any) {
    console.error("Reception Follow-ups API error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load follow-ups" },
      { status: 500 }
    );
  }
}

// PATCH: Reschedule Follow-Up Date & Details
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { appointmentId, newFollowUpDate, newInterval, notes } = body;

    if (!appointmentId || !newFollowUpDate) {
      return NextResponse.json(
        { success: false, error: "Missing required fields (appointmentId, newFollowUpDate)" },
        { status: 400 }
      );
    }

    const normDate = normalizeToDDMMYYYY(newFollowUpDate);
    const rawIntv = String(newInterval || "").trim();
    const isDateLikeIntv = /^\d{2}-\d{2}-\d{4}$/.test(rawIntv) || /^\d{4}-\d{2}-\d{2}$/.test(rawIntv);
    const cleanInterval =
      !rawIntv || rawIntv === "Custom Date" || rawIntv === "No Follow-up" || isDateLikeIntv
        ? normDate
        : rawIntv;

    const updatePayload: any = {
      followUpDate: normDate,
      followUpInterval: cleanInterval,
    };
    if (notes && String(notes).trim()) {
      updatePayload.diagnosisNotes = String(notes).trim();
    }

    const updated = await appointmentService.updatePatientFile(appointmentId, updatePayload);

    if (!updated) {
      return NextResponse.json(
        { success: false, error: "Appointment not found to reschedule" },
        { status: 404 }
      );
    }

    sendFcmNotification({
      title: "Follow-Up Updated ✓",
      body: `Your follow-up date has been updated to ${normDate} by Reception.`,
      roles: ["PATIENT"],
      phones: [updated.phone],
      includeAllBranchesForRoles: [],
      data: { type: "PATIENT_FOLLOW_UP_UPDATED", appointmentId: String(updated.id || "") },
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: "Follow-up rescheduled successfully",
      appointment: updated,
    });
  } catch (error: any) {
    console.error("Reception reschedule follow-up error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to reschedule follow-up" },
      { status: 500 }
    );
  }
}

// POST: Book a Follow-Up Appointment Directly
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      registrationId,
      patientName,
      phoneNumber,
      emailAddress,
      branch,
      doctorId,
      doctorName,
      appointmentDate,
      selectedTimeSlot,
      consultationMode,
      diseases,
      notes,
      telecallerId,
      bookedById,
      bookedByName,
      bookedByRole,
    } = body;

    if (!patientName || !phoneNumber || !appointmentDate || !selectedTimeSlot) {
      return NextResponse.json(
        { success: false, error: "Missing required fields (patientName, phoneNumber, appointmentDate, selectedTimeSlot)" },
        { status: 400 }
      );
    }

    const normDate = normalizeToDDMMYYYY(appointmentDate);
    const sourceFollowUpId =
      body.followUpAppointmentId || body.sourceFollowUpId || body.appointmentId || undefined;

    const finalRegId =
      registrationId && registrationId !== "SPH-GEN"
        ? registrationId
        : await registrationSequenceService.getNextRegistrationId(branch || "KPB");

    const matchedFollowUpPat = finalRegId ? await patientService.getByRegId(finalRegId) : null;
    const followUpSrcInfo = patientService.resolveNextAppointmentSourceForProfile(finalRegId, matchedFollowUpPat);

    const created = await appointmentService.createAppointment({
      registrationId: finalRegId,
      patientName: String(patientName).trim(),
      phone: String(phoneNumber).replace(/\D/g, ""),
      email: emailAddress || "",
      diseases: diseases || "Follow-up Consultation",
      marketingSource: followUpSrcInfo.preserveOriginalSource ? followUpSrcInfo.nextAppointmentSource : "Old Patient",
      consultationMode: consultationMode || "In-Clinic",
      doctorId: doctorId || "1793864791241",
      doctorName: doctorName || "Dr. Prashant K Vaidya",
      appointmentDate: normDate,
      timeSlot: selectedTimeSlot,
      branch: branch || "KPHB Branch",
      isReback: true,
      notes: notes || "Booked from reception follow-up queue",
      followUpAppointmentId: sourceFollowUpId,
      ...(telecallerId ? { telecallerId: String(telecallerId).trim() } : {}),
      ...(bookedById ? { bookedById: String(bookedById).trim() } : {}),
      ...(bookedByName ? { bookedByName: String(bookedByName).trim() } : {}),
      ...(bookedByRole ? { bookedByRole: String(bookedByRole).trim() } : {}),
    } as any);

    // Ensure source follow up is marked booked and removed from follow-up queue
    await appointmentService.markFollowUpAsBooked(sourceFollowUpId, created.id, {
      phone: created.phone,
      regId: created.registrationId,
      name: created.patientName,
    });

    sendFcmNotification({
      title: "Follow-Up Appointment Booked ✓",
      body: `Your follow-up appointment is booked for ${created.appointmentDate} at ${created.timeSlot} (${created.branch}).`,
      roles: ["PATIENT"],
      phones: [created.phone],
      includeAllBranchesForRoles: [],
      data: { type: "PATIENT_FOLLOW_UP_UPDATED", appointmentId: String(created.id || "") },
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      message: "Appointment booked successfully",
      appointment: created,
    });
  } catch (error: any) {
    console.error("Reception book appointment error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to book appointment" },
      { status: 500 }
    );
  }
}
