import { NextRequest, NextResponse } from "next/server";
import { appointmentService, decorateAppointmentWithVisitInfo } from "@spiritualhomeo/database";
import { sendAppointmentRescheduledSms } from "@/lib/sms";
import { sendWhatsAppAppointmentRescheduled } from "@/lib/whatsapp";
import { sendConsultationCompletedNotifications } from "@/lib/paymentNotifications";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawDoc = searchParams.get("doctorName") || searchParams.get("doctorId");

    // Strict doctor scoping guard:
    // If doctorName is missing or empty, do NOT leak all appointments across the clinic.
    // Return empty list unless caller explicitly requested "ALL" or "All Doctors" (e.g. Admin portal).
    const isAllDocs = rawDoc === "All Doctors" || rawDoc === "ALL" || rawDoc?.toLowerCase() === "all";
    if (!rawDoc || rawDoc.trim() === "") {
      return NextResponse.json({ success: true, appointments: [] });
    }
    const doctorName = isAllDocs ? undefined : rawDoc.trim();

    const rawBranch = searchParams.get("branch") || undefined;
    const branch = (rawBranch && rawBranch !== "All Branches" && rawBranch !== "ALL") ? rawBranch : undefined;
    const rawDate = searchParams.get("date");
    const date = (rawDate && rawDate !== "ALL" && rawDate !== "All Dates" && rawDate.toLowerCase() !== "all") ? rawDate : undefined;

    // Fetch appointments strictly for this doctor (no branch restriction by default)
    const includeHistorical = searchParams.get("includeHistorical") === "true";
    const rawAppointments = await appointmentService.getAppointments(branch, date, doctorName);
    let appointments = includeHistorical
      ? rawAppointments
      : rawAppointments.filter((a) => !(a as any).isHistorical);

    // If viewing a specific date (e.g. Today), also include any active IN_CONSULTATION appointments for this doctor from past dates
    if (date) {
      const allDocAppts = await appointmentService.getAppointments(branch, undefined, doctorName, false, false);
      const activeUnfinishedFromPast = allDocAppts.filter(
        (a) => a.status === "IN_CONSULTATION" && !appointments.some((x) => x.id === a.id)
      );
      if (activeUnfinishedFromPast.length > 0) {
        appointments = [...activeUnfinishedFromPast.map((a) => decorateAppointmentWithVisitInfo(a)), ...appointments];
      }
    }
    return NextResponse.json({ success: true, appointments });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch doctor appointments" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, action, status, orderedIds, appointmentDate, timeSlot } = body;

    // 1. REORDER QUEUE
    if (action === "REORDER" && Array.isArray(orderedIds)) {
      await appointmentService.reorderAppointments(orderedIds);
      return NextResponse.json({ success: true });
    }

    // 2. RESCHEDULE APPOINTMENT
    if (action === "RESCHEDULE" && id && appointmentDate && timeSlot) {
      const { doctorId, doctorName } = body;
      const updated = await appointmentService.rescheduleAppointment(id, appointmentDate, timeSlot, doctorId, doctorName);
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

    // 3. STATUS UPDATES
    if (!id) {
      return NextResponse.json({ success: false, error: "Appointment ID is required" }, { status: 400 });
    }

    const existing = await appointmentService.getAppointmentById(id);
    const alreadyPaid = Boolean(existing?.isFeeCollected);

    let targetStatus = status;
    if (action === "START_CONSULTATION") {
      targetStatus = "IN_CONSULTATION";
    } else if (action === "COMPLETE_CONSULTATION" || action === "SEND_TO_RECEPTION") {
      targetStatus = alreadyPaid ? "COMPLETED" : "COLLECT_FEE";
    }

    const updated = await appointmentService.updateAppointmentStatus(id, targetStatus || "IN_CONSULTATION");
    if (!updated) {
      return NextResponse.json({ success: false, error: "Appointment not found or failed to update" }, { status: 404 });
    }

    if (targetStatus === "COLLECT_FEE") {
      await appointmentService.updatePatientFile(id, { isSentToReception: true, status: "COLLECT_FEE" });
    } else if (targetStatus === "COMPLETED" && alreadyPaid) {
      await sendConsultationCompletedNotifications(updated);
    }

    return NextResponse.json({
      success: true,
      appointment: updated,
      message: `Status updated to ${targetStatus}`,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update appointment status" },
      { status: 500 }
    );
  }
}
