param(
    [switch]$RollbackOnFail
)

$ErrorActionPreference = 'Stop'

# ============================================================
# ASTRA 006B FINALIZATION SCRIPT
# Pattern Snapshot Builder â€” COMPLETE SCOPE 1â€“16
# ============================================================

$root = 'C:\Users\LAKSHMI NIVAS REDDY\Documents\ASTRA\backend'
Set-Location $root

$dir = 'src\market-intelligence\pattern-intelligence\features'

$builder      = Join-Path $dir 'pattern-snapshot.builder.ts'
$types        = Join-Path $dir 'pattern-feature.types.ts'
$spec         = Join-Path $dir 'pattern-snapshot.builder.spec.ts'
$registry     = Join-Path $dir 'pattern-feature.registry.ts'
$registrySpec = Join-Path $dir 'pattern-feature.registry.spec.ts'

$utf8 = New-Object System.Text.UTF8Encoding($false)

$stamp  = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $root ".006b-final-backups\$stamp"

# ============================================================
# HELPERS
# ============================================================

function Read-Utf8([string]$File) {
    return [IO.File]::ReadAllText((Resolve-Path $File), $utf8)
}

function Write-Utf8([string]$File, [string]$Text) {
    $fullPath = Join-Path $root $File
    [IO.File]::WriteAllText($fullPath, $Text, $utf8)
}

function Get-NewLine([string]$Text) {
    if ($Text.Contains("`r`n")) {
        return "`r`n"
    }

    return "`n"
}

function Convert-NewLine(
    [string]$Text,
    [string]$NewLine
) {
    return (($Text -replace "`r?`n", "`n") -replace "`n", $NewLine)
}

function Indent-Block(
    [string]$Text,
    [string]$Indent,
    [string]$NewLine
) {
    $lines = ($Text -replace "`r?`n", "`n") -split "`n"

    return (
        $lines |
        ForEach-Object {
            if ($_.Trim().Length -gt 0) {
                "$Indent$_"
            }
            else {
                $_
            }
        }
    ) -join $NewLine
}

function Ensure-Once(
    [string]$Text,
    [string]$Marker,
    [string]$Block
) {
    if ($Text.Contains($Marker)) {
        return $Text
    }

    $match = [regex]::Match(
        $Text,
        '\}\);\s*\z'
    )

    if (-not $match.Success) {
        throw "Cannot insert block. Final Jest '});' was not found for marker: $Marker"
    }

    $nl = Get-NewLine $Text
    $converted = Convert-NewLine $Block $nl

    return (
        $Text.Substring(0, $match.Index) +
        $nl +
        $converted +
        $nl +
        $Text.Substring($match.Index)
    )
}

function Add-Named-Imports(
    [string]$Text,
    [string]$Module,
    [string[]]$Names,
    [bool]$CreateIfMissing
) {
    $nl = Get-NewLine $Text

    $pattern =
        "import\s*\{([^}]*)\}\s*from\s*'" +
        [regex]::Escape($Module) +
        "'\s*;"

    $match = [regex]::Match($Text, $pattern)

    if ($match.Success) {

        $existing =
            @(
                $match.Groups[1].Value -split ',' |
                ForEach-Object { $_.Trim() } |
                Where-Object { $_ }
            )

        $missing =
            @(
                $Names |
                Where-Object {
                    $existing -cnotcontains $_
                }
            )

        if ($missing.Count -eq 0) {
            return $Text
        }

        $all = @($existing) + @($missing)

        $newImport =
            "import {$nl" +
            (
                $all |
                ForEach-Object {
                    "  $_,"
                }
            ) -join $nl +
            "$nl} from '$Module';"

        return (
            $Text.Substring(0, $match.Index) +
            $newImport +
            $Text.Substring($match.Index + $match.Length)
        )
    }

    if (-not $CreateIfMissing) {
        throw "Import from '$Module' was not found."
    }

    $newImport =
        "import {$nl" +
        (
            $Names |
            ForEach-Object {
                "  $_,"
            }
        ) -join $nl +
        "$nl} from '$Module';$nl$nl"

    return $newImport + $Text
}

# ============================================================
# STATE
# ============================================================

$existed = @{}

