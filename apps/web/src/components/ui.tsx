import Link from 'next/link';
import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import { WithHint } from './hint';

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <div className="mb-7">
      {back ? (
        <Link
          href={back.href}
          className="animate-fade inline-flex items-center gap-1 rounded-full bg-white/70 px-3 py-1 text-xs font-semibold text-slate-600 shadow-soft hover:text-ink"
        >
          ← {back.label}
        </Link>
      ) : null}
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="animate-blur-in text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            {title}
          </h1>
          {description ? (
            <p className="animate-fade mt-1.5 text-sm text-slate-500 [animation-delay:120ms]">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="animate-fade flex flex-wrap items-center gap-2 [animation-delay:160ms]">
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  );
}

const buttonStyles = {
  // A pressable edge (decision 0028): lifted at rest, pushed in when pressed.
  primary: 'btn-3d bg-ink text-white hover:bg-ink-soft',
  brand: 'btn-3d bg-brand-600 text-white hover:bg-brand-700',
  secondary: 'border border-slate-200 bg-white text-ink shadow-soft hover:border-slate-300',
  danger: 'border border-red-200 bg-white text-red-700 hover:bg-red-50',
} as const;

export function buttonClass(variant: keyof typeof buttonStyles = 'primary') {
  return `inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition active:scale-[0.97] disabled:opacity-60 ${buttonStyles[variant]}`;
}

export function LinkButton({
  variant = 'primary',
  hint,
  ...props
}: ComponentProps<typeof Link> & {
  variant?: keyof typeof buttonStyles;
  /** Explains where the button goes or what it does, shown by a ⓘ next to it. */
  hint?: ReactNode;
}) {
  return (
    <WithHint hint={hint}>
      <Link {...props} className={buttonClass(variant)} />
    </WithHint>
  );
}

/** A white rounded surface that rises in as the page opens; `order` staggers neighbours. */
export function Card({
  children,
  className = '',
  order = 0,
}: {
  children: ReactNode;
  className?: string;
  order?: number;
}) {
  return (
    <div
      className={`rise rounded-3xl border border-white/80 bg-white shadow-soft ${className}`}
      style={order ? ({ '--i': order } as CSSProperties) : undefined}
    >
      {children}
    </div>
  );
}

/** A table that scrolls sideways on narrow screens instead of breaking the layout. */
export function Table({ children }: { children: ReactNode }) {
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-max text-left text-sm">{children}</table>
    </Card>
  );
}

export function Th({ children, className = '' }: { children?: ReactNode; className?: string }) {
  return (
    <th
      className={`border-b border-slate-100 bg-canvas/60 px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 first:rounded-tl-3xl last:rounded-tr-3xl ${className}`}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  className = '',
  colSpan,
}: {
  children?: ReactNode;
  className?: string;
  colSpan?: number;
}) {
  return (
    <td
      colSpan={colSpan}
      className={`border-b border-slate-100/80 px-4 py-3 align-top ${className}`}
    >
      {children}
    </td>
  );
}

export function Badge({
  children,
  tone = 'slate',
}: {
  children: ReactNode;
  tone?: 'slate' | 'green' | 'amber' | 'red' | 'blue';
}) {
  const tones = {
    slate: 'bg-slate-100 text-slate-600',
    green: 'bg-rail-soft text-rail',
    amber: 'bg-mustard-soft text-amber-900',
    red: 'bg-red-50 text-red-700',
    blue: 'bg-brand-50 text-brand-700',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Card className="px-6 py-12 text-center">
      <p className="font-medium text-slate-900">{title}</p>
      {children ? <div className="mt-2 text-sm text-slate-500">{children}</div> : null}
    </Card>
  );
}

/** Search box that submits as a GET form, so results are a normal, shareable URL. */
export function SearchForm({
  defaultValue,
  placeholder,
  children,
}: {
  defaultValue?: string;
  placeholder: string;
  children?: ReactNode;
}) {
  return (
    <form className="mb-4 flex flex-wrap gap-2">
      <input
        type="search"
        name="q"
        defaultValue={defaultValue}
        placeholder={placeholder}
        aria-label={placeholder}
        className="min-w-0 flex-1 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm shadow-soft focus:border-ink focus:outline-none sm:max-w-sm"
      />
      {children}
      <button type="submit" className={buttonClass('secondary')}>
        Search
      </button>
    </form>
  );
}

export function NoPermission({ children }: { children: ReactNode }) {
  return (
    <Card className="max-w-xl px-6 py-8">
      <p className="font-medium text-slate-900">You don&apos;t have permission to do this</p>
      <p className="mt-1 text-sm text-slate-500">{children}</p>
    </Card>
  );
}
