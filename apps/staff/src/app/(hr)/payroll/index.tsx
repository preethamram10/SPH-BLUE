import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Modal,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch } from "../../../services/auth";

interface LateRuleConfig {
  shiftStartTime: string;
  graceMinutes: number;
  lateThresholdDays: number;
  lateThresholdMinutes: number;
  penaltyAmount: number;
}

export default function HRPayrollScreen() {
  const router = useRouter();
  const [employees, setEmployees] = useState<any[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<any[]>([]);
  const [payCuts, setPayCuts] = useState<any[]>([]);
  const [lateConfig, setLateConfig] = useState<LateRuleConfig>({
    shiftStartTime: "09:00 AM",
    graceMinutes: 15,
    lateThresholdDays: 3,
    lateThresholdMinutes: 15,
    penaltyAmount: 500,
  });
  const [branches, setBranches] = useState<string[]>(["All Branches"]);
  const [selectedBranch, setSelectedBranch] = useState("All Branches");
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedPayslip, setSelectedPayslip] = useState<any | null>(null);

  const loadData = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      const [empData, attData, pcData, ruleData, bData] = await Promise.all([
        apiFetch<any>("/admin/employees").catch(() => null),
        apiFetch<any>("/admin/attendance").catch(() => null),
        apiFetch<any>("/admin/pay-cuts").catch(() => null),
        apiFetch<any>("/admin/payroll/rules").catch(() => null),
        apiFetch<any>("/branches").catch(() => null),
      ]);

      if (empData?.success && Array.isArray(empData.employees)) {
        setEmployees(empData.employees);
      }
      if (attData?.success && Array.isArray(attData.records)) {
        setAttendanceRecords(attData.records);
      }
      if (pcData?.success && Array.isArray(pcData.payCuts)) {
        setPayCuts(pcData.payCuts);
      }
      if (ruleData?.success && ruleData.config) {
        setLateConfig((prev) => ({ ...prev, ...ruleData.config }));
      }
      const bList = Array.isArray(bData?.data)
        ? bData.data
        : Array.isArray(bData?.branches)
          ? bData.branches
          : [];
      if (bList.length > 0) {
        const names: string[] = bList
          .map((b: any) => (typeof b === "string" ? b.trim() : b?.name?.trim()))
          .filter(Boolean);
        if (names.length > 0) {
          setBranches(["All Branches", ...Array.from(new Set(names))]);
        }
      }
    } catch (err) {
      console.error("Payroll fetch error:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const payrollList = useMemo(() => {
    return employees
      .filter((emp) => {
        const docCat = String(emp.doctorCategory || "").toUpperCase();
        const role = String(emp.role || "").toLowerCase();
        return docCat !== "HEAD_DOCTOR" && !role.includes("head doctor");
      })
      .map((emp) => {
        const baseSalary = Number(emp.salary) || 20000;
        const staffAtt = attendanceRecords.filter(
          (a) => a.staffId === emp.id || a.staffName === emp.name
        );
        const lateRecords = staffAtt.filter(
          (a: any) =>
            !a.lateApproved &&
            !a.skipPayCut &&
            (a.status === "Late" || (a.lateMinutes && a.lateMinutes > 0))
        );
        const lateDaysCount = lateRecords.length;
        const totalLateMinutes = lateRecords.reduce(
          (acc, a) => acc + (a.lateMinutes || 0),
          0
        );

        const latePenaltyMultiplier = Math.floor(
          lateDaysCount / (lateConfig.lateThresholdDays || 3)
        );
        const hasLateThresholdMet =
          lateDaysCount >= (lateConfig.lateThresholdDays || 3) &&
          totalLateMinutes >= (lateConfig.lateThresholdMinutes || 15);

        const calculatedLateCut = hasLateThresholdMet
          ? Math.max(1, latePenaltyMultiplier) * (lateConfig.penaltyAmount || 500)
          : 0;

        const empCuts = payCuts.filter(
          (c) => c.employeeId === emp.id || c.employeeName === emp.name
        );
        const totalMiscCuts = empCuts.reduce(
          (acc, c) => acc + (Number(c.amount) || 0),
          0
        );

        const totalDeductions = calculatedLateCut + totalMiscCuts;
        const netPayable = Math.max(0, baseSalary - totalDeductions);

        return {
          ...emp,
          baseSalary,
          lateDaysCount,
          totalLateMinutes,
          calculatedLateCut,
          totalMiscCuts,
          totalDeductions,
          netPayable,
          miscCutsList: empCuts,
        };
      });
  }, [employees, attendanceRecords, payCuts, lateConfig]);

  const filteredPayroll = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const normSelected = selectedBranch.toLowerCase().replace(/\s+branch$/i, "").trim();
    return payrollList.filter((item) => {
      const matchesSearch =
        !q ||
        (item.name || "").toLowerCase().includes(q) ||
        (item.branchName || "").toLowerCase().includes(q) ||
        (item.role || "").toLowerCase().includes(q);
      const normItemBranch = (item.branchName || "")
        .toLowerCase()
        .replace(/\s+branch$/i, "")
        .trim();
      const matchesBranch =
        selectedBranch === "All Branches" ||
        normItemBranch === normSelected ||
        normItemBranch.includes(normSelected) ||
        normSelected.includes(normItemBranch);
      return matchesSearch && matchesBranch;
    });
  }, [payrollList, searchTerm, selectedBranch]);

  const totalNet = filteredPayroll.reduce((acc, p) => acc + p.netPayable, 0);
  const totalGross = filteredPayroll.reduce((acc, p) => acc + p.baseSalary, 0);
  const totalLate = filteredPayroll.reduce((acc, p) => acc + p.calculatedLateCut, 0);
  const totalMisc = filteredPayroll.reduce((acc, p) => acc + p.totalMiscCuts, 0);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom", "left", "right"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color="#0f172a" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Staff Payroll ({filteredPayroll.length})</Text>
          <Text style={styles.headerSub}>Salaries, Late Penalties &amp; Pay Cuts</Text>
        </View>
      </View>

      <View style={styles.summaryGrid}>
        <View style={[styles.summaryBox, { backgroundColor: "#ecfdf5", borderColor: "#a7f3d0" }]}>
          <Text style={styles.summaryLabel}>Net Disbursement</Text>
          <Text style={[styles.summaryVal, { color: "#047857" }]}>
            ₹{totalNet.toLocaleString("en-IN")}
          </Text>
        </View>
        <View style={[styles.summaryBox, { backgroundColor: "#f0f9ff", borderColor: "#bae6fd" }]}>
          <Text style={styles.summaryLabel}>Gross Salaries</Text>
          <Text style={[styles.summaryVal, { color: "#0369a1" }]}>
            ₹{totalGross.toLocaleString("en-IN")}
          </Text>
        </View>
        <View style={[styles.summaryBox, { backgroundColor: "#fffbeb", borderColor: "#fde68a" }]}>
          <Text style={styles.summaryLabel}>Late Penalties</Text>
          <Text style={[styles.summaryVal, { color: "#b45309" }]}>
            ₹{totalLate.toLocaleString("en-IN")}
          </Text>
        </View>
        <View style={[styles.summaryBox, { backgroundColor: "#fef2f2", borderColor: "#fecaca" }]}>
          <Text style={styles.summaryLabel}>Misc Cuts</Text>
          <Text style={[styles.summaryVal, { color: "#b91c1c" }]}>
            ₹{totalMisc.toLocaleString("en-IN")}
          </Text>
        </View>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={16} color="#94a3b8" />
        <TextInput
          placeholder="Search staff, role or branch..."
          value={searchTerm}
          onChangeText={setSearchTerm}
          placeholderTextColor="#94a3b8"
          style={styles.input}
        />
        {searchTerm.length > 0 && (
          <TouchableOpacity onPress={() => setSearchTerm("")}>
            <Ionicons name="close-circle" size={16} color="#94a3b8" />
          </TouchableOpacity>
        )}
      </View>

      {branches.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ maxHeight: 44 }}
          contentContainerStyle={styles.branchRow}
        >
          {branches.map((b) => {
            const active = selectedBranch === b;
            return (
              <TouchableOpacity
                key={b}
                style={[styles.branchChip, active && styles.branchChipActive]}
                onPress={() => setSelectedBranch(b)}
              >
                <Text style={[styles.branchChipText, active && styles.branchChipTextActive]}>
                  {b}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadData(true)} />
        }
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#059669" />
            <Text style={styles.loadingText}>Loading payroll...</Text>
          </View>
        ) : filteredPayroll.length === 0 ? (
          <View style={styles.centerBox}>
            <Ionicons name="wallet-outline" size={36} color="#cbd5e1" />
            <Text style={styles.loadingText}>No payroll records found</Text>
          </View>
        ) : (
          filteredPayroll.map((item, idx) => (
            <TouchableOpacity
              key={item.id || idx}
              style={styles.card}
              activeOpacity={0.75}
              onPress={() => setSelectedPayslip(item)}
            >
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.name || "Staff"}</Text>
                  <Text style={styles.subText}>
                    {item.role || "Staff"} • {item.branchName || "Clinic"}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={styles.netVal}>₹{item.netPayable.toLocaleString("en-IN")}</Text>
                  <Text style={styles.netLabel}>Net Payable</Text>
                </View>
              </View>

              <View style={styles.divider} />

              <View style={styles.metricsRow}>
                <Text style={styles.metricText}>
                  Base: ₹{item.baseSalary.toLocaleString("en-IN")}
                </Text>
                <Text style={styles.metricText}>
                  Late: {item.lateDaysCount}d ({item.totalLateMinutes}m)
                </Text>
                <Text
                  style={[
                    styles.metricText,
                    item.totalDeductions > 0 && { color: "#dc2626", fontWeight: "800" },
                  ]}
                >
                  Cuts: -₹{item.totalDeductions.toLocaleString("en-IN")}
                </Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <Modal
        visible={Boolean(selectedPayslip)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedPayslip(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{selectedPayslip?.name || "Payslip"}</Text>
              <TouchableOpacity onPress={() => setSelectedPayslip(null)}>
                <Ionicons name="close" size={22} color="#64748b" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSub}>
              {selectedPayslip?.role || "Staff"} • {selectedPayslip?.branchName || "Clinic"}
            </Text>

            <View style={styles.slipRow}>
              <Text style={styles.slipKey}>Base Salary</Text>
              <Text style={styles.slipVal}>
                ₹{(selectedPayslip?.baseSalary || 0).toLocaleString("en-IN")}
              </Text>
            </View>
            <View style={styles.slipRow}>
              <Text style={styles.slipKey}>
                Late Penalty ({selectedPayslip?.lateDaysCount || 0} days /{" "}
                {selectedPayslip?.totalLateMinutes || 0} mins)
              </Text>
              <Text style={[styles.slipVal, { color: "#b45309" }]}>
                -₹{(selectedPayslip?.calculatedLateCut || 0).toLocaleString("en-IN")}
              </Text>
            </View>
            <View style={styles.slipRow}>
              <Text style={styles.slipKey}>Misc Pay Cuts</Text>
              <Text style={[styles.slipVal, { color: "#dc2626" }]}>
                -₹{(selectedPayslip?.totalMiscCuts || 0).toLocaleString("en-IN")}
              </Text>
            </View>
            <View style={[styles.slipRow, { borderBottomWidth: 0, paddingTop: 10 }]}>
              <Text style={[styles.slipKey, { fontWeight: "900", color: "#0f172a" }]}>
                Net Payable
              </Text>
              <Text style={[styles.slipVal, { fontSize: 16, color: "#047857" }]}>
                ₹{(selectedPayslip?.netPayable || 0).toLocaleString("en-IN")}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={() => setSelectedPayslip(null)}
            >
              <Text style={styles.closeBtnText}>Close</Text>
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  backBtn: { padding: 6, marginRight: 8 },
  headerTitle: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  headerSub: { fontSize: 11, color: "#64748b", fontWeight: "600" },
  summaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
  summaryBox: {
    width: "48.5%",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  summaryLabel: { fontSize: 10.5, fontWeight: "700", color: "#475569" },
  summaryVal: { fontSize: 15, fontWeight: "900", marginTop: 2 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    marginHorizontal: 16,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  input: { flex: 1, fontSize: 13, color: "#0f172a", fontWeight: "600" },
  branchRow: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    alignItems: "center",
  },
  branchChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  branchChipActive: { backgroundColor: "#059669", borderColor: "#059669" },
  branchChipText: { fontSize: 11.5, fontWeight: "700", color: "#475569" },
  branchChipTextActive: { color: "#ffffff" },
  scroll: { flex: 1 },
  content: { padding: 16, gap: 10 },
  centerBox: { paddingVertical: 48, alignItems: "center", gap: 8 },
  loadingText: { fontSize: 13, color: "#64748b", fontWeight: "600" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 14,
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  name: { fontSize: 14, fontWeight: "800", color: "#0f172a" },
  subText: { fontSize: 11.5, color: "#64748b", fontWeight: "600", marginTop: 2 },
  netVal: { fontSize: 15, fontWeight: "900", color: "#047857" },
  netLabel: { fontSize: 10, fontWeight: "700", color: "#64748b" },
  divider: { height: 1, backgroundColor: "#f1f5f9", marginVertical: 8 },
  metricsRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  metricText: { fontSize: 11, color: "#475569", fontWeight: "600" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  modalCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 18,
    gap: 8,
  },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  modalTitle: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  modalSub: { fontSize: 12, color: "#64748b", fontWeight: "600", marginBottom: 4 },
  slipRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  slipKey: { fontSize: 12.5, color: "#475569", fontWeight: "600", flex: 1 },
  slipVal: { fontSize: 13, color: "#0f172a", fontWeight: "800" },
  closeBtn: {
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
    marginTop: 6,
  },
  closeBtnText: { fontSize: 13, fontWeight: "700", color: "#334155" },
});
