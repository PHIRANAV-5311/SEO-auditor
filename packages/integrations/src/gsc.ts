export interface GscAnalyticsRow {
  query?: string;
  page?: string;
  country?: string;
  device?: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface GscSearchAnalyticsReport {
  available: boolean;
  siteUrl?: string;
  startDate?: string;
  endDate?: string;
  rows: GscAnalyticsRow[];
  disclaimer: string;
}

export function buildGscAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', params.clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'https://www.googleapis.com/auth/webmasters.readonly');
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('state', params.state);
  return url.toString();
}

export async function exchangeGscCode(params: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
}): Promise<{ access_token: string; refresh_token?: string; expires_in: number }> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const res = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: params.code,
      client_id: params.clientId,
      client_secret: params.clientSecret,
      redirect_uri: params.redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  if (!res.ok) {
    throw new Error(`Google OAuth token exchange failed with HTTP ${res.status}`);
  }
  return (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number };
}

export async function fetchGscSearchAnalytics(params: {
  siteUrl: string;
  accessToken: string;
  startDate: string;
  endDate: string;
  dimensions?: Array<'query' | 'page' | 'country' | 'device'>;
  rowLimit?: number;
  fetchImpl?: typeof fetch;
}): Promise<GscSearchAnalyticsReport> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const encodedSite = encodeURIComponent(params.siteUrl);
  const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodedSite}/searchAnalytics/query`;

  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      startDate: params.startDate,
      endDate: params.endDate,
      dimensions: params.dimensions ?? ['query', 'page'],
      rowLimit: params.rowLimit ?? 100,
    }),
  });

  if (!res.ok) {
    return {
      available: false,
      siteUrl: params.siteUrl,
      rows: [],
      disclaimer: `Google Search Console API returned HTTP ${res.status}.`,
    };
  }

  const data = (await res.json()) as {
    rows?: Array<{ keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }>;
  };

  const dims = params.dimensions ?? ['query', 'page'];
  const rows: GscAnalyticsRow[] = (data.rows ?? []).map((r) => {
    const keys = r.keys ?? [];
    const mapped: GscAnalyticsRow = {
      clicks: r.clicks ?? 0,
      impressions: r.impressions ?? 0,
      ctr: r.ctr ?? 0,
      position: r.position ?? 0,
    };
    dims.forEach((dim, i) => {
      mapped[dim] = keys[i];
    });
    return mapped;
  });

  return {
    available: true,
    siteUrl: params.siteUrl,
    startDate: params.startDate,
    endDate: params.endDate,
    rows,
    disclaimer:
      'Search Console data is subject to Google privacy thresholding and row limits; average position is an aggregated metric, not a universal live ranking.',
  };
}
