import { NextRequest, NextResponse } from "next/server";
import { crmSettingsService } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

function maskSecret(val: string): string {
  if (!val) return "";
  if (val.length <= 8) return "••••••••";
  return `${val.slice(0, 4)}••••${val.slice(-4)}`;
}

export async function GET() {
  try {
    const meta = await crmSettingsService.getMetaSettings();
    return NextResponse.json({
      success: true,
      webhookUrl: "https://apps.spiritualhomeoclinic.com/api/webhooks/meta-leads",
      settings: {
        appId: meta.appId || "",
        hasAppSecret: Boolean(meta.appSecret),
        appSecretMasked: maskSecret(meta.appSecret),
        verifyToken: meta.verifyToken || "sph_meta_2027",
        hasSystemUserToken: Boolean(meta.systemUserToken),
        systemUserTokenMasked: maskSecret(meta.systemUserToken),
        subscribedPages: meta.subscribedPages || [],
        updatedAt: meta.updatedAt || null,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to load Meta settings" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, appId, appSecret, verifyToken, systemUserToken } = body;

    if (action === "save") {
      const current = await crmSettingsService.getMetaSettings();
      const updated = await crmSettingsService.saveMetaSettings({
        appId: appId !== undefined ? String(appId).trim() : current.appId,
        appSecret:
          appSecret && !String(appSecret).includes("••••")
            ? String(appSecret).trim()
            : current.appSecret,
        verifyToken: verifyToken !== undefined ? String(verifyToken).trim() : current.verifyToken,
        systemUserToken:
          systemUserToken && !String(systemUserToken).includes("••••")
            ? String(systemUserToken).trim()
            : current.systemUserToken,
      });

      return NextResponse.json({
        success: true,
        message: "Meta CRM settings saved.",
        settings: {
          appId: updated.appId,
          hasAppSecret: Boolean(updated.appSecret),
          appSecretMasked: maskSecret(updated.appSecret),
          verifyToken: updated.verifyToken,
          hasSystemUserToken: Boolean(updated.systemUserToken),
          systemUserTokenMasked: maskSecret(updated.systemUserToken),
          subscribedPages: updated.subscribedPages || [],
        },
      });
    }

    const meta = await crmSettingsService.getMetaSettings();
    const token =
      systemUserToken && !String(systemUserToken).includes("••••")
        ? String(systemUserToken).trim()
        : meta.systemUserToken;

    if (!token) {
      return NextResponse.json(
        { success: false, error: "System User Token is required first." },
        { status: 400 }
      );
    }

    if (action === "test_and_subscribe") {
      const pagesRes = await fetch(
        `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token&access_token=${encodeURIComponent(
          token
        )}`
      );
      const pagesData = await pagesRes.json();
      if (!pagesRes.ok || pagesData?.error) {
        return NextResponse.json(
          {
            success: false,
            error: pagesData?.error?.message || "Failed to fetch Meta Pages with this token.",
          },
          { status: 400 }
        );
      }

      const pages: Array<{ id: string; name: string; access_token?: string }> = Array.isArray(
        pagesData?.data
      )
        ? pagesData.data
        : [];

      const subscribed: Array<{ id: string; name: string; subscribedAt: string }> = [];
      const failed: Array<{ id: string; name: string; error: string }> = [];

      for (const page of pages) {
        const pageToken = page.access_token || token;
        try {
          const subRes = await fetch(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(
              page.id
            )}/subscribed_apps?subscribed_fields=leadgen&access_token=${encodeURIComponent(
              pageToken
            )}`,
            { method: "POST" }
          );
          const subJson = await subRes.json();
          if (subRes.ok && subJson?.success) {
            subscribed.push({
              id: page.id,
              name: page.name,
              subscribedAt: new Date().toISOString(),
            });
          } else {
            failed.push({
              id: page.id,
              name: page.name,
              error: subJson?.error?.message || "Subscribe failed",
            });
          }
        } catch (err: any) {
          failed.push({ id: page.id, name: page.name, error: err.message || "Network error" });
        }
      }

      await crmSettingsService.saveMetaSettings({ subscribedPages: subscribed });

      return NextResponse.json({
        success: true,
        pagesFound: pages.length,
        subscribed,
        failed,
        message: `Connected ${pages.length} Page(s), subscribed ${subscribed.length} to leadgen.`,
      });
    }

    return NextResponse.json({ success: false, error: "Invalid action" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Meta integration error" },
      { status: 500 }
    );
  }
}

