import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Modal,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { API_BASE_URL } from "../../../config/api";
import { authFetch } from "../../../services/auth";

export default function HRPayCutsScreen() {
  const router = useRouter();
  const [payCuts, setPayCuts] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");

  // Add Pay Cut Modal
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedEmp, setSelectedEmp] = useState<any>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [cutsRes, empRes] = await Promise.all([
        authFetch(`${API_BASE_URL}/admin/pay-cuts`),
        authFetch(`${API_BASE_URL}/admin/employees`),
      ]);
      const cutsData = await cutsRes.json();
      const empData = await empRes.json();
      if (cutsData.success && Array.isArray(cutsData.payCuts)) {
        setPayCuts(cutsData.payCuts);
      }
      if (empData.success && Array.isArray(empData.employees)) {
        setEmployees(empData.employees.filter((e: any) => e.category !== "DOCTOR"));
      }
    } catch {
      // Keep existing state
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleSubmit = async () => {
    if (!selectedEmp) {
      Alert.alert("Validation", "Please select a staff member.");
      return;
    }
    const amt = Number(amount);
    if (isNaN(amt) || amt <= 0) {
      Alert.alert("Validation", "Please enter a valid positive amount.");
      return;
    }
    if (!reason.trim()) {
      Alert.alert("Validation", "Please enter a reason for the pay cut.");
      return;
    }
    try {
      setSubmitting(true);
      const res = await authFetch(`${API_BASE_URL}/admin/pay-cuts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: selectedEmp.id,
          employeeName: selectedEmp.name,
          branch: selectedEmp.branchName || selectedEmp.branch || "KPHB Branch",
          amount: amt,
          reason: reason.trim(),
          issuedBy: "HR",
        }),
      });
      const data = await res.json();
      if (res.ok && (data.success || data.id || data.payCut)) {
        Alert.alert("Saved ✓", "Miscellaneous pay cut recorded.");
        setModalVisible(false);
        setSelectedEmp(null);
        setAmount("");
        setReason("");
        fetchData();
      } else {
        Alert.alert("Error", data.error || "Failed to save pay cut.");
      }
    } catch (e: any) {
      Alert.alert("Error", e.message || "Network error");
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = payCuts.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (c.employeeName || "").toLowerCase().includes(q) ||
      (c.branch || "").toLowerCase().includes(q) ||
      (c.reason || "").toLowerCase().includes(q)
    );
  });

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom", "left", "right"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color="#0f172a" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Miscellaneous Pay Cuts</Text>
          <Text style={styles.headerSub}>Disciplinary &amp; salary deductions</Text>
        </View>
        <TouchableOpacity style={styles.addBtn} onPress={() => setModalVisible(true)}>
          <Ionicons name="add" size={16} color="#ffffff" />
          <Text style={styles.addBtnText}>Add</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={16} color="#94a3b8" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search employee, branch, reason..."
          placeholderTextColor="#94a3b8"
          value={search}
          onChangeText={setSearch}
        />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 14, gap: 10 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchData();
            }}
          />
        }
      >
        {loading && !refreshing ? (
          <ActivityIndicator size="large" color="#0284c7" style={{ marginTop: 30 }} />
        ) : filtered.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="receipt-outline" size={36} color="#cbd5e1" />
            <Text style={styles.emptyText}>No pay cuts recorded.</Text>
          </View>
        ) : (
          filtered.map((item, idx) => (
            <View key={item.id || idx} style={styles.card}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.empName}>{item.employeeName}</Text>
                  <Text style={styles.meta}>
                    {item.branch || "Clinic"} • {item.date || item.month}
                  </Text>
                </View>
                <View style={styles.amtBadge}>
                  <Text style={styles.amtText}>-₹{Number(item.amount || 0).toLocaleString("en-IN")}</Text>
                </View>
              </View>
              <Text style={styles.reasonText}>{item.reason}</Text>
              <Text style={styles.issuedText}>Issued by: {item.issuedBy || "HR"}</Text>
            </View>
          ))
        )}
      </ScrollView>

      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <View style={styles.overlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Miscellaneous Pay Cut</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>Select Staff *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 42, marginBottom: 10 }}>
              <View style={{ flexDirection: "row", gap: 6 }}>
                {employees.map((e) => {
                  const active = selectedEmp?.id === e.id;
                  return (
                    <TouchableOpacity
                      key={e.id}
                      style={[styles.empChip, active && styles.empChipActive]}
                      onPress={() => setSelectedEmp(e)}
                    >
                      <Text style={[styles.empChipText, active && { color: "#ffffff" }]}>{e.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            <Text style={styles.label}>Deduction Amount (₹) *</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              placeholder="e.g. 500"
              placeholderTextColor="#94a3b8"
              value={amount}
              onChangeText={(t) => setAmount(t.replace(/\D/g, ""))}
            />

            <Text style={styles.label}>Reason *</Text>
            <TextInput
              style={[styles.input, { height: 75, textAlignVertical: "top" }]}
              multiline
              placeholder="Enter reason for pay cut..."
              placeholderTextColor="#94a3b8"
              value={reason}
              onChangeText={setReason}
            />

            <TouchableOpacity style={styles.submitBtn} onPress={handleSubmit} disabled={submitting}>
              {submitting ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Text style={styles.submitBtnText}>Save Pay Cut</Text>
              )}
            </TouchableOpacity>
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
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  backBtn: { padding: 6, marginRight: 8 },
  headerTitle: { fontSize: 15.5, fontWeight: "800", color: "#0f172a" },
  headerSub: { fontSize: 11, color: "#64748b", fontWeight: "600" },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#0284c7",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  addBtnText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    marginHorizontal: 14,
    marginTop: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 8,
  },
  searchInput: { flex: 1, paddingVertical: 8, fontSize: 12.5, color: "#0f172a" },
  emptyBox: { paddingVertical: 40, alignItems: "center", gap: 8 },
  emptyText: { fontSize: 13, color: "#64748b", fontWeight: "600" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 14,
    gap: 6,
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  empName: { fontSize: 14, fontWeight: "800", color: "#0f172a" },
  meta: { fontSize: 11, color: "#64748b", fontWeight: "600", marginTop: 2 },
  amtBadge: { backgroundColor: "#fee2e2", paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  amtText: { fontSize: 12, fontWeight: "800", color: "#dc2626" },
  reasonText: { fontSize: 12.5, color: "#334155", lineHeight: 18 },
  issuedText: { fontSize: 10.5, color: "#94a3b8", fontWeight: "600" },
  overlay: { flex: 1, backgroundColor: "rgba(15, 23, 42, 0.5)", justifyContent: "center", padding: 16 },
  modalCard: { backgroundColor: "#ffffff", borderRadius: 16, padding: 16 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  modalTitle: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  label: { fontSize: 11.5, fontWeight: "700", color: "#334155", marginBottom: 5 },
  empChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: "#f1f5f9", borderWidth: 1, borderColor: "#e2e8f0" },
  empChipActive: { backgroundColor: "#0284c7", borderColor: "#0284c7" },
  empChipText: { fontSize: 11.5, fontWeight: "700", color: "#334155" },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: "#0f172a",
    marginBottom: 10,
  },
  submitBtn: { backgroundColor: "#0284c7", paddingVertical: 12, borderRadius: 10, alignItems: "center", marginTop: 4 },
  submitBtnText: { color: "#ffffff", fontSize: 13.5, fontWeight: "800" },
});
