import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { API_BASE_URL } from "../config/api";
import { DIET_MEAL_TIMES, getDietStartDate, parseDietDays } from "../utils/dietPlanSchedule";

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

    await SecureStore.setItemAsync(PATIENT_FCM_TOKEN_KEY, fcmToken).catch(() => { });

    let profile = profileOverride;
    if (!profile) {
      try {
        const raw = await SecureStore.getItemAsync("sph_patient_profile");
        if (raw) profile = JSON.parse(raw);
      } catch { }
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
    }).catch(() => { });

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
      }).catch(() => { });
      await SecureStore.deleteItemAsync(PATIENT_FCM_TOKEN_KEY).catch(() => { });
    }
  } catch { }
}

export async function sendLocalLoginSuccessNotification(patientName?: string): Promise<void> {
  try {
    const granted = await ensureAndroidChannelAndPermissions();
    if (!granted) return;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Successfully Logged In ✓",
        body: `Welcome ${patientName || "to Spiritual Homeopathy"}! You will receive appointment, prescription & follow-up updates here.`,
      },
      trigger: null,
    });
  } catch { }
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
          data: { type: "FOLLOW_UP_REMINDER", appointmentId: String(appt.id || "") },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: reminderDate,
        },
      }).catch(() => { });
    }
  } catch { }
}

export async function syncPatientDietPlanReminders(appointments: any[]): Promise<void> {
  try {
    if (!Array.isArray(appointments) || Platform.OS === "web") return;
    const granted = await ensureAndroidChannelAndPermissions();
    if (!granted) return;

    const paidDietAppts = appointments.filter(
      (a: any) =>
        Boolean(a?.dietPlan && String(a.dietPlan).trim().length > 0) &&
        Boolean(a?.isFeeCollected) &&
        String(a?.status || "").toUpperCase() === "COMPLETED"
    );
    if (paidDietAppts.length === 0) return;

    const latestAppt = paidDietAppts[0];
    const days = parseDietDays(latestAppt.dietPlan);
    if (days.length === 0) return;

    const startDate = getDietStartDate(latestAppt);
    const existing = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
    const existingIds = new Set(existing.map((n) => n.identifier));
    const nowMs = Date.now();
    const horizonMs = nowMs + 7 * 24 * 60 * 60 * 1000;

    // Schedule 10:00 PM prep reminder the night before Day 1 (on completion day)
    const preDay1Prep = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() - 1,
      22,
      0,
      0,
      0
    );
    if (preDay1Prep.getTime() > nowMs && preDay1Prep.getTime() <= horizonMs) {
      const preId = `diet-prep-${latestAppt.id}-day1`;
      if (!existingIds.has(preId)) {
        await Notifications.scheduleNotificationAsync({
          identifier: preId,
          content: {
            title: "Get Prepared for Tomorrow (Day 1)",
            body: "Your 30-Day Diet Plan starts tomorrow at 10:00 AM. Tap to check Day 1 meals!",
            data: { type: "DIET_TOMORROW_PREP", route: "/diet-plan", day: "1" },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: preDay1Prep,
          },
        }).catch(() => {});
      }
    }

    for (const row of days) {
      const dayDate = new Date(
        startDate.getFullYear(),
        startDate.getMonth(),
        startDate.getDate() + (row.day - 1),
        0,
        0,
        0,
        0
      );
      if (dayDate.getTime() > horizonMs) break;
      if (dayDate.getTime() + 24 * 60 * 60 * 1000 < nowMs) continue;

      for (const meal of DIET_MEAL_TIMES) {
        const mealTime = new Date(
          dayDate.getFullYear(),
          dayDate.getMonth(),
          dayDate.getDate(),
          meal.hour,
          meal.minute,
          0,
          0
        );
        if (mealTime.getTime() <= nowMs || mealTime.getTime() > horizonMs) continue;
        const id = `diet-${latestAppt.id}-d${row.day}-${meal.key}`;
        if (existingIds.has(id)) continue;
        const mealVal = row[meal.key] || "Follow prescribed meal";
        await Notifications.scheduleNotificationAsync({
          identifier: id,
          content: {
            title: `Day ${row.day} ${meal.label} (${meal.timeLabel})`,
            body: `Take Day ${row.day} ${meal.label.toLowerCase()}: ${mealVal}`,
            data: { type: "DIET_MEAL_REMINDER", route: "/diet-plan", day: String(row.day) },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: mealTime,
          },
        }).catch(() => {});
      }

      // 10:00 PM reminder to check tomorrow's meals
      if (row.day < days.length) {
        const nextDayNum = row.day + 1;
        const prepTime = new Date(
          dayDate.getFullYear(),
          dayDate.getMonth(),
          dayDate.getDate(),
          22,
          0,
          0,
          0
        );
        if (prepTime.getTime() > nowMs && prepTime.getTime() <= horizonMs) {
          const prepId = `diet-prep-${latestAppt.id}-d${nextDayNum}`;
          if (!existingIds.has(prepId)) {
            await Notifications.scheduleNotificationAsync({
              identifier: prepId,
              content: {
                title: `Get Prepared for Tomorrow (Day ${nextDayNum})`,
                body: `Tap to check tomorrow's Day ${nextDayNum} meals & prepare ahead.`,
                data: { type: "DIET_TOMORROW_PREP", route: "/diet-plan", day: String(nextDayNum) },
              },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: prepTime,
              },
            }).catch(() => {});
          }
        }
      }
    }
  } catch { }
}

function parseMedicineDurationDays(durationStr?: string): number {
  const s = String(durationStr || "").trim().toLowerCase();
  if (!s) return 0;
  const numMatch = s.match(/(\d+)/);
  const num = numMatch ? parseInt(numMatch[1], 10) : 0;
  if (!num || num <= 0) return 0;
  if (s.includes("month")) return num * 30;
  if (s.includes("week")) return num * 7;
  return num;
}

