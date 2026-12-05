import { sendPaymentReceiptSms, SMS_SERVICE_ENABLED } from "@/lib/sms";
import { sendWhatsAppPaymentAndFeedbackFlow, WHATSAPP_SERVICE_ENABLED } from "@/lib/whatsapp";
import { buildInvoicePDFBlob } from "@/utils/generateInvoicePDF";

export async function sendConsultationCompletedNotifications(appt: any): Promise<void> {
  if (!appt) return;
  if (!SMS_SERVICE_ENABLED && !WHATSAPP_SERVICE_ENABLED) return;
  let pdfBuffer: Buffer | undefined;
  try {
    const pdfBlob = buildInvoicePDFBlob(appt as any);
    pdfBuffer = Buffer.from(await pdfBlob.arrayBuffer());
  } catch (pdfErr) {
    console.warn("[Payment] Failed building invoice PDF for WhatsApp:", pdfErr);
  }

  await Promise.allSettled([
    sendPaymentReceiptSms({
      mobile: appt.phone,
      patientName: appt.patientName,
      amount: appt.totalPaid ?? appt.totalAmountDue ?? 0,
      receiptNo: appt.invoiceId || "N/A",
      date: appt.appointmentDate,
      branch: appt.branch,
    }),
    sendWhatsAppPaymentAndFeedbackFlow({
      mobile: appt.phone,
      patientName: appt.patientName,
      amount: appt.totalPaid ?? appt.totalAmountDue ?? 0,
      receiptNo: appt.invoiceId || "N/A",
      date: appt.appointmentDate,
      branch: appt.branch,
      pdfBuffer,
    }),
  ]);
}

