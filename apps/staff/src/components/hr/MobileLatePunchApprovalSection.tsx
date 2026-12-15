import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { Ionicons } from "@expo/vector-icons";
import { API_BASE_URL } from "../../config/api";
import { getActiveStaff } from "../../services/auth";
import { showToast } from "../ToastHost";
import { formatDateDDMMYYYYSlash } from "../../utils/dateFormat";

interface LatePunchRow {
  id: string;
  staffId: string;
  staffName: string;
  role?: string;
  branch: string;
  date: string;
  reportTime?: string;
  shift1Start?: string;
  shift1PunchInTime?: string;
  shift2Start?: string;
  shift2PunchInTime?: string;
  punchInTime?: string;
  status: string;
  lateMinutes?: number;
  lateShiftLabel?: string;
  lateApproved?: boolean;
  skipPayCut?: boolean;
  lateApprovedBy?: string;
}

export function MobileLatePunchApprovalSection({ roleLabel }: { roleLabel: "HR" | "ADMIN" }) {
  const [records, setRecords] = useState<LatePunchRow[]>([]);
  const [counts, setCounts] = useState({ all: 0, pending: 0, approved: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [days, setDays] = useState<1 | 7 | 30>(7);
  const [approvalFilter, setApprovalFilter] = useState<"ALL" | "PENDING" | "APPROVED">("ALL");
  const [search, setSearch] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const fetchLate = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetch(
        `${API_BASE_URL}/admin/attendance/late-approvals?days=${days}&approvalFilter=${approvalFilter}`
      );
      const data = await res.json();
      if (data?.success) {
        setRecords(Array.isArray(data.records) ? data.records : []);
        if (data.counts) setCounts(data.counts);
      }
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Failed to load late punches");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [days, approvalFilter]);

  useEffect(() => {
    fetchLate();
  }, [fetchLate]);

  const filtered = useMemo(() => {
    if (!search.trim()) return records;
    const q = search.trim().toLowerCase();
    return records.filter(
      (r) =>
        (r.staffName || "").toLowerCase().includes(q) ||
        (r.branch || "").toLowerCase().includes(q) ||
        (r.date || "").toLowerCase().includes(q)
    );
  }, [records, search]);

  const handleApprove = async (row: LatePunchRow, approve: boolean) => {
    setUpdatingId(row.id);
    try {
      const staff = await getActiveStaff();
      const res = await fetch(`${API_BASE_URL}/admin/attendance/late-approvals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: row.id,
          approve,
          approvedBy: staff?.name || roleLabel,
          reason: approve ? "Allowed regular time (Field Work / Approved)" : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        Alert.alert("Error", data?.error || "Failed to update");
        return;
      }
      showToast(
        approve ? `Allowed regular time for ${row.staffName} ✓` : `Reverted ${row.staffName}`,
        "success"
      );
      fetchLate();
    } catch {
      Alert.alert("Error", "Network error");
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.filterBox}>
        <View style={styles.row}>
          {(
            [
              { d: 7 as const, label: "Last 1 Week" },
              { d: 1 as const, label: "Today" },
              { d: 30 as const, label: "30 Days" },
            ]
          ).map((opt) => (
            <TouchableOpacity
              key={opt.d}
              onPress={() => setDays(opt.d)}
              style={[styles.chip, days === opt.d && styles.chipBlue]}
            >
              <Text style={[styles.chipText, days === opt.d && styles.chipTextActive]}>{opt.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.row}>
          <TouchableOpacity
            onPress={() => setApprovalFilter("ALL")}
            style={[styles.chip, approvalFilter === "ALL" && styles.chipDark]}
          >
            <Text style={[styles.chipText, approvalFilter === "ALL" && styles.chipTextActive]}>
              All ({counts.all})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setApprovalFilter("PENDING")}
            style={[styles.chip, approvalFilter === "PENDING" && styles.chipAmber]}
          >
            <Text style={[styles.chipText, approvalFilter === "PENDING" && styles.chipTextActive]}>
              Pending ({counts.pending})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setApprovalFilter("APPROVED")}
            style={[styles.chip, approvalFilter === "APPROVED" && styles.chipGreen]}
          >
            <Text style={[styles.chipText, approvalFilter === "APPROVED" && styles.chipTextActive]}>
              Allowed ({counts.approved})
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color="#94a3b8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search employee, branch, date..."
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
          contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 90 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchLate(true)} />}
        >
          {filtered.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="time-outline" size={28} color="#cbd5e1" />
              <Text style={styles.emptyText}>No late punch-ins in this window</Text>
            </View>
          ) : (
            filtered.map((r) => (
              <View key={r.id} style={styles.card}>
                <View style={styles.cardHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{r.staffName}</Text>
                    <Text style={styles.meta}>
                      {formatDateDDMMYYYYSlash(r.date)} • {r.branch}
                    </Text>
                  </View>
                  <View style={[styles.badge, r.lateApproved ? styles.badgeOk : styles.badgeLate]}>
                    <Text style={[styles.badgeText, r.lateApproved ? { color: "#15803d" } : { color: "#b91c1c" }]}>
                      {r.lateApproved ? "Pay Cut Skipped" : "Late"}
                    </Text>
                  </View>
                </View>

                <Text style={styles.lateDetail}>{r.lateShiftLabel || `${r.lateMinutes || 0}m late`}</Text>
                <Text style={styles.timeLine}>
                  Shift 1: {r.shift1PunchInTime || r.punchInTime || "-"} (Sched {r.shift1Start || r.reportTime || "09:00 AM"})
                </Text>
                {!!r.shift2PunchInTime && (
                  <Text style={styles.timeLine}>
                    Shift 2: {r.shift2PunchInTime} (Sched {r.shift2Start || "-"})
                  </Text>
                )}

                {r.lateApproved ? (
                  <View style={styles.approvedRow}>
                    <Text style={styles.approvedByText}>
                      ✓ Regular Time Allowed{r.lateApprovedBy ? ` by ${r.lateApprovedBy}` : ""}
                    </Text>
                    <TouchableOpacity
                      disabled={updatingId === r.id}
                      onPress={() => handleApprove(r, false)}
                      style={styles.revokeBtn}
                    >
                      <Text style={styles.revokeBtnText}>Revoke</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    disabled={updatingId === r.id}
                    onPress={() => handleApprove(r, true)}
                    style={styles.allowBtn}
                  >
                    {updatingId === r.id ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <>
                        <Ionicons name="shield-checkmark" size={15} color="#ffffff" />
                        <Text style={styles.allowBtnText}>Allow Regular Time (Skip Pay Cut)</Text>
                      </>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  filterBox: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    gap: 8,
  },
  row: { flexDirection: "row", gap: 6 },
  chip: { flex: 1, paddingVertical: 7, borderRadius: 8, backgroundColor: "#f1f5f9", alignItems: "center" },
  chipBlue: { backgroundColor: "#0284c7" },
  chipDark: { backgroundColor: "#0f172a" },
  chipAmber: { backgroundColor: "#d97706" },
  chipGreen: { backgroundColor: "#059669" },
  chipText: { fontSize: 11, fontWeight: "800", color: "#475569" },
  chipTextActive: { color: "#ffffff" },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  searchInput: { flex: 1, fontSize: 12.5, fontWeight: "700", color: "#0f172a", padding: 0 },
  centerBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyCard: {
    padding: 28,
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
    gap: 5,
  },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  name: { fontSize: 14.5, fontWeight: "900", color: "#0f172a" },
  meta: { fontSize: 11.5, fontWeight: "700", color: "#64748b", marginTop: 1 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 },
  badgeLate: { backgroundColor: "#fee2e2" },
  badgeOk: { backgroundColor: "#dcfce7" },
  badgeText: { fontSize: 10, fontWeight: "900" },
  lateDetail: { fontSize: 12, fontWeight: "800", color: "#b45309" },
  timeLine: { fontSize: 11.5, fontWeight: "600", color: "#475569" },
  allowBtn: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#059669",
    paddingVertical: 9,
    borderRadius: 10,
  },
  allowBtnText: { fontSize: 12, fontWeight: "800", color: "#ffffff" },
  approvedRow: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#f0fdf4",
    padding: 8,
    borderRadius: 9,
  },
  approvedByText: { fontSize: 11, fontWeight: "800", color: "#15803d", flex: 1 },
  revokeBtn: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 7,
  },
  revokeBtnText: { fontSize: 11, fontWeight: "800", color: "#475569" },
});
