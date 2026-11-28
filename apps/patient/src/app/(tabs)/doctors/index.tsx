import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  LayoutAnimation,
  Platform,
  UIManager,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { patientFetch } from "../../../services/auth";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface BranchDayTiming {
  day: string;
  slots: string[];
}

interface DoctorBranchSchedule {
  branchName: string;
  availableDays: BranchDayTiming[];
}

interface DoctorItem {
  id: string;
  name: string;
  qualification: string;
  specialty: string;
  experience: string;
  photoUrl?: string;
  hasActiveSchedule: boolean;
  branchSchedules: DoctorBranchSchedule[];
}

const DAY_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function getInitials(name: string): string {
  const clean = name.replace(/^dr\.?\s*/i, "").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "DR";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function formatDayRange(days: string[]): string {
  if (days.length === 0) return "";
  if (days.length === 1) return days[0];
  const sorted = [...days].sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b));
  const ranges: string[] = [];
  let start = sorted[0];
  let prevIdx = DAY_ORDER.indexOf(sorted[0]);

  for (let i = 1; i < sorted.length; i++) {
    const curIdx = DAY_ORDER.indexOf(sorted[i]);
    if (curIdx === prevIdx + 1) {
      prevIdx = curIdx;
    } else {
      const end = DAY_ORDER[prevIdx];
      ranges.push(start === end ? start : `${start} - ${end}`);
      start = sorted[i];
      prevIdx = curIdx;
    }
  }
  const end = DAY_ORDER[prevIdx];
  ranges.push(start === end ? start : `${start} - ${end}`);
  return ranges.join(", ");
}

function groupDaysBySlots(
  availableDays: BranchDayTiming[]
): { dayRange: string; slots: string[] }[] {
  const groups = new Map<string, { days: string[]; slots: string[] }>();
  for (const d of availableDays) {
    if (!d.slots || d.slots.length === 0) continue;
    const timeKey = d.slots.join(" | ");
    const existing = groups.get(timeKey);
    if (existing) {
      existing.days.push(d.day);
    } else {
      groups.set(timeKey, { days: [d.day], slots: d.slots });
    }
  }
  return Array.from(groups.values()).map((g) => ({
    dayRange: formatDayRange(g.days),
    slots: g.slots,
  }));
}

