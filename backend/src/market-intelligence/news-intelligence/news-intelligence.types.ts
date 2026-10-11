import { MarketInstrument } from '../domain/market.types';

export interface NewsArticleInput {
  readonly id: string;
  readonly title: string;
  readonly summary?: string;
  readonly content?: string;
  readonly source: string;
  readonly url?: string;
  readonly publishedAt: string;
  readonly retrievedAt: string;
  readonly instrumentSymbols?: readonly string[];
  readonly entities?: readonly string[];
  readonly language?: string;
}

export type NewsAvailability = 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';
export type NewsRelevance = 'DIRECT' | 'SECTOR' | 'MARKET' | 'NONE';
export type NewsSentiment =
  'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' | 'MIXED' | 'UNKNOWN';
export type NewsPotentialImpact = 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';

export interface NewsArticleAssessment {
  readonly articleId: string;
  readonly title: string;
  readonly source: string;
  readonly url: string | null;
  readonly publishedAt: string;
  readonly retrievedAt: string;
  readonly language: string | null;
  readonly relevance: NewsRelevance;
  readonly relevanceScore: number;
  readonly sentiment: NewsSentiment;
  readonly potentialImpact: NewsPotentialImpact;
  readonly evidence: readonly string[];
  readonly method: 'DETERMINISTIC_METADATA_AND_KEYWORD_V1';
  readonly limitation: string | null;
}

export interface RejectedNewsArticle {
  readonly articleId: string | null;
  readonly reason: string;
}

export interface NewsArticleCounts {
  readonly received: number;
  readonly valid: number;
  readonly duplicate: number;
  readonly rejected: number;
}

export interface NewsIntelligenceResult {
  readonly version: 'NEWS-INTELLIGENCE-1.0';
  readonly analyzedAt: string;
  readonly availability: NewsAvailability;
  readonly instrument: MarketInstrument;
  readonly articles: readonly NewsArticleAssessment[];
  readonly counts: NewsArticleCounts;
  readonly rejectedArticles: readonly RejectedNewsArticle[];
  readonly notes: readonly string[];
}
