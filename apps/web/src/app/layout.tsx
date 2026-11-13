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
    <html lang="en" className={jakarta.variable} suppressHydrationWarning>
      <head>
        {/* Before paint: skip the opening animation if this session has seen it (components/brand.tsx). Here, not in the animation, so React never renders it in the browser. */}
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: fixed script, no user input; must run before paint
          dangerouslySetInnerHTML={{
            __html:
              "try{if(sessionStorage.getItem('rl_splash')){document.documentElement.dataset.splash='seen'}}catch(e){document.documentElement.dataset.splash='seen'}",
          }}
        />
      </head>
      <body className="min-h-dvh font-sans antialiased">
        <KeepFormValuesOnError />
        {children}
      </body>
    </html>
  );
}
