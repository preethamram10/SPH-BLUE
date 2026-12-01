import React, { useState, useEffect } from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, getUserRole, getActiveStaff } from "../../services/auth";

export interface MobilePhoneLogItem {
  id: string;
  previousPhone: string;
  newPhone: string;
  changedByRole: "RECEPTION" | "HR" | "ADMIN";
  changedByName?: string;
  changedAt: string;
  displayDateTime: string;
}

interface PatientMenuAndMobileModalProps {
  menuVisible: boolean;
  mobileModalVisible: boolean;
  regId: string;
  patientName: string;
  currentPhone: string;
  roleOverride?: "RECEPTION" | "HR" | "ADMIN";
  onCloseMenu: () => void;
  onOpenMobileModal: () => void;
  onCloseMobileModal: () => void;
  onSuccess: (newPhone: string, phoneLogs?: MobilePhoneLogItem[]) => void;
}

export const PatientMenuAndMobileModal: React.FC<PatientMenuAndMobileModalProps> = ({
  menuVisible,
  mobileModalVisible,
  regId,
  patientName,
  currentPhone,
  roleOverride,
  onCloseMenu,
  onOpenMobileModal,
  onCloseMobileModal,
  onSuccess,
}) => {
  const [newPhone, setNewPhone] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (mobileModalVisible) {
      setNewPhone("");
    }
  }, [mobileModalVisible]);

  const cleanOld = String(currentPhone || "").replace(/\D/g, "").slice(-10);

  const handleSave = async () => {
    const digits = newPhone.replace(/\D/g, "").slice(-10);
    if (digits.length !== 10) {
      Alert.alert("Invalid Mobile", "Please enter a valid 10-digit mobile number.");
      return;
    }
    if (digits === cleanOld) {
      Alert.alert("Same Number", "New mobile number must be different from the current number.");
      return;
    }

    try {
      setSaving(true);
      const [storedRole, activeStaff] = await Promise.all([getUserRole(), getActiveStaff()]);
      const rawRole = String(roleOverride || storedRole || activeStaff?.role || "RECEPTION").toUpperCase();
      const changedByRole =
        rawRole === "ADMIN" || rawRole === "SUPER_ADMIN"
          ? "ADMIN"
          : rawRole === "HR"
            ? "HR"
            : "RECEPTION";

      const res = await apiFetch<any>("/reception/patients/manage", {
        method: "POST",
        body: JSON.stringify({
          action: "UPDATE_PHONE",
          regId,
          newPhone: digits,
          oldPhone: cleanOld,
          patientName,
          changedByRole,
          changedByName: activeStaff?.name || undefined,
        }),
      });

      if (!res?.success) {
        Alert.alert("Update Failed", res?.error || "Unable to update mobile number.");
        return;
      }

      Alert.alert(
        "Mobile Number Updated",
        `Old number disconnected. ${patientName} (${regId}) is now linked to +91 ${digits}.`
      );
      onSuccess(digits, Array.isArray(res.phoneLogs) ? res.phoneLogs : undefined);
      onCloseMobileModal();
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to update mobile number.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {/* 3-Dots Action Menu */}
      <Modal
        visible={menuVisible}
        transparent
        animationType="fade"
        onRequestClose={onCloseMenu}
      >
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onCloseMenu}>
          <View style={styles.menuCard} onStartShouldSetResponder={() => true}>
            <Text style={styles.menuTitle} numberOfLines={1}>
              {patientName} • {regId}
            </Text>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => {
                onCloseMenu();
                onOpenMobileModal();
              }}
            >
              <Ionicons name="call-outline" size={18} color="#0284c7" />
              <Text style={styles.menuItemText}>Change Mobile Number</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuCancel} onPress={onCloseMenu}>
              <Text style={styles.menuCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Change Mobile Number Popup */}
      <Modal
        visible={mobileModalVisible}
        transparent
        animationType="fade"
        onRequestClose={onCloseMobileModal}
      >
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={onCloseMobileModal}
        >
          <View style={styles.modalCard} onStartShouldSetResponder={() => true}>
            <View style={styles.header}>
              <View style={styles.iconCircle}>
                <Ionicons name="call" size={18} color="#0284c7" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>Change Mobile Number</Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {patientName} • ID: {regId}
                </Text>
              </View>
              <TouchableOpacity onPress={onCloseMobileModal} style={styles.closeBtn}>
                <Ionicons name="close" size={18} color="#475569" />
              </TouchableOpacity>
            </View>

            <View style={styles.warnBox}>
              <Text style={styles.warnText}>
                Old number ({cleanOld ? `+91 ${cleanOld}` : "N/A"}) will be disconnected from{" "}
                {regId}. Patient ID, prescriptions, and history will continue on the new number.
              </Text>
            </View>

            <Text style={styles.inputLabel}>New 10-Digit Mobile Number *</Text>
            <View style={styles.inputRow}>
              <Text style={styles.prefix}>+91</Text>
              <TextInput
                value={newPhone}
                onChangeText={(t) => setNewPhone(t.replace(/\D/g, "").slice(0, 10))}
                placeholder="Enter 10-digit mobile number"
                placeholderTextColor="#94a3b8"
                keyboardType="phone-pad"
                maxLength={10}
                style={styles.input}
                autoFocus
              />
            </View>

            <View style={styles.actions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={onCloseMobileModal}
                disabled={saving}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleSave}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.saveText}>Update Mobile</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    padding: 20,
  },
  menuCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 8,
  },
  menuTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748b",
    paddingHorizontal: 4,
    marginBottom: 2,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
  },
  menuItemText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
  },
  menuCancel: {
    paddingVertical: 10,
    alignItems: "center",
    borderRadius: 10,
    backgroundColor: "#f8fafc",
  },
  menuCancelText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#64748b",
  },
  modalCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#e0f2fe",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  sub: { fontSize: 11.5, fontWeight: "600", color: "#64748b", marginTop: 1 },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  warnBox: {
    backgroundColor: "#fffbeb",
    borderWidth: 1,
    borderColor: "#fde68a",
    borderRadius: 10,
    padding: 10,
  },
  warnText: { fontSize: 11.5, fontWeight: "600", color: "#92400e", lineHeight: 16 },
  inputLabel: { fontSize: 12, fontWeight: "800", color: "#334155" },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#ffffff",
  },
  prefix: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: "#f8fafc",
    borderRightWidth: 1,
    borderRightColor: "#e2e8f0",
    fontSize: 13,
    fontWeight: "800",
    color: "#64748b",
  },
  input: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
  },
  actions: { flexDirection: "row", gap: 10, marginTop: 4 },
  cancelBtn: {
    flex: 1,
    backgroundColor: "#f1f5f9",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  cancelText: { fontSize: 13, fontWeight: "700", color: "#334155" },
  saveBtn: {
    flex: 1.5,
    backgroundColor: "#0284c7",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  saveText: { fontSize: 13, fontWeight: "800", color: "#ffffff" },
});

