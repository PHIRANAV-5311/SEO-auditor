'use client';

import { useTheme } from '@/components/Providers';

export default function CrawlerInfoPage() {
  const { palette } = useTheme();
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 space-y-6">
      <div className="seonexa-card rounded-2xl p-6 space-y-4">
        <span className="inline-block rounded-full border px-3 py-1 text-xs font-medium" style={{ borderColor: palette.cyan, color: palette.cyan }}>
          Public Crawler Identity
        </span>
        <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>CERBOVANTBot Web Crawler</h1>
        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          CERBOVANTBot/1.0 is the on-demand technical SEO and AI search readiness crawler operated by CERBOVANT when a site owner or authorized user requests an audit.
        </p>
        <div className="space-y-2 text-xs border-t pt-4" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
          <div><strong style={{ color: 'var(--text-primary)' }}>User-Agent Token: </strong><span className="font-mono" style={{ color: palette.cyan }}>CERBOVANTBot/1.0</span></div>
          <div><strong style={{ color: 'var(--text-primary)' }}>Robots Exclusion Protocol: </strong>Honors <code>robots.txt</code> Allow/Disallow directives, wildcards, and end-of-pattern anchors. Does not impersonate Googlebot.</div>
          <div><strong style={{ color: 'var(--text-primary)' }}>Safety &amp; SSRF Isolation: </strong>Bounded concurrency, private/loopback/metadata IP blocking, no form submissions, and no CAPTCHA or paywall evasion.</div>
        </div>
      </div>
    </div>
  );
}
