import { Injectable } from '@nestjs/common';
import { MarketInstrument } from '../domain/market.types';
import {
  NewsArticleAssessment,
  NewsArticleInput,
  NewsAvailability,
  NewsIntelligenceResult,
  NewsPotentialImpact,
  NewsRelevance,
  NewsSentiment,
  RejectedNewsArticle,
} from './news-intelligence.types';

const METHOD = 'DETERMINISTIC_METADATA_AND_KEYWORD_V1' as const;
const POSITIVE_TERMS = [
  'beat',
  'growth',
  'profit',
  'upgrade',
  'approval',
  'record gain',
];
const NEGATIVE_TERMS = [
  'miss',
  'loss',
  'downgrade',
  'lawsuit',
  'probe',
  'fraud',
  'recall',
];
const HIGH_IMPACT_TERMS = [
  'earnings',
  'guidance',
  'regulation',
  'lawsuit',
  'merger',
  'acquisition',
  'bankruptcy',
];

interface NormalizedArticle {
  readonly article: NewsArticleInput;
  readonly articleId: string;
  readonly url: string | null;
  readonly publishedAt: string;
  readonly retrievedAt: string;
  readonly text: string;
  readonly hasSupportingText: boolean;
}

function nonBlank(value: string | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function canonicalSymbol(value: string): string {
  return value.trim().toUpperCase();
}

function normalizedUrl(value: string | undefined): string | null {
  const candidate = nonBlank(value);
  if (!candidate) {
    return null;
  }

  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }

    url.hash = '';
    url.hostname = url.hostname.toLowerCase();
    for (const key of [...url.searchParams.keys()]) {
      if (key.toLowerCase().startsWith('utm_')) {
        url.searchParams.delete(key);
      }
    }
    url.searchParams.sort();
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

function parseTimestamp(value: string | undefined): string | null {
  const candidate = nonBlank(value);
  if (!candidate) {
    return null;
  }

  const parsed = new Date(candidate);
  return Number.isNaN(parsed.valueOf()) ? null : parsed.toISOString();
}

function containsTerm(text: string, terms: readonly string[]): boolean {
  return terms.some((term) => text.includes(term));
}

@Injectable()
export class NewsIntelligenceService {
  analyze(
    instrument: MarketInstrument,
    articleInputs?: readonly NewsArticleInput[],
  ): NewsIntelligenceResult {
    const rejectedArticles: RejectedNewsArticle[] = [];
    const articles: NewsArticleAssessment[] = [];
    const seenIds = new Set<string>();
    const seenUrls = new Set<string>();
    let duplicates = 0;

    for (const input of articleInputs ?? []) {
      const normalized = this.normalize(input);
      if ('reason' in normalized) {
        rejectedArticles.push({
          articleId: nonBlank(input?.id),
          reason: normalized.reason,
        });
        continue;
      }

      if (
        seenIds.has(normalized.articleId) ||
        (normalized.url && seenUrls.has(normalized.url))
      ) {
        duplicates += 1;
        continue;
      }
      seenIds.add(normalized.articleId);
      if (normalized.url) {
        seenUrls.add(normalized.url);
      }

      articles.push(this.assess(instrument, normalized));
    }

    const availability = this.availability(
      articles,
      rejectedArticles.length,
      duplicates,
    );
    const notes = this.notes(
      articles,
      rejectedArticles,
      duplicates,
      availability,
    );

    return {
      version: 'NEWS-INTELLIGENCE-1.0',
      analyzedAt: new Date().toISOString(),
      availability,
      instrument,
      articles,
      counts: {
        received: articleInputs?.length ?? 0,
        valid: articles.length,
        duplicate: duplicates,
        rejected: rejectedArticles.length,
      },
      rejectedArticles,
      notes,
    };
  }

  private normalize(
    input: NewsArticleInput,
  ): NormalizedArticle | { reason: string } {
    const articleId = nonBlank(input?.id);
    const title = nonBlank(input?.title);
    const source = nonBlank(input?.source);
    const publishedAt = parseTimestamp(input?.publishedAt);
    const retrievedAt = parseTimestamp(input?.retrievedAt);

    if (!articleId || !title || !source) {
      return { reason: 'Article id, title, and source are required.' };
    }
    if (!publishedAt || !retrievedAt) {
      return {
        reason:
          'Publication and retrieval timestamps must be valid ISO-compatible dates.',
      };
    }
    if (new Date(publishedAt).valueOf() > new Date(retrievedAt).valueOf()) {
      return {
        reason:
          'Publication timestamp cannot be later than retrieval timestamp.',
      };
    }
    if (input.url && !normalizedUrl(input.url)) {
      return { reason: 'Article URL must be an absolute HTTP or HTTPS URL.' };
    }

    const summary = nonBlank(input.summary);
    const content = nonBlank(input.content);
    return {
      article: input,
      articleId,
      url: normalizedUrl(input.url),
      publishedAt,
      retrievedAt,
      text: [title, summary, content].filter(Boolean).join(' ').toLowerCase(),
      hasSupportingText: Boolean(summary || content),
    };
  }

  private assess(
    instrument: MarketInstrument,
    article: NormalizedArticle,
  ): NewsArticleAssessment {
    const relevance = this.relevance(instrument, article);
    const sentiment = this.sentiment(article);
    const potentialImpact = this.impact(article, relevance, sentiment);
    const evidence = this.evidence(
      instrument,
      article,
      relevance,
      sentiment,
      potentialImpact,
    );

    return {
      articleId: article.articleId,
      title: article.article.title.trim(),
      source: article.article.source.trim(),
      url: article.url,
      publishedAt: article.publishedAt,
      retrievedAt: article.retrievedAt,
      language: nonBlank(article.article.language),
      relevance: relevance.value,
      relevanceScore: relevance.score,
      sentiment,
      potentialImpact,
      evidence,
      method: METHOD,
      limitation: article.hasSupportingText
        ? 'Deterministic assessment; it does not predict a price movement.'
        : 'Headline-only article; sentiment and impact are intentionally unknown.',
    };
  }

  private relevance(
    instrument: MarketInstrument,
    article: NormalizedArticle,
  ): { value: NewsRelevance; score: number } {
    const symbol = canonicalSymbol(instrument.symbol);
    const symbols = (article.article.instrumentSymbols ?? []).map(
      canonicalSymbol,
    );
    const entities = (article.article.entities ?? []).map((entity) =>
      entity.trim().toLowerCase(),
    );

    if (symbols.includes(symbol) || entities.includes(symbol.toLowerCase())) {
      return { value: 'DIRECT', score: 100 };
    }
    if (
      entities.some((entity) => entity.startsWith('sector:')) ||
      /\bsector\b/.test(article.text)
    ) {
      return { value: 'SECTOR', score: 60 };
    }
    if (
      entities.includes(instrument.exchange.trim().toLowerCase()) ||
      /\b(market|markets|index|economy|exchange)\b/.test(article.text)
    ) {
      return { value: 'MARKET', score: 30 };
    }
    return { value: 'NONE', score: 0 };
  }

  private sentiment(article: NormalizedArticle): NewsSentiment {
    if (!article.hasSupportingText) {
      return 'UNKNOWN';
    }
    const positive = containsTerm(article.text, POSITIVE_TERMS);
    const negative = containsTerm(article.text, NEGATIVE_TERMS);
    if (positive && negative) {
      return 'MIXED';
    }
    if (positive) {
      return 'POSITIVE';
    }
    if (negative) {
      return 'NEGATIVE';
    }
    return 'NEUTRAL';
  }

  private impact(
    article: NormalizedArticle,
    relevance: { value: NewsRelevance },
    sentiment: NewsSentiment,
  ): NewsPotentialImpact {
    if (
      !article.hasSupportingText ||
      relevance.value === 'NONE' ||
      sentiment === 'UNKNOWN'
    ) {
      return 'UNKNOWN';
    }
    if (
      relevance.value === 'DIRECT' &&
      containsTerm(article.text, HIGH_IMPACT_TERMS)
    ) {
      return 'HIGH';
    }
    if (relevance.value === 'DIRECT' || relevance.value === 'SECTOR') {
      return 'MEDIUM';
    }
    return 'LOW';
  }

  private evidence(
    instrument: MarketInstrument,
    article: NormalizedArticle,
    relevance: { value: NewsRelevance },
    sentiment: NewsSentiment,
    impact: NewsPotentialImpact,
  ): string[] {
    const evidence = [
      `Source: ${article.article.source.trim()}.`,
      `Relevance: ${relevance.value}.`,
    ];
    if (relevance.value === 'DIRECT') {
      evidence.push(
        `Instrument metadata references ${canonicalSymbol(instrument.symbol)}.`,
      );
    }
    evidence.push(`Sentiment: ${sentiment}.`, `Potential impact: ${impact}.`);
    return evidence;
  }

  private availability(
    articles: readonly NewsArticleAssessment[],
    rejected: number,
    duplicates: number,
  ): NewsAvailability {
    if (
      articles.length === 0 ||
      articles.every((article) => article.relevance === 'NONE')
    ) {
      return 'UNAVAILABLE';
    }
    if (
      rejected > 0 ||
      duplicates > 0 ||
      articles.some((article) => article.sentiment === 'UNKNOWN')
    ) {
      return 'PARTIAL';
    }
    return 'AVAILABLE';
  }

  private notes(
    articles: readonly NewsArticleAssessment[],
    rejected: readonly RejectedNewsArticle[],
    duplicates: number,
    availability: NewsAvailability,
  ): string[] {
    const notes: string[] = [];
    if (articles.length === 0) {
      notes.push('No usable news articles were supplied.');
    }
    if (
      articles.length > 0 &&
      articles.every((article) => article.relevance === 'NONE')
    ) {
      notes.push(
        'No supplied article has deterministic relevance to the requested instrument or market context.',
      );
    }
    if (duplicates > 0) {
      notes.push(
        `${duplicates} duplicate article${duplicates === 1 ? ' was' : 's were'} skipped.`,
      );
    }
    if (rejected.length > 0) {
      notes.push(
        `${rejected.length} invalid article${rejected.length === 1 ? ' was' : 's were'} rejected.`,
      );
    }
    if (availability !== 'AVAILABLE') {
      notes.push(
        'News evidence is incomplete and must not be interpreted as a trading recommendation.',
      );
    }
    return notes;
  }
}
