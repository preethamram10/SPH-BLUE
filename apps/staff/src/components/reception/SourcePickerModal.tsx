import React, { useState } from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch, getUserRole, getActiveStaff } from "../../services/auth";

export interface MobileSourceLogItem {
  id: string;
  previousSource: string;
  newSource: string;
  changedByRole: "RECEPTION" | "HR" | "ADMIN";
  changedByName?: string;
  changedAt: string;
  displayDateTime: string;
}

export const MOBILE_SOURCE_OPTIONS = [
  "Old Patient",
  "Referral",
  "Google",
  "Google Search",
  "Youtube",
  "Walk-in",
  "Practo",
  "Facebook",
  "Instagram",
  "Patient App",
];

export function formatMobileSourceRole(role?: string): string {
  const r = String(role || "").toUpperCase();
  if (r === "ADMIN" || r === "SUPER_ADMIN") return "Admin";
  if (r === "HR") return "HR";
  return "Reception";
}

export function isMobileStaffSourceLocked(item: {
  sourceLockedForStaff?: boolean;
  sourceLogs?: MobileSourceLogItem[];
}): boolean {
  if (item?.sourceLockedForStaff) return true;
  return (item?.sourceLogs || []).some(
    (l) => l.changedByRole === "RECEPTION" || l.changedByRole === "HR"
  );
}

interface SourcePickerModalProps {
  visible: boolean;
  patientName: string;
  regId: string;
  phone: string;
  currentSource: string;
  roleOverride?: "RECEPTION" | "HR" | "ADMIN";
  onClose: () => void;
  onSuccess: (result: {
    source: string;
    sourceLogs?: MobileSourceLogItem[];
    sourceLockedForStaff?: boolean;
  }) => void;
}

export const SourcePickerModal: React.FC<SourcePickerModalProps> = ({
  visible,
  patientName,
  regId,
  phone,
  currentSource,
  roleOverride,
  onClose,
  onSuccess,
}) => {
  const [saving, setSaving] = useState(false);

  const handleSelect = async (nextSource: string) => {
    if (nextSource === currentSource) {
      onClose();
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

      const res = await apiFetch<any>("/reception/appointments", {
        method: "PATCH",
        body: JSON.stringify({
          action: "UPDATE_SOURCE",
          regId,
          phone,
          patientName,
          source: nextSource,
          changedByRole,
          changedByName: activeStaff?.name || undefined,
        }),
      });

      if (!res?.success) {
        Alert.alert(
          res?.locked ? "Source Locked" : "Update Failed",
          res?.error || "Unable to update patient source."
        );
        onClose();
        return;
      }

      onSuccess({
        source: nextSource,
        sourceLogs: Array.isArray(res.sourceLogs) ? res.sourceLogs : undefined,
        sourceLockedForStaff: Boolean(res.sourceLockedForStaff),
      });
      onClose();
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to update source.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose}>
        <View style={styles.card} onStartShouldSetResponder={() => true}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Change Patient Source</Text>
              <Text style={styles.sub} numberOfLines={1}>
                {patientName} • {regId}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={18} color="#475569" />
            </TouchableOpacity>
          </View>

          {saving ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="small" color="#0284c7" />
              <Text style={styles.loadingText}>Updating source...</Text>
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>
              <View style={{ gap: 6 }}>
                {MOBILE_SOURCE_OPTIONS.map((opt) => {
                  const active = opt === currentSource;
                  return (
                    <TouchableOpacity
                      key={opt}
                      style={[styles.optionRow, active && styles.optionRowActive]}
                      onPress={() => handleSelect(opt)}
                    >
                      <Text style={[styles.optionText, active && styles.optionTextActive]}>
                        {opt}
                      </Text>
                      {active ? (
                        <Ionicons name="checkmark-circle" size={16} color="#0284c7" />
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          )}
        </View>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
    gap: 8,
  },
  title: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  sub: { fontSize: 11.5, fontWeight: "600", color: "#64748b", marginTop: 2 },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingBox: {
    paddingVertical: 24,
    alignItems: "center",
    gap: 8,
  },
  loadingText: { fontSize: 12, fontWeight: "600", color: "#64748b" },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  optionRowActive: {
    backgroundColor: "#f0f9ff",
    borderColor: "#0284c7",
  },
  optionText: { fontSize: 13, fontWeight: "700", color: "#334155" },
  optionTextActive: { color: "#0284c7", fontWeight: "800" },
});
