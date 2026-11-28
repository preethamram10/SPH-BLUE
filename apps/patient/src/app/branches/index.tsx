import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Image,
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
import { patientFetch } from "../../services/auth";
import { API_BASE_URL } from "../../config/api";

const SERVER_ORIGIN = API_BASE_URL.replace(/\/api$/, "");

interface BranchDetail {
  id?: string;
  name: string;
  address: string;
  city?: string;
  timings: string;
  phone: string;
  photoUrl?: string;
}

const FALLBACK_BRANCHES: BranchDetail[] = [
  {
    name: "Kphb Branch",
    address: "Plot no 27, near Ideal Kitchen, KPHB Phase 1, Hyderabad",
    timings: "10:00 AM - 8:30 PM",
    phone: "+919000000001",
  },
  {
    name: "Chandanagar Branch",
    address: "Main Road, Chandanagar, Hyderabad",
    timings: "10:00 AM - 8:30 PM",
    phone: "+919000000002",
  },
  {
    name: "Dilshuknagar Branch",
    address: "Near Metro Station, Dilshuknagar, Hyderabad",
    timings: "10:00 AM - 8:30 PM",
    phone: "+919000000003",
  },
  {
    name: "Nallagandla Branch",
    address: "Nallagandla Main Road, Hyderabad",
    timings: "10:00 AM - 8:30 PM",
    phone: "+919000000004",
  },
];

export default function BranchesScreen() {
  const router = useRouter();
  const [branches, setBranches] = useState<BranchDetail[]>(FALLBACK_BRANCHES);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadBranches = useCallback(async () => {
    try {
      const res = await patientFetch<any>("/branches");
      const raw = Array.isArray(res?.branches)
        ? res.branches
        : Array.isArray(res?.data)
          ? res.data
          : [];
      if (raw.length > 0) {
        setBranches(
          raw.map((b: any) => ({
            id: b.id,
            name: b.name || "Clinic Branch",
            address: b.address || "Hyderabad",
            city: b.city || "",
            timings: b.timings || "10:00 AM - 8:30 PM",
            phone: b.phone || "+919000000001",
            photoUrl: b.photoUrl || "",
          }))
        );
      }
    } catch {
      // Keep fallback
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadBranches();
    }, [loadBranches])
  );

  const resolveUri = (url?: string) => {
    if (!url) return "";
    return url.startsWith("http") ? url : `${SERVER_ORIGIN}${url}`;
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color="#1e293b" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>Our Clinic Branches</Text>
          <Text style={styles.sub}>Images, timings, location &amp; reception numbers</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await loadBranches();
              setRefreshing(false);
            }}
          />
        }
      >
        {loading && branches.length === 0 ? (
          <ActivityIndicator size="large" color="#268ec8" style={{ marginTop: 32 }} />
        ) : (
          branches.map((b, idx) => (
            <View key={b.id || b.name || idx} style={styles.card}>
              <View style={styles.imageBox}>
                {b.photoUrl ? (
                  <Image
                    source={{ uri: resolveUri(b.photoUrl) }}
                    style={styles.branchImage}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.fallbackImgBox}>
                    <Image
                      source={require("../../../assets/SH logo.png")}
                      style={styles.fallbackLogo}
                      resizeMode="contain"
                    />
                  </View>
                )}
              </View>

              <View style={styles.cardBody}>
                <Text style={styles.branchName}>{b.name}</Text>

                <View style={styles.infoRow}>
                  <Ionicons name="time-outline" size={15} color="#65a30d" />
                  <Text style={styles.infoText}>{b.timings}</Text>
                </View>

                <View style={styles.infoRow}>
                  <Ionicons name="location-outline" size={15} color="#268ec8" />
                  <Text style={styles.infoText}>
                    {b.address}
                    {b.city ? `, ${b.city}` : ""}
                  </Text>
                </View>

                <View style={styles.infoRow}>
                  <Ionicons name="call-outline" size={15} color="#0369a1" />
                  <Text style={[styles.infoText, { fontWeight: "700", color: "#0f172a" }]}>
                    {b.phone}
                  </Text>
                </View>

                <View style={styles.actionsRow}>
                  <TouchableOpacity
                    style={styles.callBtn}
                    activeOpacity={0.85}
                    onPress={() => Linking.openURL(`tel:${b.phone}`)}
                  >
                    <Ionicons name="call" size={15} color="#ffffff" />
                    <Text style={styles.btnText}>Call Branch</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.bookBtn}
                    activeOpacity={0.85}
                    onPress={() =>
                      router.push({
                        pathname: "/(tabs)/book-appointment",
                        params: { branch: b.name },
                      } as any)
                    }
                  >
                    <Ionicons name="calendar-outline" size={15} color="#ffffff" />
                    <Text style={styles.btnText}>Book Visit</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ))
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
  content: { padding: 16, gap: 16, paddingBottom: 32 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#0f172a",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 10,
    elevation: 2,
  },
  imageBox: {
    width: "100%",
    height: 165,
    backgroundColor: "#f1f5f9",
  },
  branchImage: {
    width: "100%",
    height: "100%",
  },
  fallbackImgBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f1f5f9",
  },
  fallbackLogo: { width: 150, height: 54 },
  cardBody: { padding: 16, gap: 8 },
  branchName: { fontSize: 17, fontWeight: "800", color: "#0f172a", marginBottom: 2 },
  infoRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  infoText: { flex: 1, fontSize: 13, color: "#475569", lineHeight: 18 },
  actionsRow: { flexDirection: "row", gap: 10, marginTop: 6 },
  callBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#0369a1",
    paddingVertical: 10,
    borderRadius: 12,
  },
  bookBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#4d7c0f",
    paddingVertical: 10,
    borderRadius: 12,
  },
  btnText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
});
