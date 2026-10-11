import {
  SectorAnalysisInput,
  SectorObservation,
} from './sector-intelligence.types';
import { SectorIntelligenceService } from './sector-intelligence.service';

describe('SectorIntelligenceService', () => {
  const service = new SectorIntelligenceService();
  const observations = (closes: readonly number[]): SectorObservation[] =>
    closes.map((close, index) => ({
      timestamp: `2026-10-0${index + 1}T00:00:00.000Z`,
      close,
      source: 'test-market-data',
    }));
  const input = (): SectorAnalysisInput => ({
    benchmark: {
      symbol: 'NIFTY',
      sectorId: 'BENCHMARK',
      assetClass: 'INDEX',
      market: 'NSE',
      currency: 'INR',
    },
    benchmarkObservations: observations([100, 110]),
    sectors: [
      {
        id: 'BANK',
        constituents: [
          {
            symbol: 'BANKA',
            sectorId: 'BANK',
            assetClass: 'EQUITY',
            market: 'NSE',
            currency: 'INR',
          },
          {
            symbol: 'BANKB',
            sectorId: 'BANK',
            assetClass: 'EQUITY',
            market: 'NSE',
            currency: 'INR',
          },
        ],
      },
      {
        id: 'IT',
        constituents: [
          {
            symbol: 'ITA',
            sectorId: 'IT',
            assetClass: 'EQUITY',
            market: 'NSE',
            currency: 'INR',
          },
          {
            symbol: 'ITB',
            sectorId: 'IT',
            assetClass: 'EQUITY',
            market: 'NSE',
            currency: 'INR',
          },
        ],
      },
    ],
    constituentObservations: {
      BANKA: observations([100, 120]),
      BANKB: observations([100, 110]),
      ITA: observations([100, 105]),
      ITB: observations([100, 95]),
    },
  });

  it('calculates equal-weight sector returns, relative strength, breadth, and rankings', () => {
    const result = service.analyze(input());

    expect(result.availability).toBe('AVAILABLE');
    expect(result.performances).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sectorId: 'BANK',
          returnPercent: 15,
          relativeStrengthPercent: 5,
          methodology: 'EQUAL_WEIGHTED',
        }),
        expect.objectContaining({
          sectorId: 'IT',
          returnPercent: 0,
          relativeStrengthPercent: -10,
        }),
      ]),
    );
    expect(result.breadth).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sectorId: 'BANK',
          advancing: 2,
          declining: 0,
          participationPercent: 100,
        }),
        expect.objectContaining({
          sectorId: 'IT',
          advancing: 1,
          declining: 1,
          participationPercent: 50,
        }),
      ]),
    );
    expect(result.rankings).toEqual(['BANK', 'IT']);
  });

  it('uses valid supplied weights and labels the methodology', () => {
    const data = input();
    const weightedData: SectorAnalysisInput = {
      ...data,
      sectors: [
        { ...data.sectors[0], weights: { BANKA: 0.75, BANKB: 0.25 } },
        data.sectors[1],
      ],
    };

    const result = service.analyze(weightedData);

    expect(result.performances[0]).toMatchObject({
      methodology: 'SUPPLIED_WEIGHTS',
      returnPercent: 17.5,
      concentrationPercent: 85.714286,
    });
  });

  it('rejects invalid supplied weights and uses explicitly-labelled equal weighting', () => {
    const data = input();
    const weightedData: SectorAnalysisInput = {
      ...data,
      sectors: [
        { ...data.sectors[0], weights: { BANKA: 0.8, BANKB: 0.8 } },
        data.sectors[1],
      ],
    };

    const result = service.analyze(weightedData);

    expect(result.performances[0].methodology).toBe('EQUAL_WEIGHTED');
    expect(result.warnings).toContain(
      'BANK has invalid supplied weights; equal weighting was used.',
    );
  });

  it('excludes missing constituent prices from breadth instead of counting them unchanged', () => {
    const data = input();
    const incompleteData: SectorAnalysisInput = {
      ...data,
      constituentObservations: {
        ...data.constituentObservations,
        BANKB: [observations([100])[0]],
      },
    };

    const result = service.analyze(incompleteData);

    expect(result.availability).toBe('AVAILABLE');
    expect(
      result.breadth.find((item) => item.sectorId === 'BANK'),
    ).toMatchObject({
      advancing: 1,
      declining: 0,
      unchanged: 0,
      validConstituents: 1,
    });
  });

  it('handles duplicate symbols and invalid observations safely', () => {
    const data = input();
    const invalidData: SectorAnalysisInput = {
      ...data,
      sectors: [
        {
          ...data.sectors[0],
          constituents: [
            ...data.sectors[0].constituents,
            data.sectors[0].constituents[0],
          ],
        },
        data.sectors[1],
      ],
      constituentObservations: {
        ...data.constituentObservations,
        BANKA: [
          ...observations([100, 120]),
          { timestamp: 'invalid', close: 1, source: 'test-market-data' },
        ],
      },
    };

    const result = service.analyze(invalidData);

    expect(result.warnings).toEqual(
      expect.arrayContaining([
        'BANK has a duplicate or invalid constituent symbol.',
        expect.stringContaining('BANKA has an invalid observation'),
      ]),
    );
  });

  it('returns explicit unavailable data when no sector input is supplied', () => {
    const result = service.analyze();

    expect(result.availability).toBe('UNAVAILABLE');
    expect(result.warnings).toContain('No sector data was supplied.');
  });

  it('keeps ranking deterministic when sectors have equal relative strength', () => {
    const data = input();
    const equalData: SectorAnalysisInput = {
      ...data,
      constituentObservations: {
        BANKA: observations([100, 110]),
        BANKB: observations([100, 110]),
        ITA: observations([100, 110]),
        ITB: observations([100, 110]),
      },
    };

    expect(service.analyze(equalData).rankings).toEqual(['BANK', 'IT']);
  });
});
