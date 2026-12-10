import { NextRequest, NextResponse } from "next/server";
import {
  appointmentService,
  patientService,
  registrationSequenceService,
  normalizePhone,
} from "@spiritualhomeo/database";
import { sendFcmNotification } from "@/lib/fcm";
import {
  sendAppointmentBookedAndLocationSms,
  sendAppointmentCancelledSms,
  sendAppointmentRescheduledSms,
} from "@/lib/sms";
import {
  sendWhatsAppAppointmentBooked,
  sendWhatsAppAppointmentCancelled,
  sendWhatsAppAppointmentRescheduled,
} from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawBranch = searchParams.get("branch");
    const date = searchParams.get("date") || undefined;
    const doctorId = searchParams.get("doctorId") || undefined;

    // Robust branch resolution:
    // If branch is explicitly "ALL" or "All Branches", return all branches.
    // If no branch provided or it's a generic placeholder like "Spiritual Homeopathy Clinic",
    // fallback cleanly to primary "Kphb Branch" so valid clinic appointments always load on initial mount.
    const isExplicitAll = rawBranch === "ALL" || rawBranch === "All Branches" || rawBranch?.toLowerCase() === "all";
    let cleanBranch = (rawBranch || "").replace(/Spiritual Homeopathy/gi, "").trim();
    if (!isExplicitAll && (!cleanBranch || cleanBranch.toLowerCase() === "clinic")) {
      cleanBranch = "Kphb Branch";
    }

    const includeHistorical = searchParams.get("includeHistorical") === "true";
    const telecallerIdFilter = (searchParams.get("telecallerId") || searchParams.get("bookedById") || "").trim();
    const bookedByNameFilter = (searchParams.get("bookedByName") || "").trim().toLowerCase();

    const branch = isExplicitAll ? undefined : cleanBranch;
    const t0 = performance.now();
    const rawAppointments = await appointmentService.getAppointments(branch, date, doctorId);
    let appointments = includeHistorical
      ? rawAppointments
      : rawAppointments.filter((a) => !(a as any).isHistorical);
    if (telecallerIdFilter) {
      appointments = appointments.filter((a: any) => {
        const tId = String(a.telecallerId || "").trim();
        const bId = String(a.bookedById || "").trim();
        const bName = String(a.bookedByName || "").trim().toLowerCase();
        if (tId === telecallerIdFilter || bId === telecallerIdFilter) return true;
        if (telecallerIdFilter === "TC01" && bookedByNameFilter && bName === bookedByNameFilter) return true;
        return false;
      });
    }
    const duration = (performance.now() - t0).toFixed(2);
    console.log(
      `[PERF API] GET /reception/appointments?branch=${branch}&date=${date} -> ${appointments.length} records in ${duration}ms`
    );
    return NextResponse.json({ success: true, appointments, executionMs: parseFloat(duration) });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch appointments" },
      { status: 500 }
    );
  }
}