export default function DoctorsScreen() {
  const router = useRouter();
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const loadDoctors = async () => {
    try {
      const res = await patientFetch<any>("/patient-app/doctors");
      if (res.success && Array.isArray(res.doctors)) {
        setDoctors(res.doctors);
      }
    } catch {
      // Keep existing list on transient error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDoctors();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadDoctors();
    setRefreshing(false);
  };

  const toggleTimings = (id: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredDoctors = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return doctors;
    return doctors.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.specialty.toLowerCase().includes(q) ||
        d.qualification.toLowerCase().includes(q) ||
        d.branchSchedules.some((b) => b.branchName.toLowerCase().includes(q))
    );
  }, [doctors, search]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#268ec8"]} />
        }
      >
        {/* Airy Header */}
        <View style={styles.header}>
          <View style={styles.headerTextCol}>
            <Text style={styles.heading}>Doctors</Text>
            <Text style={styles.sub}>Find the right specialist for your health needs</Text>
          </View>
          <View style={styles.headerBadge}>
            <View style={styles.headerBadgeDot} />
            <Text style={styles.headerBadgeText}>
              {filteredDoctors.length} {filteredDoctors.length === 1 ? "Doctor" : "Doctors"}
            </Text>
          </View>
        </View>

        {/* Clean Floating Search Bar */}
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={19} color="#94a3b8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search doctors, specialties..."
            placeholderTextColor="#94a3b8"
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color="#94a3b8" />
            </TouchableOpacity>
          )}
        </View>

        {/* Doctor List */}
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#268ec8" />
            <Text style={styles.loadingText}>Loading doctors...</Text>
          </View>
        ) : filteredDoctors.length === 0 ? (
          <View style={styles.emptyCard}>
            <MaterialCommunityIcons name="stethoscope" size={34} color="#94a3b8" />
            <Text style={styles.emptyTitle}>No doctors found</Text>
            <Text style={styles.emptySub}>Try searching with a different name or specialty.</Text>
          </View>
        ) : (
          <View style={styles.listGap}>
            {filteredDoctors.map((doc) => {
              const isExpanded = !!expandedIds[doc.id];
              const activeBranches = doc.branchSchedules.filter(
                (b) => b.availableDays.length > 0
              );

              return (
                <View key={doc.id} style={styles.card}>
                  {/* Profile Row */}
                  <View style={styles.cardTopRow}>
                    <View style={styles.avatarBox}>
                      {doc.photoUrl ? (
                        <Image
                          source={{ uri: doc.photoUrl }}
                          style={styles.avatarImage}
                          resizeMode="cover"
                        />
                      ) : (
                        <MaterialCommunityIcons name="doctor" size={25} color="#65a30d" />
                      )}
                      <View
                        style={[
                          styles.onlineDot,
                          { backgroundColor: doc.hasActiveSchedule ? "#16a34a" : "#cbd5e1" },
                        ]}
                      />
                    </View>

                    <View style={styles.infoCol}>
                      <View style={styles.nameRow}>
                        <Text style={styles.docName} numberOfLines={1}>
                          {doc.name}
                        </Text>
                        <Ionicons name="checkmark-circle" size={17} color="#268ec8" />
                      </View>

                      <Text style={styles.qualification} numberOfLines={1}>
                        {doc.qualification} • {doc.experience}
                      </Text>

                      <View style={styles.specScheduleRow}>
                        <Text style={styles.specialty} numberOfLines={1}>
                          {doc.specialty}
                        </Text>
                        {doc.hasActiveSchedule && (
                          <View style={styles.activeBadge}>
                            <Text style={styles.activeBadgeText}>Active</Text>
                          </View>
                        )}
                      </View>
                    </View>
                  </View>

                  {/* Side-by-Side Action Buttons */}
                  <View style={styles.actionsRow}>
                    <TouchableOpacity
                      style={[
                        styles.timingsBtn,
                        isExpanded && styles.timingsBtnActive,
                      ]}
                      activeOpacity={0.82}
                      onPress={() => toggleTimings(doc.id)}
                    >
                      <Ionicons
                        name="time-outline"
                        size={13}
                        color={isExpanded ? "#ffffff" : "#65a30d"}
                      />
                      <Text
                        style={[
                          styles.timingsBtnText,
                          isExpanded && styles.timingsBtnTextActive,
                        ]}
                      >
                        {isExpanded ? "Hide Timings" : "View Timings"}
                      </Text>
                      <Ionicons
                        name={isExpanded ? "chevron-up" : "chevron-down"}
                        size={13}
                        color={isExpanded ? "#ffffff" : "#65a30d"}
                      />
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.bookBtn}
                      activeOpacity={0.85}
                      onPress={() =>
                        router.push({
                          pathname: "/(tabs)/book-appointment",
                          params: { doctorId: doc.id, doctorName: doc.name },
                        } as any)
                      }
                    >
                      <Ionicons name="calendar-outline" size={13} color="#ffffff" />
                      <Text style={styles.bookBtnText} numberOfLines={1}>
                        Book Appointment
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* Clean Airy Timings List */}
                  {isExpanded && (
                    <View style={styles.timingsWrap}>
                      {activeBranches.length > 0 ? (
                        activeBranches.map((bs, bIdx) => {
                          const grouped = groupDaysBySlots(bs.availableDays);
                          const shortBranch = bs.branchName.replace(/\s*branch$/i, "");
                          return (
                            <View
                              key={bs.branchName}
                              style={[
                                styles.branchBlock,
                                bIdx > 0 && styles.branchBlockBorder,
                              ]}
                            >
                              <Text style={styles.branchTitle}>{shortBranch}</Text>
                              {grouped.map((g, idx) => (
                                <View key={idx} style={styles.timingRow}>
                                  <Text style={styles.dayText}>{g.dayRange}</Text>
                                  <View style={styles.slotsCol}>
                                    {g.slots.map((slot, sIdx) => (
                                      <Text key={sIdx} style={styles.slotText}>
                                        {slot}
                                      </Text>
                                    ))}
                                  </View>
                                </View>
                              ))}
                            </View>
                          );
                        })
                      ) : (
                        <View style={styles.branchBlock}>
                          <Text style={styles.branchTitle}>Clinic</Text>
                          <View style={styles.timingRow}>
                            <Text style={styles.dayText}>Mon - Sat</Text>
                            <View style={styles.slotsCol}>
                              <Text style={styles.slotText}>10:00 AM to 01:00 PM</Text>
                              <Text style={styles.slotText}>04:30 PM to 08:30 PM</Text>
                            </View>
                          </View>
                        </View>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f8fafc" },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 32,
    gap: 18,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  headerTextCol: {
    flex: 1,
    gap: 3,
  },
  headerBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#f7fee7",
    borderWidth: 1,
    borderColor: "#d9f99d",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  headerBadgeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#65a30d",
  },
  headerBadgeText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#3f6212",
  },
  heading: {
    fontSize: 26,
    fontWeight: "800",
    color: "#1e293b",
    letterSpacing: -0.4,
  },
  sub: {
    fontSize: 13.5,
    color: "#64748b",
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderRadius: 16,
    paddingHorizontal: 16,
    height: 48,
    gap: 10,
    borderWidth: 1,
    borderColor: "#eef2f6",
    shadowColor: "#0f172a",
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 10,
    elevation: 2,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: "#1e293b",
  },
  centerBox: {
    paddingVertical: 56,
    alignItems: "center",
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: "#64748b",
    fontWeight: "600",
  },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 32,
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#eef2f6",
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#1e293b",
  },
  emptySub: {
    fontSize: 13,
    color: "#64748b",
    textAlign: "center",
  },
  listGap: {
    gap: 10,
  },
  card: {
    width: "100%",
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 13,
    gap: 10,
    borderWidth: 1,
    borderColor: "#eef2f6",
    shadowColor: "#0f172a",
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8,
    elevation: 1,
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatarBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "#f7fee7",
    borderWidth: 1,
    borderColor: "#ecfccb",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
    overflow: "hidden",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 14,
  },
  avatarInitials: {
    fontSize: 16,
    fontWeight: "800",
    color: "#475569",
  },
  onlineDot: {
    position: "absolute",
    top: 3,
    right: 3,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: "#ffffff",
  },
  infoCol: {
    flex: 1,
    gap: 2,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  docName: {
    fontSize: 15,
    fontWeight: "800",
    color: "#1e293b",
    flexShrink: 1,
  },
  qualification: {
    fontSize: 11.5,
    color: "#64748b",
    fontWeight: "500",
  },
  specScheduleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  specialty: {
    fontSize: 12,
    color: "#7ea831",
    fontWeight: "700",
    flexShrink: 1,
  },
  activeBadge: {
    backgroundColor: "#f0fdf4",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  activeBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#16a34a",
  },
  actionsRow: {
    flexDirection: "row",
    gap: 8,
  },
  timingsBtn: {
    flex: 1,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#f7fee7",
    borderWidth: 1,
    borderColor: "#d9f99d",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 6,
  },
  timingsBtnActive: {
    backgroundColor: "#65a30d",
    borderColor: "#65a30d",
  },
  timingsBtnText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#3f6212",
  },
  timingsBtnTextActive: {
    color: "#ffffff",
  },
  bookBtn: {
    flex: 1.15,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#8ab82d",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 8,
  },
  bookBtnText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#ffffff",
  },
  timingsWrap: {
    backgroundColor: "#f8fafc",
    borderRadius: 11,
    padding: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: "#eef2f6",
  },
  branchBlock: {
    gap: 4,
  },
  branchBlockBorder: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
  },
  branchTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: "#1e293b",
  },
  timingRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  dayText: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "#475569",
  },
  slotsCol: {
    alignItems: "flex-end",
    gap: 2,
    flex: 1,
  },
  slotText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#65a30d",
    textAlign: "right",
  },
});
