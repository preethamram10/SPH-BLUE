import { NextResponse } from "next/server";
import { staffDailyWorkService } from "@spiritualhomeo/database";
import { sendFcmNotification } from "@/lib/fcm";

function getISTDateString(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      staffId,
      staffName,
      branch,
      date,
      totalCalls,
      followUps,
      contacts,
      gReviews,
      videoReviews,
      workNotes,
      digitalWork,
    } = body;

    if (!staffId) {
      return NextResponse.json({ success: false, error: "staffId is required" }, { status: 400 });
    }

    const reportDate = date || getISTDateString();
    const existing = await staffDailyWorkService.getTodayReport(String(staffId), reportDate);
    if (existing) {
      return NextResponse.json(
        {
          success: false,
          alreadySubmitted: true,
          error: "Daily work report has already been submitted for today.",
          report: existing,
        },
        { status: 409 }
      );
    }

    const saved = await staffDailyWorkService.submitReport({
      staffId: String(staffId),
      staffName: staffName || "Staff Member",
      branch: branch || "KPHB Branch",
      date: reportDate,
      totalCalls: Number(totalCalls) || 0,
      followUps: Number(followUps) || 0,
      contacts: Number(contacts) || 0,
      gReviews: Number(gReviews) || 0,
      videoReviews: Number(videoReviews) || 0,
      workNotes: String(digitalWork ?? workNotes ?? "").trim(),
      submittedAt: new Date().toISOString(),
    });

    sendFcmNotification({
      title: "Daily Work Report Submitted",
      body: `${saved.staffName} from ${saved.branch} submitted the daily work report.`,
      roles: ["HR"],
      includeAllBranchesForRoles: ["HR", "ADMIN"],
      data: {
        type: "STAFF_DAILY_WORK",
        staffId: saved.staffId,
        date: saved.date,
      },
    }).catch(() => {});

    return NextResponse.json({ success: true, ...saved, report: saved });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || "Failed to submit daily work" }, { status: 500 });
  }
}
