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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-screen bg-[#0A0A0A] text-slate-100 antialiased selection:bg-[#00F0FF]/20 selection:text-[#00F0FF]">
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
