import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { crmLeadsService, crmSettingsService } from "@spiritualhomeo/database";

export const dynamic = "force-dynamic";

function extractMetaField(fieldData: Array<{ name: string; values: string[] }>, keys: string[]): string {
  for (const k of keys) {
    const found = fieldData.find((f) => f.name?.toLowerCase() === k.toLowerCase());
    if (found && Array.isArray(found.values) && found.values[0]) {
      return String(found.values[0]).trim();
    }
  }
  return "";
}

/**
 * Meta Webhook Verification (GET)
 * Meta calls this once when you click "Verify and Save" in App Dashboard -> Webhooks.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const meta = await crmSettingsService.getMetaSettings();
  const expectedToken = meta.verifyToken || process.env.META_VERIFY_TOKEN || "sph_meta_2027";

  if (mode === "subscribe" && token === expectedToken && challenge) {
    return new Response(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
}

/**
 * Meta Leadgen Webhook Receiver (POST)
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const meta = await crmSettingsService.getMetaSettings();

    // Verify X-Hub-Signature-256 when App Secret is configured
    const sigHeader = req.headers.get("x-hub-signature-256") || "";
    if (meta.appSecret && sigHeader) {
      const expectedSig =
        "sha256=" +
        crypto.createHmac("sha256", meta.appSecret).update(rawBody, "utf8").digest("hex");
      const a = Buffer.from(sigHeader);
      const b = Buffer.from(expectedSig);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        console.warn("[Meta Webhook] X-Hub-Signature-256 mismatch — check Meta App Secret in CRM settings.");
        return NextResponse.json({ success: false, error: "Invalid signature" }, { status: 403 });
      }
    }

    const payload = JSON.parse(rawBody || "{}");
    const entries = Array.isArray(payload?.entry) ? payload.entry : [];

    for (const entry of entries) {
      const pageId = String(entry?.id || "");
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];

      for (const change of changes) {
        if (change?.field !== "leadgen") continue;
        const val = change?.value || {};
        const leadgenId = String(val.leadgen_id || "");
        const formId = String(val.form_id || "");
        if (!leadgenId) continue;

        let name = "Meta Lead";
        let phone = "";
        let email = "";
        let city = "";
        let condition = "";
        let campaignName = "";
        let adName = "";
        let pageName = "";
        let source: "Facebook" | "Instagram" = "Facebook";
        const rawFields: Record<string, string> = {};

        const matchedPage = (meta.subscribedPages || []).find((p) => p.id === pageId);
        if (matchedPage?.name) pageName = matchedPage.name;

        if (meta.systemUserToken) {
          try {
            const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(
              leadgenId
            )}?fields=created_time,field_data,ad_id,ad_name,form_id,campaign_name,platform&access_token=${encodeURIComponent(
              meta.systemUserToken
            )}`;
            const graphRes = await fetch(url);
            if (graphRes.ok) {
              const g = await graphRes.json();
              const fData: Array<{ name: string; values: string[] }> = Array.isArray(g.field_data)
                ? g.field_data
                : [];
              for (const item of fData) {
                if (item?.name && Array.isArray(item.values)) {
                  rawFields[item.name] = item.values.join(", ");
                }
              }
              name =
                extractMetaField(fData, ["full_name", "name", "first_name"]) ||
                [
                  extractMetaField(fData, ["first_name"]),
                  extractMetaField(fData, ["last_name"]),
                ]
                  .filter(Boolean)
                  .join(" ") ||
                "Meta Lead";
              phone = extractMetaField(fData, ["phone_number", "phone", "mobile", "contact_number"]);
              email = extractMetaField(fData, ["email", "email_address"]);
              city = extractMetaField(fData, ["city", "location", "branch"]);
              condition = extractMetaField(fData, [
                "health_issue",
                "problem",
                "concern",
                "condition",
                "disease",
                "symptoms",
              ]);
              campaignName = String(g.campaign_name || "");
              adName = String(g.ad_name || "");
              if (String(g.platform || "").toLowerCase() === "ig") {
                source = "Instagram";
              }
            }
          } catch (graphErr) {
            console.warn("Meta Graph API lead fetch failed:", graphErr);
          }
        }

        await crmLeadsService.upsertLead({
          externalLeadId: leadgenId,
          source,
          name,
          phone: phone || "Pending",
          email,
          city,
          condition,
          branch: city || pageName,
          pageId,
          pageName,
          formId,
          campaignName,
          adName,
          rawFields,
        });
      }
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("Meta webhook error:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

