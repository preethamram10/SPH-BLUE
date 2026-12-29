import { NextRequest, NextResponse } from "next/server";
import { patientAppUserService, patientService } from "@spiritualhomeo/database";
import { signPatientAppToken, verifyPatientAppToken } from "@/lib/patient-auth";
import { issueOtpForPhone, verifyOtpForPhone, TEMP_TEST_OTP_ENABLED } from "@/lib/otpStore";
import { sendOtpSms } from "@/lib/sms";
export const dynamic = "force-dynamic";
function normalizeIndianMobile(raw: unknown): string {
  return String(raw || "").replace(/\D/g, "").slice(-10);
}
/**
 * Isolated Patient App Authentication API
 * Completely independent from Staff App & Web Admin/HR auth, cookies, and tables.
 */
export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const decoded = verifyPatientAppToken(token);

    if (!decoded) {
      return NextResponse.json({ authenticated: false, error: "Unauthorized" }, { status: 401 });
    }

    const user = await patientAppUserService.findById(decoded.patientUserId);
    if (!user || user.isDeleted) {
      return NextResponse.json({ authenticated: false, error: "Account not found" }, { status: 401 });
    }

    const clinicProfiles = await patientService.getProfilesByPhone(user.phone);
    const resolvedRegId = user.patientRegId || clinicProfiles[0]?.regId;

    return NextResponse.json({
      authenticated: true,
      patient: {
        id: user.id,
        patientName: user.name,
        phone: user.phone,
        address: user.address,
        registrationId: resolvedRegId,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { authenticated: false, error: err.message || "Session check failed" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, phone, otp, name, address } = body;

    const cleanPhone = normalizeIndianMobile(phone);
    if (cleanPhone.length !== 10) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid 10-digit mobile number." },
        { status: 400 }
      );
    }

    // 0. Send real 4-digit SMS OTP for Patient App (default 1234 for demo/review number 8374062188)
    if (action === "send_otp") {
      if (cleanPhone === "8374062188") {
        return NextResponse.json({
          success: true,
          message: "4-digit OTP sent to your mobile number.",
          expiresInSeconds: 120,
          attemptsUsed: 1,
          maxAttempts: 3,
        });
      }

      const issued = issueOtpForPhone(cleanPhone);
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

      if (!TEMP_TEST_OTP_ENABLED) {
        const smsResult = await sendOtpSms(cleanPhone, issued.otp);
        if (!smsResult.ok) {
          console.warn("[Patient App OTP Send] SMS gateway response:", smsResult);
        }
      }

      return NextResponse.json({
        success: true,
        message: "4-digit OTP sent to your mobile number.",
        expiresInSeconds: issued.expiresInSeconds,
        attemptsUsed: issued.attemptsUsed,
        maxAttempts: issued.maxAttempts,
      });
    }

    // 1. Verify OTP & check whether this mobile number is already registered in Patient App
    if (action === "verify_otp") {
      const isDefaultDemoUser = cleanPhone === "8374062188" && String(otp || "").trim() === "1234";
      if (!isDefaultDemoUser) {
        const otpCheck = verifyOtpForPhone(cleanPhone, String(otp || "").trim());
        if (!otpCheck.valid) {
          return NextResponse.json(
            { success: false, error: otpCheck.error || "Invalid or expired OTP." },
            { status: 401 }
          );
        }
      }

      let existing = await patientAppUserService.findByPhone(cleanPhone);
      if (existing && (existing.isDeleted || existing.deletionScheduledAt)) {
        return NextResponse.json({
          success: true,
          isNewUser: true,
          phone: cleanPhone,
        });
      }
      const clinicProfiles = await patientService.getProfilesByPhone(cleanPhone);

      if (!existing && clinicProfiles.length > 0) {
        const primary = clinicProfiles[0];
        existing = await patientAppUserService.registerUser({
          phone: cleanPhone,
          name: primary.name || "Patient",
          address: primary.branch || "Clinic Patient",
          patientRegId: primary.regId,
        });
      }

      if (!existing) {
        return NextResponse.json({
          success: true,
          isNewUser: true,
          phone: cleanPhone,
        });
      }

      await patientAppUserService.touchLogin(existing.id);

      const resolvedRegId = existing.patientRegId || clinicProfiles[0]?.regId;
      if (resolvedRegId && !existing.patientRegId) {
        existing = await patientAppUserService.registerUser({
          phone: existing.phone,
          name: existing.name,
          address: existing.address,
          patientRegId: resolvedRegId,
        });
      }

      const token = signPatientAppToken({
        patientUserId: existing.id,
        phone: existing.phone,
        name: existing.name,
      });

      return NextResponse.json({
        success: true,
        isNewUser: false,
        token,
        patient: {
          id: existing.id,
          patientName: existing.name,
          phone: existing.phone,
          address: existing.address,
          registrationId: resolvedRegId,
        },
        profiles: clinicProfiles.map((p) => ({
          id: p.id,
          registrationId: p.regId,
          patientName: p.name,
          phone: p.phone,
          branch: p.branch,
          diseases: p.diseases || "",
        })),
      });
    }

    // 2. Register a new Patient App user (stored in isolated patient_app_users_store.json)
    if (action === "register") {
      const cleanName = String(name || "").trim();
      const cleanAddress = String(address || "").trim();

      if (!cleanName) {
        return NextResponse.json(
          { success: false, error: "Please enter your full name." },
          { status: 400 }
        );
      }
      if (!cleanAddress) {
        return NextResponse.json(
          { success: false, error: "Please enter your address." },
          { status: 400 }
        );
      }

      const created = await patientAppUserService.registerUser({
        phone: cleanPhone,
        name: cleanName,
        address: cleanAddress,
      });

      const token = signPatientAppToken({
        patientUserId: created.id,
        phone: created.phone,
        name: created.name,
      });

      return NextResponse.json({
        success: true,
        isNewUser: false,
        token,
        patient: {
          id: created.id,
          patientName: created.name,
          phone: created.phone,
          address: created.address,
          registrationId: created.patientRegId,
        },
      });
    }

    if (action === "delete_account") {
      if (cleanPhone.length !== 10) {
        return NextResponse.json(
          { success: false, error: "Valid 10-digit mobile number is required." },
          { status: 400 }
        );
      }
      const result = await patientAppUserService.requestAccountDeletion(cleanPhone);
      return NextResponse.json({
        success: true,
        deletionScheduledAt: result.deletionScheduledAt,
        message:
          "Your Patient App account is scheduled for deletion in 1 hour. Your clinic visit history and medical records remain safely saved.",
      });
    }

    return NextResponse.json({ success: false, error: "Invalid action" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Authentication failed" },
      { status: 500 }
    );
  }
}
