import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { API_BASE_URL } from "../../config/api";
import { authFetch } from "../../services/auth";

function getISTTodayYMD(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getLastThreeMonths(): { key: string; label: string }[] {
  const d = new Date();
  const out: { key: string; label: string }[] = [];
  for (let i = 0; i < 3; i++) {
    const dt = new Date(d.getFullYear(), d.getMonth() - i, 1);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
    const label =
      i === 0
        ? "This Month"
        : i === 1
        ? "Last Month"
        : dt.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
    out.push({ key, label });
  }
  return out;
}

function normalizeBranchKey(b?: string): string {
  return String(b || "")
    .toLowerCase()
    .replace(/spiritual\s*homeopathy/gi, "")
    .replace(/\bbranch\b/gi, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

export function MobileDailyWorkSubmissionsView() {
  const router = useRouter();
  const todayYMD = useMemo(() => getISTTodayYMD(), []);
  const threeMonths = useMemo(() => getLastThreeMonths(), []);

  const [periodFilter, setPeriodFilter] = useState<"today" | string>("today");
  const [selectedBranch, setSelectedBranch] = useState("All Branches");
  const [selectedStaffId, setSelectedStaffId] = useState("ALL");
  const [branches, setBranches] = useState<string[]>([
    "All Branches",
    "Kphb Branch",
    "Chandanagar Branch",
    "Nallagandla Branch",
    "Dilshuknagar Branch",
  ]);
  const [staffOptions, setStaffOptions] = useState<{ id: string; name: string }[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    fetch(`${API_BASE_URL}/branches`)
      .then((res) => res.json())
      .then((data) => {
        const list = Array.isArray(data?.data) ? data.data : Array.isArray(data?.branches) ? data.branches : [];
        const names: string[] = list
          .map((b: any) => (typeof b === "string" ? b.trim() : b.name?.trim()))
          .filter(Boolean);
        if (names.length > 0) {
          setBranches(["All Branches", ...Array.from(new Set(names))]);
        }
      })
      .catch(() => {});

    authFetch(`${API_BASE_URL}/admin/employees`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.employees)) {
          setStaffOptions(
            data.employees
              .filter((e: any) => e.category !== "DOCTOR")
              .map((e: any) => ({ id: String(e.id), name: String(e.name || "Staff") }))
          );
        }
      })
      .catch(() => {});
  }, []);

  const fetchReports = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (periodFilter === "today") {
        params.set("date", todayYMD);
      } else {
        params.set("month", periodFilter);
      }
      if (selectedStaffId !== "ALL") {
        params.set("staffId", selectedStaffId);
      }
      const res = await fetch(`${API_BASE_URL}/staff/daily-work?${params.toString()}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.reports)) {
        setReports(data.reports);
      } else {
        setReports([]);
      }
    } catch {
      setReports([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [periodFilter, selectedStaffId, todayYMD]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const combinedStaff = useMemo(() => {
    const map = new Map<string, string>();
    staffOptions.forEach((s) => map.set(s.id, s.name));
    reports.forEach((r) => {
      if (r.staffId && !map.has(r.staffId)) map.set(r.staffId, r.staffName || r.staffId);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [staffOptions, reports]);

  const filtered = useMemo(() => {
    const normSel = normalizeBranchKey(selectedBranch);
    return reports.filter((item) => {
      if (selectedBranch !== "All Branches") {
        const normItem = normalizeBranchKey(item.branch);
        if (normItem !== normSel && !normItem.includes(normSel) && !normSel.includes(normItem)) {
          return false;
        }
      }
      if (selectedStaffId !== "ALL" && item.staffId !== selectedStaffId) return false;
      return true;
    });
  }, [reports, selectedBranch, selectedStaffId]);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom", "left", "right"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color="#0f172a" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Employee Daily Work Submissions</Text>
          <Text style={styles.headerSub}>Today &amp; Last 3 Months • Branch &amp; Staff Filter</Text>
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
              fetchReports();
            }}
          />
        }
      >
        {/* 3-Month Period Filter */}
        <View style={styles.filterCard}>
          <Text style={styles.filterLabel}>PERIOD (LAST 3 MONTHS)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <TouchableOpacity
              style={[styles.chip, periodFilter === "today" && styles.chipActive]}
              onPress={() => setPeriodFilter("today")}
            >
              <Text style={[styles.chipText, periodFilter === "today" && styles.chipTextActive]}>
                Today
              </Text>
            </TouchableOpacity>
            {threeMonths.map((m) => (
              <TouchableOpacity
                key={m.key}
                style={[styles.chip, periodFilter === m.key && styles.chipActive]}
                onPress={() => setPeriodFilter(m.key)}
              >
                <Text style={[styles.chipText, periodFilter === m.key && styles.chipTextActive]}>
                  {m.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={[styles.filterLabel, { marginTop: 10 }]}>BRANCH</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {branches.map((b) => (
              <TouchableOpacity
                key={b}
                style={[styles.chip, selectedBranch === b && styles.chipActive]}
                onPress={() => setSelectedBranch(b)}
              >
                <Text style={[styles.chipText, selectedBranch === b && styles.chipTextActive]}>{b}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={[styles.filterLabel, { marginTop: 10 }]}>STAFF MEMBER</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <TouchableOpacity
              style={[styles.chip, selectedStaffId === "ALL" && styles.chipActive]}
              onPress={() => setSelectedStaffId("ALL")}
            >
              <Text style={[styles.chipText, selectedStaffId === "ALL" && styles.chipTextActive]}>
                All Staff
              </Text>
            </TouchableOpacity>
            {combinedStaff.map((s) => (
              <TouchableOpacity
                key={s.id}
                style={[styles.chip, selectedStaffId === s.id && styles.chipActive]}
                onPress={() => setSelectedStaffId(s.id)}
              >
                <Text style={[styles.chipText, selectedStaffId === s.id && styles.chipTextActive]}>
                  {s.name}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Table View */}
        {loading ? (
          <View style={styles.emptyBox}>
            <ActivityIndicator size="small" color="#0284c7" />
            <Text style={styles.emptyText}>Loading submissions...</Text>
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="document-text-outline" size={32} color="#94a3b8" />
            <Text style={styles.emptyText}>No daily work submissions found.</Text>
          </View>
        ) : (
          <View style={styles.tableWrapper}>
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View>
                <View style={styles.tableHeaderRow}>
                  <Text style={[styles.thCell, { width: 90 }]}>Date</Text>
                  <Text style={[styles.thCell, { width: 130 }]}>Staff</Text>
                  <Text style={[styles.thCell, { width: 115 }]}>Branch</Text>
                  <Text style={[styles.thCell, { width: 85, textAlign: "center" }]}>Video Rev</Text>
                  <Text style={[styles.thCell, { width: 80, textAlign: "center" }]}>Calls</Text>
                  <Text style={[styles.thCell, { width: 85, textAlign: "center" }]}>Google Rev</Text>
                  <Text style={[styles.thCell, { width: 85, textAlign: "center" }]}>Contacts</Text>
                  <Text style={[styles.thCell, { width: 180 }]}>Digital Work</Text>
                  <Text style={[styles.thCell, { width: 80 }]}>Time</Text>
                </View>
                {filtered.map((item, idx) => (
                  <View
                    key={item.id || idx}
                    style={[styles.tableRow, idx % 2 === 1 && { backgroundColor: "#f8fafc" }]}
                  >
                    <Text style={[styles.tdCell, { width: 90 }]}>{item.date}</Text>
                    <Text style={[styles.tdCell, { width: 130, fontWeight: "700", color: "#0f172a" }]}>
                      {item.staffName}
                    </Text>
                    <Text style={[styles.tdCell, { width: 115 }]}>{item.branch}</Text>
                    <Text style={[styles.tdCell, { width: 85, textAlign: "center", fontWeight: "700" }]}>
                      {item.videoReviews ?? 0}
                    </Text>
                    <Text style={[styles.tdCell, { width: 80, textAlign: "center", fontWeight: "700" }]}>
                      {item.totalCalls ?? 0}
                    </Text>
                    <Text style={[styles.tdCell, { width: 85, textAlign: "center", fontWeight: "700" }]}>
                      {item.gReviews ?? 0}
                    </Text>
                    <Text style={[styles.tdCell, { width: 85, textAlign: "center", fontWeight: "700" }]}>
                      {item.contacts ?? 0}
                    </Text>
                    <Text style={[styles.tdCell, { width: 180 }]} numberOfLines={3}>
                      {item.workNotes || "—"}
                    </Text>
                    <Text style={[styles.tdCell, { width: 80, fontSize: 10.5, color: "#64748b" }]}>
                      {item.submittedAt
                        ? new Date(item.submittedAt).toLocaleTimeString("en-IN", {
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: true,
                          })
                        : "—"}
                    </Text>
                  </View>
                ))}
              </View>
            </ScrollView>
          </View>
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
  headerTitle: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  headerSub: { fontSize: 11, color: "#64748b", fontWeight: "600" },
  filterCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 12,
  },
  filterLabel: { fontSize: 10, fontWeight: "800", color: "#64748b", marginBottom: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  chipActive: { backgroundColor: "#0284c7", borderColor: "#0284c7" },
  chipText: { fontSize: 11.5, fontWeight: "700", color: "#334155" },
  chipTextActive: { color: "#ffffff" },
  emptyBox: { paddingVertical: 40, alignItems: "center", gap: 8 },
  emptyText: { fontSize: 12.5, color: "#64748b", fontWeight: "600" },
  tableWrapper: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    overflow: "hidden",
  },
  tableHeaderRow: {
    flexDirection: "row",
    backgroundColor: "#f1f5f9",
    borderBottomWidth: 1,
    borderBottomColor: "#cbd5e1",
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  thCell: { fontSize: 11, fontWeight: "800", color: "#334155", paddingRight: 8 },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: "center",
  },
  tdCell: { fontSize: 11.5, color: "#334155", paddingRight: 8 },
});
