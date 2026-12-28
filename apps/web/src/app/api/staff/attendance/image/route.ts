import { NextRequest, NextResponse } from "next/server";
import { fetchAttendanceImageFromS3 } from "@/utils/s3Upload";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const rawUrl = req.nextUrl.searchParams.get("url") || "";
    if (!rawUrl) {
      return NextResponse.json({ error: "Missing url parameter" }, { status: 400 });
    }

    const result = await fetchAttendanceImageFromS3(rawUrl);
    if (!result) {
      return NextResponse.json({ error: "Attendance image not found" }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        "Content-Type": result.contentType,
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load attendance image" },
      { status: 500 }
    );
  }
}
