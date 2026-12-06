// Parsing and converting player IDs. Pure functions, no DOM.

const STEAM64_BASE = 76561197960265728n;
const MAX_STEAM32 = 4294967295n;

export function steam64To32(steam64) {
  return (BigInt(steam64) - STEAM64_BASE).toString();
}

// Returns { id } (Steam32 as a string) or { error: 'empty' | 'vanity' | 'invalid' }.
export function parseId(input) {
  const text = String(input ?? '').trim();
  if (!text) return { error: 'empty' };

  // Steam vanity URLs (/id/name) cannot be resolved without Steam's API.
  if (/steamcommunity\.com\/id\//i.test(text)) return { error: 'vanity' };

  let digits = text;
  const link = text.match(/(?:opendota|dotabuff|stratz)\.com\/players\/(\d+)/i)
    || text.match(/steamcommunity\.com\/profiles\/(\d+)/i);
  if (link) digits = link[1];
  if (!/^\d+$/.test(digits)) return { error: 'invalid' };

  if (digits.length === 17 && digits.startsWith('7656119')) {
    return { id: steam64To32(digits) };
  }
  if (digits.length <= 10) {
    const n = BigInt(digits);
    if (n > 0n && n <= MAX_STEAM32) return { id: n.toString() };
  }
  return { error: 'invalid' };
}

// Deep links: "#id=1234". Returns a valid Steam32 string or null.
export function idFromHash(hash) {
  const m = String(hash ?? '').match(/[#&]id=(\d+)/);
  return m ? parseId(m[1]).id ?? null : null;
}

export const hashForId = (id) => `#id=${id}`;
