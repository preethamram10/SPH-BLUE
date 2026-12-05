import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fcmTokenService, notificationService } from "@spiritualhomeo/database";

interface ServiceAccountCreds {
  project_id: string;
  client_email: string;
  private_key: string;
}

let cachedAccessToken: { token: string; expiresAtMs: number } | null = null;
let warnedMissingCreds = false;

function loadServiceAccount(): ServiceAccountCreds | null {
  try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      const parsed = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
      if (parsed?.client_email && parsed?.private_key) {
        return {
          project_id: parsed.project_id || process.env.FIREBASE_PROJECT_ID || "sphnew-b4ffa",
          client_email: parsed.client_email,
          private_key: String(parsed.private_key).replace(/\\n/g, "\n"),
        };
      }
    }

    if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
      return {
        project_id: process.env.FIREBASE_PROJECT_ID || "sphnew-b4ffa",
        client_email: process.env.FIREBASE_CLIENT_EMAIL,
        private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
      };
    }

    const candidatePaths = [
      process.env.FIREBASE_SERVICE_ACCOUNT_PATH,
      path.resolve(process.cwd(), "firebase-service-account.json"),
      path.resolve(process.cwd(), "apps/web/firebase-service-account.json"),
      path.resolve(process.cwd(), "apps/staff/firebase-service-account.json"),
      path.resolve(process.cwd(), "sphnew-b4ffa-firebase-adminsdk-fbsvc-2eb442f2d3.json"),
      path.resolve(process.cwd(), "apps/web/sphnew-b4ffa-firebase-adminsdk-fbsvc-2eb442f2d3.json"),
      path.resolve(process.cwd(), "apps/staff/sphnew-b4ffa-firebase-adminsdk-fbsvc-2eb442f2d3.json"),
    ].filter(Boolean) as string[];

    // Also auto-detect any *-firebase-adminsdk-*.json file in web or staff folders
    for (const dir of [process.cwd(), path.resolve(process.cwd(), "apps/web"), path.resolve(process.cwd(), "apps/staff")]) {
      try {
        if (fs.existsSync(dir)) {
          const match = fs.readdirSync(dir).find((f) => f.includes("firebase-adminsdk") && f.endsWith(".json"));
          if (match) candidatePaths.push(path.join(dir, match));
        }
      } catch {}
    }

    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
        if (parsed?.client_email && parsed?.private_key) {
          return {
            project_id: parsed.project_id || "sphnew-b4ffa",
            client_email: parsed.client_email,
            private_key: String(parsed.private_key).replace(/\\n/g, "\n"),
          };
        }
      }
    }
  } catch (err) {
    console.warn("[FCM] Error loading Firebase service account:", err);
  }
  return null;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

async function getGoogleAccessToken(creds: ServiceAccountCreds): Promise<string | null> {
  const nowMs = Date.now();
  if (cachedAccessToken && cachedAccessToken.expiresAtMs > nowMs + 5 * 60 * 1000) {
    return cachedAccessToken.token;
  }

  const nowSec = Math.floor(nowMs / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: creds.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const signingInput = `${header}.${claim}`;
  const signature = crypto.createSign("RSA-SHA256").update(signingInput).sign(creds.private_key);
  const jwt = `${signingInput}.${base64UrlEncode(signature)}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(jwt)}`,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.warn("[FCM] Failed to get OAuth2 token:", res.status, errText);
    return null;
  }

  const json = await res.json();
  if (!json.access_token) return null;

  cachedAccessToken = {
    token: json.access_token,
    expiresAtMs: nowMs + (Number(json.expires_in) || 3600) * 1000,
  };
  return cachedAccessToken.token;
}

export function isFcmConfigured(): { configured: boolean; projectId?: string } {
  const creds = loadServiceAccount();
  return creds ? { configured: true, projectId: creds.project_id } : { configured: false };
}

export interface SendFcmParams {
  title: string;
  body: string;
  data?: Record<string, string>;
  roles?: string[];
  branch?: string;
  userIds?: string[];
  phones?: string[];
  includeAllBranchesForRoles?: string[];
}

export async function sendFcmNotification(params: SendFcmParams): Promise<{ sent: number; skipped?: boolean }> {
  try {
    // Always record in-app notification (capped to latest 10 per viewer)
    await notificationService.addNotification({
      title: params.title,
      body: params.body,
      roles: params.roles,
      branch: params.branch,
      userIds: params.userIds,
      phones: params.phones,
      includeAllBranchesForRoles: params.includeAllBranchesForRoles,
      data: params.data,
    }).catch(() => {});

    const tokens = await fcmTokenService.getTokensByFilter({
      roles: params.roles,
      branch: params.branch,
      userIds: params.userIds,
      phones: params.phones,
      includeAllBranchesForRoles: params.includeAllBranchesForRoles,
    });

    if (tokens.length === 0) {
      return { sent: 0 };
    }

    const creds = loadServiceAccount();
    if (!creds) {
      if (!warnedMissingCreds) {
        warnedMissingCreds = true;
        console.warn(
          "[FCM] Firebase Service Account not configured (set FIREBASE_SERVICE_ACCOUNT_JSON or place apps/web/firebase-service-account.json). Push skipped."
        );
      }
      return { sent: 0, skipped: true };
    }

    const accessToken = await getGoogleAccessToken(creds);
    if (!accessToken) {
      return { sent: 0, skipped: true };
    }

    const url = `https://fcm.googleapis.com/v1/projects/${creds.project_id}/messages:send`;
    const invalidTokens: string[] = [];
    let sent = 0;

    await Promise.all(
      tokens.map(async (deviceToken) => {
        try {
          const res = await fetch(url, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              message: {
                token: deviceToken,
                notification: {
                  title: params.title,
                  body: params.body,
                },
                data: params.data || {},
                android: {
                  priority: "high",
                  ttl: "86400s",
                  notification: {
                    channel_id: "default",
                    sound: "default",
                    default_vibrate_timings: true,
                    notification_priority: "PRIORITY_MAX",
                    visibility: "PUBLIC",
                  },
                },
              },
            }),
          });

          if (res.ok) {
            sent += 1;
          } else {
            const errJson = await res.json().catch(() => null);
            const errCode = errJson?.error?.details?.[0]?.errorCode || errJson?.error?.status || "";
            if (errCode === "UNREGISTERED" || errCode === "NOT_FOUND" || errCode === "INVALID_ARGUMENT") {
              invalidTokens.push(deviceToken);
            }
          }
        } catch (sendErr) {
          console.warn("[FCM] Error sending to token:", sendErr);
        }
      })
    );

    if (invalidTokens.length > 0) {
      await fcmTokenService.removeTokens(invalidTokens);
    }

    return { sent };
  } catch (err) {
    console.warn("[FCM] sendFcmNotification error:", err);
    return { sent: 0 };
  }
}

