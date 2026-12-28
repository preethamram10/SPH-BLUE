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
  Modal,
} from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { mergeAndSaveServerProfiles, patientFetch, savePatientSession } from "../../services/auth";

const COLORS = {
  blue: "#268ec8",
  green: "#a8ce3a",
  white: "#ffffff",
  textDark: "#1e293b",
  textMuted: "#64748b",
  textLight: "#94a3b8",
  border: "#e2e8f0",
  cardBg: "#ffffff",
  pageBg: "#f8fafc",
};

export default function PatientLoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [mobileNumber, setMobileNumber] = useState("");
  const [step, setStep] = useState<"INPUT" | "OTP" | "NEW_USER">("INPUT");
  const [otp, setOtp] = useState("1234");
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [showTermsModal, setShowTermsModal] = useState(false);

  const [fullName, setFullName] = useState("");
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);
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

  const handleSendOtp = async () => {
    const clean = mobileNumber.replace(/\D/g, "").slice(-10);
    if (clean.length !== 10) {
      Alert.alert("Invalid Number", "Please enter a valid 10-digit mobile number.");
      return;
    }
    if (!acceptedTerms) {
      Alert.alert("Terms & Conditions", "Please accept the Terms & Conditions to continue.");
      return;
    }

    try {
      setLoading(true);
      const res = await patientFetch("/patient-app/auth", {
        method: "POST",
        body: JSON.stringify({
          action: "send_otp",
          phone: clean,
        }),
      });
      if (!res.success) {
        Alert.alert("OTP Failed", res.error || "Unable to send OTP. Please try again.");
        return;
      }
      setOtp("1234");
      setStep("OTP");
    } catch (e: any) {
      Alert.alert("Network Error", e.message || "Unable to connect to server.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    const clean = mobileNumber.replace(/\D/g, "").slice(-10);
    if (otp.trim().length < 4) {
      Alert.alert("OTP Required", "Please enter 4-digit OTP.");
      return;
    }

    try {
      setLoading(true);
      const res = await patientFetch("/patient-app/auth", {
        method: "POST",
        body: JSON.stringify({
          action: "verify_otp",
          phone: clean,
          otp: otp.trim(),
        }),
      });

      if (!res.success) {
        Alert.alert("Verification Failed", res.error || "Invalid OTP.");
        return;
      }

      if (res.isNewUser) {
        setStep("NEW_USER");
        return;
      }

      if (res.token && res.patient) {
        await savePatientSession(res.token, res.patient);
        if (Array.isArray(res.profiles) && res.profiles.length > 0) {
          await mergeAndSaveServerProfiles(res.profiles);
        }
        router.replace("/(tabs)/dashboard");
      }
    } catch (e: any) {
      Alert.alert("Network Error", e.message || "Unable to connect to server.");
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterNewUser = async () => {
    const clean = mobileNumber.replace(/\D/g, "").slice(-10);
    if (clean.length !== 10) {
      Alert.alert("Invalid Number", "Please enter a valid 10-digit mobile number.");
      return;
    }
    if (!fullName.trim()) {
      Alert.alert("Name Required", "Please enter your full name.");
      return;
    }
    if (!address.trim()) {
      Alert.alert("Address Required", "Please enter your address.");
      return;
    }
    if (!acceptedTerms) {
      Alert.alert("Terms & Conditions", "Please accept the Terms & Conditions to register.");
      return;
    }

    try {
      setLoading(true);
      const res = await patientFetch("/patient-app/auth", {
        method: "POST",
        body: JSON.stringify({
          action: "register",
          phone: clean,
          name: fullName.trim(),
          address: address.trim(),
        }),
      });

      if (res.success && res.token && res.patient) {
        await savePatientSession(res.token, res.patient);
        router.replace("/(tabs)/dashboard");
      } else {
        Alert.alert("Registration Failed", res.error || "Could not complete registration.");
      }
    } catch (e: any) {
      Alert.alert("Network Error", e.message || "Unable to connect to server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            justifyContent: isKeyboardVisible ? "flex-start" : "center",
            paddingTop: isKeyboardVisible
              ? Math.max(insets.top + 6, 14)
              : Math.max(insets.top + 16, 32),
            paddingBottom: isKeyboardVisible
              ? Math.max(insets.bottom + 24, 36)
              : Math.max(insets.bottom + 84, 104),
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
            source={require("../../../assets/SH logo.png")}
            style={[styles.logo, isKeyboardVisible && styles.logoCompact]}
            resizeMode="contain"
          />
          {!isKeyboardVisible && (
            <Text style={styles.subtitle}>Classical Homeopathy • Holistic Care</Text>
          )}
        </View>

        {/* Login / Registration Card */}
        <View style={styles.card}>
          <Text style={styles.formHeading}>
            {step === "INPUT"
              ? "Sign In"
              : step === "OTP"
                ? "Verify Mobile OTP"
                : "New User Registration"}
          </Text>

          {step === "INPUT" && (
            <View style={styles.inputGroup}>
              <View style={styles.inputWrapper}>
                <Ionicons
                  name="call-outline"
                  size={19}
                  color={COLORS.blue}
                  style={styles.inputIcon}
                />
                <Text style={styles.countryCode}>+91</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="Enter Mobile Number"
                  placeholderTextColor={COLORS.textLight}
                  value={mobileNumber}
                  onChangeText={(t) => setMobileNumber(t.replace(/\D/g, "").slice(0, 10))}
                  keyboardType="phone-pad"
                  maxLength={10}
                />
              </View>

              {/* Terms & Conditions */}
              <View style={styles.termsRow}>
                <TouchableOpacity
                  onPress={() => setAcceptedTerms((v) => !v)}
                  style={styles.checkboxHit}
                  activeOpacity={0.75}
                >
                  <Ionicons
                    name={acceptedTerms ? "checkbox" : "square-outline"}
                    size={20}
                    color={acceptedTerms ? COLORS.blue : COLORS.textLight}
                  />
                </TouchableOpacity>
                <Text style={styles.termsText}>
                  I agree to the{" "}
                  <Text style={styles.termsLink} onPress={() => setShowTermsModal(true)}>
                    Terms &amp; Conditions
                  </Text>{" "}
                  and Privacy Policy.
                </Text>
              </View>

              <TouchableOpacity
                style={styles.primaryButton}
                onPress={handleSendOtp}
                disabled={loading}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryButtonText}>Continue</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.registerLinkRow}
                onPress={() => setStep("NEW_USER")}
              >
                <Text style={styles.registerPrompt}>New to Spiritual Homeopathy? </Text>
                <Text style={styles.registerLink}>Register New User</Text>
              </TouchableOpacity>
            </View>
          )}

          {step === "OTP" && (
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

              <Text style={styles.otpHint}>OTP sent to +91 {mobileNumber}</Text>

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

              <TouchableOpacity
                style={styles.changePhoneButton}
                onPress={() => setStep("INPUT")}
              >
                <Text style={styles.changePhoneText}>Change Mobile Number</Text>
              </TouchableOpacity>
            </View>
          )}

          {step === "NEW_USER" && (
            <View style={styles.inputGroup}>
              <View style={[styles.inputWrapper, { marginBottom: 12 }]}>
                <Ionicons
                  name="person-outline"
                  size={19}
                  color={COLORS.blue}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.textInput}
                  placeholder="Full Name *"
                  placeholderTextColor={COLORS.textLight}
                  value={fullName}
                  onChangeText={setFullName}
                />
              </View>

              <View style={[styles.inputWrapper, { marginBottom: 14 }]}>
                <Ionicons
                  name="call-outline"
                  size={19}
                  color={COLORS.blue}
                  style={styles.inputIcon}
                />
                <Text style={styles.countryCode}>+91</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="Mobile Number *"
                  placeholderTextColor={COLORS.textLight}
                  value={mobileNumber}
                  onChangeText={(t) => setMobileNumber(t.replace(/\D/g, "").slice(0, 10))}
                  keyboardType="phone-pad"
                  maxLength={10}
                />
              </View>

              <View style={styles.inputWrapper}>
                <Ionicons
                  name="location-outline"
                  size={19}
                  color={COLORS.blue}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.textInput}
                  placeholder="Enter Address *"
                  placeholderTextColor={COLORS.textLight}
                  value={address}
                  onChangeText={setAddress}
                />
              </View>

              {/* Terms & Conditions */}
              <View style={styles.termsRow}>
                <TouchableOpacity
                  onPress={() => setAcceptedTerms((v) => !v)}
                  style={styles.checkboxHit}
                  activeOpacity={0.75}
                >
                  <Ionicons
                    name={acceptedTerms ? "checkbox" : "square-outline"}
                    size={20}
                    color={acceptedTerms ? COLORS.blue : COLORS.textLight}
                  />
                </TouchableOpacity>
                <Text style={styles.termsText}>
                  I accept the{" "}
                  <Text style={styles.termsLink} onPress={() => setShowTermsModal(true)}>
                    Terms &amp; Conditions
                  </Text>
                </Text>
              </View>

              <TouchableOpacity
                style={styles.primaryButton}
                onPress={handleRegisterNewUser}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <Text style={styles.primaryButtonText}>Register &amp; Continue</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.changePhoneButton}
                onPress={() => setStep("INPUT")}
              >
                <Text style={styles.changePhoneText}>Already Registered? Sign In</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Terms & Conditions Modal */}
      <Modal
        visible={showTermsModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowTermsModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Terms &amp; Conditions</Text>
              <TouchableOpacity onPress={() => setShowTermsModal(false)}>
                <Ionicons name="close" size={22} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalBody}>
              <Text style={styles.modalText}>
                1. Your mobile number and health records are used solely for managing your appointments, prescriptions, diet plans, and clinic communication at Spiritual Homeopathy Clinics.{"\n\n"}
                2. Appointment slots and follow-up schedules are subject to doctor availability at your chosen clinic branch.{"\n\n"}
                3. By continuing, you consent to receive appointment, receipt, and prescription notifications from Spiritual Homeopathy Clinics.
              </Text>
            </ScrollView>
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => {
                setAcceptedTerms(true);
                setShowTermsModal(false);
              }}
            >
              <Text style={styles.primaryButtonText}>Accept &amp; Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
    justifyContent: "flex-start",
    flexGrow: 1,
  },
  brandingContainer: {
    alignItems: "center",
    marginBottom: 10,
  },
  brandingContainerCompact: {
    alignItems: "center",
    marginBottom: 6,
    marginTop: 0,
  },
  logo: {
    width: 132,
    height: 52,
    marginBottom: 4,
  },
  logoCompact: {
    width: 90,
    height: 38,
    marginBottom: 4,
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
    padding: 18,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 16,
    elevation: 3,
    borderWidth: 1,
    borderColor: "#eef2f6",
  },
  formHeading: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.textDark,
    textAlign: "center",
    marginTop: 6,
    marginBottom: 16,
  },
  inputGroup: {
    marginBottom: 4,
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
    marginRight: 8,
  },
  countryCode: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.textDark,
    marginRight: 8,
    paddingRight: 8,
    borderRightWidth: 1,
    borderRightColor: COLORS.border,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textDark,
  },
  termsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 14,
    gap: 8,
  },
  checkboxHit: {
    padding: 2,
  },
  termsText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.textMuted,
    lineHeight: 17,
  },
  termsLink: {
    color: COLORS.blue,
    fontWeight: "700",
    textDecorationLine: "underline",
  },
  otpHint: {
    fontSize: 12,
    color: COLORS.textMuted,
    textAlign: "center",
    marginTop: 12,
    fontWeight: "500",
  },
  primaryButton: {
    backgroundColor: COLORS.blue,
    borderRadius: 12,
    height: 50,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 16,
  },
  primaryButtonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "700",
  },
  registerLinkRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 16,
  },
  registerPrompt: {
    fontSize: 12.5,
    color: COLORS.textMuted,
  },
  registerLink: {
    fontSize: 12.5,
    fontWeight: "700",
    color: COLORS.blue,
  },
  changePhoneButton: {
    marginTop: 14,
    alignItems: "center",
  },
  changePhoneText: {
    color: COLORS.blue,
    fontSize: 13,
    fontWeight: "600",
  },
  locationLabel: {
    fontSize: 12.5,
    fontWeight: "700",
    color: COLORS.textDark,
    marginBottom: 8,
  },
  branchRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  branchChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.pageBg,
  },
  branchChipActive: {
    backgroundColor: COLORS.blue,
    borderColor: COLORS.blue,
  },
  branchChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.textDark,
  },
  branchChipTextActive: {
    color: COLORS.white,
    fontWeight: "700",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    maxHeight: "70%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: COLORS.textDark,
  },
  modalBody: {
    maxHeight: 260,
  },
  modalText: {
    fontSize: 13.5,
    color: COLORS.textMuted,
    lineHeight: 21,
  },
});
