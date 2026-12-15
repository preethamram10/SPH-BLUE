import { NextRequest, NextResponse } from "next/server";
import { getRazorpayAuthHeader } from "@/utils/razorpay";
import { appointmentService } from "@spiritualhomeo/database";
import { sendFcmNotification } from "@/lib/fcm";

export const dynamic = "force-dynamic";

async function fetchRazorpayWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: { Authorization: getRazorpayAuthHeader() },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const qrId = searchParams.get("qrId") || "";
    const paymentLinkId = searchParams.get("paymentLinkId") || "";
    const orderId = searchParams.get("orderId") || "";
    const methodParam = searchParams.get("method") || "";
    const appointmentId = searchParams.get("appointmentId") || "";
    const amount = parseFloat(searchParams.get("amount") || "0");
    const targetPaise = Math.round(amount * 100);
    const forceVerify = searchParams.get("forceVerify") === "true";
    const skipDbWrite = searchParams.get("skipDbWrite") === "true";
    const preConsultationPayment = searchParams.get("preConsultationPayment") === "true";

    let isPaid = false;
    let paymentRecord: any = null;

    // 0A. Fast-path: If appointment is already marked paid with a Razorpay ID in DB, return immediately
    let existingAppt: any = null;
    if (appointmentId && !skipDbWrite) {
      try {
        existingAppt = await appointmentService.getAppointmentById(appointmentId);
        if (existingAppt?.isFeeCollected && (existingAppt as any)?.razorpayPaymentId) {
          return NextResponse.json({
            success: true,
            isPaid: true,
            payment: {
              id: (existingAppt as any).razorpayPaymentId,
              amount: existingAppt.totalPaid || amount,
              method: existingAppt.paymentMethod || "ONLINE_UPI",
              status: "captured",
            },
            appointment: existingAppt,
          });
        }
      } catch (apptErr) {
        console.warn("Pre-check appointment error:", apptErr);
      }
    }

    // 0B. Check Razorpay Order payments if orderId exists
    if (!isPaid && orderId && orderId.startsWith("order_")) {
      try {
        const orderRes = await fetchRazorpayWithTimeout(`https://api.razorpay.com/v1/orders/${orderId}/payments`);
        const orderPayments = await orderRes.json();
        const captured = (orderPayments.items || []).find(
          (p: any) => p.status === "captured" || p.status === "authorized" || p.captured === true
        );
        if (captured) {
          isPaid = true;
          paymentRecord = {
            id: captured.id,
            amount: captured.amount / 100,
            method: (captured.method || "card").toUpperCase(),
            status: "captured",
            createdAt: captured.created_at,
          };
        }
      } catch (orderErr) {
        console.warn("Check order payments error:", orderErr);
      }
    }

    // 1. Check Razorpay payment_links if paymentLinkId exists
    if (!isPaid && paymentLinkId && paymentLinkId.startsWith("plink_")) {
      try {
        const res = await fetchRazorpayWithTimeout(`https://api.razorpay.com/v1/payment_links/${paymentLinkId}`);
        const plink = await res.json();
        if (plink.status === "paid" || (plink.amount_paid && plink.amount_paid > 0)) {
          isPaid = true;
          paymentRecord = {
            id: plink.payments?.[0]?.payment_id || `pay_${paymentLinkId.slice(-8)}`,
            amount: (plink.amount_paid || plink.amount) / 100,
            method: "UPI",
            status: "captured",
          };
        }
      } catch (err) {
        console.warn("Check payment link error:", err);
      }
    }

    // 2. Check Razorpay qr_codes if qrId exists
    if (!isPaid && qrId && qrId.startsWith("qr_")) {
      try {
        const [qrRes, qrPayRes] = await Promise.all([
          fetchRazorpayWithTimeout(`https://api.razorpay.com/v1/payments/qr_codes/${qrId}`),
          fetchRazorpayWithTimeout(`https://api.razorpay.com/v1/payments/qr_codes/${qrId}/payments?count=10`),
        ]);
        const qrPayData = qrPayRes.ok ? await qrPayRes.json() : null;
        const qrCaptured = (qrPayData?.items || []).find(
          (p: any) => p.status === "captured" || p.status === "authorized" || p.captured === true
        );
        if (qrCaptured) {
          isPaid = true;
          paymentRecord = {
            id: qrCaptured.id,
            amount: qrCaptured.amount / 100,
            method: (qrCaptured.method || "upi").toUpperCase(),
            status: "captured",
            vpa: qrCaptured.vpa || qrCaptured.upi?.vpa || "Razorpay QR",
            createdAt: qrCaptured.created_at,
          };
        } else if (qrRes.ok) {
          const qr = await qrRes.json();
          if (
            qr.payments_count_received > 0 ||
            (qr.payments_amount_received && qr.payments_amount_received > 0) ||
            qr.close_reason === "paid"
          ) {
            isPaid = true;
            paymentRecord = {
              id: `pay_${qrId.slice(-8)}`,
              amount: (qr.payments_amount_received || qr.payment_amount || targetPaise) / 100,
              method: "UPI",
              status: "captured",
            };
          }
        }
      } catch (err) {
        console.warn("Check QR status error:", err);
      }
    }

    // 3. Check Live Razorpay Captured Payments under /v1/payments
    // Only match payments explicitly tagged with this appointmentId when a dedicated qr_/plink_/order_ exists,
    // so we never falsely auto-accept another patient's payment of the same amount.
    const hasSpecificRazorpayResource =
      (qrId && qrId.startsWith("qr_")) ||
      (paymentLinkId && paymentLinkId.startsWith("plink_")) ||
      (orderId && orderId.startsWith("order_"));

    if (!isPaid && targetPaise > 0) {
      try {
        const res = await fetchRazorpayWithTimeout("https://api.razorpay.com/v1/payments?count=25");
        const paymentsData = await res.json();
        const items: any[] = paymentsData.items || [];
        const nowSec = Math.floor(Date.now() / 1000);

        const isCardSearch = methodParam.toLowerCase() === "card";

        // Filter candidates first before querying DB so we don't load all appointments unnecessarily
        const candidates = items.filter((p: any) => {
          const isCaptured = p.status === "captured" || p.status === "authorized" || p.captured === true;
          if (!isCaptured) return false;

          const isTargetType = isCardSearch
            ? p.method === "card"
            : (p.method === "upi" || p.method === "qr" || p.description?.includes("QR"));
          if (!isTargetType) return false;

          if (Math.abs((p.amount || 0) - targetPaise) > 100) return false;

          const createdSec = p.created_at || 0;
          if (createdSec < nowSec - 900) return false;

          if (hasSpecificRazorpayResource) {
            if (!appointmentId || p.notes?.appointment_id !== appointmentId) {
              return false;
            }
          } else if (p.notes?.appointment_id && p.notes.appointment_id !== appointmentId) {
            return false;
          }

          return true;
        });

        let matched: any = null;
        if (candidates.length > 0) {
          const allAppts = await appointmentService.getAppointments();
          matched = candidates.find((p: any) => {
            const isAlreadyUsed = allAppts.some(
              (a) =>
                a.id !== appointmentId &&
                (a.invoiceId === p.id ||
                  (a as any).razorpayPaymentId === p.id ||
                  (a as any).paymentTxId === p.id ||
                  (a as any).splitDetails?.upiTxId === p.id)
            );
            return !isAlreadyUsed;
          });
        }

        if (matched) {
          isPaid = true;
          paymentRecord = {
            id: matched.id,
            amount: matched.amount / 100,
            method: (matched.method || (isCardSearch ? "card" : "upi")).toUpperCase(),
            status: "captured",
            vpa: matched.vpa || matched.upi?.vpa || (matched.method === "card" ? "Razorpay Card" : "Razorpay UPI"),
            createdAt: matched.created_at,
          };
        }
      } catch (payErr) {
        console.warn("Check live payments error:", payErr);
      }
    }

    // 4. If paid and appointmentId provided (and caller did not request skipDbWrite), record payment in database
    let updatedAppointment: any = null;
    if (isPaid && appointmentId && !skipDbWrite) {
      try {
        const appt = await appointmentService.getAppointmentById(appointmentId);
        if (appt && !appt.isFeeCollected && appt.status !== "COMPLETED") {
          const isCardPayment =
            (paymentRecord?.method || "").toUpperCase() === "CARD" ||
            methodParam.toLowerCase() === "card";
          const paidAmount = paymentRecord?.amount || amount || appt.totalAmountDue || 500;
          updatedAppointment = await appointmentService.recordAppointmentPayment(appointmentId, {
            totalPaid: paidAmount,
            totalAmountDue: paidAmount,
            paymentMethod: isCardPayment ? "CARD" : "ONLINE_UPI",
            paymentMode: isCardPayment ? "Card" : "UPI / QR Code",
            preConsultationPayment: preConsultationPayment && String(appt.consultationMode || "").toLowerCase().includes("online"),
            isFeeCollected: true,
            paidAt: new Date().toISOString(),
            invoiceId: `INV-${Date.now().toString().slice(-6)}`,
            razorpayPaymentId: paymentRecord?.id,
          } as any);
          if (updatedAppointment) {
            sendFcmNotification({
              title: "Fee Collected ✓",
              body: `${updatedAppointment.patientName || "Patient"} paid ₹${paidAmount} via ${isCardPayment ? "Card" : "UPI / QR Code"} (${updatedAppointment.branch || "Clinic"})`,
              roles: ["RECEPTION", "STAFF", "HR"],
              branch: updatedAppointment.branch,
              includeAllBranchesForRoles: ["HR"],
              data: { type: "PAYMENT_COMPLETED", appointmentId: String(updatedAppointment.id || "") },
            }).catch(() => {});
          }
        } else {
          updatedAppointment = appt;
        }
      } catch (dbErr) {
        console.error("DB record payment error after Razorpay verification:", dbErr);
      }
    }

    return NextResponse.json({
      success: true,
      isPaid,
      payment: paymentRecord,
      appointment: updatedAppointment,
    });
  } catch (error: any) {
    console.error("Check status error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to check status" },
      { status: 500 }
    );
  }
}