/** 32 cryptographically random bytes encoded as base64url (43 chars). */
export function createShareId(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  bytes.forEach((byte) => (binary += String.fromCharCode(byte)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function extractProjectId(value: string): string | null {
  const input = value.trim();
  if (/^[A-Za-z0-9_-]{43}$/.test(input)) return input;
  const relativeMatch = input.match(/(?:^|\/)p\/([A-Za-z0-9_-]{43})(?:[/?#]|$)/);
  if (relativeMatch) return relativeMatch[1];
  try {
    const url = new URL(input);
    return url.pathname.match(/\/p\/([A-Za-z0-9_-]{43})(?:\/|$)/)?.[1] || null;
  } catch { return null; }
}
