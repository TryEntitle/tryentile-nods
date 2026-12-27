import i18next from 'i18next';
import { setWebTextFormatter } from './web-text';
import { registerServerTextCatalog, setServerTextFormatter } from './server-text';
import ICU from 'i18next-icu';
import { initReactI18next } from 'react-i18next';
import {
  canonicalLanguage,
  fallbackLanguage,
  isLanguageCode,
  languageDir,
  languages,
  resolveLanguage,
  type LanguageCode,
} from '../../shared/locales';
import { englishTranslations, loadTranslations } from '../../shared/locales/catalogs';

const storedKey = 'nod.language';

function storedLanguage(): string | null {
  try {
    return localStorage.getItem(storedKey);
  } catch {
    return null;
  }
}

function storeLanguage(code: LanguageCode | null) {
  try {
    if (code) localStorage.setItem(storedKey, code);
    else localStorage.removeItem(storedKey);
  } catch {}
}

function browserLanguages(): string[] {
  if (typeof window === 'undefined') return [];
  const nav = window.navigator;
  if (!nav) return [];
  return [...(nav.languages ?? []), ...(nav.language ? [nav.language] : [])];
}

function initialLanguage(): LanguageCode {
  const stored = canonicalLanguage(storedLanguage());
  if (stored) return stored;
  return resolveLanguage(browserLanguages()) ?? fallbackLanguage;
}

let selectedLanguage = initialLanguage();

export function currentLanguage(): LanguageCode {
  return selectedLanguage;
}

export function currentDirection() {
  return languageDir(currentLanguage());
}

export function onUiLanguageChange(listener: (code: LanguageCode) => void) {
  uiLanguageListeners.add(listener);
  return () => uiLanguageListeners.delete(listener);
}

export function detectSystemLanguage(): LanguageCode | null {
  return resolveLanguage(browserLanguages());
}

export function languageName(code: string): string {
  return isLanguageCode(code) ? languages[code].name : code;
}

function applyDocumentLanguage() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = currentLanguage();
  document.documentElement.dir = currentDirection();
}

const instance = i18next.createInstance().use(ICU).use(initReactI18next);
const namespaces = Object.keys(englishTranslations);
const loadedLanguages = new Set<LanguageCode>([fallbackLanguage]);
const languageLoads = new Map<LanguageCode, Promise<void>>();
const uiLanguageListeners = new Set<(code: LanguageCode) => void>();
let languageRequest = 0;
let pendingLanguage: LanguageCode | null = null;
function loadLanguage(code: LanguageCode): Promise<void> {
  if (loadedLanguages.has(code)) return Promise.resolve();
  const existing = languageLoads.get(code);
  if (existing) return existing;
  const loading = loadTranslations(code)
    .then((resources) => {
      for (const [namespace, messages] of Object.entries(resources))
        instance.addResourceBundle(code, namespace, messages, true, true);
      loadedLanguages.add(code);
    })
    .catch((error) => {
      languageLoads.delete(code);
      throw error;
    });
  languageLoads.set(code, loading);
  return loading;
}

function changeLanguage(code: LanguageCode, request: number): Promise<void> {
  return (async () => {
    await loadLanguage(code);
    if (request === languageRequest) await instance.changeLanguage(code);
  })()
    .catch(() => {
      if (request === languageRequest && code !== fallbackLanguage)
        return requestLanguage(fallbackLanguage);
    })
    .finally(() => {
      if (request === languageRequest) pendingLanguage = null;
    });
}

function requestLanguage(target: LanguageCode): Promise<void> {
  const request = ++languageRequest;
  const needsChange = pendingLanguage !== null || instance.resolvedLanguage !== target;
  pendingLanguage = target;
  selectedLanguage = target;
  applyDocumentLanguage();
  for (const listener of uiLanguageListeners) listener(target);
  if (!needsChange && loadedLanguages.has(target)) {
    pendingLanguage = null;
    return Promise.resolve();
  }
  return changeLanguage(target, request);
}

export const i18nReady = (async () => {
  await instance.init({
    resources: { [fallbackLanguage]: englishTranslations },
    lng: fallbackLanguage,
    fallbackLng: fallbackLanguage,
    supportedLngs: Object.keys(languages),
    nonExplicitSupportedLngs: true,
    defaultNS: 'common',
    ns: namespaces,
    interpolation: { escapeValue: false },
    i18nFormat: { requiresOtherClause: true },
  });
  await requestLanguage(selectedLanguage);
})().catch(async () => {
  selectedLanguage = fallbackLanguage;
  applyDocumentLanguage();
  for (const listener of uiLanguageListeners) listener(fallbackLanguage);
  try {
    await requestLanguage(fallbackLanguage);
  } catch {}
});

instance.on('languageChanged', (code) => {
  const active = canonicalLanguage(code);
  if (active) selectedLanguage = active;
  applyDocumentLanguage();
});
applyDocumentLanguage();

if (typeof window !== 'undefined')
  window.addEventListener('storage', (event) => {
    if (event.key !== storedKey) return;
    const stored = event.newValue;
    const code = canonicalLanguage(stored);
    if (stored === null)
      void requestLanguage(resolveLanguage(browserLanguages()) ?? fallbackLanguage);
    else if (code) void requestLanguage(code);
  });

export function setUiLanguage(code: LanguageCode | null) {
  storeLanguage(code);
  void requestLanguage(code ?? resolveLanguage(browserLanguages()) ?? fallbackLanguage);
}

export function syncUiLanguage(preference: string | null | undefined) {
  if (preference === undefined) return;
  const code = canonicalLanguage(preference);
  storeLanguage(code);
  void requestLanguage(code ?? resolveLanguage(browserLanguages()) ?? fallbackLanguage);
}

const translate = (key: string, params?: Record<string, unknown>) =>
  params ? instance.t(key, params) : instance.t(key);
setWebTextFormatter(translate);
setServerTextFormatter(translate);
registerServerTextCatalog(englishTranslations);

export default instance;
