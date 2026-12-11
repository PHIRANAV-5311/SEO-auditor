import { CRAWLER_REGISTRY } from '@seo-auditor/shared';

export interface RobotsRule {
  directive: 'allow' | 'disallow';
  pattern: string;
  rawLine: string;
}

export interface RobotsGroup {
  userAgents: string[];
  rules: RobotsRule[];
}

export interface ParsedRobotsTxt {
  groups: RobotsGroup[];
  sitemaps: string[];
  parseWarnings: string[];
}

export type RobotsFetchOutcome =
  | 'parsed'
  | 'allowed_missing_4xx'
  | 'temporarily_unavailable_5xx'
  | 'network_error';

export type RobotsAccessStatus =
  | 'crawl_allowed'
  | 'crawl_disallowed'
  | 'unable_to_verify'
  | 'temporarily_unavailable';

export interface RobotsEvaluationResult {
  userAgent: string;
  url: string;
  status: RobotsAccessStatus;
  allowed: boolean | null;
  matchedRule: string | null;
  matchedUserAgentGroup: string | null;
  interpretationMode: 'rep' | 'google';
  note: string;
}

const MAX_ROBOTS_BYTES = 500 * 1024; // Google 500 KiB limit

/**
 * Parses a robots.txt file according to RFC 9309 + Google Robots Specification.
 * Handles UTF-8 BOM, comments, multiple User-agent lines per group, group combining,
 * Sitemap directives, and 500 KiB truncation.
 */
export function parseRobotsTxt(rawInput: string): ParsedRobotsTxt {
  let content = rawInput;
  const parseWarnings: string[] = [];

  // Strip UTF-8 BOM
  if (content.charCodeAt(0) === 0xfeff) {
    content = content.slice(1);
  }

  if (Buffer.byteLength(content, 'utf8') > MAX_ROBOTS_BYTES) {
    content = Buffer.from(content, 'utf8').subarray(0, MAX_ROBOTS_BYTES).toString('utf8');
    parseWarnings.push('robots.txt exceeded 500 KiB and was truncated per Google REP limits.');
  }

  const lines = content.split(/\r?\n/);
  const rawGroups: RobotsGroup[] = [];
  const sitemaps: string[] = [];

  let currentAgents: string[] = [];
  let currentRules: RobotsRule[] = [];
  let sawRuleInGroup = false;

  const flushGroup = () => {
    if (currentAgents.length > 0) {
      rawGroups.push({
        userAgents: currentAgents.map((a) => a.toLowerCase()),
        rules: currentRules,
      });
    }
    currentAgents = [];
    currentRules = [];
    sawRuleInGroup = false;
  };

  for (const rawLine of lines) {
    const commentIdx = rawLine.indexOf('#');
    const cleanLine = (commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine).trim();
    if (!cleanLine) continue;

    const colonIdx = cleanLine.indexOf(':');
    if (colonIdx <= 0) continue;

    const field = cleanLine.slice(0, colonIdx).trim().toLowerCase();
    const value = cleanLine.slice(colonIdx + 1).trim();

    if (field === 'user-agent') {
      if (sawRuleInGroup) {
        flushGroup();
      }
      if (value) {
        currentAgents.push(value);
      }
    } else if (field === 'allow' || field === 'disallow') {
      if (currentAgents.length === 0) {
        parseWarnings.push(`Ignored "${cleanLine}" before any User-agent directive.`);
        continue;
      }
      sawRuleInGroup = true;
      // An empty Disallow: means allow all (no rule added as a block)
      if (field === 'disallow' && value === '') {
        continue;
      }
      if (field === 'allow' && value === '') {
        continue;
      }
      currentRules.push({
        directive: field,
        pattern: value,
        rawLine: cleanLine,
      });
    } else if (field === 'sitemap') {
      if (value) {
        sitemaps.push(value);
      }
    }
  }
  flushGroup();

  // Combine groups sharing the same user-agent token (RFC 9309 Section 2.2.1)
  const mergedByAgent = new Map<string, RobotsRule[]>();
  for (const g of rawGroups) {
    for (const ua of g.userAgents) {
      const existing = mergedByAgent.get(ua) ?? [];
      existing.push(...g.rules);
      mergedByAgent.set(ua, existing);
    }
  }

  const combinedGroups: RobotsGroup[] = Array.from(mergedByAgent.entries()).map(([ua, rules]) => ({
    userAgents: [ua],
    rules,
  }));

  return {
    groups: combinedGroups,
    sitemaps: Array.from(new Set(sitemaps)),
    parseWarnings,
  };
}

/**
 * Matches a URL path+query against a robots.txt pattern supporting '*' wildcards and '$' end anchor.
 * Returns the match specificity length (raw pattern length) or -1 if no match.
 */
