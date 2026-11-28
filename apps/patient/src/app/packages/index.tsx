import React, { useCallback, useMemo, useState } from "react";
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

interface PackagePayment {
  id: string;
  amount: number;
  paidAt: string;
  paymentMethod: string;
  invoiceId?: string;
}

interface PackageVisit {
  id: string;
  token?: string;
  appointmentDate: string;
  timeSlot?: string;
  doctorName: string;
  branch: string;
  diseases?: string;
}

interface PackageItem {
  id: string;
  registrationId: string;
  patientName: string;
  packageName: string;
  durationMonths: number;
  startDate: string;
  endDate: string;
  totalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  status: string;
  daysLeft: number;
  visitCount: number;
  payments: PackagePayment[];
  packageVisits: PackageVisit[];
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

export default function PackagesScreen() {
  const router = useRouter();
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [selectedProfileKey, setSelectedProfileKey] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadPackages = useCallback(async () => {
    try {
      const profile = await getPatientProfile();
      const qs = profile?.phone ? `?phone=${encodeURIComponent(profile.phone)}` : "";
      const path = `/patient-app/packages${qs}`;
      const cached = getCachedResponse<any>(path);
      if (cached?.success && Array.isArray(cached.packages)) {
        setPackages(cached.packages);
        setLoading(false);
      }
      const res = await patientFetch<any>(path);
      if (res?.success && Array.isArray(res.packages)) {
        setPackages(res.packages);
      }
    } catch {
      // Keep existing
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadPackages();
    }, [loadPackages])
  );

  const profileTabs = useMemo(() => {
    const map = new Map<string, { key: string; name: string; regId: string }>();
    for (const p of packages) {
      const key = p.registrationId?.trim().toUpperCase() || p.patientName.trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, { key, name: p.patientName, regId: p.registrationId });
      }
    }
    return Array.from(map.values());
  }, [packages]);

  const visiblePackages = useMemo(() => {
    if (selectedProfileKey === "ALL" || profileTabs.length <= 1) return packages;
    return packages.filter((p) => {
      const key = p.registrationId?.trim().toUpperCase() || p.patientName.trim().toLowerCase();
      return key === selectedProfileKey;
    });
  }, [packages, selectedProfileKey, profileTabs.length]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color="#1e293b" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>My Packages</Text>
          <Text style={styles.sub}>Active treatment packages, visits &amp; payments</Text>
        </View>
      </View>

      {profileTabs.length > 1 ? (
        <View style={styles.profileBar}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.profileRow}
          >
            <TouchableOpacity
              style={[
                styles.profileChip,
                selectedProfileKey === "ALL" && styles.profileChipActive,
              ]}
              onPress={() => setSelectedProfileKey("ALL")}
            >
              <Text
                style={[
                  styles.profileChipText,
                  selectedProfileKey === "ALL" && { color: "#ffffff" },
                ]}
              >
                All Profiles
              </Text>
            </TouchableOpacity>

            {profileTabs.map((pt) => {
              const active = selectedProfileKey === pt.key;
              return (
                <TouchableOpacity
                  key={pt.key}
                  style={[styles.profileChip, active && styles.profileChipActive]}
                  onPress={() => setSelectedProfileKey(pt.key)}
                >
                  <Text style={[styles.profileChipText, active && { color: "#ffffff" }]}>
                    {pt.name}
                  </Text>
                  {pt.regId ? (
                    <Text style={[styles.profileChipId, active && { color: "#e0f2fe" }]}>
                      {pt.regId}
                    </Text>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await loadPackages();
              setRefreshing(false);
            }}
          />
        }
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#268ec8" />
            <Text style={styles.loadingText}>Loading packages...</Text>
          </View>
        ) : visiblePackages.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconBox}>
              <Ionicons name="cube-outline" size={32} color="#0284c7" />
            </View>
            <Text style={styles.emptyTitle}>No Packages Found</Text>
            <Text style={styles.emptySub}>
              If you enroll in a treatment package at the clinic, your validity dates, visits, and payment details will appear here.
            </Text>
          </View>
        ) : (
          visiblePackages.map((pkg) => {
            const isActive = String(pkg.status).toUpperCase() === "ACTIVE";
            return (
              <View key={pkg.id} style={styles.pkgCard}>
                {/* Header */}
                <View style={styles.pkgTopRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pkgTitle}>{pkg.packageName}</Text>
                    <Text style={styles.pkgPatient}>
                      {pkg.patientName} {pkg.registrationId ? `• ${pkg.registrationId}` : ""}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusPill,
                      { backgroundColor: isActive ? "#dcfce7" : "#f1f5f9" },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        { color: isActive ? "#15803d" : "#475569" },
                      ]}
                    >
                      {pkg.status}
                    </Text>
                  </View>
                </View>

                {/* Dates & Days Left */}
                <View style={styles.metricsGrid}>
                  <View style={styles.metricBox}>
                    <Text style={styles.metricLabel}>Activated Date</Text>
                    <Text style={styles.metricVal}>{formatDDMMYYYY(pkg.startDate)}</Text>
                  </View>
                  <View style={styles.metricBox}>
                    <Text style={styles.metricLabel}>End Date</Text>
                    <Text style={styles.metricVal}>{formatDDMMYYYY(pkg.endDate)}</Text>
                  </View>
                  <View style={styles.metricBox}>
                    <Text style={styles.metricLabel}>Days Left</Text>
                    <Text style={[styles.metricVal, { color: "#0369a1" }]}>
                      {pkg.daysLeft} days
                    </Text>
                  </View>
                </View>

                {/* Amounts & Visits */}
                <View style={styles.metricsGrid}>
                  <View style={styles.metricBox}>
                    <Text style={styles.metricLabel}>Total Amount</Text>
                    <Text style={styles.metricVal}>₹{Number(pkg.totalAmount || 0).toLocaleString()}</Text>
                  </View>
                  <View style={styles.metricBox}>
                    <Text style={styles.metricLabel}>Paid</Text>
                    <Text style={[styles.metricVal, { color: "#15803d" }]}>
                      ₹{Number(pkg.paidAmount || 0).toLocaleString()}
                    </Text>
                  </View>
                  <View style={styles.metricBox}>
                    <Text style={styles.metricLabel}>Balance</Text>
                    <Text
                      style={[
                        styles.metricVal,
                        { color: pkg.pendingAmount > 0 ? "#dc2626" : "#15803d" },
                      ]}
                    >
                      ₹{Number(pkg.pendingAmount || 0).toLocaleString()}
                    </Text>
                  </View>
                </View>

                {/* Package Visits */}
                <View style={styles.subSection}>
                  <Text style={styles.subHeading}>
                    Package Visits ({pkg.visitCount || 0})
                  </Text>
                  {pkg.packageVisits?.length > 0 ? (
                    pkg.packageVisits.map((v) => (
                      <View key={v.id} style={styles.listRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowTitle}>
                            {formatDDMMYYYY(v.appointmentDate)} • {v.doctorName}
                          </Text>
                          <Text style={styles.rowSub}>
                            {v.branch}
                            {v.token ? ` • ${v.token}` : ""}
                            {v.diseases ? ` • ${v.diseases}` : ""}
                          </Text>
                        </View>
                      </View>
                    ))
                  ) : (
                    <Text style={styles.emptyMini}>No visits recorded under this package yet.</Text>
                  )}
                </View>

                {/* Payment History */}
                <View style={styles.subSection}>
                  <Text style={styles.subHeading}>
                    Payment History ({pkg.payments?.length || 0})
                  </Text>
                  {pkg.payments?.length > 0 ? (
                    pkg.payments.map((pay) => (
                      <View key={pay.id} style={styles.listRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowTitle}>
                            {formatDDMMYYYY(pay.paidAt)} • {pay.paymentMethod}
                          </Text>
                          {pay.invoiceId ? (
                            <Text style={styles.rowSub}>Invoice: {pay.invoiceId}</Text>
                          ) : null}
                        </View>
                        <Text style={styles.payAmt}>
                          ₹{Number(pay.amount || 0).toLocaleString()}
                        </Text>
                      </View>
                    ))
                  ) : (
                    <Text style={styles.emptyMini}>No installment payments recorded yet.</Text>
                  )}
                </View>
              </View>
            );
          })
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
  profileBar: {
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#eef2f6",
    paddingVertical: 10,
  },
  profileRow: { paddingHorizontal: 16, gap: 8 },
  profileChip: {
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignItems: "center",
  },
  profileChipActive: {
    backgroundColor: "#0284c7",
    borderColor: "#0284c7",
  },
  profileChipText: { fontSize: 12, fontWeight: "800", color: "#1e293b" },
  profileChipId: { fontSize: 10, fontWeight: "700", color: "#64748b", marginTop: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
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
    backgroundColor: "#f0f9ff",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: "#1e293b" },
  emptySub: { fontSize: 12.5, color: "#64748b", textAlign: "center", lineHeight: 18 },
  pkgCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#0f172a",
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 8,
    elevation: 2,
  },
  pkgTopRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  pkgTitle: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  pkgPatient: { fontSize: 12, color: "#64748b", fontWeight: "600", marginTop: 2 },
  statusPill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 8 },
  statusText: { fontSize: 10.5, fontWeight: "800" },
  metricsGrid: { flexDirection: "row", gap: 8 },
  metricBox: {
    flex: 1,
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: "#eef2f6",
  },
  metricLabel: { fontSize: 10, fontWeight: "700", color: "#64748b" },
  metricVal: { fontSize: 13, fontWeight: "800", color: "#0f172a", marginTop: 3 },
  subSection: {
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingTop: 10,
    gap: 6,
  },
  subHeading: { fontSize: 13, fontWeight: "800", color: "#1e293b" },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#f8fafc",
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  rowTitle: { fontSize: 12, fontWeight: "700", color: "#0f172a" },
  rowSub: { fontSize: 11, color: "#64748b", marginTop: 1 },
  payAmt: { fontSize: 13, fontWeight: "800", color: "#15803d" },
  emptyMini: { fontSize: 12, color: "#94a3b8" },
});
