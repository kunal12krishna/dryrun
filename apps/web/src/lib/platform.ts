/** True on macOS and iOS, where the command key replaces Ctrl in shortcuts. */
export const isApple =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

export const MOD_LABEL = isApple ? '⌘' : 'Ctrl';
