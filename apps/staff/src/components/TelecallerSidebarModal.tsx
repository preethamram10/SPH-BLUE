import React from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Pressable,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { confirmLogout } from "../services/auth";

export type TelecallerMenuId =
  | "dashboard"
  | "followups"
  | "log_call"
  | "logged_calls"
  | "book_appointment"
  | "daily_activities"
  | "punch"
  | "working_hours";

interface TelecallerSidebarModalProps {
  visible: boolean;
  onClose: () => void;
  activeId: TelecallerMenuId;
  onSelect: (id: TelecallerMenuId) => void;
  onLogout: () => void;
  name: string;
  telecallerId: string;
  branch: string;
}

const MENU_ITEMS: { id: TelecallerMenuId; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: "dashboard", label: "Dashboard", icon: "grid-outline" },
  { id: "followups", label: "Follow-ups", icon: "calendar-outline" },
  { id: "log_call", label: "Log Updates", icon: "create-outline" },
  { id: "logged_calls", label: "Logged Calls", icon: "call-outline" },
  { id: "book_appointment", label: "Book Appointments", icon: "calendar-number-outline" },
  { id: "daily_activities", label: "Daily Activities", icon: "pulse-outline" },
  { id: "punch", label: "Punch In / Punch Out", icon: "finger-print-outline" },
  { id: "working_hours", label: "My Working Hours", icon: "time-outline" },
];

export const TelecallerSidebarModal: React.FC<TelecallerSidebarModalProps> = ({
  visible,
  onClose,
  activeId,
  onSelect,
  onLogout,
  name,
  telecallerId,
  branch,
}) => {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.drawer}>
          <View style={styles.header}>
            <View style={styles.avatar}>
              <Ionicons name="headset" size={20} color="#0284c7" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>
                {name || "Telecaller"}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {telecallerId ? `${telecallerId} • ` : ""}
                {branch || "All Branches"}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#64748b" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.menuList} contentContainerStyle={{ paddingVertical: 8, gap: 4 }}>
            {MENU_ITEMS.map((item) => {
              const active = activeId === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.menuItem, active && styles.menuItemActive]}
                  onPress={() => {
                    onClose();
                    onSelect(item.id);
                  }}
                  activeOpacity={0.75}
                >
                  <Ionicons
                    name={item.icon}
                    size={18}
                    color={active ? "#0284c7" : "#64748b"}
                  />
                  <Text style={[styles.menuText, active && styles.menuTextActive]}>
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.logoutBtn}
              onPress={() => {
                confirmLogout(() => {
                  onClose();
                  onLogout();
                }, "Are you sure you want to sign out from the Telecaller desk?");
              }}
              activeOpacity={0.75}
            >
              <Ionicons name="log-out-outline" size={18} color="#ef4444" />
              <Text style={styles.logoutText}>Sign Out</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Pressable style={styles.backdrop} onPress={onClose} />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: "rgba(15, 23, 42, 0.45)",
  },
  drawer: {
    width: 270,
    backgroundColor: "#ffffff",
    height: "100%",
    paddingTop: 48,
    paddingHorizontal: 14,
    paddingBottom: 24,
    justifyContent: "space-between",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  backdrop: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    alignItems: "center",
    justifyContent: "center",
  },
  name: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
  },
  meta: {
    fontSize: 11,
    fontWeight: "600",
    color: "#64748b",
    marginTop: 2,
  },
  closeBtn: {
    padding: 4,
  },
  menuList: {
    flex: 1,
    marginTop: 8,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
  },
  menuItemActive: {
    backgroundColor: "#f0f9ff",
  },
  menuText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: "#334155",
  },
  menuTextActive: {
    color: "#0284c7",
    fontWeight: "800",
  },
  footer: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
  },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#fef2f2",
  },
  logoutText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#ef4444",
  },
});
