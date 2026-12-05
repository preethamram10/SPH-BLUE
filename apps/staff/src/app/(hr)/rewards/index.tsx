import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { API_BASE_URL } from "../../../config/api";
import { authFetch } from "../../../services/auth";

export default function HRRewardsPointsScreen() {
  const router = useRouter();
  const [pointsPerAppointment, setPointsPerAppointment] = useState("100");
  const [patients, setPatients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");

  const fetchRewards = useCallback(async () => {
    try {
      setLoading(true);
      const res = await authFetch(`${API_BASE_URL}/admin/rewards`);
      const data = await res.json();
      if (data.success) {
        if (data.config?.pointsPerAppointment !== undefined) {
          setPointsPerAppointment(String(data.config.pointsPerAppointment));
        } else if (data.pointsPerAppointment !== undefined) {
          setPointsPerAppointment(String(data.pointsPerAppointment));
        }
        if (Array.isArray(data.patients)) {
          setPatients(data.patients);
        } else if (Array.isArray(data.accounts)) {
          setPatients(data.accounts);
        }
      }
    } catch {
      // Keep existing state
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchRewards();
  }, [fetchRewards]);

  const handleSaveConfig = async () => {
    const pts = Number(pointsPerAppointment);
    if (isNaN(pts) || pts < 0) {
      Alert.alert("Validation", "Please enter a valid non-negative points value.");
      return;
    }
    try {
      setSaving(true);
      const res = await authFetch(`${API_BASE_URL}/admin/rewards`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pointsPerAppointment: pts }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        Alert.alert("Saved ✓", `Points per appointment updated to ${pts}.`);
      } else {
        Alert.alert("Error", data.error || "Failed to update points.");
      }
    } catch (e: any) {
      Alert.alert("Error", e.message || "Network error");
    } finally {
      setSaving(false);
    }
  };

  const filtered = patients.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (p.patientName || p.name || "").toLowerCase().includes(q) ||
      (p.phone || "").includes(q) ||
      (p.registrationId || "").toLowerCase().includes(q)
    );
  });

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom", "left", "right"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color="#0f172a" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Rewards Points</Text>
          <Text style={styles.headerSub}>Patient loyalty points &amp; configuration</Text>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 14, gap: 12 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchRewards();
            }}
          />
        }
      >
        <View style={styles.configCard}>
          <Text style={styles.configTitle}>Points Per Appointment</Text>
          <Text style={styles.configSub}>Points credited to patient after each completed visit</Text>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={pointsPerAppointment}
              onChangeText={(t) => setPointsPerAppointment(t.replace(/\D/g, ""))}
            />
            <TouchableOpacity style={styles.saveBtn} onPress={handleSaveConfig} disabled={saving}>
              {saving ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Text style={styles.saveBtnText}>Update</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.searchWrap}>
          <Ionicons name="search" size={16} color="#94a3b8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search patient name, phone, ID..."
            placeholderTextColor="#94a3b8"
            value={search}
            onChangeText={setSearch}
          />
        </View>

        {loading && !refreshing ? (
          <ActivityIndicator size="large" color="#0284c7" style={{ marginTop: 24 }} />
        ) : filtered.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="gift-outline" size={34} color="#cbd5e1" />
            <Text style={styles.emptyText}>No patient reward balances found.</Text>
          </View>
        ) : (
          filtered.map((p, idx) => (
            <View key={p.id || p.phone || idx} style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.patName}>{p.patientName || p.name || "Patient"}</Text>
                <Text style={styles.meta}>
                  {p.phone} {p.registrationId ? `• ${p.registrationId}` : ""}
                </Text>
              </View>
              <View style={styles.ptsBadge}>
                <Text style={styles.ptsText}>{Number(p.points ?? p.balance ?? 0)} pts</Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>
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
  configCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 14,
  },
  configTitle: { fontSize: 14, fontWeight: "800", color: "#0f172a" },
  configSub: { fontSize: 11.5, color: "#64748b", marginTop: 2 },
  input: {
    flex: 1,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
  },
  saveBtn: {
    backgroundColor: "#0284c7",
    paddingHorizontal: 18,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 8,
  },
  searchInput: { flex: 1, paddingVertical: 8, fontSize: 12.5, color: "#0f172a" },
  emptyBox: { paddingVertical: 36, alignItems: "center", gap: 8 },
  emptyText: { fontSize: 13, color: "#64748b", fontWeight: "600" },
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 12,
  },
  patName: { fontSize: 13.5, fontWeight: "800", color: "#0f172a" },
  meta: { fontSize: 11, color: "#64748b", marginTop: 2 },
  ptsBadge: { backgroundColor: "#e0f2fe", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  ptsText: { fontSize: 12, fontWeight: "800", color: "#0284c7" },
});
