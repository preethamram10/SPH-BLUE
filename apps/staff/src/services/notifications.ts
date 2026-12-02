import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { API_BASE_URL, FALLBACK_API_BASE_URL } from "../config/api";

const FCM_TOKEN_STORAGE_KEY = "spiritualhomeo_fcm_token";

// Configure foreground notification display
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function postToApi(endpoint: string, method: "POST" | "DELETE", body: Record<string, any>) {
  const init: RequestInit = {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
  try {
    const res = await fetch(`${API_BASE_URL}${endpoint}`, init);
    if (res.ok) return;
  } catch {}
  if (FALLBACK_API_BASE_URL && FALLBACK_API_BASE_URL !== API_BASE_URL) {
    try {
      await fetch(`${FALLBACK_API_BASE_URL}${endpoint}`, init);
    } catch {}
  }
}

export async function registerFcmPushToken(): Promise<string | null> {
  try {
    if (Platform.OS === "web" || !Device.isDevice) {
      return null;
    }

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Clinic Alerts",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#0284c7",
        sound: "default",
        enableVibrate: true,
        showBadge: true,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== "granted") {
      return null;
    }

    const pushTokenData = await Notifications.getDevicePushTokenAsync();
    const fcmToken = typeof pushTokenData?.data === "string" ? pushTokenData.data : String(pushTokenData?.data || "");
    if (!fcmToken) return null;

    await SecureStore.setItemAsync(FCM_TOKEN_STORAGE_KEY, fcmToken).catch(() => {});

    // Read current user metadata from SecureStore
    const [roleRaw, branchRaw, staffRaw, doctorRaw] = await Promise.all([
      SecureStore.getItemAsync("spiritualhomeo_user_role").catch(() => null),
      SecureStore.getItemAsync("spiritualhomeo_active_branch").catch(() => null),
      SecureStore.getItemAsync("spiritualhomeo_active_staff").catch(() => null),
      SecureStore.getItemAsync("spiritualhomeo_active_doctor").catch(() => null),
    ]);

    if (!roleRaw) return fcmToken;

    let branchName = "";
    try {
      if (branchRaw) branchName = JSON.parse(branchRaw)?.name || "";
    } catch {}

    let userId = "";
    let name = "";
    let phone = "";
    try {
      if (staffRaw) {
        const s = JSON.parse(staffRaw);
        userId = s?.id || userId;
        name = s?.name || name;
        phone = s?.phone || phone;
        if (!branchName && (s?.branchName || s?.branch)) branchName = s.branchName || s.branch;
      }
    } catch {}
    try {
      if (doctorRaw && !userId) {
        const d = JSON.parse(doctorRaw);
        userId = d?.id || userId;
        name = d?.name || d?.doctorName || name;
        phone = d?.phone || phone;
        if (!branchName && (d?.branchName || d?.branch)) branchName = d.branchName || d.branch;
      }
    } catch {}

    await postToApi("/fcm/register", "POST", {
      token: fcmToken,
      userId: userId || undefined,
      role: roleRaw.toUpperCase(),
      branch: branchName,
      name,
      phone,
    });

    return fcmToken;
  } catch (err) {
    console.warn("[FCM] Registration skipped:", err);
    return null;
  }
}

export async function unregisterFcmPushToken(): Promise<void> {
  try {
    const token = await SecureStore.getItemAsync(FCM_TOKEN_STORAGE_KEY).catch(() => null);
    if (token) {
      await postToApi("/fcm/register", "DELETE", { token });
      await SecureStore.deleteItemAsync(FCM_TOKEN_STORAGE_KEY).catch(() => {});
    }
  } catch {}
}

