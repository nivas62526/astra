export interface WatchlistVm {
  name: string;
  provider: string;
  marketStatus: 'open' | 'closed' | 'pre_open' | 'post_market' | 'unknown';
  lastUpdatedAt: string | null;
  items: WatchlistItem[];
}

export interface WatchlistItem {
  id: string;
  symbol: string;
  company: string;
  exchange: string;
  price: number;
  change: number;
  changePercent: number;
  volume: number | null;
  marketCap: string | null;
  sector: string | null;
  favorite: boolean;
  alert: boolean;
  trend?: number[];
}

export interface UpdateWatchlistItemRequest {
  favorite?: boolean;
  alert?: boolean;
}
