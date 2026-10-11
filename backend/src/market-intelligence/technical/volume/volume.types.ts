export type VolumeDirection =
  | 'INCREASING'
  | 'DECREASING'
  | 'NEUTRAL';

export type VolumeFlow =
  | 'ACCUMULATION'
  | 'DISTRIBUTION'
  | 'NEUTRAL';

export interface VolumeSmaFeatures {
  period: number;
  value: number | null;
}

export interface RelativeVolumeFeatures {
  period: number;
  value: number | null;
  direction: VolumeDirection | null;
}

export interface ObvFeatures {
  value: number | null;
  direction: VolumeDirection | null;
}

export interface MfiFeatures {
  period: number;
  value: number | null;
  flow: VolumeFlow | null;
}

export interface CmfFeatures {
  period: number;
  value: number | null;
  flow: VolumeFlow | null;
}

export interface VolumePriceDivergenceFeatures {
  detected: boolean;
  direction: 'BULLISH' | 'BEARISH' | 'NONE';
  strength: number;
}

export interface VolumeFeatures {
  volumeSma: VolumeSmaFeatures;
  relativeVolume: RelativeVolumeFeatures;
  obv: ObvFeatures;
  mfi: MfiFeatures;
  cmf: CmfFeatures;
  divergence: VolumePriceDivergenceFeatures;
}
