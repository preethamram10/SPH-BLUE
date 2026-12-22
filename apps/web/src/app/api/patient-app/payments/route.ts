import { NextRequest, NextResponse } from "next/server";
import { appointmentService } from "@spiritualhomeo/database";
import { verifyPatientAppToken } from "@/lib/patient-auth";
import { getRazorpayAuthHeader } from "@/utils/razorpay";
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
      return NextResponse.json({ success: true, pendingBills: [] });
    }

    const mine = await appointmentService.getAppointmentsByPhone(clean10, false);
    const pendingBills = mine.filter(
      (a: any) =>
        Boolean(a.pendingAppPayment) &&
        !a.isFeeCollected &&
        String(a.status || "").toUpperCase() !== "COMPLETED"
    );

    return NextResponse.json({ success: true, pendingBills });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch pending bills" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, appointmentId, paymentLinkId } = body;

    if (!appointmentId) {
      return NextResponse.json(
        { success: false, error: "Appointment ID is required." },
        { status: 400 }
      );
    }

    const appt = await appointmentService.getAppointmentById(String(appointmentId));
    if (!appt) {
      return NextResponse.json(
        { success: false, error: "Appointment not found." },
        { status: 404 }
      );
    }

    if (action === "create_link") {
      const amount = Number(appt.totalAmountDue ?? body.amount ?? 0);
      if (!amount || amount <= 0) {
        return NextResponse.json(
          { success: false, error: "Invalid bill amount." },
          { status: 400 }
        );
      }

      const amountInPaise = Math.round(amount * 100);
      const cleanPhone = String(appt.phone || "").replace(/\D/g, "").slice(-10);

      const plinkRes = await fetch("https://api.razorpay.com/v1/payment_links", {
        method: "POST",
        headers: {
          Authorization: getRazorpayAuthHeader(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: amountInPaise,
          currency: "INR",
          upi_link: true,
          description: `Spiritual Homeopathy - ${appt.patientName} (${appt.branch || "Clinic"})`,
          customer: {
            name: appt.patientName || "Patient",
            contact: cleanPhone.length === 10 ? `+91${cleanPhone}` : undefined,
            email: (appt as any).email || "payments@spiritualhomeoclinic.com",
          },
          notify: { sms: false, email: false, whatsapp: false },
          options: {
            checkout: {
              readonly: {
                contact: true,
                email: true,
                name: true,
              },
            },
          },
          notes: {
            appointment_id: appt.id,
            patient_name: appt.patientName,
            source: "patient_app",
          },
        }),
      });

      const plinkJson = await plinkRes.json();
      if (!plinkRes.ok || !plinkJson.short_url) {
        return NextResponse.json(
          {
            success: false,
            error: plinkJson?.error?.description || "Unable to create Razorpay payment link.",
          },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        paymentLinkId: plinkJson.id,
        paymentLinkUrl: plinkJson.short_url,
        amount,
      });
    }

    if (action === "verify") {
      if (!paymentLinkId) {
        return NextResponse.json(
          { success: false, error: "paymentLinkId is required." },
          { status: 400 }
        );
      }

      const statusRes = await fetch(`https://api.razorpay.com/v1/payment_links/${paymentLinkId}`, {
        headers: { Authorization: getRazorpayAuthHeader() },
      });
      const statusJson = await statusRes.json();

      if (!statusRes.ok) {
        return NextResponse.json(
          { success: false, error: statusJson?.error?.description || "Unable to verify payment." },
          { status: 400 }
        );
      }

      if (statusJson.status !== "paid") {
        return NextResponse.json({
          success: true,
          paid: false,
          razorpayStatus: statusJson.status,
          message: "Payment is still pending. Please complete payment in Razorpay.",
        });
      }

      const paidAmount =
        typeof statusJson.amount_paid === "number" && statusJson.amount_paid > 0
          ? statusJson.amount_paid / 100
          : Number(appt.totalAmountDue || 0);

      const updated = await appointmentService.recordAppointmentPayment(appt.id, {
        consultationFee: appt.consultationFee || 0,
        medicineFee: appt.medicineFee || 0,
        dietPlanFee: appt.dietPlanFee || 0,
        otherCharges: (appt as any).otherCharges || 0,
        totalAmountDue: appt.totalAmountDue || paidAmount,
        paymentMethod: "ONLINE_UPI",
        medicinesList: appt.medicinesList || [],
        medicines: appt.medicines || appt.medicinesList || [],
        medicineDuration: (appt as any).medicineDuration || "1 Month",
        discount: (appt as any).discount || 0,
        discountApproved: (appt as any).discountApproved || 0,
        discountReason: (appt as any).discountReason || "",
        discountNotes: (appt as any).discountNotes || "",
        discountStatus: (appt as any).discountStatus || "NONE",
        totalPaid: paidAmount,
        invoiceId: (appt as any).invoiceId || `INV-${Date.now().toString().slice(-6)}`,
        razorpayPaymentId: statusJson.payments?.[0]?.payment_id || statusJson.id,
        razorpayPaymentLinkId: paymentLinkId,
        pendingAppPayment: false,
      } as any);

      sendFcmNotification({
        title: "Payment Completed ✓",
        body: `Payment of ₹${paidAmount} received for ${appt.patientName || "your appointment"}. Thank you!`,
        roles: ["PATIENT"],
        phones: [appt.phone || ""],
        includeAllBranchesForRoles: [],
        data: { type: "PATIENT_PAYMENT_COMPLETED", appointmentId: String(appt.id || "") },
      }).catch(() => {});

      sendFcmNotification({
        title: "Patient App Payment Received ✓",
        body: `${appt.patientName || "Patient"} paid ₹${paidAmount} via Patient App (${updated?.branch || appt.branch || "Clinic"})`,
        roles: ["RECEPTION", "STAFF", "HR"],
        branch: updated?.branch || appt.branch,
        includeAllBranchesForRoles: ["HR"],
        data: { type: "PAYMENT_COMPLETED", appointmentId: String(appt.id || "") },
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        paid: true,
        appointment: updated,
      });
    }

    return NextResponse.json({ success: false, error: "Invalid action." }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Payment request failed" },
      { status: 500 }
    );
  }
}
