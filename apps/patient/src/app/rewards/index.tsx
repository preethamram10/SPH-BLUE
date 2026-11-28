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
import { getCachedResponse, getPatientProfile, patientFetch } from "../../services/auth";

interface RewardEntry {
  id: string;
  appointmentId: string;
  token?: string;
  patientName: string;
  doctorName?: string;
  branch?: string;
  points: number;
  earnedAt: string;
  expiresAt: string;
  isExpired?: boolean;
}

function formatDateTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const time = d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return `${dd}-${mm}-${yyyy} • ${time}`;
}

function formatDateOnly(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

export default function RewardsScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [walletCode, setWalletCode] = useState("");
  const [activePoints, setActivePoints] = useState(0);
  const [pointsPerAppointment, setPointsPerAppointment] = useState(100);
  const [entries, setEntries] = useState<RewardEntry[]>([]);

  const loadWallet = useCallback(async () => {
    try {
      const profile = await getPatientProfile();
      const params = new URLSearchParams();
      if (profile?.phone) params.set("phone", profile.phone);
      if (profile?.patientName) params.set("name", profile.patientName);
      if (profile?.registrationId) params.set("registrationId", profile.registrationId);

      const path = `/patient-app/rewards?${params.toString()}`;
      const cached = getCachedResponse<any>(path);
      if (cached?.success && cached.wallet) {
        setWalletCode(cached.wallet.walletCode || "");
        setActivePoints(Number(cached.wallet.activePoints || 0));
        setPointsPerAppointment(Number(cached.wallet.pointsPerAppointment ?? 100));
        setEntries(Array.isArray(cached.wallet.entries) ? cached.wallet.entries : []);
        setLoading(false);
      }

      const res = await patientFetch<any>(path);
      if (res?.success && res.wallet) {
        setWalletCode(res.wallet.walletCode || "");
        setActivePoints(Number(res.wallet.activePoints || 0));
        setPointsPerAppointment(Number(res.wallet.pointsPerAppointment ?? 100));
        setEntries(Array.isArray(res.wallet.entries) ? res.wallet.entries : []);
      }
    } catch {
      // Keep existing state
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadWallet();
    }, [loadWallet])
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color="#1e293b" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>My Wallet &amp; Rewards</Text>
          <Text style={styles.sub}>Exclusive to Patient App bookings</Text>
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
              await loadWallet();
              setRefreshing(false);
            }}
          />
        }
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#268ec8" />
            <Text style={styles.loadingText}>Loading your reward wallet...</Text>
          </View>
        ) : (
          <>
            {/* Wallet Balance & Unique Code Card */}
            <View style={styles.walletCard}>
              <View style={styles.walletTop}>
                <View>
                  <Text style={styles.walletLabel}>AVAILABLE REWARD POINTS</Text>
                  <Text style={styles.walletPoints}>{activePoints} pts</Text>
                </View>
                <View style={styles.walletIconBadge}>
                  <Ionicons name="wallet-outline" size={24} color="#ffffff" />
                </View>
              </View>

              <View style={styles.codeBox}>
                <View>
                  <Text style={styles.codeLabel}>YOUR UNIQUE WALLET CODE</Text>
                  <Text style={styles.codeValue}>{walletCode || "SPH0000000"}</Text>
                </View>
                <View style={styles.exclusivePill}>
                  <Text style={styles.exclusiveText}>+{pointsPerAppointment} / Completed Visit</Text>
                </View>
              </View>

              {/* 4-Month Expiry Notice */}
              <View style={styles.expiryBanner}>
                <Ionicons name="time-outline" size={15} color="#ffffff" />
                <Text style={styles.expiryBannerText}>
                  Note: Reward points expire 4 months from the date earned and are credited only after your Patient App appointment is completed.
                </Text>
              </View>
            </View>

            {/* Points History */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Points History ({entries.length})</Text>
            </View>

            {entries.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="gift-outline" size={32} color="#94a3b8" />
                <Text style={styles.emptyTitle}>No reward points earned yet</Text>
                <Text style={styles.emptySub}>
                  Book your consultation via the Patient App. Once your visit is completed, +{pointsPerAppointment} reward points will be credited automatically!
                </Text>
              </View>
            ) : (
              entries.map((item) => (
                <View
                  key={item.id}
                  style={[styles.entryCard, item.isExpired && { opacity: 0.6 }]}
                >
                  <View style={styles.entryLeft}>
                    <View style={styles.entryIcon}>
                      <Ionicons
                        name={item.isExpired ? "time-outline" : "add-circle-outline"}
                        size={20}
                        color={item.isExpired ? "#64748b" : "#15803d"}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.entryTitle} numberOfLines={1}>
                        {item.patientName} • {item.doctorName || "Consultation"}
                      </Text>
                      <Text style={styles.entryDate}>{formatDateTime(item.earnedAt)}</Text>
                      <Text style={styles.entryExpiry}>
                        {item.isExpired
                          ? `Expired on ${formatDateOnly(item.expiresAt)}`
                          : `Valid till ${formatDateOnly(item.expiresAt)}`}
                      </Text>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.ptsBadge,
                      item.isExpired ? styles.ptsBadgeExpired : styles.ptsBadgeActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.ptsBadgeText,
                        item.isExpired ? { color: "#64748b" } : { color: "#15803d" },
                      ]}
                    >
                      +{item.points}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </>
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
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  centerBox: { paddingVertical: 48, alignItems: "center", gap: 10 },
  loadingText: { fontSize: 13, color: "#64748b", fontWeight: "600" },
  walletCard: {
    backgroundColor: "#0284c7",
    borderRadius: 22,
    padding: 18,
    gap: 14,
    shadowColor: "#0284c7",
    shadowOpacity: 0.22,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 14,
    elevation: 4,
  },
  walletTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  walletLabel: { fontSize: 10.5, fontWeight: "800", color: "#e0f2fe", letterSpacing: 0.7 },
  walletPoints: { fontSize: 30, fontWeight: "900", color: "#ffffff", marginTop: 2 },
  walletIconBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: "rgba(255, 255, 255, 0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  codeBox: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  codeLabel: { fontSize: 9.5, fontWeight: "700", color: "#64748b", letterSpacing: 0.6 },
  codeValue: { fontSize: 17, fontWeight: "900", color: "#0369a1", letterSpacing: 1.5, marginTop: 2 },
  exclusivePill: {
    backgroundColor: "#f7fee7",
    borderWidth: 1,
    borderColor: "#d9f99d",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  exclusiveText: { fontSize: 10.5, fontWeight: "800", color: "#3f6212" },
  expiryBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    borderRadius: 12,
    padding: 10,
  },
  expiryBannerText: {
    flex: 1,
    fontSize: 11.5,
    color: "#f0f9ff",
    lineHeight: 16,
    fontWeight: "600",
  },
  sectionHeader: { marginTop: 4 },
  sectionTitle: { fontSize: 15.5, fontWeight: "800", color: "#1e293b" },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 26,
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: "#1e293b" },
  emptySub: { fontSize: 12.5, color: "#64748b", textAlign: "center", lineHeight: 18 },
  entryCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderWidth: 1,
    borderColor: "#eef2f6",
  },
  entryLeft: { flexDirection: "row", alignItems: "center", gap: 11, flex: 1 },
  entryIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#f0fdf4",
    alignItems: "center",
    justifyContent: "center",
  },
  entryTitle: { fontSize: 13.5, fontWeight: "800", color: "#0f172a" },
  entryDate: { fontSize: 11.5, color: "#475569", marginTop: 2, fontWeight: "600" },
  entryExpiry: { fontSize: 10.5, color: "#64748b", marginTop: 2 },
  ptsBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  ptsBadgeActive: { backgroundColor: "#dcfce7" },
  ptsBadgeExpired: { backgroundColor: "#f1f5f9" },
  ptsBadgeText: { fontSize: 13.5, fontWeight: "900" },
});
