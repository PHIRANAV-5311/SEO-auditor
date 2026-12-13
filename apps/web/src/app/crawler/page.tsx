export default function CrawlerInfoPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 space-y-6">
      <div className="glass-card rounded-2xl p-6 space-y-4">
        <span className="rounded-full border border-[#00F0FF]/30 bg-[#00F0FF]/10 px-3 py-1 text-xs font-medium text-[#00F0FF]">
          Public Crawler Identity
        </span>
        <h1 className="font-display text-2xl font-bold text-white">SEONEXABot Web Crawler</h1>
        <p className="text-sm text-slate-300">
          SEONEXABot/1.0 is the on-demand technical SEO and AI search readiness crawler operated by SEONEXA when a site owner or authorized user requests an audit.
        </p>
        <div className="space-y-2 text-xs text-slate-300 border-t border-white/10 pt-4">
          <div>
            <strong className="text-white">User-Agent Token: </strong>
            <span className="font-mono text-[#00F0FF]">SEONEXABot/1.0</span>
          </div>
          <div>
            <strong className="text-white">Robots Exclusion Protocol: </strong>
            Honors <code className="font-mono">robots.txt</code> Allow/Disallow directives, wildcards, and end-of-pattern anchors. Does not impersonate Googlebot.
          </div>
          <div>
            <strong className="text-white">Safety & Rate Limits: </strong>
            Bounded concurrency, strict SSRF protection, no form submissions, no CAPTCHA or paywall evasion.
          </div>
        </div>
      </div>
    </div>
  );
}
