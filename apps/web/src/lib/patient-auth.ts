import crypto from "crypto";

const PATIENT_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface PatientAppTokenPayload {
  patientUserId: string;
  phone: string;
  name: string;
  aud: "patient-app";
  typ: "PATIENT_APP_TOKEN";
  iat: number;
  exp: number;
}

function getPatientAppSecret(): string {
  if (process.env.PATIENT_APP_JWT_SECRET && process.env.PATIENT_APP_JWT_SECRET.length >= 16) {
    return process.env.PATIENT_APP_JWT_SECRET;
  }
  const base = process.env.DATABASE_URL || "sph-patient-app-isolated-secret";
  return crypto
    .createHash("sha256")
    .update(`sph-patient-app-auth-v1:${base}`)
    .digest("hex");
}

function b64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function b64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLen), "base64").toString("utf-8");
}

export function signPatientAppToken(
  payload: { patientUserId: string; phone: string; name: string },
  ttlMs: number = PATIENT_TOKEN_TTL_MS
): string {
  const now = Date.now();
  const fullPayload: PatientAppTokenPayload = {
    patientUserId: payload.patientUserId,
    phone: payload.phone,
    name: payload.name,
    aud: "patient-app",
    typ: "PATIENT_APP_TOKEN",
    iat: now,
    exp: now + ttlMs,
  };
  const headerPart = b64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payloadPart = b64UrlEncode(JSON.stringify(fullPayload));
  const data = `${headerPart}.${payloadPart}`;
  const sig = crypto.createHmac("sha256", getPatientAppSecret()).update(data).digest();
  return `${data}.${b64UrlEncode(sig)}`;
}

export function verifyPatientAppToken(token: string): PatientAppTokenPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerPart, payloadPart, sigPart] = parts;
  const data = `${headerPart}.${payloadPart}`;
  const expectedSig = b64UrlEncode(
    crypto.createHmac("sha256", getPatientAppSecret()).update(data).digest()
  );

  const sigBuf = Buffer.from(sigPart);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(b64UrlDecode(payloadPart)) as PatientAppTokenPayload;
    if (decoded.aud !== "patient-app" || decoded.typ !== "PATIENT_APP_TOKEN") {
      return null;
    }
    if (!decoded.patientUserId || !decoded.phone) return null;
    if (decoded.exp && Date.now() > decoded.exp) return null;
    return decoded;
  } catch {
    return null;
  }
}
