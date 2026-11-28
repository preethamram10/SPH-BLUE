import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Linking,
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
import { getPatientProfile, patientFetch } from "../../services/auth";

interface SharedLinkItem {
  id: string;
  name: string;
  url: string;
  patientName: string;
  doctorName: string;
  appointmentDate: string;
}

function formatDDMMYYYY(dateStr?: string): string {
  if (!dateStr) return "—";
  const raw = dateStr.trim().split("T")[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split("-");
    return `${d}-${m}-${y}`;
  }
  return dateStr;
}

export default function SharedMediaScreen() {
  const router = useRouter();
  const [items, setItems] = useState<SharedLinkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadSharedMedia = useCallback(async () => {
    try {
      const profile = await getPatientProfile();
      const qs = profile?.phone ? `?phone=${encodeURIComponent(profile.phone)}` : "";
      const res = await patientFetch<any>(`/patient-app/appointments${qs}`);
      if (res?.success && Array.isArray(res.appointments)) {
        const collected: SharedLinkItem[] = [];
        for (const apt of res.appointments) {
          const isCompleted = String(apt.status || "").toUpperCase() === "COMPLETED";
          if (!isCompleted || !Array.isArray(apt.sharedMediaLinks)) continue;
          for (const link of apt.sharedMediaLinks) {
            if (!link?.url) continue;
            collected.push({
              id: `${apt.id}_${link.id || link.url}`,
              name: link.name || "Shared Resource",
              url: link.url,
              patientName: apt.patientName || "Patient",
              doctorName: apt.doctorName || "Clinic Doctor",
              appointmentDate: apt.appointmentDate || "",
            });
          }
        }
        setItems(collected);
      }
    } catch {
      // Keep existing
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadSharedMedia();
    }, [loadSharedMedia])
  );

  const openUrl = (url: string) => {
    const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    Linking.openURL(normalized).catch(() => {});
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color="#1e293b" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>Shared Media</Text>
          <Text style={styles.sub}>Videos &amp; guides shared by your doctor after consultation</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await loadSharedMedia();
              setRefreshing(false);
            }}
          />
        }
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#268ec8" />
            <Text style={styles.loadingText}>Loading shared media...</Text>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconBox}>
              <Ionicons name="play-circle-outline" size={34} color="#db2777" />
            </View>
            <Text style={styles.emptyTitle}>No shared media yet</Text>
            <Text style={styles.emptySub}>
              Links, videos, and guides attached by your doctor during consultation will appear here once your visit is completed.
            </Text>
          </View>
        ) : (
          items.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={styles.card}
              activeOpacity={0.85}
              onPress={() => openUrl(item.url)}
            >
              <View style={styles.iconBox}>
                <Ionicons name="play-circle" size={24} color="#db2777" />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.title} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {item.patientName} • {item.doctorName}
                </Text>
                <Text style={styles.dateText}>
                  {formatDDMMYYYY(item.appointmentDate)}
                </Text>
              </View>
              <View style={styles.openPill}>
                <Text style={styles.openText}>Open</Text>
                <Ionicons name="open-outline" size={13} color="#ffffff" />
              </View>
            </TouchableOpacity>
          ))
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
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#eef2f6",
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
  },
  heading: { fontSize: 19, fontWeight: "800", color: "#0f172a" },
  sub: { fontSize: 12, color: "#64748b", marginTop: 1 },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  centerBox: { paddingVertical: 48, alignItems: "center", gap: 10 },
  loadingText: { fontSize: 13, color: "#64748b", fontWeight: "600" },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 28,
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  emptyIconBox: {
    width: 58,
    height: 58,
    borderRadius: 20,
    backgroundColor: "#fdf2f8",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: "#1e293b" },
  emptySub: { fontSize: 12.5, color: "#64748b", textAlign: "center", lineHeight: 18 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "#fdf2f8",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 14.5, fontWeight: "800", color: "#0f172a" },
  meta: { fontSize: 12, color: "#475569", fontWeight: "600" },
  dateText: { fontSize: 11, color: "#64748b" },
  openPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#0369a1",
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  openText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
});