function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return 0;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const period = match[3] ? match[3].toUpperCase() : null;
  if (period === "PM" && hours < 12) hours += 12;
  if (period === "AM" && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      registrationId,
      patientName,
      phoneNumber,
      emailAddress,
      diseases,
      marketingSource,
      consultationMode,
      selectedDoctor,
      doctorName,
      appointmentDate,
      selectedTimeSlot,
      branch,
      isReback,
      notes,
      bookedById,
      bookedByName,
      bookedByPhone,
      bookedByRole,
      telecallerId,
    } = body;
    if (!patientName || !phoneNumber || !appointmentDate || !selectedTimeSlot) {
      return NextResponse.json(
        { success: false, error: "Missing required fields (patientName, phoneNumber, appointmentDate, selectedTimeSlot)" },
        { status: 400 }
      );
    }
    // Past dates & past time slots validation (Old Entry / Old Patient RX is used for historical records)
    const now = new Date();
    const todayYYYYMMDD = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const dateParts = String(appointmentDate).split("-");
    const normalizedAptDate = dateParts.length === 3
      ? dateParts[0].length === 4
        ? `${dateParts[0]}-${dateParts[1].padStart(2, "0")}-${dateParts[2].padStart(2, "0")}`
        : `${dateParts[2]}-${dateParts[1].padStart(2, "0")}-${dateParts[0].padStart(2, "0")}`
      : String(appointmentDate);

    if (normalizedAptDate < todayYYYYMMDD) {
      return NextResponse.json(
        { success: false, error: "Cannot book appointments for past dates. For historical patient records, please use Old Patient RX." },
        { status: 400 }
      );
    }
    if (normalizedAptDate === todayYYYYMMDD && selectedTimeSlot) {
      const slotMin = parseTimeToMinutes(selectedTimeSlot);
      const currentMin = now.getHours() * 60 + now.getMinutes();
      if (slotMin > 0 && slotMin < currentMin) {
        return NextResponse.json(
          { success: false, error: `Time slot ${selectedTimeSlot} has already passed for today. Please select an upcoming slot.` },
          { status: 400 }
        );
      }
    }

    const cleanPhone = normalizePhone(phoneNumber);
    let matchedPatient = null;
    if (registrationId && registrationId !== "SPH-GEN") {
      matchedPatient = await patientService.getByRegId(registrationId.trim().toUpperCase());
    }
    if (!matchedPatient && cleanPhone && cleanPhone.length >= 10) {
      const phoneProfiles = await patientService.getProfilesByPhone(cleanPhone);
      const normName = (patientName || "").trim().toLowerCase();
      matchedPatient = phoneProfiles.find(
        (p) =>
          p.name.trim().toLowerCase() === normName ||
          p.name.toLowerCase().includes(normName) ||
          normName.includes(p.name.toLowerCase())
      );
    }

    const finalRegId = matchedPatient?.regId
      ? matchedPatient.regId
      : registrationId && registrationId !== "SPH-GEN"
        ? registrationId.trim().toUpperCase()
        : await registrationSequenceService.getNextRegistrationId(branch || "KPB");

    const finalIsReback = Boolean(isReback || matchedPatient);
    let resolvedMarketingSource = marketingSource || "Walk-in Direct";
    if (finalIsReback) {
      const srcInfo = patientService.resolveNextAppointmentSourceForProfile(finalRegId, matchedPatient);
      resolvedMarketingSource = srcInfo.preserveOriginalSource
        ? srcInfo.nextAppointmentSource
        : marketingSource || "Old Patient";
    }

    const saved = await appointmentService.createAppointment({
      registrationId: finalRegId,
      patientName: matchedPatient?.name || patientName.trim(),
      phone: phoneNumber,
      email: emailAddress,
      diseases,
      marketingSource: resolvedMarketingSource,
      consultationMode: consultationMode || "In-Clinic",
      doctorId: selectedDoctor || "doc-1",
      doctorName: doctorName || "Consultant Doctor",
      appointmentDate,
      timeSlot: selectedTimeSlot,
      branch: branch && branch.toLowerCase() !== "clinic" ? branch : "Kphb Branch",
      isReback: finalIsReback,
      notes,
      ...(telecallerId ? { telecallerId: String(telecallerId).trim() } : {}),
      ...(bookedById ? { bookedById: String(bookedById).trim() } : {}),
      ...(bookedByName ? { bookedByName: String(bookedByName).trim() } : {}),
      ...(bookedByRole ? { bookedByRole: String(bookedByRole).trim() } : {}),
    } as any);

    await Promise.allSettled([
      sendAppointmentBookedAndLocationSms({
        mobile: saved.phone,
        patientName: saved.patientName,
        doctorName: saved.doctorName || doctorName || "Consultant Doctor",
        date: saved.appointmentDate,
        timeSlot: saved.timeSlot,
        branch: saved.branch,
      }),
      sendWhatsAppAppointmentBooked({
        mobile: saved.phone,
        patientName: saved.patientName,
        doctorName: saved.doctorName || doctorName || "Consultant Doctor",
        date: saved.appointmentDate,
        timeSlot: saved.timeSlot,
        branch: saved.branch,
      }),
      sendFcmNotification({
        title: "New Appointment Booked",
        body: `${saved.patientName} • ${saved.appointmentDate} ${saved.timeSlot} (${saved.branch})`,
        roles: ["STAFF", "RECEPTION", "HR"],
        branch: saved.branch,
        includeAllBranchesForRoles: ["HR"],
        userIds: [telecallerId, bookedById].filter(Boolean),
        phones: [bookedByPhone].filter(Boolean),
        data: { type: "APPOINTMENT_BOOKED", appointmentId: String(saved.id || ""), branch: String(saved.branch || "") },
      }),
      sendFcmNotification({
        title: "Appointment Booked ✓",
        body: `Your appointment is booked for ${saved.appointmentDate} at ${saved.timeSlot} (${saved.branch}).`,
        roles: ["PATIENT"],
        phones: [saved.phone],
        includeAllBranchesForRoles: [],
        data: { type: "PATIENT_APPOINTMENT_BOOKED", appointmentId: String(saved.id || "") },
      }),
    ]);

    return NextResponse.json({ success: true, appointment: saved });
  } catch (error: any) {
    const isConflict = error.message?.includes("already fully booked");
    const isValidation = error.message?.includes("required") || error.message?.includes("Invalid phone");
    const status = isConflict ? 409 : isValidation ? 400 : 500;
    return NextResponse.json(
      { success: false, error: error.message || "Failed to create appointment" },
      { status }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, id, status, orderedIds, appointmentDate, timeSlot } = body;

    if (action === "REORDER" && Array.isArray(orderedIds)) {
      await appointmentService.reorderAppointments(orderedIds);
      return NextResponse.json({ success: true });
    }

    if (action === "UPDATE_STATUS" && id && status) {
      const updated = await appointmentService.updateAppointmentStatus(id, status);
      if (updated && String(status).toUpperCase() === "CANCELLED") {
        await Promise.allSettled([
          sendAppointmentCancelledSms({
            mobile: updated.phone,
            patientName: updated.patientName,
            doctorName: updated.doctorName || "Consultant Doctor",
            date: updated.appointmentDate,
            timeSlot: updated.timeSlot,
            branch: updated.branch,
          }),
          sendWhatsAppAppointmentCancelled({
            mobile: updated.phone,
            patientName: updated.patientName,
            doctorName: updated.doctorName || "Consultant Doctor",
            date: updated.appointmentDate,
            timeSlot: updated.timeSlot,
            branch: updated.branch,
          }),
        ]);
      }
      return NextResponse.json({ success: !!updated, appointment: updated });
    }

    if (action === "RESCHEDULE" && id && appointmentDate && timeSlot) {
      const { doctorId, doctorName, consultationMode, branch } = body;
      const updated = await appointmentService.rescheduleAppointment(
        id,
        appointmentDate,
        timeSlot,
        doctorId,
        doctorName,
        consultationMode,
        branch
      );
      if (updated) {
        await Promise.allSettled([
          sendAppointmentRescheduledSms({
            mobile: updated.phone,
            patientName: updated.patientName,
            doctorName: updated.doctorName || doctorName || "Consultant Doctor",
            date: updated.appointmentDate,
            timeSlot: updated.timeSlot,
            branch: updated.branch,
          }),
          sendWhatsAppAppointmentRescheduled({
            mobile: updated.phone,
            patientName: updated.patientName,
            doctorName: updated.doctorName || doctorName || "Consultant Doctor",
            date: updated.appointmentDate,
            timeSlot: updated.timeSlot,
            branch: updated.branch,
          }),
        ]);
      }
      return NextResponse.json({ success: !!updated, appointment: updated });
    }

    if (action === "UPDATE_SOURCE") {
      const { regId, phone, patientName, source, changedByRole, changedByName } = body;
      if (!source || !String(source).trim()) {
        return NextResponse.json({ success: false, error: "Source is required." }, { status: 400 });
      }
      const result = await patientService.updatePatientSource({
        regId,
        phone,
        patientName,
        newSource: String(source).trim(),
        changedByRole,
        changedByName,
      });
      if (!result.success && result.locked) {
        return NextResponse.json(
          {
            success: false,
            locked: true,
            error: result.error,
            sourceLogs: result.sourceLogs,
            sourceLockedForStaff: true,
          },
          { status: 403 }
        );
      }
      return NextResponse.json(result);
    }

    return NextResponse.json({ success: false, error: "Invalid action" }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update appointments" },
      { status: 500 }
    );
  }
}

