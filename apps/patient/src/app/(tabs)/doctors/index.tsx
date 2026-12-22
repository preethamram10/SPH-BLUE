import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { patientFetch } from "../../../services/auth";
import { API_BASE_URL } from "../../../config/api";

const SERVER_ORIGIN = API_BASE_URL.replace(/\/api$/, "");

function resolveMediaUri(url?: string): string {
  if (!url) return "";
  return url.startsWith("http") ? url : `${SERVER_ORIGIN}${url}`;
}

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
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadDoctors = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await patientFetch<any>("/patient-app/doctors");
      if (res.success && Array.isArray(res.doctors)) {
        setDoctors(res.doctors);
      } else {
        setLoadError(res?.error || "Unable to load doctors");
      }
    } catch (err: any) {
      setLoadError(err?.message || "Cannot reach server");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadDoctors();
    }, [loadDoctors])
  );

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
        {/* Clean Header matching reference */}
        <View style={styles.header}>
          <View style={styles.headerTextCol}>
            <Text style={styles.heading}>Doctors</Text>
            <Text style={styles.sub}>Spiritual Homeopathy Clinic</Text>
          </View>
          <Text style={styles.headerCountText}>
            {filteredDoctors.length} {filteredDoctors.length === 1 ? "Specialist" : "Specialists"}
          </Text>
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
            <Text style={styles.emptyTitle}>
              {loadError ? "Connection Issue" : "No doctors found"}
            </Text>
            <Text style={styles.emptySub}>
              {loadError
                ? `${loadError} (${API_BASE_URL})`
                : "Try searching with a different name or specialty."}
            </Text>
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
                          source={{ uri: resolveMediaUri(doc.photoUrl) }}
                          style={styles.avatarImage}
                          resizeMode="cover"
                        />
                      ) : (
                        <Ionicons name="person" size={24} color="#0284c7" />
                      )}
                    </View>

                    <View style={styles.infoCol}>
                      <Text style={styles.docName} numberOfLines={2}>
                        {doc.name}
                      </Text>
                      <Text style={styles.specialty} numberOfLines={1}>
                        {doc.specialty || "Homeopathic Specialist"}
                      </Text>
                      {Boolean(doc.qualification || doc.experience) && (
                        <Text style={styles.qualification} numberOfLines={1}>
                          {[doc.qualification, doc.experience].filter(Boolean).join(" • ")}
                        </Text>
                      )}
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
                      <Text
                        style={[
                          styles.timingsBtnText,
                          isExpanded && styles.timingsBtnTextActive,
                        ]}
                      >
                        {isExpanded ? "Hide Timings" : "View Timings"}
                      </Text>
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
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 24,
    gap: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  headerTextCol: {
    flex: 1,
    gap: 1,
  },
  headerCountText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#3f6212",
    marginTop: 4,
  },
  heading: {
    fontSize: 22,
    fontWeight: "800",
    color: "#0f172a",
    letterSpacing: -0.3,
  },
  sub: {
    fontSize: 12,
    fontWeight: "600",
    color: "#268ec8",
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 40,
    gap: 8,
    borderWidth: 1,
    borderColor: "#eef2f6",
    shadowColor: "#0f172a",
    shadowOpacity: 0.03,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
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
    borderRadius: 14,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: "rgba(0, 0, 0, 0.15)",
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  avatarBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#e0f2fe",
    borderWidth: 1,
    borderColor: "#bae6fd",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 24,
  },
  avatarInitials: {
    fontSize: 15,
    fontWeight: "800",
    color: "#0284c7",
  },
  infoCol: {
    flex: 1,
    gap: 2,
  },
  docName: {
    fontSize: 14.5,
    fontWeight: "800",
    color: "#0f172a",
  },
  qualification: {
    fontSize: 11,
    color: "#64748b",
    fontWeight: "500",
  },
  specialty: {
    fontSize: 12,
    color: "#268ec8",
    fontWeight: "600",
  },
  actionsRow: {
    flexDirection: "row",
    gap: 8,
  },
  timingsBtn: {
    flex: 1,
    height: 35,
    borderRadius: 10,
    backgroundColor: "#268ec8",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  timingsBtnActive: {
    backgroundColor: "#0369a1",
  },
  timingsBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#ffffff",
  },
  timingsBtnTextActive: {
    color: "#ffffff",
  },
  bookBtn: {
    flex: 1,
    height: 35,
    borderRadius: 10,
    backgroundColor: "#8ab82d",
    borderWidth: 1,
    borderColor: "#7ea831",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  bookBtnText: {
    fontSize: 12,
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
