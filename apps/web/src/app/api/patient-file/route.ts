import { NextRequest, NextResponse } from "next/server";
import { appointmentService, matchPatientProfile, packageService } from "@spiritualhomeo/database";
import { sendConsultationCompletedNotifications } from "@/lib/paymentNotifications";
import { sendFcmNotification } from "@/lib/fcm";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ success: false, error: "Appointment ID is required" }, { status: 400 });
    }

    let appt = await appointmentService.getAppointmentById(id);
    if (!appt) {
      // Fallback: check if id is a registrationId (only match by phone if id is purely a 10-digit phone)
      const allAppts = await appointmentService.getAppointments(undefined, undefined, undefined, false, false);
      const cleanSearch = id.trim().toUpperCase();
      const digitsOnly = id.replace(/\D/g, "");
      const isPurePhone = /^\d{10}$/.test(digitsOnly) && digitsOnly === id.trim();
      const matches = allAppts
        .filter((a) => !a.isDeleted && (
          (a.registrationId || "").trim().toUpperCase() === cleanSearch ||
          (isPurePhone && (a.phone || "").replace(/\D/g, "").slice(-10) === digitsOnly)
        ))
        .sort((a, b) => (b.appointmentDate || "").localeCompare(a.appointmentDate || ""));
      if (matches.length > 0) {
        appt = matches[0];
      }
    }

    if (!appt) {
      return NextResponse.json({ success: false, error: "Patient record not found" }, { status: 404 });
    }

    // Get all visits for THIS specific patient profile only (isolated by registrationId/name, NOT shared by phone)
    const all = await appointmentService.getAppointments(undefined, undefined, undefined, false, false);
    const allPatientVisits = all.filter(
      (a) => !a.isDeleted && matchPatientProfile(a, appt)
    );

    // Compute total paid across all visits of this patient profile
    let totalLifetimePaid = 0;
    allPatientVisits.forEach((v) => {
      const isPaid = Boolean(v.isFeeCollected || v.paidAt || v.status === "COMPLETED");
      let paidForVisit = 0;
      if (typeof v.totalPaid === "number" && v.totalPaid > 0) {
        paidForVisit = v.totalPaid;
      } else if (isPaid) {
        const due = typeof v.totalAmountDue === "number" && v.totalAmountDue > 0
          ? v.totalAmountDue
          : (v.consultationFee || 0) + (v.medicineFee || 0) + (v.dietPlanFee || 0);
        const discount = v.discountApproved || v.discount || 0;
        const payLater = v.payLaterAmount || 0;
        paidForVisit = Math.max(0, due - discount - payLater);
      }
      if (v.previousDuePaid && v.previousDuePaid > 0) {
        paidForVisit += v.previousDuePaid;
      }
      totalLifetimePaid += paidForVisit;
    });

    // History visits: include only completed/paid visits (or historical old entries) — never uncompleted/unpaid visits
    const historyVisits = allPatientVisits
      .filter((a) => Boolean(a.isFeeCollected) || a.status === "COMPLETED" || Boolean(a.paidAt) || Boolean((a as any).isOldEntry) || Boolean((a as any).isHistorical))
      .sort((a, b) => {
        const dtA = a.appointmentDate || a.createdAt || "";
        const dtB = b.appointmentDate || b.createdAt || "";
        return dtB.localeCompare(dtA);
      });

    const activePkg = await packageService.getPackageByProfile(appt.registrationId || appt.phone, appt.patientName);

    const rawFollowUp = appt.followUpDate || (appt as any).activeFollowUpDate || "";
    const normApptDate = (appt.appointmentDate || appt.createdAt?.slice(0, 10) || "").slice(0, 10);
    const toYMD = (d: string) => {
      const m = d.trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
      return m ? `${m[3]}-${m[2]}-${m[1]}` : d.trim();
    };
    const apptYMD = toYMD(normApptDate);
    const fuYMD = toYMD(rawFollowUp);
    const effectiveFollowUpDate =
      rawFollowUp && (!/^\d{4}-\d{2}-\d{2}$/.test(fuYMD) || !/^\d{4}-\d{2}-\d{2}$/.test(apptYMD) || apptYMD <= fuYMD)
        ? rawFollowUp
        : "";

    return NextResponse.json({
      success: true,
      patientFile: {
        ...appt,
        visitBadge: appt.visitBadge,
        followUpDate: effectiveFollowUpDate,
        totalVisits: allPatientVisits.length,
        totalPaid: totalLifetimePaid,
        visitPaidAmount:
          typeof appt.totalPaid === "number" && appt.totalPaid > 0
            ? appt.totalPaid
            : appt.totalAmountDue || appt.consultationFee || 0,
        activePackage: activePkg || null,
        hasPackage: !!activePkg,
        packageName: activePkg?.packageName || "",
        history: historyVisits.map((h) => {
          const isPaid = Boolean(h.isFeeCollected || h.paidAt || h.status === "COMPLETED");
          const consultationFee = h.consultationFee || 0;
          const medicineFee = h.medicineFee || 0;
          const dietPlanFee = h.dietPlanFee || 0;
          const discount = h.discountApproved || h.discount || 0;
          const totalAmountDue = typeof h.totalAmountDue === "number" && h.totalAmountDue > 0
            ? h.totalAmountDue
            : consultationFee + medicineFee + dietPlanFee;
          const totalPaid = typeof h.totalPaid === "number" && h.totalPaid > 0
            ? h.totalPaid
            : isPaid
            ? Math.max(0, totalAmountDue - discount - (h.payLaterAmount || 0))
            : 0;

          return {
            id: h.id,
            isCurrent: h.id === appt.id,
            token: h.token || "",
            date: h.appointmentDate,
            timeSlot: h.timeSlot || "",
            doctorName: h.doctorName || "",
            branch: h.branch || "",
            status: h.status,
            isFeeCollected: isPaid,
            diagnosisNotes: h.diagnosisNotes || h.notes || "",
            consultationFee,
            medicineFee,
            medicinesList: h.medicinesList || [],
            medicineDuration: h.medicineDuration || "",
            dietPlan: h.dietPlan || "",
            dietPlanFee,
            discount,
            totalAmountDue,
            totalPaid,
            payLaterAmount: h.payLaterAmount || 0,
            pendingBalance: h.pendingBalance || 0,
            paymentMethod: h.paymentMethod || (isPaid ? "CASH" : ""),
            invoiceId: h.invoiceId || "",
            paidAt: h.paidAt || "",
            followUpDate: h.followUpDate || "",
            followUpInterval: h.followUpInterval || "",
            prescriptionImages: h.prescriptionImages || [],
            prescriptionText: h.prescriptionText || "",
          };
        }),
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load patient file" },
      { status: 500 }
    );
  }
}
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      id,
      diagnosisNotes,
      prescriptionText,
      prescriptionImages,
      sharedMediaLinks,
      followUpInterval,
      followUpDate,
      consultationFee,
      dietPlan,
      dietPlanFee,
      sendToReception,
      markCompleted,
    } = body;
    if (!id) {
      return NextResponse.json({ success: false, error: "Appointment ID is required" }, { status: 400 });
    }
    const existing = await appointmentService.getAppointmentById(id);
    const alreadyPaid = Boolean(existing?.isFeeCollected || existing?.telecallerConsultationPaid);

    const updated = await appointmentService.updatePatientFile(id, {
      diagnosisNotes,
      prescriptionText,
      prescriptionImages,
      sharedMediaLinks,
      followUpInterval,
      followUpDate,
      consultationFee: alreadyPaid
        ? existing?.consultationFee
        : typeof consultationFee === "string"
          ? parseFloat(consultationFee) || 0
          : consultationFee,
      dietPlan,
      dietPlanFee: alreadyPaid
        ? existing?.dietPlanFee
        : typeof dietPlanFee === "string"
          ? parseFloat(dietPlanFee) || 0
          : dietPlanFee,
      isSentToReception: alreadyPaid ? false : true,
      status: alreadyPaid ? "COMPLETED" : "COLLECT_FEE",
    });

    if (!updated) {
      return NextResponse.json({ success: false, error: "Failed to update patient file" }, { status: 404 });
    }

    if (alreadyPaid) {
      await sendConsultationCompletedNotifications(updated);
      sendFcmNotification({
        title: "Appointment Completed ✓",
        body: `Your consultation at ${updated.branch || "Spiritual Homeopathy"} is completed. Thank you!`,
        roles: ["PATIENT"],
        phones: [updated.phone],
        includeAllBranchesForRoles: [],
        data: { type: "PATIENT_APPOINTMENT_COMPLETED", appointmentId: String(updated.id || "") },
      }).catch(() => {});
    }

    if (dietPlan && String(dietPlan).trim().length > 0) {
      sendFcmNotification({
        title: "Diet Plan Shared ✓",
        body: "Your personalized diet plan has been updated in the Spiritual Homeopathy app.",
        roles: ["PATIENT"],
        phones: [updated.phone],
        includeAllBranchesForRoles: [],
        data: { type: "PATIENT_DIET_PLAN", appointmentId: String(updated.id || "") },
      }).catch(() => {});
    }

    if (updated.followUpDate && updated.followUpDate !== existing?.followUpDate) {
      sendFcmNotification({
        title: "Follow-Up Scheduled ✓",
        body: `Your next follow-up is scheduled for ${updated.followUpDate}.`,
        roles: ["PATIENT"],
        phones: [updated.phone],
        includeAllBranchesForRoles: [],
        data: { type: "PATIENT_FOLLOW_UP_UPDATED", appointmentId: String(updated.id || "") },
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      appointment: updated,
      message: alreadyPaid
        ? "Consultation & prescription completed! Receipt SMS sent."
        : sendToReception
          ? "Prescription and notes sent to Reception for fee collection!"
          : "Patient file saved successfully.",
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to save patient file" },
      { status: 500 }
    );
  }
}

