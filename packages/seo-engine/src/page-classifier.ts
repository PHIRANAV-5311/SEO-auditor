import type { ExtractedHtmlData } from '@seo-auditor/crawler';

export type PageType =
  | 'homepage'
  | 'product'
  | 'category'
  | 'blog'
  | 'informational'
  | 'contact'
  | 'account'
  | 'checkout'
  | 'attachment_utility'
  | 'other';

export interface PageClassification {
  pageType: PageType;
  isUtilityPage: boolean;
  reasons: string[];
}

export function classifyPageType(url: string, extracted: ExtractedHtmlData | null): PageClassification {
  let pathname = '/';
  let search = '';
  try {
    const parsed = new URL(url);
    pathname = parsed.pathname.toLowerCase();
    search = parsed.search.toLowerCase();
  } catch {
    pathname = url.toLowerCase();
  }

  const schemaTypes = new Set<string>();
  if (extracted?.structuredData) {
    for (const block of extracted.structuredData) {
      for (const t of block.types) schemaTypes.add(t);
    }
  }

  if (/[?&]attachment_id=/.test(search) || /\/(wp-content|attachment)\b/.test(pathname)) {
    return { pageType: 'attachment_utility', isUtilityPage: true, reasons: ['URL matches attachment/media utility pattern'] };
  }
  if (/\/(checkout|cart|basket|payment|order-received|pay)\b/.test(pathname)) {
    return { pageType: 'checkout', isUtilityPage: true, reasons: ['URL matches checkout/cart workflow'] };
  }
  if (/\/(my-account|account|login|signin|sign-in|register|signup|booking-details|profile|dashboard)\b/.test(pathname)) {
    return { pageType: 'account', isUtilityPage: true, reasons: ['URL matches account/authentication/booking workflow'] };
  }
  if (pathname === '/' || pathname === '') {
    return { pageType: 'homepage', isUtilityPage: false, reasons: ['Root origin path "/"'] };
  }
  if (/\/(contact|contact-us|reach-us)\b/.test(pathname) || schemaTypes.has('ContactPage')) {
    return {
      pageType: 'contact',
      isUtilityPage: false,
      reasons: [schemaTypes.has('ContactPage') ? 'ContactPage schema + URL path' : 'URL matches contact path'],
    };
  }
  if (
    /\/(blog|blogmain|blog-details|news|article|articles|post|posts|guides?)\b/.test(pathname) ||
    schemaTypes.has('Article') ||
    schemaTypes.has('BlogPosting') ||
    schemaTypes.has('NewsArticle')
  ) {
    return {
      pageType: 'blog',
      isUtilityPage: false,
      reasons: [
        /\/(blog|news|article|post)/.test(pathname) ? 'URL matches blog/article path' : 'Article/BlogPosting/NewsArticle schema detected',
      ],
    };
  }
  if (
    /\/(category|categories|category-list|collection|collections|catalog|catalogue)\b/.test(pathname) ||
    schemaTypes.has('CollectionPage') ||
    schemaTypes.has('ItemList')
  ) {
    return {
      pageType: 'category',
      isUtilityPage: false,
      reasons: [/\/(category|collection|catalog)/.test(pathname) ? 'URL matches category/collection path' : 'CollectionPage/ItemList schema'],
    };
  }
  if (/\/(product|products|item|shop|brands?|models?|bikes?|tiles?)\b/.test(pathname) || schemaTypes.has('Product')) {
    return {
      pageType: 'product',
      isUtilityPage: false,
      reasons: [schemaTypes.has('Product') ? 'Product schema detected' : 'URL matches product/brand/model path'],
    };
  }
  if (/\/(about|about-us|team|careers?|gallery|testimonials?|faq|privacy|terms|offers?)\b/.test(pathname)) {
    return { pageType: 'informational', isUtilityPage: false, reasons: ['URL matches informational/company page'] };
  }

  return { pageType: 'other', isUtilityPage: false, reasons: ['Default content page classification'] };
}
