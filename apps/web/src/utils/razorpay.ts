import fs from "fs";
import path from "path";

export interface RazorpaySettingsData {
  keyId: string;
  keySecret: string;
  vpa: string;
  merchantName: string;
  updatedAt?: string;
  updatedBy?: string;
}

declare global {
  // eslint-disable-next-line no-var
  var __sphRazorpaySettings: RazorpaySettingsData | undefined;
}

const DEFAULT_RAZORPAY: RazorpaySettingsData = {
  keyId: process.env.RAZORPAY_KEY_ID || "rzp_live_U6ks1Obq1hTjUw",
  keySecret: process.env.RAZORPAY_KEY_SECRET || "sAmxC1ZQIFsYlI7h0nXOw8NQ",
  vpa: "sseomni9k9v0j291124pos@mairtel",
  merchantName: "SPIRITUAL HOMEO PRIVATE LIMITED",
};

function getRazorpayCachePath(): string {
  const webCache = path.resolve(process.cwd(), "apps/web/node_modules/.cache");
  if (fs.existsSync(path.join(webCache, "razorpay_settings_store.json"))) {
    return path.join(webCache, "razorpay_settings_store.json");
  }
  const rootCache = path.resolve(process.cwd(), "node_modules/.cache");
  if (fs.existsSync(path.join(rootCache, "razorpay_settings_store.json"))) {
    return path.join(rootCache, "razorpay_settings_store.json");
  }
  if (fs.existsSync(webCache)) {
    return path.join(webCache, "razorpay_settings_store.json");
  }
  if (!fs.existsSync(rootCache)) {
    try {
      fs.mkdirSync(rootCache, { recursive: true });
    } catch {
      return path.resolve(process.cwd(), ".razorpay_settings_store.json");
    }
  }
  return path.join(rootCache, "razorpay_settings_store.json");
}

export function getRazorpayConfig(): RazorpaySettingsData {
  if (global.__sphRazorpaySettings) return global.__sphRazorpaySettings;
  const file = getRazorpayCachePath();
  if (fs.existsSync(file)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      if (parsed && typeof parsed === "object") {
        global.__sphRazorpaySettings = {
          keyId: String(parsed.keyId || "").trim() || DEFAULT_RAZORPAY.keyId,
          keySecret: String(parsed.keySecret || "").trim() || DEFAULT_RAZORPAY.keySecret,
          vpa: String(parsed.vpa || "").trim() || DEFAULT_RAZORPAY.vpa,
          merchantName: String(parsed.merchantName || "").trim() || DEFAULT_RAZORPAY.merchantName,
          updatedAt: parsed.updatedAt || undefined,
          updatedBy: parsed.updatedBy || undefined,
        };
        return global.__sphRazorpaySettings;
      }
    } catch {}
  }
  global.__sphRazorpaySettings = { ...DEFAULT_RAZORPAY };
  return global.__sphRazorpaySettings;
}

export function saveRazorpayConfig(input: Partial<RazorpaySettingsData>): RazorpaySettingsData {
  const current = getRazorpayConfig();
  const next: RazorpaySettingsData = {
    keyId: typeof input.keyId === "string" && input.keyId.trim() ? input.keyId.trim() : current.keyId,
    keySecret:
      typeof input.keySecret === "string" && input.keySecret.trim()
        ? input.keySecret.trim()
        : current.keySecret,
    vpa: typeof input.vpa === "string" && input.vpa.trim() ? input.vpa.trim() : current.vpa,
    merchantName:
      typeof input.merchantName === "string" && input.merchantName.trim()
        ? input.merchantName.trim()
        : current.merchantName,
    updatedAt: new Date().toISOString(),
    updatedBy: input.updatedBy || "Admin",
  };
  global.__sphRazorpaySettings = next;
  const file = getRazorpayCachePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(next, null, 2), "utf8");
  return next;
}

export function resetRazorpayConfig(): RazorpaySettingsData {
  const next: RazorpaySettingsData = {
    ...DEFAULT_RAZORPAY,
    updatedAt: new Date().toISOString(),
    updatedBy: "Reset to .env Default",
  };
  global.__sphRazorpaySettings = next;
  const file = getRazorpayCachePath();
  if (fs.existsSync(file)) {
    try {
      fs.unlinkSync(file);
    } catch {}
  }
  return next;
}

export const RAZORPAY_CONFIG = {
  get keyId() {
    return getRazorpayConfig().keyId;
  },
  get keySecret() {
    return getRazorpayConfig().keySecret;
  },
  get vpa() {
    return getRazorpayConfig().vpa;
  },
  get merchantName() {
    return getRazorpayConfig().merchantName;
  },
};

export function getRazorpayAuthHeader(): string {
  const cfg = getRazorpayConfig();
  const creds = `${cfg.keyId}:${cfg.keySecret}`;
  const base64 = Buffer.from(creds).toString("base64");
  return `Basic ${base64}`;
}
