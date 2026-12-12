/**
 * PII Masking utility for customer phones and sensitive identifiers (AMB-SEC-02, AMB-SEC-03).
 *
 * Protects customer privacy on POS display cells, thermal receipts, and printouts.
 */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "—";
  const clean = phone.trim();
  if (clean.length < 6) return clean;
  // If clean starts with +91, preserve country prefix
  if (clean.startsWith("+91") && clean.length >= 13) {
    const main = clean.slice(3);
    return `+91 ${main.slice(0, 2)}XXXXXX${main.slice(-2)}`;
  }
  return `${clean.slice(0, 2)}XXXXXX${clean.slice(-2)}`;
}
