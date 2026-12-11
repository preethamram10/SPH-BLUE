import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch } from "../../../services/auth";
import { showToast } from "../../../components/ToastHost";

interface StaffOtpRow {
  id: string;
  name: string;
  phone: string;
  category: string;
  branchName: string;
  accessRevoked?: boolean;
  activeOtp: {
    otp: string;
    expiresAt: number;
    expiresInSeconds: number;
  } | null;
  loginAck?: {
    usedOtp: string;
    usedAt: number;
  } | null;
}

const ROLE_TABS = ["ALL", "DOCTOR", "STAFF", "TELECALLER", "RECEPTION", "HR"] as const;

export default function AdminGenerateOtpScreen() {
  const router = useRouter();
  const [employees, setEmployees] = useState<StaffOtpRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<(typeof ROLE_TABS)[number]>("ALL");
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const seenAckRef = React.useRef<Set<string>>(new Set());

  const handleClearAck = useCallback(async (emp: StaffOtpRow) => {
    setEmployees((prev) => prev.map((r) => (r.id === emp.id ? { ...r, loginAck: null } : r)));
    try {
      await apiFetch("/admin/generate-otp", {
        method: "POST",
        body: JSON.stringify({ action: "clear_ack", phone: emp.phone }),
      });
    } catch {}
  }, []);

  const fetchEmployees = useCallback(async (isRefresh = false, silent = false) => {
    if (isRefresh) setRefreshing(true);
    else if (!silent) setLoading(true);
    try {
      const data = await apiFetch<any>("/admin/generate-otp");
      if (data?.success && Array.isArray(data.employees)) {
        setEmployees(data.employees);
        const newlyAcked = (data.employees as StaffOtpRow[]).find(
          (e) => e.loginAck && !seenAckRef.current.has(`${e.id}:${e.loginAck.usedAt}`)
        );
        if (newlyAcked && newlyAcked.loginAck) {
          seenAckRef.current.add(`${newlyAcked.id}:${newlyAcked.loginAck.usedAt}`);
          const tStr = new Date(newlyAcked.loginAck.usedAt).toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
          });
          showToast(`${newlyAcked.name} Logged In ✓ (OTP ${newlyAcked.loginAck.usedOtp})`, "success");
          Alert.alert(
            "Login Confirmed ✓",
            `${newlyAcked.name} (${newlyAcked.phone})\nLogged In ✓ (OTP ${newlyAcked.loginAck.usedOtp} • ${tStr})`,
            [
              { text: "Clear", onPress: () => handleClearAck(newlyAcked) },
              { text: "Generate Again", onPress: () => handleGenerateOtp(newlyAcked) },
            ]
          );
        }
      }
    } catch (err: any) {
      if (!silent) Alert.alert("Error", err?.message || "Failed to load employees");
    } finally {
      if (!silent) setLoading(false);
      setRefreshing(false);
    }
  }, [handleClearAck]);

  useEffect(() => {
    fetchEmployees(false, false);
    const poll = setInterval(() => fetchEmployees(false, true), 4000);
    return () => clearInterval(poll);
  }, [fetchEmployees]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const handleGenerateOtp = async (emp: StaffOtpRow) => {
    setGeneratingId(emp.id);
    try {
      const data = await apiFetch<any>("/admin/generate-otp", {
        method: "POST",
        body: JSON.stringify({ employeeId: emp.id, phone: emp.phone }),
      });
      if (!data?.success) {
        Alert.alert("Error", data?.error || "Failed to generate OTP");
        return;
      }
      showToast(`OTP ${data.otp} generated for ${emp.name} ✓`, "success");
      setEmployees((prev) =>
        prev.map((row) =>
          row.id === emp.id
            ? {
                ...row,
                activeOtp: {
                  otp: data.otp,
                  expiresAt: data.expiresAt,
                  expiresInSeconds: data.expiresInSeconds,
                },
                loginAck: null,
              }
            : row
        )
      );
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Failed to generate OTP");
    } finally {
      setGeneratingId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (roleFilter !== "ALL" && e.category !== roleFilter) return false;
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.phone.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.branchName.toLowerCase().includes(q)
      );
    });
  }, [employees, search, roleFilter]);

  const formatRemaining = (expiresAt?: number) => {
    if (!expiresAt) return "";
    const diff = Math.max(0, Math.ceil((expiresAt - nowMs) / 1000));
    if (diff <= 0) return "Expired";
    const m = Math.floor(diff / 60);
    const s = diff % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#0f172a" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Generate Staff OTP</Text>
          <Text style={styles.headerSub}>Single-use login OTP • No SMS sent for active number</Text>
        </View>
        <TouchableOpacity onPress={() => fetchEmployees(true)} style={styles.refreshBtn}>
          <Ionicons name="refresh" size={18} color="#0284c7" />
        </TouchableOpacity>
      </View>

      <View style={styles.filterWrap}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color="#94a3b8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search staff name, phone, branch..."
            placeholderTextColor="#94a3b8"
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")}>
              <Ionicons name="close-circle" size={16} color="#94a3b8" />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {ROLE_TABS.map((role) => {
            const active = roleFilter === role;
            return (
              <TouchableOpacity
                key={role}
                onPress={() => setRoleFilter(role)}
                style={[styles.roleChip, active && styles.roleChipActive]}
              >
                <Text style={[styles.roleChipText, active && styles.roleChipTextActive]}>
                  {role === "ALL" ? `All (${employees.length})` : role}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#0284c7" />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 14, gap: 10 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchEmployees(true)} />}
        >
          {filtered.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No active employees found.</Text>
            </View>
          ) : (
            filtered.map((emp) => {
              const rem = emp.activeOtp ? formatRemaining(emp.activeOtp.expiresAt) : "";
              const isActive = Boolean(emp.activeOtp && rem !== "Expired");
              return (
                <View key={emp.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.empName}>{emp.name}</Text>
                      <Text style={styles.empMeta}>
                        {emp.category} • {emp.branchName}
                      </Text>
                      <Text style={styles.empPhone}>📞 {emp.phone || "—"}</Text>
                    </View>
                    <TouchableOpacity
                      disabled={generatingId === emp.id || emp.accessRevoked || !emp.phone}
                      onPress={() => handleGenerateOtp(emp)}
                      style={[
                        styles.genBtn,
                        (generatingId === emp.id || emp.accessRevoked || !emp.phone) && { opacity: 0.5 },
                      ]}
                    >
                      <Ionicons name="key-outline" size={14} color="#ffffff" />
                      <Text style={styles.genBtnText}>
                        {generatingId === emp.id ? "..." : isActive ? "Regenerate" : "Generate OTP"}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {isActive && emp.activeOtp ? (
                    <View style={styles.otpBanner}>
                      <View>
                        <Text style={styles.otpLabel}>ACTIVE ADMIN OTP (SINGLE-USE)</Text>
                        <Text selectable style={styles.otpValue}>{emp.activeOtp.otp}</Text>
                      </View>
                      <View style={styles.timerPill}>
                        <Ionicons name="time-outline" size={13} color="#0369a1" />
                        <Text style={styles.timerText}>{rem}</Text>
                      </View>
                    </View>
                  ) : emp.loginAck ? (
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 4 }}>
                      <Text style={{ fontSize: 11.5, fontWeight: "800", color: "#15803d", flex: 1 }}>
                        Logged In ✓ (OTP {emp.loginAck.usedOtp} • {new Date(emp.loginAck.usedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })})
                      </Text>
                      <TouchableOpacity onPress={() => handleClearAck(emp)}>
                        <Text style={{ fontSize: 11, fontWeight: "800", color: "#64748b", textDecorationLine: "underline" }}>Clear</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </ScrollView>
      )}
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
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 13, fontWeight: "700", color: "#0f172a", padding: 0 },
  roleChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
  },
  roleChipActive: { backgroundColor: "#0284c7" },
  roleChipText: { fontSize: 11.5, fontWeight: "800", color: "#475569" },
  roleChipTextActive: { color: "#ffffff" },
  centerBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyCard: {
    padding: 28,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    alignItems: "center",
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
    gap: 10,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  empName: { fontSize: 14.5, fontWeight: "900", color: "#0f172a" },
  empMeta: { fontSize: 11.5, fontWeight: "700", color: "#64748b", marginTop: 2 },
  empPhone: { fontSize: 12, fontWeight: "800", color: "#0284c7", marginTop: 3 },
  genBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#0284c7",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  genBtnText: { fontSize: 11.5, fontWeight: "800", color: "#ffffff" },
  otpBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  otpLabel: { fontSize: 9.5, fontWeight: "800", color: "#0369a1" },
  otpValue: { fontSize: 20, fontWeight: "900", letterSpacing: 4, color: "#0c4a6e", marginTop: 1 },
  timerPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#e0f2fe",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 99,
  },
  timerText: { fontSize: 11, fontWeight: "800", color: "#0369a1" },
  ackBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  ackText: { fontSize: 12, fontWeight: "800", color: "#15803d", flex: 1 },
});
