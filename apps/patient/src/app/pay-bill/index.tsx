import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { getPatientProfile, patientFetch } from "../../services/auth";

interface PendingBillItem {
  id: string;
  token?: string;
  patientName: string;
  doctorName?: string;
  branch?: string;
  appointmentDate?: string;
  consultationFee?: number;
  medicineFee?: number;
  dietPlanFee?: number;
  discount?: number;
  totalAmountDue?: number;
}

export default function PayBillScreen() {
  const router = useRouter();
  const [bills, setBills] = useState<PendingBillItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [activePayment, setActivePayment] = useState<{
    appointmentId: string;
    paymentLinkId: string;
  } | null>(null);
  const appStateRef = useRef(AppState.currentState);

  const loadBills = useCallback(async () => {
    try {
      const profile = await getPatientProfile();
      const qs = profile?.phone ? `?phone=${encodeURIComponent(profile.phone)}` : "";
      const res = await patientFetch<any>(`/patient-app/payments${qs}`);
      if (res?.success && Array.isArray(res.pendingBills)) {
        setBills(res.pendingBills);
      }
    } catch {
      // Keep existing
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadBills();
      const timer = setInterval(() => {
        loadBills();
      }, 4000);
      return () => clearInterval(timer);
    }, [loadBills])
  );

  const verifyPayment = useCallback(
    async (appointmentId: string, paymentLinkId: string, silent = false) => {
      try {
        setPayingId(appointmentId);
        const res = await patientFetch<any>("/patient-app/payments", {
          method: "POST",
          body: JSON.stringify({
            action: "verify",
            appointmentId,
            paymentLinkId,
          }),
        });
        if (res?.success && res.paid) {
          setActivePayment(null);
          Alert.alert(
            "Payment Successful!",
            "Your payment is confirmed and your consultation is now completed. You can view your invoice in Completed Appointments.",
            [{ text: "View Completed", onPress: () => router.replace("/my-appointments" as any) }]
          );
          await loadBills();
        } else if (!silent) {
          Alert.alert(
            "Payment Pending",
            res?.message || "Payment not yet completed. Please finish paying via UPI."
          );
        }
      } catch (e: any) {
        if (!silent) Alert.alert("Verification Error", e.message || "Could not verify payment.");
      } finally {
        setPayingId(null);
      }
    },
    [loadBills, router]
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (
        appStateRef.current?.match(/inactive|background/) &&
        nextState === "active" &&
        activePayment
      ) {
        verifyPayment(activePayment.appointmentId, activePayment.paymentLinkId, true);
      }
      appStateRef.current = nextState;
    });
    return () => sub.remove();
  }, [activePayment, verifyPayment]);

  const handlePayNow = async (bill: PendingBillItem) => {
    try {
      setPayingId(bill.id);
      const res = await patientFetch<any>("/patient-app/payments", {
        method: "POST",
        body: JSON.stringify({
          action: "create_link",
          appointmentId: bill.id,
          amount: bill.totalAmountDue,
        }),
      });
      if (!res?.success || !res.paymentLinkUrl) {
        Alert.alert("Payment Error", res?.error || "Could not start UPI checkout.");
        return;
      }

      setActivePayment({
        appointmentId: bill.id,
        paymentLinkId: res.paymentLinkId,
      });

      await Linking.openURL(res.paymentLinkUrl);
    } catch (e: any) {
      Alert.alert("Error", e.message || "Unable to open UPI checkout.");
    } finally {
      setPayingId(null);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color="#1e293b" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>Pay Clinic Bill</Text>
          <Text style={styles.sub}>Pending payments sent from Reception via UPI</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await loadBills();
              setRefreshing(false);
            }}
          />
        }
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#268ec8" />
            <Text style={styles.loadingText}>Checking pending bills...</Text>
          </View>
        ) : bills.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconBox}>
              <Ionicons name="checkmark-done-circle-outline" size={34} color="#65a30d" />
            </View>
            <Text style={styles.emptyTitle}>No Pending Bills</Text>
            <Text style={styles.emptySub}>
              When Reception sends a payment request to your app, it will appear right here for instant UPI payment.
            </Text>
          </View>
        ) : (
          bills.map((bill) => {
            const total = Number(bill.totalAmountDue || 0);
            const isBusy = payingId === bill.id;
            const awaitingVerify = activePayment?.appointmentId === bill.id;

            return (
              <View key={bill.id} style={styles.billCard}>
                <View style={styles.billTopRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.patientName} numberOfLines={1}>{bill.patientName}</Text>
                    <Text style={styles.docLine} numberOfLines={1}>
                      {bill.doctorName || "Clinic Specialist"} • {bill.branch || "Clinic"}
                    </Text>
                  </View>
                  <View style={styles.pendingPill}>
                    <Text style={styles.pendingText}>PENDING</Text>
                  </View>
                </View>

                <View style={styles.breakdownBox}>
                  {Number(bill.consultationFee || 0) > 0 && (
                    <View style={styles.rowBetween}>
                      <Text style={styles.breakLabel}>Consultation Fee</Text>
                      <Text style={styles.breakVal}>₹{bill.consultationFee}</Text>
                    </View>
                  )}
                  {Number(bill.medicineFee || 0) > 0 && (
                    <View style={styles.rowBetween}>
                      <Text style={styles.breakLabel}>Medicines</Text>
                      <Text style={styles.breakVal}>₹{bill.medicineFee}</Text>
                    </View>
                  )}
                  {Number(bill.dietPlanFee || 0) > 0 && (
                    <View style={styles.rowBetween}>
                      <Text style={styles.breakLabel}>Diet Plan</Text>
                      <Text style={styles.breakVal}>₹{bill.dietPlanFee}</Text>
                    </View>
                  )}
                  {Number(bill.discount || 0) > 0 && (
                    <View style={styles.rowBetween}>
                      <Text style={[styles.breakLabel, { color: "#15803d" }]}>Discount</Text>
                      <Text style={[styles.breakVal, { color: "#15803d" }]}>-₹{bill.discount}</Text>
                    </View>
                  )}
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>Total Payable</Text>
                    <Text style={styles.totalVal}>₹{total.toLocaleString()}</Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={[styles.payBtn, isBusy && { opacity: 0.65 }]}
                  disabled={isBusy}
                  activeOpacity={0.85}
                  onPress={() => handlePayNow(bill)}
                >
                  {isBusy ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <>
                      <Ionicons name="card-outline" size={16} color="#ffffff" />
                      <Text style={styles.payBtnText}>Pay ₹{total.toLocaleString()} with UPI</Text>
                    </>
                  )}
                </TouchableOpacity>

                {awaitingVerify ? (
                  <TouchableOpacity
                    style={styles.verifyBtn}
                    disabled={isBusy}
                    onPress={() =>
                      verifyPayment(activePayment.appointmentId, activePayment.paymentLinkId)
                    }
                  >
                    <Ionicons name="refresh-outline" size={15} color="#0369a1" />
                    <Text style={styles.verifyBtnText}>I&apos;ve Paid — Verify Payment Status</Text>
                  </TouchableOpacity>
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
  heading: { fontSize: 19, fontWeight: "800", color: "#1e293b" },
  sub: { fontSize: 12, color: "#64748b", marginTop: 1 },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  centerBox: { paddingVertical: 48, alignItems: "center", gap: 10 },
  loadingText: { fontSize: 13, color: "#64748b", fontWeight: "600" },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 28,
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#eef2f6",
  },
  emptyIconBox: {
    width: 58,
    height: 58,
    borderRadius: 20,
    backgroundColor: "#f7fee7",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: "#1e293b" },
  emptySub: { fontSize: 12.5, color: "#64748b", textAlign: "center", lineHeight: 18 },
  billCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#0f172a",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 8,
    elevation: 2,
  },
  billTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  tokenPill: {
    backgroundColor: "#f7fee7",
    borderWidth: 1,
    borderColor: "#d9f99d",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  tokenText: { fontSize: 11.5, fontWeight: "800", color: "#3f6212" },
  pendingPill: {
    backgroundColor: "#fef3c7",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  pendingText: { fontSize: 10.5, fontWeight: "800", color: "#b45309" },
  patientName: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  docLine: { fontSize: 12.5, color: "#64748b", fontWeight: "500" },
  breakdownBox: {
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    padding: 12,
    gap: 6,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginTop: 4,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between" },
  breakLabel: { fontSize: 12, color: "#475569", fontWeight: "600" },
  breakVal: { fontSize: 12, color: "#1e293b", fontWeight: "700" },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#cbd5e1",
    marginTop: 2,
  },
  totalLabel: { fontSize: 13.5, fontWeight: "800", color: "#0f172a" },
  totalVal: { fontSize: 15.5, fontWeight: "900", color: "#0369a1" },
  payBtn: {
    marginTop: 6,
    backgroundColor: "#0369a1",
    borderRadius: 12,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  payBtnText: { color: "#ffffff", fontSize: 13.5, fontWeight: "800" },
  verifyBtn: {
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    borderRadius: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  verifyBtnText: { color: "#0369a1", fontSize: 12.5, fontWeight: "800" },
});
