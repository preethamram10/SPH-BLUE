import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { API_BASE_URL } from "../../../config/api";
import {
  getActiveStaff,
  getAssignedBranch,
  authFetch,
  removeAuthToken,
  clearAllAuthData,
} from "../../../services/auth";
import { TelecallerSidebarModal, TelecallerMenuId } from "../../../components/TelecallerSidebarModal";

function getMonthKey(offset = 0) {
  const d = new Date();
  d.setMonth(d.getMonth() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function TelecallerWorkingHoursScreen() {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [staffId, setStaffId] = useState("");
  const [staffName, setStaffName] = useState("Telecaller");
  const [branch, setBranch] = useState("All Branches");
  const [monthMode, setMonthMode] = useState<"this" | "last">("this");
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const month = getMonthKey(monthMode === "this" ? 0 : -1);

  const loadProfile = useCallback(async () => {
    const [staff, br] = await Promise.all([getActiveStaff(), getAssignedBranch()]);
    if (staff) {
      setStaffId(String(staff.id || staff.employeeId || staff.code || ""));
      setStaffName(String(staff.name || "Telecaller"));
      if (staff.branch) setBranch(String(staff.branch));
    }
    const branchLabel = typeof br === "string" ? br : (br?.name || br?.branch || "");
    if (branchLabel) setBranch(String(branchLabel));
  }, []);

  const fetchHistory = useCallback(async (id: string, m: string) => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await authFetch(
        `${API_BASE_URL}/admin/attendance?view=full&staffId=${encodeURIComponent(id)}&month=${encodeURIComponent(m)}`
      );
      const data = await res.json();
      const list = Array.isArray(data?.records)
        ? data.records
        : Array.isArray(data?.attendance)
          ? data.attendance
          : [];
      setRecords(list);
    } catch {
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (staffId) fetchHistory(staffId, month);
  }, [staffId, month, fetchHistory]);

  const handleNav = (id: TelecallerMenuId) => {
    if (id === "working_hours") return;
    if (id === "daily_activities") router.replace("/(telecaller)/daily-activities" as any);
    else if (id === "punch") router.replace("/(telecaller)/punch" as any);
    else router.replace({ pathname: "/(telecaller)", params: { tab: id } });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => setSidebarOpen(true)} style={{ padding: 6, marginLeft: -4 }} activeOpacity={0.7}>
          <Ionicons name="menu" size={26} color="#0f172a" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>My Working Hours</Text>
          <Text style={styles.headerSub}>{month} • {staffName}</Text>
        </View>
        <TouchableOpacity onPress={() => router.back()} style={{ padding: 6, marginRight: -4 }} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={22} color="#0f172a" />
        </TouchableOpacity>
      </View>

      <View style={styles.filterRow}>
        <TouchableOpacity
          style={[styles.chip, monthMode === "this" && styles.chipActive]}
          onPress={() => setMonthMode("this")}
        >
          <Text style={[styles.chipText, monthMode === "this" && styles.chipTextActive]}>
            This Month
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.chip, monthMode === "last" && styles.chipActive]}
          onPress={() => setMonthMode("last")}
        >
          <Text style={[styles.chipText, monthMode === "last" && styles.chipTextActive]}>
            Last Month
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => fetchHistory(staffId, month)} />
        }
      >
        {loading && records.length === 0 ? (
          <ActivityIndicator size="large" color="#0284c7" style={{ marginTop: 30 }} />
        ) : records.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="time-outline" size={38} color="#cbd5e1" />
            <Text style={styles.emptyText}>No attendance records found for {month}.</Text>
          </View>
        ) : (
          records.map((r, idx) => (
            <View key={r.id || idx} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.dateText}>{r.date || r.attendanceDate || "—"}</Text>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{r.status || "PRESENT"}</Text>
                </View>
              </View>
              <View style={styles.timesRow}>
                <Text style={styles.inText}>In: {r.punchInTime || r.inTime || "—"}</Text>
                <Text style={styles.outText}>Out: {r.punchOutTime || r.outTime || "—"}</Text>
                <Text style={styles.hrsText}>Hrs: {r.workingHours || r.totalHours || "—"}</Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      <TelecallerSidebarModal
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        activeId="working_hours"
        name={staffName}
        telecallerId={staffId}
        branch={branch}
        onSelect={handleNav}
        onLogout={async () => {
          await removeAuthToken();
          await clearAllAuthData();
          router.replace("/(auth)/login");
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  headerSub: { fontSize: 11, fontWeight: "600", color: "#64748b" },
  filterRow: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  chipActive: { backgroundColor: "#0284c7", borderColor: "#0284c7" },
  chipText: { fontSize: 12, fontWeight: "700", color: "#475569" },
  chipTextActive: { color: "#ffffff" },
  content: { padding: 16, gap: 10, paddingBottom: 32 },
  emptyBox: { alignItems: "center", paddingVertical: 40, gap: 8 },
  emptyText: { fontSize: 12.5, fontWeight: "600", color: "#64748b" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 12,
    gap: 8,
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  dateText: { fontSize: 13, fontWeight: "800", color: "#0f172a" },
  badge: {
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: { fontSize: 10, fontWeight: "800", color: "#0284c7" },
  timesRow: { flexDirection: "row", justifyContent: "space-between" },
  inText: { fontSize: 11.5, fontWeight: "700", color: "#059669" },
  outText: { fontSize: 11.5, fontWeight: "700", color: "#e11d48" },
  hrsText: { fontSize: 11.5, fontWeight: "800", color: "#0f172a" },
});
