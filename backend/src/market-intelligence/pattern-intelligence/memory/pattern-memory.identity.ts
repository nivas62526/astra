import { createHash } from 'node:crypto';

import { PatternObservation } from '../features/pattern-feature.types';
import {
  PATTERN_MEMORY_CONTRACT_VERSION,
  PATTERN_MEMORY_IDENTITY_VERSION,
  PATTERN_MEMORY_SCHEMA_VERSION,
  PATTERN_MEMORY_VECTOR_VERSION,
  PatternMemoryIdentity,
} from './pattern-memory.types';

const SYMBOL_PATTERN = /^[A-Z0-9][A-Z0-9._/-]{0,63}$/;
const EXCHANGE_PATTERN = /^[A-Z0-9][A-Z0-9._-]{0,31}$/;
const CURRENCY_PATTERN = /^[A-Z]{3,8}$/;
const SOURCE_PATTERN = /^[a-z0-9][a-z0-9._:-]{0,63}$/;

export class PatternMemoryIdentityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PatternMemoryIdentityError';
  }
}

/**
 * Canonicalizes the immutable portion of a 006B observation. The hash is
 * intentionally version-aware: a changed contract or vocabulary produces a
 * new observation instead of rewriting historical evidence.
 */
export function derivePatternMemoryIdentity(
  observation: PatternObservation,
): PatternMemoryIdentity {
  const timestamp = new Date(observation.identity.timestamp);

  if (Number.isNaN(timestamp.getTime())) {
    throw new PatternMemoryIdentityError(
      'Pattern-memory identity requires a valid observation timestamp.',
    );
  }

  const canonical = {
    symbol: canonicalUpper(
      observation.identity.symbol,
      'symbol',
      SYMBOL_PATTERN,
    ),
    exchange: canonicalUpper(
      observation.identity.exchange,
      'exchange',
      EXCHANGE_PATTERN,
    ),
    assetType: canonicalUpper(
      observation.identity.assetType,
      'assetType',
      EXCHANGE_PATTERN,
    ),
    currency: canonicalUpper(
      observation.identity.currency,
      'currency',
      CURRENCY_PATTERN,
    ),
    timeframe: canonicalUpper(
      observation.identity.timeframe,
      'timeframe',
      EXCHANGE_PATTERN,
    ),
    timestamp: timestamp.toISOString(),
    source: canonicalLower(
      observation.identity.source,
      'source',
      SOURCE_PATTERN,
    ),
    contractVersion: requireVersion(
      observation.contractVersion,
      'contractVersion',
    ),
    snapshotVersion: requireVersion(
      observation.metadata.snapshotVersion,
      'snapshotVersion',
    ),
    vectorVersion: requireVersion(
      observation.metadata.vectorVersion,
      'vectorVersion',
    ),
    featureVocabularyVersion: requireVersion(
      observation.metadata.featureVocabularyVersion,
      'featureVocabularyVersion',
    ),
    memoryContractVersion: PATTERN_MEMORY_CONTRACT_VERSION,
    memorySchemaVersion: PATTERN_MEMORY_SCHEMA_VERSION,
    memoryVectorVersion: PATTERN_MEMORY_VECTOR_VERSION,
  };

  // Property construction order is fixed above. Do not use user-controlled
  // object ordering for an identity which must remain stable across replays.
  const canonicalJson = JSON.stringify({
    identityVersion: PATTERN_MEMORY_IDENTITY_VERSION,
    ...canonical,
  });

  const identityHash = createHash('sha256')
    .update(canonicalJson, 'utf8')
    .digest('hex');

  return {
    canonical,
    canonicalJson,
    identityHash,
    observationId: `PMEM-${identityHash}`,
    observationKey: `PMK-${identityHash}`,
    qdrantPointId: hashToUuid(identityHash),
  };
}

function canonicalUpper(
  value: string,
  field: string,
  pattern: RegExp,
): string {
  const canonical = value.trim().toUpperCase();

  if (!pattern.test(canonical)) {
    throw new PatternMemoryIdentityError(
      `Pattern-memory identity has an invalid ${field}.`,
    );
  }

  return canonical;
}

function canonicalLower(
  value: string,
  field: string,
  pattern: RegExp,
): string {
  const canonical = value.trim().toLowerCase();

  if (!pattern.test(canonical)) {
    throw new PatternMemoryIdentityError(
      `Pattern-memory identity has an invalid ${field}.`,
    );
  }

  return canonical;
}

function requireVersion(value: string, field: string): string {
  const canonical = value.trim();

  if (canonical.length === 0 || canonical.length > 100) {
    throw new PatternMemoryIdentityError(
      `Pattern-memory identity has an invalid ${field}.`,
    );
  }

  return canonical;
}

function hashToUuid(hash: string): string {
  const bytes = hash.slice(0, 32).split('');

  // Version 5 / RFC 4122 variant makes the deterministic hash acceptable to
  // Qdrant's UUID point-id parser without claiming a random UUID.
  bytes[12] = '5';
  bytes[16] = ['8', '9', 'a', 'b'][
    Number.parseInt(bytes[16], 16) % 4
  ];

  const hex = bytes.join('');

  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}
