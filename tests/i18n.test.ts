import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { IntlMessageFormat } from 'intl-messageformat';
import { JSDOM } from 'jsdom';
import {
  canonicalLanguage,
  fallbackLanguage,
  isLanguageCode,
  languageDir,
  languages,
  resolveLanguage,
  type LanguageCode,
} from '../src/shared/locales/index.ts';
import { loadTranslations } from '../src/shared/locales/catalogs.ts';

const translations = Object.fromEntries(
  await Promise.all(
    (Object.keys(languages) as LanguageCode[]).map(async (code) => [
      code,
      await loadTranslations(code),
    ]),
  ),
) as Record<LanguageCode, Record<string, object>>;

function flatten(value: unknown, prefix = ''): Map<string, string> {
  const leaves = new Map<string, string>();
  if (typeof value === 'string') leaves.set(prefix, value);
  else if (value && typeof value === 'object')
    for (const [key, child] of Object.entries(value))
      for (const [path, leaf] of flatten(child, prefix ? `${prefix}.${key}` : key))
        leaves.set(path, leaf);
  return leaves;
}

function countPounds(node: unknown): number {
  if (Array.isArray(node)) {
    let total = 0;
    for (const child of node) total += countPounds(child);
    return total;
  }
  if (!node || typeof node !== 'object') return 0;
  const entry = node as Record<string, unknown>;
  let total = entry.type === 'pound' ? 1 : 0;
  for (const child of Object.values(entry)) total += countPounds(child);
  return total;
}

function collect(
  node: unknown,
  out: {
    args: Set<string>;
    tags: Set<string>;
    plurals: Map<string, Set<string>>;
    casePounds: Map<string, number>;
    pounds: number;
  },
): void {
  if (Array.isArray(node)) {
    for (const child of node) collect(child, out);
    return;
  }
  if (!node || typeof node !== 'object') return;
  const entry = node as Record<string, unknown>;
  if (typeof entry.variableName === 'string') out.args.add(entry.variableName);
  if (typeof entry.tag === 'string') out.tags.add(entry.tag);
  if (typeof entry.pluralType === 'string' && typeof entry.value === 'string') {
    const cases = out.plurals.get(entry.value) ?? new Set<string>();
    for (const [name, option] of Object.entries((entry.options ?? {}) as Record<string, unknown>)) {
      cases.add(name);
      const key = `${entry.value}\u0000${name}`;
      out.casePounds.set(key, (out.casePounds.get(key) ?? 0) + countPounds(option));
    }
    out.plurals.set(entry.value, cases);
  }
  if (entry.type === 'pound') out.pounds++;
  for (const child of Object.values(entry)) collect(child, out);
}

function messageArguments(locale: string, message: string) {
  const formatter = new IntlMessageFormat(message, locale, undefined, { ignoreTag: true });
  const ast = (formatter as unknown as { ast: unknown }).ast;
  const out = {
    args: new Set<string>(),
    tags: new Set<string>(),
    plurals: new Map<string, Set<string>>(),
    casePounds: new Map<string, number>(),
    pounds: 0,
  };
  collect(ast, out);
  for (const match of message.matchAll(/<\/?([a-zA-Z][\w-]*|\d+)>/g)) out.tags.add(match[1]);
  return out;
}

test('every language registers a resource file per namespace of English', () => {
  const namespaces = Object.keys(translations.en);
  assert.ok(namespaces.length > 0);
  for (const code of Object.keys(translations)) {
    assert.deepEqual(
      Object.keys(translations[code as keyof typeof translations]).sort(),
      [...namespaces].sort(),
      `${code} must ship exactly the namespaces of English`,
    );
    for (const namespace of namespaces) {
      const english = flatten(translations.en[namespace]);
      const translated = flatten(translations[code as keyof typeof translations][namespace]);
      const missing = [...english.keys()].filter((key) => !translated.has(key));
      const extra = [...translated.keys()].filter((key) => !english.has(key));
      assert.deepEqual(missing, [], `${code}/${namespace} is missing keys`);
      assert.deepEqual(extra, [], `${code}/${namespace} has keys English does not`);
    }
  }
});

