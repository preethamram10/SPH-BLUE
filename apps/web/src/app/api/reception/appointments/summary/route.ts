import { NextRequest, NextResponse } from "next/server";
import { appointmentService } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawBranch = searchParams.get("branch");
    const date = searchParams.get("date") || undefined;

    const isExplicitAll =
      rawBranch === "ALL" || rawBranch === "All Branches" || rawBranch?.toLowerCase() === "all";
    let cleanBranch = (rawBranch || "").replace(/Spiritual Homeopathy/gi, "").trim();
    if (!isExplicitAll && (!cleanBranch || cleanBranch.toLowerCase() === "clinic")) {
      cleanBranch = "Kphb Branch";
    }

    const branch = isExplicitAll ? undefined : cleanBranch;

    // Fast undecorated list lookup (runs in < 1ms), excluding Old Rx historical placeholders
    const rawList = await appointmentService.getAppointments(branch, date, undefined, false, false);
    const list = rawList.filter((a) => !(a as any).isHistorical);

    let waiting = 0;
    let inConsultation = 0;
    let collectFee = 0;
    let completed = 0;
    let optedFollowUp = 0;
    let notOptedFollowUp = 0;

    for (const a of list) {
      const status = (a.status || "").toUpperCase();
      const isFeeDone =
        a.isFeeCollected === true ||
        (typeof a.totalPaid === "number" && a.totalPaid > 0 && status === "COMPLETED");

      if (isFeeDone || status === "COMPLETED") {
        completed++;
      } else if (status === "COLLECT_FEE" || status === "PAYMENT_PENDING") {
        collectFee++;
      } else if (status === "IN_CONSULTATION" || status === "ACTIVE") {
        inConsultation++;
      } else {
        waiting++;
      }

      // Only strictly future mid-cycle (IN-DUR) inherited follow-ups are skipped; expired/due inherited follow-ups go to Not Opted
      const fuRaw = String(a.followUpDate || "").trim();
      const fuParts = fuRaw.split(/[-/]/);
      const fuYmd =
        fuParts.length === 3
          ? fuParts[0].length === 4
            ? `${fuParts[0]}-${fuParts[1].padStart(2, "0")}-${fuParts[2].padStart(2, "0")}`
            : `${fuParts[2]}-${fuParts[1].padStart(2, "0")}-${fuParts[0].padStart(2, "0")}`
          : "";
      const apptParts = String(a.appointmentDate || date || "").trim().split(/[-/]/);
      const apptYmd =
        apptParts.length === 3
          ? apptParts[0].length === 4
            ? `${apptParts[0]}-${apptParts[1].padStart(2, "0")}-${apptParts[2].padStart(2, "0")}`
            : `${apptParts[2]}-${apptParts[1].padStart(2, "0")}-${apptParts[0].padStart(2, "0")}`
          : date || "";
      const isInheritedExpired = Boolean((a as any).inheritedFollowUp && (!fuYmd || fuYmd <= apptYmd));

      if (!(a as any).inheritedFollowUp) {
        if (
          (a as any).isFollowUpBooked ||
          (a as any).followUpOpted === true ||
          (a.followUpDate && a.followUpDate.trim().length > 0)
        ) {
          optedFollowUp++;
        } else {
          notOptedFollowUp++;
        }
      } else if (isInheritedExpired) {
        notOptedFollowUp++;
      }
    }

    return NextResponse.json({
      success: true,
      branch: cleanBranch,
      date,
      summary: {
        total: list.length,
        waiting,
        inConsultation,
        collectFee,
        completed,
        optedFollowUp,
        notOptedFollowUp,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch appointment summary" },
      { status: 500 }
    );
  }
}
