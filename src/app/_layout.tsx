import { Geist_400Regular, Geist_500Medium, Geist_600SemiBold } from '@expo-google-fonts/geist';
import { HedvigLettersSerif_400Regular } from '@expo-google-fonts/hedvig-letters-serif';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { addNetworkStateListener } from 'expo-network';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import { requireOptionalNativeModule } from 'expo';
import * as Notifications from 'expo-notifications';

import { armScan } from '@/lib/intents';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { AppState, useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ActionSheetHost } from '@/components/action-sheet-host';
import { LockGate } from '@/components/lock-gate';
import { ToastHost } from '@/components/toast-host';
import { useConnection } from '@/lib/connection';
import { translate, useT, type Lang } from '@/lib/i18n';
import { queryClient } from '@/lib/queries';
import { captureUnlinked } from '@/lib/capture';
import { getPref, setPref } from '@/lib/prefs';
import { refreshPushRegistration, usePushEnabled } from '@/lib/push';
import { runQueue, useCaptures } from '@/lib/queue';
import { colors, fonts } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

// A push that arrives while the app is open still shows as a banner.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

// "Snap the receipt" carries a Scan button; Later just dismisses it. The
// buttons are registered again whenever the language changes.
function useNotificationCategories(lang: Lang) {
  useEffect(() => {
    Notifications.setNotificationCategoryAsync('payment', [
      { identifier: 'scan', buttonTitle: translate(lang, 'Scan receipt'), options: { opensAppToForeground: true } },
      { identifier: 'later', buttonTitle: translate(lang, 'Later'), options: { opensAppToForeground: false } },
    ]).catch(() => {});
  }, [lang]);
}

let handledResponse: string | null = null;

/**
 * Tapping "Snap the receipt" (or its Scan button) opens the scanner for that
 * payment, also from a cold start; cancelling the scanner leaves you on the
 * payment. Approvals open the approvals list.
 */
function useNotificationRouting(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const open = (r: Notifications.NotificationResponse | null) => {
      if (!r || r.notification.request.identifier === handledResponse) return;
      handledResponse = r.notification.request.identifier;
      if (r.actionIdentifier === 'later') return;
      const url = r.notification.request.content.data?.url;
      if (typeof url !== 'string') return;
      const payment = url.match(/^\/payment\/([\w-]+)$/);
      if (payment) {
        armScan(payment[1]);
        router.push({ pathname: '/payment/[id]', params: { id: payment[1] } });
      }
      else if (url === '/approvals') router.push('/approvals');
    };
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [enabled]);
}

/** Retry the capture queue whenever it could succeed: launch, foreground, reconnect, every minute. */
function usePushRefresh(connection: ReturnType<typeof useConnection>) {
  useEffect(() => {
    if (connection) void refreshPushRegistration(connection);
  }, [connection]);
}

function useQueueWorker(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    void runQueue();
    const app = AppState.addEventListener('change', (s) => s === 'active' && runQueue());
    const net = addNetworkStateListener((s) => s.isConnected && runQueue());
    const t = setInterval(() => AppState.currentState === 'active' && runQueue(), 60_000);
    return () => {
      app.remove();
      net.remove();
      clearInterval(t);
    };
  }, [enabled]);
}

/** After the first receipt lands on a payment, offer notifications once. */
function usePrimeNotifications(enabled: boolean) {
  const captures = useCaptures();
  const push = usePushEnabled();
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const attached = captures.filter((c) => c.state === 'done' && c.attachedAt).map((c) => c.id);
    if (seen.current == null) {
      seen.current = new Set(attached); // what was already attached at launch never triggers it
      return;
    }
    const fresh = attached.filter((id) => !seen.current!.has(id));
    fresh.forEach((id) => seen.current!.add(id));
    if (enabled && fresh.length && !push && !getPref('pushPrimed')) {
      setPref('pushPrimed', true);
      setTimeout(() => router.push('/prime'), 1200); // after the success toast has been read
    }
  }, [captures, enabled, push]);
}

/**
 * Home Screen quick action "Scan receipt" (long-press the app icon). Needs
 * the native module, so it only exists in real builds; Expo Go skips it.
 */
