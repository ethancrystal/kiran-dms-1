import Link from "next/link";
import { supabaseConfigured } from "@/lib/env";

export default function Home() {
  return (
    <main className="landing-main">
      {/* Header with Brand Emblem & Live Telemetry */}
      <header className="portal-header">
        <div className="portal-brand-wrap">
          <div className="portal-emblem" aria-hidden="true">
            <svg
              width="26"
              height="26"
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
          </div>
          <div className="portal-brand-text">
            <h1>Kiran DMS</h1>
            <p className="portal-brand-subtitle">
              Kiran Company · Karachi Wholesale Distribution
            </p>
          </div>
        </div>

        <div className="portal-telemetry">
          <div
            className={`portal-status-pill ${supabaseConfigured ? "ok" : "warn"}`}
            role="status"
          >
            <span
              className={`portal-pulse-dot ${supabaseConfigured ? "ok" : "warn"}`}
              aria-hidden="true"
            />
            <span>
              {supabaseConfigured
                ? "Backend Operational · Supabase Online"
                : "Configuration Required"}
            </span>
          </div>
          <span className="portal-location-tag">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 2a8 8 0 0 0-8 8c0 5.25 8 12 8 12s8-6.75 8-12a8 8 0 0 0-8-8z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            Karachi, PK
          </span>
        </div>
      </header>

      {/* Hero Section */}
      <section className="portal-hero" aria-labelledby="hero-heading">
        <div className="portal-eyebrow">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
          </svg>
          <span>B2B Distribution Management System · Karachi Wholesale</span>
        </div>
        <h2 id="hero-heading" className="portal-hero-title">
          Enterprise Salon Distribution with Verifiable Invariants
        </h2>
        <p className="portal-hero-desc">
          Purpose-built wholesale distribution gateway uniting field sales representatives,
          verified salon partners, and central office management across Karachi with
          offline-first synchronization and cryptographic audit integrity.
        </p>
      </section>

      {/* KPI Stat Ribbon (Executive Slide Grade) */}
      <section
        className="portal-kpi-ribbon"
        aria-label="System Performance and Scale Metrics"
      >
        <div className="portal-kpi-card">
          <span className="portal-kpi-num">Offline-First</span>
          <span className="portal-kpi-label">Field PWA</span>
          <span className="portal-kpi-desc">
            Autonomous field operations and queue synchronization
          </span>
        </div>
        <div className="portal-kpi-card">
          <span className="portal-kpi-num">Zero Float</span>
          <span className="portal-kpi-label">Integer Paisa</span>
          <span className="portal-kpi-desc">
            Exact integer accounting across all orders and ledger entries
          </span>
        </div>
        <div className="portal-kpi-card">
          <span className="portal-kpi-num">Dual Control</span>
          <span className="portal-kpi-label">Maker-Checker</span>
          <span className="portal-kpi-desc">
            Role separation for approvals, price overrides, and reversals
          </span>
        </div>
        <div className="portal-kpi-card">
          <span className="portal-kpi-num">SHA-256</span>
          <span className="portal-kpi-label">Audit Chain</span>
          <span className="portal-kpi-desc">
            Cryptographic append-only hash-chained event ledger
          </span>
        </div>
      </section>

      {/* 3-Role Bento Grid */}
      <section className="portal-role-grid" aria-label="Portal Entry Roles">
        {/* Role 1: Field Sales Rep PWA */}
        <article className="portal-role-card">
          <div>
            <div className="portal-role-card-top">
              <div className="portal-role-icon icon-rep" aria-hidden="true">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
                  <line x1="12" y1="18" x2="12.01" y2="18" />
                </svg>
              </div>
              <span className="portal-card-badge badge-rep">
                Field Operations · Offline PWA
              </span>
            </div>

            <h2>Field Sales Reps</h2>
            <p className="portal-role-desc">
              Autonomous route operations, fast offline order taking, van stock tracking,
              and daily settlement reconciliation.
            </p>

            <ul className="portal-feature-list">
              <li className="portal-feature-item">
                <svg
                  className="portal-tick-icon"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>Offline-first IndexedDB queue with background sync</span>
              </li>
              <li className="portal-feature-item">
                <svg
                  className="portal-tick-icon"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>Daily route visits, salon ledgers &amp; cash collection</span>
              </li>
              <li className="portal-feature-item">
                <svg
                  className="portal-tick-icon"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>Van stock inventory tracking with cash bag limits</span>
              </li>
            </ul>
          </div>

          <div>
            <Link className="portal-btn-main btn-rep" href="/app">
              Launch Field App (PWA)
            </Link>
            <div className="portal-sublinks">
              <Link href="/app">Field app</Link>
              <Link href="/app/day">Route Plan</Link>
              <Link href="/app/orders">Order Queue</Link>
            </div>
          </div>
        </article>

        {/* Role 2: Salon Partners Portal */}
        <article className="portal-role-card">
          <div>
            <div className="portal-role-card-top">
              <div className="portal-role-icon icon-salon" aria-hidden="true">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                  <polyline points="9 22 9 12 15 12 15 22" />
                </svg>
              </div>
              <span className="portal-card-badge badge-salon">
                Salon Client Portal · Self-Service
              </span>
            </div>

            <h2>Salon Partners</h2>
            <p className="portal-role-desc">
              Dedicated client portal for wholesale ordering, item catalog exploration,
              and historical account statements.
            </p>

            <ul className="portal-feature-list">
              <li className="portal-feature-item">
                <svg
                  className="portal-tick-icon"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>24/7 wholesale catalogue with verified wholesale pricing</span>
              </li>
              <li className="portal-feature-item">
                <svg
                  className="portal-tick-icon"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>Real-time order history, delivery tracking &amp; invoices</span>
              </li>
              <li className="portal-feature-item">
                <svg
                  className="portal-tick-icon"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>Ledger statements with transparent paisa accounting</span>
              </li>
            </ul>
          </div>

          <div>
            <Link className="portal-btn-main btn-salon" href="/salon/login">
              Access Salon Portal
            </Link>
            <div className="portal-sublinks">
              <Link href="/salon/login">Salon portal</Link>
              <Link href="/salon">Account Overview</Link>
              <Link href="/office/login">Sign In</Link>
            </div>
          </div>
        </article>

        {/* Role 3: Central Office */}
        <article className="portal-role-card">
          <div>
            <div className="portal-role-card-top">
              <div className="portal-role-icon icon-office" aria-hidden="true">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </div>
              <span className="portal-card-badge badge-office">
                Executive &amp; Operations · AAL2 Required
              </span>
            </div>

            <h2>Central Office</h2>
            <p className="portal-role-desc">
              Administrative command center for territory management, inventory controls,
              approvals, and audits.
            </p>

            <ul className="portal-feature-list">
              <li className="portal-feature-item">
                <svg
                  className="portal-tick-icon"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>Owner &amp; manager roles with mandatory TOTP (AAL2)</span>
              </li>
              <li className="portal-feature-item">
                <svg
                  className="portal-tick-icon"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>Procurement, pricing tiers, approvals &amp; van bag limits</span>
              </li>
              <li className="portal-feature-item">
                <svg
                  className="portal-tick-icon"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>Append-only SHA-256 audit ledger &amp; live telemetry</span>
              </li>
            </ul>
          </div>

          <div>
            <Link className="portal-btn-main btn-office" href="/office">
              Enter Central Office
            </Link>
            <div className="portal-sublinks">
              <Link href="/office">Office (owner / manager)</Link>
              <Link href="/office/login">Office Login</Link>
              <Link href="/forgot-password">Reset Password</Link>
            </div>
          </div>
        </article>
      </section>

      {/* Architectural & Financial Invariants Section */}
      <section className="portal-trust-section" aria-labelledby="trust-heading">
        <div className="portal-section-head">
          <h3 id="trust-heading" className="portal-section-title">
            Architectural &amp; Financial Invariants
          </h3>
          <p className="portal-section-sub">
            Engineered with mathematical guarantees to protect wholesale cash flows and inventory
            integrity.
          </p>
        </div>

        <div className="portal-trust-grid">
          <div className="portal-trust-card">
            <div className="portal-trust-icon" aria-hidden="true">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" />
                <path d="M12 18V6" />
              </svg>
            </div>
            <h3>Zero-Float Paisa Math</h3>
            <p>
              All currency values are stored and calculated strictly in integer paisa (bigint).
              Never floats, eliminating rounding discrepancies across multi-tiered invoices.
            </p>
          </div>

          <div className="portal-trust-card">
            <div className="portal-trust-icon" aria-hidden="true">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
            </div>
            <h3>AAL2 Central Governance</h3>
            <p>
              Office access requires mandatory TOTP authenticator enforcement (AAL2) with strict
              role segregation between owner and operational managers.
            </p>
          </div>

          <div className="portal-trust-card">
            <div className="portal-trust-icon" aria-hidden="true">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="1" y="3" width="15" height="13" />
                <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
                <circle cx="5.5" cy="18.5" r="2.5" />
                <circle cx="18.5" cy="18.5" r="2.5" />
              </svg>
            </div>
            <h3>Van &amp; Bag Limit Controls</h3>
            <p>
              Physical cash collection and van stock carrying caps are validated in real time before
              orders settle, preventing unhedged route liabilities.
            </p>
          </div>
        </div>
      </section>

      {/* Quick Utility Strip */}
      <section
        className="portal-quick-bar"
        aria-label="Quick Access Credentials and Utilities"
      >
        <div className="portal-quick-info">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
          <span>Need quick access to credentials or system onboarding?</span>
        </div>
        <div className="portal-quick-links">
          <Link className="portal-quick-link" href="/forgot-password">
            Reset Office Password
          </Link>
          <Link className="portal-quick-link" href="/change-password">
            Change Password
          </Link>
          <Link className="portal-quick-link" href="/office/login">
            Staff Login (MFA)
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="portal-footer">
        <div className="portal-footer-left">
          <strong>Kiran Company (Pvt) Ltd</strong>
          <span>Wholesale Cosmetic &amp; Salon Distribution Systems · Karachi, Pakistan</span>
        </div>
        <div className="portal-footer-right">
          <span>KIRAN-DMS-CORE v1.4.0 · STABLE-ENTERPRISE</span>
          <div>SEC-01 / SEC-02 · AUDIT VERIFIED</div>
        </div>
      </footer>
    </main>
  );
}
