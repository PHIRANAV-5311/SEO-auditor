export interface AiCitationObservation {
  query: string;
  platform: string;
  observedAt: string;
  language: string;
  country: string;
  brandMentioned: boolean;
  citationUrls: string[];
  competitorMentions: string[];
}

export interface AiVisibilityReport {
  measured: boolean;
  provider?: string;
  observationPeriod?: string;
  sampleSize: number;
  observedCitationsCount: number;
  brandMentionsCount: number;
  queryCoverageCount: number;
  observations: AiCitationObservation[];
  message: string;
}

export async function fetchAiVisibilityReport(params: {
  targetOrigin: string;
  provider?: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<AiVisibilityReport> {
  if (!params.provider || !params.apiKey) {
    return {
      measured: false,
      sampleSize: 0,
      observedCitationsCount: 0,
      brandMentionsCount: 0,
      queryCoverageCount: 0,
      observations: [],
      message: 'AI citation visibility has not been measured.',
    };
  }

  // Generic HTTP provider adapter hook; returns unmeasured if endpoint is not configured
  const customEndpoint = process.env.AI_VISIBILITY_ENDPOINT;
  if (!customEndpoint) {
    return {
      measured: false,
      provider: params.provider,
      sampleSize: 0,
      observedCitationsCount: 0,
      brandMentionsCount: 0,
      queryCoverageCount: 0,
      observations: [],
      message: 'AI citation visibility has not been measured.',
    };
  }

  const fetchImpl = params.fetchImpl ?? fetch;
  try {
    const res = await fetchImpl(customEndpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ targetOrigin: params.targetOrigin, provider: params.provider }),
    });
    if (!res.ok) {
      return {
        measured: false,
        provider: params.provider,
        sampleSize: 0,
        observedCitationsCount: 0,
        brandMentionsCount: 0,
        queryCoverageCount: 0,
        observations: [],
        message: 'AI citation visibility has not been measured.',
      };
    }
    const payload = (await res.json()) as {
      observationPeriod?: string;
      observations?: AiCitationObservation[];
    };
    const observations = payload.observations ?? [];
    return {
      measured: observations.length > 0,
      provider: params.provider,
      observationPeriod: payload.observationPeriod ?? new Date().toISOString().slice(0, 10),
      sampleSize: observations.length,
      observedCitationsCount: observations.filter((o) => o.citationUrls.length > 0).length,
      brandMentionsCount: observations.filter((o) => o.brandMentioned).length,
      queryCoverageCount: new Set(observations.map((o) => o.query)).size,
      observations,
      message:
        observations.length > 0
          ? `Observed ${observations.length} AI visibility checks across configured platforms (sample observations do not prove permanent visibility).`
          : 'AI citation visibility has not been measured.',
    };
  } catch {
    return {
      measured: false,
      provider: params.provider,
      sampleSize: 0,
      observedCitationsCount: 0,
      brandMentionsCount: 0,
      queryCoverageCount: 0,
      observations: [],
      message: 'AI citation visibility has not been measured.',
    };
  }
}
