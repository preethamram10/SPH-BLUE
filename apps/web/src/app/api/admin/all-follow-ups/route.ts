import { NextRequest, NextResponse } from "next/server";
import { appointmentService, branchService, registrationSequenceService, matchPatientProfile, normalizeBranchName } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

// Normalize date to DD-MM-YYYY
function normalizeToDDMMYYYY(dateStr?: string): string {
  if (!dateStr) return "";
  const clean = dateStr.replace(/\//g, "-").trim();

  // If DD-MM-YYYY
  if (/^\d{2}-\d{2}-\d{4}$/.test(clean)) return clean;

  // If YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const [y, m, d] = clean.split("-");
    return `${d}-${m}-${y}`;
  }

  // Parse standard Date
  const parsed = new Date(clean);
  if (!isNaN(parsed.getTime())) {
    const d = String(parsed.getDate()).padStart(2, "0");
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    const y = parsed.getFullYear();
    return `${d}-${m}-${y}`;
  }

  return clean;
}

// Convert DD-MM-YYYY to timestamp
function parseDDMMYYYYToTime(dateStr?: string): number {
  if (!dateStr) return 0;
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

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const query = String(searchParams.get("search") || "").trim().toLowerCase();
    const branchFilter = String(searchParams.get("branch") || "").trim();
    const statusFilter = String(searchParams.get("status") || "").trim();
    const periodFilter = String(searchParams.get("period") || "all").trim().toLowerCase(); // all, overdue, this_month, next_month, due_today, month, range
    const selectedMonth = String(searchParams.get("selectedMonth") || "").trim(); // YYYY-MM
    const startDate = String(searchParams.get("startDate") || "").trim();
    const endDate = String(searchParams.get("endDate") || "").trim();
    const exportAll = searchParams.get("export") === "true";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize") || "35", 10)));

    const [allAppts, rawBranches] = await Promise.all([
      appointmentService.getAppointments(undefined, undefined, undefined, false, false),
      branchService.getAllBranches(),
    ]);

    // Build branch options
    const branchSet = new Set<string>();
    rawBranches.forEach((b) => {
      if (b.name) branchSet.add(b.name);
    });

    const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    const currentYear = nowIst.getUTCFullYear();
    const currentMonth = nowIst.getUTCMonth(); // 0-indexed in IST
    const currentDay = nowIst.getUTCDate();
    const nextMonth = (currentMonth + 1) % 12;
    const nextMonthYear = currentMonth === 11 ? currentYear + 1 : currentYear;

    const todayDDMMYYYY = `${String(currentDay).padStart(2, "0")}-${String(currentMonth + 1).padStart(2, "0")}-${currentYear}`;
    const todayTime = new Date(currentYear, currentMonth, currentDay).getTime();

    const tomorrowIst = new Date(nowIst.getTime() + 86400000);
    const tomorrowDDMMYYYY = `${String(tomorrowIst.getUTCDate()).padStart(2, "0")}-${String(tomorrowIst.getUTCMonth() + 1).padStart(2, "0")}-${tomorrowIst.getUTCFullYear()}`;
    const tomorrowTime = new Date(tomorrowIst.getUTCFullYear(), tomorrowIst.getUTCMonth(), tomorrowIst.getUTCDate()).getTime();

    // PERFORMANCE INDEX: Build O(1) patient lookup buckets by phone & regId
    // This turns a 200,000,000 quadratic iteration server-freeze into an instant O(N) lookup!
    const patientBuckets = new Map<string, typeof allAppts>();
    for (const appt of allAppts) {
      const reg = (appt.registrationId || (appt as any).regId || (appt as any).patientId || "").trim().toUpperCase();
      if (reg.length >= 3) {
        const k = `reg:${reg}`;
        const b = patientBuckets.get(k);
        if (b) b.push(appt);
        else patientBuckets.set(k, [appt]);
      }
      const rawPhone = String(appt.phone || (appt as any).phoneNumber || "").replace(/\D/g, "");
      if (rawPhone.length >= 10) {
        const k = `ph:${rawPhone.slice(-10)}`;
        const b = patientBuckets.get(k);
        if (b) b.push(appt);
        else patientBuckets.set(k, [appt]);
      }
    }

    const getCandidateSiblings = (a: (typeof allAppts)[0]) => {
      const candidates: typeof allAppts = [];
      const seenIds = new Set<string>();
      const reg = (a.registrationId || (a as any).regId || (a as any).patientId || "").trim().toUpperCase();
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
      const rawPhone = String(a.phone || (a as any).phoneNumber || "").replace(/\D/g, "");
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

    // Map follow-up records: Exclude deleted, cancelled, already-booked follow-ups,
    // active prospective appointments (which belong to Appointments desk), and patients who already have an upcoming booked appointment
    const followUpsList = allAppts
      .filter((a) => {
        if (a.isDeleted || a.status === "CANCELLED") return false;
        if (a.isFollowUpBooked) return false;

        // Prospective active appointments (not completed yet) belong to the Appointment desk, not Follow-ups
        const st = String(a.status || "");
        if (st === "SCHEDULED" || st === "CONFIRMED" || st === "WAITING") {
          return false;
        }

        // Must have an explicit follow-up date or valid interval (exclude "No Follow-up" / Not Opted)
        if ((a as any).inheritedFollowUp) return false;
        const intervalLower = String(a.followUpInterval || "").trim().toLowerCase();
        if (intervalLower === "no follow-up" || intervalLower === "none" || intervalLower === "no_followup") {
          return false;
        }
        if (!a.followUpDate && !a.followUpInterval) {
          return false;
        }

        const siblingAppts = getCandidateSiblings(a);

        // Check if this patient already has an active upcoming appointment confirmed/scheduled
        const hasUpcomingBooked = siblingAppts.some(
          (other) =>
            !other.isDeleted &&
            other.status !== "CANCELLED" &&
            other.status !== "COMPLETED" &&
            ["SCHEDULED", "CONFIRMED", "WAITING", "IN_CONSULTATION", "COLLECT_FEE"].includes(String(other.status || "")) &&
            matchPatientProfile(a, other)
        );
        if (hasUpcomingBooked) {
          return false;
        }

        // If there is ANY newer appointment for this patient (by appointmentDate first, createdAt only as same-day tiebreaker),
        // then this older appointment's follow-up was already attended and superseded!
        const aCreated = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const aApptTime = a.appointmentDate ? parseDDMMYYYYToTime(a.appointmentDate) : 0;

        const hasNewerAppointment = siblingAppts.some((other) => {
          if (other.isDeleted || other.status === "CANCELLED") return false;
          if (!matchPatientProfile(a, other)) return false;
          const otherCreated = other.createdAt ? new Date(other.createdAt).getTime() : 0;
          const otherApptTime = other.appointmentDate ? parseDDMMYYYYToTime(other.appointmentDate) : 0;
          if (aApptTime > 0 && otherApptTime > 0) {
            if (otherApptTime !== aApptTime) {
              return otherApptTime > aApptTime;
            }
            return otherCreated > aCreated;
          }
          return (otherCreated || otherApptTime) > (aCreated || aApptTime);
        });
        if (hasNewerAppointment) {
          return false;
        }

        return true;
      })
      .map((a, idx) => {
        const normA = normalizeBranchName(a.branch || "");
        const matchedBranch = rawBranches.find((rb) => {
          const normRb = normalizeBranchName(rb.name || "");
          return (
            normRb === normA ||
            (normRb.length >= 3 &&
              normA.length >= 3 &&
              (normRb.startsWith(normA) || normA.startsWith(normRb)))
          );
        });
        const cleanBranch = matchedBranch ? matchedBranch.name : String(a.branch || "Kphb Branch");

        let dueDate = "";
        let interval = String(a.followUpInterval || "").trim();

        if (a.followUpDate) {
          dueDate = normalizeToDDMMYYYY(a.followUpDate);
        } else if (a.appointmentDate) {
          // Project 30 days after appointment if not explicitly scheduled
          const normAppt = normalizeToDDMMYYYY(a.appointmentDate);
          const parts = normAppt.split("-");
          if (parts.length === 3) {
            const apptDateObj = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
            const projected = new Date(apptDateObj.getTime() + 30 * 86400000);
            dueDate = `${String(projected.getDate()).padStart(2, "0")}-${String(projected.getMonth() + 1).padStart(2, "0")}-${projected.getFullYear()}`;
          } else {
            dueDate = normAppt;
          }
        } else {
          dueDate = todayDDMMYYYY;
        }

        // If interval is empty, "Custom Date" or "No Follow-up", display the actual date
        if (!interval || interval === "Custom Date" || interval === "No Follow-up") {
          interval = dueDate || "1 Month";
        }

        const dueTime = parseDDMMYYYYToTime(dueDate);

        // Date breakdown for month filtering
        const parts = dueDate.split("-");
        let dueMonth = -1;
        let dueYear = -1;
        if (parts.length === 3) {
          dueMonth = parseInt(parts[1], 10) - 1;
          dueYear = parseInt(parts[2], 10);
        }

        // Determine follow-up status (Overdue = passes the follow-up date)
        let computedStatus: "Due Today" | "Overdue" | "Upcoming" | "Confirmed" | "Scheduled" | "Completed" = "Upcoming";

        const isOverdue = dueTime > 0 && dueTime < todayTime;
        const isDueToday = dueDate === todayDDMMYYYY || dueTime === todayTime;
        const isDueTomorrow = dueDate === tomorrowDDMMYYYY || dueTime === tomorrowTime;
        const isThisMonth = dueYear === currentYear && dueMonth === currentMonth;
        const isNextMonth = dueYear === nextMonthYear && dueMonth === nextMonth;

        if (isDueToday) {
          computedStatus = "Due Today";
        } else if (isDueTomorrow) {
          computedStatus = "Due Tomorrow" as any;
        } else if (isOverdue) {
          computedStatus = "Overdue";
        } else if ((a.status as string) === "CONFIRMED" || a.status === "WAITING") {
          computedStatus = "Confirmed";
        } else if (dueTime > todayTime) {
          computedStatus = "Upcoming";
        } else {
          computedStatus = "Scheduled";
        }

        const mrn = String(a.registrationId || (a as any).regId || "");
        const notes = String(a.diagnosisNotes || a.notes || a.diseases || "");

        return {
          id: String(a.id || `FU-${idx + 1}`),
          appointmentId: String(a.id),
          mrn,
          registrationId: mrn,
          patientName: String(a.patientName || ""),
          phone: String(a.phone || (a as any).mobileNumber || ""),
          doctorName: a.doctorName ? String(a.doctorName) : "",
          doctorId: a.doctorId ? String(a.doctorId) : "",
          branch: cleanBranch,
          dueDate,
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
    const latestByPatient = new Map<string, typeof followUpsList[0]>();
    for (const item of followUpsList) {
      const patKey = item.mrn && item.mrn !== "SPH-GEN"
        ? item.mrn.trim().toUpperCase()
        : `${(item.phone || "").replace(/\D/g, "").slice(-10)}_${item.patientName.trim().toLowerCase()}`;

      const existing = latestByPatient.get(patKey);
      if (!existing || item.dueTime > existing.dueTime) {
        latestByPatient.set(patKey, item);
      }
    }
    const deduplicatedFollowUps = Array.from(latestByPatient.values());

    // Branch filter first (scoped to branch if selected)
    let branchFollowUps = deduplicatedFollowUps;
    if (branchFilter && branchFilter !== "All Branches" && branchFilter !== "ALL") {
      const normFilter = normalizeBranchName(branchFilter);
      branchFollowUps = branchFollowUps.filter((f) => {
        const normF = normalizeBranchName(f.branch);
        return normF === normFilter || f.branch.toLowerCase().includes(branchFilter.toLowerCase());
      });
    }

    // Compute aggregate stats scoped to the branch (or all branches if "All Branches")
    const stats = {
      total: branchFollowUps.length,
      dueToday: branchFollowUps.filter((f) => f.isDueToday).length,
      dueTomorrow: branchFollowUps.filter((f) => f.isDueTomorrow).length,
      overdue: branchFollowUps.filter((f) => f.isOverdue).length,
      nextMonth: branchFollowUps.filter((f) => f.isNextMonth).length,
      thisMonth: branchFollowUps.filter((f) => f.isThisMonth).length,
      completed: branchFollowUps.filter((f) => f.status === "Completed").length,
    };

    // Filter
    let filtered = branchFollowUps;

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
        (f) => f.dueYear === sYear && f.dueMonth === sMonth - 1
      );
    } else if (periodFilter === "range" || periodFilter === "custom_date" || (startDate && endDate)) {
      const startTime = startDate ? parseDDMMYYYYToTime(startDate) : 0;
      const endTime = endDate ? parseDDMMYYYYToTime(endDate) + 86399999 : Infinity;
      filtered = filtered.filter((f) => f.dueTime >= startTime && f.dueTime <= endTime);
    }



    // Status filter
    if (statusFilter && statusFilter !== "All") {
      filtered = filtered.filter((f) =>
        f.status.toLowerCase() === statusFilter.toLowerCase()
      );
    }

    // Query search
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

    const branchesList = ["All Branches", ...Array.from(new Set(rawBranches.map((b) => b.name).filter(Boolean)))];

    return NextResponse.json({
      success: true,
      followUps: paginatedItems,
      totalCount,
      totalPages,
      currentPage: page,
      pageSize,
      branches: branchesList,
      stats,
    });
  } catch (error: any) {
    console.error("All Follow-Ups API error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load follow-ups" },
      { status: 500 }
    );
  }
}

