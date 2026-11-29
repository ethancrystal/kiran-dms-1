"use client";

import { type ReactNode, useState } from "react";
import { type DomainTermKey, getTerm } from "@/lib/bilingual-terms";

export type BilingualTooltipProps = {
  /** English primary text (default render) */
  en: string;
  /** Urdu script text (revealed on hover/focus) */
  ur?: string;
  /** Roman Urdu transliteration (revealed on hover/focus) */
  urRoman?: string;
  className?: string;
  children?: ReactNode;
};

/**
 * Accessible Bilingual Tooltip Component (Rule #7 & Layman's Guide compliance).
 * Renders standard English by default; reveals Urdu and Roman Urdu on hover/focus.
 */
export function BilingualTooltip({ en, ur, urRoman, className = "", children }: BilingualTooltipProps) {
  const [open, setOpen] = useState(false);

  if (!ur && !urRoman) {
    return <span className={className}>{children ?? en}</span>;
  }

  const tooltipText = [ur, urRoman].filter(Boolean).join(" · ");

  return (
    <span
      className={`relative inline-block cursor-help ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      role="tooltip"
      aria-label={`${en} (${tooltipText})`}
    >
      <span>{children ?? en}</span>
      {open && (
        <span
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 px-2.5 py-1 text-xs font-normal text-white bg-slate-900 rounded shadow-lg pointer-events-none whitespace-nowrap z-50 border border-slate-700"
          role="status"
        >
          {ur && <span className="font-serif ml-1">{ur}</span>}
          {ur && urRoman && <span> · </span>}
          {urRoman && <span className="italic">{urRoman}</span>}
        </span>
      )}
    </span>
  );
}

export type BilingualTermProps = {
  term: DomainTermKey;
  className?: string;
  children?: ReactNode;
};

/**
 * Standardized Bilingual Term using the domain dictionary.
 */
export function BilingualTerm({ term, className = "", children }: BilingualTermProps) {
  const def = getTerm(term);
  return (
    <BilingualTooltip en={def.en} ur={def.ur} urRoman={def.urRoman} className={className}>
      {children ?? def.en}
    </BilingualTooltip>
  );
}
