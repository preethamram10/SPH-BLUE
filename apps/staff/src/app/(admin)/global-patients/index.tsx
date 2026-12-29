import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch } from "../../../services/auth";

interface GlobalPatientItem {
  id: string;
  mrn: string;
  name: string;
  phone: string;
  ageGender: string;
  registeredBranch: string;
  lastDoctor: string;
  totalVisits: number;
  lastVisitDate: string;
}

export default function MobileGlobalPatientsScreen() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedBranch, setSelectedBranch] = useState("All Branches");
  const [branches, setBranches] = useState<string[]>(["All Branches"]);
  const [patients, setPatients] = useState<GlobalPatientItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadPatients = useCallback(
    async (targetPage = 1, append = false, isRefresh = false) => {
      try {
        if (isRefresh) setRefreshing(true);
        else if (append) setLoadingMore(true);
        else setLoading(true);

        const qs = new URLSearchParams();
        qs.set("page", String(targetPage));
        qs.set("pageSize", "25");
        qs.set("sort", "newest");
        if (debouncedSearch) qs.set("search", debouncedSearch);
        if (selectedBranch && selectedBranch !== "All Branches") {
          qs.set("branch", selectedBranch);
        }

        const res = await apiFetch<any>(`/admin/global-patients?${qs.toString()}`);
        if (res?.success && Array.isArray(res.patients)) {
          setPatients((prev) => (append ? [...prev, ...res.patients] : res.patients));
          setTotalCount(Number(res.totalCount || 0));
          setTotalPages(Number(res.totalPages || 1));
          setPage(targetPage);
          if (Array.isArray(res.branches) && res.branches.length > 0) {
            setBranches(res.branches);
          }
        }
      } catch (err) {
        console.error("Global patients fetch error:", err);
      } finally {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [debouncedSearch, selectedBranch]
  );

  useEffect(() => {
    loadPatients(1, false, false);
  }, [loadPatients]);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom", "left", "right"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color="#0f172a" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Global Patients ({totalCount})</Text>
          <Text style={styles.headerSub}>Master Directory Across All Branches</Text>
        </View>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={16} color="#94a3b8" />
        <TextInput
          placeholder="Search patient, MRN or mobile..."
          value={search}
          onChangeText={setSearch}
          placeholderTextColor="#94a3b8"
          style={styles.input}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch("")}>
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
                onPress={() => {
                  setSelectedBranch(b);
                  setPage(1);
                }}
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
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadPatients(1, false, true)}
          />
        }
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#0284c7" />
            <Text style={styles.loadingText}>Loading patients...</Text>
          </View>
        ) : patients.length === 0 ? (
          <View style={styles.centerBox}>
            <Ionicons name="people-outline" size={36} color="#cbd5e1" />
            <Text style={styles.loadingText}>No patients found</Text>
          </View>
        ) : (
          <>
            {patients.map((p, idx) => (
              <TouchableOpacity
                key={`${p.mrn}-${p.id}-${idx}`}
                style={styles.card}
                activeOpacity={0.75}
                onPress={() =>
                  router.push({
                    pathname: "/(reception)/patient-history" as any,
                    params: {
                      id: p.mrn,
                      name: p.name,
                      phone: p.phone,
                      branch: p.registeredBranch,
                    },
                  })
                }
              >
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <Text style={styles.mrnTag}>{p.mrn}</Text>
                      <Text style={styles.name}>{p.name}</Text>
                    </View>
                    <Text style={styles.phoneText}>📞 {p.phone}</Text>
                  </View>
                  <Text style={styles.visitsBadge}>{p.totalVisits || 0} visits</Text>
                </View>

                <View style={styles.divider} />

                <View style={styles.infoRow}>
                  <Text style={styles.infoText}>{p.registeredBranch}</Text>
                  <Text style={styles.docText}>Dr: {p.lastDoctor || "N/A"}</Text>
                </View>
              </TouchableOpacity>
            ))}

            {page < totalPages && (
              <TouchableOpacity
                style={styles.loadMoreBtn}
                disabled={loadingMore}
                onPress={() => loadPatients(page + 1, true, false)}
              >
                {loadingMore ? (
                  <ActivityIndicator size="small" color="#0284c7" />
                ) : (
                  <Text style={styles.loadMoreText}>
                    Load More ({patients.length} of {totalCount})
                  </Text>
                )}
              </TouchableOpacity>
            )}
          </>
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  backBtn: { padding: 6, marginRight: 8 },
  headerTitle: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  headerSub: { fontSize: 11, color: "#64748b", fontWeight: "600" },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    marginHorizontal: 16,
    marginTop: 12,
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
  branchChipActive: {
    backgroundColor: "#0284c7",
    borderColor: "#0284c7",
  },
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
  mrnTag: { fontSize: 10, fontWeight: "800", color: "#0284c7", backgroundColor: "#e0f2fe", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  name: { fontSize: 13.5, fontWeight: "800", color: "#0f172a" },
  phoneText: { fontSize: 11, color: "#64748b", fontWeight: "600", marginTop: 4 },
  visitsBadge: { fontSize: 11, fontWeight: "800", color: "#0284c7" },
  divider: { height: 1, backgroundColor: "#f1f5f9", marginVertical: 8 },
  infoRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  infoText: { fontSize: 11, color: "#64748b", fontWeight: "600" },
  docText: { fontSize: 11, color: "#0f172a", fontWeight: "700" },
  loadMoreBtn: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 4,
  },
  loadMoreText: { fontSize: 12.5, fontWeight: "800", color: "#0284c7" },
});

