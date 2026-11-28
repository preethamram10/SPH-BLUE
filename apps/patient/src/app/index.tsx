import { useEffect, useState } from "react";
import { View, ActivityIndicator } from "react-native";
import { Redirect } from "expo-router";
import { getPatientToken } from "../services/auth";

export default function IndexScreen() {
  const [checked, setChecked] = useState(false);
  const [hasSession, setHasSession] = useState(false);

  useEffect(() => {
    getPatientToken().then((token) => {
      setHasSession(Boolean(token));
      setChecked(true);
    });
  }, []);

  if (!checked) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#f8fafc" }}>
        <ActivityIndicator size="large" color="#0284c7" />
      </View>
    );
  }

  return <Redirect href={hasSession ? "/(tabs)/dashboard" : "/(auth)/login"} />;
}
