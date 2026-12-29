let isKnown: boolean | undefined;

/** Whether the browser can show 3D. This is asked before any of it is loaded. */
export function hasWebGL(): boolean {
  if (isKnown === undefined) {
    const context = document.createElement('canvas').getContext('webgl2');
    isKnown = Boolean(context);
    // Browsers only allow a few at a time.
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return isKnown;
}
