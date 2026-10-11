import { MarketSnapshot } from '../../domain/market.types';
import { VolumeService } from './volume.service';

describe('VolumeService', () => {
  let service: VolumeService;

  const createSnapshot = (
    closes: number[],
    volumes: number[] = closes.map(
      (_, index) => 1000 + index * 100,
    ),
  ): MarketSnapshot => ({
    instrument: {
      symbol: 'TEST_ASSET',
      exchange: 'TEST_EXCHANGE',
      assetType: 'EQUITY',
      currency: 'INR',
    },
    interval: '1D',
    candles: closes.map((close, index) => ({
      timestamp: `2026-01-${String(index + 1).padStart(2, '0')}T09:15:00.000Z`,
      open: close - 1,
      high: close + 2,
      low: close - 2,
      close,
      volume: volumes[index],
    })),
    source: 'TEST',
    fetchedAt: '2026-01-01T00:00:00.000Z',
  });

  beforeEach(() => {
    service = new VolumeService();
  });

  it('should calculate volume SMA', () => {
    const result = service.calculate(
      createSnapshot(
        [100, 101, 102, 103, 104],
        [100, 200, 300, 400, 500],
      ),
      {
        volumeSmaPeriod: 3,
      },
    );

    expect(result.volumeSma.value).toBe(400);
  });

  it('should calculate relative volume', () => {
    const result = service.calculate(
      createSnapshot(
        [100, 101, 102, 103],
        [100, 100, 100, 200],
      ),
      {
        relativeVolumePeriod: 3,
      },
    );

    expect(
      result.relativeVolume.value,
    ).toBeCloseTo(2, 8);

    expect(
      result.relativeVolume.direction,
    ).toBe('INCREASING');
  });

  it('should calculate OBV', () => {
    const result = service.calculate(
      createSnapshot(
        [100, 102, 101, 104],
        [100, 200, 300, 400],
      ),
    );

    expect(result.obv.value).toBe(300);
    expect(result.obv.direction).toBe(
      'INCREASING',
    );
  });

  it('should calculate MFI', () => {
    const result = service.calculate(
      createSnapshot(
        [100, 102, 104, 106, 108],
        [100, 200, 300, 400, 500],
      ),
      {
        mfiPeriod: 3,
      },
    );

    expect(result.mfi.value).toBe(100);
    expect(result.mfi.flow).toBe(
      'ACCUMULATION',
    );
  });

  it('should calculate CMF', () => {
    const snapshot = createSnapshot(
      [100, 102, 104],
      [100, 200, 300],
    );

    snapshot.candles.forEach((candle) => {
      candle.high = candle.close + 1;
      candle.low = candle.close - 3;
    });

    const result = service.calculate(
      snapshot,
      {
        cmfPeriod: 3,
      },
    );

    expect(result.cmf.value).not.toBeNull();
    expect(result.cmf.value!).toBeCloseTo(0.5, 8);
    expect(result.cmf.flow).toBe(
      'ACCUMULATION',
    );
  });

  it('should detect bearish volume-price divergence', () => {
    const result = service.calculate(
      createSnapshot(
        [100, 101, 102, 103, 104, 105],
        [500, 500, 500, 100, 100, 100],
      ),
    );

    expect(
      result.divergence.detected,
    ).toBe(true);

    expect(
      result.divergence.direction,
    ).toBe('BEARISH');
  });

  it('should return null values with insufficient data', () => {
    const result = service.calculate(
      createSnapshot([100, 101, 102]),
    );

    expect(
      result.volumeSma.value,
    ).toBeNull();

    expect(
      result.relativeVolume.value,
    ).toBeNull();

    expect(result.obv.value).not.toBeNull();

    expect(result.mfi.value).toBeNull();

    expect(result.cmf.value).toBeNull();
  });

  it('should reject invalid periods', () => {
    expect(() =>
      service.calculate(
        createSnapshot([100, 101, 102]),
        {
          volumeSmaPeriod: 0,
        },
      ),
    ).toThrow(
      'Volume indicator periods must be positive integers.',
    );
  });
});


