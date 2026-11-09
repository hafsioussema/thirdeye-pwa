"use client";

import QRCode from "qrcode";
import * as React from "react";

/** A QR drawn in the browser by the local `qrcode` library (no external service). `value` is always one of our own links or codes. */
export function QrCode({ value, label, size = 224 }: { value: string; label: string; size?: number }) {
  const [svg, setSvg] = React.useState<string | null>(null);
  React.useEffect(() => {
    let live = true;
    QRCode.toString(value, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then((s) => live && setSvg(s)).catch(() => live && setSvg(null));
    return () => { live = false; };
  }, [value]);
  if (!svg) return <div role="img" aria-label={label} style={{ width: size, height: size }} className="animate-pulse rounded-md bg-muted" />;
  // The SVG comes from the qrcode library and encodes our own value: safe to inline. White background on purpose: scanners need contrast.
  return <div role="img" aria-label={label} style={{ width: size, height: size }} className="rounded-md bg-white p-2 [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />;
}
