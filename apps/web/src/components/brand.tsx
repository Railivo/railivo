import type { BrandDto } from '@railivo/shared';
import { SplashSeen } from './splash-seen';

/**
 * Railivo brand: the logo mark, the wordmark, the opening animation and the page loader
 * (docs/decisions/0012-design-system.md).
 */

/** The mark: an "R" whose leg runs on like a rail, with a signal light, on a signal-orange tile. */
export function LogoMark({ size = 36, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label="Railivo"
      className={className}
    >
      <rect className="splash-tile" width="48" height="48" rx="14" fill="var(--color-brand-600)" />
      <g
        className="splash-mark"
        fill="none"
        stroke="white"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M16 35V13h9.5a6.5 6.5 0 0 1 0 13H16" />
        <path d="M24.5 26 33 35" />
      </g>
      <circle cx="35" cy="12.5" r="3.2" fill="var(--color-mustard)" />
    </svg>
  );
}

export function Logo({ size = 32, light = false }: { size?: number; light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span
        className={`text-lg font-extrabold tracking-tight ${light ? 'text-white' : 'text-ink'}`}
        style={{ fontSize: size * 0.6 }}
      >
        Railivo
      </span>
    </span>
  );
}

/**
 * The company's own name and logo when its plan includes its own brand (decision 0076);
 * otherwise Railivo's.
 */
export function BrandLogo({
  brand,
  size = 32,
  light = false,
}: {
  brand?: BrandDto | null;
  size?: number;
  light?: boolean;
}) {
  if (!brand) return <Logo size={size} light={light} />;
  return (
    <span className="inline-flex items-center gap-2.5">
      {brand.logoUrl ? (
        // A short-lived private link; not something Next's image optimiser can fetch.
        // biome-ignore lint/performance/noImgElement: private, short-lived file link
        <img
          src={brand.logoUrl}
          alt=""
          style={{ height: size, width: 'auto', maxWidth: size * 3 }}
          className="object-contain"
        />
      ) : null}
      <span
        className={`font-extrabold tracking-tight ${light ? 'text-white' : 'text-ink'}`}
        style={{ fontSize: size * 0.55 }}
      >
        {brand.name}
      </span>
    </span>
  );
}

/** A small train for the rail line. */
function Train() {
  return (
    <svg width="34" height="16" viewBox="0 0 34 16" aria-hidden="true">
      <rect x="1" y="1" width="32" height="11" rx="5" fill="var(--color-brand-600)" />
      <rect x="6" y="4" width="5" height="4" rx="1" fill="white" />
      <rect x="14" y="4" width="5" height="4" rx="1" fill="white" />
      <rect x="22" y="4" width="6" height="4" rx="1" fill="var(--color-mustard)" />
      <circle cx="9" cy="14" r="2" fill="var(--color-ink)" />
      <circle cx="25" cy="14" r="2" fill="var(--color-ink)" />
    </svg>
  );
}

/** Two rails with sleepers. */
function Track({ className = '' }: { className?: string }) {
  return (
    <div className={`relative h-2.5 ${className}`} aria-hidden="true">
      <div className="absolute inset-x-0 top-0 h-px bg-ink/70" />
      <div className="absolute inset-x-0 bottom-0 h-px bg-ink/70" />
      <div
        className="absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            'repeating-linear-gradient(90deg, var(--color-ink) 0 2px, transparent 2px 10px)',
        }}
      />
    </div>
  );
}

/**
 * Opening animation: the logo draws itself, a train runs along the rail, then the page fades in.
 * Shown on the first full page load of a browser session; skipped with reduced motion. Whether
 * it was seen is read before paint by the script in the root layout, and noted by SplashSeen.
 */
export function Splash({ tagline }: { tagline?: string }) {
  return (
    <>
      <SplashSeen />
      <div className="splash" aria-hidden="true">
        <div className="flex flex-col items-center">
          <LogoMark size={88} />
          <p className="splash-word mt-5 text-4xl font-extrabold tracking-tight text-ink">
            Railivo
          </p>
          {tagline ? <p className="splash-word mt-1 text-sm text-ink/60">{tagline}</p> : null}
          <div className="relative mt-6 w-52">
            <div className="splash-rail">
              <Track />
            </div>
            <div className="splash-train absolute -top-4 left-0">
              <Train />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/** Shown while a page loads: the train on moving sleepers. */
export function RailLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" className="flex min-h-[40vh] flex-col items-center justify-center gap-3">
      <div className="loader-train">
        <Train />
      </div>
      <div className="relative h-2.5 w-28">
        <div className="absolute inset-x-0 top-0 h-px bg-ink/60" />
        <div className="absolute inset-x-0 bottom-0 h-px bg-ink/60" />
        <div className="rail-sleepers absolute inset-0 opacity-40" />
      </div>
      <p className="text-sm text-ink/60">{label}</p>
    </div>
  );
}
