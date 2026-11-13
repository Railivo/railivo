import { ArrowRight, PackageSearch, ShieldCheck, TrainFront, Truck } from 'lucide-react';
import Link from 'next/link';
import { Logo, Splash } from '@/components/brand';

const FEATURES = [
  {
    icon: Truck,
    title: 'Pickup or self-drop',
    text: 'Doorstep pickup, or drop at a station parcel office.',
  },
  { icon: TrainFront, title: 'Moved by rail', text: 'Leased parcel space on trains across India.' },
  {
    icon: PackageSearch,
    title: 'Tracked end to end',
    text: 'Bilty number and mobile is all you need.',
  },
  {
    icon: ShieldCheck,
    title: 'Proper paperwork',
    text: 'GST bilty, e-way bills and delivery records.',
  },
];

export default function HomePage() {
  return (
    <>
      <Splash tagline="Railway parcels, made simple" />
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
        <header className="flex items-center justify-between rounded-full border border-white/70 bg-white/75 py-2 pr-2 pl-3 shadow-soft backdrop-blur-xl">
          <Logo size={34} />
          <nav className="flex items-center gap-1">
            <Link
              href="/book"
              className="rounded-full px-4 py-2 text-sm font-semibold text-ink/70 hover:text-ink"
            >
              Book
            </Link>
            <Link
              href="/track"
              className="rounded-full px-4 py-2 text-sm font-semibold text-ink/70 hover:text-ink"
            >
              Track
            </Link>
            <Link
              href="/login"
              className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white shadow-float hover:bg-ink-soft"
            >
              Staff login
            </Link>
          </nav>
        </header>

        <main className="py-14 sm:py-20">
          <p className="animate-fade inline-flex rounded-full bg-white/80 px-3 py-1 text-xs font-semibold text-brand-700 shadow-soft">
            Now booking online
          </p>
          <h1 className="animate-blur-in mt-5 max-w-3xl text-5xl font-extrabold leading-[1.02] tracking-tight text-ink sm:text-7xl">
            Railway parcels, anywhere in India.
          </h1>
          <p className="animate-fade mt-5 max-w-xl text-lg text-slate-600 [animation-delay:200ms]">
            Doorstep pickup or self-drop at a Railivo station, moved by rail, tracked end to end.
          </p>
          <div className="animate-fade mt-8 flex flex-wrap gap-3 [animation-delay:300ms]">
            <Link
              href="/book"
              className="group inline-flex items-center gap-2 rounded-full bg-brand-600 px-6 py-3 font-semibold text-white shadow-float transition hover:bg-brand-700"
            >
              Book a parcel
              <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/track"
              className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-semibold text-ink shadow-soft transition hover:shadow-float"
            >
              Track a parcel
            </Link>
          </div>

          <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f, i) => (
              <div
                key={f.title}
                className="rise rounded-3xl border border-white/80 bg-white p-5 shadow-soft"
                style={{ '--i': i + 4 } as React.CSSProperties}
              >
                <span className="grid size-11 place-items-center rounded-full bg-canvas text-brand-700">
                  <f.icon className="size-5" />
                </span>
                <p className="mt-4 font-bold text-ink">{f.title}</p>
                <p className="mt-1 text-sm text-slate-500">{f.text}</p>
              </div>
            ))}
          </div>
        </main>

        <footer className="pb-6 text-xs text-slate-500">
          Railivo · a product of Naad Logistics
        </footer>
      </div>
    </>
  );
}
