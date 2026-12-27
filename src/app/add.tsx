import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as MediaLibrary from 'expo-media-library/legacy';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, FolderOpen, Images, ScanLine, type LucideIcon } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Button, Segmented } from '@/components/ui';
import { captureAndQueue, type CaptureMethod } from '@/lib/capture';
import { formatMoney } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { enqueue, type Capture } from '@/lib/queue';
import { showToast } from '@/lib/toast';
import { colors, fonts, radius, space, type, useHex } from '@/lib/theme';
import { getTransaction } from '@/lib/api';
import { useConnection } from '@/lib/connection';
import { merchantName, useMerchantNames } from '@/lib/merchants';

const COLS = 3;
const GAP = 4;

/**
 * "Add a receipt": the three ways in (scan, photo library, files) and the
 * latest photos and screenshots right here, because a receipt is usually the
 * last thing you photographed or screenshotted. Opened for a payment it adds
 * one receipt to that payment; opened bare it can add several, each matched
 * later (a payment is suggested from the reading).
 */
export default function AddReceipt() {
  // Only the payment id comes from the link; what is shown and attached is the server's own payment.
  const p = useLocalSearchParams<{ txId?: string }>();
  const conn = useConnection();
  const own = useMerchantNames();
  const tl = useT();
  const txq = useQuery({ queryKey: ['tx', p.txId], queryFn: () => getTransaction(conn!, p.txId!), enabled: !!conn && !!p.txId });
  const t = txq.data;
  const tx: Capture['transaction'] | undefined = t
    ? { id: t.id, label: merchantName(t.merchant_name ?? t.description, own, tl.lang), amount: t.amount, currency: t.currency, date: t.date }
    : undefined;
  const hex = useHex();
  const { width } = useWindowDimensions();
  const tile = Math.floor((width - space(4) * 2 - GAP * (COLS - 1)) / COLS);

  const [perm, setPerm] = useState<MediaLibrary.PermissionResponse | null>(null);
  const [filter, setFilter] = useState<'recent' | 'screenshots'>('recent');
  const [assets, setAssets] = useState<MediaLibrary.Asset[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (f: typeof filter) => {
    // Android does not mark screenshots; it keeps them in an album of their own.
    const album = f === 'screenshots' && process.env.EXPO_OS === 'android' ? await MediaLibrary.getAlbumAsync('Screenshots') : undefined;
    if (album === null) return setAssets([]);
    const r = await MediaLibrary.getAssetsAsync({
      first: 60,
      album,
      mediaType: MediaLibrary.MediaType.photo,
      sortBy: [[MediaLibrary.SortBy.creationTime, false]],
    });
    const list = f === 'screenshots' && !album ? r.assets.filter((a) => a.mediaSubtypes?.includes('screenshot')) : r.assets;
    setAssets(list.slice(0, 30));
  }, []);

  useEffect(() => {
    MediaLibrary.getPermissionsAsync(false, ['photo']).then((s) => {
      setPerm(s);
      if (s.granted) void load(filter);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function allow() {
    const s = await MediaLibrary.requestPermissionsAsync(false, ['photo']);
    setPerm(s);
    if (s.granted) void load(filter);
    else if (!s.canAskAgain) Linking.openSettings();
  }

  // Opened for a payment: wait for the server's copy, so the receipt is never filed unlinked by accident.
  const waiting = !!p.txId && !tx;

  async function via(method: CaptureMethod) {
    if (waiting) return;
    try {
      const c = await captureAndQueue(method, tx);
      if (c) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.back();
      }
    } catch (e) {
      Alert.alert(tl('Could not add the receipt'), e instanceof Error ? e.message : String(e));
    }
  }

  function toggle(id: string) {
    Haptics.selectionAsync();
    setPicked((cur) => (tx ? (cur[0] === id ? [] : [id]) : cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  async function addPicked() {
    if (!assets || waiting) return;
    setBusy(true);
    try {
      for (const id of picked) {
        const a = assets.find((x) => x.id === id);
        if (!a) continue;
        // iOS: the original's own file. Android's uri is that already, and asking there needs the photo's location.
        let uri = process.env.EXPO_OS === 'ios' ? ((await MediaLibrary.getAssetInfoAsync(a)).localUri ?? a.uri) : a.uri;
        let name = a.filename || `photo-${a.creationTime}.jpg`;
        // HEIC and friends become a JPEG the archive and the reader both take.
        if (!/\.(jpe?g|png)$/i.test(name)) {
          const img = await ImageManipulator.manipulate(uri).renderAsync();
          const saved = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
          uri = saved.uri;
          name = name.replace(/\.[^.]+$/, '') + '.jpg';
        }
        await enqueue({ uri, fileName: name, mimeType: name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg', source: 'file_upload', transaction: tx });
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (picked.length > 1) showToast(tl('{n} receipts added', { n: picked.length }));
      router.back();
    } catch (e) {
      Alert.alert(tl('Could not add the receipt'), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: space(4), paddingBottom: space(10), gap: space(4) }}>
        <View style={{ gap: 2 }}>
          <Text style={[type.display, { fontSize: 24, lineHeight: 30 }]}>{tl('Add a receipt')}</Text>
          {tx ? <Text style={type.meta}>{tl('For {name} · {amount}', { name: tx.label, amount: formatMoney(tx.amount, tx.currency) })}</Text> : null}
        </View>

        <View style={{ flexDirection: 'row', gap: space(3) }}>
          <Way icon={ScanLine} label={tl('Scan')} onPress={() => via('scan')} primary />
          <Way icon={Images} label={tl('Photos')} onPress={() => via('photo')} />
          <Way icon={FolderOpen} label={tl('Files')} onPress={() => via('file')} />
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space(2) }}>
          <Text style={type.label}>{tl('Recent')}</Text>
          {perm?.granted ? (
            <Segmented
              value={filter}
              onChange={(f) => {
                setFilter(f);
                setPicked([]);
                void load(f);
              }}
              options={[
                { key: 'recent', label: tl('Photos') },
                { key: 'screenshots', label: tl('Screenshots') },
              ]}
            />
          ) : null}
        </View>

        {picked.length ? (
          <Button title={picked.length > 1 ? tl('Add {n} receipts', { n: picked.length }) : tl('Add receipt')} onPress={addPicked} busy={busy} />
        ) : null}

        {perm && !perm.granted ? (
          <View style={st.allow}>
            <Text style={[type.body, { textAlign: 'center' }]}>{tl('Show your latest photos and screenshots here')}</Text>
            <Text style={[type.meta, { textAlign: 'center' }]}>{tl('Most receipts are the last thing you photographed.')}</Text>
            <Button title={perm.canAskAgain ? tl('Allow access') : tl('Open Settings')} variant="outline" size="sm" onPress={allow} style={{ marginTop: space(2) }} />
          </View>
        ) : assets && assets.length === 0 ? (
          <Text style={[type.meta, { paddingVertical: space(6), textAlign: 'center' }]}>
            {filter === 'screenshots' ? tl('No recent screenshots.') : tl('No photos yet.')}
          </Text>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
            {(assets ?? Array.from({ length: 9 }, (_, i) => ({ id: `s${i}` }) as MediaLibrary.Asset)).map((a) => {
              const on = picked.includes(a.id);
              return (
                <Pressable
                  key={a.id}
                  disabled={!assets}
                  onPress={() => toggle(a.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={{ width: tile, height: tile }}>
                  {a.uri ? (
                    <Image source={a.uri} recyclingKey={a.id} style={st.thumb} contentFit="cover" transition={120} />
                  ) : (
                    <View style={[st.thumb, { backgroundColor: colors.muted }]} />
                  )}
                  {on ? (
                    <View style={st.selected}>
                      <View style={st.check}>
                        <Check size={14} strokeWidth={2.5} color={hex.onPrimary} />
                      </View>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        )}
        {perm?.accessPrivileges === 'limited' ? (
          <Text style={type.meta}>
            {tl('Showing only the photos you shared with Accounted.')}{' '}
            <Text style={{ textDecorationLine: 'underline', color: colors.foreground }} onPress={() => Linking.openSettings()}>
              {tl('Change')}
            </Text>
          </Text>
        ) : null}
    </ScrollView>
  );
}

function Way({ icon: Icon, label, onPress, primary }: { icon: LucideIcon; label: string; onPress: () => void; primary?: boolean }) {
  const hex = useHex();
  return (
    <Pressable
      accessibilityRole="button"
      onPressIn={() => Haptics.selectionAsync()}
      onPress={onPress}
      style={({ pressed }) => [st.way, primary && { backgroundColor: colors.primary, borderColor: colors.primary }, pressed && { opacity: 0.8 }]}>
      <Icon size={22} strokeWidth={1.5} color={primary ? hex.onPrimary : hex.foreground} />
      <Text style={[st.wayText, primary && { color: colors.onPrimary }]}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  way: {
    flex: 1,
    height: 84,
    borderRadius: radius.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(2),
  },
  wayText: { fontFamily: fonts.medium, fontSize: 14, color: colors.foreground },
  thumb: { width: '100%', height: '100%', borderRadius: radius.leaf },
  selected: {
    ...{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
    borderRadius: radius.leaf,
    borderWidth: 3,
    borderColor: colors.primary,
    alignItems: 'flex-end',
    padding: 6,
  },
  check: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  allow: {
    alignItems: 'center',
    gap: space(1),
    paddingVertical: space(8),
    borderRadius: radius.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
});
