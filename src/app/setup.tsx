import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui';
import { showActionSheet } from '@/lib/action-sheet';
import { ApiError, listCompanies, type Company } from '@/lib/api';
import { normalizeServerUrl, saveConnection } from '@/lib/connection';
import { tr, useT } from '@/lib/i18n';
import { signInWithAccounted } from '@/lib/oauth';
import { colors, fonts, radius, space, type, useHex } from '@/lib/theme';

const SCOPES = 'companies:read, documents:read/write, transactions:read/write, reports:read, invoices:read, suppliers:read/write, payroll:read/write, bookkeeping:write, pending_operations:read/approve';
// A build may preset its own server (app.json → extra.defaultServer).
const DEFAULT_SERVER = (Constants.expoConfig?.extra?.defaultServer as string | undefined) ?? '';

function chooseCompany(companies: Company[]): Promise<Company | null> {
  if (companies.length === 1) return Promise.resolve(companies[0]);
  return new Promise((resolve) =>
    showActionSheet(
      { title: tr('Which company?'), options: [...companies.map((c) => c.name), tr('Cancel')], cancelButtonIndex: companies.length },
      (i) => resolve(i < companies.length ? companies[i] : null),
    ),
  );
}

/** One-way door: once connected, the root stack swaps this route out (Stack.Protected). */
export default function Setup() {
  const hex = useHex();
  const t = useT();
  const server = useRef(DEFAULT_SERVER);
  // Development only: a key passed to the dev server's environment, so the simulator can connect without typing.
  const key = useRef(__DEV__ ? (process.env.EXPO_PUBLIC_DEV_API_KEY ?? '') : '');
  const [useKey, setUseKey] = useState(false);
  const [busy, setBusy] = useState<'signin' | 'key' | null>(null);
  const [error, setError] = useState<string | null>(null);

  function serverUrlOrError(): string | null {
    Keyboard.dismiss(); // Android brings it back over the next screen otherwise
    try {
      return normalizeServerUrl(server.current);
    } catch {
      setError(t('Enter the address you use to open Accounted, for example accounted.example.com.'));
      return null;
    }
  }

  async function finish(serverUrl: string, apiKey: string) {
    const companies = await listCompanies({ serverUrl, apiKey });
    if (companies.length === 0) throw new ApiError(403, 'NO_COMPANY', t('This account has no company the app can read.'));
    const company = await chooseCompany(companies);
    if (!company) return;
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await saveConnection({ serverUrl, apiKey, companyId: company.id, companyName: company.name });
  }

  function fail(e: unknown) {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    if (e instanceof ApiError && e.code === 'INSUFFICIENT_SCOPE') setError(t('Access is missing a permission. The app needs: {scopes}.', { scopes: SCOPES }));
    else if (e instanceof ApiError && e.status === 401)
      setError(t('The server did not accept the key. Check that it is copied in full and not revoked.'));
    else setError(e instanceof Error ? e.message : t('Could not connect.'));
  }

  async function signIn() {
    setError(null);
    const serverUrl = serverUrlOrError();
    if (!serverUrl) return;
    setBusy('signin');
    try {
      const apiKey = await signInWithAccounted(serverUrl);
      if (apiKey) await finish(serverUrl, apiKey);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  async function connectWithKey() {
    setError(null);
    const serverUrl = serverUrlOrError();
    if (!serverUrl) return;
    const apiKey = key.current.trim();
    if (!apiKey.startsWith('gnubok_sk_')) {
      setError(t('That does not look like an Accounted API key (it starts with gnubok_sk_).'));
      return;
    }
    setBusy('key');
    try {
      await finish(serverUrl, apiKey);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.frame }}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Text style={s.wordmark} accessibilityRole="header">
          accounted
        </Text>

        <View style={s.card}>
          <Field label={t('Server')}>
            <TextInput
              style={s.input}
              defaultValue={DEFAULT_SERVER}
              placeholder="accounted.example.com"
              placeholderTextColor={hex.mutedForeground}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              textContentType="URL"
              returnKeyType="go"
              onChangeText={(t) => (server.current = t)}
              onSubmitEditing={useKey ? undefined : signIn}
            />
          </Field>
          {useKey ? (
            <Field label={t('API key')}>
              <TextInput
                style={s.input}
                placeholder="gnubok_sk_…"
                placeholderTextColor={hex.mutedForeground}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                textContentType="password"
                returnKeyType="go"
                autoFocus
                onChangeText={(t) => (key.current = t)}
                onSubmitEditing={connectWithKey}
              />
            </Field>
          ) : null}
          {error ? <Text style={s.error}>{error}</Text> : null}
          {useKey ? (
            <Button title={t('Connect')} onPress={connectWithKey} busy={busy === 'key'} disabled={!!busy} />
          ) : (
            <Button title={t('Sign in with Accounted')} onPress={signIn} busy={busy === 'signin'} disabled={!!busy} />
          )}
        </View>

        <View style={{ alignItems: 'center', gap: space(4) }}>
          <Text style={[type.meta, { textAlign: 'center', lineHeight: 18 }]}>
            {useKey
              ? t('Create a key in Accounted under Settings → API with: {scopes}. It stays in this iPhone’s Keychain.', { scopes: SCOPES })
              : t('You sign in on your Accounted server and approve access for this iPhone: receipts, bank transactions and reports.')}
          </Text>
          <Button
            variant="link"
            title={useKey ? t('Sign in with Accounted instead') : t('Use an API key instead')}
            onPress={() => {
              setError(null);
              setUseKey(!useKey);
            }}
            disabled={!!busy}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space(2) }}>
      <Text style={type.bodyMedium}>{label}</Text>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', padding: space(4), gap: space(8) },
  wordmark: { fontFamily: fonts.display, fontSize: 60, lineHeight: 70, color: colors.foreground, textAlign: 'center', letterSpacing: -1.5 },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.panel,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space(6),
    gap: space(4),
  },
  input: {
    backgroundColor: colors.background,
    borderRadius: radius.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space(4),
    minHeight: 46,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.foreground,
  },
  error: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.destructive },
});
