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
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch } from "../../services/auth";

interface MobileHolidaysSectionProps {
  roleLabel?: "ADMIN" | "HR";
}

function formatDDMMYYYY(ymd?: string): string {
  const s = String(ymd || "").trim().slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
}

function getTodayISTYMD(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export const MobileHolidaysSection: React.FC<MobileHolidaysSectionProps> = ({
  roleLabel = "ADMIN",
}) => {
  const [scope, setScope] = useState<"BRANCH" | "STAFF">("BRANCH");
  const [branches, setBranches] = useState<string[]>([
    "All Branches",
    "KPHB Branch",
    "Nallagandla Branch",
    "Chandanagar Branch",
    "Dilshuknagar Branch",
  ]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [selectedBranch, setSelectedBranch] = useState("KPHB Branch");
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [dateInput, setDateInput] = useState(formatDDMMYYYY(getTodayISTYMD()));
  const [reason, setReason] = useState("");
  const [dateHolidays, setDateHolidays] = useState<Record<string, any>>({});
  const [weeklyHolidays, setWeeklyHolidays] = useState<Record<string, number[]>>({});
  const [draftWeeklyHolidays, setDraftWeeklyHolidays] = useState<Record<string, number[]>>({});
  const [staffHolidays, setStaffHolidays] = useState<Record<string, any>>({});
  const [savingBranchKey, setSavingBranchKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const FULL_WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const [hData, bData, eData] = await Promise.all([
        apiFetch<any>("/admin/branch-holidays").catch(() => null),
        apiFetch<any>("/branches").catch(() => null),
        apiFetch<any>("/admin/employees").catch(() => null),
      ]);
      if (hData?.success && hData.config) {
        setDateHolidays(hData.config.dateHolidays || {});
        const loadedWeekly = hData.config.weeklyHolidays || {};
        setWeeklyHolidays(loadedWeekly);
        setDraftWeeklyHolidays(loadedWeekly);
        setStaffHolidays(hData.config.staffHolidays || {});
      }
      const bList = Array.isArray(bData?.data) ? bData.data : Array.isArray(bData?.branches) ? bData.branches : [];
      if (bList.length > 0) {
        const names = bList.map((b: any) => (typeof b === "string" ? b.trim() : b?.name?.trim())).filter(Boolean);
        if (names.length > 0) {
          setBranches(["All Branches", ...Array.from(new Set<string>(names))]);
        }
      }
      if (eData?.success && Array.isArray(eData.employees)) {
        setEmployees(eData.employees);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleToggleDraftWeekday = (branchName: string, dayIdx: number) => {
    const key = branchName.trim().toLowerCase();
    setDraftWeeklyHolidays((prev) => {
      const currentDays = Array.isArray(prev[key]) ? prev[key] : [];
      const nextDays = currentDays.includes(dayIdx)
        ? currentDays.filter((d) => d !== dayIdx)
        : [...currentDays, dayIdx].sort();
      return { ...prev, [key]: nextDays };
    });
  };

  const handleSaveBranchWeekly = async (branchName: string) => {
    const key = branchName.trim().toLowerCase();
    const nextDays = Array.isArray(draftWeeklyHolidays[key]) ? draftWeeklyHolidays[key] : [];
    setSavingBranchKey(key);
    try {
      const res = await apiFetch<any>("/admin/branch-holidays", {
        method: "POST",
        body: JSON.stringify({
          action: "set_weekly_holidays",
          branch: branchName,
          weekdays: nextDays,
        }),
      });
      if (res?.success && res.config) {
        const updated = res.config.weeklyHolidays || {};
        setWeeklyHolidays(updated);
        setDraftWeeklyHolidays((prev) => ({
          ...prev,
          [key]: Array.isArray(updated[key]) ? updated[key] : [],
        }));
        const names = nextDays.map((d) => FULL_WEEKDAYS[d]).join(", ") || "None (Unselected)";
        Alert.alert("Saved", `Weekly holiday for ${branchName}: ${names}`);
      }
    } finally {
      setSavingBranchKey(null);
    }
  };

  const toYMD = (dmy: string) => {
    const clean = dmy.trim().replace(/\//g, "-");
    const m = clean.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
    return "";
  };

  const handleAddHoliday = async () => {
    const ymd = toYMD(dateInput);
    if (!ymd) {
      Alert.alert("Invalid Date", "Enter holiday date in DD-MM-YYYY format.");
      return;
    }
    if (scope === "STAFF" && !selectedStaffId) {
      Alert.alert("Select Staff", "Please select a staff member.");
      return;
    }
    try {
      setSaving(true);
      if (scope === "BRANCH") {
        const res = await apiFetch<any>("/admin/branch-holidays", {
          method: "POST",
          body: JSON.stringify({
            action: "toggle_date_holiday",
            branch: selectedBranch,
            date: ymd,
            isHoliday: true,
            reason: reason.trim() || "Company Paid Holiday",
            markedBy: roleLabel,
          }),
        });
        if (res?.success && res.config) {
          setDateHolidays(res.config.dateHolidays || {});
          setReason("");
          Alert.alert("Holiday Added", `Free holiday set for ${selectedBranch} on ${formatDDMMYYYY(ymd)}.`);
        }
      } else {
        const emp = employees.find((e) => e.id === selectedStaffId);
        const res = await apiFetch<any>("/admin/branch-holidays", {
          method: "POST",
          body: JSON.stringify({
            action: "toggle_staff_holiday",
            staffId: selectedStaffId,
            staffName: emp?.name || "Staff Member",
            branch: emp?.branchName || emp?.branch || selectedBranch,
            date: ymd,
            isHoliday: true,
            reason: reason.trim() || "Company Paid Holiday",
            markedBy: roleLabel,
          }),
        });
        if (res?.success && res.config) {
          setStaffHolidays(res.config.staffHolidays || {});
          setReason("");
          Alert.alert("Holiday Added", `Free holiday set for ${emp?.name || "Staff"} on ${formatDDMMYYYY(ymd)}.`);
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const removeBranchHoliday = async (branch: string, date: string) => {
    const res = await apiFetch<any>("/admin/branch-holidays", {
      method: "POST",
      body: JSON.stringify({ action: "toggle_date_holiday", branch, date, isHoliday: false }),
    });
    if (res?.success && res.config) setDateHolidays(res.config.dateHolidays || {});
  };

  const removeStaffHoliday = async (staffId: string, date: string) => {
    const res = await apiFetch<any>("/admin/branch-holidays", {
      method: "POST",
      body: JSON.stringify({ action: "toggle_staff_holiday", staffId, date, isHoliday: false }),
    });
    if (res?.success && res.config) setStaffHolidays(res.config.staffHolidays || {});
  };

  const branchList = Object.values(dateHolidays || {}).sort((a: any, b: any) =>
    String(b.date || "").localeCompare(String(a.date || ""))
  );
  const staffList = Object.values(staffHolidays || {}).sort((a: any, b: any) =>
    String(b.date || "").localeCompare(String(a.date || ""))
  );

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.container}>
      <View style={styles.infoBanner}>
        <Ionicons name="sparkles" size={16} color="#047857" />
        <Text style={styles.infoText}>
          Free Company-Paid Holidays: Staff cannot punch in on that day and no salary is cut.
        </Text>
      </View>

      <View style={styles.card}>
        <View style={styles.scopeRow}>
          <TouchableOpacity
            style={[styles.scopeBtn, scope === "BRANCH" && styles.scopeBtnActive]}
            onPress={() => setScope("BRANCH")}
          >
            <Text style={[styles.scopeText, scope === "BRANCH" && styles.scopeTextActive]}>
              Branch-Wise
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.scopeBtn, scope === "STAFF" && styles.scopeBtnActive]}
            onPress={() => setScope("STAFF")}
          >
            <Text style={[styles.scopeText, scope === "STAFF" && styles.scopeTextActive]}>
              Staff-Wise
            </Text>
          </TouchableOpacity>
        </View>

        {scope === "STAFF" && (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {employees.map((e) => (
                <TouchableOpacity
                  key={e.id}
                  style={[styles.chip, selectedStaffId === e.id && styles.chipActive]}
                  onPress={() => setSelectedStaffId(e.id)}
                >
                  <Text style={[styles.chipText, selectedStaffId === e.id && styles.chipTextActive]}>
                    {e.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.label}>DATE (DD-MM-YYYY)</Text>
            <TextInput
              value={dateInput}
              onChangeText={setDateInput}
              placeholder="DD-MM-YYYY"
              style={styles.input}
            />

            <Text style={styles.label}>HOLIDAY REASON</Text>
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder="e.g. Festival / Company Paid Off"
              style={styles.input}
            />

            <TouchableOpacity
              disabled={saving}
              onPress={handleAddHoliday}
              style={[styles.addBtn, saving && { opacity: 0.6 }]}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Text style={styles.addBtnText}>+ Assign Free Holiday</Text>
              )}
            </TouchableOpacity>
          </>
        )}
      </View>

      {scope === "BRANCH" && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Weekly Day-Wise Holidays (All Branches)</Text>
          <Text style={{ fontSize: 11, color: "#64748b", marginBottom: 4 }}>
            Tap day(s) to select or tap again to unselect, then tap Save.
          </Text>
          {branches
            .filter((b) => b !== "All Branches")
            .map((bName) => {
              const key = bName.trim().toLowerCase();
              const savedDays = Array.isArray(weeklyHolidays[key]) ? weeklyHolidays[key] : [];
              const draftDays = Array.isArray(draftWeeklyHolidays[key]) ? draftWeeklyHolidays[key] : [];
              const isDirty =
                savedDays.length !== draftDays.length ||
                savedDays.some((d, i) => d !== draftDays[i]);
              const isSavingThis = savingBranchKey === key;

              return (
                <View
                  key={bName}
                  style={{
                    paddingVertical: 10,
                    borderTopWidth: 1,
                    borderTopColor: "#f1f5f9",
                    gap: 8,
                  }}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 12, fontWeight: "800", color: "#0f172a" }}>
                        {bName}
                      </Text>
                      <Text style={{ fontSize: 10.5, fontWeight: "600", color: "#059669" }}>
                        {draftDays.length > 0
                          ? `Off: ${draftDays.map((d) => SHORT_WEEKDAYS[d]).join(", ")}`
                          : "No weekly off set"}
                      </Text>
                    </View>
                    <TouchableOpacity
                      disabled={isSavingThis}
                      onPress={() => handleSaveBranchWeekly(bName)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        borderRadius: 8,
                        backgroundColor: isDirty ? "#0f172a" : "#d1fae5",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: "800",
                          color: isDirty ? "#ffffff" : "#065f46",
                        }}
                      >
                        {isSavingThis ? "Saving..." : "Save"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
                    {SHORT_WEEKDAYS.map((day, idx) => {
                      const active = draftDays.includes(idx);
                      return (
                        <TouchableOpacity
                          key={day}
                          disabled={isSavingThis}
                          style={[
                            styles.chip,
                            active && { backgroundColor: "#059669", borderColor: "#059669" },
                          ]}
                          onPress={() => handleToggleDraftWeekday(bName, idx)}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>{day}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              );
            })}
        </View>
      )}

      {loading ? (
        <ActivityIndicator size="large" color="#059669" style={{ marginTop: 20 }} />
      ) : (
        <>
          <Text style={styles.sectionTitle}>Branch Holidays ({branchList.length})</Text>
          {branchList.map((h: any) => (
            <View key={`${h.branch}-${h.date}`} style={styles.holidayRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.holidayTitle}>
                  {formatDDMMYYYY(h.date)} • {h.branch}
                </Text>
                <Text style={styles.holidaySub}>{h.reason || "Free Holiday"}</Text>
              </View>
              <TouchableOpacity onPress={() => removeBranchHoliday(h.branch, h.date)}>
                <Ionicons name="trash-outline" size={18} color="#dc2626" />
              </TouchableOpacity>
            </View>
          ))}

          <Text style={[styles.sectionTitle, { marginTop: 12 }]}>
            Staff-Wise Holidays ({staffList.length})
          </Text>
          {staffList.map((h: any) => (
            <View key={`${h.staffId}-${h.date}`} style={styles.holidayRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.holidayTitle}>
                  {formatDDMMYYYY(h.date)} • {h.staffName}
                </Text>
                <Text style={styles.holidaySub}>
                  {h.branch} • {h.reason || "Free Holiday"}
                </Text>
              </View>
              <TouchableOpacity onPress={() => removeStaffHoliday(h.staffId, h.date)}>
                <Ionicons name="trash-outline" size={18} color="#dc2626" />
              </TouchableOpacity>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10 },
  infoBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#ecfdf5",
    borderColor: "#a7f3d0",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  infoText: { flex: 1, fontSize: 11.5, fontWeight: "700", color: "#065f46" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 14,
    gap: 8,
  },
  scopeRow: { flexDirection: "row", gap: 8 },
  scopeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
  },
  scopeBtnActive: { backgroundColor: "#059669" },
  scopeText: { fontSize: 12, fontWeight: "800", color: "#475569" },
  scopeTextActive: { color: "#ffffff" },
  chipRow: { gap: 6, paddingVertical: 4 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
  },
  chipActive: { backgroundColor: "#0284c7", borderColor: "#0284c7" },
  chipText: { fontSize: 11, fontWeight: "700", color: "#475569" },
  chipTextActive: { color: "#ffffff" },
  label: { fontSize: 10.5, fontWeight: "800", color: "#64748b", marginTop: 2 },
  input: {
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    fontWeight: "600",
    color: "#0f172a",
  },
  addBtn: {
    backgroundColor: "#059669",
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
    marginTop: 4,
  },
  addBtnText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  sectionTitle: { fontSize: 12.5, fontWeight: "900", color: "#0f172a", marginTop: 4 },
  holidayRow: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  holidayTitle: { fontSize: 12.5, fontWeight: "800", color: "#0f172a" },
  holidaySub: { fontSize: 11, fontWeight: "600", color: "#64748b", marginTop: 2 },
});
