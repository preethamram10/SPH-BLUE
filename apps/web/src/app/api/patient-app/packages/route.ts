import { NextRequest, NextResponse } from "next/server";
import { appointmentService, packageService } from "@spiritualhomeo/database";
import { verifyPatientAppToken } from "@/lib/patient-auth";

export const dynamic = "force-dynamic";

function computeDaysLeft(endDateStr?: string): number {
  if (!endDateStr) return 0;
  const end = new Date(endDateStr);
  if (Number.isNaN(end.getTime())) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  const diff = Math.ceil((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(0, diff);
}

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const decoded = verifyPatientAppToken(token);

    const phoneParam = req.nextUrl.searchParams.get("phone") || decoded?.phone || "";
    const clean10 = phoneParam.replace(/\D/g, "").slice(-10);

    if (clean10.length !== 10) {
      return NextResponse.json({ success: true, packages: [] });
    }

    const [allPackages, myAppointments] = await Promise.all([
      packageService.getAllPackageMembers(),
      appointmentService.getAppointmentsByPhone(clean10, false),
    ]);

    const myPackages = allPackages.filter(
      (p) => String(p.phone || "").replace(/\D/g, "").slice(-10) === clean10
    );

    const enriched = myPackages.map((pkg) => {
      const pkgReg = String(pkg.registrationId || "").trim().toUpperCase();
      const pkgNameNorm = String(pkg.patientName || "").trim().toLowerCase();
      const startIso = String(pkg.startDate || "").split("T")[0];
      const endIso = String(pkg.endDate || "").split("T")[0];

      const packageVisits = myAppointments
        .filter((a: any) => {
          if (a.isDeleted) return false;
          if (String(a.status || "").toUpperCase() !== "COMPLETED") return false;

          const aPhone = String(a.phone || "").replace(/\D/g, "").slice(-10);
          const aReg = String(a.registrationId || "").trim().toUpperCase();
          const aName = String(a.patientName || "").trim().toLowerCase();

          const sameProfile =
            (pkgReg && aReg && pkgReg === aReg) ||
            (aPhone === clean10 && pkgNameNorm && aName === pkgNameNorm);
          if (!sameProfile) return false;

          const isExplicitPkg =
            Boolean(a.hasPackage) ||
            String(a.paymentType || "").toLowerCase() === "package" ||
            String(a.packageName || "").trim().length > 0;
          const aDate = String(a.appointmentDate || "").split("T")[0];
          const inWindow =
            Boolean(startIso && endIso && aDate && aDate >= startIso && aDate <= endIso);

          return isExplicitPkg || inWindow;
        })
        .map((a: any) => ({
          id: a.id,
          token: a.token,
          appointmentDate: a.appointmentDate,
          timeSlot: a.timeSlot,
          doctorName: a.doctorName || "Clinic Specialist",
          branch: a.consultationMode === "Online" ? "Online" : a.branch || "Clinic",
          diseases: a.diseases || "",
        }));

      return {
        ...pkg,
        daysLeft: computeDaysLeft(pkg.endDate),
        visitCount: packageVisits.length,
        packageVisits,
      };
    });

    return NextResponse.json({ success: true, packages: enriched });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch packages" },
      { status: 500 }
    );
  }
}
