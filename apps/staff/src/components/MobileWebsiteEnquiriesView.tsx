import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Modal,
  Alert,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { API_BASE_URL } from "../config/api";
import { apiFetch, getActiveBranch, getActiveStaff } from "../services/auth";
import { showToast } from "./ToastHost";

interface WebsiteEnquiry {
  id: string;
  patientName: string;
  phone: string;
  branch: string;
  doctorId?: string;
  doctorName?: string;
  appointmentDate: string;
  timeSlot?: string;
  consultationMode?: string;
  diseases?: string;
  source: string;
  status: "ENQUIRY" | "BOOKED" | "CANCELLED";
  bookedRegistrationId?: string;
  bookedBy?: string;
  createdAt: string;
}

const SOURCE_OPTIONS = [
  "Website",
  "Google",
  "Walk-in",
  "Referral",
  "Facebook",
  "Instagram",
  "Youtube",
  "Practo",
  "Other",
];

function formatDateDisplay(raw?: string): string {
  if (!raw) return "-";
  const clean = raw.split("T")[0].replace(/\//g, "-");
  const p = clean.split("-");
  if (p.length === 3 && p[0].length === 4) return `${p[2].padStart(2, "0")}/${p[1].padStart(2, "0")}/${p[0]}`;
  if (p.length === 3 && p[2].length === 4) return `${p[0].padStart(2, "0")}/${p[1].padStart(2, "0")}/${p[2]}`;
  return clean;
}

export function MobileWebsiteEnquiriesView({ role }: { role: "RECEPTION" | "ADMIN" | "HR" }) {
  const router = useRouter();
  const [enquiries, setEnquiries] = useState<WebsiteEnquiry[]>([]);
  const [counts, setCounts] = useState({ all: 0, enquiry: 0, booked: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusTab, setStatusTab] = useState<"ENQUIRY" | "BOOKED" | "ALL">("ENQUIRY");
  const [period, setPeriod] = useState<"this_month" | "last_month" | "all">("this_month");
  const [search, setSearch] = useState("");
  const [receptionBranch, setReceptionBranch] = useState("");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);

  // Fetch & Book modal
  const [bookingEnquiry, setBookingEnquiry] = useState<WebsiteEnquiry | null>(null);
  const [fetchingPatient, setFetchingPatient] = useState(false);
  const [matchedProfiles, setMatchedProfiles] = useState<any[]>([]);
  const [selectedRegId, setSelectedRegId] = useState("");
  const [formName, setFormName] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formBranch, setFormBranch] = useState("");
  const [formMode, setFormMode] = useState("In-Clinic");
  const [formDate, setFormDate] = useState("");
  const [formDoctorId, setFormDoctorId] = useState("");
  const [formDoctorName, setFormDoctorName] = useState("");
  const [formSlot, setFormSlot] = useState("");
  const [formDiseases, setFormDiseases] = useState("");
  const [formSource, setFormSource] = useState("Website");
  const [availableDoctors, setAvailableDoctors] = useState<Array<{ id: string; name: string }>>([]);
  const [availableSlots, setAvailableSlots] = useState<Array<{ time: string; available: boolean }>>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    (async () => {
      const [activeBranch, activeStaff] = await Promise.all([
        getActiveBranch(),
        getActiveStaff(),
      ]);
      if (role === "RECEPTION") {
        const b = activeBranch?.name || activeStaff?.branchName || "KPHB Branch";
        setReceptionBranch(b);
        setBranchFilter(b);
      }
      try {
        const res = await fetch(`${API_BASE_URL}/branches`);
        const json = await res.json();
        const rows = Array.isArray(json?.data) ? json.data : Array.isArray(json?.branches) ? json.branches : [];
        setBranches(rows.map((b: any) => ({ id: b.id, name: b.name })));
      } catch {}
    })();
  }, [role]);

  const fetchEnquiries = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const effectiveBranch = role === "RECEPTION" ? receptionBranch || branchFilter : branchFilter;
      const params = new URLSearchParams();
      if (effectiveBranch && effectiveBranch !== "ALL") params.set("branch", effectiveBranch);
      params.set("status", statusTab);
      params.set("period", period);
      if (search.trim()) params.set("search", search.trim());

      const data = await apiFetch<any>(`/website-enquiries?${params.toString()}`);
      if (data?.success) {
        setEnquiries(Array.isArray(data.enquiries) ? data.enquiries : []);
        if (data.counts) setCounts(data.counts);
      }
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Failed to load website enquiries");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [role, receptionBranch, branchFilter, statusTab, period, search]);

  useEffect(() => {
    if (role === "RECEPTION" && !receptionBranch) return;
    fetchEnquiries();
  }, [fetchEnquiries, role, receptionBranch]);

  const handleFetchPatient = async (phoneVal: string) => {
    const clean = phoneVal.replace(/\D/g, "").slice(-10);
    if (clean.length < 10) {
      setMatchedProfiles([]);
      return;
    }
    setFetchingPatient(true);
    try {
      const data = await apiFetch<any>(`/reception/patients/by-phone?phone=${clean}`);
      const profiles = Array.isArray(data?.patients) ? data.patients : Array.isArray(data?.profiles) ? data.profiles : [];
      setMatchedProfiles(profiles);
      if (profiles.length === 1) {
        setSelectedRegId(profiles[0].regId || profiles[0].registrationId || "");
      } else {
        setSelectedRegId("");
      }
    } catch {
      setMatchedProfiles([]);
    } finally {
      setFetchingPatient(false);
    }
  };

  const loadDoctors = async (b: string, d: string, m: string) => {
    try {
      const params = new URLSearchParams({ action: "meta" });
      if (b) params.set("branch", b);
      if (d) params.set("date", d);
      if (m) params.set("mode", m);
      const res = await fetch(`${API_BASE_URL}/public/website-booking?${params.toString()}`);
      const json = await res.json();
      const docs = Array.isArray(json?.doctors) ? json.doctors : [];
      setAvailableDoctors(docs);
      return docs as Array<{ id: string; name: string }>;
    } catch {
      setAvailableDoctors([]);
      return [];
    }
  };

  const loadSlots = async (b: string, d: string, docId: string, m: string) => {
    if (!d || !docId) {
      setAvailableSlots([]);
      return;
    }
    setLoadingSlots(true);
    try {
      const params = new URLSearchParams({ action: "slots", branch: b, date: d, doctorId: docId, mode: m });
      const res = await fetch(`${API_BASE_URL}/public/website-booking?${params.toString()}`);
      const json = await res.json();
      setAvailableSlots(Array.isArray(json?.slots) ? json.slots : []);
    } catch {
      setAvailableSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  };

  const openBookModal = async (enq: WebsiteEnquiry) => {
    setBookingEnquiry(enq);
    setFormName(enq.patientName || "");
    setFormPhone(enq.phone || "");
    const b = enq.branch || receptionBranch || "KPHB Branch";
    setFormBranch(b);
    const m = enq.consultationMode || "In-Clinic";
    setFormMode(m);
    const ymd = enq.appointmentDate ? enq.appointmentDate.split("T")[0] : new Date().toISOString().split("T")[0];
    setFormDate(ymd);
    setFormDiseases(enq.diseases || "");
    setFormSource(enq.source || "Website");
    setFormSlot(enq.timeSlot || "");
    setSelectedRegId("");

    handleFetchPatient(enq.phone || "");
    const docs = await loadDoctors(b, ymd, m);
    const chosen = docs.find((d) => d.id === enq.doctorId) || docs[0];
    if (chosen) {
      setFormDoctorId(chosen.id);
      setFormDoctorName(chosen.name);
      loadSlots(b, ymd, chosen.id, m);
    } else {
      setFormDoctorId(enq.doctorId || "");
      setFormDoctorName(enq.doctorName || "");
    }
  };

  const canDelete = role === "ADMIN" || role === "HR";

  const handleDeleteEnquiry = (e: WebsiteEnquiry) => {
    if (!canDelete) return;
    Alert.alert(
      "Delete Website Booking",
      `Delete website booking/enquiry for ${e.patientName} (${e.phone})?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              const res = await apiFetch<any>(`/website-enquiries?id=${encodeURIComponent(e.id)}`, {
                method: "DELETE",
              });
              if (res?.success) {
                fetchEnquiries();
              } else {
                Alert.alert("Error", res?.error || "Failed to delete enquiry");
              }
            } catch (err: any) {
              Alert.alert("Error", err?.message || "Failed to delete enquiry");
            }
          },
        },
      ]
    );
  };

  const handleConfirmBook = async () => {
    if (!bookingEnquiry) return;
    if (!formName.trim() || !formPhone.trim() || !formDate || !formSlot.trim()) {
      Alert.alert("Missing Fields", "Please enter Name, Mobile, Date, and Time Slot.");
      return;
    }
    setSubmitting(true);
    try {
      const staff = await getActiveStaff();
      const data = await apiFetch<any>("/website-enquiries", {
        method: "POST",
        body: JSON.stringify({
          enquiryId: bookingEnquiry.id,
          patientName: formName.trim(),
          phoneNumber: formPhone.trim(),
          registrationId: selectedRegId || undefined,
          branch: formBranch,
          consultationMode: formMode,
          appointmentDate: formDate,
          selectedTimeSlot: formSlot.trim(),
          selectedDoctor: formDoctorId || "doc-1",
          doctorName: formDoctorName || "Consultant Doctor",
          diseases: formDiseases.trim(),
          marketingSource: formSource || "Website",
          bookedBy: staff?.name || role,
          bookedByRole: role,
        }),
      });
      if (!data?.success) {
        Alert.alert("Error", data?.error || "Failed to book appointment");
        return;
      }
      showToast("Appointment booked ✓", "success");
      setBookingEnquiry(null);
      fetchEnquiries();
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Failed to book appointment");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#0f172a" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>
            {role === "RECEPTION" ? "Web Appointments" : "Website Bookings"}
          </Text>
          <Text style={styles.headerSub}>
            {role === "RECEPTION"
              ? `${receptionBranch || "Branch"} • Fetch ID & book enquiries`
              : "WordPress Enquiries & Booked Conversions"}
          </Text>
        </View>
        <TouchableOpacity onPress={() => fetchEnquiries(true)} style={styles.refreshBtn}>
          <Ionicons name="refresh" size={18} color="#0284c7" />
        </TouchableOpacity>
      </View>

      <View style={styles.filterWrap}>
        {/* Status Tabs */}
        <View style={styles.tabRow}>
          <TouchableOpacity
            onPress={() => setStatusTab("ENQUIRY")}
            style={[styles.tabBtn, statusTab === "ENQUIRY" && { backgroundColor: "#d97706" }]}
          >
            <Text style={[styles.tabText, statusTab === "ENQUIRY" && styles.tabTextActive]}>
              Enquiries ({counts.enquiry})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setStatusTab("BOOKED")}
            style={[styles.tabBtn, statusTab === "BOOKED" && { backgroundColor: "#059669" }]}
          >
            <Text style={[styles.tabText, statusTab === "BOOKED" && styles.tabTextActive]}>
              Booked ({counts.booked})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setStatusTab("ALL")}
            style={[styles.tabBtn, statusTab === "ALL" && { backgroundColor: "#0284c7" }]}
          >
            <Text style={[styles.tabText, statusTab === "ALL" && styles.tabTextActive]}>
              All ({counts.all})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Period & Search */}
        <View style={styles.periodRow}>
          {(
            [
              { id: "this_month", label: "This Month" },
              { id: "last_month", label: "Last Month" },
              { id: "all", label: "All Time" },
            ] as const
          ).map((p) => (
            <TouchableOpacity
              key={p.id}
              onPress={() => setPeriod(p.id)}
              style={[styles.periodChip, period === p.id && styles.periodChipActive]}
            >
              <Text style={[styles.periodText, period === p.id && styles.periodTextActive]}>
                {p.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {role !== "RECEPTION" && branches.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <TouchableOpacity
              onPress={() => setBranchFilter("ALL")}
              style={[styles.periodChip, branchFilter === "ALL" && styles.periodChipActive]}
            >
              <Text style={[styles.periodText, branchFilter === "ALL" && styles.periodTextActive]}>All Branches</Text>
            </TouchableOpacity>
            {branches.map((b) => (
              <TouchableOpacity
                key={b.id}
                onPress={() => setBranchFilter(b.name)}
                style={[styles.periodChip, branchFilter === b.name && styles.periodChipActive]}
              >
                <Text style={[styles.periodText, branchFilter === b.name && styles.periodTextActive]}>
                  {b.name.replace(/Branch/i, "").trim()}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color="#94a3b8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search name, phone, doctor..."
            placeholderTextColor="#94a3b8"
            value={search}
            onChangeText={setSearch}
          />
        </View>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#0284c7" />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchEnquiries(true)} />}
        >
          {enquiries.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="globe-outline" size={30} color="#cbd5e1" />
              <Text style={styles.emptyText}>No website {statusTab.toLowerCase()} records</Text>
            </View>
          ) : (
            enquiries.map((e) => (
              <View key={e.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.patName}>{e.patientName}</Text>
                    <Text style={styles.patPhone}>{e.phone}</Text>
                  </View>
                  <View style={[styles.badge, e.status === "BOOKED" ? styles.badgeBooked : styles.badgeEnq]}>
                    <Text style={[styles.badgeText, e.status === "BOOKED" ? { color: "#15803d" } : { color: "#b45309" }]}>
                      {e.status}
                    </Text>
                  </View>
                </View>

                <View style={styles.metaRow}>
                  <Text style={styles.metaText}>{e.branch} • {e.consultationMode || "In-Clinic"}</Text>
                  <Text style={styles.sourceTag}>{e.source || "Website"}</Text>
                </View>

                <Text style={styles.slotText}>
                  {formatDateDisplay(e.appointmentDate)} {e.timeSlot ? `• ${e.timeSlot}` : ""}
                  {e.doctorName ? ` • ${e.doctorName}` : ""}
                </Text>

                {!!e.diseases && <Text style={styles.concernText}>Concern: {e.diseases}</Text>}

                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 }}>
                  <View style={{ flex: 1 }}>
                    {e.status === "ENQUIRY" ? (
                      <TouchableOpacity onPress={() => openBookModal(e)} style={styles.bookBtn}>
                        <Ionicons name="calendar" size={14} color="#ffffff" />
                        <Text style={styles.bookBtnText}>Fetch &amp; Book Appointment</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.bookedFooter}>
                        <Ionicons name="checkmark-circle" size={15} color="#059669" />
                        <Text style={styles.bookedFooterText}>
                          Booked {e.bookedRegistrationId ? `(${e.bookedRegistrationId})` : ""}
                          {e.bookedBy ? ` by ${e.bookedBy}` : ""}
                        </Text>
                      </View>
                    )}
                  </View>
                  {canDelete && (
                    <TouchableOpacity
                      onPress={() => handleDeleteEnquiry(e)}
                      style={{
                        padding: 8,
                        borderRadius: 10,
                        backgroundColor: "#fef2f2",
                        borderWidth: 1,
                        borderColor: "#fecaca",
                      }}
                    >
                      <Ionicons name="trash-outline" size={16} color="#dc2626" />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ))
          )}
        </ScrollView>
      )}

      {/* Fetch & Book Modal */}
      <Modal visible={!!bookingEnquiry} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>Fetch ID &amp; Book Appointment</Text>
              <TouchableOpacity onPress={() => setBookingEnquiry(null)}>
                <Ionicons name="close" size={22} color="#64748b" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 10 }}>
              <View style={styles.fetchBox}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={styles.label}>Patient ID (Fetch by Mobile)</Text>
                  <TouchableOpacity onPress={() => handleFetchPatient(formPhone)} style={styles.fetchBtn}>
                    <Text style={styles.fetchBtnText}>{fetchingPatient ? "Fetching..." : "Fetch ID"}</Text>
                  </TouchableOpacity>
                </View>
                {matchedProfiles.length > 0 ? (
                  <View style={{ gap: 6, marginTop: 6 }}>
                    {matchedProfiles.map((p) => {
                      const reg = p.regId || p.registrationId || "";
                      const active = selectedRegId === reg;
                      return (
                        <TouchableOpacity
                          key={p.id || reg}
                          onPress={() => {
                            setSelectedRegId(reg);
                            if (p.name) setFormName(p.name);
                          }}
                          style={[styles.profileOption, active && styles.profileOptionActive]}
                        >
                          <Text style={styles.profileOptionText}>{p.name} • {reg}</Text>
                          <Text style={{ fontSize: 10.5, fontWeight: "800", color: active ? "#059669" : "#64748b" }}>
                            {active ? "Selected ✓" : "Use"}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                    <TouchableOpacity
                      onPress={() => setSelectedRegId("")}
                      style={[styles.profileOption, !selectedRegId && styles.profileOptionActive]}
                    >
                      <Text style={styles.profileOptionText}>New Patient (Auto-Generate ID)</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <Text style={{ fontSize: 11, color: "#059669", fontWeight: "700", marginTop: 4 }}>
                    New patient — SPH ID will be generated on booking.
                  </Text>
                )}
              </View>

              <View>
                <Text style={styles.label}>Patient Name</Text>
                <TextInput style={styles.input} value={formName} onChangeText={setFormName} />
              </View>

              <View>
                <Text style={styles.label}>Mobile Number</Text>
                <TextInput style={styles.input} value={formPhone} onChangeText={setFormPhone} keyboardType="phone-pad" />
              </View>

              <View>
                <Text style={styles.label}>Source (Default Website)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {SOURCE_OPTIONS.map((s) => (
                    <TouchableOpacity
                      key={s}
                      onPress={() => setFormSource(s)}
                      style={[styles.chip, formSource === s && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, formSource === s && styles.chipTextActive]}>{s}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              <View>
                <Text style={styles.label}>Mode &amp; Date (YYYY-MM-DD)</Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {["In-Clinic", "Online"].map((m) => (
                    <TouchableOpacity
                      key={m}
                      onPress={async () => {
                        setFormMode(m);
                        const docs = await loadDoctors(formBranch, formDate, m);
                        if (docs[0]) {
                          setFormDoctorId(docs[0].id);
                          setFormDoctorName(docs[0].name);
                          loadSlots(formBranch, formDate, docs[0].id, m);
                        }
                      }}
                      style={[styles.chip, formMode === m && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, formMode === m && styles.chipTextActive]}>{m}</Text>
                    </TouchableOpacity>
                  ))}
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    value={formDate}
                    onChangeText={setFormDate}
                    placeholder="YYYY-MM-DD"
                  />
                </View>
              </View>

              {availableDoctors.length > 0 && (
                <View>
                  <Text style={styles.label}>Doctor</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {availableDoctors.map((d) => (
                      <TouchableOpacity
                        key={d.id}
                        onPress={() => {
                          setFormDoctorId(d.id);
                          setFormDoctorName(d.name);
                          loadSlots(formBranch, formDate, d.id, formMode);
                        }}
                        style={[styles.chip, formDoctorId === d.id && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, formDoctorId === d.id && styles.chipTextActive]}>{d.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}

              <View>
                <Text style={styles.label}>15-Min Time Slot {loadingSlots ? "(Loading...)" : ""}</Text>
                {availableSlots.length > 0 ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {availableSlots.map((s) => (
                      <TouchableOpacity
                        key={s.time}
                        disabled={!s.available}
                        onPress={() => setFormSlot(s.time)}
                        style={[
                          styles.chip,
                          formSlot === s.time && styles.chipActive,
                          !s.available && { opacity: 0.4 },
                        ]}
                      >
                        <Text style={[styles.chipText, formSlot === s.time && styles.chipTextActive]}>{s.time}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : (
                  <TextInput style={styles.input} value={formSlot} onChangeText={setFormSlot} placeholder="e.g. 10:30 AM" />
                )}
              </View>
            </ScrollView>

            <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
              <TouchableOpacity onPress={() => setBookingEnquiry(null)} style={styles.cancelBtn}>
                <Text style={{ fontWeight: "800", color: "#475569", fontSize: 12.5 }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleConfirmBook} disabled={submitting} style={styles.confirmBtn}>
                {submitting ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={{ fontWeight: "800", color: "#ffffff", fontSize: 12.5 }}>Confirm &amp; Book</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 16, fontWeight: "900", color: "#0f172a" },
  headerSub: { fontSize: 11, fontWeight: "600", color: "#64748b" },
  refreshBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#f0f9ff",
    alignItems: "center",
    justifyContent: "center",
  },
  filterWrap: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    gap: 8,
  },
  tabRow: { flexDirection: "row", gap: 6 },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, backgroundColor: "#f1f5f9", alignItems: "center" },
  tabText: { fontSize: 11.5, fontWeight: "800", color: "#475569" },
  tabTextActive: { color: "#ffffff" },
  periodRow: { flexDirection: "row", gap: 6 },
  periodChip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 8, backgroundColor: "#f1f5f9" },
  periodChipActive: { backgroundColor: "#0f172a" },
  periodText: { fontSize: 11, fontWeight: "800", color: "#475569" },
  periodTextActive: { color: "#ffffff" },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 12.5, fontWeight: "700", color: "#0f172a", padding: 0 },
  centerBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyCard: {
    padding: 32,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  emptyText: { fontSize: 13, fontWeight: "700", color: "#64748b" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 6,
  },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  patName: { fontSize: 14.5, fontWeight: "900", color: "#0f172a" },
  patPhone: { fontSize: 12, fontWeight: "800", color: "#0284c7", marginTop: 2 },
  badge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 99 },
  badgeEnq: { backgroundColor: "#fef3c7" },
  badgeBooked: { backgroundColor: "#dcfce7" },
  badgeText: { fontSize: 10, fontWeight: "900" },
  metaRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  metaText: { fontSize: 11.5, fontWeight: "700", color: "#475569" },
  sourceTag: {
    fontSize: 10,
    fontWeight: "800",
    color: "#0284c7",
    backgroundColor: "#f0f9ff",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 99,
  },
  slotText: { fontSize: 12, fontWeight: "800", color: "#1e293b" },
  concernText: { fontSize: 11.5, fontWeight: "600", color: "#64748b" },
  bookBtn: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#0284c7",
    paddingVertical: 9,
    borderRadius: 10,
  },
  bookBtnText: { fontSize: 12, fontWeight: "800", color: "#ffffff" },
  bookedFooter: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#f0fdf4",
    padding: 8,
    borderRadius: 9,
  },
  bookedFooterText: { fontSize: 11.5, fontWeight: "800", color: "#15803d" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.55)",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    maxHeight: "90%",
  },
  modalHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  modalTitle: { fontSize: 15.5, fontWeight: "900", color: "#0f172a" },
  fetchBox: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    padding: 10,
  },
  fetchBtn: { backgroundColor: "#0284c7", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 7 },
  fetchBtnText: { color: "#ffffff", fontSize: 11, fontWeight: "800" },
  profileOption: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#ffffff",
  },
  profileOptionActive: { borderColor: "#10b981", backgroundColor: "#ecfdf5" },
  profileOptionText: { fontSize: 12, fontWeight: "700", color: "#0f172a" },
  label: { fontSize: 11, fontWeight: "800", color: "#475569", marginBottom: 4 },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 12.5,
    fontWeight: "700",
    color: "#0f172a",
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  chipActive: { backgroundColor: "#0284c7", borderColor: "#0284c7" },
  chipText: { fontSize: 11.5, fontWeight: "800", color: "#475569" },
  chipTextActive: { color: "#ffffff" },
  cancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
  },
  confirmBtn: {
    flex: 1.5,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: "#059669",
    alignItems: "center",
  },
});
