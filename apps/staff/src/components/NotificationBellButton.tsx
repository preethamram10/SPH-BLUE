import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  AppState,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import { API_BASE_URL } from "../config/api";
import { authFetch } from "../services/auth";

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  branch?: string;
  createdAt: string;
  isRead: boolean;
}

interface NotificationBellButtonProps {
  role: string;
  branch?: string;
  userId?: string;
  readerKey?: string;
}

function formatNotificationTime(isoStr: string): string {
  if (!isoStr) return "";
  const dt = new Date(isoStr);
  if (isNaN(dt.getTime())) return "";
  const now = new Date();
  const isToday =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  const timePart = dt.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  if (isToday) return `Today, ${timePart}`;
  const datePart = dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
  });
  return `${datePart}, ${timePart}`;
}

export const NotificationBellButton: React.FC<NotificationBellButtonProps> = ({
  role,
  branch = "",
  userId = "",
  readerKey,
}) => {
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [storedUserId, setStoredUserId] = useState("");

  const [authReady, setAuthReady] = useState(Boolean(userId));

  useEffect(() => {
    if (userId) {
      setAuthReady(true);
      return;
    }
    let active = true;
    (async () => {
      try {
        const [staffRaw, doctorRaw] = await Promise.all([
          SecureStore.getItemAsync("spiritualhomeo_active_staff").catch(() => null),
          SecureStore.getItemAsync("spiritualhomeo_active_doctor").catch(() => null),
        ]);
        let id = "";
        if (staffRaw) {
          id = JSON.parse(staffRaw)?.id || "";
        }
        if (!id && doctorRaw) {
          id = JSON.parse(doctorRaw)?.id || "";
        }
        if (active && id) setStoredUserId(String(id));
      } catch {}
      finally {
        if (active) setAuthReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [userId]);

  const effectiveUserId = userId || storedUserId;
  const effectiveReaderKey = readerKey || `${role}_${effectiveUserId || branch || "STAFF"}`;

  const fetchNotifications = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const qs = new URLSearchParams({
        role: role || "",
        branch: branch || "",
        userId: effectiveUserId || "",
        readerKey: effectiveReaderKey,
      }).toString();
      const res = await authFetch(`${API_BASE_URL}/notifications?${qs}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.notifications)) {
        setItems(data.notifications.slice(0, 10));
        setUnreadCount(Number(data.unreadCount) || 0);
      }
    } catch {
      // Keep existing state
    } finally {
      if (!silent) setLoading(false);
    }
  }, [role, branch, effectiveUserId, effectiveReaderKey]);

  useEffect(() => {
    if (!authReady) return;
    fetchNotifications(true);
    const interval = setInterval(() => {
      if (AppState.currentState === "active") {
        fetchNotifications(true);
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [authReady, fetchNotifications]);

  const handleMarkRead = async (id: string) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, isRead: true } : it)));
    setUnreadCount((c) => Math.max(0, c - 1));
    try {
      await authFetch(`${API_BASE_URL}/notifications`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mark_read",
          id,
          readerKey: effectiveReaderKey,
          role,
          branch,
          userId: effectiveUserId,
        }),
      });
    } catch {}
  };

  const handleMarkAllRead = async () => {
    setItems((prev) => prev.map((it) => ({ ...it, isRead: true })));
    setUnreadCount(0);
    try {
      await authFetch(`${API_BASE_URL}/notifications`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mark_all_read",
          readerKey: effectiveReaderKey,
          role,
          branch,
          userId: effectiveUserId,
        }),
      });
    } catch {}
  };

  return (
    <>
      <TouchableOpacity
        style={styles.bellBtn}
        onPress={() => {
          setVisible(true);
          fetchNotifications(false);
        }}
        activeOpacity={0.7}
      >
        <Ionicons name="notifications-outline" size={20} color="#0f172a" />
        {unreadCount > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
          </View>
        )}
      </TouchableOpacity>

      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.header}>
              <View>
                <Text style={styles.headerTitle}>Notifications</Text>
                <Text style={styles.headerSub}>Latest 10 updates</Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                {unreadCount > 0 && (
                  <TouchableOpacity style={styles.markAllBtn} onPress={handleMarkAllRead} activeOpacity={0.75}>
                    <Text style={styles.markAllText}>Mark all read</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.closeBtn} onPress={() => setVisible(false)} activeOpacity={0.75}>
                  <Ionicons name="close" size={18} color="#334155" />
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView style={styles.list} contentContainerStyle={{ paddingBottom: 16 }}>
              {loading && items.length === 0 ? (
                <View style={styles.emptyBox}>
                  <ActivityIndicator size="small" color="#334155" />
                  <Text style={styles.emptyText}>Loading notifications...</Text>
                </View>
              ) : items.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="notifications-off-outline" size={28} color="#94a3b8" />
                  <Text style={styles.emptyText}>No recent notifications</Text>
                </View>
              ) : (
                items.map((item) => (
                  <View
                    key={item.id}
                    style={[
                      styles.itemCard,
                      !item.isRead && styles.itemCardUnread,
                    ]}
                  >
                    <View style={styles.itemTop}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                        {!item.isRead && <View style={styles.unreadDot} />}
                        <Text style={[styles.itemTitle, item.isRead && styles.itemTitleRead]} numberOfLines={2}>
                          {item.title}
                        </Text>
                      </View>
                      <Text style={styles.itemTime}>{formatNotificationTime(item.createdAt)}</Text>
                    </View>

                    {!!item.body && (
                      <Text style={[styles.itemBody, item.isRead && styles.itemBodyRead]}>
                        {item.body}
                      </Text>
                    )}

                    {!item.isRead && (
                      <View style={styles.itemFooter}>
                        <TouchableOpacity
                          style={styles.markReadBtn}
                          onPress={() => handleMarkRead(item.id)}
                          activeOpacity={0.75}
                        >
                          <Ionicons name="checkmark-done-outline" size={13} color="#334155" />
                          <Text style={styles.markReadText}>Mark as read</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  bellBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: "#0f172a",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: "#ffffff",
  },
  badgeText: {
    color: "#ffffff",
    fontSize: 9.5,
    fontWeight: "800",
  },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "center",
    padding: 16,
  },
  sheet: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    maxHeight: "78%",
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    backgroundColor: "#ffffff",
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#0f172a",
  },
  headerSub: {
    fontSize: 11,
    color: "#64748b",
    marginTop: 1,
  },
  markAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#f8fafc",
  },
  markAllText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#0f172a",
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  list: {
    padding: 12,
  },
  emptyBox: {
    paddingVertical: 36,
    alignItems: "center",
    gap: 8,
  },
  emptyText: {
    fontSize: 12.5,
    color: "#64748b",
    fontWeight: "600",
  },
  itemCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  itemCardUnread: {
    backgroundColor: "#f8fafc",
    borderColor: "#cbd5e1",
  },
  itemTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#0f172a",
    marginTop: 4,
  },
  itemTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0f172a",
    flex: 1,
  },
  itemTitleRead: {
    fontWeight: "600",
    color: "#475569",
  },
  itemTime: {
    fontSize: 10.5,
    color: "#64748b",
    fontWeight: "500",
  },
  itemBody: {
    fontSize: 12,
    color: "#334155",
    marginTop: 5,
    lineHeight: 17,
  },
  itemBodyRead: {
    color: "#64748b",
  },
  itemFooter: {
    marginTop: 8,
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  markReadBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#ffffff",
  },
  markReadText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#334155",
  },
});
