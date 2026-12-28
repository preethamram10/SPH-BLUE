import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  RefreshControl,
  ActivityIndicator,
  Linking,
  Modal,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { API_BASE_URL } from "../../../config/api";
import { getActiveBranch, getAssignedBranch } from "../../../services/auth";
import { formatDateDDMMYYYYSlash } from "../../../utils/dateFormat";

const normalizeBranchKey = (name: string): string => {
  let c = (name || "")
    .toLowerCase()
    .replace(/spiritual|homeopathy|clinic|branch/gi, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
  if (c === "kpb") c = "kphb";
  return c;
};

export default function ReceptionPackageMembersScreen() {
  const router = useRouter();
  const [branchName, setBranchName] = useState<string>("");
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedMember, setSelectedMember] = useState<any | null>(null);

  // Add Package Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [patientName, setPatientName] = useState("");
  const [phone, setPhone] = useState("");
  const [registrationId, setRegistrationId] = useState("");
  const [durationMonths, setDurationMonths] = useState(3);
  const [totalAmount, setTotalAmount] = useState("");
  const [initialPaidAmount, setInitialPaidAmount] = useState("");
  const [paymentMethod] = useState("CASH");
  const [notes, setNotes] = useState("");
  const [submittingAdd, setSubmittingAdd] = useState(false);

  const resolveBranchAndFetch = useCallback(async () => {
    try {
      setLoading(true);
      const active = await getActiveBranch();
      const assigned = active?.name ? active : await getAssignedBranch();
      const resolvedBranch = assigned?.name || "Kphb Branch";
      setBranchName(resolvedBranch);

      const res = await fetch(`${API_BASE_URL}/package-members?branch=${encodeURIComponent(resolvedBranch)}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.members)) {
        const targetKey = normalizeBranchKey(resolvedBranch);
        const branchOnly = data.members.filter(
          (m: any) => normalizeBranchKey(m.branch || "") === targetKey
        );
        setMembers(branchOnly);
      }
    } catch (e) {
      console.warn("Failed fetching reception package members:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    resolveBranchAndFetch();
  }, [resolveBranchAndFetch]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    resolveBranchAndFetch();
  }, [resolveBranchAndFetch]);

  const handleDial = (phoneNumber: string) => {
    if (!phoneNumber) return;
    const clean = phoneNumber.replace(/\D/g, "");
    if (!clean) return;
    Linking.openURL(`tel:${clean}`);
  };

  const handleWhatsApp = (phoneNumber: string, name?: string) => {
    if (!phoneNumber) return;
    const digits = phoneNumber.replace(/\D/g, "");
    if (!digits) return;
    const waPhone = digits.length === 10 ? `91${digits}` : digits;
    const msg = encodeURIComponent(
      `Hello ${name || "Patient"}, greeting from Spiritual Homeopathy (${branchName || "Clinic"}).`
    );
    Linking.openURL(`https://wa.me/${waPhone}?text=${msg}`).catch(() => {
      Alert.alert("WhatsApp Unavailable", "Could not open WhatsApp on this device.");
    });
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const targetKey = normalizeBranchKey(branchName);
    return members.filter((m) => {
      if (targetKey && normalizeBranchKey(m.branch || "") !== targetKey) {
        return false;
      }
      if (!q) return true;
      return (
        (m.patientName || "").toLowerCase().includes(q) ||
        (m.phone || "").includes(q) ||
        (m.registrationId || "").toLowerCase().includes(q) ||
        (m.packageName || "").toLowerCase().includes(q)
      );
    });
  }, [members, search, branchName]);

  const totalMembers = members.length;
  const totalRevenue = members.reduce((acc, m) => acc + (Number(m.paidAmount) || 0), 0);
  const totalPending = members.reduce((acc, m) => acc + (Number(m.pendingAmount) || 0), 0);

  const handleAddPackage = async () => {
    if (!patientName.trim() || !phone.trim()) {
      Alert.alert("Required Fields", "Please enter patient name and phone number.");
      return;
    }
    const tot = parseFloat(totalAmount) || 0;
    if (tot <= 0) {
      Alert.alert("Invalid Amount", "Please enter a valid total package amount.");
      return;
    }

    setSubmittingAdd(true);
    try {
      const res = await fetch(`${API_BASE_URL}/package-members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "register",
          patientName: patientName.trim(),
          phone: phone.trim(),
          registrationId: registrationId.trim(),
          branch: branchName || "Kphb Branch",
          durationMonths,
          totalAmount: tot,
          initialPaidAmount: parseFloat(initialPaidAmount) || 0,
          paymentMethod,
          notes,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setIsAddModalOpen(false);
        setPatientName("");
        setPhone("");
        setRegistrationId("");
        setTotalAmount("");
        setInitialPaidAmount("");
        setNotes("");
        resolveBranchAndFetch();
        Alert.alert("Success", data.message || "Package registered successfully!");
      } else {
        Alert.alert("Error", data.error || "Failed to register package.");
      }
    } catch (err: any) {
      Alert.alert("Network Error", err.message || "Could not register package.");
    } finally {
      setSubmittingAdd(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom", "left", "right"]}>
      {/* Compact Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="arrow-back" size={18} color="#0f172a" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>Package Members</Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {branchName || "Branch"} • {totalMembers} Members
          </Text>
        </View>
        <View style={{ flexDirection: "row", gap: 6 }}>
          <TouchableOpacity style={styles.addBtn} onPress={() => setIsAddModalOpen(true)} activeOpacity={0.8}>
            <Ionicons name="add" size={15} color="#ffffff" />
            <Text style={styles.addBtnText}>Add</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.refreshBtn} onPress={resolveBranchAndFetch} activeOpacity={0.8}>
            <Ionicons name="refresh" size={15} color="#0284c7" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#0284c7"]} />}
      >
        {/* Compact KPI Strip */}
        <View style={styles.kpiStrip}>
          <View style={styles.kpiItem}>
            <Text style={styles.kpiLabel}>MEMBERS</Text>
            <Text style={styles.kpiVal}>{totalMembers}</Text>
          </View>
          <View style={styles.kpiDivider} />
          <View style={styles.kpiItem}>
            <Text style={styles.kpiLabel}>COLLECTED</Text>
            <Text style={[styles.kpiVal, { color: "#16a34a" }]}>
              ₹{totalRevenue.toLocaleString("en-IN")}
            </Text>
          </View>
          <View style={styles.kpiDivider} />
          <View style={styles.kpiItem}>
            <Text style={styles.kpiLabel}>PENDING</Text>
            <Text style={[styles.kpiVal, { color: "#d97706" }]}>
              ₹{totalPending.toLocaleString("en-IN")}
            </Text>
          </View>
        </View>

        {/* Search Bar */}
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={15} color="#94a3b8" style={{ marginRight: 6 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search name, phone, MRN..."
            placeholderTextColor="#94a3b8"
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")}>
              <Ionicons name="close-circle" size={15} color="#94a3b8" />
            </TouchableOpacity>
          )}
        </View>

        {/* Compact Member Cards List */}
        {loading && !refreshing ? (
          <ActivityIndicator size="large" color="#0284c7" style={{ marginTop: 28 }} />
        ) : filtered.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="ribbon-outline" size={38} color="#cbd5e1" />
            <Text style={styles.emptyTitle}>No package members found</Text>
            <Text style={styles.emptySub}>
              Package members under {branchName || "this branch"} will appear here.
            </Text>
            <TouchableOpacity style={styles.emptyAddBtn} onPress={() => setIsAddModalOpen(true)}>
              <Text style={styles.emptyAddBtnText}>+ Register Package</Text>
            </TouchableOpacity>
          </View>
        ) : (
          filtered.map((m) => {
            const hasDue = Number(m.pendingAmount) > 0;
            return (
              <TouchableOpacity
                key={m.id}
                style={styles.memberCard}
                activeOpacity={0.82}
                onPress={() => setSelectedMember(m)}
              >
                <View style={styles.memberTopRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.memberName} numberOfLines={1}>
                      {m.patientName}
                    </Text>
                    <Text style={styles.regText} numberOfLines={1}>
                      {m.registrationId || "SPH-GEN"} • {m.durationMonths || 3}M Plan
                    </Text>
                  </View>

                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.callIconBtn}
                      onPress={() => handleDial(m.phone)}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Ionicons name="call" size={14} color="#0284c7" />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.waIconBtn}
                      onPress={() => handleWhatsApp(m.phone, m.patientName)}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <Ionicons name="logo-whatsapp" size={14} color="#16a34a" />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.compactFooterRow}>
                  <View style={styles.compactMeta}>
                    <Text style={styles.compactAmtText}>
                      Paid:{" "}
                      <Text style={{ color: "#16a34a", fontWeight: "800" }}>
                        ₹{Number(m.paidAmount || 0).toLocaleString("en-IN")}
                      </Text>
                    </Text>
                    <Text style={styles.compactDot}>•</Text>
                    <Text style={styles.compactAmtText}>
                      Due:{" "}
                      <Text style={{ color: hasDue ? "#d97706" : "#16a34a", fontWeight: "800" }}>
                        ₹{Number(m.pendingAmount || 0).toLocaleString("en-IN")}
                      </Text>
                    </Text>
                  </View>

                  <View style={styles.detailsPill}>
                    <Text style={styles.detailsPillText}>Details</Text>
                    <Ionicons name="chevron-forward" size={12} color="#0284c7" />
                  </View>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Member Details Popup Modal */}
      <Modal
        visible={!!selectedMember}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedMember(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle} numberOfLines={1}>
                  {selectedMember?.patientName || "Package Member"}
                </Text>
                <Text style={{ fontSize: 11, color: "#64748b", fontWeight: "600", marginTop: 1 }}>
                  {selectedMember?.registrationId || "SPH-GEN"} • {selectedMember?.branch || branchName}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedMember(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalBody}>
              {/* Plan Info */}
              <View style={styles.popupSection}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <Ionicons name="shield-checkmark" size={16} color="#0284c7" />
                  <Text style={styles.planTitle}>
                    {selectedMember?.packageName || "Annual Treatment Plan"}
                  </Text>
                </View>
                <Text style={styles.validityText}>
                  Duration: {selectedMember?.durationMonths || 3} Months
                  {selectedMember?.startDate ? ` • Start: ${formatDateDDMMYYYYSlash(selectedMember.startDate)}` : ""}
                  {selectedMember?.endDate ? ` • Valid till: ${formatDateDDMMYYYYSlash(selectedMember.endDate)}` : ""}
                </Text>
                {selectedMember?.status ? (
                  <View style={styles.statusBadge}>
                    <Text style={styles.statusBadgeText}>{selectedMember.status}</Text>
                  </View>
                ) : null}
              </View>

              {/* Financial Summary */}
              <View style={styles.ledgerRow}>
                <View style={styles.ledgerItem}>
                  <Text style={styles.ledgerLabel}>TOTAL</Text>
                  <Text style={styles.ledgerVal}>
                    ₹{Number(selectedMember?.totalAmount || 0).toLocaleString("en-IN")}
                  </Text>
                </View>
                <View style={styles.ledgerDivider} />
                <View style={styles.ledgerItem}>
                  <Text style={styles.ledgerLabel}>PAID</Text>
                  <Text style={[styles.ledgerVal, { color: "#16a34a" }]}>
                    ₹{Number(selectedMember?.paidAmount || 0).toLocaleString("en-IN")}
                  </Text>
                </View>
                <View style={styles.ledgerDivider} />
                <View style={styles.ledgerItem}>
                  <Text style={styles.ledgerLabel}>PENDING</Text>
                  <Text
                    style={[
                      styles.ledgerVal,
                      { color: Number(selectedMember?.pendingAmount || 0) > 0 ? "#d97706" : "#16a34a" },
                    ]}
                  >
                    ₹{Number(selectedMember?.pendingAmount || 0).toLocaleString("en-IN")}
                  </Text>
                </View>
              </View>

              {/* Phone & Notes */}
              <View style={styles.popupInfoRow}>
                <Text style={styles.popupInfoLabel}>Phone:</Text>
                <Text style={styles.popupInfoVal}>{selectedMember?.phone || "N/A"}</Text>
              </View>
              {selectedMember?.notes ? (
                <View style={styles.popupNotesBox}>
                  <Text style={styles.popupInfoLabel}>Notes:</Text>
                  <Text style={styles.popupNotesText}>{selectedMember.notes}</Text>
                </View>
              ) : null}

              {/* Call & WhatsApp Buttons */}
              <View style={styles.popupActionsRow}>
                <TouchableOpacity
                  style={styles.popupCallBtn}
                  onPress={() => handleDial(selectedMember?.phone)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="call" size={16} color="#ffffff" />
                  <Text style={styles.popupActionBtnText}>Call</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.popupWaBtn}
                  onPress={() => handleWhatsApp(selectedMember?.phone, selectedMember?.patientName)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="logo-whatsapp" size={16} color="#ffffff" />
                  <Text style={styles.popupActionBtnText}>WhatsApp</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Add Package Member Modal */}
      <Modal visible={isAddModalOpen} transparent animationType="slide" onRequestClose={() => setIsAddModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Register Package Member</Text>
              <TouchableOpacity onPress={() => setIsAddModalOpen(false)}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalBody}>
              <Text style={styles.inputLabel}>Patient Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. V. Keerthana"
                value={patientName}
                onChangeText={setPatientName}
              />

              <Text style={styles.inputLabel}>Mobile Phone *</Text>
              <TextInput
                style={styles.input}
                placeholder="10-digit mobile"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
              />

              <Text style={styles.inputLabel}>MRN / Reg ID</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. SPH-KPB-17818"
                value={registrationId}
                onChangeText={setRegistrationId}
              />

              <Text style={styles.inputLabel}>Duration</Text>
              <View style={styles.durationRow}>
                {[1, 2, 3, 4, 5, 6].map((m) => (
                  <TouchableOpacity
                    key={m}
                    style={[styles.durationChip, durationMonths === m && styles.durationChipActive]}
                    onPress={() => setDurationMonths(m)}
                  >
                    <Text style={[styles.durationChipText, durationMonths === m && styles.durationChipTextActive]}>
                      {m}M
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.inputLabel}>Total Package Fee (₹) *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. 10000"
                keyboardType="numeric"
                value={totalAmount}
                onChangeText={setTotalAmount}
              />

              <Text style={styles.inputLabel}>Initial Paid (₹)</Text>
              <TextInput
                style={styles.input}
                placeholder="0 if pay later"
                keyboardType="numeric"
                value={initialPaidAmount}
                onChangeText={setInitialPaidAmount}
              />

              <TouchableOpacity
                style={[styles.submitBtn, submittingAdd && { opacity: 0.6 }]}
                disabled={submittingAdd}
                onPress={handleAddPackage}
              >
                <Text style={styles.submitBtnText}>
                  {submittingAdd ? "Registering..." : "Confirm & Register Package"}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  backBtn: { padding: 4, marginRight: 6 },
  headerTitle: { fontSize: 14.5, fontWeight: "800", color: "#0f172a" },
  headerSub: { fontSize: 10.5, color: "#64748b", fontWeight: "600" },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#0284c7",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
  },
  addBtnText: { color: "#ffffff", fontSize: 11.5, fontWeight: "800" },
  refreshBtn: { padding: 6, backgroundColor: "#f0f9ff", borderRadius: 7 },
  scroll: { flex: 1 },
  content: { padding: 12, gap: 8, paddingBottom: 24 },
  kpiStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  kpiItem: { flex: 1, alignItems: "center" },
  kpiLabel: { fontSize: 9, fontWeight: "800", color: "#64748b", letterSpacing: 0.4 },
  kpiVal: { fontSize: 13.5, fontWeight: "900", color: "#0f172a", marginTop: 1 },
  kpiDivider: { width: 1, height: 20, backgroundColor: "#e2e8f0" },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  searchInput: { flex: 1, fontSize: 12, fontWeight: "600", color: "#0f172a", paddingVertical: 2 },
  memberCard: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  memberTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  memberName: { fontSize: 13.5, fontWeight: "800", color: "#0f172a" },
  regText: { fontSize: 10.5, color: "#64748b", fontWeight: "600", marginTop: 1 },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  callIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    alignItems: "center",
    justifyContent: "center",
  },
  waIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    alignItems: "center",
    justifyContent: "center",
  },
  compactFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
    paddingTop: 7,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  compactMeta: { flexDirection: "row", alignItems: "center", gap: 6 },
  compactAmtText: { fontSize: 11, color: "#475569", fontWeight: "600" },
  compactDot: { fontSize: 11, color: "#cbd5e1" },
  detailsPill: { flexDirection: "row", alignItems: "center", gap: 2 },
  detailsPillText: { fontSize: 11, fontWeight: "700", color: "#0284c7" },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 28,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginTop: 14,
  },
  emptyTitle: { fontSize: 13.5, fontWeight: "800", color: "#1e293b", marginTop: 10 },
  emptySub: { fontSize: 11.5, color: "#64748b", textAlign: "center", marginTop: 3 },
  emptyAddBtn: {
    marginTop: 12,
    backgroundColor: "#0284c7",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
  },
  emptyAddBtnText: { color: "#ffffff", fontSize: 11.5, fontWeight: "800" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.5)",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    overflow: "hidden",
    maxHeight: "90%",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
  },
  modalTitle: { fontSize: 14.5, fontWeight: "800", color: "#0f172a" },
  modalBody: { padding: 14, gap: 10 },
  popupSection: {
    backgroundColor: "#f8fafc",
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  planTitle: { fontSize: 13, fontWeight: "800", color: "#0f172a" },
  validityText: { fontSize: 11.5, color: "#475569", marginTop: 2, fontWeight: "500" },
  statusBadge: {
    alignSelf: "flex-start",
    marginTop: 6,
    backgroundColor: "#dcfce7",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusBadgeText: { fontSize: 10, fontWeight: "800", color: "#15803d" },
  ledgerRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderRadius: 10,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  ledgerItem: { flex: 1, alignItems: "center" },
  ledgerLabel: { fontSize: 9.5, fontWeight: "800", color: "#94a3b8" },
  ledgerVal: { fontSize: 13, fontWeight: "800", color: "#0f172a", marginTop: 2 },
  ledgerDivider: { width: 1, height: 22, backgroundColor: "#e2e8f0" },
  popupInfoRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 2 },
  popupInfoLabel: { fontSize: 11.5, fontWeight: "700", color: "#64748b" },
  popupInfoVal: { fontSize: 12.5, fontWeight: "700", color: "#0f172a" },
  popupNotesBox: {
    backgroundColor: "#fffbeb",
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: "#fde68a",
  },
  popupNotesText: { fontSize: 11.5, color: "#78350f", marginTop: 2 },
  popupActionsRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  popupCallBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#0284c7",
    paddingVertical: 10,
    borderRadius: 10,
  },
  popupWaBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#16a34a",
    paddingVertical: 10,
    borderRadius: 10,
  },
  popupActionBtnText: { color: "#ffffff", fontSize: 12.5, fontWeight: "800" },
  inputLabel: { fontSize: 11, fontWeight: "700", color: "#475569" },
  input: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    fontWeight: "600",
    color: "#0f172a",
  },
  durationRow: { flexDirection: "row", gap: 6 },
  durationChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
    backgroundColor: "#ffffff",
  },
  durationChipActive: { backgroundColor: "#0284c7", borderColor: "#0284c7" },
  durationChipText: { fontSize: 12, fontWeight: "700", color: "#64748b" },
  durationChipTextActive: { color: "#ffffff", fontWeight: "800" },
  submitBtn: {
    backgroundColor: "#0284c7",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 6,
  },
  submitBtnText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
});
