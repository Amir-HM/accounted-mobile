import type { Lang } from './i18n';

/**
 * The source strings speak of "this iPhone" and Face ID. On Android they say
 * phone instead: the few that name an Apple feature are written out here, the
 * rest only swap the word.
 */
const WORDING: Record<string, Record<Lang, string>> = {
  'Face ID lock': { en: 'App lock', sv: 'Applås' },
  'Cover amounts when you switch apps': {
    en: 'Cover amounts when you switch apps. Also blocks screenshots.',
    sv: 'Dölj belopp när du byter app. Stoppar också skärmbilder.',
  },
  'Set up Face ID or a passcode on this iPhone first.': {
    en: 'Set up a screen lock on this phone first.',
    sv: 'Ställ in ett skärmlås på den här telefonen först.',
  },
  'Create a key in Accounted under Settings → API with: {scopes}. It stays in this iPhone’s Keychain.': {
    en: 'Create a key in Accounted under Settings → API with: {scopes}. It is stored encrypted on this phone.',
    sv: 'Skapa en nyckel i Accounted under Inställningar → API med: {scopes}. Den sparas krypterad på den här telefonen.',
  },
  'Notifications need a real iPhone, not the simulator.': {
    en: 'Notifications need a real phone, not the emulator.',
    sv: 'Notiser kräver en riktig telefon, inte emulatorn.',
  },
  'Notifications are off for this app. Turn them on in iPhone Settings.': {
    en: 'Notifications are off for this app. Turn them on in Android Settings.',
    sv: 'Notiser är av för appen. Slå på dem i Androids inställningar.',
  },
};

export function androidWording(l: Lang, en: string, text: string): string {
  const own = WORDING[en]?.[l];
  if (own) return own;
  return l === 'sv' ? text.replace(/iPhonen/g, 'telefonen').replace(/iPhone/g, 'telefon') : text.replace(/iPhone/g, 'phone');
}
