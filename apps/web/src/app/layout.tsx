import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './globals.css';
import { Providers } from '@/components/Providers';
import { Navbar } from '@/components/Navbar';

export const metadata: Metadata = {
  title: 'SEONEXA — Website SEO & AI Search Readiness Intelligence',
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
      <body className="min-h-screen antialiased selection:bg-[#00E6FF]/20 selection:text-[#00E6FF]">
        <Providers>
          <div className="grid-backdrop min-h-screen flex flex-col">
            <Navbar />
            <main className="flex-1">{children}</main>
          </div>
        </Providers>
      </body>
    </html>
  );
}
