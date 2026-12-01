import { useEffect, useState } from 'react';

export function useDebounced<T>(value: T, delay: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const h = setTimeout(() => setV(value), delay);
    return () => clearTimeout(h);
  }, [value, delay]);
  return v;
}

type Scheme = 'light' | 'dark';
const KEY = 'nmap-tasks.theme';

function initialScheme(): Scheme {
  try {
    const s = localStorage.getItem(KEY);
    if (s === 'light' || s === 'dark') return s;
  } catch {
    /* storage not available */
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

// Apply the saved/system color mode as soon as the app loads (login page included)
document.documentElement.setAttribute('data-bs-theme', initialScheme());

/** Bootstrap 5.3 color modes (data-bs-theme on <html>) */
export function useColorScheme() {
  const [scheme, setScheme] = useState<Scheme>(initialScheme);
  useEffect(() => {
    document.documentElement.setAttribute('data-bs-theme', scheme);
    try {
      localStorage.setItem(KEY, scheme);
    } catch {
      /* storage not available */
    }
  }, [scheme]);
  return { scheme, toggle: () => setScheme((s) => (s === 'dark' ? 'light' : 'dark')) };
}
