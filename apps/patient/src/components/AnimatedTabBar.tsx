import React, { useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet, LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
} from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

const TAB_ICONS: Record<
  string,
  {
    label: string;
    outline: keyof typeof Ionicons.glyphMap;
    filled: keyof typeof Ionicons.glyphMap;
  }
> = {
  "dashboard/index": { label: "Home", outline: "home-outline", filled: "home" },
  "book-appointment/index": { label: "Book", outline: "calendar-outline", filled: "calendar" },
  "doctors/index": { label: "Doctors", outline: "medkit-outline", filled: "medkit" },
  "my-profile/index": { label: "Profile", outline: "person-outline", filled: "person" },
};

const SPRING_CONFIG = {
  damping: 18,
  stiffness: 210,
  mass: 0.85,
};

function TabItem({
  routeName,
  label,
  isFocused,
  onPress,
  onLongPress,
}: {
  routeName: string;
  label: string;
  isFocused: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const iconMeta = TAB_ICONS[routeName] || {
    label,
    outline: "ellipse-outline" as const,
    filled: "ellipse" as const,
  };

  const scale = useSharedValue(isFocused ? 1.08 : 1);
  const pressScale = useSharedValue(1);
  const translateY = useSharedValue(isFocused ? -1.5 : 0);

  useEffect(() => {
    scale.value = withSpring(isFocused ? 1.08 : 1, SPRING_CONFIG);
    translateY.value = withSpring(isFocused ? -1.5 : 0, SPRING_CONFIG);
  }, [isFocused, scale, translateY]);

  const iconAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value * pressScale.value }, { translateY: translateY.value }],
  }));

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => {
        pressScale.value = withTiming(0.9, { duration: 90 });
      }}
      onPressOut={() => {
        pressScale.value = withSpring(1, SPRING_CONFIG);
      }}
      style={styles.tabItem}
      accessibilityRole="button"
      accessibilityState={isFocused ? { selected: true } : {}}
    >
      <Animated.View style={[styles.iconWrap, iconAnimStyle]}>
        <Ionicons
          name={isFocused ? iconMeta.filled : iconMeta.outline}
          size={21}
          color={isFocused ? "#0284c7" : "#64748b"}
        />
      </Animated.View>
      <Text
        style={[
          styles.tabLabel,
          isFocused ? styles.tabLabelActive : styles.tabLabelInactive,
        ]}
        numberOfLines={1}
      >
        {iconMeta.label}
      </Text>
    </Pressable>
  );
}

export interface AnimatedTabBarProps {
  state: {
    index: number;
    routes: Array<{ key: string; name: string }>;
  };
  descriptors: Record<string, { options: { title?: string; tabBarLabel?: any } }>;
  emitter?: {
    emit: (event: any) => any;
  };
  navigateToTab?: (routeKey: string) => void;
  navigation?: {
    emit: (event: any) => any;
    navigate: (name: string) => void;
  };
}

export function AnimatedTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  navigation,
}: AnimatedTabBarProps) {
  const insets = useSafeAreaInsets();
  const [barWidth, setBarWidth] = useState(0);
  const activeIndex = state.index;
  const tabCount = state.routes.length;
  const tabWidth = barWidth > 0 && tabCount > 0 ? (barWidth - 12) / tabCount : 0;

  const pillX = useSharedValue(0);

  useEffect(() => {
    if (tabWidth > 0) {
      pillX.value = withSpring(activeIndex * tabWidth, SPRING_CONFIG);
    }
  }, [activeIndex, tabWidth, pillX]);

  const pillStyle = useAnimatedStyle(() => ({
    width: Math.max(tabWidth - 4, 0),
    transform: [{ translateX: pillX.value + 2 }],
  }));

  const emitTabEvent = (type: "tabPress" | "tabLongPress", target: string, canPreventDefault?: boolean) => {
    if (emitter?.emit) {
      return emitter.emit({ type, target, canPreventDefault });
    }
    if (navigation?.emit) {
      return navigation.emit({ type, target, canPreventDefault });
    }
    return { defaultPrevented: false };
  };

  const goToRoute = (route: { key: string; name: string }) => {
    if (navigateToTab) {
      navigateToTab(route.key);
    } else if (navigation?.navigate) {
      navigation.navigate(route.name);
    }
  };

  const jumpToIndex = (targetIdx: number) => {
    const clamped = Math.max(0, Math.min(tabCount - 1, targetIdx));
    const targetRoute = state.routes[clamped];
    if (!targetRoute || clamped === activeIndex) return;
    const event = emitTabEvent("tabPress", targetRoute.key, true);
    if (!event?.defaultPrevented) {
      goToRoute(targetRoute);
    }
  };

  // Swipe across the bottom bar to switch tabs smoothly
  const barSwipeGesture = Gesture.Pan()
    .activeOffsetX([-18, 18])
    .failOffsetY([-12, 12])
    .onEnd((e) => {
      if (e.translationX < -30) {
        runOnJS(jumpToIndex)(activeIndex + 1);
      } else if (e.translationX > 30) {
        runOnJS(jumpToIndex)(activeIndex - 1);
      }
    });

  const handleLayout = (e: LayoutChangeEvent) => {
    setBarWidth(e.nativeEvent.layout.width);
  };

  const bottomPad = Math.max(insets.bottom, 10);

  return (
    <View style={[styles.outerWrap, { paddingBottom: bottomPad }]}>
      <GestureDetector gesture={barSwipeGesture}>
        <View style={styles.pillContainer} collapsable={false} onLayout={handleLayout}>
          {state.routes.map((route, index) => {
            const { options } = descriptors[route.key];
            const label =
              typeof options.tabBarLabel === "string"
                ? options.tabBarLabel
                : options.title || route.name;
            const isFocused = state.index === index;

            const onPress = () => {
              const event = emitTabEvent("tabPress", route.key, true);
              if (!isFocused && !event?.defaultPrevented) {
                goToRoute(route);
              }
            };

            const onLongPress = () => {
              emitTabEvent("tabLongPress", route.key);
            };

            return (
              <TabItem
                key={route.key}
                routeName={route.name}
                label={label}
                isFocused={isFocused}
                onPress={onPress}
                onLongPress={onLongPress}
              />
            );
          })}
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  outerWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#eef2f6",
    paddingHorizontal: 8,
    paddingTop: 4,
    pointerEvents: "box-none",
  },
  pillContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    paddingHorizontal: 4,
    paddingVertical: 6,
    position: "relative",
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
    zIndex: 2,
  },
  iconWrap: {
    marginBottom: 2,
  },
  tabLabel: {
    fontSize: 10.5,
    letterSpacing: 0.15,
  },
  tabLabelActive: {
    fontWeight: "800",
    color: "#0284c7",
  },
  tabLabelInactive: {
    fontWeight: "600",
    color: "#64748b",
  },
});
