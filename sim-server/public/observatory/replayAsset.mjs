// The standalone page stores these files outside the bundle, so the
// simulation worker never gets a copy of the guide's recordings.
export function replayAsset(file, page = globalThis.document) {
  const embedded = page?.getElementById?.('guide-' + file)?.textContent;
  return embedded ? new URL(embedded) : new URL(file, import.meta.url);
}
