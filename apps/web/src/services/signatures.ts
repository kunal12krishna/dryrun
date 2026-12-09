import type { DetectedFunction, Language } from '@dryrun/core';
import { useSession } from '../state/session';
import { detectFunctions } from './parse';

let timer: ReturnType<typeof setTimeout> | null = null;
let latest = 0;
let pending: { language: Language; code: string } | null = null;

async function detectNow(language: Language, code: string): Promise<DetectedFunction[]> {
  const ticket = ++latest;
  try {
    const functions = await detectFunctions(language, code);
    if (ticket === latest) useSession.getState().setFunctions(functions);
    return functions;
  } catch {
    // Parsing failures leave the previous signature in place; the run reports real errors.
    return useSession.getState().functions;
  }
}

/** Re-detect the entry point shortly after typing stops. Stale answers are dropped. */
export function scheduleSignatureDetection(language: Language, code: string, delayMs = 250): void {
  if (timer) clearTimeout(timer);
  pending = { language, code };
  timer = setTimeout(() => {
    timer = null;
    pending = null;
    void detectNow(language, code);
  }, delayMs);
}

/**
 * Make sure the signature matches the code right now. Run and Analyse call this, so pressing ⌘↵
 * straight after loading a sample or typing doesn't use a stale (or missing) signature.
 */
export async function ensureSignatures(language: Language, code: string): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  const needed = pending !== null || useSession.getState().functions.length === 0;
  pending = null;
  if (needed) await detectNow(language, code);
}
