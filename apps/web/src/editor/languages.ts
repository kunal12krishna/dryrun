import type { Extension } from '@codemirror/state';
import type { Language } from '@dryrun/core';

/** Each grammar is its own chunk, so the editor only downloads the language in use. */
const loaders: Record<Language, () => Promise<Extension>> = {
  cpp: () => import('@codemirror/lang-cpp').then((m) => m.cpp()),
  python: () => import('@codemirror/lang-python').then((m) => m.python()),
};

const cache = new Map<Language, Promise<Extension>>();

export function loadLanguage(language: Language): Promise<Extension> {
  let pending = cache.get(language);
  if (!pending) {
    pending = loaders[language]();
    cache.set(language, pending);
  }
  return pending;
}
