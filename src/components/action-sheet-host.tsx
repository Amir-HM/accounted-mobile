import { useEffect, useState } from 'react';
import { AppState, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { answerPrompt, answerSheet, cancelDialog, useDialog, type Dialog } from '@/lib/action-sheet';
import { colors, fonts, radius, space, type } from '@/lib/theme';

/** Draws the action sheets and text prompts on Android; iOS shows its own (lib/action-sheet). */
export function ActionSheetHost() {
  const d = useDialog();
  // A dialog is a window of its own, above the app-switcher cover: close it when the app is left.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'background' && cancelDialog());
    return () => sub.remove();
  }, []);
  if (!d) return null;
  return d.kind === 'sheet' ? <Sheet key={d.id} d={d} /> : <Prompt key={d.id} d={d} />;
}

function Sheet({ d }: { d: Extract<Dialog, { kind: 'sheet' }> }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={cancelDialog}>
      <View style={st.sheetRoot}>
        <Pressable accessible={false} importantForAccessibility="no" style={[StyleSheet.absoluteFill, st.scrim]} onPress={cancelDialog} />
        <View accessibilityViewIsModal style={[st.sheet, { paddingBottom: insets.bottom + space(2) }]}>
          {d.title || d.message ? (
            <View style={st.head}>
              {d.title ? <Text style={type.bodyMedium}>{d.title}</Text> : null}
              {d.message ? <Text style={[type.meta, { lineHeight: 18 }]}>{d.message}</Text> : null}
            </View>
          ) : null}
          <ScrollView style={{ flexGrow: 0 }} bounces={false}>
            {d.options.map((label, i) => (
              <Pressable
                key={i}
                accessibilityRole="button"
                onPress={() => answerSheet(d, i)}
                style={({ pressed }) => [st.option, i > 0 && st.divider, pressed && { backgroundColor: colors.muted }]}>
                <Text style={[type.body, i === d.cancelButtonIndex && { color: colors.mutedForeground }]}>{label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Prompt({ d }: { d: Extract<Dialog, { kind: 'prompt' }> }) {
  const [value, setValue] = useState(d.value);
  return (
    <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={cancelDialog}>
      <KeyboardAvoidingView behavior="padding" style={st.promptRoot}>
        <Pressable accessible={false} importantForAccessibility="no" style={[StyleSheet.absoluteFill, st.scrim]} onPress={cancelDialog} />
        <View accessibilityViewIsModal style={st.prompt}>
          <Text style={type.bodyMedium}>{d.title}</Text>
          <Text style={[type.meta, { lineHeight: 18 }]}>{d.message}</Text>
          <TextInput
            style={st.input}
            value={value}
            onChangeText={setValue}
            autoFocus
            selectTextOnFocus
            returnKeyType="done"
            onSubmitEditing={() =>
              answerPrompt(
                d,
                d.buttons.find((b) => b.isPreferred),
                value,
              )
            }
          />
          <View style={st.buttons}>
            {d.buttons.map((b, i) => (
              <Pressable key={i} accessibilityRole="button" hitSlop={8} onPress={() => answerPrompt(d, b, value)} style={st.button}>
                <Text
                  style={[
                    type.bodyMedium,
                    b.style === 'cancel' && { color: colors.mutedForeground },
                    b.style === 'destructive' && { color: colors.destructive },
                  ]}>
                  {b.text}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const st = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(0, 0, 0, 0.4)' },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '80%',
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    overflow: 'hidden',
  },
  head: {
    gap: space(1),
    paddingHorizontal: space(6),
    paddingVertical: space(4),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  option: { minHeight: 52, justifyContent: 'center', paddingHorizontal: space(6), paddingVertical: space(3) },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  promptRoot: { flex: 1, justifyContent: 'center', padding: space(6) },
  prompt: { backgroundColor: colors.card, borderRadius: radius.panel, padding: space(6), gap: space(3) },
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
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: space(6), paddingTop: space(2) },
  button: { minHeight: 36, justifyContent: 'center' },
});