function useQuickActions(enabled: boolean, lang: Lang) {
  const launched = useRef(false);
  useEffect(() => {
    if (!enabled || !requireOptionalNativeModule('ExpoQuickActions')) return;
    let sub: { remove(): void } | undefined;
    let gone = false; // the effect re-runs on a language change; a late import must not add a second listener
    import('expo-quick-actions').then((QA) => {
      if (gone) return;
      QA.setItems([{ id: 'scan', title: translate(lang, 'Scan receipt'), ...(process.env.EXPO_OS === 'ios' ? { icon: 'symbol:doc.viewfinder' } : {}) }]);
      // The launch action runs once; a language change only renames the item.
      if (!launched.current && QA.initial?.id === 'scan') setTimeout(() => captureUnlinked('scan'), 400);
      launched.current = true;
      sub = QA.addListener((a) => a.id === 'scan' && captureUnlinked('scan'));
    });
    return () => {
      gone = true;
      sub?.remove();
    };
  }, [enabled, lang]);
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const connection = useConnection();
  const t = useT();
  const [fontsLoaded] = useFonts({ Geist_400Regular, Geist_500Medium, Geist_600SemiBold, HedvigLettersSerif_400Regular });
  useQueueWorker(!!connection);
  usePushRefresh(connection);
  useNotificationRouting(!!connection && !!fontsLoaded);
  usePrimeNotifications(!!connection && !!fontsLoaded);
  useQuickActions(!!connection && !!fontsLoaded, t.lang);
  useNotificationCategories(t.lang);

  // "Open on the scanner": the camera first, once per cold start.
  const scannedOnLaunch = useRef(false);
  useEffect(() => {
    if (!connection || !fontsLoaded || scannedOnLaunch.current || !getPref('openOnScanner') || getPref('faceIdLock')) return;
    scannedOnLaunch.current = true;
    setTimeout(() => captureUnlinked('scan'), 500);
  }, [connection, fontsLoaded]);

  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync();
  }, [fontsLoaded]);
  if (!fontsLoaded) return null;

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return (
    // Android looks a color resource up when a view is created, so a light/dark switch draws the views anew.
    <GestureHandlerRootView key={process.env.EXPO_OS === 'android' ? scheme : undefined} style={{ flex: 1 }}>
    <ThemeProvider value={{ ...base, colors: { ...base.colors, background: scheme === 'dark' ? '#121212' : '#ffffff' } }}>
      <QueryClientProvider client={queryClient}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
          <Stack.Protected guard={!!connection}>
            <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
            <Stack.Screen name="payment/[id]" />
            <Stack.Screen name="account/[id]" />
            <Stack.Screen name="capture/[id]" />
            <Stack.Screen name="book/[id]" />
            <Stack.Screen name="to-book" />
            <Stack.Screen name="approvals" />
            <Stack.Screen name="banks" />
            <Stack.Screen name="invoices" />
            <Stack.Screen name="vat" />
            <Stack.Screen name="expense/[captureId]" />
            <Stack.Screen name="mileage/index" />
            <Stack.Screen name="mileage/new" />
            <Stack.Screen name="viewer/[id]" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
            <Stack.Screen
              name="add"
              options={{ presentation: 'formSheet', sheetAllowedDetents: [0.72, 1], sheetGrabberVisible: true, sheetCornerRadius: 12 }}
            />
            <Stack.Screen
              name="prime"
              options={{ presentation: 'formSheet', sheetAllowedDetents: [0.62], sheetGrabberVisible: true, sheetCornerRadius: 12 }}
            />
            <Stack.Screen
              name="assign/[captureId]"
              options={{
                presentation: 'formSheet',
                headerShown: true,
                title: t('Match to a payment'),
                headerTitleStyle: { fontFamily: fonts.medium, fontSize: 15 },
                headerShadowVisible: false,
                sheetAllowedDetents: [0.6, 1],
                sheetGrabberVisible: true,
                sheetCornerRadius: 12,
              }}
            />
          </Stack.Protected>
          <Stack.Protected guard={!connection}>
            <Stack.Screen name="setup" options={{ animation: 'fade', contentStyle: { backgroundColor: colors.frame } }} />
          </Stack.Protected>
        </Stack>
        <StatusBar style="auto" />
        <ToastHost />
        <ActionSheetHost />
        <LockGate enabled={!!connection} />
      </QueryClientProvider>
    </ThemeProvider>
    </GestureHandlerRootView>
  );
}
