import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Image,
  Keyboard,
  TouchableWithoutFeedback,
  Modal,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import {
  saveAuthToken,
  saveActiveBranch,
  saveActiveDoctor,
  saveActiveStaff,
  saveUserRole,
  removeActiveDoctor,
  removeActiveBranch,
  getAuthToken,
  getUserRole,
  saveSessionId,
} from "../../services/auth";
import { API_BASE_URL, FALLBACK_API_BASE_URL } from "../../config/api";
import { showToast } from "../../components/ToastHost";

type TabType = "doctor_reception" | "admin_hr" | "staff" | "telecaller";

const COLORS = {
  blue: "#268ec8",
  green: "#a8ce3a",
  white: "#ffffff",
  textDark: "#1e293b",
  textMuted: "#64748b",
  textLight: "#94a3b8",
  border: "#e2e8f0",
  tabContainerBg: "#f1f5f9",
  cardBg: "#ffffff",
  pageBg: "#f8fafc",
  timerRed: "#e11d48",
};

export default function StaffLoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  // Active Tab
  const [activeTab, setActiveTab] = useState<TabType>("doctor_reception");

  // Form Fields
  const [mobileNumber, setMobileNumber] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Keyboard state for smooth resizing on mobile
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => setIsKeyboardVisible(true)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setIsKeyboardVisible(false)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // OTP State
  const [step, setStep] = useState<"INPUT" | "OTP">("INPUT");
  const [otp, setOtp] = useState("");
  const [timer, setTimer] = useState(30);
  const [loading, setLoading] = useState(false);
  const [validatedData, setValidatedData] = useState<any>(null);

  // Admin / HR Forgot & Change Password Modal
  const [pwdModalMode, setPwdModalMode] = useState<null | "forgot" | "change">(null);
  const [pwdStep, setPwdStep] = useState<"EMAIL" | "VERIFY">("EMAIL");
  const [pwdEmail, setPwdEmail] = useState("");
  const [pwdCode, setPwdCode] = useState("");
  const [pwdCurrent, setPwdCurrent] = useState("");
  const [pwdNew, setPwdNew] = useState("");
  const [pwdLoading, setPwdLoading] = useState(false);

  // Check persistent session on mount: if already logged in, redirect directly to dashboard
  useEffect(() => {
    async function checkExistingSession() {
      try {
        const token = await getAuthToken();
        const role = await getUserRole();
        if (token && role) {
          switch (role.toUpperCase()) {
            case "RECEPTION":
              router.replace("/(reception)" as any);
              break;
            case "DOCTOR":
              router.replace("/(doctor)" as any);
              break;
            case "TELECALLER":
              router.replace("/(telecaller)" as any);
              break;
            case "ADMIN":
              router.replace("/(admin)" as any);
              break;
            case "HR":
              router.replace("/(hr)" as any);
              break;
            case "STAFF":
              router.replace("/(staff)" as any);
              break;
          }
        }
      } catch { }
    }
    checkExistingSession();
  }, []);

  // Countdown timer for OTP
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (step === "OTP" && timer > 0) {
      interval = setInterval(() => {
        setTimer((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [step, timer]);

  // Send OTP handler
  const handleSendOtp = async () => {
    const cleanNumber = mobileNumber.trim();
    if (!cleanNumber || cleanNumber.length < 10) {
      Alert.alert(
        "Invalid Mobile Number",
        "Please enter a valid 10-digit mobile number."
      );
      return;
    }

    setLoading(true);

    try {
      const roleToSend =
        activeTab === "doctor_reception"
          ? "DOCTOR_RECEPTION"
          : activeTab === "staff"
            ? "STAFF"
            : "TELECALLER";
      let res: Response;
      try {
        res = await fetch(`${API_BASE_URL}/auth/validate-phone`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: cleanNumber, role: roleToSend }),
        });
      } catch (netErr: any) {
        if (API_BASE_URL !== FALLBACK_API_BASE_URL) {
          console.warn("Primary API unreachable, falling back to live VPS:", FALLBACK_API_BASE_URL);
          res = await fetch(`${FALLBACK_API_BASE_URL}/auth/validate-phone`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ phone: cleanNumber, role: roleToSend }),
          });
        } else {
          throw netErr;
        }
      }

      const data = await res.json();
      if (!res.ok || !data.authorized) {
        Alert.alert(
          "Not Authorized",
          data.error ||
          "Please check your mobile number or contact clinic admin."
        );
        return;
      }

      setValidatedData(data);

      if (data.branch) {
        await saveActiveBranch(data.branch);
      }
      if (data.doctor) {
        await saveActiveDoctor(data.doctor);
      }
      const otpRes = await fetch(`${API_BASE_URL}/auth/otp/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: cleanNumber }),
      });
      const otpData = await otpRes.json();
      if (!otpRes.ok || !otpData.success) {
        Alert.alert("OTP Notice", otpData.error || "Failed to send OTP. Please try again.");
        return;
      }

      setStep("OTP");
      setTimer(120);
      setOtp("");
    } catch (err: any) {
      console.error("[Login] validate-phone error:", err);
      Alert.alert(
        "Connection Notice",
        `Unable to reach server (${API_BASE_URL}). ${err?.message || "Please check internet connection."}`
      );
    } finally {
      setLoading(false);
    }
  };

  // Verify OTP and Sign In
  const handleVerifyOtp = async () => {
    if (!otp || otp.trim().length < 4) {
      Alert.alert("Missing OTP", "Please enter the verification code.");
      return;
    }

    setLoading(true);
    try {
      const targetRole = (validatedData?.role || "").toUpperCase();
      let lat: number | undefined;
      let lng: number | undefined;
      let mocked = false;

      if (targetRole === "RECEPTION" && validatedData?.branch?.geoLockEnabled) {
        const servicesEnabled = await Location.hasServicesEnabledAsync();
        if (!servicesEnabled) {
          Alert.alert(
            "Location Turned Off",
            "Please turn on GPS / Location Services to log in as Reception."
          );
          setLoading(false);
          return;
        }
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") {
          Alert.alert(
            "Location Permission Required",
            "Location permission is required for Reception login."
          );
          setLoading(false);
          return;
        }
        let loc: Location.LocationObject;
        try {
          loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        } catch {
          loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        }
        lat = loc.coords.latitude;
        lng = loc.coords.longitude;
        mocked = Boolean((loc as any).mocked);
      }

      const verifyRes = await fetch(`${API_BASE_URL}/auth/otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: mobileNumber.trim(),
          otp: otp.trim(),
          role: targetRole,
          platform: "STAFF_APP",
          branchId: validatedData?.branch?.id,
          branchName: validatedData?.branch?.name,
          lat,
          lng,
          mocked,
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.success) {
        Alert.alert("Verification Failed", verifyData.error || "Invalid or expired OTP.");
        setLoading(false);
        return;
      }

      await saveAuthToken(`token_${activeTab}_${mobileNumber}`);
      showToast("Logged in successfully ✓", "success");
      const returnedRole = (validatedData?.role || "").toUpperCase();

      if (activeTab === "doctor_reception") {
        if (returnedRole === "DOCTOR") {
          await removeActiveBranch();
          await saveUserRole("DOCTOR");
          if (validatedData?.doctor) {
            await saveActiveDoctor(validatedData.doctor);
          }
          router.replace("/(doctor)" as any);
        } else {
          await removeActiveDoctor();
          await saveUserRole("RECEPTION");
          if (validatedData?.branch) {
            await saveActiveBranch(validatedData.branch);
          }
          // Record Staff App Reception Login Activity (12-hour IST)
          try {
            const bName = validatedData?.branch?.name || "Clinic Branch";
            const actRes = await fetch(`${API_BASE_URL}/auth/login-activity`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "LOGIN",
                userId: validatedData?.branch?.id || `rec-${mobileNumber}`,
                userName: `${bName} (Reception)`,
                userRole: "RECEPTION",
                phone: mobileNumber,
                branchName: bName,
                platform: "STAFF_APP",
                deviceInfo: `${Platform.OS.toUpperCase()} Staff App`,
              }),
            });
            const actData = await actRes.json();
            if (actData.sessionId) await saveSessionId(actData.sessionId);
          } catch { }

          router.replace("/(reception)" as any);
        }
      } else if (activeTab === "staff") {
        await saveUserRole("STAFF");
        if (validatedData?.staff || validatedData?.user) {
          await saveActiveStaff(validatedData.staff || validatedData.user);
        }

        // Record Staff App User Login Activity (12-hour IST)
        try {
          const stName = validatedData?.staff?.name || validatedData?.user?.name || "Staff Member";
          const bName = validatedData?.staff?.branchName || validatedData?.user?.branchName || "KPHB Branch";
          const actRes = await fetch(`${API_BASE_URL}/auth/login-activity`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "LOGIN",
              userId: validatedData?.staff?.id || validatedData?.user?.id || `staff-${mobileNumber}`,
              userName: stName,
              userRole: "STAFF",
              phone: mobileNumber,
              branchName: bName,
              platform: "STAFF_APP",
              deviceInfo: `${Platform.OS.toUpperCase()} Staff App`,
            }),
          });
          const actData = await actRes.json();
          if (actData.sessionId) await saveSessionId(actData.sessionId);
        } catch { }

        router.replace("/(staff)" as any);
      } else if (activeTab === "telecaller") {
        await saveUserRole("TELECALLER");
        if (validatedData?.user || validatedData?.staff || validatedData?.telecaller) {
          await saveActiveStaff(validatedData.user || validatedData.staff || validatedData.telecaller);
        }
        if (validatedData?.branch) {
          await saveActiveBranch(validatedData.branch);
        }
        router.replace("/(telecaller)" as any);
      } else {
        await saveUserRole("ADMIN");
        router.replace("/(admin)" as any);
      }
    } finally {
      setLoading(false);
    }
  };

  // Email / Password login for Admin / HR
  const handleAdminHrLogin = async () => {
    const cleanEmail = username.trim().toLowerCase();
    const cleanPass = password.trim();

    if (!cleanEmail || !cleanPass) {
      Alert.alert("Missing Details", "Please enter your email and password.");
      return;
    }

    setLoading(true);
    try {
      let res: Response;
      const payload = JSON.stringify({
        action: "LOGIN",
        email: cleanEmail,
        password: cleanPass,
        platform: "STAFF_APP",
        deviceInfo: `${Platform.OS.toUpperCase()} Staff App`,
      });
      try {
        res = await fetch(`${API_BASE_URL}/auth/admin-hr`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
        });
      } catch (netErr) {
        if (API_BASE_URL !== FALLBACK_API_BASE_URL) {
          res = await fetch(`${FALLBACK_API_BASE_URL}/auth/admin-hr`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: payload,
          });
        } else {
          throw netErr;
        }
      }

      const data = await res.json();
      if (!res.ok || !data.success) {
        Alert.alert("Invalid Credentials", data.error || "Invalid email or password.");
        return;
      }

      const role = String(data.user?.role || "").toUpperCase();
      if (data.token) await saveAuthToken(data.token);
      showToast("Logged in successfully ✓", "success");
      if (data.sessionId) await saveSessionId(data.sessionId);

      if (role === "ADMIN") {
        await saveUserRole("ADMIN");
        router.replace("/(admin)" as any);
      } else if (role === "HR") {
        await saveUserRole("HR");
        router.replace("/(hr)" as any);
      } else {
        Alert.alert("Access Denied", "Unrecognized management role.");
      }
    } catch (err: any) {
      Alert.alert("Connection Error", err?.message || "Unable to sign in.");
    } finally {
      setLoading(false);
    }
  };

  const openPwdModal = (mode: "forgot" | "change") => {
    setPwdModalMode(mode);
    setPwdStep("EMAIL");
    setPwdEmail(username.trim());
    setPwdCode("");
    setPwdCurrent("");
    setPwdNew("");
  };

  const handleSendResetEmail = async () => {
    if (!pwdEmail.trim()) {
      Alert.alert("Required", "Please enter your registered Admin or HR email.");
      return;
    }
    setPwdLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/admin-hr`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "FORGOT_PASSWORD", email: pwdEmail.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        Alert.alert("Notice", data.error || "Failed to send reset email.");
        return;
      }
      Alert.alert("Email Sent", data.message || "Reset code sent to your email.");
      setPwdStep("VERIFY");
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Network error");
    } finally {
      setPwdLoading(false);
    }
  };

  const handleConfirmResetOrChange = async () => {
    if (!pwdEmail.trim() || !pwdNew.trim()) {
      Alert.alert("Required", "Please fill all required fields.");
      return;
    }
    setPwdLoading(true);
    try {
      const payload =
        pwdModalMode === "forgot"
          ? { action: "RESET_PASSWORD", email: pwdEmail.trim(), code: pwdCode.trim(), newPassword: pwdNew }
          : { action: "CHANGE_PASSWORD", email: pwdEmail.trim(), currentPassword: pwdCurrent, newPassword: pwdNew };

      const res = await fetch(`${API_BASE_URL}/auth/admin-hr`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        Alert.alert("Error", data.error || "Failed to update password.");
        return;
      }
      Alert.alert("Success", data.message || "Password updated successfully!");
      setPwdModalMode(null);
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Network error");
    } finally {
      setPwdLoading(false);
    }
  };

  // Switch tabs
  const handleTabChange = (tab: TabType) => {
    setActiveTab(tab);
    setStep("INPUT");
    setOtp("");
    setValidatedData(null);
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? insets.top : 0}
      style={styles.container}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top > 0 ? (isKeyboardVisible ? 12 : 24) : 16, 16),
            paddingBottom: isKeyboardVisible ? 140 : Math.max(insets.bottom, 24),
            justifyContent: isKeyboardVisible ? "flex-start" : "center",
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        {/* Top Branding */}
        <View
          style={[
            styles.brandingContainer,
            isKeyboardVisible && styles.brandingContainerCompact,
          ]}
        >
          <Image
            source={require("../../../assets/Noti icon.png")}
            style={[styles.logo, isKeyboardVisible && styles.logoCompact]}
            resizeMode="contain"
          />
          {!isKeyboardVisible ? (
            <>
              <Text style={styles.mainTitle}>Spiritual Homeopathy</Text>
              <Text style={styles.subtitle}>
                Doctor, Staff, HR, Reception &amp; Admin Portal
              </Text>
            </>
          ) : (
            <Text style={styles.mainTitleCompact}>Spiritual Homeopathy</Text>
          )}
        </View>

        {/* Card */}
        <View style={styles.card}>
          {/* Segmented 4 Tabs */}
          <View style={styles.tabBar}>
            {/* Tab 1: Doctor / Reception */}
            <TouchableOpacity
              style={[
                styles.tabItem,
                activeTab === "doctor_reception" && styles.tabItemActive,
              ]}
              onPress={() => handleTabChange("doctor_reception")}
              activeOpacity={0.8}
            >
              <Ionicons
                name="medkit-outline"
                size={13}
                color={
                  activeTab === "doctor_reception" ? COLORS.blue : COLORS.textMuted
                }
                style={styles.tabIcon}
              />
              <Text
                style={[
                  styles.tabText,
                  activeTab === "doctor_reception" && styles.tabTextActive,
                ]}
                numberOfLines={1}
              >
                Doctor/Rec
              </Text>
            </TouchableOpacity>

            {/* Tab 2: Admin / HR */}
            <TouchableOpacity
              style={[
                styles.tabItem,
                activeTab === "admin_hr" && styles.tabItemActive,
              ]}
              onPress={() => handleTabChange("admin_hr")}
              activeOpacity={0.8}
            >
              <Ionicons
                name="mail-outline"
                size={13}
                color={
                  activeTab === "admin_hr" ? COLORS.blue : COLORS.textMuted
                }
                style={styles.tabIcon}
              />
              <Text
                style={[
                  styles.tabText,
                  activeTab === "admin_hr" && styles.tabTextActive,
                ]}
                numberOfLines={1}
              >
                Admin/HR
              </Text>
            </TouchableOpacity>

            {/* Tab 3: Staff */}
            <TouchableOpacity
              style={[
                styles.tabItem,
                activeTab === "staff" && styles.tabItemActive,
              ]}
              onPress={() => handleTabChange("staff")}
              activeOpacity={0.8}
            >
              <Ionicons
                name="people-outline"
                size={13}
                color={activeTab === "staff" ? COLORS.blue : COLORS.textMuted}
                style={styles.tabIcon}
              />
              <Text
                style={[
                  styles.tabText,
                  activeTab === "staff" && styles.tabTextActive,
                ]}
                numberOfLines={1}
              >
                Staff
              </Text>
            </TouchableOpacity>

            {/* Tab 4: Telecaller */}
            <TouchableOpacity
              style={[
                styles.tabItem,
                activeTab === "telecaller" && styles.tabItemActive,
              ]}
              onPress={() => handleTabChange("telecaller")}
              activeOpacity={0.8}
            >
              <Ionicons
                name="headset-outline"
                size={13}
                color={
                  activeTab === "telecaller" ? COLORS.blue : COLORS.textMuted
                }
                style={styles.tabIcon}
              />
              <Text
                style={[
                  styles.tabText,
                  activeTab === "telecaller" && styles.tabTextActive,
                ]}
                numberOfLines={1}
              >
                Telecaller
              </Text>
            </TouchableOpacity>
          </View>

          {/* Dynamic Tab Heading */}
          <Text style={styles.formHeading}>
            {activeTab === "doctor_reception" && "Doctor & Reception Sign In"}
            {activeTab === "admin_hr" && "Admin & HR Management Sign In"}
            {activeTab === "staff" && "Staff Attendance & Duty Check-In"}
            {activeTab === "telecaller" && "Telecaller & Calling Desk Login"}
          </Text>

          {/* Form Body */}
          {activeTab === "admin_hr" ? (
            /* Admin & HR: Username / ID & Password */
            <View style={styles.inputGroup}>
              <View style={styles.inputWrapper}>
                <Ionicons
                  name="person-circle-outline"
                  size={20}
                  color={COLORS.blue}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.textInput}
                  placeholder="Admin or HR Email"
                  placeholderTextColor={COLORS.textLight}
                  value={username}
                  onChangeText={setUsername}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>

              <View style={[styles.inputWrapper, { marginTop: 12 }]}>
                <Ionicons
                  name="lock-closed-outline"
                  size={19}
                  color={COLORS.blue}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={[styles.textInput, { flex: 1 }]}
                  placeholder="Password ('admin@123' or 'hr@123')"
                  placeholderTextColor={COLORS.textLight}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword(!showPassword)}
                  style={styles.eyeButton}
                >
                  <Ionicons
                    name={showPassword ? "eye-off-outline" : "eye-outline"}
                    size={19}
                    color={COLORS.textMuted}
                  />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.primaryButton}
                onPress={handleAdminHrLogin}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <Text style={styles.primaryButtonText}>
                    Sign In to Management
                  </Text>
                )}
              </TouchableOpacity>

              <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 12 }}>
                <TouchableOpacity onPress={() => openPwdModal("forgot")}>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: COLORS.blue }}>
                    Forgot Password? (Email)
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => openPwdModal("change")}>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: COLORS.textMuted }}>
                    Change Password
                  </Text>
                </TouchableOpacity>
              </View>

              <Modal
                visible={pwdModalMode !== null}
                transparent
                animationType="fade"
                onRequestClose={() => setPwdModalMode(null)}
              >
                <View style={{ flex: 1, backgroundColor: "rgba(15,23,42,0.55)", justifyContent: "center", padding: 20 }}>
                  <View style={{ backgroundColor: "#ffffff", borderRadius: 18, padding: 20, gap: 12 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <Text style={{ fontSize: 16, fontWeight: "800", color: COLORS.textDark }}>
                        {pwdModalMode === "forgot" ? "Forgot Password (Email)" : "Change Password"}
                      </Text>
                      <TouchableOpacity onPress={() => setPwdModalMode(null)}>
                        <Ionicons name="close" size={22} color={COLORS.textMuted} />
                      </TouchableOpacity>
                    </View>

                    <TextInput
                      style={[styles.inputWrapper, { paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 }]}
                      placeholder="Registered Admin / HR Email"
                      placeholderTextColor={COLORS.textLight}
                      value={pwdEmail}
                      onChangeText={setPwdEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                    />

                    {pwdModalMode === "forgot" && pwdStep === "EMAIL" ? (
                      <TouchableOpacity
                        style={styles.primaryButton}
                        onPress={handleSendResetEmail}
                        disabled={pwdLoading}
                      >
                        {pwdLoading ? (
                          <ActivityIndicator color={COLORS.white} />
                        ) : (
                          <Text style={styles.primaryButtonText}>Send Reset Code to Email</Text>
                        )}
                      </TouchableOpacity>
                    ) : (
                      <>
                        {pwdModalMode === "forgot" ? (
                          <TextInput
                            style={[styles.inputWrapper, { paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 }]}
                            placeholder="6-Digit Email Code"
                            placeholderTextColor={COLORS.textLight}
                            value={pwdCode}
                            onChangeText={setPwdCode}
                            keyboardType="number-pad"
                            maxLength={6}
                          />
                        ) : (
                          <TextInput
                            style={[styles.inputWrapper, { paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 }]}
                            placeholder="Current Password"
                            placeholderTextColor={COLORS.textLight}
                            value={pwdCurrent}
                            onChangeText={setPwdCurrent}
                            secureTextEntry
                          />
                        )}
                        <TextInput
                          style={[styles.inputWrapper, { paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 }]}
                          placeholder="New Password (min 6 chars)"
                          placeholderTextColor={COLORS.textLight}
                          value={pwdNew}
                          onChangeText={setPwdNew}
                          secureTextEntry
                        />
                        <TouchableOpacity
                          style={styles.primaryButton}
                          onPress={handleConfirmResetOrChange}
                          disabled={pwdLoading}
                        >
                          {pwdLoading ? (
                            <ActivityIndicator color={COLORS.white} />
                          ) : (
                            <Text style={styles.primaryButtonText}>Update Password</Text>
                          )}
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                </View>
              </Modal>
            </View>
          ) : step === "INPUT" ? (
            /* Step 1: Mobile Number Input */
            <View style={styles.inputGroup}>
              <View style={styles.inputWrapper}>
                <Ionicons
                  name="call-outline"
                  size={19}
                  color={COLORS.blue}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.textInput}
                  placeholder={
                    activeTab === "doctor_reception"
                      ? "Doctor / Reception Phone"
                      : activeTab === "staff"
                        ? "Staff Mobile Number"
                        : "Telecaller Mobile Number"
                  }
                  placeholderTextColor={COLORS.textLight}
                  value={mobileNumber}
                  onChangeText={setMobileNumber}
                  keyboardType="phone-pad"
                  maxLength={10}
                />
              </View>

              <TouchableOpacity
                style={styles.primaryButton}
                onPress={handleSendOtp}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <Text style={styles.primaryButtonText}>
                    Send Verification OTP
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            /* Step 2: OTP Verification */
            <View style={styles.inputGroup}>
              <View style={styles.inputWrapper}>
                <Ionicons
                  name="lock-closed-outline"
                  size={19}
                  color={COLORS.blue}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.textInput}
                  placeholder="Enter 4-digit OTP"
                  placeholderTextColor={COLORS.textLight}
                  value={otp}
                  onChangeText={setOtp}
                  keyboardType="number-pad"
                  maxLength={6}
                />
              </View>

              {/* Countdown Timer */}
              <View style={styles.timerRow}>
                <Text style={styles.timerLabel}>
                  OTP expires in{" "}
                  <Text style={styles.timerValue}>
                    {timer > 0 ? `${timer}s` : "Expired"}
                  </Text>
                </Text>
                {timer === 0 && (
                  <TouchableOpacity onPress={handleSendOtp} disabled={loading}>
                    <Text style={styles.resendText}>Resend OTP</Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Verify Button */}
              <TouchableOpacity
                style={styles.primaryButton}
                onPress={handleVerifyOtp}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <Text style={styles.primaryButtonText}>Verify &amp; Sign In</Text>
                )}
              </TouchableOpacity>

              {/* Change Mobile Number Link */}
              <TouchableOpacity
                style={styles.changePhoneButton}
                onPress={() => setStep("INPUT")}
              >
                <Text style={styles.changePhoneText}>Change Mobile Number</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Access Note at bottom of card */}
          <View style={styles.accessNoteContainer}>
            <Text style={styles.accessNoteTitle}>LOGIN ACCOUNTS ACCESS:</Text>
            <Text style={styles.accessNoteItem}>
              • Doctor, Staff &amp; Reception: Mobile Number OTP
            </Text>
            <Text style={styles.accessNoteItem}>
              • Admin &amp; HR: Email &amp; Password Sign In
            </Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.pageBg,
  },
  scrollContent: {
    paddingHorizontal: 18,
    justifyContent: "center",
    flexGrow: 1,
  },
  brandingContainer: {
    alignItems: "center",
    marginBottom: 20,
  },
  brandingContainerCompact: {
    alignItems: "center",
    marginBottom: 10,
    marginTop: 2,
  },
  logo: {
    width: 180,
    height: 140,
    marginBottom: 12,
  },
  logoCompact: {
    width: 110,
    height: 80,
    marginBottom: 6,
  },
  mainTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: COLORS.textDark,
    textAlign: "center",
  },
  mainTitleCompact: {
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.textDark,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 13,
    fontWeight: "500",
    color: COLORS.textMuted,
    marginTop: 4,
    textAlign: "center",
  },
  card: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 24,
    padding: 16,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 16,
    elevation: 3,
    borderWidth: 1,
    borderColor: "#eef2f6",
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: COLORS.tabContainerBg,
    borderRadius: 14,
    padding: 3,
    alignItems: "center",
  },
  tabItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 11,
  },
  tabItemActive: {
    backgroundColor: COLORS.white,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  tabIcon: {
    marginRight: 4,
  },
  tabText: {
    fontSize: 11,
    fontWeight: "600",
    color: COLORS.textMuted,
    textAlign: "center",
  },
  tabTextActive: {
    color: COLORS.blue,
    fontWeight: "700",
  },
  formHeading: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.textDark,
    textAlign: "center",
    marginTop: 22,
    marginBottom: 16,
  },
  inputGroup: {
    marginBottom: 10,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    height: 50,
    borderWidth: 1.2,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    backgroundColor: COLORS.white,
  },
  inputIcon: {
    marginRight: 10,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textDark,
  },
  eyeButton: {
    padding: 6,
  },
  timerRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 14,
    gap: 8,
  },
  timerLabel: {
    fontSize: 13,
    color: COLORS.textDark,
    fontWeight: "500",
  },
  timerValue: {
    color: COLORS.timerRed,
    fontWeight: "700",
  },
  resendText: {
    fontSize: 13,
    color: COLORS.blue,
    fontWeight: "700",
    textDecorationLine: "underline",
  },
  primaryButton: {
    backgroundColor: COLORS.blue,
    height: 48,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 18,
  },
  primaryButtonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "700",
  },
  changePhoneButton: {
    alignItems: "center",
    marginTop: 14,
    paddingVertical: 4,
  },
  changePhoneText: {
    color: COLORS.blue,
    fontSize: 14,
    fontWeight: "600",
  },
  accessNoteContainer: {
    marginTop: 24,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  accessNoteTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.textLight,
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  accessNoteItem: {
    fontSize: 12,
    color: COLORS.textMuted,
    lineHeight: 18,
  },
});