test('translations keep exactly the placeholders of English', () => {
  const samples = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 17, 20, 21, 100, 101, 1000, 1000001];
  for (const code of Object.keys(translations)) {
    if (code === fallbackLanguage) continue;
    const observed = new Set<string>(
      samples.map((value) => new Intl.PluralRules(code).select(value)),
    );
    for (const namespace of Object.keys(translations.en)) {
      const english = flatten(translations.en[namespace]);
      const translated = flatten(translations[code as keyof typeof translations][namespace]);
      for (const [key, message] of english) {
        const source = messageArguments('en', message);
        const target = messageArguments(code, translated.get(key)!);
        assert.deepEqual(
          [...target.args].sort(),
          [...source.args].sort(),
          `${code}/${namespace}:${key} changes the placeholders of English`,
        );
        assert.deepEqual(
          [...target.tags].sort(),
          [...source.tags].sort(),
          `${code}/${namespace}:${key} changes the rich-text tags of English`,
        );
        assert.deepEqual(
          [...target.plurals.keys()].sort(),
          [...source.plurals.keys()].sort(),
          `${code}/${namespace}:${key} changes the plural arguments of English`,
        );
        for (const [argument, sourceCases] of source.plurals) {
          const targetCases = target.plurals.get(argument)!;
          assert.ok(sourceCases.has('other') && targetCases.has('other'));
          for (const value of samples) {
            const category = new Intl.PluralRules(code).select(value);
            assert.ok(
              targetCases.has(category) || targetCases.has(`=${value}`),
              `${code}/${namespace}:${key} lacks the ${category} category selected for ${value}`,
            );
          }
          const sourceOtherPounds = source.casePounds.get(`${argument}\u0000other`) ?? 0;
          for (const pluralCase of targetCases) {
            assert.ok(
              pluralCase === 'other' || pluralCase.startsWith('=') || observed.has(pluralCase),
              `${code}/${namespace}:${key} uses plural case ${pluralCase}, which ${code} does not have`,
            );
            const expected =
              source.casePounds.get(`${argument}\u0000${pluralCase}`) ?? sourceOtherPounds;
            assert.equal(
              target.casePounds.get(`${argument}\u0000${pluralCase}`) ?? 0,
              expected,
              `${code}/${namespace}:${key} changes the # marks of plural case ${pluralCase}`,
            );
          }
        }
      }
    }
  }
});

test('every catalog message parses and every value is non-empty', () => {
  for (const [code, resources] of Object.entries(translations))
    for (const [namespace, messages] of Object.entries(resources))
      for (const [key, value] of flatten(messages, namespace)) {
        new IntlMessageFormat(value, code, undefined, { ignoreTag: true });
        assert.ok(value.trim().length > 0, `${value} ${key} is empty`);
      }
});

test('the language registry answers code, direction and browser detection', () => {
  for (const [code, name, dir] of [
    ['bg', 'Български', 'ltr'],
    ['cs', 'Čeština', 'ltr'],
    ['da', 'Dansk', 'ltr'],
    ['de', 'Deutsch', 'ltr'],
    ['el', 'Ελληνικά', 'ltr'],
    ['en', 'English', 'ltr'],
    ['es', 'Español', 'ltr'],
    ['et', 'Eesti', 'ltr'],
    ['fi', 'Suomi', 'ltr'],
    ['fr', 'Français', 'ltr'],
    ['ga', 'Gaeilge', 'ltr'],
    ['he', 'עברית', 'rtl'],
    ['hr', 'Hrvatski', 'ltr'],
    ['hu', 'Magyar', 'ltr'],
    ['it', 'Italiano', 'ltr'],
    ['lt', 'Lietuvių', 'ltr'],
    ['lv', 'Latviešu', 'ltr'],
    ['mt', 'Malti', 'ltr'],
    ['nl', 'Nederlands', 'ltr'],
    ['pl', 'Polski', 'ltr'],
    ['pt', 'Português', 'ltr'],
    ['ro', 'Română', 'ltr'],
    ['sk', 'Slovenčina', 'ltr'],
    ['sl', 'Slovenščina', 'ltr'],
    ['sv', 'Svenska', 'ltr'],
  ] as const) {
    assert.ok(isLanguageCode(code));
    assert.equal(languageDir(code), dir);
    assert.equal(languages[code].name, name);
  }
  assert.ok(!isLanguageCode('xx'));
  assert.ok(!isLanguageCode(42));
  assert.equal(fallbackLanguage, 'en');
  assert.equal(languageDir('fr'), languages.fr.dir);
  assert.equal(languageDir('he'), 'rtl');
  assert.equal(languageDir('nl'), 'ltr');
  assert.equal(languageDir('xx'), 'ltr');
  assert.equal(languageDir(null), 'ltr');
  assert.equal(resolveLanguage(['fr-FR', 'fr', 'en']), 'fr');
  assert.equal(resolveLanguage(['tr', 'fr']), 'fr');
  assert.equal(resolveLanguage(['fr', 'tr']), 'fr');
  assert.equal(resolveLanguage(['he-IL']), 'he');
  assert.equal(resolveLanguage(['nl-BE']), 'nl');
  assert.equal(resolveLanguage(['pt-PT']), 'pt');
  assert.equal(resolveLanguage([]), null);
});

