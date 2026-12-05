// Bloquea búsquedas relacionadas con K-pop en todos los comandos de búsqueda.
const KPOP_TERMS = /\b(?:k[\s-]?pop|korean\s+pop|pop\s+coreano|bts|bangtan|blackpink|black\s+pink|twice|stray\s+kids|skz|tomorrow\s+x\s+together|enhypen|seventeen|exo|aespa|ive|newjeans|le\s+sserafim|lesserafim|itzy|nct|ateez|mamamoo|red\s+velvet|got7|bigbang|babymonster|riize|treasure|jungkook|jimin|suga|jisoo|jennie|hyunjin|felix|cha\s+eun\s+woo|kpop\s+idol)\b/i

export function isKpopRelatedQuery(value) {
  return KPOP_TERMS.test(String(value || '').normalize('NFKC'))
}

export const KPOP_BLOCK_MESSAGE = '🚫 No pueden buscar esa mierda.'
