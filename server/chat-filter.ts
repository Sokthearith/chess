/**
 * A small chat filter. It masks a short list of slurs (keeping the first
 * letter), and reports how many it found so the hub can mute repeat offenders.
 * It is deliberately small: it catches the common cases, and reports and
 * moderators handle the rest. Matching ignores case, common letter swaps
 * (0→o, 1→i, 3→e, 4→a, 5→s, @→a, $→s) and letters typed three or more
 * times in a row. Only whole words match, so "raccoon" or "Niger" are safe.
 */

const WORDS = [
  'nigger',
  'nigga',
  'faggot',
  'fag',
  'retard',
  'tranny',
  'kike',
  'spic',
  'chink',
  'gook',
  'wetback',
  'coon',
  'dyke',
  'cunt',
  'whore',
  'kys',
]

const SWAPS: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', $: 's', '7': 't' }

/** Lower case, letter swaps undone, runs of one letter cut to two. */
function squeeze(word: string): string {
  let out = ''
  for (const ch of word.toLowerCase()) {
    const c = SWAPS[ch] ?? ch
    if (c === out[out.length - 1] && c === out[out.length - 2]) continue
    out += c
  }
  return out
}

const BANNED = new Set(WORDS.map(squeeze))
// Plurals and simple endings: "slurs", "slurred".
const ENDINGS = ['s', 'es', 'ed', 'ing', 'z']

function isBanned(token: string): boolean {
  const w = squeeze(token)
  if (BANNED.has(w)) return true
  return ENDINGS.some((e) => w.endsWith(e) && BANNED.has(w.slice(0, -e.length)))
}

export function filterChat(text: string): { text: string; hits: number } {
  let hits = 0
  // Tokens are runs of letters, digits and the swap characters, so "n1gg3r" is one token.
  const out = text.replace(/[\p{L}\p{N}@$]+/gu, (token) => {
    if (!isBanned(token)) return token
    hits++
    return token[0] + '*'.repeat(token.length - 1)
  })
  return { text: out, hits }
}
