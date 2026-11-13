import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import { KeepFormValuesOnError } from '@/components/keep-form-values';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'Railivo', template: '%s · Railivo' },
  description: 'Book railway parcels anywhere in India, with doorstep pickup or self-drop.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The opening animation marks <html> before React loads; see components/brand.tsx.
    <html lang="en" className={jakarta.variable} suppressHydrationWarning>
      <body className="min-h-dvh font-sans antialiased">
        <KeepFormValuesOnError />
        {children}
      </body>
    </html>
  );
}
