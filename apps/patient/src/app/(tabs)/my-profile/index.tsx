import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Modal,
  Linking,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import {
  clearPatientSession,
  getPatientProfile,
  getSavedPatientProfiles,
  patientFetch,
  PatientSessionProfile,
  SavedPatientProfile,
  syncPatientProfilesFromServer,
} from "../../../services/auth";

export default function MyProfileScreen() {
  const router = useRouter();
  const [profile, setProfile] = useState<PatientSessionProfile | null>(null);
  const [savedProfiles, setSavedProfiles] = useState<SavedPatientProfile[]>([]);
  const [rewardPoints, setRewardPoints] = useState(0);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [infoModal, setInfoModal] = useState<"PERSONAL" | "PRIVACY" | "HELP" | "ABOUT" | null>(
    null
  );

  useFocusEffect(
    useCallback(() => {
      getPatientProfile().then((prof) => {
        setProfile(prof);
        syncPatientProfilesFromServer(prof?.phone).then(setSavedProfiles);
        const qs = prof?.phone ? `?phone=${encodeURIComponent(prof.phone)}` : "";
        patientFetch<any>(`/patient-app/rewards${qs}`)
          .then((res) => {
            if (res?.success && res.wallet) {
              setRewardPoints(Number(res.wallet.activePoints || 0));
            }
          })
          .catch(() => {});
      });
      getSavedPatientProfiles().then(setSavedProfiles);
    }, [])
  );

  const handleDeleteAccount = () => {
    if (deletingAccount) return;
    Alert.alert(
      "Delete Account",
      "Your Patient App account will be deleted after 1 hour.\n\nYour clinic visit history, diet plans, and medical records will remain safely saved on our server. If you log in again later, you will need to register and enter your details again.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Account",
          style: "destructive",
          onPress: async () => {
            try {
              setDeletingAccount(true);
              const phone = profile?.phone || "";
              if (phone) {
                await patientFetch<any>("/patient-app/auth", {
                  method: "POST",
                  body: JSON.stringify({ action: "delete_account", phone }),
                });
              }
              await clearPatientSession();
              router.replace("/(auth)/login");
            } catch (err: any) {
              Alert.alert(
                "Delete Account",
                err?.message || "Unable to schedule account deletion. Please try again."
              );
            } finally {
              setDeletingAccount(false);
            }
          },
        },
      ]
    );
  };

  const handleLogout = () => {
    Alert.alert("Logout", "Are you sure you want to sign out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Logout",
        style: "destructive",
        onPress: async () => {
          await clearPatientSession();
          router.replace("/(auth)/login");
        },
      },
    ]);
  };

  const initials = (profile?.patientName || "P")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");

  const quickAccess = [
    {
      label: "Appointments",
      sub: "Visits & Follow-ups",
      icon: "calendar-outline" as const,
      color: "#65a30d",
      bg: "#f7fee7",
      onPress: () => router.push("/my-appointments" as any),
    },
    {
      label: "My Wallet",
      sub: "Points & Credits",
      icon: "wallet-outline" as const,
      color: "#0284c7",
      bg: "#f0f9ff",
      onPress: () => router.push("/rewards" as any),
    },
    {
      label: "Shared Media",
      sub: "Doctor Links & Guides",
      icon: "play-circle-outline" as const,
      color: "#db2777",
      bg: "#fdf2f8",
      onPress: () => router.push("/shared-media" as any),
    },
  ];

  const menuItems = [
    {
      label: "Personal Info",
      sub: "Name, mobile, address & saved profiles",
      icon: "account-outline" as const,
      color: "#0284c7",
      bg: "#f0f9ff",
      onPress: () => setInfoModal("PERSONAL"),
    },
    {
      label: "Diet Plan",
      sub: "Your personalized 30-day care plan",
      icon: "heart-pulse" as const,
      color: "#db2777",
      bg: "#fdf2f8",
      onPress: () => router.push("/diet-plan" as any),
    },
    {
      label: "My Packages",
      sub: "Validity, visits & payment balance",
      icon: "package-variant-closed" as const,
      color: "#0284c7",
      bg: "#f0f9ff",
      onPress: () => router.push("/packages" as any),
    },
    {
      label: "Rewards",
      sub: "Points, referrals & wallet benefits",
      icon: "gift-outline" as const,
      color: "#d97706",
      bg: "#fef9e7",
      onPress: () => router.push("/rewards" as any),
    },
    {
      label: "Privacy & Security",
      sub: "Data protection & OTP security",
      icon: "shield-check-outline" as const,
      color: "#059669",
      bg: "#ecfdf5",
      onPress: () => setInfoModal("PRIVACY"),
    },
    {
      label: "Help & Support",
      sub: "Talk to our clinic support desk",
      icon: "headset" as const,
      color: "#0284c7",
      bg: "#f0f9ff",
      onPress: () => setInfoModal("HELP"),
    },
    {
      label: "About Us",
      sub: "Spiritual Homeopathy Clinics",
      icon: "information-outline" as const,
      color: "#65a30d",
      bg: "#f7fee7",
      onPress: () => setInfoModal("ABOUT"),
    },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* Home-style Top Header */}
      <View style={styles.topHeader}>
        <Image
          source={require("../../../../assets/SH logo.png")}
          style={styles.headerLogo}
          resizeMode="contain"
        />
        <TouchableOpacity
          style={styles.pointsPill}
          activeOpacity={0.8}
          onPress={() => router.push("/rewards" as any)}
        >
          <Ionicons name="wallet-outline" size={13} color="#0369a1" />
          <Text style={styles.pointsText}>{rewardPoints} pts</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Profile Hero Card */}
        <View style={styles.profileCard}>
          <View style={styles.avatarRing}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarText}>{initials || "P"}</Text>
            </View>
          </View>

          <View style={styles.profileInfo}>
            <View style={styles.nameBadgeRow}>
              <Text style={styles.name} numberOfLines={1}>
                {profile?.patientName || "Patient"}
              </Text>
              <Ionicons name="checkmark-circle" size={16} color="#268ec8" />
            </View>

            <View style={styles.phoneRow}>
              <Ionicons name="call-outline" size={13} color="#268ec8" />
              <Text style={styles.phoneText}>
                {profile?.phone ? `+91 ${profile.phone}` : "Mobile on record"}
              </Text>
            </View>

            {(profile?.registrationId || savedProfiles[0]?.registrationId) ? (
              <View style={styles.idPill}>
                <Ionicons name="card-outline" size={12} color="#0369a1" />
                <Text style={styles.idPillText}>
                  ID: {profile?.registrationId || savedProfiles[0]?.registrationId}
                </Text>
              </View>
            ) : null}

            {profile?.address ? (
              <View style={styles.phoneRow}>
                <Ionicons name="location-outline" size={13} color="#7ea831" />
                <Text style={styles.addressText} numberOfLines={1}>
                  {profile.address}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Quick Access (3 Sleek Elevated Cards) */}
        <View style={styles.sectionBlock}>
          <View style={styles.accentHeadingRow}>
            <View style={styles.accentBar} />
            <Text style={styles.sectionTitle}>Quick Access</Text>
          </View>

          <View style={styles.quickCardsRow}>
            {quickAccess.map((item) => (
              <TouchableOpacity
                key={item.label}
                style={styles.quickTile}
                activeOpacity={0.78}
                onPress={item.onPress}
              >
                <View style={[styles.quickIconCircle, { backgroundColor: item.bg }]}>
                  <Ionicons name={item.icon} size={24} color={item.color} />
                </View>
                <Text style={styles.quickLabel} numberOfLines={1}>
                  {item.label}
                </Text>
                <Text style={styles.quickSub} numberOfLines={1}>
                  {item.sub}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Menu List */}
        <View style={styles.sectionBlock}>
          <View style={styles.accentHeadingRow}>
            <View style={styles.accentBar} />
            <Text style={styles.sectionTitle}>Account &amp; More</Text>
          </View>

          <View style={styles.menuCard}>
            {menuItems.map((item, idx) => (
              <TouchableOpacity
                key={item.label}
                style={[styles.menuRow, idx > 0 && styles.menuRowBorder]}
                activeOpacity={0.75}
                onPress={item.onPress}
              >
                <View style={styles.menuLeft}>
                  <View style={[styles.menuIconBox, { backgroundColor: item.bg }]}>
                    <MaterialCommunityIcons name={item.icon} size={19} color={item.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.menuLabel}>{item.label}</Text>
                    <Text style={styles.menuSub} numberOfLines={1}>
                      {item.sub}
                    </Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={17} color="#94a3b8" />
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Delete Account */}
        <TouchableOpacity
          style={[styles.deleteAccountBtn, deletingAccount && { opacity: 0.6 }]}
          activeOpacity={0.82}
          disabled={deletingAccount}
          onPress={handleDeleteAccount}
        >
          <Ionicons name="trash-outline" size={18} color="#dc2626" />
          <Text style={styles.deleteAccountText}>
            {deletingAccount ? "Scheduling Deletion..." : "Delete Account"}
          </Text>
        </TouchableOpacity>

        {/* Logout */}
        <TouchableOpacity style={styles.logoutBtn} activeOpacity={0.82} onPress={handleLogout}>
          <MaterialCommunityIcons name="logout" size={18} color="#dc2626" />
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Info Modals */}
      <Modal
        visible={infoModal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setInfoModal(null)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setInfoModal(null)}
        >
          <View style={styles.modalCard} onStartShouldSetResponder={() => true}>
            {infoModal === "PERSONAL" && (
              <>
                <Text style={styles.modalTitle}>Personal Info</Text>
                <View style={styles.infoRow}>
                  <Text style={styles.infoKey}>Patient ID</Text>
                  <Text style={styles.infoVal}>
                    {profile?.registrationId || savedProfiles[0]?.registrationId || "—"}
                  </Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoKey}>Name</Text>
                  <Text style={styles.infoVal}>{profile?.patientName || "—"}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoKey}>Mobile</Text>
                  <Text style={styles.infoVal}>
                    {profile?.phone ? `+91 ${profile.phone}` : "—"}
                  </Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoKey}>Address</Text>
                  <Text style={styles.infoVal}>{profile?.address || "—"}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoKey}>Saved Profiles</Text>
                  <Text style={styles.infoVal}>{savedProfiles.length}</Text>
                </View>
              </>
            )}

            {infoModal === "PRIVACY" && (
              <>
                <Text style={styles.modalTitle}>Privacy &amp; Security</Text>
                <Text style={styles.modalBody}>
                  Your mobile number, consultation records, and appointment tokens are encrypted
                  and stored securely. Only you can access your Patient App account via OTP
                  verification.
                </Text>
              </>
            )}

            {infoModal === "HELP" && (
              <>
                <Text style={styles.modalTitle}>Help &amp; Support</Text>
                <Text style={styles.modalBody}>
                  Need assistance with an appointment, medicine refill, or diet plan? Reach our
                  clinic desk directly:
                </Text>
                <TouchableOpacity
                  style={styles.supportActionBtn}
                  onPress={() => Linking.openURL("tel:+919000000001")}
                >
                  <Ionicons name="call-outline" size={16} color="#ffffff" />
                  <Text style={styles.supportActionText}>Call Clinic Support</Text>
                </TouchableOpacity>
              </>
            )}

            {infoModal === "ABOUT" && (
              <>
                <Text style={styles.modalTitle}>About Spiritual Homeopathy</Text>
                <Text style={styles.modalBody}>
                  Spiritual Homeopathy provides classical, individualized homeopathic care across
                  KPHB, Chandanagar, Dilshuknagar, and Nallagandla branches with holistic follow-up
                  and nutrition guidance.
                </Text>
              </>
            )}

            <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setInfoModal(null)}>
              <Text style={styles.modalCloseText}>Close</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f8fafc" },
  topHeader: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  headerLogo: {
    width: 145,
    height: 36,
  },
  pointsPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#fef9e7",
    borderWidth: 1,
    borderColor: "#fde68a",
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 20,
  },
  pointsText: { fontSize: 12, fontWeight: "700", color: "#92400e" },
  content: { padding: 16, gap: 18, paddingBottom: 32 },
  profileCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 15,
    borderWidth: 1,
    borderColor: "#e2edf7",
    shadowColor: "#268ec8",
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 2,
  },
  avatarRing: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#d9f99d",
    padding: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarCircle: {
    width: "100%",
    height: "100%",
    borderRadius: 29,
    backgroundColor: "#f7fee7",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 21, fontWeight: "800", color: "#3f6212" },
  profileInfo: { flex: 1, gap: 4 },
  nameBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  name: { fontSize: 18, fontWeight: "800", color: "#0f172a", flexShrink: 1 },
  phoneRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  phoneText: { fontSize: 13, fontWeight: "600", color: "#475569" },
  idPill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    backgroundColor: "#e0f2fe",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginTop: 2,
  },
  idPillText: { fontSize: 11, fontWeight: "800", color: "#0369a1" },
  addressText: { fontSize: 12, color: "#64748b", flex: 1 },
  sectionBlock: { gap: 10 },
  accentHeadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  accentBar: {
    width: 3.5,
    height: 18,
    borderRadius: 2,
    backgroundColor: "#268ec8",
  },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: "#1e293b" },
  quickCardsRow: {
    flexDirection: "row",
    gap: 10,
  },
  quickTile: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#eef2f6",
    shadowColor: "#0f172a",
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 8,
    elevation: 2,
  },
  quickIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  quickLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: "#1e293b",
    textAlign: "center",
  },
  quickSub: {
    fontSize: 10,
    fontWeight: "500",
    color: "#64748b",
    textAlign: "center",
  },
  menuCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#eef2f6",
    overflow: "hidden",
    shadowColor: "#0f172a",
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 10,
    elevation: 2,
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  menuRowBorder: {
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  menuLeft: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  menuIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  menuLabel: { fontSize: 14, fontWeight: "700", color: "#1e293b" },
  menuSub: { fontSize: 11.5, color: "#64748b", marginTop: 1 },
  deleteAccountBtn: {
    backgroundColor: "#fef2f2",
    borderRadius: 16,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#fecaca",
    marginBottom: 10,
  },
  deleteAccountText: { color: "#b91c1c", fontSize: 14, fontWeight: "800" },
  logoutBtn: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#fecaca",
    shadowColor: "#0f172a",
    shadowOpacity: 0.03,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 1,
  },
  logoutText: { color: "#dc2626", fontSize: 14, fontWeight: "800" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "center",
    paddingHorizontal: 22,
  },
  modalCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 18,
    gap: 10,
  },
  modalTitle: { fontSize: 17, fontWeight: "800", color: "#1e293b" },
  modalBody: { fontSize: 13, color: "#475569", lineHeight: 19 },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  infoKey: { fontSize: 13, fontWeight: "600", color: "#64748b" },
  infoVal: { fontSize: 13, fontWeight: "700", color: "#1e293b", flex: 1, textAlign: "right" },
  supportActionBtn: {
    backgroundColor: "#8ab82d",
    borderRadius: 12,
    paddingVertical: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 4,
  },
  supportActionText: { color: "#ffffff", fontSize: 13.5, fontWeight: "800" },
  modalCloseBtn: {
    backgroundColor: "#f1f5f9",
    borderRadius: 11,
    paddingVertical: 10,
    alignItems: "center",
    marginTop: 4,
  },
  modalCloseText: { fontSize: 13.5, fontWeight: "700", color: "#334155" },
});
