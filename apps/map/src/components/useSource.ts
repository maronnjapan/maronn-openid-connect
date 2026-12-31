import { useCallback, useEffect, useState } from 'react';
import type { SourceDocument } from '../types';

type LoadedSource = { url: string; document: SourceDocument } | { url: string; error: string };

export interface Source {
  /** The file, once it is loaded. */
  document?: SourceDocument;
  /** Why it could not be loaded. */
  error?: string;
  /** Load it again after an error. */
  retry: () => void;
}

/** Load a source file of the map by its url, once per url; nothing without a url. */
export function useSource(url: string | undefined): Source {
  const [loaded, setLoaded] = useState<LoadedSource | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (url === undefined) return;
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
        const document = (await response.json()) as SourceDocument;
        if (typeof document?.code !== 'string' || !Array.isArray(document.tokens)) throw new Error('コードの形式が正しくありません');
        if (!controller.signal.aborted) setLoaded({ url, document });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoaded({ url, error: error instanceof Error ? error.message : String(error) });
      });
    return () => controller.abort();
  }, [url, attempt]);
  const retry = useCallback(() => {
    setLoaded(null);
    setAttempt((count) => count + 1);
  }, []);
  // The file of the url before this one is not this one's.
  if (loaded === null || loaded.url !== url) return { retry };
  return 'document' in loaded ? { document: loaded.document, retry } : { error: loaded.error, retry };
}
