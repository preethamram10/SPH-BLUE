import { useEffect } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "../config/queryClient";
import { NetworkProvider } from "../context/NetworkContext";
import { initSessionLifecycleTracker } from "../services/appSession";
import { registerFcmPushToken } from "../services/notifications";
import { ToastHost } from "../components/ToastHost";

export default function RootLayout() {
  useEffect(() => {
    initSessionLifecycleTracker();
    registerFcmPushToken();
  }, []);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <NetworkProvider>
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerShown: false,
              animation: "slide_from_right",
              animationDuration: 280,
              gestureEnabled: true,
              gestureDirection: "horizontal",
            }}
          />
          <ToastHost />
        </NetworkProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
