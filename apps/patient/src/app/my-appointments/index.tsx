import React, { useCallback, useMemo, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Linking,
  Modal,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { getCachedResponse, getPatientProfile, patientFetch } from "../../services/auth";
import { API_BASE_URL } from "../../config/api";
import {
  ActionableAppointment,
  fetchBranchPhoneMap,
  RescheduleAppointmentModal,
  UpcomingActionButtons,
} from "../../components/UpcomingAppointmentActions";

interface AppointmentItem {
  id: string;
  token?: string;
  patientName: string;
  doctorName?: string;
  branch?: string;
  consultationMode?: string;
  appointmentDate: string;
  timeSlot: string;
  diseases?: string;
  status: string;
  visitType?: string;
  followUpDate?: string;
  activeFollowUpDate?: string;
  invoiceId?: string;
  totalPaid?: number;
}

type TabKey = "UPCOMING" | "COMPLETED" | "FOLLOWUPS";

function formatDateDDMMYYYY(dateStr?: string): string {
  if (!dateStr) return "—";
  const raw = dateStr.trim().split("T")[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [yyyy, mm, dd] = raw.split("-");
    return `${dd}-${mm}-${yyyy}`;
  }
  if (/^\d{2}-\d{2}-\d{4}$/.test(raw)) {
    return raw;
  }
  const parsed = new Date(dateStr);
  if (!Number.isNaN(parsed.getTime())) {
    const dd = String(parsed.getDate()).padStart(2, "0");
    const mm = String(parsed.getMonth() + 1).padStart(2, "0");
    const yyyy = parsed.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }
  return dateStr;
}

export default function MyAppointmentsScreen() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabKey>("UPCOMING");
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [medicalRequests, setMedicalRequests] = useState<any[]>([]);
  const [requestTarget, setRequestTarget] = useState<AppointmentItem | null>(null);
  const [submittingReq, setSubmittingReq] = useState(false);
  const [branchPhones, setBranchPhones] = useState<Record<string, string>>({});
  const [rescheduleTarget, setRescheduleTarget] = useState<ActionableAppointment | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadAppointments = useCallback(async () => {
    try {
      const profile = await getPatientProfile();
      const qs = profile?.phone ? `?phone=${encodeURIComponent(profile.phone)}` : "";
      const aptPath = `/patient-app/appointments${qs}`;
      const medPath = `/patient-app/medical-requests${qs}`;

      const cachedApts = getCachedResponse<any>(aptPath);
      if (cachedApts?.success && Array.isArray(cachedApts.appointments)) {
        setAppointments(cachedApts.appointments);
        setLoading(false);
      }

      fetchBranchPhoneMap().then(setBranchPhones).catch(() => {});

      const [res, medRes] = await Promise.all([
        patientFetch<any>(aptPath),
        patientFetch<any>(medPath),
      ]);
      if (res?.success && Array.isArray(res.appointments)) {
        setAppointments(res.appointments);
      }
      if (medRes?.success && Array.isArray(medRes.requests)) {
        setMedicalRequests(medRes.requests);
      }
    } catch {
      // Keep existing list
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAppointments();
    }, [loadAppointments])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadAppointments();
    } finally {
      setRefreshing(false);
    }
  };

  const categorized = useMemo(() => {
    const upcoming: AppointmentItem[] = [];
    const completed: AppointmentItem[] = [];
    const followups: AppointmentItem[] = [];

    for (const apt of appointments) {
      const st = String(apt.status || "").toUpperCase();
      const vt = String(apt.visitType || "").toUpperCase();

      if (vt === "REVISIT" || vt === "IN_DURATION" || vt.includes("FOLLOW")) {
        followups.push(apt);
      }
      if (st === "COMPLETED") {
        completed.push(apt);
      } else if (st !== "CANCELLED") {
        upcoming.push(apt);
      }
    }

    return { upcoming, completed, followups };
  }, [appointments]);

  const currentList =
    activeTab === "UPCOMING"
      ? categorized.upcoming
      : activeTab === "COMPLETED"
        ? categorized.completed
        : categorized.followups;

  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: "UPCOMING", label: "Upcoming", count: categorized.upcoming.length },
    { key: "COMPLETED", label: "Completed", count: categorized.completed.length },
    { key: "FOLLOWUPS", label: "Follow-ups", count: categorized.followups.length },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color="#1e293b" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>My Appointments</Text>
          <Text style={styles.sub}>Track upcoming, completed &amp; follow-up visits</Text>
        </View>
      </View>

      {/* 3 Section Tabs */}
      <View style={styles.tabsWrap}>
        {tabs.map((t) => {
          const active = activeTab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              style={[styles.tabBtn, active && styles.tabBtnActive]}
              onPress={() => setActiveTab(t.key)}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {t.label} ({t.count})
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#8ab82d"]} />
        }
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#268ec8" />
            <Text style={styles.loadingText}>Loading appointments...</Text>
          </View>
        ) : currentList.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconBox}>
              <Ionicons name="calendar-outline" size={30} color="#7ea831" />
            </View>
            <Text style={styles.emptyTitle}>
              {activeTab === "UPCOMING"
                ? "No upcoming appointments"
                : activeTab === "COMPLETED"
                  ? "No completed visits yet"
                  : "No follow-ups scheduled"}
            </Text>
            <Text style={styles.emptySub}>
              Book a consultation with our specialists anytime.
            </Text>
            <TouchableOpacity
              style={styles.bookBtn}
              onPress={() => router.push("/(tabs)/book-appointment" as any)}
            >
              <Text style={styles.bookBtnText}>Book Appointment</Text>
            </TouchableOpacity>
          </View>
        ) : (
          currentList.map((apt) => {
            const isCompleted = String(apt.status).toUpperCase() === "COMPLETED";
            return (
              <View key={apt.id} style={styles.card}>
                  <View style={styles.cardTopRow}>
                    <View style={styles.tokenPill}>
                      <Text style={styles.tokenText}>{apt.token || "SPH"}</Text>
                    </View>
                    {String(apt.status || "").toUpperCase() !== "COLLECT_FEE" ? (
                      <View
                        style={[
                          styles.statusPill,
                          isCompleted ? styles.statusCompleted : styles.statusUpcoming,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusText,
                            isCompleted ? { color: "#15803d" } : { color: "#0369a1" },
                          ]}
                        >
                          {apt.status || "SCHEDULED"}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                <Text style={styles.patientName}>{apt.patientName || "Patient"}</Text>
                <Text style={styles.doctorLine}>
                  Doctor: {apt.doctorName || "Clinic Specialist"}
                  {apt.diseases ? ` • ${apt.diseases}` : ""}
                </Text>

                <View style={styles.metaBox}>
                  <View style={styles.metaItem}>
                    <Ionicons name="calendar-outline" size={14} color="#64748b" />
                    <Text style={styles.metaText}>{formatDateDDMMYYYY(apt.appointmentDate)}</Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Ionicons name="time-outline" size={14} color="#65a30d" />
                    <Text style={styles.metaText}>{apt.timeSlot}</Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Ionicons name="location-outline" size={14} color="#268ec8" />
                    <Text style={styles.metaText}>
                      {apt.consultationMode === "Online" ? "Online" : apt.branch || "Clinic"}
                    </Text>
                  </View>
                </View>

                {activeTab === "UPCOMING" ? (
                  <UpcomingActionButtons
                    appointment={apt}
                    branchPhones={branchPhones}
                    onReschedulePress={setRescheduleTarget}
                    onCancelled={loadAppointments}
                  />
                ) : null}

                {isCompleted ? (
                  <View style={styles.completedFooter}>
                    {(apt.followUpDate || apt.activeFollowUpDate) ? (
                      <View style={styles.followUpBanner}>
                        <Ionicons name="calendar-number-outline" size={14} color="#15803d" />
                        <Text style={styles.followUpText}>
                          Next Follow-Up: {formatDateDDMMYYYY(apt.followUpDate || apt.activeFollowUpDate)}
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.completedBtnsRow}>
                      <TouchableOpacity
                        style={[styles.invoiceBtn, { flex: 1 }]}
                        activeOpacity={0.85}
                        onPress={() =>
                          Linking.openURL(
                            `${API_BASE_URL}/patient-app/invoice?id=${encodeURIComponent(apt.id)}`
                          )
                        }
                      >
                        <Ionicons name="document-text-outline" size={14} color="#ffffff" />
                        <Text style={styles.invoiceBtnText}>
                          View Invoice {apt.invoiceId ? `(${apt.invoiceId})` : ""}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.downloadIconBtn}
                        activeOpacity={0.85}
                        onPress={() =>
                          Linking.openURL(
                            `${API_BASE_URL}/patient-app/invoice?id=${encodeURIComponent(apt.id)}&download=1`
                          )
                        }
                      >
                        <Ionicons name="download-outline" size={16} color="#0369a1" />
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.reqMedBtn, { flex: 1 }]}
                        activeOpacity={0.85}
                        onPress={() => setRequestTarget(apt)}
                      >
                        <Ionicons name="medkit-outline" size={14} color="#ffffff" />
                        <Text style={styles.invoiceBtnText}>Request Medical</Text>
                      </TouchableOpacity>
                    </View>

                    {(() => {
                      const matchedMed = medicalRequests.find(
                        (mr) => mr.appointmentId === apt.id
                      );
                      if (!matchedMed) return null;
                      if (matchedMed.status === "completed" && matchedMed.sentToApp) {
                        return (
                          <View style={styles.medReadyRow}>
                            <TouchableOpacity
                              style={[styles.medPdfBtn, { flex: 1 }]}
                              onPress={() =>
                                Linking.openURL(
                                  `${API_BASE_URL}/patient-app/medical-request-pdf?id=${encodeURIComponent(matchedMed.id)}`
                                )
                              }
                            >
                              <Ionicons name="document-attach-outline" size={14} color="#ffffff" />
                              <Text style={styles.invoiceBtnText}>View Medical Request</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.downloadIconBtn}
                              onPress={() =>
                                Linking.openURL(
                                  `${API_BASE_URL}/patient-app/medical-request-pdf?id=${encodeURIComponent(matchedMed.id)}&download=1`
                                )
                              }
                            >
                              <Ionicons name="download-outline" size={16} color="#4d7c0f" />
                            </TouchableOpacity>
                          </View>
                        );
                      }
                      return (
                        <View style={styles.medStatusPill}>
                          <Text style={styles.medStatusText}>
                            Medical Request: {String(matchedMed.status || "pending").toUpperCase()}
                          </Text>
                        </View>
                      );
                    })()}
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>

      <RescheduleAppointmentModal
        appointment={rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
        onRescheduled={loadAppointments}
      />

      {/* Request Medical Modal */}
      <Modal
        visible={requestTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!submittingReq) setRequestTarget(null);
        }}
      >
        <TouchableOpacity
          style={styles.reqModalBackdrop}
          activeOpacity={1}
          onPress={() => {
            if (!submittingReq) setRequestTarget(null);
          }}
        >
          <View style={styles.reqModalCard} onStartShouldSetResponder={() => true}>
            <Text style={styles.reqModalTitle}>Request Medical Certificate</Text>
            {requestTarget ? (
              <Text style={styles.reqModalSub}>
                {requestTarget.patientName} • {requestTarget.branch || "Clinic"}
              </Text>
            ) : null}

            <View style={styles.reqModalActions}>
              <TouchableOpacity
                style={styles.reqCancelBtn}
                disabled={submittingReq}
                onPress={() => setRequestTarget(null)}
              >
                <Text style={styles.reqCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.reqSubmitBtn, submittingReq && { opacity: 0.6 }]}
                disabled={submittingReq}
                onPress={async () => {
                  if (!requestTarget) return;
                  try {
                    setSubmittingReq(true);
                    const profile = await getPatientProfile();
                    const res = await patientFetch<any>("/patient-app/medical-requests", {
                      method: "POST",
                      body: JSON.stringify({
                        patientName: requestTarget.patientName,
                        phone: profile?.phone || "",
                        branchName:
                          requestTarget.consultationMode === "Online"
                            ? "KPHB Branch"
                            : requestTarget.branch || "KPHB Branch",
                        appointmentId: requestTarget.id,
                        registrationId: profile?.registrationId,
                      }),
                    });
                    if (res?.success) {
                      Alert.alert(
                        "Request Sent",
                        "Your medical request has been sent to Reception. Once approved, you can view & download it here."
                      );
                      setRequestTarget(null);
                      loadAppointments();
                    } else {
                      Alert.alert("Error", res?.error || "Could not submit medical request.");
                    }
                  } catch (e: any) {
                    Alert.alert("Error", e.message || "Could not submit request.");
                  } finally {
                    setSubmittingReq(false);
                  }
                }}
              >
                {submittingReq ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.reqSubmitText}>Send Request</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>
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
  heading: { fontSize: 19, fontWeight: "800", color: "#1e293b" },
  sub: { fontSize: 12, color: "#64748b", marginTop: 1 },
  tabsWrap: {
    flexDirection: "row",
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: "#eef2f6",
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: "center",
  },
  tabBtnActive: {
    backgroundColor: "#ffffff",
    shadowColor: "#0f172a",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 4,
    elevation: 1,
  },
  tabText: { fontSize: 11.5, fontWeight: "700", color: "#64748b" },
  tabTextActive: { color: "#1e293b" },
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
    borderColor: "#eef2f6",
  },
  emptyIconBox: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: "#f7fee7",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 15.5, fontWeight: "800", color: "#1e293b" },
  emptySub: { fontSize: 12.5, color: "#64748b", textAlign: "center" },
  bookBtn: {
    marginTop: 8,
    backgroundColor: "#8ab82d",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  bookBtnText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: "#eef2f6",
    shadowColor: "#0f172a",
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8,
    elevation: 1,
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  tokenPill: {
    backgroundColor: "#f7fee7",
    borderWidth: 1,
    borderColor: "#d9f99d",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  tokenText: { fontSize: 11.5, fontWeight: "800", color: "#3f6212" },
  statusPill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 8 },
  statusUpcoming: { backgroundColor: "#e0f2fe" },
  statusCompleted: { backgroundColor: "#dcfce7" },
  statusText: { fontSize: 10.5, fontWeight: "800" },
  patientName: { fontSize: 15, fontWeight: "800", color: "#1e293b" },
  doctorLine: { fontSize: 12.5, color: "#64748b", fontWeight: "500" },
  metaBox: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  metaText: { fontSize: 12, fontWeight: "600", color: "#334155" },
  completedFooter: {
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  followUpBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  followUpText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#15803d",
  },
  invoiceBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: "#0369a1",
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  invoiceBtnText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#ffffff",
  },
  completedBtnsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  downloadIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    alignItems: "center",
    justifyContent: "center",
  },
  reqMedBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: "#4d7c0f",
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  medReadyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  medPdfBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: "#15803d",
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  medStatusPill: {
    backgroundColor: "#fef3c7",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    alignSelf: "flex-start",
  },
  medStatusText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#b45309",
  },
  reqModalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.5)",
    justifyContent: "center",
    padding: 18,
  },
  reqModalCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 18,
    gap: 10,
  },
  reqModalTitle: { fontSize: 16.5, fontWeight: "800", color: "#0f172a" },
  reqModalSub: { fontSize: 12.5, color: "#64748b", fontWeight: "600" },
  reqLabel: { fontSize: 12, fontWeight: "700", color: "#334155", marginTop: 2 },
  reqInput: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: "#0f172a",
  },
  reqModalActions: { flexDirection: "row", gap: 10, marginTop: 4 },
  reqCancelBtn: {
    flex: 1,
    backgroundColor: "#f1f5f9",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  reqCancelText: { fontSize: 13, fontWeight: "700", color: "#0f172a" },
  reqSubmitBtn: {
    flex: 1.5,
    backgroundColor: "#4d7c0f",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  reqSubmitText: { fontSize: 13, fontWeight: "800", color: "#ffffff" },
});
