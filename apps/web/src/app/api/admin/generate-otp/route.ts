import { NextRequest, NextResponse } from "next/server";
import { employeeService, branchService } from "@spiritualhomeo/database";
import { clearAdminOtpAck, getAdminOtpStatus, issueAdminOtpForPhone } from "@/lib/otpStore";
import { requireRoleSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

const ALLOWED_CATEGORIES = new Set(["DOCTOR", "STAFF", "TELECALLER", "RECEPTION", "HR"]);

export async function GET(req: NextRequest) {
  const auth = requireRoleSession(req, ["ADMIN", "HR"]);
  if (auth.error) return auth.error;
  try {
    const [allEmployees, allBranches] = await Promise.all([
      employeeService.getAllEmployees(),
      branchService.getAllBranches(),
    ]);

    const activeStaff = allEmployees
      .filter((e: any) => {
        if (e.isDeleted) return false;
        const cat = String(e.category || "").toUpperCase();
        return ALLOWED_CATEGORIES.has(cat);
      })
      .map((e: any) => {
        const otpStatus = getAdminOtpStatus(e.phone || "");
        return {
          id: e.id,
          name: e.name,
          phone: e.phone || "",
          category: String(e.category || "STAFF").toUpperCase(),
          branchName: e.branchName || "All Branches",
          telecallerId: e.telecallerId || "",
          accessRevoked: Boolean(e.accessRevoked),
          activeOtp: otpStatus.active
            ? {
                otp: otpStatus.otp,
                expiresAt: otpStatus.expiresAt,
                expiresInSeconds: otpStatus.expiresInSeconds,
              }
            : null,
          loginAck: otpStatus.acknowledged
            ? {
                usedOtp: otpStatus.usedOtp,
                usedAt: otpStatus.usedAt,
              }
            : null,
        };
      });

    // Also include Branch Reception login numbers (from Branch Management)
    const seenPhones = new Set(
      activeStaff.map((s: any) => String(s.phone || "").replace(/\D/g, "").slice(-10)).filter(Boolean)
    );
    const branchReceptions = (allBranches || [])
      .filter((b: any) => {
        const p = String((b as any).receptionPhone || b.phone || "").replace(/\D/g, "").slice(-10);
        return p.length >= 10 && !seenPhones.has(p);
      })
      .map((b: any) => {
        const phone = String((b as any).receptionPhone || b.phone || "").trim();
        const otpStatus = getAdminOtpStatus(phone);
        return {
          id: `branch-reception-${b.id || b.name}`,
          name: `${b.name} Reception`,
          phone,
          category: "RECEPTION",
          branchName: b.name || "Clinic",
          telecallerId: "",
          accessRevoked: false,
          activeOtp: otpStatus.active
            ? {
                otp: otpStatus.otp,
                expiresAt: otpStatus.expiresAt,
                expiresInSeconds: otpStatus.expiresInSeconds,
              }
            : null,
          loginAck: otpStatus.acknowledged
            ? {
                usedOtp: otpStatus.usedOtp,
                usedAt: otpStatus.usedAt,
              }
            : null,
        };
      });

    const combined = [...activeStaff, ...branchReceptions];

    return NextResponse.json({
      success: true,
      employees: combined,
      totalCount: combined.length,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load employees" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = requireRoleSession(req, ["ADMIN", "HR"]);
  if (auth.error) return auth.error;
  try {
    const body = await req.json();
    const action = String(body?.action || "generate").toLowerCase();
    const employeeId = String(body?.employeeId || "").trim();
    const rawPhone = String(body?.phone || "").trim();

    if (action === "clear_ack") {
      if (rawPhone) clearAdminOtpAck(rawPhone);
      return NextResponse.json({ success: true });
    }

    if (!employeeId && !rawPhone) {
      return NextResponse.json(
        { success: false, error: "Employee selection is required." },
        { status: 400 }
      );
    }

    const [allEmployees, allBranches] = await Promise.all([
      employeeService.getAllEmployees(),
      branchService.getAllBranches(),
    ]);
    const cleanTarget10 = rawPhone.replace(/\D/g, "").slice(-10);

    const emp = allEmployees.find(
      (e: any) =>
        !e.isDeleted &&
        ALLOWED_CATEGORIES.has(String(e.category || "").toUpperCase()) &&
        ((employeeId && e.id === employeeId) ||
          (cleanTarget10 && String(e.phone || "").replace(/\D/g, "").slice(-10) === cleanTarget10))
    );

    const branchRec = !emp
      ? (allBranches || []).find((b: any) => {
          const bId = `branch-reception-${b.id || b.name}`;
          const bPhone10 = String((b as any).receptionPhone || b.phone || "").replace(/\D/g, "").slice(-10);
          return (employeeId && bId === employeeId) || (cleanTarget10 && bPhone10 === cleanTarget10);
        })
      : null;

    if (!emp && !branchRec) {
      return NextResponse.json(
        { success: false, error: "Active employee or branch reception not found." },
        { status: 404 }
      );
    }

    if (emp && (emp as any).accessRevoked) {
      return NextResponse.json(
        { success: false, error: "Access is currently revoked for this employee." },
        { status: 403 }
      );
    }

    const targetPhone = emp ? (emp.phone || rawPhone) : String((branchRec as any).receptionPhone || branchRec?.phone || rawPhone);
    const issued = issueAdminOtpForPhone(targetPhone);
    if (!issued.allowed || !issued.otp) {
      return NextResponse.json(
        { success: false, error: issued.error || "Unable to generate OTP." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      employeeId: emp ? emp.id : `branch-reception-${branchRec?.id || branchRec?.name}`,
      name: emp ? emp.name : `${branchRec?.name} Reception`,
      phone: targetPhone,
      otp: issued.otp,
      expiresAt: issued.expiresAt,
      expiresInSeconds: issued.expiresInSeconds,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to generate OTP" },
      { status: 500 }
    );
  }
}
