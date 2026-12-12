import {
  branchService,
  employeeService,
  normalizePhone,
  BranchRecord,
} from "@spiritualhomeo/database";

export function normalizeIp(raw?: string | null): string {
  if (!raw) return "";
  let ip = String(raw).split(",")[0].trim();
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  return ip;
}

export function extractClientIp(req: Request): string {
  const realIp = req.headers.get("x-real-ip");
  const forwarded = req.headers.get("x-forwarded-for");
  const cfIp = req.headers.get("cf-connecting-ip");
  return normalizeIp(realIp || forwarded || cfIp || "");
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000; // meters
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function normalizeBranchKey(name?: string): string {
  let c = (name || "")
    .toLowerCase()
    .replace(/spiritual|homeopathy|clinic|branch/gi, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
  if (c === "kpb") c = "kphb";
  if (c === "dilsukhnagar") c = "dilshuknagar";
  return c;
}

export async function findReceptionBranch(params: {
  phone?: string;
  branchId?: string;
  branchName?: string;
}): Promise<BranchRecord | null> {
  const branches = await branchService.getAllBranches();
  if (params.branchId) {
    const byId = branches.find((b) => String(b.id) === String(params.branchId));
    if (byId) return byId;
  }
  if (params.branchName) {
    const targetKey = normalizeBranchKey(params.branchName);
    const byName = branches.find((b) => normalizeBranchKey(b.name) === targetKey);
    if (byName) return byName;
  }
  if (params.phone) {
    const clean10 = normalizePhone(params.phone).slice(-10);
    if (clean10) {
      const byPhone = branches.find(
        (b) => normalizePhone(b.phone || "").slice(-10) === clean10
      );
      if (byPhone) return byPhone;

      const employees = await employeeService.getAllEmployees();
      const emp = employees.find(
        (e) =>
          e.category === "RECEPTION" &&
          normalizePhone(e.phone || "").slice(-10) === clean10
      );
      if (emp) {
        const empKey = normalizeBranchKey(emp.branchName);
        const byEmp = branches.find(
          (b) =>
            (emp.branchId && String(b.id) === String(emp.branchId)) ||
            (empKey && normalizeBranchKey(b.name) === empKey)
        );
        if (byEmp) return byEmp;
      }
    }
  }
  return null;
}

export interface ReceptionGeoCheckResult {
  allowed: boolean;
  geoLockEnabled: boolean;
  code?: "MOCK_GPS" | "LOCATION_OFF" | "OUTSIDE_RADIUS" | "UNAUTHORIZED_WIFI";
  error?: string;
  branchName?: string;
  distanceMeters?: number;
  radiusMeters?: number;
  clientIp?: string;
}

export async function verifyReceptionGeoOrIp(params: {
  phone?: string;
  branchId?: string;
  branchName?: string;
  platform: "WEB" | "STAFF_APP";
  lat?: number;
  lng?: number;
  mocked?: boolean;
  clientIp?: string;
}): Promise<ReceptionGeoCheckResult> {
  const branch = await findReceptionBranch({
    phone: params.phone,
    branchId: params.branchId,
    branchName: params.branchName,
  });

  if (!branch || !branch.geoLockEnabled) {
    return {
      allowed: true,
      geoLockEnabled: false,
      branchName: branch?.name,
    };
  }

  if (params.platform === "STAFF_APP") {
    if (params.mocked) {
      return {
        allowed: false,
        geoLockEnabled: true,
        code: "MOCK_GPS",
        branchName: branch.name,
        error:
          "Mock / Fake GPS location detected. Please disable fake location apps to use Reception.",
      };
    }

    if (
      typeof params.lat !== "number" ||
      typeof params.lng !== "number" ||
      Number.isNaN(params.lat) ||
      Number.isNaN(params.lng)
    ) {
      return {
        allowed: false,
        geoLockEnabled: true,
        code: "LOCATION_OFF",
        branchName: branch.name,
        error:
          "Location is turned off. Please turn on GPS / Location to continue as Reception.",
      };
    }

    if (typeof branch.latitude === "number" && typeof branch.longitude === "number") {
      const dist = Math.round(
        haversineDistanceMeters(
          params.lat,
          params.lng,
          branch.latitude,
          branch.longitude
        )
      );
      const radius = Number(branch.allowedRadiusMeters) || 150;
      if (dist > radius) {
        const distText =
          dist >= 1000 ? `${(dist / 1000).toFixed(2)} km` : `${dist}m`;
        return {
          allowed: false,
          geoLockEnabled: true,
          code: "OUTSIDE_RADIUS",
          branchName: branch.name,
          distanceMeters: dist,
          radiusMeters: radius,
          error: `You are ${distText} away from ${branch.name} (allowed: ${radius}m). Please come near the clinic or contact Administration.`,
        };
      }
      return {
        allowed: true,
        geoLockEnabled: true,
        branchName: branch.name,
        distanceMeters: dist,
        radiusMeters: radius,
      };
    }

    return { allowed: true, geoLockEnabled: true, branchName: branch.name };
  }

  // WEB: Check authorized Clinic Wi-Fi Public IPs
  const allowedIps = (branch.allowedIps || [])
    .map((ip) => normalizeIp(ip))
    .filter(Boolean);
  const clientIp = normalizeIp(params.clientIp);

  if (allowedIps.length > 0 && (!clientIp || !allowedIps.includes(clientIp))) {
    return {
      allowed: false,
      geoLockEnabled: true,
      code: "UNAUTHORIZED_WIFI",
      branchName: branch.name,
      clientIp,
      error: `Your Wi-Fi (${clientIp || "Unknown IP"}) is not authorized for ${branch.name} Reception. Please connect to the clinic Wi-Fi or contact Administration.`,
    };
  }

  return {
    allowed: true,
    geoLockEnabled: true,
    branchName: branch.name,
    clientIp,
  };
}
