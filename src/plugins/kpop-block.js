// Bloquea búsquedas de K-pop, excepto las relacionadas con BTS.
const BTS_ALLOWED = /\b(?:bts|bangtan(?:\s+sonyeondan)?|방탄소년단|jungkook|jeon\s+jungkook|jimin|park\s+jimin|suga|agust\s+d|yoongi|min\s+yoongi|rm|rap\s+monster|namjoon|kim\s+namjoon|jin|seokjin|kim\s+seokjin|j\s*hope|hoseok|jung\s+hoseok|taehyung|kim\s+taehyung)\b/i

const KPOP_TERMS = /\b(?:k[\s-]?pop|korean\s+pop|pop\s+coreano|blackpink|black\s+pink|twice|stray\s+kids|skz|tomorrow\s+x\s+together|txt|enhypen|seventeen|exo|aespa|ive|newjeans|le\s+sserafim|lesserafim|itzy|nct|ateez|mamamoo|red\s+velvet|got7|bigbang|babymonster|riize|treasure|jisoo|jennie|rose\s+blackpink|lisa\s+blackpink|hyunjin|felix|cha\s+eun\s+woo|kpop\s+idol|idol\s+coreano|grupo\s+coreano|cantante\s+coreano)\b/i

export function isKpopRelatedQuery(value) {
  const query = String(value || '').normalize('NFKC')
  if (BTS_ALLOWED.test(query)) return false
  return KPOP_TERMS.test(query)
}

export const KPOP_BLOCK_MESSAGE = '🚫 No pueden buscar esa mierda.'
