import "@/utils/installStorage";

import { AnimatedSplashOverlay } from "@/components/ui/AnimatedSplashOverlay";
import { AnthemPlayerProvider } from "@/context/AnthemPlayerContext";
import { AppThemeProvider, useAppTheme } from "@/context/ThemeContext";
import { MiniAnthemPlayer } from "@/features/anthems/components/MiniAnthemPlayer";
import { queryClient, setupQueryFocusManager } from "@/lib/queryClient";
import {
  getNotificationPrefs,
  hasPromptedNotificationPermission,
  markAutoNotificationSyncDone,
  markNotificationPermissionPrompted,
  registerDeviceWithWorker,
  shouldRunAutoNotificationSync,
} from "@/services/notificationPrefs";
import {
  getNotificationPermissionStatus,
  initializeNotifications,
  registerExpoPushTokenDetailedAsync,
  requestNotificationPermission,
  subscribeToNotificationResponses,
  syncUpcomingMatchReminders,
} from "@/services/notificationService";
import type { MatchData } from "@/types";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { type Href, Stack, useRouter } from "expo-router";
import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
} from "expo-router/react-navigation";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { InteractionManager, Platform, View } from "react-native";
import "react-native-reanimated";

export { ErrorBoundary } from "expo-router";

export const unstable_settings = {
  initialRouteName: "(tabs)",
};

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    ...FontAwesome.font,
    ...Ionicons.font,
    ...MaterialCommunityIcons.font,
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  useEffect(() => {
    const task = InteractionManager.runAfterInteractions(() => {
      initializeNotifications().catch(() => {});
    });
    const cleanupFocus = setupQueryFocusManager();
    return () => {
      task.cancel();
      cleanupFocus();
    };
  }, []);

  const [showAnimatedSplash, setShowAnimatedSplash] = useState(
    () => Platform.OS !== "web",
  );
  const handleSplashFinish = useCallback(() => {
    setShowAnimatedSplash(false);
  }, []);

  if (!loaded) {
    return null;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <AppThemeProvider>
        <AnthemPlayerProvider>
          <View style={{ flex: 1 }}>
            <RootLayoutNav />
            {showAnimatedSplash ? (
              <AnimatedSplashOverlay onFinish={handleSplashFinish} />
            ) : null}
          </View>
        </AnthemPlayerProvider>
      </AppThemeProvider>
    </QueryClientProvider>
  );
}

function AutoNotificationSync() {
  const syncedRef = useRef(false);

  useEffect(() => {
    if (Platform.OS === "web") return;
    if (!shouldRunAutoNotificationSync()) {
      syncedRef.current = true;
      return;
    }

    const prefs = getNotificationPrefs();
    if (!prefs.enabled) {
      syncedRef.current = true;
      return;
    }

    let interactionHandle: { cancel: () => void } | null = null;

    const triggerSync = (matches: MatchData[] | undefined) => {
      if (syncedRef.current || !Array.isArray(matches) || matches.length === 0) {
        return;
      }
      syncedRef.current = true;
      interactionHandle = InteractionManager.runAfterInteractions(() => {
        (async () => {
          try {
            let perm = await getNotificationPermissionStatus();
            if (
              perm === "undetermined" &&
              !hasPromptedNotificationPermission()
            ) {
              markNotificationPermissionPrompted();
              perm = await requestNotificationPermission();
            }
            if (perm === "granted") {
              await syncUpcomingMatchReminders(matches, prefs);
              const tokenRes = await registerExpoPushTokenDetailedAsync();
              const regRes = await registerDeviceWithWorker(
                prefs,
                tokenRes.token,
                tokenRes.error,
              );
              if (regRes.ok && tokenRes.token) {
                markAutoNotificationSyncDone();
              }
            }
          } catch {}
        })();
      });
    };

    const existing = queryClient.getQueryData<MatchData[]>(["fixtures"]);
    if (existing && existing.length > 0) {
      triggerSync(existing);
      return () => {
        interactionHandle?.cancel();
      };
    }

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (syncedRef.current) return;
      const key = event?.query?.queryKey;
      if (Array.isArray(key) && key[0] === "fixtures") {
        const data = event.query.state.data as MatchData[] | undefined;
        if (data && data.length > 0) {
          triggerSync(data);
          unsubscribe();
        }
      }
    });

    return () => {
      unsubscribe();
      interactionHandle?.cancel();
    };
  }, []);

  return null;
}

function RootLayoutNav() {
  const { isDark, theme } = useAppTheme();
  const router = useRouter();

  useEffect(() => {
    return subscribeToNotificationResponses((route) => {
      router.push(route as Href);
    });
  }, [router]);

  const navigationTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        background: theme.background,
        card: theme.tabBarBg,
        text: theme.text,
        border: theme.border,
        primary: theme.accent,
      },
    };
  }, [isDark, theme]);

  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <View style={{ flex: 1 }}>
        <AutoNotificationSync />
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="mac/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="sporcular" options={{ headerShown: true }} />
          <Stack.Screen name="haberler" options={{ headerShown: true }} />
          <Stack.Screen name="puan-durumu" options={{ headerShown: true }} />
          <Stack.Screen name="derbi-merkezi" options={{ headerShown: true }} />
          <Stack.Screen name="bildirimler" options={{ headerShown: true }} />
          <Stack.Screen name="tahmin-ligi" options={{ headerShown: true }} />
          <Stack.Screen name="tarih-arsivi" options={{ headerShown: true }} />
        </Stack>
        <MiniAnthemPlayer />
      </View>
    </ThemeProvider>
  );
}
