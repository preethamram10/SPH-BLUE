import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  AppState,
  Linking,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { API_BASE_URL } from "../../config/api";
import { clearAllAuthData, getActiveBranch } from "../../services/auth";

export function ReceptionGeoGuard() {
  const router = useRouter();
  const [blockedInfo, setBlockedInfo] = useState<{
    title: string;
    message: string;
    code?: string;
  } | null>(null);
  const [checking, setChecking] = useState(false);
  const isMounted = useRef(true);

  const checkLocation = useCallback(async () => {
    try {
      setChecking(true);
      const branch = await getActiveBranch();
      if (!branch?.name && !branch?.id) {
        if (isMounted.current) setBlockedInfo(null);
        return;
      }

      // First probe server without coords to see if geoLockEnabled is ON for this branch
      // Wait: if we check Location services only when geoLockEnabled is ON, fetch branch status first
      const branchRes = await fetch(`${API_BASE_URL}/branches`);
      let geoEnabled = false;
      if (branchRes.ok) {
        const bJson = await branchRes.json();
        const list = bJson.data || bJson.branches || [];
        const matched = list.find(
          (b: any) =>
            (branch.id && String(b.id) === String(branch.id)) ||
            (branch.name &&
              String(b.name || "").toLowerCase().trim() ===
                String(branch.name || "").toLowerCase().trim())
        );
        geoEnabled = Boolean(matched?.geoLockEnabled);
      }

      if (!geoEnabled) {
        if (isMounted.current) setBlockedInfo(null);
        return;
      }

      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        if (isMounted.current) {
          setBlockedInfo({
            title: "Location Turned Off",
            message:
              "GPS / Location is turned off. Please turn on Location to continue using Reception.",
            code: "LOCATION_OFF",
          });
        }
        return;
      }

      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        if (isMounted.current) {
          setBlockedInfo({
            title: "Location Permission Required",
            message:
              "Location access is required for Reception. Please enable Location permission in Settings.",
            code: "LOCATION_OFF",
          });
        }
        return;
      }

      let loc: Location.LocationObject | null = null;
      try {
        loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
      } catch {
        loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
      }

      const checkRes = await fetch(`${API_BASE_URL}/reception/geo-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchId: branch.id,
          branchName: branch.name,
          platform: "STAFF_APP",
          lat: loc?.coords?.latitude,
          lng: loc?.coords?.longitude,
          mocked: Boolean((loc as any)?.mocked),
        }),
      });
      const checkData = await checkRes.json();
      if (!checkRes.ok || !checkData.allowed) {
        if (isMounted.current) {
          setBlockedInfo({
            title:
              checkData.code === "MOCK_GPS"
                ? "Fake GPS Detected"
                : checkData.code === "LOCATION_OFF"
                  ? "Location Turned Off"
                  : "Outside Clinic Area",
            message:
              checkData.error ||
              "You must be near the clinic to use Reception. Please come near the clinic or contact Administration.",
            code: checkData.code,
          });
        }
      } else if (isMounted.current) {
        setBlockedInfo(null);
      }
    } catch {
      // Ignore transient network errors during background poll
    } finally {
      if (isMounted.current) setChecking(false);
    }
  }, []);

  useEffect(() => {
    isMounted.current = true;
    checkLocation();
    const interval = setInterval(() => {
      if (AppState.currentState === "active") {
        checkLocation();
      }
    }, 15000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        checkLocation();
      }
    });
    return () => {
      isMounted.current = false;
      clearInterval(interval);
      sub.remove();
    };
  }, [checkLocation]);

  const handleLogout = async () => {
    setBlockedInfo(null);
    await clearAllAuthData();
    router.replace("/(auth)/login");
  };

  if (!blockedInfo) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => {}}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons
              name={blockedInfo.code === "LOCATION_OFF" ? "location-outline" : "warning"}
              size={30}
              color="#dc2626"
            />
          </View>
          <Text style={styles.title}>{blockedInfo.title}</Text>
          <Text style={styles.message}>{blockedInfo.message}</Text>

          <View style={styles.btnRow}>
            {blockedInfo.code === "LOCATION_OFF" && (
              <TouchableOpacity
                style={styles.settingsBtn}
                onPress={() => Linking.openSettings()}
                activeOpacity={0.8}
              >
                <Text style={styles.settingsBtnText}>Open Settings</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={checkLocation}
              disabled={checking}
              activeOpacity={0.8}
            >
              {checking ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Text style={styles.retryBtnText}>Retry</Text>
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity onPress={handleLogout} style={styles.logoutLink}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.72)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 22,
    alignItems: "center",
  },
  iconCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "#fee2e2",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  title: {
    fontSize: 17,
    fontWeight: "900",
    color: "#0f172a",
    textAlign: "center",
  },
  message: {
    fontSize: 13,
    color: "#475569",
    textAlign: "center",
    marginTop: 8,
    lineHeight: 19,
    fontWeight: "600",
  },
  btnRow: {
    flexDirection: "row",
    gap: 10,
    width: "100%",
    marginTop: 18,
  },
  settingsBtn: {
    flex: 1,
    backgroundColor: "#f1f5f9",
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
  },
  settingsBtnText: {
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "800",
  },
  retryBtn: {
    flex: 1,
    backgroundColor: "#0284c7",
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
  },
  retryBtnText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "800",
  },
  logoutLink: {
    marginTop: 14,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  logoutText: {
    color: "#dc2626",
    fontSize: 12.5,
    fontWeight: "800",
  },
});
