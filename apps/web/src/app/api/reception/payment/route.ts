import { NextRequest, NextResponse } from "next/server";
import { appointmentService } from "@spiritualhomeo/database";
import { sendConsultationCompletedNotifications } from "@/lib/paymentNotifications";
import { sendFcmNotification } from "@/lib/fcm";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      appointmentId,
      paymentType,
      consultationFee,
      medicineFee,
      dietPlanFee,
      dietFee,
      otherCharges,
      totalAmountDue,
      paymentMethod,
      paymentMode,
      medicinesList,
      medicines,
      medicineDuration,
      discountApproved,
      discount,
      discountReason,
      discountNotes,
      discountStatus,
      totalPaid,
      invoiceId,
      hasPackage,
      packageInstallmentPaid,
      isRegularBilling,
      skipPackagePayment,
      splitDetails,
      payLaterAmount,
      previousDuePaid,
      dueDate,
      payLaterNotes,
      preConsultationPayment,
    } = body;

    if (!appointmentId) {
      return NextResponse.json(
        { success: false, error: "Appointment ID is required." },
        { status: 400 }
      );
    }

    // Verify appointment exists
    const appt = await appointmentService.getAppointmentById(appointmentId);
    if (!appt) {
      return NextResponse.json(
        { success: false, error: "Appointment record not found." },
        { status: 404 }
      );
    }

    const isOnlineAppt = String(appt.consultationMode || "").toLowerCase().includes("online");
    const isPreConsultOnline =
      Boolean(preConsultationPayment) &&
      isOnlineAppt &&
      appt.status !== "COMPLETED";

    const isTelecallerPrePaid = Boolean((appt as any).telecallerConsultationPaid);
    const telecallerConsultAmt = Number((appt as any).telecallerConsultationFee || appt.consultationFee || 0);

    // Prescription validation: must have at least 1 prescription image unless already completed, exempt, or Online pre-consultation payment
    const rxImages = appt.prescriptionImages || [];
    const isExempt =
      isPreConsultOnline ||
      isTelecallerPrePaid ||
      Boolean((appt as any).hasPackage) ||
      Boolean((appt as any).activePackage) ||
      Boolean(hasPackage) ||
      Boolean(isRegularBilling) ||
      Boolean(appt.isSentToReception) ||
      Boolean(appt.prescriptionText && String(appt.prescriptionText).trim()) ||
      Boolean(appt.diagnosisNotes) ||
      (Array.isArray(medicinesList) && medicinesList.length > 0) ||
      (Array.isArray(medicines) && medicines.length > 0);

    if (rxImages.length === 0 && !appt.isFeeCollected && appt.status !== "COMPLETED" && !isExempt) {
      return NextResponse.json(
        {
          success: false,
          error: "Upload Prescription to Collect Fee (Mandatory). Please upload or draw a prescription first.",
          requiresPrescription: true,
        },
        { status: 400 }
      );
    }

    const effectiveMedicines = Array.isArray(medicinesList) && medicinesList.length > 0
      ? medicinesList
      : Array.isArray(medicines)
      ? medicines
      : [];

    const effectiveDietFee = typeof dietPlanFee === "number"
      ? dietPlanFee
      : typeof dietFee === "number"
      ? dietFee
      : parseFloat(dietFee || dietPlanFee) || 0;

    const effectiveDiscount = typeof discountApproved === "number" && discountApproved > 0
      ? discountApproved
      : typeof discount === "number"
      ? discount
      : parseFloat(discount) || 0;

    const finalMethod = (paymentMethod || paymentMode || "Counter UPI") as any;
    const isSendToApp =
      String(finalMethod).trim().toLowerCase() === "send pay to app" ||
      String(finalMethod).trim().toUpperCase() === "SEND_TO_APP";

    if (isSendToApp) {
      const pendingAppt = await appointmentService.sendBillToPatientApp(appointmentId, {
        paymentType: paymentType || (hasPackage ? "package" : "consult_and_med"),
        consultationFee: typeof consultationFee === "number" ? consultationFee : parseFloat(consultationFee) || 0,
        medicineFee: typeof medicineFee === "number" ? medicineFee : parseFloat(medicineFee) || 0,
        dietPlanFee: effectiveDietFee,
        otherCharges: typeof otherCharges === "number" ? otherCharges : parseFloat(otherCharges) || 0,
        discount: effectiveDiscount,
        discountApproved: effectiveDiscount,
        discountReason: discountReason || discountNotes || "",
        discountNotes: discountNotes || discountReason || "",
        discountStatus: discountStatus || (effectiveDiscount > 0 ? "APPROVED" : "NONE"),
        totalAmountDue: typeof totalAmountDue === "number" ? totalAmountDue : parseFloat(totalAmountDue) || 0,
        medicinesList: effectiveMedicines,
        medicines: effectiveMedicines,
        medicineDuration:
          paymentType === "consult_and_med" ||
          paymentType === "split" ||
          effectiveMedicines.length > 0 ||
          (Number(medicineFee) || 0) > 0
            ? (medicineDuration || "1 Month")
            : undefined,
      });

      if (!pendingAppt) {
        return NextResponse.json(
          { success: false, error: "Failed to send bill to Patient App." },
          { status: 500 }
        );
      }

      const billAmt = pendingAppt.totalAmountDue || totalAmountDue || 0;
      sendFcmNotification({
        title: "Payment Request Received",
        body: `Please pay ₹${billAmt} for your consultation at ${pendingAppt.branch || "Clinic"} in the Patient App.`,
        roles: ["PATIENT"],
        phones: [pendingAppt.phone],
        includeAllBranchesForRoles: [],
        data: { type: "PATIENT_PAYMENT_REQUEST", appointmentId: String(pendingAppt.id || "") },
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        pendingAppPayment: true,
        message: `Bill of ₹${billAmt} sent to Patient App!`,
        appointment: pendingAppt,
      });
    }

    const rawConsultFee = typeof consultationFee === "number" ? consultationFee : parseFloat(consultationFee) || 0;
    const rawMedFee = typeof medicineFee === "number" ? medicineFee : parseFloat(medicineFee) || 0;
    const rawOtherCharges = typeof otherCharges === "number" ? otherCharges : parseFloat(otherCharges) || 0;
    const rawTotalDue = typeof totalAmountDue === "number" ? totalAmountDue : parseFloat(totalAmountDue) || 0;
    const rawTotalPaid = typeof totalPaid === "number" ? totalPaid : rawTotalDue;

    const finalConsultFee = isTelecallerPrePaid ? telecallerConsultAmt : rawConsultFee;
    const finalTotalDue = isTelecallerPrePaid
      ? Math.max(finalConsultFee, body.completeConsultationOnly ? finalConsultFee : finalConsultFee + rawTotalDue)
      : rawTotalDue;
    const finalTotalPaid = isTelecallerPrePaid
      ? Math.max(finalConsultFee, body.completeConsultationOnly ? finalConsultFee : finalConsultFee + rawTotalPaid)
      : rawTotalPaid;

    const updated = await appointmentService.recordAppointmentPayment(appointmentId, {
      paymentType: paymentType || (hasPackage ? "package" : "consult_and_med"),
      consultationFee: finalConsultFee,
      medicineFee: rawMedFee,
      dietPlanFee: effectiveDietFee,
      otherCharges: rawOtherCharges,
      totalAmountDue: finalTotalDue,
      paymentMethod: finalMethod,
      paymentMode: finalMethod,
      medicinesList: effectiveMedicines,
      medicines: effectiveMedicines,
      medicineDuration:
        paymentType === "consult_and_med" ||
        paymentType === "split" ||
        effectiveMedicines.length > 0 ||
        rawMedFee > 0
          ? (medicineDuration || "1 Month")
          : undefined,
      discount: effectiveDiscount,
      discountApproved: effectiveDiscount,
      discountReason: discountReason || discountNotes || "",
      discountNotes: discountNotes || discountReason || "",
      discountStatus: discountStatus || (effectiveDiscount > 0 ? "APPROVED" : "NONE"),
      totalPaid: finalTotalPaid,
      invoiceId: invoiceId || `INV-${Date.now().toString().slice(-6)}`,
      hasPackage,
      packageInstallmentPaid,
      isRegularBilling,
      skipPackagePayment,
      splitDetails,
      payLaterAmount: typeof payLaterAmount === "number" ? payLaterAmount : parseFloat(payLaterAmount) || 0,
      previousDuePaid: typeof previousDuePaid === "number" ? previousDuePaid : parseFloat(previousDuePaid) || 0,
      dueDate,
      payLaterNotes,
      preConsultationPayment: isPreConsultOnline,
    } as any);

    if (!updated) {
      return NextResponse.json(
        { success: false, error: "Failed to record payment." },
        { status: 500 }
      );
    }

    const paidAmt = updated.totalPaid ?? totalAmountDue ?? 0;
    const paidVia = (updated as any).paymentMode || updated.paymentMethod || paymentMode || paymentMethod || "UPI";

    sendFcmNotification({
      title: "Fee Collected ✓",
      body: `${updated.patientName || "Patient"} paid ₹${paidAmt} via ${paidVia} (${updated.branch || "Clinic"})`,
      roles: ["RECEPTION", "STAFF", "HR"],
      branch: updated.branch,
      includeAllBranchesForRoles: ["HR"],
      data: { type: "PAYMENT_COMPLETED", appointmentId: String(updated.id || "") },
    }).catch(() => {});

    sendFcmNotification({
      title: isPreConsultOnline ? "Payment Completed ✓" : "Appointment & Payment Completed ✓",
      body: isPreConsultOnline
        ? `Payment of ₹${paidAmt} received for your consultation. Thank you!`
        : `Your appointment is completed and payment of ₹${paidAmt} received. Thank you for visiting Spiritual Homeopathy!`,
      roles: ["PATIENT"],
      phones: [updated.phone],
      includeAllBranchesForRoles: [],
      data: { type: isPreConsultOnline ? "PATIENT_PAYMENT_COMPLETED" : "PATIENT_APPOINTMENT_COMPLETED", appointmentId: String(updated.id || "") },
    }).catch(() => {});

    if (isPreConsultOnline) {
      return NextResponse.json({
        success: true,
        preConsultationPayment: true,
        message: `Fee of ₹${totalAmountDue} collected! You can now start the Online consultation.`,
        appointment: updated,
      });
    }

    await sendConsultationCompletedNotifications(updated);

    return NextResponse.json({
      success: true,
      message: `Payment of ₹${totalAmountDue} confirmed! Consultation completed.`,
      appointment: updated,
    });
  } catch (error: any) {
    console.error("Payment API error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to process payment." },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const appointmentId = req.nextUrl.searchParams.get("appointmentId") || "";
    if (!appointmentId) {
      return NextResponse.json({ success: false, error: "appointmentId is required." }, { status: 400 });
    }
    const appt = await appointmentService.getAppointmentById(appointmentId);
    if (!appt) {
      return NextResponse.json({ success: false, error: "Appointment not found." }, { status: 404 });
    }
    const isPaid =
      Boolean(appt.isFeeCollected) ||
      String(appt.status || "").toUpperCase() === "COMPLETED";

    return NextResponse.json({
      success: true,
      paid: isPaid,
      pendingAppPayment: Boolean((appt as any).pendingAppPayment),
      status: appt.status,
      totalPaid: appt.totalPaid ?? appt.totalAmountDue ?? 0,
      paymentMethod: appt.paymentMethod,
      invoiceId: (appt as any).invoiceId,
      appointment: appt,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to check payment status." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const appointmentId = req.nextUrl.searchParams.get("appointmentId") || "";
    if (!appointmentId) {
      return NextResponse.json({ success: false, error: "appointmentId is required." }, { status: 400 });
    }
    const updated = await appointmentService.cancelPatientAppPayment(appointmentId);
    if (!updated) {
      return NextResponse.json({ success: false, error: "Appointment not found." }, { status: 404 });
    }
    return NextResponse.json({
      success: true,
      message: "Patient App payment request cancelled.",
      appointment: updated,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to cancel Patient App payment." },
      { status: 500 }
    );
  }
}

