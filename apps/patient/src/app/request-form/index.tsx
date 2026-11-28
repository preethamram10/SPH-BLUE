import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { getPatientProfile, patientFetch } from "../../services/auth";
import { API_BASE_URL } from "../../config/api";

export default function RequestFormScreen() {
  const router = useRouter();
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadRequests = useCallback(async () => {
    try {
      const profile = await getPatientProfile();
      const qs = profile?.phone ? `?phone=${encodeURIComponent(profile.phone)}` : "";
      const res = await patientFetch<any>(`/patient-app/medical-requests${qs}`);
      if (res?.success && Array.isArray(res.requests)) {
        setRequests(res.requests);
      }
    } catch {
      // Keep existing
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadRequests();
    }, [loadRequests])
  );

  const handleSubmit = async () => {
    try {
      setSubmitting(true);
      const profile = await getPatientProfile();
      if (!profile?.patientName || !profile?.phone) {
        Alert.alert("Profile Required", "Please log in to submit a medical request.");
        return;
      }
      const res = await patientFetch<any>("/patient-app/medical-requests", {
        method: "POST",
        body: JSON.stringify({
          patientName: profile.patientName,
          phone: profile.phone,
          branchName: profile.branch || "KPHB Branch",
          registrationId: profile.registrationId,
          deliveryAddress: address.trim(),
          notes: notes.trim(),
        }),
      });
      if (res?.success) {
        Alert.alert("Submitted", "Medical request sent to Reception.");
        setAddress("");
        setNotes("");
        await loadRequests();
      } else {
        Alert.alert("Error", res?.error || "Could not submit medical request.");
      }
    } catch (e: any) {
      Alert.alert("Error", e.message || "Could not submit request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color="#1e293b" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>Medical Requests</Text>
          <Text style={styles.sub}>Request refills / certificates &amp; download PDFs</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await loadRequests();
              setRefreshing(false);
            }}
          />
        }
      >
        {/* New Request Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Submit New Medical Request</Text>
          <TextInput
            style={styles.input}
            placeholder="Delivery Address (Optional)"
            placeholderTextColor="#94a3b8"
            value={address}
            onChangeText={setAddress}
          />
          <TextInput
            style={[styles.input, { minHeight: 70, textAlignVertical: "top" }]}
            placeholder="Notes / Medicine details..."
            placeholderTextColor="#94a3b8"
            multiline
            value={notes}
            onChangeText={setNotes}
          />
          <Text style={styles.cardTitle}>Request Medical Certificate</Text>
          <TouchableOpacity
            style={[styles.submitBtn, submitting && { opacity: 0.65 }]}
            disabled={submitting}
            onPress={handleSubmit}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text style={styles.submitBtnText}>Send Request to Reception</Text>
              <Text style={styles.submitBtnText}>Send Request</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Requests List */}
        <Text style={styles.sectionTitle}>My Medical Requests ({requests.length})</Text>
        {loading ? (
          <ActivityIndicator size="large" color="#268ec8" style={{ marginTop: 20 }} />
        ) : requests.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardMuted}>No medical requests yet.</Text>
          </View>
        ) : (
          requests.map((r) => {
            const isCompleted = r.status === "completed";
            const isRejected = r.status === "rejected";
            return (
              <View key={r.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.reqId}>{r.requestId || r.id}</Text>
                  <View
                    style={[
                      styles.statusPill,
                      isCompleted
                        ? { backgroundColor: "#dcfce7" }
                        : isRejected
                          ? { backgroundColor: "#fee2e2" }
                          : { backgroundColor: "#fef3c7" },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        isCompleted
                          ? { color: "#15803d" }
                          : isRejected
                            ? { color: "#dc2626" }
                            : { color: "#b45309" },
                      ]}
                    >
                      {String(r.status || "pending").toUpperCase()}
                    </Text>
                  </View>
                </View>

                <Text style={styles.patName}>{r.patientName}</Text>
                <Text style={styles.meta}>
                  {r.branchName} {r.duration ? `• ${r.duration}` : ""}
                </Text>
                {r.notes ? <Text style={styles.notes}>Note: {r.notes}</Text> : null}

                {isCompleted && r.sentToApp ? (
                  <View style={styles.pdfRow}>
                    <TouchableOpacity
                      style={[styles.pdfBtn, { flex: 1 }]}
                      onPress={() =>
                        Linking.openURL(
                          `${API_BASE_URL}/patient-app/medical-request-pdf?id=${encodeURIComponent(r.id)}`
                        )
                      }
                    >
                      <Ionicons name="document-text-outline" size={15} color="#ffffff" />
                      <Text style={styles.pdfBtnText}>View PDF</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.dlBtn}
                      onPress={() =>
                        Linking.openURL(
                          `${API_BASE_URL}/patient-app/medical-request-pdf?id=${encodeURIComponent(r.id)}&download=1`
                        )
                      }
                    >
                      <Ionicons name="download-outline" size={16} color="#0369a1" />
                      <Text style={styles.dlBtnText}>Download</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#eef2f6",
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
  },
  heading: { fontSize: 19, fontWeight: "800", color: "#0f172a" },
  sub: { fontSize: 12, color: "#64748b", marginTop: 1 },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: "#1e293b", marginTop: 4 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 15,
    gap: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  cardTitle: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  cardMuted: { fontSize: 13, color: "#64748b" },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: "#0f172a",
  },
  submitBtn: {
    backgroundColor: "#0369a1",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  submitBtnText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  reqId: { fontSize: 12, fontWeight: "800", color: "#0369a1" },
  statusPill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 8 },
  statusText: { fontSize: 10.5, fontWeight: "800" },
  patName: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  meta: { fontSize: 12, color: "#64748b", fontWeight: "600" },
  notes: { fontSize: 12, color: "#334155" },
  pdfRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  pdfBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#4d7c0f",
    borderRadius: 10,
    paddingVertical: 9,
  },
  pdfBtnText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
  dlBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  dlBtnText: { color: "#0369a1", fontSize: 12, fontWeight: "800" },
});
