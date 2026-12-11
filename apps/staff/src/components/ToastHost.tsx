import React, { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type ToastType = "success" | "info" | "error";

type ToastListener = (payload: { message: string; type: ToastType }) => void;

const listeners = new Set<ToastListener>();

export function showToast(message: string, type: ToastType = "success"): void {
  listeners.forEach((fn) => {
    try {
      fn({ message, type });
    } catch {}
  });
}

export function ToastHost() {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<{ message: string; type: ToastType; id: number } | null>(null);
  const translateY = useRef(new Animated.Value(24)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const listener: ToastListener = ({ message, type }) => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      setToast({ message, type, id: Date.now() });

      translateY.setValue(24);
      opacity.setValue(0);
      Animated.parallel([
        Animated.timing(translateY, { toValue: 0, duration: 180, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
      ]).start();

      hideTimerRef.current = setTimeout(() => {
        Animated.parallel([
          Animated.timing(translateY, { toValue: 24, duration: 200, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }),
        ]).start(() => setToast(null));
      }, 2600);
    };

    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [opacity, translateY]);

  if (!toast) return null;

  return (
    <View pointerEvents="none" style={[styles.wrapper, { bottom: Math.max(insets.bottom + 24, 34) }]}>
      <Animated.View
        style={[
          styles.toastCard,
          { transform: [{ translateY }], opacity },
        ]}
      >
        <Text style={styles.toastText} numberOfLines={2}>
          {toast.message}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 20,
    right: 20,
    zIndex: 99999,
    alignItems: "center",
  },
  toastCard: {
    backgroundColor: "rgba(17, 24, 39, 0.92)",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 6,
    maxWidth: 380,
  },
  toastText: {
    color: "#ffffff",
    fontSize: 12.5,
    fontWeight: "700",
    textAlign: "center",
  },
});
