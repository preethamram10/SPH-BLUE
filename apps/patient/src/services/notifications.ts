import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { API_BASE_URL } from "../config/api";

const PATIENT_FCM_TOKEN_KEY = "sph_patient_fcm_token";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function ensureAndroidChannelAndPermissions(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Spiritual Homeopathy Alerts",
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
  return finalStatus === "granted";
}

export async function registerPatientPushToken(profileOverride?: {
  id?: string;
  patientName?: string;
  phone?: string;
  branch?: string;
}): Promise<string | null> {
  try {
    if (Platform.OS === "web" || !Device.isDevice) return null;
    const granted = await ensureAndroidChannelAndPermissions();
    if (!granted) return null;

    let fcmToken = "";
    try {
      const pushData = await Notifications.getDevicePushTokenAsync();
      fcmToken = typeof pushData?.data === "string" ? pushData.data : String(pushData?.data || "");
    } catch {
      return null;
    }
    if (!fcmToken) return null;

    await SecureStore.setItemAsync(PATIENT_FCM_TOKEN_KEY, fcmToken).catch(() => {});

    let profile = profileOverride;
    if (!profile) {
      try {
        const raw = await SecureStore.getItemAsync("sph_patient_profile");
        if (raw) profile = JSON.parse(raw);
      } catch {}
    }

    if (!profile?.phone) return fcmToken;

    await fetch(`${API_BASE_URL}/fcm/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: fcmToken,
        userId: profile.id || undefined,
        role: "PATIENT",
        branch: profile.branch || "",
        name: profile.patientName || "Patient",
        phone: profile.phone,
      }),
    }).catch(() => {});

    return fcmToken;
  } catch (err) {
    console.warn("[Patient FCM] Registration skipped:", err);
    return null;
  }
}

export async function unregisterPatientPushToken(): Promise<void> {
  try {
    const token = await SecureStore.getItemAsync(PATIENT_FCM_TOKEN_KEY).catch(() => null);
    if (token) {
      await fetch(`${API_BASE_URL}/fcm/register`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      }).catch(() => {});
      await SecureStore.deleteItemAsync(PATIENT_FCM_TOKEN_KEY).catch(() => {});
    }
  } catch {}
}

export async function sendLocalLoginSuccessNotification(patientName?: string): Promise<void> {
  try {
    const granted = await ensureAndroidChannelAndPermissions();
    if (!granted) return;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Successfully Logged In ✓",
        body: `Welcome ${patientName || "to Spiritual Homeopathy"}! You will receive appointment, prescription & follow-up updates here.`,
        sound: "default",
      },
      trigger: null,
    });
  } catch {}
}

function parseFollowUpDate(raw?: string): Date | null {
  if (!raw) return null;
  const s = String(raw).trim().slice(0, 10);
  const dmy = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (dmy) {
    const d = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]), 9, 0, 0);
    return isNaN(d.getTime()) ? null : d;
  }
  const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    const d = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]), 9, 0, 0);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export async function syncPatientFollowUpReminders(appointments: any[]): Promise<void> {
  try {
    if (!Array.isArray(appointments) || Platform.OS === "web") return;
    const granted = await ensureAndroidChannelAndPermissions();
    if (!granted) return;

    const existing = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
    const existingIds = new Set(existing.map((n) => n.identifier));
    const nowMs = Date.now();

    for (const appt of appointments) {
      const fuDate = parseFollowUpDate(appt?.followUpDate);
      if (!fuDate) continue;

      const reminderDate = new Date(fuDate.getTime() - 3 * 24 * 60 * 60 * 1000);
      if (reminderDate.getTime() <= nowMs) continue;

      const identifier = `followup-3d-${appt.id || fuDate.toISOString().slice(0, 10)}`;
      if (existingIds.has(identifier)) continue;

      await Notifications.scheduleNotificationAsync({
        identifier,
        content: {
          title: "Follow-Up Reminder (In 3 Days)",
          body: `Hi ${appt.patientName || "Patient"}, your follow-up visit is due on ${appt.followUpDate}. Book your slot in the app!`,
          sound: "default",
          data: { type: "FOLLOW_UP_REMINDER", appointmentId: String(appt.id || "") },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: reminderDate,
        },
      }).catch(() => {});
    }
  } catch {}
}
