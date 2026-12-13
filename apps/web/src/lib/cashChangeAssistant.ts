/**
 * Smart Cash Change Assistant ("Chillar Saver") for Indian Retail.
 *
 * Helps cashiers save loose coins/small notes when a bill ends in odd rupees:
 * e.g. for ₹487, paying ₹507 lets the counter return a clean single ₹20 note
 * instead of ₹13 in loose coins and small notes.
 */

export interface SmartTenderSuggestion {
  label: string;
  tenderAmount: number;
  changeDue: number;
  reason: string;
  isChillarSaver?: boolean;
}

export function computeChillarSaverSuggestions(
  totalMinor: number,
  lang: "en" | "hi" = "en",
): SmartTenderSuggestion[] {
  if (totalMinor <= 0) return [];
  const total = Math.ceil(totalMinor / 100);
  if (total % 10 === 0 && total % 50 === 0) return [];

  const suggestions: SmartTenderSuggestion[] = [];
  const seen = new Set<number>();

  // Suggest tender amounts where adding ₹1..₹19 above a ₹50 boundary yields a single clean note back
  const returnNotes = [10, 20, 50, 100];
  for (const cleanReturn of returnNotes) {
    const tenderAmount = total + cleanReturn;
    const base50 = Math.floor(tenderAmount / 50) * 50;
    const extraCoins = tenderAmount - base50;

    if (
      base50 >= total &&
      extraCoins >= 1 &&
      extraCoins <= 19 &&
      !seen.has(tenderAmount)
    ) {
      seen.add(tenderAmount);
      suggestions.push({
        label: lang === "hi" ? `₹${tenderAmount} लें` : `Ask ₹${tenderAmount}`,
        tenderAmount,
        changeDue: cleanReturn,
        reason:
          lang === "hi"
            ? `सीधा ₹${cleanReturn} नोट वापस (चिल्लर बचत)`
            : `Return ₹${cleanReturn} note`,
        isChillarSaver: true,
      });
    }
  }

  return suggestions.slice(0, 3);
}

export function computeSmartTenders(
  totalMinor: number,
  lang: "en" | "hi" = "en",
): SmartTenderSuggestion[] {
  if (totalMinor <= 0) return [];
  const total = Math.ceil(totalMinor / 100);
  const suggestions: SmartTenderSuggestion[] = [
    {
      label: lang === "hi" ? `बराबर ₹${total}` : `Exact ₹${total}`,
      tenderAmount: total,
      changeDue: 0,
      reason: lang === "hi" ? "कोई चिल्लर नहीं" : "Exact change",
    },
  ];

  const chillar = computeChillarSaverSuggestions(totalMinor, lang);
  for (const c of chillar) {
    if (!suggestions.some((s) => s.tenderAmount === c.tenderAmount)) {
      suggestions.push(c);
    }
  }

  const nextNotes = [50, 100, 200, 500, 1000, 2000];
  for (const note of nextNotes) {
    if (note > total && !suggestions.some((s) => s.tenderAmount === note)) {
      suggestions.push({
        label: `₹${note}`,
        tenderAmount: note,
        changeDue: note - total,
        reason: lang === "hi" ? `₹${note - total} वापस` : `Return ₹${note - total}`,
      });
    }
    if (suggestions.length >= 5) break;
  }

  return suggestions.slice(0, 5);
}
