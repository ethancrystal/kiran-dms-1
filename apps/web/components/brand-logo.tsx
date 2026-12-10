import Link from "next/link";

export function KiranEmblem({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 4v16" />
      <path d="M20 4L4 12" />
      <path d="M4 12l16 8" />
    </svg>
  );
}

export function BrandLogo({ href = "/", className = "" }: { href?: string; className?: string }) {
  return (
    <Link
      href={href}
      className={className ? `brand-home-link ${className}` : "brand-home-link"}
      title="Back to Home"
      aria-label="Kiran DMS — Back to home"
    >
      <span className="brand-emblem" aria-hidden="true">
        <KiranEmblem size={16} />
      </span>
      <strong>Kiran DMS</strong>
    </Link>
  );
}