test('preferences canonicalize registered interface languages and preserve explicit clears', async () => {
  const { validatePreferences } = await import('../src/server/preferences.ts');
  for (const [value, expected] of [
    ['fr-FR', 'fr'],
    ['pt-PT', 'pt'],
    ['nl-BE', 'nl'],
    ['fr', 'fr'],
  ] as const)
    assert.deepEqual(validatePreferences({ language: value }), { language: expected });
  assert.deepEqual(validatePreferences({ language: null }), { language: null });
  assert.equal(canonicalLanguage('ja-JP'), null);
  assert.equal(canonicalLanguage('zz-ZZ'), null);
  assert.equal(canonicalLanguage('fr_FR'), null);
  assert.throws(() => validatePreferences({ language: 'ja-JP' }), /supported language/);
  assert.throws(() => validatePreferences({ language: 'zz' }), /supported language/);
});

test('server text requires an explicit key instead of guessing duplicate English values', async () => {
  const { englishTranslations } = await import('../src/shared/locales/catalogs.ts');
  const { registerServerTextCatalog, serverText, setServerTextFormatter } =
    await import('../src/web/lib/server-text.ts');
  registerServerTextCatalog(englishTranslations);
  const calls: Array<{ key: string; params?: Record<string, unknown> }> = [];
  setServerTextFormatter((key, params) => {
    calls.push({ key, params });
    return key;
  });
  assert.equal(serverText('Expired'), 'Expired');
  assert.equal(serverText('View'), 'View');
  assert.equal(serverText('Chat'), 'Chat');
  assert.equal(
    serverText('Schedule not found.', 'common:server.schedules.notFound'),
    'common:server.schedules.notFound',
  );
  assert.equal(serverText('Nod’s browser: Chrome'), 'common:server.errors.browserNamed');
  assert.deepEqual(calls, [
    { key: 'common:server.schedules.notFound', params: undefined },
    { key: 'common:server.errors.browserNamed', params: { browser: 'Chrome' } },
  ]);
  setServerTextFormatter(undefined);
});

