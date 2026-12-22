import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { getPatientProfile, patientFetch } from "../services/auth";

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  branch?: string;
  createdAt: string;
  isRead: boolean;
  data?: Record<string, string>;
}

function formatNotifTime(iso: string): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export default function PatientNotificationsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [phone10, setPhone10] = useState("");

  const loadNotifications = useCallback(async () => {
    try {
      const prof = await getPatientProfile();
      const cleanPhone = String(prof?.phone || "").replace(/\D/g, "").slice(-10);
      setPhone10(cleanPhone);
      if (!cleanPhone) {
        setItems([]);
        setUnreadCount(0);
        return;
      }

      const readerKey = `PATIENT_${cleanPhone}`;
      const qs = `role=PATIENT&userId=${encodeURIComponent(cleanPhone)}&readerKey=${encodeURIComponent(readerKey)}`;
      const res = await patientFetch<any>(`/notifications?${qs}`);
      if (res?.success && Array.isArray(res.notifications)) {
        setItems(res.notifications.slice(0, 10));
        setUnreadCount(Number(res.unreadCount || 0));
      }
    } catch {
      // Keep existing list on transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadNotifications();
    }, [loadNotifications])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadNotifications();
    setRefreshing(false);
  };

  const handleMarkRead = async (id: string) => {
    if (!phone10) return;
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
    try {
      const readerKey = `PATIENT_${phone10}`;
      const res = await patientFetch<any>("/notifications", {
        method: "POST",
        body: JSON.stringify({
          action: "mark_read",
          id,
          role: "PATIENT",
          userId: phone10,
          readerKey,
        }),
      });
      if (res?.success && Array.isArray(res.notifications)) {
        setItems(res.notifications.slice(0, 10));
        setUnreadCount(Number(res.unreadCount || 0));
      }
    } catch { }
  };

  const handleMarkAllRead = async () => {
    if (!phone10 || unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    try {
      const readerKey = `PATIENT_${phone10}`;
      const res = await patientFetch<any>("/notifications", {
        method: "POST",
        body: JSON.stringify({
          action: "mark_all_read",
          role: "PATIENT",
          userId: phone10,
          readerKey,
        }),
      });
      if (res?.success && Array.isArray(res.notifications)) {
        setItems(res.notifications.slice(0, 10));
        setUnreadCount(Number(res.unreadCount || 0));
      }
    } catch {
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          activeOpacity={0.75}
          onPress={() => router.back()}
        >
          <Ionicons name="arrow-back" size={20} color="#334155" />
        </TouchableOpacity>

        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Notifications</Text>
          <Text style={styles.headerSub}>
            Last 10 alerts {unreadCount > 0 ? `• ${unreadCount} unread` : "• All caught up"}
          </Text>
        </View>

        {unreadCount > 0 && (
          <TouchableOpacity
            style={styles.markAllBtn}
            activeOpacity={0.8}
            disabled={markingAll}
            onPress={handleMarkAllRead}
          >
            <Ionicons name="checkmark-done-outline" size={14} color="#334155" />
            <Text style={styles.markAllText}>Mark all read</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#0284c7"]} />
        }
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#0284c7" />
            <Text style={styles.loadingText}>Loading notifications...</Text>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyCircle}>
              <Ionicons name="notifications-off-outline" size={26} color="#64748b" />
            </View>
            <Text style={styles.emptyTitle}>No notifications yet</Text>
            <Text style={styles.emptySub}>
              Appointment bookings, payment requests, and payment confirmations will appear here.
            </Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {items.map((n) => (
              <TouchableOpacity
                key={n.id}
                style={[styles.card, !n.isRead && styles.cardUnread]}
                activeOpacity={0.85}
                onPress={() => {
                  if (!n.isRead) handleMarkRead(n.id);
                }}
              >
                <View style={styles.iconCircle}>
                  <Ionicons
                    name={n.isRead ? "notifications-outline" : "notifications"}
                    size={18}
                    color={n.isRead ? "#94a3b8" : "#475569"}
                  />
                </View>

                <View style={{ flex: 1, gap: 3 }}>
                  <View style={styles.titleRow}>
                    <Text style={styles.itemTitle} numberOfLines={1}>
                      {n.title}
                    </Text>
                    {!n.isRead && <View style={styles.unreadDot} />}
                  </View>
                  <Text style={styles.itemBody}>{n.body}</Text>
                  <View style={styles.footerRow}>
                    <Text style={styles.itemTime}>{formatNotifTime(n.createdAt)}</Text>
                    {!n.isRead && (
                      <TouchableOpacity
                        onPress={() => handleMarkRead(n.id)}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      >
                        <Text style={styles.markReadLink}>Mark as read</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 17, fontWeight: "800", color: "#0f172a" },
  headerSub: { fontSize: 11.5, fontWeight: "600", color: "#64748b", marginTop: 1 },
  markAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#ffffff",
  },
  markAllText: { fontSize: 11.5, fontWeight: "700", color: "#334155" },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  centerBox: {
    paddingVertical: 60,
    alignItems: "center",
    gap: 10,
  },
  loadingText: { fontSize: 13, fontWeight: "600", color: "#64748b" },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 28,
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  emptyCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  emptySub: { fontSize: 12.5, color: "#64748b", textAlign: "center", lineHeight: 18 },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  cardUnread: {
    borderColor: "#cbd5e1",
    backgroundColor: "#ffffff",
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  itemTitle: { flex: 1, fontSize: 13.5, fontWeight: "800", color: "#0f172a" },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: "#10b981",
  },
  itemBody: { fontSize: 12.5, color: "#475569", lineHeight: 18, fontWeight: "500" },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  itemTime: { fontSize: 11, color: "#94a3b8", fontWeight: "600" },
  markReadLink: { fontSize: 11.5, color: "#475569", fontWeight: "700", textDecorationLine: "underline" },
});
