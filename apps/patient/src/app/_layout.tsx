import { useEffect } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { registerPatientPushToken } from "../services/notifications";

export default function RootLayout() {
  useEffect(() => {
    registerPatientPushToken();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, animation: "slide_from_right" }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)/login" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="request-form/index" />
        <Stack.Screen name="diet-plan/index" />
        <Stack.Screen name="rewards/index" />
        <Stack.Screen name="shared-media/index" />
        <Stack.Screen name="my-appointments/index" />
        <Stack.Screen name="pay-bill/index" />
        <Stack.Screen name="branches/index" />
        <Stack.Screen name="packages/index" />
      </Stack>
    </GestureHandlerRootView>
  );
}
