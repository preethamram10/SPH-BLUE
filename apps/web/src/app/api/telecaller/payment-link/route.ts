import { NextRequest, NextResponse } from "next/server";
import { getRazorpayAuthHeader } from "@/utils/razorpay";
import { appointmentService } from "@spiritualhomeo/database";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      appointmentId,
      amount,
      patientName,
      phone,
      telecallerId,
      telecallerName,
    } = body;

    if (!appointmentId) {
      return NextResponse.json({ error: "appointmentId is required" }, { status: 400 });
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return NextResponse.json({ error: "Valid consultation amount (> 0) is required" }, { status: 400 });
    }

    const existing = await appointmentService.getAppointmentById(String(appointmentId));
    if (!existing) {
      return NextResponse.json({ error: "Appointment not found" }, { status: 404 });
    }
    if (existing.telecallerConsultationPaid || existing.isFeeCollected || existing.status === "COMPLETED") {
      return NextResponse.json(
        { error: "Appointment is already paid/completed. Cannot send a new payment link." },
        { status: 400 }
      );
    }

    const cleanPhone = String(phone || existing.phone || "").replace(/\D/g, "").slice(-10);
    const displayPatient = String(patientName || existing.patientName || "Patient").trim();
    const amountInPaise = Math.round(numericAmount * 100);

    const authHeader = getRazorpayAuthHeader();
    const payload = {
      amount: amountInPaise,
      currency: "INR",
      accept_partial: false,
      description: `Consultation Fee - ${displayPatient} (${existing.token || appointmentId})`,
      customer: {
        name: displayPatient,
        contact: cleanPhone.length === 10 ? `+91${cleanPhone}` : undefined,
      },
      notify: {
        sms: false,
        email: false,
      },
      reminder_enable: false,
      notes: {
        appointmentId: String(existing.id),
        token: String(existing.token || ""),
        type: "TELECALLER_PRE_CONSULTATION",
        telecallerId: String(telecallerId || existing.bookedByTelecallerId || ""),
        telecallerName: String(telecallerName || existing.bookedByTelecallerName || ""),
      },
    };

    const res = await fetch("https://api.razorpay.com/v1/payment_links", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authHeader,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(
        { error: data?.error?.description || "Failed to create Razorpay payment link", details: data },
        { status: res.status }
      );
    }

    const updated = await appointmentService.updateTelecallerPayment(String(existing.id), {
      telecallerConsultationFee: numericAmount,
      telecallerPaymentLinkId: data.id,
      telecallerPaymentLinkUrl: data.short_url,
      telecallerPaymentStatus: existing.telecallerConsultationPaid ? "PAID" : "PENDING",
    });

    return NextResponse.json({
      success: true,
      paymentLinkId: data.id,
      shortUrl: data.short_url,
      amount: numericAmount,
      appointment: updated,
    });
  } catch (error: any) {
    console.error("Telecaller create payment link error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to generate payment link" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const appointmentId = searchParams.get("appointmentId") || "";
    const paymentLinkIdParam = searchParams.get("paymentLinkId") || "";

    if (!appointmentId) {
      return NextResponse.json({ error: "appointmentId is required" }, { status: 400 });
    }

    const existing = await appointmentService.getAppointmentById(appointmentId);
    if (!existing) {
      return NextResponse.json({ error: "Appointment not found" }, { status: 404 });
    }

    if (existing.telecallerConsultationPaid || existing.isFeeCollected || existing.status === "COMPLETED") {
      return NextResponse.json({
        success: true,
        isPaid: true,
        completedByReception: !existing.telecallerConsultationPaid,
        amount:
          existing.telecallerConsultationFee ||
          existing.totalPaid ||
          existing.consultationFee ||
          0,
        paymentId:
          existing.telecallerPaymentId ||
          (existing as any).razorpayPaymentId ||
          existing.invoiceId ||
          "",
        paidAt: existing.telecallerPaidAt || existing.paidAt || "",
        appointment: existing,
      });
    }

    const plinkId = paymentLinkIdParam || existing.telecallerPaymentLinkId || "";
    if (!plinkId || !plinkId.startsWith("plink_")) {
      return NextResponse.json({
        success: true,
        isPaid: false,
        status: existing.telecallerPaymentStatus || "NONE",
        appointment: existing,
      });
    }

    const authHeader = getRazorpayAuthHeader();
    const res = await fetch(`https://api.razorpay.com/v1/payment_links/${plinkId}`, {
      method: "GET",
      headers: {
        Authorization: authHeader,
      },
      cache: "no-store",
    });

    const plink = await res.json();
    if (!res.ok) {
      return NextResponse.json(
        { error: plink?.error?.description || "Failed to check Razorpay payment link status" },
        { status: res.status }
      );
    }

    const isPaid = plink.status === "paid" || (Number(plink.amount_paid || 0) > 0);
    if (isPaid) {
      const paidAmount = (Number(plink.amount_paid || plink.amount) || 0) / 100 || existing.telecallerConsultationFee || 0;
      const paymentId = plink.payments?.[0]?.payment_id || `pay_${plinkId.slice(-8)}`;
      const paidAt = new Date().toISOString();

      const updated = await appointmentService.updateTelecallerPayment(String(existing.id), {
        telecallerConsultationPaid: true,
        telecallerConsultationFee: paidAmount,
        telecallerPaymentStatus: "PAID",
        telecallerPaymentId: paymentId,
        telecallerPaidAt: paidAt,
        consultationFee: paidAmount,
        isFeeCollected: true,
        paymentType: "consultation",
        paymentMethod: "Razorpay (Telecaller)",
        paymentMode: "UPI",
        totalAmountDue: paidAmount,
        totalPaid: paidAmount,
        paidAt,
        invoiceId: existing.invoiceId || `INV-${Date.now().toString().slice(-6)}`,
      });

      return NextResponse.json({
        success: true,
        isPaid: true,
        amount: paidAmount,
        paymentId,
        paidAt,
        appointment: updated,
      });
    }

    return NextResponse.json({
      success: true,
      isPaid: false,
      status: plink.status || "created",
      appointment: existing,
    });
  } catch (error: any) {
    console.error("Telecaller check payment link error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to check payment status" },
      { status: 500 }
    );
  }
}