function parseAppointmentStartDate(appt: any): Date | null {
  const raw = String(appt?.appointmentDate || "").trim();
  if (raw) {
    // DD-MM-YYYY
    const dmy = raw.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (dmy) {
      return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    }
    // YYYY-MM-DD
    const ymd = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymd) {
      return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
    }
  }
  const fallback = appt?.paidAt || appt?.updatedAt || appt?.createdAt;
  if (fallback) {
    const d = new Date(fallback);
    if (!Number.isNaN(d.getTime())) {
      return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
  }
  return null;
}

function parseTimeHHMM(val: string | undefined, fallbackH: number, fallbackM: number) {
  const m = String(val || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (m) {
    const h = Math.min(23, Math.max(0, parseInt(m[1], 10)));
    const min = Math.min(59, Math.max(0, parseInt(m[2], 10)));
    return {
      hour: h,
      minute: min,
      key: `${String(h).padStart(2, "0")}${String(min).padStart(2, "0")}`,
    };
  }
  return {
    hour: fallbackH,
    minute: fallbackM,
    key: `${String(fallbackH).padStart(2, "0")}${String(fallbackM).padStart(2, "0")}`,
  };
}

/**
 * Schedules Morning & Evening medicine pill reminders ONLY for patients
 * currently within their active medicineDuration window.
 * Automatically reschedules if Admin/HR changes the configured timings.
 */
export async function syncPatientMedicineReminders(
  appointments: any[],
  timings?: { enabled?: boolean; morningTime?: string; eveningTime?: string }
): Promise<void> {
  try {
    const granted = await ensureAndroidChannelAndPermissions();
    if (!granted) return;

    const scheduled = await Notifications.getAllScheduledNotificationsAsync();

    if (timings?.enabled === false) {
      for (const item of scheduled) {
        if (item.identifier?.startsWith("med-")) {
          await Notifications.cancelScheduledNotificationAsync(item.identifier).catch(() => {});
        }
      }
      return;
    }

    const now = new Date();
    const nowMs = now.getTime();

    const activeCandidates = (appointments || [])
      .filter((a: any) => {
        if (String(a?.status || "").toUpperCase() !== "COMPLETED") return false;
        const days = parseMedicineDurationDays(a?.medicineDuration);
        if (days <= 0) return false;
        const start = parseAppointmentStartDate(a);
        if (!start) return false;
        const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + days, 23, 59, 59, 999);
        return nowMs <= end.getTime();
      })
      .sort((a: any, b: any) => {
        const da = parseAppointmentStartDate(a)?.getTime() || 0;
        const db = parseAppointmentStartDate(b)?.getTime() || 0;
        return db - da;
      });

    if (activeCandidates.length === 0) {
      // No active medicine duration — cancel any previously scheduled medicine reminders
      for (const item of scheduled) {
        if (item.identifier?.startsWith("med-")) {
          await Notifications.cancelScheduledNotificationAsync(item.identifier).catch(() => {});
        }
      }
      return;
    }

    const activeAppt = activeCandidates[0];
    const durationDays = parseMedicineDurationDays(activeAppt.medicineDuration);
    const startDate = parseAppointmentStartDate(activeAppt)!;
    const endDate = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + durationDays,
      23,
      59,
      59,
      999
    );
    const endDateMs = endDate.getTime();

    const morning = parseTimeHHMM(timings?.morningTime, 8, 45);
    const evening = parseTimeHHMM(timings?.eveningTime, 20, 0);
    const expectedPrefix = `med-${activeAppt.id}-${morning.key}-${evening.key}-`;

    const existingIds = new Set<string>();
    for (const item of scheduled) {
      if (item.identifier?.startsWith("med-")) {
        if (!item.identifier.startsWith(expectedPrefix)) {
          await Notifications.cancelScheduledNotificationAsync(item.identifier).catch(() => {});
        } else {
          existingIds.add(item.identifier);
        }
      }
    }

    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    for (let offset = 0; offset < 7; offset++) {
      const targetDay = new Date(
        todayStart.getFullYear(),
        todayStart.getMonth(),
        todayStart.getDate() + offset
      );
      if (targetDay.getTime() > endDateMs) break;

      const dateTag = `${targetDay.getFullYear()}${String(targetDay.getMonth() + 1).padStart(2, "0")}${String(
        targetDay.getDate()
      ).padStart(2, "0")}`;

      const slots = [
        {
          slotKey: "m",
          hour: morning.hour,
          minute: morning.minute,
          title: "Morning Medicine Reminder",
          body: "Time for your morning homeopathic medicine pills.",
        },
        {
          slotKey: "e",
          hour: evening.hour,
          minute: evening.minute,
          title: "Evening Medicine Reminder",
          body: "Time for your evening homeopathic medicine pills.",
        },
      ];

      for (const slot of slots) {
        const triggerDate = new Date(
          targetDay.getFullYear(),
          targetDay.getMonth(),
          targetDay.getDate(),
          slot.hour,
          slot.minute,
          0,
          0
        );
        if (triggerDate.getTime() <= nowMs || triggerDate.getTime() > endDateMs) continue;
        const id = `${expectedPrefix}${dateTag}-${slot.slotKey}`;
        if (existingIds.has(id)) continue;

        await Notifications.scheduleNotificationAsync({
          identifier: id,
          content: {
            title: slot.title,
            body: slot.body,
            data: { type: "MEDICINE_PILL_REMINDER", route: "/appointments" },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: triggerDate,
          },
        }).catch(() => {});
      }
    }
  } catch { }
}
