/**
 * A click-to-chat link (contact-us TRD D1). The path takes E.164 digits with no `+` and no spaces — a `+`
 * there is read as part of the number and the link resolves to nothing.
 */
export function waMeUrl(digits: string, message = ""): string {
  const text = message.trim();
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
