import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import 'dayjs/locale/it';
import localizedFormat from 'dayjs/plugin/localizedFormat';
import { setApiLang } from '../api/client';
import { en, type Key } from './en';
import { it } from './it';

dayjs.extend(localizedFormat);

export const LANGUAGES = { en, it } as const;
export type Lang = keyof typeof LANGUAGES;
export type { Key };
export const DEFAULT_LANG: Lang = 'en';
const STORAGE_KEY = 'nmap-tasks.lang';

export type TFunction = (key: Key, params?: Record<string, string | number>) => string;

function translate(lang: Lang, key: Key, params?: Record<string, string | number>): string {
  const template: string = LANGUAGES[lang][key] ?? en[key] ?? key;
  return params ? template.replace(/\{(\w+)\}/g, (m, n: string) => (params[n] !== undefined ? String(params[n]) : m)) : template;
}

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && saved in LANGUAGES) return saved as Lang;
  } catch {
    /* storage not available */
  }
  return DEFAULT_LANG;
}

function apply(lang: Lang) {
  setApiLang(lang);
  dayjs.locale(lang);
  document.documentElement.lang = lang;
}

interface Ctx { lang: Lang; setLang: (l: Lang) => void; t: TFunction }
const I18nContext = createContext<Ctx | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [lang, setLangState] = useState<Lang>(() => {
    const l = initialLang();
    apply(l);
    return l;
  });

  const setLang = useCallback(
    (l: Lang) => {
      apply(l);
      try {
        localStorage.setItem(STORAGE_KEY, l);
      } catch {
        /* storage not available */
      }
      setLangState(l);
      // labels, descriptions and messages coming from the server are translated server-side
      qc.invalidateQueries();
    },
    [qc],
  );

  const value = useMemo<Ctx>(() => ({ lang, setLang, t: (k, p) => translate(lang, k, p) }), [lang, setLang]);
  return (
    <I18nContext.Provider value={value}>
      {children}
    </I18nContext.Provider>
  );
}

export function useT(): Ctx {
  const c = useContext(I18nContext);
  if (!c) throw new Error('useT must be used inside I18nProvider');
  return c;
}
