import { NextRequest, NextResponse } from "next/server";
import {
  getRazorpayConfig,
  saveRazorpayConfig,
  resetRazorpayConfig,
} from "@/utils/razorpay";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const cfg = getRazorpayConfig();
    return NextResponse.json({
      success: true,
      settings: {
        keyId: cfg.keyId,
        keySecret: cfg.keySecret,
        vpa: cfg.vpa,
        merchantName: cfg.merchantName,
        updatedAt: cfg.updatedAt || null,
        updatedBy: cfg.updatedBy || null,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load Razorpay settings" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const keyId = String(body.keyId || "").trim();
    const keySecret = String(body.keySecret || "").trim();
    const vpa = String(body.vpa || "").trim();
    const merchantName = String(body.merchantName || "").trim();
    const verifyWithRazorpay = body.verify !== false;

    if (!keyId || !keyId.startsWith("rzp_")) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid Razorpay Key ID starting with rzp_." },
        { status: 400 }
      );
    }
    if (!keySecret) {
      return NextResponse.json(
        { success: false, error: "Razorpay Key Secret is required." },
        { status: 400 }
      );
    }

    if (verifyWithRazorpay) {
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
      const testRes = await fetch("https://api.razorpay.com/v1/orders?count=1", {
        headers: { Authorization: `Basic ${auth}` },
        cache: "no-store",
      });
      if (!testRes.ok) {
        const errData = await testRes.json().catch(() => ({}));
        return NextResponse.json(
          {
            success: false,
            error:
              errData?.error?.description ||
              `Razorpay rejected these keys (HTTP ${testRes.status}). Keys were NOT saved.`,
          },
          { status: 400 }
        );
      }
    }

    const updated = saveRazorpayConfig({
      keyId,
      keySecret,
      vpa: vpa || undefined,
      merchantName: merchantName || undefined,
      updatedBy: "Admin",
    });

    return NextResponse.json({ success: true, settings: updated });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to save Razorpay settings" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const settings = resetRazorpayConfig();
    return NextResponse.json({ success: true, settings });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to reset Razorpay settings" },
      { status: 500 }
    );
  }
}
