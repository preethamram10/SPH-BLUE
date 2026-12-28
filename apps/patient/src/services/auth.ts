import * as SecureStore from "expo-secure-store";
import { API_BASE_URL } from "../config/api";
import {
  registerPatientPushToken,
  sendLocalLoginSuccessNotification,
  unregisterPatientPushToken,
} from "./notifications";

const TOKEN_KEY = "sph_patient_token";
const PATIENT_KEY = "sph_patient_profile";

let cachedToken: string | null = null;
let cachedProfile: PatientSessionProfile | null = null;
const responseCache = new Map<string, any>();

export function getCachedResponse<T = any>(path: string): T | null {
  return (responseCache.get(path) as T) ?? null;
}

export interface PatientSessionProfile {
  id?: string;
  registrationId?: string;
  patientName?: string;
  phone?: string;
  address?: string;
  branch?: string;
}

export async function savePatientSession(token: string, profile: PatientSessionProfile) {
  responseCache.clear();
  cachedToken = token;
  cachedProfile = profile;
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  await SecureStore.setItemAsync(PATIENT_KEY, JSON.stringify(profile));
  registerPatientPushToken(profile).catch(() => {});
  sendLocalLoginSuccessNotification(profile?.patientName).catch(() => {});
}

export async function getPatientToken(): Promise<string | null> {
  if (cachedToken) return cachedToken;
  try {
    cachedToken = await SecureStore.getItemAsync(TOKEN_KEY);
    return cachedToken;
  } catch {
    return null;
  }
}

export async function getPatientProfile(): Promise<PatientSessionProfile | null> {
  if (cachedProfile) return cachedProfile;
  try {
    const raw = await SecureStore.getItemAsync(PATIENT_KEY);
    cachedProfile = raw ? JSON.parse(raw) : null;
    return cachedProfile;
  } catch {
    return null;
  }
}

export async function clearPatientSession() {
  unregisterPatientPushToken().catch(() => {});
  import("expo-notifications")
    .then((Notifications) => Notifications.cancelAllScheduledNotificationsAsync())
    .catch(() => {});
  cachedToken = null;
  cachedProfile = null;
  responseCache.clear();
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  await SecureStore.deleteItemAsync(PATIENT_KEY);
  await SecureStore.deleteItemAsync(SAVED_PROFILES_KEY);
}

const SAVED_PROFILES_KEY = "sph_patient_saved_profiles";

export interface SavedPatientProfile {
  id: string;
  registrationId?: string;
  patientName: string;
  phone: string;
  diseases: string;
  branch?: string;
  marketingSource?: string;
  isFirstConsultation?: boolean;
}

