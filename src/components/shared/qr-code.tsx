import { qrMatrix } from "@server/shared/qr";
import { cn } from "@/lib/utils";

/** The four-module quiet zone ISO 18004 asks for around the symbol. */
const QUIET = 4;

/**
 * A QR code drawn on the server as one SVG path (whatsapp-status-kit D3): no script, no image request.
 * Dark modules on the page background: the shop portal is light-only, and a scanner needs that contrast.
 */
export function QrCode({ text, label, className }: { text: string; label: string; className?: string }) {
  const modules = qrMatrix(text);
  const size = modules.length + QUIET * 2;
  let path = "";
  modules.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) path += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
    }),
  );
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={cn("aspect-square bg-background fill-foreground", className)}
    >
      <path d={path} />
    </svg>
  );
}
