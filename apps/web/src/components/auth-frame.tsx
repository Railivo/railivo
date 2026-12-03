import type { BrandDto } from '@railivo/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BrandLogo, LogoMark, Splash } from './brand';

/** Login and password pages: brand panel with a moving train on the left, the form on the right. */
export function AuthFrame({
  title,
  description,
  children,
  footer,
  brand,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** The company's own brand on its own address (decision 0076). */
  brand?: BrandDto | null;
}) {
  return (
    <>
      <Splash tagline="Railway parcels, made simple" />
      <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
        <section className="relative hidden overflow-hidden bg-ink p-10 text-white lg:flex lg:flex-col lg:justify-between">
          <div
            aria-hidden="true"
            className="absolute -top-32 -left-24 size-[28rem] rounded-full bg-brand-600/40 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="absolute -right-24 bottom-0 size-80 rounded-full bg-rail/60 blur-3xl"
          />
          <Link href="/" className="relative">
            <BrandLogo brand={brand} size={38} light />
          </Link>
          <div className="relative">
            <p className="animate-blur-in max-w-md text-5xl font-extrabold leading-[1.05] tracking-tight">
              Every parcel, every station, on track.
            </p>
            <p className="animate-fade mt-4 max-w-sm text-white/70 [animation-delay:200ms]">
              Bookings, loads, deliveries and To Pay for your whole rail network, in one place.
            </p>
          </div>
          <div className="relative" aria-hidden="true">
            <div className="relative h-3 overflow-hidden">
              <div className="absolute inset-x-0 top-0 h-px bg-white/40" />
              <div className="absolute inset-x-0 bottom-0 h-px bg-white/40" />
              <div
                className="rail-sleepers absolute inset-0 opacity-30"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(90deg, white 0 2px, transparent 2px 14px)',
                }}
              />
            </div>
            <p className="mt-4 text-xs text-white/50">A product of Naad Logistics</p>
          </div>
        </section>

        <section className="flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-sm">
            <div className="flex justify-center lg:hidden">
              <LogoMark size={56} />
            </div>
            <div className="rise mt-6 rounded-3xl border border-white/80 bg-white p-7 shadow-float lg:mt-0">
              <h1 className="text-2xl font-extrabold tracking-tight text-ink">{title}</h1>
              {description ? <p className="mt-1 text-sm text-slate-500">{description}</p> : null}
              <div className="mt-6">{children}</div>
            </div>
            {footer ? <div className="mt-4 text-center">{footer}</div> : null}
          </div>
        </section>
      </main>
    </>
  );
}
