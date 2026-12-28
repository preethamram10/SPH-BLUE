import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  RefreshControl,
  Modal,
  Image,
  Linking,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { requireOptionalNativeModule } from "expo-modules-core";
import { API_BASE_URL } from "../../../config/api";
import { showToast } from "../../../components/ToastHost";
import {
  getActiveStaff,
  getAssignedBranch,
  authFetch,
  removeAuthToken,
  clearAllAuthData,
} from "../../../services/auth";
import { safeLaunchCamera } from "../../../utils/cameraPermissions";
import { TelecallerSidebarModal, TelecallerMenuId } from "../../../components/TelecallerSidebarModal";

function getExpoLocationModule(): any | null {
  try {
    if (!requireOptionalNativeModule || !requireOptionalNativeModule("ExpoLocation")) {
      return null;
    }
    return require("expo-location");
  } catch {
    return null;
  }
}

export default function TelecallerPunchScreen() {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [staffId, setStaffId] = useState("");
  const [staffName, setStaffName] = useState("Telecaller");
  const [branch, setBranch] = useState("KPHB Branch");

  const [currentTime, setCurrentTime] = useState("");
  const [currentDate, setCurrentDate] = useState("");
  const [todayRecord, setTodayRecord] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  // GPS & Selfie Verification Modal State (synced with Staff UI)
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [detectedLocation, setDetectedLocation] = useState("Acquiring GPS location...");
  const [detectedCoords, setDetectedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [punchModalVisible, setPunchModalVisible] = useState(false);
  const [punchTypeToConfirm, setPunchTypeToConfirm] = useState<"in" | "out">("in");
  const [selfiePhoto, setSelfiePhoto] = useState<string | null>(null);
  const [submittingPunch, setSubmittingPunch] = useState(false);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        })
      );
      setCurrentDate(
        now.toLocaleDateString("en-IN", {
          weekday: "short",
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
      );
    };
    updateClock();
    const t = setInterval(updateClock, 1000);
    return () => clearInterval(t);
  }, []);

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

  const fetchToday = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await authFetch(`${API_BASE_URL}/staff/attendance/today?staffId=${encodeURIComponent(id)}`);
      const data = await res.json();
      setTodayRecord(data?.record || data || null);
    } catch {}
    finally {
      setLoading(false);
    }
  }, []);

  const detectLocation = useCallback(async () => {
    setDetectingLocation(true);
    setDetectedLocation("Acquiring exact GPS location...");
    try {
      const Location = getExpoLocationModule();
      if (!Location?.requestForegroundPermissionsAsync) {
        throw new Error("ExpoLocation unavailable");
      }
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setDetectedLocation("Location permission denied - Tap Retry GPS");
        setDetectedCoords(null);
        setDetectingLocation(false);
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy?.Balanced ?? 3,
      });
      const lat = pos?.coords?.latitude;
      const lng = pos?.coords?.longitude;
      if (typeof lat === "number" && typeof lng === "number") {
        setDetectedCoords({ lat, lng });
        let label = `GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        try {
          if (Location.reverseGeocodeAsync) {
            const geo = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
            if (geo && geo[0]) {
              const g = geo[0];
              const place = [g.name, g.street, g.city || g.subregion].filter(Boolean).join(", ");
              if (place) label = `${place} (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
            }
          }
        } catch {}
        setDetectedLocation(label);
      } else {
        setDetectedLocation("Unable to read GPS coordinates - Tap Retry GPS");
        setDetectedCoords(null);
      }
    } catch {
      setDetectedLocation("GPS unavailable - Tap Retry GPS");
      setDetectedCoords(null);
    } finally {
      setDetectingLocation(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
    detectLocation();
  }, [loadProfile, detectLocation]);

  useEffect(() => {
    if (staffId) fetchToday(staffId);
  }, [staffId, fetchToday]);

  const openPunchModal = (type: "in" | "out") => {
    if (!staffId) {
      Alert.alert("Profile Missing", "Telecaller ID not found. Please sign in again.");
      return;
    }
    setPunchTypeToConfirm(type);
    detectLocation();
    setSelfiePhoto(null);
    setPunchModalVisible(true);
  };

  const handleTakeSelfie = async () => {
    try {
      const result = await safeLaunchCamera({
        cameraType: ImagePicker.CameraType.front,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.5,
        base64: true,
      });

      if (result && !result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];
        if (asset.base64) {
          setSelfiePhoto(`data:image/jpeg;base64,${asset.base64}`);
        } else if (asset.uri) {
          setSelfiePhoto(asset.uri);
        }
      }
    } catch {
      Alert.alert("Camera Error", "Unable to open camera. Please check camera permissions.");
    }
  };

  const handleConfirmPunch = async () => {
    if (!selfiePhoto) {
      Alert.alert("Selfie Required", "Please capture a facial selfie to verify attendance.");
      return;
    }
    if (detectingLocation) {
      Alert.alert("Acquiring GPS Location", "Please wait a moment while we lock your GPS location.");
      return;
    }
    if (!detectedCoords) {
      Alert.alert(
        "GPS Location Required",
        "Exact GPS location is required to verify attendance. Please enable Location and tap 'Retry GPS'."
      );
      return;
    }

    try {
      setSubmittingPunch(true);
      const res = await authFetch(`${API_BASE_URL}/staff/attendance/punch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staffId,
          staffName,
          branch,
          type: punchTypeToConfirm,
          photo: selfiePhoto,
          location: detectedLocation,
          coords: detectedCoords,
        }),
      });
      const data = await res.json();
      if (res.ok && !data?.error) {
        setPunchModalVisible(false);
        showToast(
          punchTypeToConfirm === "in" ? "Punched In successfully ✓" : "Punched Out successfully ✓",
          "success"
        );
        Alert.alert(
          "Success",
          punchTypeToConfirm === "in"
            ? "Punched In successfully with facial & GPS verification!"
            : "Punched Out successfully! Duty closed."
        );
        fetchToday(staffId);
      } else {
        Alert.alert("Error", data?.error || "Failed to record punch.");
      }
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to record punch.");
    } finally {
      setSubmittingPunch(false);
    }
  };

  const punchInTime = todayRecord?.punchInTime || todayRecord?.inTime || "";
  const punchOutTime = todayRecord?.punchOutTime || todayRecord?.outTime || "";
  const punchStatus = todayRecord?.status || "";
  const lateMinutes = Number(todayRecord?.lateMinutes || 0);
  const isPunchedIn = Boolean(punchInTime);
  const isPunchedOut = Boolean(punchOutTime);

  const handleNav = (id: TelecallerMenuId) => {
    if (id === "punch") return;
    if (id === "daily_activities") router.replace("/(telecaller)/daily-activities" as any);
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
          <Text style={styles.headerTitle}>Punch In / Punch Out</Text>
          <Text style={styles.headerSub}>{staffName} • {branch}</Text>
        </View>
        <TouchableOpacity onPress={() => router.back()} style={{ padding: 6, marginRight: -4 }} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={22} color="#0f172a" />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => fetchToday(staffId)} />}
      >
        {/* Live Biometric Clock Hero Card (Synced with Staff UI) */}
        <View style={styles.clockCard}>
          <View style={styles.clockHeaderRow}>
            <View style={styles.livePulseDot} />
            <Text style={styles.clockSub}>LIVE BIOMETRIC CLOCK</Text>
            <Text style={styles.clockDateText}>{currentDate}</Text>
          </View>

          <Text style={styles.clockDisplay}>{currentTime || "--:--:--"}</Text>

          {/* Shift Policy Pill */}
          <View style={styles.shiftPolicyPill}>
            <Ionicons name="time-outline" size={14} color="#0284c7" />
            <Text style={styles.shiftPolicyText}>
              {todayRecord?.shiftHours ? `Shift: ${todayRecord.shiftHours}` : "Telecaller Shift • Facial + GPS Verified"}
            </Text>
          </View>

          {/* Punch-In & Punch-Out Status Times */}
          <View style={styles.punchDetailsRow}>
            <View style={styles.punchDetailCol}>
              <Text style={styles.punchDetailLabel}>PUNCH-IN TIME</Text>
              <Text style={styles.punchDetailVal}>{punchInTime || "Not Punched"}</Text>
              {punchStatus === "Late" && (
                <View style={styles.lateTag}>
                  <Text style={styles.lateTagText}>⚠️ Late by {lateMinutes}m</Text>
                </View>
              )}
              {punchStatus === "Present" && (
                <View style={styles.onTimeTag}>
                  <Text style={styles.onTimeTagText}>✓ On-Time</Text>
                </View>
              )}
            </View>

            <View style={styles.punchDetailDivider} />

            <View style={styles.punchDetailCol}>
              <Text style={styles.punchDetailLabel}>PUNCH-OUT TIME</Text>
              <Text style={styles.punchDetailVal}>
                {punchOutTime || (isPunchedIn ? "On Duty" : "—")}
              </Text>
              {isPunchedOut && (
                <View style={styles.onTimeTag}>
                  <Text style={styles.onTimeTagText}>✓ Duty Closed</Text>
                </View>
              )}
            </View>
          </View>

          {/* Automatic Location Detection Banner */}
          <View style={styles.locationBanner}>
            <Ionicons name="location-sharp" size={16} color={detectedCoords ? "#16a34a" : "#d97706"} />
            <View style={{ flex: 1 }}>
              <Text style={styles.locationTitle}>
                {detectedCoords ? "VERIFIED GPS LOCATION" : "GPS LOCATION STATUS"}
              </Text>
              <Text style={styles.locationAddress} numberOfLines={1}>
                {detectingLocation ? "Detecting real-time GPS..." : detectedLocation}
              </Text>
            </View>
            {detectedCoords ? (
              <TouchableOpacity
                onPress={() => Linking.openURL(`https://www.google.com/maps?q=${detectedCoords.lat},${detectedCoords.lng}`)}
                style={styles.geofencePill}
              >
                <Text style={styles.geofencePillText}>MAP ↗</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={detectLocation}
                style={[styles.geofencePill, { backgroundColor: "#fef2f2", borderColor: "#fecaca" }]}
              >
                <Text style={[styles.geofencePillText, { color: "#dc2626" }]}>RETRY GPS</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Main Punch Action Button */}
          {!isPunchedIn ? (
            <TouchableOpacity
              style={[styles.punchActionBtn, styles.punchActionIn]}
              onPress={() => openPunchModal("in")}
              activeOpacity={0.8}
            >
              <Ionicons name="finger-print-outline" size={24} color="#ffffff" />
              <View style={{ alignItems: "center" }}>
                <Text style={styles.punchActionText}>PUNCH IN NOW</Text>
                <Text style={styles.punchActionSubText}>Facial Selfie + GPS Location Verified</Text>
              </View>
            </TouchableOpacity>
          ) : !isPunchedOut ? (
            <TouchableOpacity
              style={[styles.punchActionBtn, styles.punchActionOut]}
              onPress={() => openPunchModal("out")}
              activeOpacity={0.8}
            >
              <Ionicons name="stop-circle-outline" size={24} color="#ffffff" />
              <View style={{ alignItems: "center" }}>
                <Text style={styles.punchActionText}>PUNCH OUT NOW</Text>
                <Text style={styles.punchActionSubText}>Close Today's Duty • Facial Selfie + GPS</Text>
              </View>
            </TouchableOpacity>
          ) : (
            <View style={[styles.punchActionBtn, styles.punchActionDone]}>
              <Ionicons name="checkmark-done-circle" size={24} color="#16a34a" />
              <View style={{ alignItems: "center" }}>
                <Text style={[styles.punchActionText, { color: "#16a34a" }]}>
                  SHIFT COMPLETED FOR TODAY ✓
                </Text>
                <Text style={[styles.punchActionSubText, { color: "#64748b" }]}>
                  Punch In &amp; Punch Out Verified
                </Text>
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Facial Selfie & GPS Verification Modal */}
      <Modal visible={punchModalVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.punchModalContainer}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>
                  {punchTypeToConfirm === "in" ? "Verify Attendance Punch In" : "Verify Attendance Punch Out"}
                </Text>
                <Text style={styles.modalSub}>Facial Selfie &amp; Location Verification</Text>
              </View>
              <TouchableOpacity
                onPress={() => setPunchModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            <View style={styles.verifyDetailsBox}>
              <View style={styles.verifyRow}>
                <Ionicons name="time-outline" size={16} color="#0284c7" />
                <Text style={styles.verifyLabel}>Time Stamp:</Text>
                <Text style={styles.verifyVal}>{currentTime} • {currentDate}</Text>
              </View>
              <View style={styles.verifyRow}>
                <Ionicons name="location-outline" size={16} color={detectedCoords ? "#16a34a" : "#dc2626"} />
                <Text style={styles.verifyLabel}>GPS Location:</Text>
                <Text style={[styles.verifyVal, !detectedCoords && { color: "#dc2626" }]} numberOfLines={2}>
                  {detectingLocation ? "Acquiring GPS location..." : detectedLocation}
                </Text>
              </View>
              <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
                <TouchableOpacity
                  onPress={detectLocation}
                  disabled={detectingLocation}
                  style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 4, paddingHorizontal: 8, backgroundColor: "#f1f5f9", borderRadius: 6 }}
                >
                  <Ionicons name="refresh" size={12} color="#0284c7" />
                  <Text style={{ fontSize: 10.5, fontWeight: "700", color: "#0284c7" }}>
                    {detectingLocation ? "Locating..." : "Retry GPS"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.selfieBox}>
              {selfiePhoto ? (
                <View style={styles.selfiePreviewContainer}>
                  <Image source={{ uri: selfiePhoto }} style={styles.selfieImage} resizeMode="cover" />
                  <TouchableOpacity
                    onPress={handleTakeSelfie}
                    style={{ marginTop: 8, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: "#f1f5f9", borderRadius: 8 }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "700", color: "#0284c7" }}>Retake Selfie</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.selfiePlaceholder}>
                  <View style={styles.cameraIconCircle}>
                    <Ionicons name="camera" size={30} color="#0284c7" />
                  </View>
                  <Text style={styles.selfiePromptTitle}>Facial Verification Required</Text>
                  <Text style={styles.selfiePromptSub}>
                    Capture a front selfie to verify your attendance.
                  </Text>
                  <TouchableOpacity
                    style={styles.captureBtn}
                    onPress={handleTakeSelfie}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="camera-reverse-outline" size={18} color="#ffffff" />
                    <Text style={styles.captureBtnText}>Capture Front Selfie</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>

            <TouchableOpacity
              style={[
                styles.confirmPunchBtn,
                { backgroundColor: punchTypeToConfirm === "in" ? "#059669" : "#e11d48" },
                (!selfiePhoto || !detectedCoords || submittingPunch) && { opacity: 0.5 },
              ]}
              onPress={handleConfirmPunch}
              disabled={submittingPunch}
            >
              {submittingPunch ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.confirmPunchText}>
                  {punchTypeToConfirm === "in" ? "Confirm Punch In" : "Confirm Punch Out"}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <TelecallerSidebarModal
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        activeId="punch"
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
  clockCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 18,
    gap: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  clockHeaderRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  livePulseDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#16a34a" },
  clockSub: { fontSize: 10, fontWeight: "800", color: "#64748b", letterSpacing: 0.8, flex: 1 },
  clockDateText: { fontSize: 11, fontWeight: "700", color: "#475569" },
  clockDisplay: { fontSize: 34, fontWeight: "900", color: "#0f172a", letterSpacing: 1 },
  shiftPolicyPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#f0f9ff",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#bae6fd",
  },
  shiftPolicyText: { fontSize: 11, fontWeight: "700", color: "#0369a1", flex: 1 },
  punchDetailsRow: {
    flexDirection: "row",
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  punchDetailCol: { flex: 1, alignItems: "center", gap: 4 },
  punchDetailDivider: { width: 1, backgroundColor: "#e2e8f0", marginHorizontal: 8 },
  punchDetailLabel: { fontSize: 9.5, fontWeight: "800", color: "#64748b", letterSpacing: 0.6 },
  punchDetailVal: { fontSize: 15, fontWeight: "900", color: "#0f172a" },
  lateTag: { backgroundColor: "#fef3c7", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  lateTagText: { fontSize: 10, fontWeight: "800", color: "#b45309" },
  onTimeTag: { backgroundColor: "#dcfce7", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  onTimeTagText: { fontSize: 10, fontWeight: "800", color: "#15803d" },
  locationBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  locationTitle: { fontSize: 9.5, fontWeight: "800", color: "#64748b" },
  locationAddress: { fontSize: 11, fontWeight: "600", color: "#0f172a", marginTop: 1 },
  geofencePill: {
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  geofencePillText: { fontSize: 10, fontWeight: "800", color: "#15803d" },
  punchActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 4,
  },
  punchActionIn: { backgroundColor: "#059669" },
  punchActionOut: { backgroundColor: "#e11d48" },
  punchActionDone: { backgroundColor: "#ecfdf5", borderWidth: 1, borderColor: "#a7f3d0" },
  punchActionText: { fontSize: 14, fontWeight: "900", color: "#ffffff" },
  punchActionSubText: { fontSize: 10.5, fontWeight: "600", color: "rgba(255,255,255,0.85)" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "flex-end",
  },
  punchModalContainer: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    gap: 12,
  },
  modalHeader: { flexDirection: "row", alignItems: "center" },
  modalTitle: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  modalSub: { fontSize: 11.5, fontWeight: "600", color: "#64748b" },
  modalCloseBtn: { padding: 6 },
  verifyDetailsBox: {
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 12,
    gap: 6,
  },
  verifyRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  verifyLabel: { fontSize: 11.5, fontWeight: "700", color: "#475569" },
  verifyVal: { fontSize: 11.5, fontWeight: "700", color: "#0f172a", flex: 1 },
  selfieBox: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
    padding: 16,
    alignItems: "center",
  },
  selfiePreviewContainer: { alignItems: "center" },
  selfieImage: { width: 150, height: 150, borderRadius: 14 },
  selfiePlaceholder: { alignItems: "center", gap: 8 },
  cameraIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#e0f2fe",
    alignItems: "center",
    justifyContent: "center",
  },
  selfiePromptTitle: { fontSize: 13.5, fontWeight: "800", color: "#0f172a" },
  selfiePromptSub: { fontSize: 11.5, fontWeight: "600", color: "#64748b", textAlign: "center" },
  captureBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#0284c7",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 4,
  },
  captureBtnText: { color: "#ffffff", fontSize: 12.5, fontWeight: "800" },
  confirmPunchBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  confirmPunchText: { color: "#ffffff", fontSize: 14, fontWeight: "900" },
});
