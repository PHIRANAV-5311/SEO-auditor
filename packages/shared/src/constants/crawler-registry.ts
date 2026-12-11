export type CrawlerPurposeCategory = 'training' | 'search_indexing' | 'user_triggered' | 'traditional_search';

export interface CrawlerRegistryEntry {
  token: string;
  provider: 'Google' | 'OpenAI' | 'Anthropic' | 'Perplexity' | 'Microsoft' | 'Apple';
  classification: 'http_crawler' | 'robots_product_token';
  purposeCategory: CrawlerPurposeCategory;
  description: string;
  officialDocUrl: string;
  lastVerifiedDate: string;
}

export const CRAWLER_REGISTRY: CrawlerRegistryEntry[] = [
  {
    token: 'Googlebot',
    provider: 'Google',
    classification: 'http_crawler',
    purposeCategory: 'traditional_search',
    description: 'Primary Google Search web crawler for desktop and smartphone indexing.',
    officialDocUrl: 'https://developers.google.com/search/docs/crawling-indexing/overview-google-crawlers',
    lastVerifiedDate: '2026-01-15',
  },
  {
    token: 'Google-Extended',
    provider: 'Google',
    classification: 'robots_product_token',
    purposeCategory: 'training',
    description:
      'Robots.txt product token controlling Gemini/Vertex AI training usage; not an independent HTTP crawler.',
    officialDocUrl: 'https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers',
    lastVerifiedDate: '2026-01-15',
  },
  {
    token: 'GPTBot',
    provider: 'OpenAI',
    classification: 'http_crawler',
    purposeCategory: 'training',
    description: 'OpenAI crawler used to collect content for training foundation models.',
    officialDocUrl: 'https://platform.openai.com/docs/bots',
    lastVerifiedDate: '2026-01-15',
  },
  {
    token: 'OAI-SearchBot',
    provider: 'OpenAI',
    classification: 'http_crawler',
    purposeCategory: 'search_indexing',
    description: 'OpenAI crawler for linking and surfacing websites in ChatGPT search features.',
    officialDocUrl: 'https://platform.openai.com/docs/bots',
    lastVerifiedDate: '2026-01-15',
  },
  {
    token: 'ChatGPT-User',
    provider: 'OpenAI',
    classification: 'http_crawler',
    purposeCategory: 'user_triggered',
    description: 'User-triggered fetcher acting on direct user requests in ChatGPT.',
    officialDocUrl: 'https://platform.openai.com/docs/bots',
    lastVerifiedDate: '2026-01-15',
  },
  {
    token: 'ClaudeBot',
    provider: 'Anthropic',
    classification: 'http_crawler',
    purposeCategory: 'training',
    description: 'Anthropic crawler used for gathering training corpus data.',
    officialDocUrl: 'https://support.anthropic.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-it',
    lastVerifiedDate: '2026-01-15',
  },
  {
    token: 'Claude-SearchBot',
    provider: 'Anthropic',
    classification: 'http_crawler',
    purposeCategory: 'search_indexing',
    description: 'Anthropic crawler used to index web pages for search result quality.',
    officialDocUrl: 'https://support.anthropic.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-it',
    lastVerifiedDate: '2026-01-15',
  },
  {
    token: 'Claude-User',
    provider: 'Anthropic',
    classification: 'http_crawler',
    purposeCategory: 'user_triggered',
    description: 'User-initiated fetcher triggered when a Claude user requests web page retrieval.',
    officialDocUrl: 'https://support.anthropic.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-it',
    lastVerifiedDate: '2026-01-15',
  },
  {
    token: 'PerplexityBot',
    provider: 'Perplexity',
    classification: 'http_crawler',
    purposeCategory: 'search_indexing',
    description: 'Perplexity search indexing crawler for discovering and surfacing answers.',
    officialDocUrl: 'https://docs.perplexity.ai/guides/bots',
    lastVerifiedDate: '2026-01-15',
  },
  {
    token: 'Perplexity-User',
    provider: 'Perplexity',
    classification: 'http_crawler',
    purposeCategory: 'user_triggered',
    description: 'User-triggered fetcher acting on explicit Perplexity user queries.',
    officialDocUrl: 'https://docs.perplexity.ai/guides/bots',
    lastVerifiedDate: '2026-01-15',
  },
  {
    token: 'Bingbot',
    provider: 'Microsoft',
    classification: 'http_crawler',
    purposeCategory: 'traditional_search',
    description: 'Microsoft Bing search web crawler.',
    officialDocUrl: 'https://www.bing.com/webmasters/help/which-crawlers-does-bing-use-8c184ec0',
    lastVerifiedDate: '2026-01-15',
  },
  {
    token: 'Applebot-Extended',
    provider: 'Apple',
    classification: 'robots_product_token',
    purposeCategory: 'training',
    description: 'Robots.txt token for opting out of Apple generative AI training.',
    officialDocUrl: 'https://support.apple.com/en-us/119829',
    lastVerifiedDate: '2026-01-15',
  },
];
