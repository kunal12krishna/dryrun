import { createClient, type DetectedFunction, type Language, type RpcClient } from '@dryrun/core';
import type { ParseApi } from '@dryrun/lang/worker';
import ParseWorker from '@dryrun/lang/worker?worker';

let client: RpcClient<ParseApi> | null = null;

/** Detect functions in the editor's code, off the main thread. */
export function detectFunctions(language: Language, code: string): Promise<DetectedFunction[]> {
  client ??= createClient<ParseApi>(new ParseWorker({ name: 'parse' }));
  return client.call('detect', { language, code });
}