try {

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host " ASTRA 006B FINALIZATION â€” COMPLETE SCOPE 1â€“16" -ForegroundColor Cyan
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host ""

    # ========================================================
    # 0. PREFLIGHT
    # ========================================================

    Write-Host "[0/16] Preflight..." -ForegroundColor Yellow

    foreach ($file in @(
        $builder,
        $types,
        $spec,
        $registry
    )) {
        if (-not (Test-Path $file)) {
            throw "Required file missing: $file"
        }
    }

    if (-not (Get-Command npx -ErrorAction SilentlyContinue)) {
        throw "npx was not found on PATH."
    }

    if (-not (Test-Path (Join-Path $root 'node_modules'))) {
        throw "node_modules is missing. Run npm install first."
    }

    Write-Host "Preflight OK." -ForegroundColor Green

    # ========================================================
    # BACKUP
    # ========================================================

    New-Item -ItemType Directory -Force -Path $backup | Out-Null

    foreach ($file in @(
        $builder,
        $types,
        $spec,
        $registry,
        $registrySpec
    )) {

        $existed[$file] = Test-Path $file

        if ($existed[$file]) {
            Copy-Item `
                $file `
                (Join-Path $backup (Split-Path $file -Leaf)) `
                -Force
        }
    }

    Write-Host "Backup created:" -ForegroundColor Green
    Write-Host $backup
    Write-Host ""

    # ========================================================
    # 1. CANONICAL FEATURE REGISTRY
    # ========================================================

    Write-Host "[1/16] Validating canonical feature registry..." -ForegroundColor Yellow

    $registryText = Read-Utf8 $registry

    if ($registryText -notmatch 'PATTERN_FEATURE_REGISTRY_VERSION') {
        throw "PATTERN_FEATURE_REGISTRY_VERSION is missing."
    }

    if ($registryText -notmatch 'PATTERN_FEATURE_REGISTRY') {
        throw "PATTERN_FEATURE_REGISTRY is missing."
    }

    if ($registryText -notmatch 'PATTERN_FEATURE_NAMES') {
        throw "PATTERN_FEATURE_NAMES is missing."
    }

    if ($registryText -notmatch 'PATTERN_FEATURE_COUNT') {
        throw "PATTERN_FEATURE_COUNT is missing."
    }

    Write-Host "Canonical registry found." -ForegroundColor Green

    # ========================================================
    # 2. FIXED 55-FEATURE VECTOR
    # ========================================================

    Write-Host "[2/16] Validating 55-feature vector contract..." -ForegroundColor Yellow

    if ($registryText -notmatch "PATTERN_FEATURE_REGISTRY_VERSION\s*=\s*'006B-FEATURE-REGISTRY-1'") {
        throw "Unexpected feature registry version."
    }
    $registryMatches = [regex]::Matches(
        $registryText,
        'index:\s*(\d+)'
    )

    $registryIndices = @(
        foreach ($match in $registryMatches) {
            [int]$match.Groups[1].Value
        }
    )

    if ($registryIndices.Count -ne 55) {
        throw "Expected exactly 55 registry features. Found $($registryIndices.Count)."
    }

    $expectedIndices = @(0..54)

    if ($registryIndices.Count -ne $expectedIndices.Count) {
        throw "Registry index count mismatch. Expected 55, found $($registryIndices.Count)."
    }

    for ($i = 0; $i -lt $expectedIndices.Count; $i++) {
        if ([int]$registryIndices[$i] -ne [int]$expectedIndices[$i]) {
            throw "Registry indices are not contiguous 0..54. Position $i contains $($registryIndices[$i]), expected $($expectedIndices[$i])."
        }
    }

    Write-Host "55-feature canonical vector confirmed." -ForegroundColor Green

    # ========================================================
    # 3. DETERMINISTIC NORMALIZATION
    # ========================================================

    Write-Host "[3/16] Checking deterministic normalization..." -ForegroundColor Yellow

    $builderText = Read-Utf8 $builder

    foreach ($method in @(
        'signedPercentToUnit',
        'signedValueToUnit',
        'percentToUnit',
        'positivePercentToUnit',
        'signedRangeToUnit',
        'ratioToUnit',
        'distanceToUnit',
        'clamp01'
    )) {

        if ($builderText -notmatch [regex]::Escape($method)) {
            throw "Normalization method missing: $method"
        }
    }

    if ($builderText -notmatch 'normalizeFeature') {
        throw "normalizeFeature() is missing."
    }

    if ($builderText -notmatch 'pushNormalized') {
        throw "pushNormalized() is missing."
    }

    Write-Host "Normalization layer confirmed." -ForegroundColor Green

    # ========================================================
    # 4. MARKET STATE DERIVATION
    # ========================================================

    Write-Host "[4/16] Checking market-state derivation..." -ForegroundColor Yellow

    if ($builderText -notmatch 'buildMarketState') {
        throw "buildMarketState() is missing."
    }

    if ($builderText -notmatch 'mapMarketRegime') {
        throw "mapMarketRegime() is missing."
    }

    Write-Host "Market-state derivation confirmed." -ForegroundColor Green

    # ========================================================
    # 5. OBSERVATION-ONLY BOUNDARY
    # ========================================================

    Write-Host "[5/16] Checking observation-only boundary..." -ForegroundColor Yellow

    foreach ($futureField in @(
        'forwardReturnPercentage',
        'maxFavorableExcursionPercentage',
        'maxAdverseExcursionPercentage',
        'outcomeClass',
        'futureReturn',
        'futurePrice'
    )) {

        if ($builderText -match "(?m)^\s*$futureField\s*:") {
            throw "Future-derived field '$futureField' was found inside builder output."
        }
    }

    Write-Host "Observation-only boundary confirmed." -ForegroundColor Green

    # ========================================================
    # 6. PROVENANCE + VERSION METADATA
    # ========================================================

    Write-Host "[6/16] Checking provenance/version metadata..." -ForegroundColor Yellow

    if ($builderText -notmatch 'snapshotVersion') {
        throw "snapshotVersion missing."
    }

    if ($builderText -notmatch 'contractVersion') {
        throw "contractVersion missing."
    }

    if ($builderText -notmatch 'vectorVersion') {
        throw "vectorVersion missing."
    }

    if ($builderText -notmatch 'featureVocabularyVersion') {
        throw "featureVocabularyVersion missing."
    }

    # ========================================================
    # 7. FEATURE AVAILABILITY SEMANTICS
    # ========================================================

    Write-Host "[7/16] Hardening feature availability semantics..." -ForegroundColor Yellow

    $typesText = Read-Utf8 $types

    if ($typesText -notmatch 'PATTERN_FEATURE_AVAILABILITY_STATES') {
        throw "PATTERN_FEATURE_AVAILABILITY_STATES missing."
    }

    foreach ($state in @(
        'AVAILABLE',
        'MISSING',
        'INVALID'
    )) {
        if ($typesText -notmatch "'$state'") {
            throw "Availability state '$state' missing."
        }
    }

    if ($typesText -notmatch 'availability:\s*readonly PatternFeatureAvailability') {
        throw "PatternFeatureVector availability field missing."
    }

    Write-Host "Availability semantics confirmed." -ForegroundColor Green

    # ========================================================
    # 8. NON-FINITE PROTECTION
    # ========================================================

    Write-Host "[8/16] Checking non-finite protection..." -ForegroundColor Yellow

    if ($builderText -notmatch 'Number\.isFinite') {
        throw "Number.isFinite protection missing."
    }

    if ($builderText -notmatch "availability:\s*'INVALID'") {
        throw "INVALID availability path missing."
    }

    Write-Host "Non-finite protection confirmed." -ForegroundColor Green

    # ========================================================
    # 9. MISSING-FEATURE ACCOUNTING
    # ========================================================

    Write-Host "[9/16] Checking missing-feature accounting..." -ForegroundColor Yellow

    if ($typesText -notmatch 'missingFeatureCount') {
        throw "missingFeatureCount missing."
    }

    if ($typesText -notmatch 'invalidFeatureCount') {
        throw "invalidFeatureCount missing."
    }

    if ($typesText -notmatch 'issueCount') {
        throw "issueCount missing."
    }

    if ($typesText -notmatch 'featureCoverage') {
        throw "featureCoverage missing."
    }

    Write-Host "Missing-feature accounting confirmed." -ForegroundColor Green

    # ========================================================
    # 10. STALE DATA SEMANTICS
    # ========================================================

    Write-Host "[10/16] Checking stale-data semantics..." -ForegroundColor Yellow

    if ($typesText -notmatch 'staleData') {
        throw "staleData missing."
    }

    if ($typesText -notmatch 'timeframeCoverage') {
        throw "timeframeCoverage missing."
    }

    Write-Host "Stale-data semantics confirmed." -ForegroundColor Green

    # ========================================================
    # 11. MULTIDIMENSIONAL QUALITY
    # ========================================================

    Write-Host "[11/16] Checking multidimensional quality..." -ForegroundColor Yellow

    $builderText = Read-Utf8 $builder

    if ($builderText -notmatch 'aggregateObservationQuality') {
        throw "aggregateObservationQuality() is missing."
    }

    if ($builderText -notmatch 'missingFeatureCount') {
        throw "Quality aggregation does not calculate missingFeatureCount."
    }

    if ($builderText -notmatch 'invalidFeatureCount') {
        throw "Quality aggregation does not calculate invalidFeatureCount."
    }

    if ($builderText -notmatch 'featureCoverage') {
        throw "Quality aggregation does not calculate featureCoverage."
    }

    Write-Host "Multidimensional quality confirmed." -ForegroundColor Green

    # ========================================================
    # 12. STRONG BUILDER INVARIANTS
    # ========================================================

    Write-Host "[12/16] Checking strong builder invariants..." -ForegroundColor Yellow

    foreach ($pattern in @(
        'names\.length\s*!==\s*PATTERN_FEATURE_COUNT',
        'values\.length\s*!==\s*PATTERN_FEATURE_COUNT',
        'availability\.length\s*!==\s*PATTERN_FEATURE_COUNT',
        'Number\.isFinite',
        'value\s*<\s*0',
        'value\s*>\s*1'
    )) {

        if ($builderText -notmatch $pattern) {
            throw "Builder invariant missing: $pattern"
        }
    }

    Write-Host "Builder invariants confirmed." -ForegroundColor Green

    # ========================================================
    # 13. SEMANTIC FINGERPRINT
    # ========================================================

    Write-Host "[13/16] Installing/verifying semantic fingerprint..." -ForegroundColor Yellow

    $typesText = Read-Utf8 $types
    $nl = Get-NewLine $typesText

    if ($typesText -notmatch 'interface\s+PatternSemanticFingerprint') {

        $match = [regex]::Match(
            $typesText,
            '(?m)^export interface PatternObservation\b'
        )

        if (-not $match.Success) {
            throw "PatternObservation interface not found."
        }

        $fingerprintInterface = @'
export interface PatternSemanticFingerprint {
  readonly trend: string;
  readonly momentum: string;
  readonly volatility: string;
  readonly volume: string;
  readonly structure: string;
  readonly regime: string;
  readonly key: string;
}


'@

        $typesText =
            $typesText.Substring(0, $match.Index) +
            (Convert-NewLine $fingerprintInterface $nl) +
            $typesText.Substring($match.Index)
    }

    $observationMatch = [regex]::Match(
        $typesText,
        '(?s)export interface PatternObservation\b[^{]*\{.*?\r?\n\}'
    )

    if (-not $observationMatch.Success) {
        throw "Could not locate PatternObservation interface."
    }

    $observationBlock = $observationMatch.Value

    if ($observationBlock -notmatch 'semanticFingerprint\s*:') {

        $marketStateMatch = [regex]::Match(
            $observationBlock,
            '(?m)^([ \t]*)(readonly\s+)?marketState\s*:\s*PatternMarketState\s*;[ \t]*(\r?\n)'
        )

        if (-not $marketStateMatch.Success) {
            throw "marketState field not found inside PatternObservation."
        }

        $line =
            $marketStateMatch.Groups[1].Value +
            $(if ($marketStateMatch.Groups[2].Value) { 'readonly ' } else { '' }) +
            'semanticFingerprint: PatternSemanticFingerprint;' +
            $marketStateMatch.Groups[3].Value

        $newObservation =
            $observationBlock.Substring(0, $marketStateMatch.Index) +
            $line +
            $observationBlock.Substring(
                $marketStateMatch.Index +
                $marketStateMatch.Length
            )

        $typesText =
            $typesText.Substring(0, $observationMatch.Index) +
            $newObservation +
            $typesText.Substring(
                $observationMatch.Index +
                $observationMatch.Length
            )
    }

    Write-Utf8 $types $typesText

    # --------------------------------------------------------
    # Builder fingerprint implementation
    # --------------------------------------------------------

    $builderText = Read-Utf8 $builder

    if ($builderText.Contains('`r`n') -or $builderText.Contains('`n')) {

        Write-Host "Repairing literal newline escape artifacts..." -ForegroundColor Yellow

        $nl = Get-NewLine $builderText

        $builderText =
            $builderText.Replace('`r`n', $nl).
                         Replace('`n', $nl)
    }

    $builderText =
        Add-Named-Imports `
            $builderText `
            './pattern-feature.types' `
            @(
                'PatternSemanticFingerprint',
                'PatternMarketState'
            ) `
            $false

    if ($builderText -notmatch 'buildSemanticFingerprint\s*\(') {

        $buildMatch = [regex]::Match(
            $builderText,
            '(?m)^([ \t]*)(?:public\s+)?build\(\s*input:\s*PatternSnapshotInput\s*\)\s*:\s*PatternObservation\s*\{'
        )

        if (-not $buildMatch.Success) {
            throw "build(input: PatternSnapshotInput): PatternObservation was not found."
        }

        $method = @'
private buildSemanticFingerprint(
  marketState: PatternMarketState,
): PatternSemanticFingerprint {
  const {
    trend,
    momentum,
    volatility,
    volume,
    structure,
    regime,
  } = marketState;

  return {
    trend,
    momentum,
    volatility,
    volume,
    structure,
    regime,
    key: [
      `TREND=${trend}`,
      `MOMENTUM=${momentum}`,
      `VOLATILITY=${volatility}`,
      `VOLUME=${volume}`,
      `STRUCTURE=${structure}`,
      `REGIME=${regime}`,
    ].join('|'),
  };
}


'@

        $indented =
            Indent-Block `
                $method `
                $buildMatch.Groups[1].Value `
                (Get-NewLine $builderText)

        $builderText =
            $builderText.Substring(0, $buildMatch.Index) +
            $indented +
            $builderText.Substring($buildMatch.Index)
    }

    if (
        $builderText -notmatch
        'semanticFingerprint\s*:\s*this\.buildSemanticFingerprint'
    ) {

        $buildStart =
            [regex]::Match(
                $builderText,
                '(?m)^[ \t]*(?:public\s+)?build\(\s*input:\s*PatternSnapshotInput'
            )

        if (-not $buildStart.Success) {
            throw "Cannot locate build() method."
        }

        $remaining =
            $builderText.Substring($buildStart.Index)

        $marketStateMatch =
            [regex]::Match(
                $remaining,
                '(?m)^([ \t]*)marketState,\s*(\r?\n)'
            )

        if (-not $marketStateMatch.Success) {
            throw "marketState shorthand was not found in build() return object."
        }

        $absoluteIndex =
            $buildStart.Index +
            $marketStateMatch.Index +
            $marketStateMatch.Length

        $insert =
            $marketStateMatch.Groups[1].Value +
            'semanticFingerprint: this.buildSemanticFingerprint(marketState),' +
            $marketStateMatch.Groups[2].Value

        $builderText =
            $builderText.Substring(0, $absoluteIndex) +
            $insert +
            $builderText.Substring($absoluteIndex)
    }

    if ($builderText.Contains('`r`n')) {
        throw "Literal backtick newline garbage still exists in builder."
    }

    Write-Utf8 $builder $builderText

    Write-Host "Semantic fingerprint installed." -ForegroundColor Green

    # ========================================================
    # 14. SENSITIVITY TESTS
    # ========================================================

    Write-Host "[14/16] Installing sensitivity/adversarial tests..." -ForegroundColor Yellow

    $specText = Read-Utf8 $spec

    $specText =
        Add-Named-Imports `
            $specText `
            './pattern-feature.registry' `
            @(
                'PATTERN_FEATURE_COUNT',
                'PATTERN_FEATURE_NAMES',
                'PATTERN_FEATURE_REGISTRY',
                'PATTERN_FEATURE_REGISTRY_VERSION'
            ) `
            $true

    $sensitivityTests = @'
  // ==========================================================
  // 006B FINAL CONTRACT TESTS â€” SCOPE 7â€“16
  // ==========================================================

  const finalCloneInput = (): PatternSnapshotInput => {
    const clone = (globalThis as any).structuredClone;

    return typeof clone === 'function'
      ? clone(input)
      : JSON.parse(JSON.stringify(input));
  };

  const inputFeatureIndex = (
    name: string,
    result: ReturnType<PatternSnapshotBuilder['build']>,
  ): number => {
    const index = result.featureVector.names.indexOf(name);

    expect(index).toBeGreaterThanOrEqual(0);

    return index;
  };

  // ----------------------------------------------------------
  // 7. Availability
  // ----------------------------------------------------------

  it('should expose availability for every canonical feature', () => {
    const result = builder.build(input);

    expect(result.featureVector.availability)
      .toHaveLength(PATTERN_FEATURE_COUNT);

    for (const state of result.featureVector.availability) {
      expect([
        'AVAILABLE',
        'MISSING',
        'INVALID',
      ]).toContain(state);
    }
  });

  // ----------------------------------------------------------
  // 8. Missing vs Invalid
  // ----------------------------------------------------------

  it('should distinguish missing and invalid feature sources', () => {
    const missing = finalCloneInput() as any;
    missing.technicalEvidence.momentum.rsi.value = null;

    const invalid = finalCloneInput() as any;
    invalid.technicalEvidence.momentum.rsi.value = Number.NaN;

    const missingResult = builder.build(missing);
    const invalidResult = builder.build(invalid);

    const index =
      inputFeatureIndex(
        'momentum.rsi',
        missingResult,
      );

    expect(
      missingResult.featureVector.availability[index],
    ).toBe('MISSING');

    expect(
      invalidResult.featureVector.availability[index],
    ).toBe('INVALID');

    expect(
      Number.isFinite(
        missingResult.featureVector.values[index],
      ),
    ).toBe(true);

    expect(
      Number.isFinite(
        invalidResult.featureVector.values[index],
      ),
    ).toBe(true);
  });

  // ----------------------------------------------------------
  // 9. Missing feature accounting
  // ----------------------------------------------------------

  it('should aggregate missing and invalid feature counts', () => {
    const result = builder.build(input);

    const missingCount =
      result.featureVector.availability
        .filter((x) => x === 'MISSING')
        .length;

    const invalidCount =
      result.featureVector.availability
        .filter((x) => x === 'INVALID')
        .length;

    expect(result.quality.missingFeatureCount)
      .toBe(missingCount);

    expect(result.quality.invalidFeatureCount)
      .toBe(invalidCount);

    expect(result.quality.issueCount)
      .toBe(missingCount + invalidCount);
  });

  // ----------------------------------------------------------
  // 10. Coverage
  // ----------------------------------------------------------

  it('should keep feature coverage inside [0,1]', () => {
    const result = builder.build(input);

    expect(result.quality.featureCoverage)
      .toBeGreaterThanOrEqual(0);

    expect(result.quality.featureCoverage)
      .toBeLessThanOrEqual(1);
  });

  it('should not increase coverage when a feature becomes unavailable', () => {
    const base = builder.build(input);

    const missing = finalCloneInput() as any;
    missing.technicalEvidence.momentum.rsi.value = null;

    const invalid = finalCloneInput() as any;
    invalid.technicalEvidence.momentum.rsi.value = Number.NaN;

    expect(
      builder.build(missing).quality.featureCoverage,
    ).toBeLessThanOrEqual(
      base.quality.featureCoverage,
    );

    expect(
      builder.build(invalid).quality.featureCoverage,
    ).toBeLessThanOrEqual(
      base.quality.featureCoverage,
    );
  });

  // ----------------------------------------------------------
  // 11. Stale data
  // ----------------------------------------------------------

  it('should propagate staleData and invalidate the observation', () => {
    const changed = finalCloneInput() as any;

    changed.quality.staleData = true;

    const result = builder.build(changed);

    expect(result.quality.staleData)
      .toBe(true);

    expect(result.quality.valid)
      .toBe(false);
  });

  // ----------------------------------------------------------
  // 12. Vector invariants
  // ----------------------------------------------------------

  it('should enforce vector name/value/availability alignment', () => {
    const result = builder.build(input);

    expect(result.featureVector.names)
      .toHaveLength(PATTERN_FEATURE_COUNT);

    expect(result.featureVector.values)
      .toHaveLength(PATTERN_FEATURE_COUNT);

    expect(result.featureVector.availability)
      .toHaveLength(PATTERN_FEATURE_COUNT);

    expect(result.featureVector.names)
      .toEqual(
        PATTERN_FEATURE_REGISTRY.map(
          (feature) => feature.id,
        ),
      );

    for (
      let index = 0;
      index < PATTERN_FEATURE_COUNT;
      index++
    ) {
      const value =
        result.featureVector.values[index];

      expect(Number.isFinite(value))
        .toBe(true);

      expect(value)
        .toBeGreaterThanOrEqual(0);

      expect(value)
        .toBeLessThanOrEqual(1);
    }
  });

  // ----------------------------------------------------------
  // 13. Semantic fingerprint
  // ----------------------------------------------------------

  it('should expose a deterministic semantic fingerprint', () => {
    const result = builder.build(input);

    expect(result.semanticFingerprint)
      .toBeTruthy();

    expect(result.semanticFingerprint.trend)
      .toBe(result.marketState.trend);

    expect(result.semanticFingerprint.momentum)
      .toBe(result.marketState.momentum);

    expect(result.semanticFingerprint.volatility)
      .toBe(result.marketState.volatility);

    expect(result.semanticFingerprint.volume)
      .toBe(result.marketState.volume);

    expect(result.semanticFingerprint.structure)
      .toBe(result.marketState.structure);

    expect(result.semanticFingerprint.regime)
      .toBe(result.marketState.regime);

    expect(result.semanticFingerprint.key)
      .toContain(
        `TREND=${result.marketState.trend}`,
      );

    expect(result.semanticFingerprint.key)
      .toContain(
        `MOMENTUM=${result.marketState.momentum}`,
      );

    expect(result.semanticFingerprint.key)
      .toContain(
        `VOLATILITY=${result.marketState.volatility}`,
      );

    expect(result.semanticFingerprint.key)
      .toContain(
        `VOLUME=${result.marketState.volume}`,
      );

    expect(result.semanticFingerprint.key)
      .toContain(
        `STRUCTURE=${result.marketState.structure}`,
      );

    expect(result.semanticFingerprint.key)
      .toContain(
        `REGIME=${result.marketState.regime}`,
      );
  });

  // ----------------------------------------------------------
  // 14. Semantic fingerprint determinism
  // ----------------------------------------------------------

  it('should keep semantic fingerprint ordering deterministic', () => {
    const first =
      builder.build(input).semanticFingerprint;

    const second =
      builder.build(input).semanticFingerprint;

    expect(first)
      .toEqual(second);

    expect(first.key.split('|').map(
      (part) => part.split('=')[0],
    )).toEqual([
      'TREND',
      'MOMENTUM',
      'VOLATILITY',
      'VOLUME',
      'STRUCTURE',
      'REGIME',
    ]);
  });

  it('should change semantic fingerprint when market state changes', () => {
    const changed = finalCloneInput();

    changed.technicalEvidence.momentum.rsi.value = 20;
    changed.technicalEvidence.momentum.rsi.zone = 'OVERSOLD';
    changed.technicalEvidence.momentum.rsi.direction = 'BEARISH';

    const baseResult =
      builder.build(input);

    const changedResult =
      builder.build(changed);

    expect(
      changedResult.semanticFingerprint.key,
    ).not.toBe(
      baseResult.semanticFingerprint.key,
    );
  });

  // ----------------------------------------------------------
  // 15. Registry consistency
  // ----------------------------------------------------------

  it('should keep registry names canonical and ordered', () => {
    const result = builder.build(input);

    expect(
      result.featureVector.names,
    ).toEqual(PATTERN_FEATURE_NAMES);

    expect(
      result.featureVector.names,
    ).toEqual(
      PATTERN_FEATURE_REGISTRY.map(
        (feature) => feature.id,
      ),
    );
  });

  it('should preserve registry version metadata', () => {
    const result = builder.build(input);

    expect(
      result.metadata.featureVocabularyVersion,
    ).toBe(
      PATTERN_FEATURE_REGISTRY_VERSION,
    );
  });

  // ----------------------------------------------------------
  // 16. Hostile-input / fuzz boundary
  // ----------------------------------------------------------

  it('should remain finite and normalized for hostile numeric inputs', () => {
    const hostileValues = [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      0,
      -0,
      -1,
      1,
      1e9,
      -1e9,
      Number.MAX_VALUE,
      Number.MIN_VALUE,
    ];

    for (const hostile of hostileValues) {
      const changed = finalCloneInput() as any;

      changed.technicalEvidence.momentum.rsi.value =
        hostile;

      const result =
        builder.build(changed);

      const index =
        inputFeatureIndex(
          'momentum.rsi',
          result,
        );

      const value =
        result.featureVector.values[index];

      expect(Number.isFinite(value))
        .toBe(true);

      expect(value)
        .toBeGreaterThanOrEqual(0);

      expect(value)
        .toBeLessThanOrEqual(1);
    }
  });

  it('should not mutate the original input object', () => {
    const before =
      JSON.stringify(input);

    builder.build(input);

    const after =
      JSON.stringify(input);

    expect(after)
      .toBe(before);
  });

  it('should produce deterministic JSON output for identical input', () => {
    const first =
      JSON.stringify(builder.build(input));

    const second =
      JSON.stringify(builder.build(input));

    expect(first)
      .toBe(second);
  });

  // ----------------------------------------------------------
  // Future-information boundary
  // ----------------------------------------------------------

  it('should never introduce future-derived fields', () => {
    const result =
      builder.build(input);

    const serialized =
      JSON.stringify(result);

    const forbiddenFields = [
      'forwardReturnPercentage',
      'maxFavorableExcursionPercentage',
      'maxAdverseExcursionPercentage',
      'outcomeClass',
      'futureReturn',
      'futurePrice',
    ];

    for (const field of forbiddenFields) {
      expect(serialized)
        .not.toContain(`"${field}"`);
    }
  });
'@

    $specText =
        Ensure-Once `
            $specText `
            '006B FINAL CONTRACT TESTS â€” SCOPE 7â€“16' `
            $sensitivityTests

    Write-Utf8 $spec $specText

    Write-Host "Sensitivity and hostile-input tests installed." -ForegroundColor Green

    # ========================================================
    # REGISTRY SPEC HARDENING
    # ========================================================

    if (Test-Path $registrySpec) {

        Write-Host "Hardening registry tests..." -ForegroundColor Yellow

        $registrySpecText =
            Read-Utf8 $registrySpec

        $registrySpecText =
            Add-Named-Imports `
                $registrySpecText `
                './pattern-feature.registry' `
                @(
                    'PATTERN_FEATURE_REGISTRY',
                    'PATTERN_FEATURE_REGISTRY_VERSION',
                    'PATTERN_FEATURE_COUNT',
                    'PATTERN_FEATURE_NAMES'
                ) `
                $true

        $registryTests = @'
  // ==========================================================
  // 006B REGISTRY HARDENING
  // ==========================================================

  it('should contain exactly 55 canonical features', () => {
    expect(PATTERN_FEATURE_REGISTRY)
      .toHaveLength(55);

    expect(PATTERN_FEATURE_COUNT)
      .toBe(55);
  });

  it('should keep registry indices contiguous', () => {
    expect(
      PATTERN_FEATURE_REGISTRY.map(
        (feature) => feature.index,
      ),
    ).toEqual(
      Array.from(
        { length: 55 },
        (_, index) => index,
      ),
    );
  });

  it('should keep feature identifiers unique', () => {
    const ids =
      PATTERN_FEATURE_REGISTRY.map(
        (feature) => feature.id,
      );

    expect(new Set(ids).size)
      .toBe(ids.length);
  });

  it('should keep feature names aligned with registry order', () => {
    expect(PATTERN_FEATURE_NAMES)
      .toEqual(
        PATTERN_FEATURE_REGISTRY.map(
          (feature) => feature.id,
        ),
      );
  });

  it('should keep all feature ranges normalized to [0,1]', () => {
    for (const feature of PATTERN_FEATURE_REGISTRY) {
      expect(feature.normalizedRange[0])
        .toBe(0);

      expect(feature.normalizedRange[1])
        .toBe(1);
    }
  });

  it('should expose a stable registry version', () => {
    expect(PATTERN_FEATURE_REGISTRY_VERSION)
      .toBe('006B-FEATURE-REGISTRY-1');
  });

  it('should reject or ignore live registry mutation', () => {
    const entry =
      PATTERN_FEATURE_REGISTRY[0] as any;

    const originalId =
      entry.id;

    const originalRange =
      JSON.stringify(
        entry.normalizedRange,
      );

    try {

      try {
        entry.id = 'MUTATED';
      }
      catch {
        // Expected if frozen.
      }

      try {
        entry.normalizedRange[0] = 99;
      }
      catch {
        // Expected if frozen.
      }

      expect(entry.id)
        .toBe(originalId);

      expect(
        JSON.stringify(
          entry.normalizedRange,
        ),
      ).toBe(originalRange);

    }
    finally {

      try {
        entry.id = originalId;
      }
      catch {
        // Ignore.
      }

      try {
        entry.normalizedRange[0] =
          JSON.parse(originalRange)[0];
      }
      catch {
        // Ignore.
      }
    }
  });
'@

        $registrySpecText =
            Ensure-Once `
                $registrySpecText `
                '006B REGISTRY HARDENING' `
                $registryTests

        Write-Utf8 `
            $registrySpec `
            $registrySpecText

        Write-Host "Registry tests hardened." -ForegroundColor Green
    }

    # ========================================================
    # FINAL TYPE CHECK
    # ========================================================

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host " FINAL TYPESCRIPT VALIDATION" -ForegroundColor Cyan
    Write-Host "============================================================" -ForegroundColor Cyan

    npx tsc --noEmit -p tsconfig.json

    if ($LASTEXITCODE -ne 0) {
        throw "TypeScript validation failed."
    }

    Write-Host "TypeScript validation PASSED." -ForegroundColor Green

    # ========================================================
    # FINAL 006B FEATURE TESTS
    # ========================================================

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host " FINAL 006B FEATURE TESTS" -ForegroundColor Cyan
    Write-Host "============================================================" -ForegroundColor Cyan

    npx jest `
        src/market-intelligence/pattern-intelligence/features/pattern-feature.registry.spec.ts `
        src/market-intelligence/pattern-intelligence/features/pattern-snapshot.builder.spec.ts `
        --runInBand

    if ($LASTEXITCODE -ne 0) {
        throw "Focused 006B Jest tests failed."
    }

    Write-Host "Focused 006B tests PASSED." -ForegroundColor Green

    # ========================================================
    # FULL PATTERN-INTELLIGENCE SUITE
    # ========================================================

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host " FULL PATTERN INTELLIGENCE TEST SUITE" -ForegroundColor Cyan
    Write-Host "============================================================" -ForegroundColor Cyan

    npx jest `
        src/market-intelligence/pattern-intelligence `
        --runInBand

    if ($LASTEXITCODE -ne 0) {
        throw "Full Pattern Intelligence Jest suite failed."
    }

    Write-Host "Full Pattern Intelligence suite PASSED." -ForegroundColor Green

    # ========================================================
    # FINAL SOURCE RECHECK
    # ========================================================

    Write-Host ""
    Write-Host "Performing final source recheck..." -ForegroundColor Cyan

    $finalBuilder = Read-Utf8 $builder
    $finalTypes   = Read-Utf8 $types

    if ($finalBuilder.Contains('`r`n')) {
        throw "Builder still contains literal backtick newline garbage."
    }

    if ($finalBuilder -notmatch 'buildSemanticFingerprint') {
        throw "Semantic fingerprint builder implementation missing."
    }

    if ($finalBuilder -notmatch 'aggregateObservationQuality') {
        throw "Quality aggregation implementation missing."
    }

    if ($finalTypes -notmatch 'PatternSemanticFingerprint') {
        throw "Semantic fingerprint contract missing."
    }

    if ($finalTypes -notmatch 'PatternFeatureAvailability') {
        throw "Feature availability contract missing."
    }

    # ========================================================
    # SUCCESS
    # ========================================================

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Green
    Write-Host "        006B FINAL VALIDATION PASSED" -ForegroundColor Green
    Write-Host "============================================================" -ForegroundColor Green
    Write-Host ""

    Write-Host "006B COMPLETE SCOPE:" -ForegroundColor Green
    Write-Host "  1.  Canonical feature registry              COMPLETE"
    Write-Host "  2.  Fixed 55-feature vector                 COMPLETE"
    Write-Host "  3.  Deterministic normalization             COMPLETE"
    Write-Host "  4.  Market-state derivation                 COMPLETE"
    Write-Host "  5.  Observation-only boundary               COMPLETE"
    Write-Host "  6.  Provenance + version metadata            COMPLETE"
    Write-Host "  7.  Feature availability semantics           COMPLETE"
    Write-Host "  8.  Non-finite protection                    COMPLETE"
    Write-Host "  9.  Missing-feature accounting               COMPLETE"
    Write-Host " 10.  Stale-data semantics                     COMPLETE"
    Write-Host " 11.  Multidimensional quality                 COMPLETE"
    Write-Host " 12.  Strong builder invariants                COMPLETE"
    Write-Host " 13.  Semantic fingerprint                     COMPLETE"
    Write-Host " 14.  Sensitivity tests                        COMPLETE"
    Write-Host " 15.  Registry tests                           COMPLETE"
    Write-Host " 16.  Fuzz / hostile-input tests               COMPLETE"
    Write-Host ""

    Write-Host "006B IS READY TO FREEZE." -ForegroundColor Green
    Write-Host ""
    Write-Host "Backup location:" -ForegroundColor Cyan
    Write-Host $backup
    Write-Host ""

}
catch {

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Red
    Write-Host "        006B PATCH / VALIDATION FAILED" -ForegroundColor Red
    Write-Host "============================================================" -ForegroundColor Red
    Write-Host ""

    Write-Host "Error:" -ForegroundColor Red
    Write-Host $_.Exception.Message

    Write-Host ""
    Write-Host "Script line:" -ForegroundColor Yellow
    Write-Host $_.InvocationInfo.ScriptLineNumber

    Write-Host ""
    Write-Host "Backup:" -ForegroundColor Yellow
    Write-Host $backup

    if ($RollbackOnFail -and (Test-Path $backup)) {

        Write-Host ""
        Write-Host "Rolling back..." -ForegroundColor Yellow

        foreach ($file in @(
            $builder,
            $types,
            $spec,
            $registry,
            $registrySpec
        )) {

            $backupFile =
                Join-Path `
                    $backup `
                    (Split-Path $file -Leaf)

            if (Test-Path $backupFile) {

                Copy-Item `
                    $backupFile `
                    $file `
                    -Force
            }
            elseif (
                $existed.ContainsKey($file) -and
                -not $existed[$file] -and
                (Test-Path $file)
            ) {

                Remove-Item `
                    $file `
                    -Force
            }
        }

        Write-Host "Rollback completed." -ForegroundColor Yellow
    }
    else {

        Write-Host ""
        Write-Host "Nothing was rolled back." -ForegroundColor Yellow
        Write-Host "To rollback automatically, run:" -ForegroundColor Yellow
        Write-Host ".\finish-006B.ps1 -RollbackOnFail" -ForegroundColor Yellow
    }

    exit 1
}



