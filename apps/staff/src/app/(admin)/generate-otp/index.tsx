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
  Switch,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { API_BASE_URL } from "../../../config/api";
import { apiFetch } from "../../../services/auth";
import { showToast } from "../../../components/ToastHost";

interface BranchGeoRow {
  id: string;
  name: string;
  city?: string;
  geoLockEnabled: boolean;
  latitude: string;
  longitude: string;
  allowedRadiusMeters: string;
  allowedIps: string;
}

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
  const [activeTab, setActiveTab] = useState<"otp" | "geo">("otp");
  const [employees, setEmployees] = useState<StaffOtpRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<(typeof ROLE_TABS)[number]>("ALL");
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const seenAckRef = React.useRef<Set<string>>(new Set());

  const [branchesGeo, setBranchesGeo] = useState<BranchGeoRow[]>([]);
  const [loadingGeo, setLoadingGeo] = useState(false);
  const [savingBranchId, setSavingBranchId] = useState<string | null>(null);
  const [detectingBranchId, setDetectingBranchId] = useState<string | null>(null);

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

  const fetchBranchesGeo = useCallback(async () => {
    setLoadingGeo(true);
    try {
      const res = await fetch(`${API_BASE_URL}/branches`);
      const json = await res.json();
      const rows = Array.isArray(json?.data)
        ? json.data
        : Array.isArray(json?.branches)
        ? json.branches
        : [];
      setBranchesGeo(
        rows.map((b: any) => ({
          id: b.id,
          name: b.name,
          city: b.city || "",
          geoLockEnabled: Boolean(b.geoLockEnabled),
          latitude: b.latitude != null ? String(b.latitude) : "",
          longitude: b.longitude != null ? String(b.longitude) : "",
          allowedRadiusMeters: b.allowedRadiusMeters ? String(b.allowedRadiusMeters) : "150",
          allowedIps: Array.isArray(b.allowedIps) ? b.allowedIps.join(", ") : "",
        }))
      );
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Failed to load branches");
    } finally {
      setLoadingGeo(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "geo" && branchesGeo.length === 0) {
      fetchBranchesGeo();
    }
  }, [activeTab, branchesGeo.length, fetchBranchesGeo]);

  const updateBranchGeoField = (branchId: string, patch: Partial<BranchGeoRow>) => {
    setBranchesGeo((prev) => prev.map((b) => (b.id === branchId ? { ...b, ...patch } : b)));
  };

  const handleDetectBranchGps = async (branchId: string) => {
    setDetectingBranchId(branchId);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission Denied", "Location permission is required to detect clinic GPS.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      updateBranchGeoField(branchId, {
        latitude: pos.coords.latitude.toFixed(6),
        longitude: pos.coords.longitude.toFixed(6),
      });
      showToast("Detected current clinic GPS ✓", "success");
    } catch (err: any) {
      Alert.alert("GPS Error", err?.message || "Could not get GPS coordinates");
    } finally {
      setDetectingBranchId(null);
    }
  };

  const handleAddCurrentIp = async (branchId: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/client-ip`);
      const data = await res.json();
      const ip = String(data?.ip || "").trim();
      if (!ip) {
        Alert.alert("IP Unavailable", "Could not detect current public IP.");
        return;
      }
      setBranchesGeo((prev) =>
        prev.map((b) => {
          if (b.id !== branchId) return b;
          const existing = b.allowedIps
            .split(/[\n,;]+/)
            .map((s) => s.trim())
            .filter(Boolean);
          if (!existing.includes(ip)) existing.push(ip);
          return { ...b, allowedIps: existing.join(", ") };
        })
      );
      showToast(`Added IP ${ip} ✓`, "success");
    } catch {
      Alert.alert("Error", "Failed to detect current Wi-Fi IP.");
    }
  };

  const handleSaveBranchGeo = async (b: BranchGeoRow) => {
    setSavingBranchId(b.id);
    try {
      const parsedIps = b.allowedIps
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch(`${API_BASE_URL}/branches`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: b.id,
          geoLockEnabled: b.geoLockEnabled,
          latitude: b.latitude ? Number(b.latitude) : undefined,
          longitude: b.longitude ? Number(b.longitude) : undefined,
          allowedRadiusMeters: b.allowedRadiusMeters ? Number(b.allowedRadiusMeters) : 150,
          allowedIps: parsedIps,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        Alert.alert("Save Failed", data?.error || "Failed to update branch geo settings");
        return;
      }
      showToast(`Saved Geo & Wi-Fi lock for ${b.name} ✓`, "success");
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Failed to update branch geo settings");
    } finally {
      setSavingBranchId(null);
    }
  };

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
          <Text style={styles.headerTitle}>Admin Security & Access</Text>
          <Text style={styles.headerSub}>
            {activeTab === "otp"
              ? "Single-use login OTP • No SMS sent for active number"
              : "Reception GPS Geo-Tagging & Clinic Wi-Fi IP Lock"}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => (activeTab === "otp" ? fetchEmployees(true) : fetchBranchesGeo())}
          style={styles.refreshBtn}
        >
          <Ionicons name="refresh" size={18} color="#0284c7" />
        </TouchableOpacity>
      </View>

      <View style={styles.tabBar}>
        <TouchableOpacity
          onPress={() => setActiveTab("otp")}
          style={[styles.tabBtn, activeTab === "otp" && styles.tabBtnActive]}
        >
          <Ionicons name="key-outline" size={15} color={activeTab === "otp" ? "#ffffff" : "#475569"} />
          <Text style={[styles.tabBtnText, activeTab === "otp" && styles.tabBtnTextActive]}>OTP</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setActiveTab("geo")}
          style={[styles.tabBtn, activeTab === "geo" && styles.tabBtnActiveEmerald]}
        >
          <Ionicons name="location-outline" size={15} color={activeTab === "geo" ? "#ffffff" : "#475569"} />
          <Text style={[styles.tabBtnText, activeTab === "geo" && styles.tabBtnTextActive]}>Geo-Tagging</Text>
        </TouchableOpacity>
      </View>

      {activeTab === "geo" ? (
        loadingGeo ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#059669" />
          </View>
        ) : (
          <ScrollView contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 40 }}>
            {branchesGeo.map((b) => (
              <View key={b.id} style={styles.card}>
                <View style={styles.geoCardHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.empName}>{b.name}</Text>
                    {!!b.city && <Text style={styles.empMeta}>{b.city}</Text>}
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={[styles.geoLockLabel, b.geoLockEnabled && { color: "#059669" }]}>
                      {b.geoLockEnabled ? "Locked" : "Off"}
                    </Text>
                    <Switch
                      value={b.geoLockEnabled}
                      onValueChange={(val) => updateBranchGeoField(b.id, { geoLockEnabled: val })}
                      trackColor={{ false: "#cbd5e1", true: "#10b981" }}
                      thumbColor="#ffffff"
                    />
                  </View>
                </View>

                <View style={styles.geoRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.geoFieldLabel}>Latitude</Text>
                    <TextInput
                      style={styles.geoInput}
                      value={b.latitude}
                      onChangeText={(t) => updateBranchGeoField(b.id, { latitude: t })}
                      placeholder="17.368895"
                      keyboardType="numeric"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.geoFieldLabel}>Longitude</Text>
                    <TextInput
                      style={styles.geoInput}
                      value={b.longitude}
                      onChangeText={(t) => updateBranchGeoField(b.id, { longitude: t })}
                      placeholder="78.526137"
                      keyboardType="numeric"
                    />
                  </View>
                  <View style={{ width: 88 }}>
                    <Text style={styles.geoFieldLabel}>Radius (m)</Text>
                    <TextInput
                      style={styles.geoInput}
                      value={b.allowedRadiusMeters}
                      onChangeText={(t) => updateBranchGeoField(b.id, { allowedRadiusMeters: t })}
                      placeholder="150"
                      keyboardType="numeric"
                    />
                  </View>
                </View>

                <View>
                  <Text style={styles.geoFieldLabel}>Clinic Wi-Fi Public IPs (Web Reception)</Text>
                  <TextInput
                    style={styles.geoInput}
                    value={b.allowedIps}
                    onChangeText={(t) => updateBranchGeoField(b.id, { allowedIps: t })}
                    placeholder="e.g. 49.205.211.9, 103.45.12.1"
                    autoCapitalize="none"
                  />
                </View>

                <View style={styles.geoActionsRow}>
                  <TouchableOpacity
                    onPress={() => handleDetectBranchGps(b.id)}
                    disabled={detectingBranchId === b.id}
                    style={styles.geoUtilBtn}
                  >
                    {detectingBranchId === b.id ? (
                      <ActivityIndicator size="small" color="#0284c7" />
                    ) : (
                      <>
                        <Ionicons name="navigate" size={14} color="#0284c7" />
                        <Text style={styles.geoUtilBtnText}>Use GPS</Text>
                      </>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleAddCurrentIp(b.id)}
                    style={styles.geoUtilBtn}
                  >
                    <Ionicons name="wifi" size={14} color="#0284c7" />
                    <Text style={styles.geoUtilBtnText}>Add Current IP</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleSaveBranchGeo(b)}
                    disabled={savingBranchId === b.id}
                    style={styles.geoSaveBtn}
                  >
                    {savingBranchId === b.id ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <>
                        <Ionicons name="checkmark-circle" size={14} color="#ffffff" />
                        <Text style={styles.geoSaveBtnText}>Save</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </ScrollView>
        )
      ) : (
        <>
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
        </>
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
  tabBar: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  tabBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: "#f1f5f9",
  },
  tabBtnActive: { backgroundColor: "#0284c7" },
  tabBtnActiveEmerald: { backgroundColor: "#059669" },
  tabBtnText: { fontSize: 12.5, fontWeight: "800", color: "#475569" },
  tabBtnTextActive: { color: "#ffffff" },
  geoCardHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  geoLockLabel: { fontSize: 11.5, fontWeight: "800", color: "#64748b" },
  geoRow: { flexDirection: "row", gap: 8 },
  geoFieldLabel: { fontSize: 10.5, fontWeight: "800", color: "#64748b", marginBottom: 4 },
  geoInput: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 7,
    fontSize: 12.5,
    fontWeight: "700",
    color: "#0f172a",
  },
  geoActionsRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  geoUtilBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  geoUtilBtnText: { fontSize: 11.5, fontWeight: "800", color: "#0284c7" },
  geoSaveBtn: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#059669",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  geoSaveBtnText: { fontSize: 12, fontWeight: "800", color: "#ffffff" },
});
