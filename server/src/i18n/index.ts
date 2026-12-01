import { en, type MsgKey } from './en.js';
import { it } from './it.js';

export type { MsgKey };
export type Params = Record<string, string | number>;

export const LANGS = { en, it } as const;
export type Lang = keyof typeof LANGS;
export const DEFAULT_LANG: Lang = 'en';

/** A translatable message: key + parameters. */
export interface Msg { key: MsgKey; params?: Params }

export function isMsgKey(k: string): k is MsgKey {
  return Object.prototype.hasOwnProperty.call(en, k);
}

/** Translates a key. Parameter values starting with "@" are message keys and get translated too. */
export function t(lang: Lang, key: MsgKey, params: Params = {}): string {
  const dict: Record<string, string> = LANGS[lang] ?? en;
  const template = dict[key] ?? en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (m, name: string) => {
    const v = params[name];
    if (v === undefined) return m;
    const s = String(v);
    return s.startsWith('@') && isMsgKey(s.slice(1)) ? t(lang, s.slice(1) as MsgKey) : s;
  });
}

export const tm = (lang: Lang, m: Msg) => t(lang, m.key, m.params);

/** Language from the X-Lang header (set by the GUI) or Accept-Language. */
export function langFromHeaders(xLang?: string | string[], acceptLanguage?: string): Lang {
  const candidates = [
    ...(typeof xLang === 'string' ? [xLang] : []),
    ...(acceptLanguage ?? '').split(',').map((p) => p.split(';')[0]),
  ];
  for (const c of candidates) {
    const code = c.trim().toLowerCase().slice(0, 2);
    if (code in LANGS) return code as Lang;
  }
  return DEFAULT_LANG;
}

/**
 * Messages saved in the database (e.g. run errors) are stored as "i18n:<key> <json params>"
 * and translated when read.
 */
export function storeMsg(key: MsgKey, params?: Params): string {
  return `i18n:${key}${params ? ` ${JSON.stringify(params)}` : ''}`;
}

export function readStored(lang: Lang, stored: string | null): string | null {
  if (!stored) return stored;
  const m = /^i18n:([\w.]+)(?: (.*))?$/s.exec(stored);
  if (!m || !isMsgKey(m[1])) return stored;
  let params: Params | undefined;
  try {
    params = m[2] ? JSON.parse(m[2]) : undefined;
  } catch {
    params = undefined;
  }
  return t(lang, m[1], params);
}
