import { NextRequest, NextResponse } from "next/server";
import { issueOtpForPhone, TEMP_TEST_OTP_ENABLED } from "@/lib/otpStore";
import { sendOtpSms } from "@/lib/sms";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const phone = String(body?.phone || "").trim();

    const issued = issueOtpForPhone(phone);
    if (!issued.allowed || !issued.otp) {
      return NextResponse.json(
        {
          success: false,
          error: issued.error || "Unable to send OTP.",
          retryAfterSeconds: issued.retryAfterSeconds,
        },
        { status: issued.retryAfterSeconds ? 429 : 400 }
      );
    }

    if (!TEMP_TEST_OTP_ENABLED && !issued.isAdminGenerated) {
      const smsResult = await sendOtpSms(phone, issued.otp);
      if (!smsResult.ok) {
        console.warn("[OTP Send] SMS gateway response:", smsResult);
      }
    }

    return NextResponse.json({
      success: true,
      message: issued.isAdminGenerated
        ? "Admin-generated OTP is active for this number. Please enter the OTP shared by Admin."
        : "4-digit OTP sent to your registered mobile number.",
      expiresInSeconds: issued.expiresInSeconds,
      attemptsUsed: issued.attemptsUsed,
      maxAttempts: issued.maxAttempts,
      isAdminGenerated: Boolean(issued.isAdminGenerated),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to send OTP" },
      { status: 500 }
    );
  }
}