test('web language loading and preference changes stay synchronized', async (t) => {
  const browser = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://example.test/',
  });
  const names = ['window', 'document', 'localStorage', 'navigator'] as const;
  const previous = new Map(
    names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  for (const [name, value] of Object.entries({
    window: browser.window,
    document: browser.window.document,
    localStorage: browser.window.localStorage,
    navigator: browser.window.navigator,
  }))
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  t.after(() => {
    for (const name of names) {
      const descriptor = previous.get(name);
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
    browser.window.close();
  });
  const settle = async () => {
    for (let index = 0; index < 20; index++) await new Promise((resolve) => setTimeout(resolve, 0));
  };
  browser.window.localStorage.setItem('nod.language', 'fr-FR');
  const i18n = await import('../src/web/lib/i18n.ts');
  await i18n.i18nReady;
  assert.equal(i18n.currentLanguage(), 'fr');
  assert.equal(i18n.default.t('settings:apps.connect'), 'Connecter');
  assert.equal(browser.window.document.documentElement.lang, 'fr');
  const dates = await import('../src/web/lib/date-format.ts');
  dates.setDateFormat({ locale: null, language: 'en', hourCycle: 'auto', timeZone: null });
  i18n.setUiLanguage('fr');
  await settle();
  assert.equal(i18n.currentLanguage(), 'fr');
  assert.equal(i18n.default.resolvedLanguage, 'fr');
  assert.equal(browser.window.localStorage.getItem('nod.language'), 'fr');
  assert.equal(browser.window.document.documentElement.lang, 'fr');
  assert.equal(
    dates.formatCalendarDate('2024-01-02'),
    new Intl.DateTimeFormat('fr', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(Date.UTC(2024, 0, 2)),
  );
  dates.setDateFormat({ locale: null, language: 'de', hourCycle: 'auto', timeZone: null });
  await settle();
  assert.equal(i18n.currentLanguage(), 'de');
  assert.equal(i18n.default.resolvedLanguage, 'de');
  assert.equal(browser.window.localStorage.getItem('nod.language'), 'de');
  assert.equal(
    dates.formatCalendarDate('2024-01-02'),
    new Intl.DateTimeFormat('de', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(Date.UTC(2024, 0, 2)),
  );
  Object.defineProperty(browser.window.navigator, 'languages', {
    value: ['he-IL'],
    configurable: true,
  });
  Object.defineProperty(browser.window.navigator, 'language', {
    value: 'he-IL',
    configurable: true,
  });
  i18n.setUiLanguage(null);
  await settle();
  assert.equal(i18n.currentLanguage(), 'he');
  assert.equal(i18n.default.resolvedLanguage, 'he');
  assert.equal(browser.window.document.documentElement.dir, 'rtl');
  assert.equal(browser.window.localStorage.getItem('nod.language'), null);
  Object.defineProperty(browser.window.navigator, 'languages', {
    value: ['xx'],
    configurable: true,
  });
  Object.defineProperty(browser.window.navigator, 'language', { value: 'xx', configurable: true });
  i18n.setUiLanguage(null);
  await settle();
  assert.equal(i18n.currentLanguage(), 'en');
  assert.equal(i18n.default.resolvedLanguage, 'en');
  assert.equal(browser.window.document.documentElement.dir, 'ltr');
});

test('literal web translation call sites use registered source keys', async () => {
  const sourceRoot = new URL('../src/web/', import.meta.url);
  const files: string[] = [];
  async function collect(directory: URL) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = new URL(entry.isDirectory() ? `${entry.name}/` : entry.name, directory);
      if (entry.isDirectory()) await collect(path);
      else if (/\.tsx?$/.test(entry.name)) files.push(path.pathname);
    }
  }
  await collect(sourceRoot);
  const englishKeys = new Set(
    Object.entries(translations.en).flatMap(([namespace, messages]) =>
      [...flatten(messages).keys()].map((key) => `${namespace}:${key}`),
    ),
  );
  const invalid: string[] = [];
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    const hooks: Array<{ index: number; variable: string; namespace: string }> = [];
    for (const match of source.matchAll(
      /\bconst\s+\{([^}]+)\}\s*=\s*useTranslation\(\s*(?:['"]([\w-]+)['"]\s*)?\)/g,
    )) {
      const namespace = match[2] ?? 'common';
      for (const binding of match[1]!.split(',')) {
        const parts = binding.split(':');
        const variable = (parts[1]?.trim() ?? parts[0]!.trim()).trim();
        if (variable) hooks.push({ index: match.index!, variable, namespace });
      }
    }
    for (const match of source.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(\s*['"]([^'"]+)['"]/g)) {
      const variable = match[1]!;
      const hook = hooks
        .filter((entry) => entry.variable === variable && entry.index < match.index!)
        .at(-1);
      if (!hook) continue;
      const key = match[2]!.includes(':') ? match[2]! : `${hook.namespace}:${match[2]}`;
      if (!englishKeys.has(key)) invalid.push(`${file}: ${variable}(${match[2]}) -> ${key}`);
    }
    for (const match of source.matchAll(/\bi18n\.t\(\s*['"]([^'"]+)['"]/g)) {
      const key = match[1]!.includes(':') ? match[1]! : `common:${match[1]}`;
      if (!englishKeys.has(key)) invalid.push(`${file}: i18n.t(${match[1]}) -> ${key}`);
    }
  }
  assert.deepEqual(invalid, []);
});
