import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ScrollView,
  TextInput,
  Modal,
  LayoutAnimation,
  Platform,
  UIManager,
  BackHandler,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { getActiveBranch, apiFetch } from "../../../services/auth";
import { ReceptionBottomNav } from "../../../components/reception/ReceptionBottomNav";
import { saveActiveRoute, saveFilters, getFilters } from "../../../services/appSession";
import { PatientCard } from "../../../components/reception/PatientCard";
import { SourcePickerModal } from "../../../components/reception/SourcePickerModal";
import { PatientMenuAndMobileModal } from "../../../components/reception/ChangeMobileModal";
import {
  useReceptionPatients,
  usePatientSessionCounts,
} from "../../../hooks/useReceptionPatients";

const PAGE_SIZE = 25;

type SessionTab = "TODAY" | "YESTERDAY" | "ALL";

const COLORS = {
  primary: "#0284c7",
  primaryDark: "#0369a1",
  success: "#16a34a",
  warning: "#d97706",
  white: "#ffffff",
  textDark: "#0f172a",
  textMuted: "#64748b",
  border: "#e2e8f0",
  bg: "#f8fafc",
  cardBg: "#ffffff",
};

export default function ReceptionAllPatientsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  // Search & Session Tab State
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [session, setSession] = useState<SessionTab>("TODAY");
  const [currentPage, setCurrentPage] = useState(1);
  const [activeBranch, setActiveBranch] = useState<any>(null);
  const [branches, setBranches] = useState<string[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "az">("newest");
  const [showSearch, setShowSearch] = useState(false);
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [sourceTargetPatient, setSourceTargetPatient] = useState<any>(null);
  const [menuPatient, setMenuPatient] = useState<any>(null);
  const [mobileTargetPatient, setMobileTargetPatient] = useState<any>(null);

  // Debounce search input by 300ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Load branch & saved filters on mount
  useEffect(() => {
    saveActiveRoute("/(reception)/all-patients");
    getFilters<any>("all_patients").then((f) => {
      if (f) {
        if (f.search !== undefined) {
          setSearch(f.search);
          setDebouncedSearch(f.search);
        }
        if (f.session) setSession(f.session);
      }
    });

    getActiveBranch().then((b) => {
      if (b) {
        setActiveBranch(b);
        const bName = b?.name || b?.branch || "";
        if (bName) setSelectedBranch(bName);
      }
    });

    apiFetch<any>("/branches")
      .then((res) => {
        const list = Array.isArray(res?.branches) ? res.branches : Array.isArray(res) ? res : [];
        const names = list.map((b: any) => b.name || b).filter(Boolean);
        setBranches(names);
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    saveFilters("all_patients", { search, session });
  }, [search, session]);

  const branchName = activeBranch?.name || activeBranch?.branch || "";
  const activeBranchFilter = selectedBranch || branchName || "ALL";

  // 1. Ultra-fast session counts summary (< 5ms on backend)
  const {
    data: sessionCounts,
    isLoading: isLoadingCounts,
    refetch: refetchCounts,
  } = usePatientSessionCounts(activeBranchFilter, true);

  // 2. High-performance cached patients query (per [branch, session, page, search])
  const {
    data: patientsData,
    isLoading: isLoadingPatients,
    isFetching: isFetchingPatients,
    refetch: refetchPatients,
  } = useReceptionPatients({
    branch: activeBranchFilter,
    session,
    page: currentPage,
    pageSize: PAGE_SIZE,
    search: debouncedSearch,
    strictBranch: true,
    sortBy,
  });

  const toggleSearchBar = useCallback(() => {
    if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setShowSearch((prev) => {
      if (prev && search) {
        setSearch("");
        setDebouncedSearch("");
        setCurrentPage(1);
      }
      return !prev;
    });
  }, [search]);

  const patients = patientsData?.patients || [];
  const totalCount = patientsData?.totalCount || 0;
  const totalPages = patientsData?.totalPages || 1;

  // Refresh handler
  const handleRefresh = useCallback(async () => {
    await Promise.all([refetchPatients(), refetchCounts()]);
  }, [refetchPatients, refetchCounts]);

  // Tab change
  const handleTabChange = useCallback((tab: SessionTab) => {
    setSession(tab);
    setCurrentPage(1);
  }, []);

  const handlePrevPage = useCallback(() => {
    setCurrentPage((p) => Math.max(1, p - 1));
  }, []);

  const handleNextPage = useCallback(() => {
    setCurrentPage((p) => Math.min(totalPages, p + 1));
  }, [totalPages]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.navigate("/(reception)" as any);
  }, [router]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      handleBack();
      return true;
    });
    return () => sub.remove();
  }, [handleBack]);

  const handleHistoryRx = useCallback(
    (patient: any) => {
      const regId = patient.regId || patient.registrationId || "";
      const name = encodeURIComponent(patient.name || patient.patientName || "");
      const phone = encodeURIComponent((patient.phone || "").replace(/\D/g, "").slice(-10));
      const branch = encodeURIComponent(patient.branch || branchName || "");
      router.push(`/(reception)/patient-history?id=${regId}&name=${name}&phone=${phone}&branch=${branch}` as any);
    },
    [branchName, router]
  );

  const renderItem = useCallback(
    ({ item }: { item: any }) => (
      <PatientCard
        item={item}
        branchName={branchName}
        onHistoryRx={handleHistoryRx}
        onChangeSource={(p) => setSourceTargetPatient(p)}
        onMorePress={(p) => setMenuPatient(p)}
      />
    ),
    [branchName, handleHistoryRx]
  );

  const keyExtractor = useCallback(
    (item: any, idx: number) => item.regId || item.registrationId || String(idx),
    []
  );

  const renderEmptyState = useCallback(
    () => (
      <View style={styles.emptyContainer}>
        <Ionicons name="people-outline" size={44} color="#cbd5e1" />
        <Text style={styles.emptyTitle}>No Patients Found</Text>
        <Text style={styles.emptySubtext}>
          {debouncedSearch.trim()
            ? `No patients match "${debouncedSearch}".`
            : session === "TODAY"
              ? "No patients registered today."
              : session === "YESTERDAY"
                ? "No patients registered yesterday."
                : "No patients registered for this branch yet."}
        </Text>
      </View>
    ),
    [debouncedSearch, session]
  );

  const renderFooter = useCallback(() => {
    if (totalPages <= 1) return null;
    return (
      <View style={styles.pagination}>
        <TouchableOpacity
          style={[styles.pageBtn, currentPage <= 1 && styles.pageBtnDisabled]}
          onPress={handlePrevPage}
          disabled={currentPage <= 1}
          activeOpacity={0.7}
        >
          <Ionicons name="chevron-back" size={16} color={currentPage <= 1 ? "#94a3b8" : COLORS.primary} />
          <Text style={[styles.pageBtnText, currentPage <= 1 && { color: "#94a3b8" }]}>Prev</Text>
        </TouchableOpacity>
        <Text style={styles.pageInfo}>
          Page {currentPage} of {totalPages}{"  "}
          <Text style={{ color: COLORS.textMuted, fontSize: 11 }}>({totalCount} total)</Text>
        </Text>
        <TouchableOpacity
          style={[styles.pageBtn, currentPage >= totalPages && styles.pageBtnDisabled]}
          onPress={handleNextPage}
          disabled={currentPage >= totalPages}
          activeOpacity={0.7}
        >
          <Text style={[styles.pageBtnText, currentPage >= totalPages && { color: "#94a3b8" }]}>Next</Text>
          <Ionicons name="chevron-forward" size={16} color={currentPage >= totalPages ? "#94a3b8" : COLORS.primary} />
        </TouchableOpacity>
      </View>
    );
  }, [totalPages, currentPage, totalCount, handlePrevPage, handleNextPage]);

  // Loading state (only shown on the first uncached load, never when cached)
  const isInitialLoading = isLoadingPatients && patients.length === 0;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={handleBack} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={22} color={COLORS.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>All Patients Directory</Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {activeBranchFilter === "ALL" ? "All Branches" : activeBranchFilter}
          </Text>
        </View>
        <TouchableOpacity
          onPress={toggleSearchBar}
          activeOpacity={0.7}
          style={[styles.iconBtn, showSearch && styles.iconBtnActive]}
        >
          <Ionicons name={showSearch ? "close" : "search"} size={19} color={showSearch ? COLORS.white : COLORS.primary} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setShowFilterModal(true)}
          activeOpacity={0.7}
          style={[styles.iconBtn, (sortBy !== "newest" || activeBranchFilter !== branchName) && styles.iconBtnActive]}
        >
          <Ionicons
            name="funnel-outline"
            size={19}
            color={sortBy !== "newest" || activeBranchFilter !== branchName ? COLORS.white : COLORS.primary}
          />
        </TouchableOpacity>
      </View>

      {/* Smoothly Toggled Search Bar */}
      {(showSearch || search.length > 0) && (
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={18} color={COLORS.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by Patient Name, Phone (+91), or ID..."
            placeholderTextColor={COLORS.textMuted}
            value={search}
            onChangeText={setSearch}
            autoFocus={showSearch}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Session Tabs with fast counts */}
      <View style={styles.tabsRow}>
        {(["TODAY", "YESTERDAY", "ALL"] as SessionTab[]).map((tab) => {
          let countVal: number | undefined = undefined;
          if (sessionCounts && typeof sessionCounts[tab] === "number") {
            countVal = sessionCounts[tab];
          } else if (session === tab && typeof patientsData?.totalCount === "number") {
            countVal = patientsData.totalCount;
          }

          const countDisplay = countVal !== undefined ? countVal : "–";
          const label =
            tab === "ALL"
              ? `All Patients (${countDisplay})`
              : `${tab === "TODAY" ? "Today" : "Yesterday"} (${countDisplay})`;
          const isActive = session === tab;
          return (
            <TouchableOpacity
              key={tab}
              style={[styles.tabBtn, isActive && styles.tabBtnActive]}
              onPress={() => handleTabChange(tab)}
              activeOpacity={0.7}
            >
              <Text style={[styles.tabBtnText, isActive && styles.tabBtnTextActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Patient List */}
      {isInitialLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading patients...</Text>
        </View>
      ) : (
        <FlatList
          data={patients}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          ListEmptyComponent={renderEmptyState}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={true}
          refreshControl={
            <RefreshControl
              refreshing={isFetchingPatients && !isInitialLoading}
              onRefresh={handleRefresh}
              colors={[COLORS.primary]}
            />
          }
          ListFooterComponent={renderFooter}
        />
      )}

      {/* Fixed Bottom Navigation Bar */}
      <ReceptionBottomNav activeTab="patient-list" />

      <SourcePickerModal
        visible={sourceTargetPatient !== null}
        patientName={sourceTargetPatient?.name || sourceTargetPatient?.patientName || "Patient"}
        regId={sourceTargetPatient?.regId || sourceTargetPatient?.registrationId || ""}
        phone={sourceTargetPatient?.phone || sourceTargetPatient?.phoneNumber || ""}
        currentSource={sourceTargetPatient?.source || sourceTargetPatient?.marketingSource || "Walk-in"}
        onClose={() => setSourceTargetPatient(null)}
        onSuccess={() => {
          refetchPatients();
        }}
      />

      <PatientMenuAndMobileModal
        menuVisible={menuPatient !== null}
        mobileModalVisible={mobileTargetPatient !== null}
        regId={
          mobileTargetPatient?.regId ||
          mobileTargetPatient?.registrationId ||
          menuPatient?.regId ||
          menuPatient?.registrationId ||
          ""
        }
        patientName={
          mobileTargetPatient?.name ||
          mobileTargetPatient?.patientName ||
          menuPatient?.name ||
          menuPatient?.patientName ||
          "Patient"
        }
        currentPhone={
          mobileTargetPatient?.phone ||
          mobileTargetPatient?.phoneNumber ||
          menuPatient?.phone ||
          menuPatient?.phoneNumber ||
          ""
        }
        onCloseMenu={() => setMenuPatient(null)}
        onOpenMobileModal={() => {
          setMobileTargetPatient(menuPatient);
        }}
        onCloseMobileModal={() => setMobileTargetPatient(null)}
        onSuccess={() => {
          refetchPatients();
        }}
      />

      {/* Centered Filter & Sort Popup Modal */}
      <Modal
        visible={showFilterModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowFilterModal(false)}
      >
        <TouchableOpacity
          style={styles.filterOverlay}
          activeOpacity={1}
          onPress={() => setShowFilterModal(false)}
        >
          <TouchableOpacity activeOpacity={1} style={styles.filterPopupCard} onPress={() => { }}>
            <View style={styles.filterHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={styles.filterHeaderIcon}>
                  <Ionicons name="funnel" size={15} color={COLORS.primary} />
                </View>
                <Text style={styles.filterTitle}>Filter &amp; Sort Patients</Text>
              </View>
              <TouchableOpacity onPress={() => setShowFilterModal(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close" size={21} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>

            <View style={styles.filterSectionHeader}>
              <Ionicons name="swap-vertical-outline" size={14} color={COLORS.primary} />
              <Text style={styles.filterSectionLabel}>SORT BY</Text>
            </View>
            <View style={styles.filterOptionsRow}>
              {[
                { key: "newest" as const, label: "New to Old" },
                { key: "oldest" as const, label: "Old to New" },
                { key: "az" as const, label: "A to Z" },
              ].map((opt) => {
                const active = sortBy === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                    onPress={() => {
                      setSortBy(opt.key);
                      setCurrentPage(1);
                    }}
                    activeOpacity={0.7}
                  >
                    {active && <Ionicons name="checkmark-circle" size={14} color={COLORS.white} style={{ marginRight: 4 }} />}
                    <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={[styles.filterSectionHeader, { marginTop: 16 }]}>
              <Ionicons name="business-outline" size={14} color={COLORS.primary} />
              <Text style={styles.filterSectionLabel}>FILTER BY BRANCH</Text>
            </View>
            <ScrollView style={{ maxHeight: 190 }} showsVerticalScrollIndicator={false}>
              <View style={styles.filterOptionsRow}>
                {[
                  "ALL",
                  ...branches,
                  ...(selectedBranch && selectedBranch !== "ALL" && !branches.includes(selectedBranch)
                    ? [selectedBranch]
                    : []),
                ].map((b) => {
                  const active = activeBranchFilter === b;
                  return (
                    <TouchableOpacity
                      key={b}
                      style={[styles.filterChip, active && styles.filterChipActive]}
                      onPress={() => {
                        setSelectedBranch(b);
                        setCurrentPage(1);
                      }}
                      activeOpacity={0.7}
                    >
                      {active && <Ionicons name="checkmark-circle" size={14} color={COLORS.white} style={{ marginRight: 4 }} />}
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                        {b === "ALL" ? "All Branches" : b}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            <View style={styles.filterFooter}>
              <TouchableOpacity
                style={styles.filterResetBtn}
                onPress={() => {
                  setSortBy("newest");
                  setSelectedBranch(branchName || "ALL");
                  setCurrentPage(1);
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.filterResetText}>Reset</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.filterApplyBtn}
                onPress={() => setShowFilterModal(false)}
                activeOpacity={0.7}
              >
                <Text style={styles.filterApplyText}>Apply</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.white },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.white,
    gap: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#f0f6fc",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 17, fontWeight: "800", color: COLORS.textDark },
  headerSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 1 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#f0f6fc",
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtnActive: {
    backgroundColor: COLORS.primary,
  },
  filterOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.5)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 18,
  },
  filterPopupCard: {
    width: "100%",
    maxWidth: 400,
    backgroundColor: COLORS.white,
    borderRadius: 18,
    padding: 18,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 10,
  },
  filterHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    marginBottom: 14,
  },
  filterHeaderIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "#e0f2fe",
    alignItems: "center",
    justifyContent: "center",
  },
  filterTitle: { fontSize: 15, fontWeight: "800", color: COLORS.textDark },
  filterSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  filterSectionLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.textMuted,
    letterSpacing: 0.6,
  },
  filterOptionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: "#f8fafc",
  },
  filterChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  filterChipText: { fontSize: 12, fontWeight: "700", color: COLORS.textDark },
  filterChipTextActive: { color: COLORS.white },
  filterFooter: {
    flexDirection: "row",
    gap: 10,
    marginTop: 20,
  },
  filterResetBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
  },
  filterResetText: { fontSize: 13, fontWeight: "700", color: COLORS.textMuted },
  filterApplyBtn: {
    flex: 2,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: "center",
  },
  filterApplyText: { fontSize: 13, fontWeight: "800", color: COLORS.white },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f1f5f9",
    borderRadius: 12,
    marginHorizontal: 14,
    marginTop: 10,
    paddingHorizontal: 12,
    height: 42,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 13, color: COLORS.textDark },
  tabsRow: {
    flexDirection: "row",
    paddingHorizontal: 14,
    marginTop: 10,
    gap: 8,
    flexWrap: "wrap",
  },
  tabBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  tabBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  tabBtnText: { fontSize: 12, fontWeight: "700", color: COLORS.textMuted },
  tabBtnTextActive: { color: COLORS.white },
  loadingContainer: { flex: 1, alignItems: "center", justifyContent: "center", padding: 40 },
  loadingText: { marginTop: 10, fontSize: 12, color: COLORS.textMuted },
  listContent: { padding: 14, paddingBottom: 85 },
  emptyContainer: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 32,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 20,
  },
  emptyTitle: { fontSize: 15, fontWeight: "700", color: "#334155", marginTop: 12 },
  emptySubtext: { fontSize: 12, color: "#94a3b8", textAlign: "center", marginTop: 4, maxWidth: 240 },
  pagination: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
    paddingVertical: 16,
  },
  pageBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  pageBtnDisabled: { backgroundColor: "#f8fafc", borderColor: "#e2e8f0" },
  pageBtnText: { fontSize: 13, fontWeight: "700", color: COLORS.primary },
  pageInfo: { fontSize: 13, fontWeight: "700", color: COLORS.textDark },
});
