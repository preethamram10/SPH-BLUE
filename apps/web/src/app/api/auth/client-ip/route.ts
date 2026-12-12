import { NextResponse } from "next/server";
import { extractClientIp } from "@/lib/receptionGeo";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ip = extractClientIp(req);
  return NextResponse.json({ success: true, ip });
}
