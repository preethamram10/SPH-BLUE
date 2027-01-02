import React, { useState } from "react";
import { Modal, View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";

interface CustomDateCalendarModalProps {
  visible: boolean;
  initialDate?: string; // DD-MM-YYYY or YYYY-MM-DD
  title?: string;
  onClose: () => void;
  onSelectDate: (ddmmyyyy: string) => void;
}

export const CustomDateCalendarModal: React.FC<CustomDateCalendarModalProps> = ({
  visible,
  initialDate,
  title = "Select Prescribed Medicine Date",
  onClose,
  onSelectDate,
}) => {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());

  React.useEffect(() => {
    if (!visible) return;
    const s = String(initialDate || "").trim();
    const dmy = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dmy) {
      setYear(parseInt(dmy[3], 10));
      setMonth(parseInt(dmy[2], 10) - 1);
    } else if (ymd) {
      setYear(parseInt(ymd[1], 10));
      setMonth(parseInt(ymd[2], 10) - 1);
    } else {
      const n = new Date();
      setYear(n.getFullYear());
      setMonth(n.getMonth());
    }
  }, [visible, initialDate]);

  const monthLabel = new Date(year, month, 1).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
  });
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: Array<number | null> = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const handlePrev = () => {
    if (month === 0) {
      setMonth(11);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const handleNext = () => {
    if (month === 11) {
      setMonth(0);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#64748b" />
            </TouchableOpacity>
          </View>

          <View style={styles.navRow}>
            <TouchableOpacity onPress={handlePrev} style={styles.navBtn}>
              <Ionicons name="chevron-back" size={18} color="#0f172a" />
            </TouchableOpacity>
            <Text style={styles.monthText}>{monthLabel}</Text>
            <TouchableOpacity onPress={handleNext} style={styles.navBtn}>
              <Ionicons name="chevron-forward" size={18} color="#0f172a" />
            </TouchableOpacity>
          </View>

          <View style={styles.weekRow}>
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => (
              <Text key={w} style={styles.weekLabel}>
                {w}
              </Text>
            ))}
          </View>

          {Array.from({ length: cells.length / 7 }).map((_, rIdx) => (
            <View key={`r-${rIdx}`} style={styles.daysRow}>
              {cells.slice(rIdx * 7, rIdx * 7 + 7).map((day, cIdx) => {
                if (!day) return <View key={`e-${cIdx}`} style={styles.dayCellEmpty} />;
                const formatted = `${String(day).padStart(2, "0")}-${String(month + 1).padStart(2, "0")}-${year}`;
                const isSelected = initialDate === formatted;
                return (
                  <TouchableOpacity
                    key={formatted}
                    onPress={() => {
                      onSelectDate(formatted);
                      onClose();
                    }}
                    style={[styles.dayCell, isSelected && styles.dayCellActive]}
                  >
                    <Text style={[styles.dayText, isSelected && styles.dayTextActive]}>
                      {day}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 340,
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  title: { fontSize: 14, fontWeight: "800", color: "#0f172a" },
  closeBtn: { padding: 4 },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  navBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  monthText: { fontSize: 14, fontWeight: "800", color: "#0f172a" },
  weekRow: { flexDirection: "row", marginBottom: 6 },
  weekLabel: {
    flex: 1,
    textAlign: "center",
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
  },
  daysRow: { flexDirection: "row", gap: 4, marginBottom: 4 },
  dayCellEmpty: { flex: 1, height: 36 },
  dayCell: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
  },
  dayCellActive: {
    backgroundColor: "#0284c7",
    borderColor: "#0284c7",
  },
  dayText: { fontSize: 12.5, fontWeight: "700", color: "#0f172a" },
  dayTextActive: { color: "#ffffff", fontWeight: "900" },
});
