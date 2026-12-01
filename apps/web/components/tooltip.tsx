"use client";

import { type CSSProperties, type ReactNode, useEffect, useId, useRef, useState } from "react";

export type TooltipPosition = "top" | "bottom" | "left" | "right";
export type TooltipAlign = "center" | "left" | "right";

export type TooltipProps = {
  /** Rich tooltip content */
  content?: ReactNode;
  /** Plain text shorthand for tooltip content */
  text?: string;
  /** Trigger element(s) */
  children: ReactNode;
  /** Placement relative to the trigger. Defaults to "top". */
  position?: TooltipPosition;
  /** Horizontal alignment for top/bottom tooltips. Defaults to "center". */
  align?: TooltipAlign;
  /** Controlled open state. If undefined, hover and focus control visibility. */
  open?: boolean;
  /** Additional CSS class names on the wrapper */
  className?: string;
  /** Unique ID for aria-describedby linkage */
  id?: string;
  /** Expands the wrapper to full width (useful around full-width buttons) */
  fullWidth?: boolean;
  /** Additional inline styles on wrapper */
  style?: CSSProperties;
};

const POSITION_STYLES: Record<TooltipPosition, CSSProperties> = {
  top: {
    bottom: "calc(100% + 6px)",
    left: "50%",
    transform: "translateX(-50%)",
  },
  bottom: {
    top: "calc(100% + 6px)",
    left: "50%",
    transform: "translateX(-50%)",
  },
  left: {
    right: "calc(100% + 6px)",
    top: "50%",
    transform: "translateY(-50%)",
  },
  right: {
    left: "calc(100% + 6px)",
    top: "50%",
    transform: "translateY(-50%)",
  },
};

/**
 * Clean, accessible, reusable Tooltip component for Kiran DMS.
 * Supports hover, keyboard focus, Escape dismissal, role="tooltip", and aria-describedby linkage.
 */
export function Tooltip({
  content,
  text,
  children,
  position = "top",
  align = "center",
  open,
  className = "",
  id,
  fullWidth = false,
  style,
}: TooltipProps) {
  const autoId = useId();
  const tooltipId = id ?? `tooltip-${autoId}`;
  const wrapperRef = useRef<HTMLSpanElement | null>(null);

  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  const displayContent = content ?? text;
  const isVisible = Boolean(displayContent && (open !== undefined ? open : hovered || focused));

  // Attach hover and focus listeners directly via ref to keep JSX semantic and accessible
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const onMouseEnter = () => setHovered(true);
    const onMouseLeave = () => setHovered(false);
    const onFocusIn = () => setFocused(true);
    const onFocusOut = () => setFocused(false);

    el.addEventListener("mouseenter", onMouseEnter);
    el.addEventListener("mouseleave", onMouseLeave);
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("focusout", onFocusOut);

    return () => {
      el.removeEventListener("mouseenter", onMouseEnter);
      el.removeEventListener("mouseleave", onMouseLeave);
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  // Dismiss tooltip when user presses Escape anywhere while it is visible
  useEffect(() => {
    if (!isVisible) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setHovered(false);
        setFocused(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isVisible]);

  if (!displayContent) {
    return <>{children}</>;
  }

  const wrapperStyle: CSSProperties = {
    position: "relative",
    display: fullWidth ? "block" : "inline-flex",
    alignItems: "center",
    width: fullWidth ? "100%" : undefined,
    ...style,
  };

  const alignStyle: CSSProperties =
    (position === "top" || position === "bottom") && align === "right"
      ? { left: "auto", right: 0, transform: "none", textAlign: "right" }
      : (position === "top" || position === "bottom") && align === "left"
        ? { left: 0, right: "auto", transform: "none", textAlign: "left" }
        : {};

  const bubbleStyle: CSSProperties = {
    position: "absolute",
    zIndex: 60,
    pointerEvents: "none",
    padding: "0.35rem 0.65rem",
    fontSize: "0.8rem",
    lineHeight: 1.35,
    borderRadius: "var(--radius-s, 8px)",
    backgroundColor: "var(--fg, #1d1a19)",
    color: "var(--bg, #faf7f5)",
    border: "1px solid var(--border, #3a3330)",
    boxShadow: "var(--shadow-lg, 0 8px 24px rgba(0, 0, 0, 0.25))",
    maxWidth: "18rem",
    width: "max-content",
    textAlign: "center",
    wordBreak: "break-word",
    ...POSITION_STYLES[position],
    ...alignStyle,
  };

  return (
    <span
      ref={wrapperRef}
      className={`tooltip-wrapper ${className}`.trim()}
      style={wrapperStyle}
      aria-describedby={isVisible ? tooltipId : undefined}
    >
      {children}
      {isVisible && (
        <span id={tooltipId} role="tooltip" style={bubbleStyle} data-testid="tooltip-bubble">
          {displayContent}
        </span>
      )}
    </span>
  );
}
