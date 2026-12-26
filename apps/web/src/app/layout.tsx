import type { Metadata } from 'next';
import '@fontsource-variable/outfit';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './globals.css';
import { Providers } from '@/components/Providers';
import { AppShell } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'CERBOVANT — Website SEO & AI Search Readiness Intelligence',
  description:
    'Analyze technical SEO, website performance, content quality, and AI search readiness in one complete audit.',
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('seonexa-theme');var m=t==='light'?'light':'dark';var d=document.documentElement;d.classList.remove('dark','light');d.classList.add(m);d.style.colorScheme=m;}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased selection:bg-[#00D9FF]/25 selection:text-[#00D9FF]">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
