import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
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

function getTodayYMD() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function TelecallerDailyActivitiesScreen() {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [staffId, setStaffId] = useState("");
  const [staffName, setStaffName] = useState("Telecaller");
  const [branch, setBranch] = useState("All Branches");
  const [date] = useState(getTodayYMD());

  const [totalCalls, setTotalCalls] = useState("0");
  const [followUps, setFollowUps] = useState("0");
  const [contacts, setContacts] = useState("0");
  const [gReviews, setGReviews] = useState("0");
  const [videoReviews, setVideoReviews] = useState("0");
  const [workNotes, setWorkNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadProfile = useCallback(async () => {
    const [staff, br] = await Promise.all([getActiveStaff(), getAssignedBranch()]);
    if (staff) {
      setStaffId(String(staff.id || staff.employeeId || staff.code || ""));
      setStaffName(String(staff.name || "Telecaller"));
      if (staff.branch) setBranch(String(staff.branch));
    }
    if (br) setBranch(String(br));
  }, []);

  const fetchDailyWork = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await authFetch(
        `${API_BASE_URL}/staff/daily-work?staffId=${encodeURIComponent(id)}&date=${encodeURIComponent(date)}`
      );
      const data = await res.json();
      const rec = data?.report || data?.record || (Array.isArray(data?.reports) ? data.reports[0] : null);
      if (rec) {
        setTotalCalls(String(rec.totalCalls ?? 0));
        setFollowUps(String(rec.followUps ?? 0));
        setContacts(String(rec.contacts ?? 0));
        setGReviews(String(rec.gReviews ?? 0));
        setVideoReviews(String(rec.videoReviews ?? 0));
        setWorkNotes(String(rec.workNotes ?? rec.digitalWork ?? ""));
      }
    } catch {}
    finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (staffId) fetchDailyWork(staffId);
  }, [staffId, fetchDailyWork]);

  const handleSubmit = async () => {
    if (!staffId) {
      Alert.alert("Profile Missing", "Telecaller ID not found. Please sign in again.");
      return;
    }
    setSaving(true);
    try {
      const res = await authFetch(`${API_BASE_URL}/staff/daily-work/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staffId,
          staffName,
          branch,
          date,
          totalCalls: Number(totalCalls) || 0,
          followUps: Number(followUps) || 0,
          contacts: Number(contacts) || 0,
          gReviews: Number(gReviews) || 0,
          videoReviews: Number(videoReviews) || 0,
          digitalWork: workNotes.trim(),
          workNotes: workNotes.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        Alert.alert("Submitted", "Daily activity report saved successfully.");
      } else {
        Alert.alert("Error", data?.error || "Failed to submit daily activity.");
      }
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to submit daily activity.");
    } finally {
      setSaving(false);
    }
  };

  const handleNav = (id: TelecallerMenuId) => {
    if (id === "daily_activities") return;
    if (id === "punch") router.replace("/(telecaller)/punch" as any);
    else if (id === "working_hours") router.replace("/(telecaller)/working-hours" as any);
    else router.replace({ pathname: "/(telecaller)", params: { tab: id } });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => setSidebarOpen(true)} style={{ padding: 6, marginLeft: -4 }} activeOpacity={0.7}>
          <Ionicons name="menu" size={26} color="#0f172a" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Daily Activities</Text>
          <Text style={styles.headerSub}>{date} • {staffName}</Text>
        </View>
        <TouchableOpacity onPress={() => router.back()} style={{ padding: 6, marginRight: -4 }} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={22} color="#0f172a" />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => fetchDailyWork(staffId)} />
        }
      >
        <View style={styles.card}>
          <Text style={styles.label}>Total Calls</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={totalCalls} onChangeText={setTotalCalls} />

          <Text style={styles.label}>Follow-ups Done</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={followUps} onChangeText={setFollowUps} />

          <Text style={styles.label}>New Contacts</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={contacts} onChangeText={setContacts} />

          <Text style={styles.label}>Google Reviews</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={gReviews} onChangeText={setGReviews} />

          <Text style={styles.label}>Video Reviews</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={videoReviews} onChangeText={setVideoReviews} />

          <Text style={styles.label}>Activity Notes</Text>
          <TextInput
            style={[styles.input, { height: 90, textAlignVertical: "top" }]}
            multiline
            value={workNotes}
            onChangeText={setWorkNotes}
            placeholder="Write summary of today's calls and bookings..."
            placeholderTextColor="#94a3b8"
          />

          <TouchableOpacity style={styles.submitBtn} onPress={handleSubmit} disabled={saving}>
            {saving ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text style={styles.submitText}>Submit Daily Activity</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>

      <TelecallerSidebarModal
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        activeId="daily_activities"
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
  content: { padding: 16, paddingBottom: 32 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 14,
  },
  label: { fontSize: 11.5, fontWeight: "700", color: "#475569", marginBottom: 4 },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    fontWeight: "700",
    color: "#0f172a",
    marginBottom: 12,
  },
  submitBtn: {
    backgroundColor: "#0284c7",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 4,
  },
  submitText: { color: "#ffffff", fontSize: 13.5, fontWeight: "800" },
});