export async function getSavedPatientProfiles(): Promise<SavedPatientProfile[]> {
  try {
    const raw = await SecureStore.getItemAsync(SAVED_PROFILES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function savePatientProfileEntry(entry: {
  patientName: string;
  phone: string;
  diseases: string;
  registrationId?: string;
  branch?: string;
}): Promise<SavedPatientProfile[]> {
  const cleanName = entry.patientName.trim();
  const cleanPhone = entry.phone.replace(/\D/g, "").slice(-10);
  const cleanDiseases = entry.diseases.trim();
  const cleanRegId = entry.registrationId?.trim().toUpperCase() || undefined;
  const cleanBranch = entry.branch?.trim() || undefined;
  if (!cleanName || cleanPhone.length < 10) {
    return getSavedPatientProfiles();
  }

  const existing = await getSavedPatientProfiles();
  const idx = existing.findIndex((p) => {
    const pReg = p.registrationId?.trim().toUpperCase();
    if (cleanRegId && pReg && pReg === cleanRegId) return true;
    return (
      p.patientName.trim().toLowerCase() === cleanName.toLowerCase() &&
      p.phone.replace(/\D/g, "").slice(-10) === cleanPhone
    );
  });

  let updated: SavedPatientProfile[];
  if (idx >= 0) {
    updated = [...existing];
    updated[idx] = {
      ...updated[idx],
      patientName: cleanName,
      phone: cleanPhone,
      diseases: cleanDiseases || updated[idx].diseases,
      registrationId: cleanRegId || updated[idx].registrationId,
      branch: cleanBranch || updated[idx].branch,
    };
  } else {
    updated = [
      {
        id: cleanRegId || `prof_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        registrationId: cleanRegId,
        patientName: cleanName,
        phone: cleanPhone,
        diseases: cleanDiseases,
        branch: cleanBranch,
      },
      ...existing,
    ];
  }

  await SecureStore.setItemAsync(SAVED_PROFILES_KEY, JSON.stringify(updated));
  return updated;
}

export async function mergeAndSaveServerProfiles(
  serverProfiles: Array<{
    id?: string;
    registrationId?: string;
    patientName?: string;
    phone?: string;
    diseases?: string;
    branch?: string;
    marketingSource?: string;
    isFirstConsultation?: boolean;
  }>
): Promise<SavedPatientProfile[]> {
  const existing = await getSavedPatientProfiles();
  const merged = [...existing];

  for (const sp of serverProfiles) {
    const cleanName = String(sp.patientName || "").trim();
    const cleanPhone = String(sp.phone || "").replace(/\D/g, "").slice(-10);
    const cleanRegId = sp.registrationId?.trim().toUpperCase() || undefined;
    const cleanDiseases = String(sp.diseases || "").trim();
    const cleanBranch = sp.branch?.trim() || undefined;

    if (!cleanName || cleanPhone.length < 10) continue;

    const idx = merged.findIndex((p) => {
      const pReg = p.registrationId?.trim().toUpperCase();
      if (cleanRegId && pReg && pReg === cleanRegId) return true;
      if (!pReg && p.patientName.trim().toLowerCase() === cleanName.toLowerCase() && p.phone.replace(/\D/g, "").slice(-10) === cleanPhone) {
        return true;
      }
      return false;
    });

    if (idx >= 0) {
      merged[idx] = {
        ...merged[idx],
        id: cleanRegId || merged[idx].id,
        registrationId: cleanRegId || merged[idx].registrationId,
        patientName: cleanName,
        phone: cleanPhone,
        diseases: cleanDiseases || merged[idx].diseases,
        branch: cleanBranch || merged[idx].branch,
        marketingSource: sp.marketingSource?.trim() || merged[idx].marketingSource,
        isFirstConsultation:
          sp.isFirstConsultation !== undefined
            ? sp.isFirstConsultation
            : merged[idx].isFirstConsultation,
      };
    } else {
      merged.push({
        id: cleanRegId || sp.id || `prof_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        registrationId: cleanRegId,
        patientName: cleanName,
        phone: cleanPhone,
        diseases: cleanDiseases,
        branch: cleanBranch,
        marketingSource: sp.marketingSource?.trim() || undefined,
        isFirstConsultation: sp.isFirstConsultation,
      });
    }
  }

  await SecureStore.setItemAsync(SAVED_PROFILES_KEY, JSON.stringify(merged));
  return merged;
}

export async function syncPatientProfilesFromServer(phone?: string): Promise<SavedPatientProfile[]> {
  try {
    const session = await getPatientProfile();
    const cleanPhone = (phone || session?.phone || "").replace(/\D/g, "").slice(-10);
    const qs = cleanPhone.length === 10 ? `?phone=${encodeURIComponent(cleanPhone)}` : "";
    const res = await patientFetch<{ success?: boolean; profiles?: any[] }>(
      `/patient-app/profiles${qs}`
    );
    if (res?.success && Array.isArray(res.profiles)) {
      return await mergeAndSaveServerProfiles(res.profiles);
    }
  } catch {
    // Fall back to locally cached profiles when offline
  }
  return getSavedPatientProfiles();
}

export async function patientFetch<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await getPatientToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const url = path.startsWith("http")
    ? path
    : `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(url, { ...options, headers, signal: controller.signal });
    if (res.status === 401) {
      cachedToken = null;
      cachedProfile = null;
      responseCache.clear();
    }
    const text = await res.text();
    try {
      const parsed = JSON.parse(text) as T;
      if (res.ok && (!options.method || options.method.toUpperCase() === "GET")) {
        responseCache.set(path, parsed);
      }
      return parsed;
    } catch {
      throw new Error(
        `Server returned non-JSON response (HTTP ${res.status}) for ${url}. Deploy the updated web API or set EXPO_PUBLIC_API_URL in apps/patient/.env to your local server.`
      );
    }
  } finally {
    clearTimeout(timer);
  }
}