function matchRobotsPattern(pathWithQuery: string, pattern: string): number {
  const anchored = pattern.endsWith('$');
  const core = anchored ? pattern.slice(0, -1) : pattern;

  // Escape regex metacharacters except '*'
  const escaped = core
    .split('*')
    .map((segment) => segment.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');

  const regexStr = `^${escaped}${anchored ? '$' : ''}`;
  try {
    const regex = new RegExp(regexStr);
    if (regex.test(pathWithQuery)) {
      return pattern.length;
    }
  } catch {
    // Fallback literal prefix match
    if (pathWithQuery.startsWith(core)) {
      return pattern.length;
    }
  }
  return -1;
}

function findMatchingGroup(parsed: ParsedRobotsTxt, userAgent: string): RobotsGroup | null {
  const target = userAgent.toLowerCase();
  // Exact or prefix token match (most specific user-agent wins over '*')
  let bestGroup: RobotsGroup | null = null;
  let bestLen = -1;

  for (const group of parsed.groups) {
    for (const ua of group.userAgents) {
      if (ua === '*') continue;
      if (target === ua || target.startsWith(ua) || ua.startsWith(target)) {
        if (ua.length > bestLen) {
          bestLen = ua.length;
          bestGroup = group;
        }
      }
    }
  }

  if (bestGroup) return bestGroup;

  return parsed.groups.find((g) => g.userAgents.includes('*')) ?? null;
}

export function evaluateRobotsUrl(params: {
  parsed: ParsedRobotsTxt | null;
  fetchOutcome: RobotsFetchOutcome;
  url: string;
  userAgent: string;
  mode?: 'rep' | 'google';
}): RobotsEvaluationResult {
  const mode = params.mode ?? 'rep';
  const parsedUrl = new URL(params.url);
  const pathWithQuery = `${parsedUrl.pathname}${parsedUrl.search}`;

  // Google-documented HTTP error handling vs general inability to verify
  if (params.fetchOutcome === 'allowed_missing_4xx') {
    return {
      userAgent: params.userAgent,
      url: params.url,
      status: 'crawl_allowed',
      allowed: true,
      matchedRule: null,
      matchedUserAgentGroup: null,
      interpretationMode: mode,
      note: 'robots.txt returned 4xx; treated as no crawl restrictions per Google and RFC 9309.',
    };
  }

  if (params.fetchOutcome === 'temporarily_unavailable_5xx') {
    return {
      userAgent: params.userAgent,
      url: params.url,
      status: 'temporarily_unavailable',
      allowed: mode === 'google' ? false : null,
      matchedRule: null,
      matchedUserAgentGroup: null,
      interpretationMode: mode,
      note:
        mode === 'google'
          ? 'robots.txt returned 5xx; Google temporarily pauses crawling for uncached robots.txt (does not imply permanent disallow).'
          : 'robots.txt returned 5xx; crawl permission is temporarily unavailable.',
    };
  }

  if (params.fetchOutcome === 'network_error' || !params.parsed) {
    return {
      userAgent: params.userAgent,
      url: params.url,
      status: 'unable_to_verify',
      allowed: null,
      matchedRule: null,
      matchedUserAgentGroup: null,
      interpretationMode: mode,
      note: 'Unable to fetch or verify robots.txt due to network error.',
    };
  }

  const group = findMatchingGroup(params.parsed, params.userAgent);
  if (!group || group.rules.length === 0) {
    return {
      userAgent: params.userAgent,
      url: params.url,
      status: 'crawl_allowed',
      allowed: true,
      matchedRule: null,
      matchedUserAgentGroup: group?.userAgents[0] ?? null,
      interpretationMode: mode,
      note: 'No disallow rule matched.',
    };
  }

  let winningRule: RobotsRule | null = null;
  let winningScore = -1;

  for (const rule of group.rules) {
    const score = matchRobotsPattern(pathWithQuery, rule.pattern);
    if (score < 0) continue;

    // Longest pattern wins; on tie, 'allow' takes precedence over 'disallow'
    if (
      score > winningScore ||
      (score === winningScore && rule.directive === 'allow' && winningRule?.directive === 'disallow')
    ) {
      winningScore = score;
      winningRule = rule;
    }
  }

  if (!winningRule) {
    return {
      userAgent: params.userAgent,
      url: params.url,
      status: 'crawl_allowed',
      allowed: true,
      matchedRule: null,
      matchedUserAgentGroup: group.userAgents[0] ?? null,
      interpretationMode: mode,
      note: 'No pattern matched.',
    };
  }

  const allowed = winningRule.directive === 'allow';
  return {
    userAgent: params.userAgent,
    url: params.url,
    status: allowed ? 'crawl_allowed' : 'crawl_disallowed',
    allowed,
    matchedRule: winningRule.rawLine,
    matchedUserAgentGroup: group.userAgents[0] ?? null,
    interpretationMode: mode,
    note: allowed
      ? `Explicitly allowed by "${winningRule.rawLine}".`
      : `Disallowed by "${winningRule.rawLine}" (note: robots.txt controls crawling, not indexing).`,
  };
}

export function evaluateCrawlerRegistryAccess(
  parsed: ParsedRobotsTxt | null,
  fetchOutcome: RobotsFetchOutcome,
  rootUrl: string,
): Record<string, RobotsEvaluationResult & { provider: string; classification: string; purposeCategory: string }> {
  const results: Record<
    string,
    RobotsEvaluationResult & { provider: string; classification: string; purposeCategory: string }
  > = {};

  for (const entry of CRAWLER_REGISTRY) {
    const evalResult = evaluateRobotsUrl({
      parsed,
      fetchOutcome,
      url: rootUrl,
      userAgent: entry.token,
      mode: entry.provider === 'Google' ? 'google' : 'rep',
    });
    results[entry.token] = {
      ...evalResult,
      provider: entry.provider,
      classification: entry.classification,
      purposeCategory: entry.purposeCategory,
    };
  }

  return results;
}
