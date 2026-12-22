import { NextRequest, NextResponse } from "next/server";
import {
  appointmentService,
  patientService,
  registrationSequenceService,
  rewardsService,
} from "@spiritualhomeo/database";
import { verifyPatientAppToken } from "@/lib/patient-auth";
import { sendFcmNotification } from "@/lib/fcm";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const decoded = verifyPatientAppToken(token);

    const phoneParam = req.nextUrl.searchParams.get("phone") || decoded?.phone || "";
    const clean10 = phoneParam.replace(/\D/g, "").slice(-10);

    if (clean10.length !== 10) {
      return NextResponse.json({ success: true, appointments: [] });
    }

    const mine = await appointmentService.getAppointmentsByPhone(clean10, false);

    return NextResponse.json({ success: true, appointments: mine });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch appointments" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      patientName,
      phone,
      diseases,
      appointmentDate,
      timeSlot,
      source,
      consultationMode,
      branch,
      doctorId,
      doctorName,
      registrationId,
    } = body;

    const cleanName = String(patientName || "").trim();
    const cleanPhone = String(phone || "").replace(/\D/g, "").slice(-10);
    const cleanDiseases = String(diseases || "").trim();
    const cleanMode = String(consultationMode || "In-Clinic").trim();
    const rawBranch = String(branch || "KPHB Branch").trim();
    const cleanBranch =
      !rawBranch || rawBranch.toLowerCase() === "online" ? "KPHB Branch" : rawBranch;
    const cleanDate = String(appointmentDate || "").trim();
    const cleanSlot = String(timeSlot || "10:00 AM - 01:00 PM").trim();
    const cleanSource = String(source || "Patient App").trim();

    if (!cleanName) {
      return NextResponse.json(
        { success: false, error: "Patient name is required." },
        { status: 400 }
      );
    }
    if (cleanPhone.length !== 10) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid 10-digit phone number." },
        { status: 400 }
      );
    }
    if (!cleanDate) {
      return NextResponse.json(
        { success: false, error: "Please select an appointment date." },
        { status: 400 }
      );
    }

    const providedRegId = String(registrationId || "").trim().toUpperCase();
    let matchedPatient: any = providedRegId ? await patientService.getByRegId(providedRegId) : null;
    if (!matchedPatient && cleanPhone.length === 10) {
      const profilesByPhone = await patientService.getProfilesByPhone(cleanPhone);
      if (profilesByPhone.length > 0) {
        matchedPatient =
          profilesByPhone.find(
            (p: any) => String(p.name || "").trim().toLowerCase() === cleanName.toLowerCase()
          ) || (profilesByPhone.length === 1 ? profilesByPhone[0] : null);
      }
    }

    const regId = matchedPatient?.regId
      ? matchedPatient.regId
      : providedRegId || (await registrationSequenceService.getNextRegistrationId(cleanBranch));

    const finalIsReback = Boolean(matchedPatient);
    let resolvedMarketingSource = cleanSource || "Patient App";
    if (finalIsReback) {
      const srcInfo = patientService.resolveNextAppointmentSourceForProfile(regId, matchedPatient);
      resolvedMarketingSource = srcInfo.preserveOriginalSource
        ? srcInfo.nextAppointmentSource
        : cleanSource || "Old Patient";
    }

    const { pointsPerAppointment } = await rewardsService.getConfig();

    const created = await appointmentService.createAppointment({
      patientName: cleanName,
      phone: cleanPhone,
      registrationId: regId,
      diseases: cleanDiseases || "General Consultation",
      appointmentDate: cleanDate,
      timeSlot: cleanSlot,
      consultationMode: cleanMode === "Online" ? "Online" : "In-Clinic",
      branch: cleanBranch,
      doctorId: String(doctorId || "doc-1"),
      doctorName: String(doctorName || "Clinic Specialist"),
      marketingSource: resolvedMarketingSource,
      bookedVia: "PATIENT_APP",
      rewardPointsSnapshot: pointsPerAppointment,
      visitType: finalIsReback ? "REVISIT" : "NEW",
      isReback: finalIsReback,
    });

    sendFcmNotification({
      title: "Appointment Booked ✓",
      body: `Your appointment with ${created.doctorName || "Doctor"} is booked for ${created.appointmentDate} at ${created.timeSlot} (${created.branch}).`,
      roles: ["PATIENT"],
      phones: [cleanPhone],
      includeAllBranchesForRoles: [],
      data: { type: "PATIENT_APPOINTMENT_BOOKED", appointmentId: String(created.id || "") },
    }).catch(() => {});

    sendFcmNotification({
      title: `New Patient App Booking (${created.branch})`,
      body: `${created.patientName} booked ${created.consultationMode} with ${created.doctorName || "Doctor"} on ${created.appointmentDate} at ${created.timeSlot}.`,
      roles: ["RECEPTION"],
      branch: created.branch,
      includeAllBranchesForRoles: [],
      data: { type: "RECEPTION_NEW_APPOINTMENT", appointmentId: String(created.id || "") },
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      appointment: created,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Could not book appointment" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, action, appointmentDate, timeSlot, doctorId, doctorName, consultationMode, branch } = body;

    const cleanId = String(id || "").trim();
    if (!cleanId) {
      return NextResponse.json(
        { success: false, error: "Appointment ID is required." },
        { status: 400 }
      );
    }

    const existing = await appointmentService.getAppointmentById(cleanId);
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Appointment not found." },
        { status: 404 }
      );
    }

    if (action === "cancel") {
      const updated = await appointmentService.updateAppointmentStatus(existing.id, "CANCELLED");
      return NextResponse.json({ success: true, appointment: updated });
    }

    if (action === "reschedule") {
      const cleanDate = String(appointmentDate || "").trim();
      const cleanSlot = String(timeSlot || "").trim();
      if (!cleanDate || !cleanSlot) {
        return NextResponse.json(
          { success: false, error: "New appointment date and time slot are required." },
          { status: 400 }
        );
      }

      const targetMode =
        consultationMode !== undefined
          ? String(consultationMode).toLowerCase() === "online"
            ? "Online"
            : "In-Clinic"
          : String(existing.consultationMode || "In-Clinic");
      const targetBranch =
        branch !== undefined
          ? String(branch).trim()
          : targetMode === "Online"
            ? "Online"
            : existing.branch || "KPHB Branch";

      const isOnline = targetMode.toLowerCase() === "online";
      if (!isOnline) {
        const bookedCount = await appointmentService.getSlotBookedCount(
          targetBranch,
          cleanDate,
          doctorId || existing.doctorId || "",
          cleanSlot
        );
        const isSameSlot =
          existing.appointmentDate === cleanDate &&
          existing.timeSlot === cleanSlot &&
          String(existing.consultationMode || "").toLowerCase() !== "online";
        if (!isSameSlot && bookedCount >= 3) {
          return NextResponse.json(
            {
              success: false,
              error: `Slot "${cleanSlot}" is already full (${bookedCount}/3). Please choose another slot.`,
            },
            { status: 400 }
          );
        }
      }

      const updated = await appointmentService.rescheduleAppointment(
        existing.id,
        cleanDate,
        cleanSlot,
        doctorId || undefined,
        doctorName || undefined,
        targetMode,
        targetBranch
      );
      return NextResponse.json({ success: true, appointment: updated });
    }

    return NextResponse.json({ success: false, error: "Invalid action." }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Could not update appointment" },
      { status: 400 }
    );
  }
}
