/**
 * Parse a rupee amount rendered as "Rs. 1500" / "Rs. 1,500" into a whole number.
 * Throws instead of returning NaN so a rendering problem fails loudly with the raw text.
 */
export function parseRupees(text: string): number {
  const match = text.replace(/\s+/g, ' ').trim().match(/^Rs\.\s?([\d,]+)$/i);
  if (!match || match[1] === undefined) {
    throw new Error(`Cannot parse a rupee amount from "${text}". Expected the format "Rs. <whole number>".`);
  }
  return Number(match[1].replace(/,/g, ''));
}

export function formatRupees(amount: number): string {
  return `Rs. ${amount}`;
}