// PATCH / PUT: Reschedule Follow-Up Date & Details
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const appointmentId = body.appointmentId || body.id;
    const newFollowUpDate = body.newFollowUpDate || body.rescheduleDate || body.dueDate;
    const newInterval = body.newInterval || body.interval || "1 Month";
    const notes = body.notes || body.rescheduleNotes || "";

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

    return NextResponse.json({
      success: true,
      message: "Follow-up rescheduled successfully",
      appointment: updated,
    });
  } catch (error: any) {
    console.error("Reschedule follow-up error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to reschedule follow-up" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  return PATCH(req);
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
      bookedByTelecallerId,
      bookedByTelecallerName,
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

    const created = await appointmentService.createAppointment({
      registrationId: finalRegId,
      patientName: String(patientName).trim(),
      phone: String(phoneNumber).replace(/\D/g, ""),
      email: emailAddress || "",
      diseases: diseases || "Follow-up Consultation",
      marketingSource: "Old Patient",
      consultationMode: consultationMode || "In-Clinic",
      doctorId: doctorId || "1793864791241",
      doctorName: doctorName || "Dr. Prashant K Vaidya",
      appointmentDate: normDate,
      timeSlot: selectedTimeSlot,
      branch: branch || "KPHB Branch",
      isReback: true,
      notes: notes || "Booked from follow-up queue",
      bookedByTelecallerId: bookedByTelecallerId || undefined,
      bookedByTelecallerName: bookedByTelecallerName || undefined,
      followUpAppointmentId: sourceFollowUpId,
    } as any);

    // Ensure source follow up is marked booked and removed from follow-up queue
    await appointmentService.markFollowUpAsBooked(sourceFollowUpId, created.id, {
      phone: created.phone,
      regId: created.registrationId,
      name: created.patientName,
    });

    return NextResponse.json({
      success: true,
      message: "Appointment booked successfully",
      appointment: created,
    });
  } catch (error: any) {
    console.error("Book appointment from follow-up error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to book appointment" },
      { status: 500 }
    );
  }
}
