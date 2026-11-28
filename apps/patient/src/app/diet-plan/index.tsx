import React, { useCallback, useMemo, useState } from "react";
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
import {
  getPatientProfile,
  patientFetch,
  SavedPatientProfile,
  syncPatientProfilesFromServer,
} from "../../services/auth";
import { API_BASE_URL } from "../../config/api";

interface DietAppointment {
  id: string;
  registrationId?: string;
  patientName: string;
  doctorName?: string;
  branch?: string;
  appointmentDate: string;
  dietPlan?: string;
  dietPlanFee?: number;
  isFeeCollected?: boolean;
  status: string;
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

export default function DietPlanScreen() {
  const router = useRouter();
  const [profiles, setProfiles] = useState<SavedPatientProfile[]>([]);
  const [selectedProfileKey, setSelectedProfileKey] = useState<string>("ALL");
  const [dietAppointments, setDietAppointments] = useState<DietAppointment[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadDietPlans = useCallback(async () => {
    try {
      const session = await getPatientProfile();
      const qs = session?.phone ? `?phone=${encodeURIComponent(session.phone)}` : "";

      const [syncedProfiles, aptRes] = await Promise.all([
        syncPatientProfilesFromServer(session?.phone),
        patientFetch<any>(`/patient-app/appointments${qs}`),
      ]);

      setProfiles(syncedProfiles);

      if (aptRes?.success && Array.isArray(aptRes.appointments)) {
        const eligible = aptRes.appointments.filter((a: any) => {
          const hasPlan = Boolean(a.dietPlan && String(a.dietPlan).trim().length > 0);
          const isPaid = Boolean(a.isFeeCollected);
          const isCompleted = String(a.status || "").toUpperCase() === "COMPLETED";
          return hasPlan && isPaid && isCompleted;
        });
        setDietAppointments(eligible);
        if (eligible.length > 0 && !expandedId) {
          setExpandedId(eligible[0].id);
        }
      }
    } catch {
      // Keep existing state
    } finally {
      setLoading(false);
    }
  }, [expandedId]);

  useFocusEffect(
    useCallback(() => {
      loadDietPlans();
    }, [loadDietPlans])
  );

  // Build profile selector tabs from synced profiles (or distinct patients in dietAppointments)
  const profileTabs = useMemo(() => {
    const map = new Map<string, { key: string; name: string; regId?: string }>();
    for (const p of profiles) {
      const key = p.registrationId?.trim().toUpperCase() || p.patientName.trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, { key, name: p.patientName, regId: p.registrationId });
      }
    }
    for (const a of dietAppointments) {
      const key = a.registrationId?.trim().toUpperCase() || a.patientName.trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, { key, name: a.patientName, regId: a.registrationId });
      }
    }
    return Array.from(map.values());
  }, [profiles, dietAppointments]);

  const visiblePlans = useMemo(() => {
    if (selectedProfileKey === "ALL" || profileTabs.length <= 1) {
      return dietAppointments;
    }
    return dietAppointments.filter((a) => {
      const key = a.registrationId?.trim().toUpperCase() || a.patientName.trim().toLowerCase();
      return key === selectedProfileKey;
    });
  }, [dietAppointments, selectedProfileKey, profileTabs.length]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color="#1e293b" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>My Diet Plan</Text>
          <Text style={styles.sub}>Paid &amp; prescribed homeopathy diet schedules</Text>
        </View>
      </View>

      {/* Profile Selector when multiple profiles exist */}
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
              await loadDietPlans();
              setRefreshing(false);
            }}
          />
        }
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#268ec8" />
            <Text style={styles.loadingText}>Loading diet plans...</Text>
          </View>
        ) : visiblePlans.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconBox}>
              <Ionicons name="nutrition-outline" size={32} color="#db2777" />
            </View>
            <Text style={styles.emptyTitle}>No Paid Diet Plan Available</Text>
            <Text style={styles.emptySub}>
              Once your doctor prescribes a diet plan in your consultation and the bill is paid, your personalized diet plan and PDF will appear here.
            </Text>
          </View>
        ) : (
          visiblePlans.map((apt) => {
            const isExpanded = expandedId === apt.id;
            return (
              <View key={apt.id} style={styles.card}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setExpandedId(isExpanded ? null : apt.id)}
                  style={styles.cardHeader}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.patName}>{apt.patientName}</Text>
                    <Text style={styles.meta}>
                      Doctor: {apt.doctorName || "Clinic Specialist"} •{" "}
                      {formatDDMMYYYY(apt.appointmentDate)}
                    </Text>
                    {apt.registrationId ? (
                      <Text style={styles.regIdText}>ID: {apt.registrationId}</Text>
                    ) : null}
                  </View>
                  <Ionicons
                    name={isExpanded ? "chevron-up" : "chevron-down"}
                    size={18}
                    color="#64748b"
                  />
                </TouchableOpacity>

                {isExpanded ? (
                  <View style={styles.planBody}>
                    <Text style={styles.planText}>{apt.dietPlan}</Text>
                  </View>
                ) : null}

                <View style={styles.pdfRow}>
                  <TouchableOpacity
                    style={[styles.pdfBtn, { flex: 1 }]}
                    onPress={() =>
                      Linking.openURL(
                        `${API_BASE_URL}/patient-app/diet-plan-pdf?id=${encodeURIComponent(apt.id)}`
                      )
                    }
                  >
                    <Ionicons name="document-text-outline" size={15} color="#ffffff" />
                    <Text style={styles.pdfBtnText}>View Diet Plan PDF</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.dlBtn}
                    onPress={() =>
                      Linking.openURL(
                        `${API_BASE_URL}/patient-app/diet-plan-pdf?id=${encodeURIComponent(apt.id)}&download=1`
                      )
                    }
                  >
                    <Ionicons name="download-outline" size={16} color="#0369a1" />
                    <Text style={styles.dlBtnText}>Download</Text>
                  </TouchableOpacity>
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
    borderRadius: 18,
    padding: 15,
    gap: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  patName: { fontSize: 15.5, fontWeight: "800", color: "#0f172a" },
  meta: { fontSize: 12, color: "#475569", fontWeight: "600" },
  regIdText: { fontSize: 11, fontWeight: "800", color: "#0369a1" },
  planBody: {
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  planText: { fontSize: 12.5, color: "#1e293b", lineHeight: 19 },
  pdfRow: { flexDirection: "row", gap: 8 },
  pdfBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#0369a1",
    borderRadius: 10,
    paddingVertical: 10,
  },
  pdfBtnText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
  dlBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  dlBtnText: { color: "#0369a1", fontSize: 12, fontWeight: "800" },
});
