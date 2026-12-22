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
  diseases?: string;
  appointmentDate: string;
  dietPlan?: string;
  dietPlanFee?: number;
  isFeeCollected?: boolean;
  status: string;
}

interface DayDietRow {
  day: number;
  breakfast: string;
  lunch: string;
  snacks: string;
  dinner: string;
}

function parseDietPlanStructured(planText?: string): {
  optedFocus: string;
  summaryLines: string[];
  days: DayDietRow[];
} {
  if (!planText || !planText.trim()) return { optedFocus: "", summaryLines: [], days: [] };
  const days: DayDietRow[] = [];
  const regex =
    /\[?DAY\s*(\d+)\]?:?\s*[\r\n]+\s*(?:[•*-]\s*)?Breakfast:[ \t]*([^\r\n]*)[\r\n]+\s*(?:[•*-]\s*)?Lunch:[ \t]*([^\r\n]*)[\r\n]+\s*(?:[•*-]\s*)?Snacks:[ \t]*([^\r\n]*)[\r\n]+\s*(?:[•*-]\s*)?Dinner:[ \t]*([^\r\n]*)/gi;
  let match: RegExpExecArray | null;
  let firstDayIndex = planText.length;
  while ((match = regex.exec(planText)) !== null) {
    if (match.index < firstDayIndex) firstDayIndex = match.index;
    const dayNum = parseInt(match[1], 10);
    if (!Number.isNaN(dayNum)) {
      days.push({
        day: dayNum,
        breakfast: match[2].trim(),
        lunch: match[3].trim(),
        snacks: match[4].trim(),
        dinner: match[5].trim(),
      });
    }
  }
  const headerText = planText.slice(0, firstDayIndex).trim();
  let optedFocus = "";
  const summaryLines: string[] = [];
  if (headerText) {
    let skipSection = false;
    for (const raw of headerText.split(/\r?\n/)) {
      const l = raw.trim();
      if (!l || /^[=-]+$/.test(l)) continue;
      if (/SPIRITUAL HOMEOPATHY CLINICS - PERSONALIZED 30-DAY DIET PLAN/i.test(l)) continue;
      if (/^PATIENT DETAILS:/i.test(l)) continue;
      if (/^•\s*(Patient Name|Reg ID|Age|Height|Weight|Calculated BMI|Healthy Ideal Weight|Prescribed Diet Plan Fee):/i.test(l)) continue;
      if (/CRITICAL 30-MINUTE DIGESTION RULE|^1\.\s*FOODS TO CONSUME|^2\.\s*FOODS TO STRICTLY AVOID|^3\.\s*MORNING & BEDTIME|^4\.\s*PERSONALIZED 30-DAY DAILY MEAL TABLE/i.test(l)) {
        skipSection = true;
        continue;
      }
      const focusMatch = l.match(/Clinical Focus & Deficiencies:\s*(.+)/i);
      if (focusMatch) {
        optedFocus = focusMatch[1].trim();
        continue;
      }
      if (skipSection) continue;
      summaryLines.push(l);
    }
  }
  return {
    optedFocus,
    summaryLines,
    days: days.sort((a, b) => a.day - b.day),
  };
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
  const [dayFilter, setDayFilter] = useState<"ALL" | "1-15" | "16-30">("ALL");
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
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={styles.patName}>{apt.patientName}</Text>
                    <Text style={styles.meta}>
                      {apt.doctorName || "Clinic Specialist"} •{" "}
                      {formatDDMMYYYY(apt.appointmentDate)}
                    </Text>
                    {apt.diseases ? (
                      <View style={styles.problemPill}>
                        <Ionicons name="medkit-outline" size={12} color="#475569" />
                        <Text style={styles.problemText} numberOfLines={1}>
                          Problem: {apt.diseases}
                        </Text>
                      </View>
                    ) : null}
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

                {isExpanded ? (() => {
                  const { optedFocus, summaryLines, days } = parseDietPlanStructured(apt.dietPlan);
                  const visibleDays = days.filter((d) => {
                    if (dayFilter === "1-15") return d.day >= 1 && d.day <= 15;
                    if (dayFilter === "16-30") return d.day >= 16;
                    return true;
                  });

                  return (
                    <View style={styles.planBody}>
                      {(optedFocus || summaryLines.length > 0) && (
                        <View style={styles.summaryBox}>
                          {optedFocus ? (
                            <Text style={styles.summaryHeading}>
                              {optedFocus}
                            </Text>
                          ) : null}
                          {summaryLines.map((line, idx) => {
                            const isSecHeading = /^\d+\.\s+/.test(line);
                            return (
                              <Text
                                key={idx}
                                style={isSecHeading ? styles.summarySubHeading : styles.summaryLine}
                              >
                                {line}
                              </Text>
                            );
                          })}
                        </View>
                      )}

                      {days.length > 0 ? (
                        <>
                          <View style={styles.filterRow}>
                            {(
                              [
                                { key: "ALL", label: `All (${days.length} Days)` },
                                { key: "1-15", label: "Days 1 - 15" },
                                { key: "16-30", label: "Days 16 - 30" },
                              ] as const
                            ).map((f) => {
                              const active = dayFilter === f.key;
                              return (
                                <TouchableOpacity
                                  key={f.key}
                                  style={[styles.filterPill, active && styles.filterPillActive]}
                                  onPress={() => setDayFilter(f.key)}
                                >
                                  <Text
                                    style={[
                                      styles.filterPillText,
                                      active && styles.filterPillTextActive,
                                    ]}
                                  >
                                    {f.label}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>

                          <ScrollView horizontal showsHorizontalScrollIndicator={true}>
                            <View style={styles.tableWrap}>
                              <View style={styles.tableHeaderRow}>
                                <Text style={[styles.thCell, styles.colDay]}>Day</Text>
                                <Text style={[styles.thCell, styles.colMeal]}>Breakfast</Text>
                                <Text style={[styles.thCell, styles.colMeal]}>Lunch</Text>
                                <Text style={[styles.thCell, styles.colMeal]}>Snacks</Text>
                                <Text style={[styles.thCell, styles.colMeal, { borderRightWidth: 0 }]}>
                                  Dinner
                                </Text>
                              </View>
                              {visibleDays.map((row, idx) => (
                                <View
                                  key={row.day}
                                  style={[
                                    styles.tableRow,
                                    idx % 2 === 1 && styles.tableRowAlt,
                                  ]}
                                >
                                  <View style={[styles.tdCell, styles.colDay]}>
                                    <Text style={styles.dayBadgeText}>Day {row.day}</Text>
                                  </View>
                                  <Text style={[styles.tdCell, styles.tdText, styles.colMeal]}>
                                    {row.breakfast || "—"}
                                  </Text>
                                  <Text style={[styles.tdCell, styles.tdText, styles.colMeal]}>
                                    {row.lunch || "—"}
                                  </Text>
                                  <Text style={[styles.tdCell, styles.tdText, styles.colMeal]}>
                                    {row.snacks || "—"}
                                  </Text>
                                  <Text
                                    style={[
                                      styles.tdCell,
                                      styles.tdText,
                                      styles.colMeal,
                                      { borderRightWidth: 0 },
                                    ]}
                                  >
                                    {row.dinner || "—"}
                                  </Text>
                                </View>
                              ))}
                            </View>
                          </ScrollView>
                        </>
                      ) : (
                        <Text style={styles.planText}>{apt.dietPlan}</Text>
                      )}
                    </View>
                  );
                })() : null}

                <View style={styles.pdfRow}>
                  <TouchableOpacity
                    style={[styles.pdfBtn, { flex: 1 }]}
                    onPress={() =>
                      Linking.openURL(
                        `${API_BASE_URL}/patient-app/diet-plan-pdf?id=${encodeURIComponent(apt.id)}&t=${Date.now()}`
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
                        `${API_BASE_URL}/patient-app/diet-plan-pdf?id=${encodeURIComponent(apt.id)}&download=1&t=${Date.now()}`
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
  problemPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginTop: 2,
  },
  problemText: { fontSize: 11.5, fontWeight: "700", color: "#334155" },
  planBody: {
    gap: 10,
    paddingTop: 4,
  },
  summaryBox: {
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 4,
  },
  summaryHeading: {
    fontSize: 12.5,
    fontWeight: "800",
    color: "#0369a1",
    marginBottom: 4,
  },
  summarySubHeading: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#0f172a",
    marginTop: 6,
    marginBottom: 2,
  },
  summaryLine: {
    fontSize: 11.5,
    color: "#475569",
    lineHeight: 17,
    fontWeight: "500",
  },
  filterRow: {
    flexDirection: "row",
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  filterPillActive: {
    backgroundColor: "#0284c7",
    borderColor: "#0284c7",
  },
  filterPillText: { fontSize: 11, fontWeight: "700", color: "#475569" },
  filterPillTextActive: { color: "#ffffff" },
  tableWrap: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#ffffff",
  },
  tableHeaderRow: {
    flexDirection: "row",
    backgroundColor: "#f1f5f9",
    borderBottomWidth: 1,
    borderBottomColor: "#cbd5e1",
  },
  thCell: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 11.5,
    fontWeight: "800",
    color: "#0f172a",
    borderRightWidth: 1,
    borderRightColor: "#e2e8f0",
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    backgroundColor: "#ffffff",
  },
  tableRowAlt: {
    backgroundColor: "#f8fafc",
  },
  tdCell: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRightWidth: 1,
    borderRightColor: "#e2e8f0",
    justifyContent: "center",
  },
  tdText: {
    fontSize: 11.5,
    color: "#334155",
    lineHeight: 16,
    fontWeight: "500",
  },
  colDay: { width: 68 },
  colMeal: { width: 155 },
  dayBadgeText: { fontSize: 11.5, fontWeight: "800", color: "#0369a1" },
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
