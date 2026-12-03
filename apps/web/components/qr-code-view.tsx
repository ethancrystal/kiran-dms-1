"use client";

import { useMemo } from "react";
import { generateQrCode } from "@/lib/qr";

export interface QrCodeViewProps {
  value: string;
  size?: number;
  quietZone?: number;
  foreground?: string;
  background?: string;
  className?: string;
}

/**
 * Pure React SVG QR Code component without dangerouslySetInnerHTML.
 * Uses a single unified SVG `<path>` for all dark modules:
 * - 100% immune to XSS
 * - 0 DOM array key overhead (no React list keys needed)
 * - Ultra lightweight rendering on budget mobile devices
 */
export function QrCodeView({
  value,
  size = 200,
  quietZone = 4,
  foreground = "#111827",
  background = "#ffffff",
  className,
}: QrCodeViewProps) {
  const { totalDim, pathData } = useMemo(() => {
    try {
      const qr = generateQrCode(value, "M");
      const dim = qr.size + quietZone * 2;
      let d = "";
      for (let r = 0; r < qr.size; r++) {
        for (let c = 0; c < qr.size; c++) {
          if (qr.modules[r][c]) {
            d += `M${c + quietZone},${r + quietZone}h1v1h-1z `;
          }
        }
      }
      return { totalDim: dim, pathData: d };
    } catch (e) {
      console.error("Failed to generate QR code", e);
      return { totalDim: 0, pathData: "" };
    }
  }, [value, quietZone]);

  if (!totalDim || !pathData) return null;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${totalDim} ${totalDim}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      aria-label="Verifiable QR Code"
      className={className}
      style={{ display: "block" }}
    >
      <title>Verifiable QR Code</title>
      <rect width={totalDim} height={totalDim} fill={background} />
      <path d={pathData} fill={foreground} />
    </svg>
  );
}
