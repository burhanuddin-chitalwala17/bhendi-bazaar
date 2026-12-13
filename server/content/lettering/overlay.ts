import sharp from "sharp";

/**
 * The repair when a model's lettering is still wrong (ai-images/social-posts D2): the exact words
 * composited over a picture painted without any, in the shop's heading face where the host has it.
 */

const escapeXml = (text: string) =>
  text.replace(/[<>&'"]/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[char] as string);

/** A bold capital W's advance, in ems, in the widest of the faces a shop may choose. */
const WIDEST_ADVANCE_EM = 1;

/** Fonts the worker may have when it lacks the shop's own; each draws ₹ (Q54). */
const FALLBACK_FAMILIES = ["Noto Sans", "DejaVu Sans", "sans-serif"];

export async function placeLettering(picture: Buffer, words: readonly string[], family: string): Promise<Buffer> {
  const { width, height } = await sharp(picture).metadata();
  if (!width || !height || words.length === 0) return picture;
  // Sized so the longest line fits 90% of the width at the widest glyphs' advance (review: a 40-character
  // line at 6% of the width ran off both edges).
  const longest = Math.max(...words.map((word) => [...word].length));
  const size = Math.max(8, Math.floor(Math.min(width * 0.06, (width * 0.9) / (longest * WIDEST_ADVANCE_EM))));
  const line = Math.round(size * 1.35);
  const pad = Math.round(size * 0.6);
  const band = Math.min(height, words.length * line + pad * 2);
  const families = [family, ...FALLBACK_FAMILIES].map((name) => (name === "sans-serif" ? name : `'${escapeXml(name)}'`)).join(", ");
  const lines = words
    .map((word, index) => {
      const y = height - band + pad + Math.round(size * 1.05) + index * line;
      return `<text x="${Math.round(width / 2)}" y="${y}" text-anchor="middle">${escapeXml(word)}</text>`;
    })
    .join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
    `<rect x="0" y="${height - band}" width="${width}" height="${band}" fill="#000000" fill-opacity="0.55"/>` +
    `<g font-family="${families}" font-size="${size}" font-weight="700" fill="#ffffff">${lines}</g></svg>`;
  return await sharp(picture).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toBuffer();
}
