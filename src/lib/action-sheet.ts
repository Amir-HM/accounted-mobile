import { useSyncExternalStore } from 'react';
import { ActionSheetIOS, Alert, type AlertButton } from 'react-native';

/**
 * The system's list of choices and its text prompt. iOS has both natively;
 * Android has neither, so there ActionSheetHost draws them with the same
 * options and the same callbacks.
 */
export type SheetOptions = { title?: string; message?: string; options: string[]; cancelButtonIndex: number };
export type PromptButton = Omit<AlertButton, 'onPress'> & { onPress?: (value?: string) => void };

export type Dialog =
  | ({ kind: 'sheet'; id: number; done: (i: number) => void } & SheetOptions)
  | { kind: 'prompt'; id: number; title: string; message: string; buttons: PromptButton[]; value: string };

let current: Dialog | null = null;
let seq = 0;
const listeners = new Set<() => void>();

function show(next: Dialog | null) {
  const previous = current;
  current = next;
  listeners.forEach((l) => l());
  // A sheet that is replaced counts as cancelled: a caller may be waiting for its answer.
  if (next && previous?.kind === 'sheet') previous.done(previous.cancelButtonIndex);
}

export function showActionSheet(options: SheetOptions, done: (i: number) => void) {
  if (process.env.EXPO_OS === 'ios') ActionSheetIOS.showActionSheetWithOptions(options, done);
  else show({ kind: 'sheet', id: ++seq, done, ...options });
}

export function promptText(title: string, message: string, buttons: PromptButton[], value: string) {
  if (process.env.EXPO_OS === 'ios') Alert.prompt(title, message, buttons, 'plain-text', value);
  else show({ kind: 'prompt', id: ++seq, title, message, buttons, value });
}

/** Close first, then answer: the answer may open the next dialog. */
export function answerSheet(d: Extract<Dialog, { kind: 'sheet' }>, i: number) {
  if (current?.id !== d.id) return;
  current = null;
  listeners.forEach((l) => l());
  d.done(i);
}

export function answerPrompt(d: Extract<Dialog, { kind: 'prompt' }>, button: PromptButton | undefined, value: string) {
  if (current?.id !== d.id) return;
  current = null;
  listeners.forEach((l) => l());
  button?.onPress?.(value);
}

/** Back, a tap outside, or leaving the app. */
export function cancelDialog() {
  if (current?.kind === 'sheet') answerSheet(current, current.cancelButtonIndex);
  else if (current) answerPrompt(current, current.buttons.find((b) => b.style === 'cancel'), current.value);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => current;
export const useDialog = () => useSyncExternalStore(subscribe, snapshot);
