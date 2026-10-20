import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-wider text-brand-600">Coming soon</p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">Railivo</h1>
      <p className="mt-4 max-w-xl text-lg text-slate-600">
        Book railway parcels anywhere in India in a few clicks. Doorstep pickup or self-drop at a
        Railivo warehouse, moved by rail, tracked end to end.
      </p>
      <div className="mt-8">
        <Link
          href="/track"
          className="inline-flex rounded-md bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
        >
          Track a parcel
        </Link>
      </div>
      <div className="mt-10">
        <Link href="/login" className="text-sm font-medium text-slate-500 hover:text-slate-800">
          Staff login →
        </Link>
      </div>
    </main>
  );
}
