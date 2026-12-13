/**
 * Normalizes user search queries to match real text regardless of harmless punctuation,
 * apostrophes, hyphens, and whitespace variations.
 *
 * For example:
 * - "mens" matches "Men's Classic Oxford Shirt"
 * - "t-shirt" or "tshirt" matches "Polo T-Shirt"
 * - "men's" matches "mens"
 */
export function extractSearchTokens(rawQuery: string): string[] {
  if (!rawQuery) return [];
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];

  const tokens = new Set<string>();

  const add = (t: string) => {
    const clean = t.trim();
    if (clean.length > 0) {
      tokens.add(clean);
      tokens.add(clean.toLowerCase());
    }
  };

  // 1. Literal query
  add(trimmed);

  // 2. Normalize smart/curly quotes to straight apostrophes
  const normalizedApostrophes = trimmed.replace(/[‘’]/g, "'");
  add(normalizedApostrophes);

  // 3. Apostrophe stripping ("men's" -> "mens", "women's" -> "womens")
  const strippedApostrophes = normalizedApostrophes.replace(/'/g, "");
  add(strippedApostrophes);

  // 4. Apostrophe expansion ("mens" -> "men's", "womens" -> "women's")
  if (/\bmens\b/i.test(normalizedApostrophes)) {
    add(normalizedApostrophes.replace(/\bmens\b/gi, "men's"));
    add(normalizedApostrophes.replace(/\bmens\b/gi, "men"));
  }
  if (/\bmen's\b/i.test(normalizedApostrophes)) {
    add(normalizedApostrophes.replace(/\bmen's\b/gi, "mens"));
    add(normalizedApostrophes.replace(/\bmen's\b/gi, "men"));
  }
  if (/\bwomens\b/i.test(normalizedApostrophes)) {
    add(normalizedApostrophes.replace(/\bwomens\b/gi, "women's"));
    add(normalizedApostrophes.replace(/\bwomens\b/gi, "women"));
  }
  if (/\bwomen's\b/i.test(normalizedApostrophes)) {
    add(normalizedApostrophes.replace(/\bwomen's\b/gi, "womens"));
    add(normalizedApostrophes.replace(/\bwomen's\b/gi, "women"));
  }
  if (/\bkids\b/i.test(normalizedApostrophes)) {
    add(normalizedApostrophes.replace(/\bkids\b/gi, "kid's"));
    add(normalizedApostrophes.replace(/\bkids\b/gi, "kid"));
  }

  // 5. Hyphenation variants ("t-shirt" <-> "tshirt")
  if (/t-shirt/i.test(normalizedApostrophes)) {
    add(normalizedApostrophes.replace(/t-shirt/gi, "tshirt"));
  }
  if (/tshirt/i.test(normalizedApostrophes)) {
    add(normalizedApostrophes.replace(/tshirt/gi, "t-shirt"));
  }

  // 6. Word-based tokens only when multiple words are typed so hyphenated SKUs remain intact
  const whitespaceWords = normalizedApostrophes
    .split(/\s+/)
    .map((w) => w.trim().replace(/^[^a-zA-Z0-9']+|[^a-zA-Z0-9']+$/g, ""))
    .filter((w) => w.length > 0);

  if (whitespaceWords.length > 1) {
    for (const w of whitespaceWords) {
      if (w.length >= 2) {
        add(w);
        const noApos = w.replace(/'/g, "");
        add(noApos);

        if (/^mens$/i.test(w)) {
          add("men's");
          add("men");
        } else if (/^men's$/i.test(w)) {
          add("mens");
          add("men");
        } else if (/^womens$/i.test(w)) {
          add("women's");
          add("women");
        } else if (/^women's$/i.test(w)) {
          add("womens");
          add("women");
        } else if (/^tshirt$/i.test(w)) {
          add("t-shirt");
        }
      }
    }
  }

  return Array.from(tokens).filter((t) => t.length > 0);
}
