import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { finalize } from 'rxjs';

import { PageHeader } from '../../shared/components/page-header/page-header';
import { WatchlistItem, WatchlistVm } from '../../core/models/watchlist.model';
import { WatchlistService } from '../../core/services/watchlist.service';

type WatchlistFilter = 'all' | 'favorites' | 'gainers' | 'losers';
type SortKey = 'symbol' | 'price' | 'changePercent' | 'volume';
type SortDirection = 'asc' | 'desc';

@Component({
  selector: 'app-watchlist',
  standalone: true,
  imports: [DecimalPipe, PageHeader],
  templateUrl: './watchlist.html',
  styleUrl: './watchlist.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Watchlist {
  private readonly watchlistService = inject(WatchlistService);

  readonly watchlist = signal<WatchlistVm | null>(null);
  readonly query = signal('');
  readonly filter = signal<WatchlistFilter>('all');
  readonly sortKey = signal<SortKey>('symbol');
  readonly sortDirection = signal<SortDirection>('asc');
  readonly selectedItemId = signal<string | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly savingItemId = signal<string | null>(null);

  readonly items = computed(() => this.watchlist()?.items ?? []);
  readonly favorites = computed(() => this.items().filter((item) => item.favorite).length);
  readonly gainers = computed(() => this.items().filter((item) => item.changePercent > 0).length);
  readonly alerts = computed(() => this.items().filter((item) => item.alert).length);

  readonly filteredItems = computed(() => {
    const normalizedQuery = this.query().trim().toLowerCase();
    const activeFilter = this.filter();
    const direction = this.sortDirection() === 'asc' ? 1 : -1;
    const sortKey = this.sortKey();

    return this.items()
      .filter((item) => {
        const matchesQuery = !normalizedQuery
          || item.symbol.toLowerCase().includes(normalizedQuery)
          || item.company.toLowerCase().includes(normalizedQuery)
          || item.sector?.toLowerCase().includes(normalizedQuery);

        return matchesQuery && (activeFilter === 'all'
          || (activeFilter === 'favorites' && item.favorite)
          || (activeFilter === 'gainers' && item.changePercent > 0)
          || (activeFilter === 'losers' && item.changePercent < 0));
      })
      .sort((left, right) => this.compareItems(left, right, sortKey) * direction);
  });

  readonly selectedItem = computed(() => {
    const selectedId = this.selectedItemId();
    return this.items().find((item) => item.id === selectedId) ?? this.items()[0];
  });

  constructor() {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.error.set(null);

    this.watchlistService
      .getWatchlist()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (watchlist) => {
          this.watchlist.set(watchlist);
          this.selectedItemId.set(watchlist.items[0]?.id ?? null);
        },
        error: () => {
          this.watchlist.set(null);
          this.error.set('Live market data is unavailable. Check the ASTRA market-data connection and try again.');
        },
      });
  }

  setQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  setFilter(filter: WatchlistFilter): void {
    this.filter.set(filter);
  }

  setSort(key: SortKey): void {
    if (this.sortKey() === key) {
      this.sortDirection.update((direction) => direction === 'asc' ? 'desc' : 'asc');
      return;
    }

    this.sortKey.set(key);
    this.sortDirection.set(key === 'symbol' ? 'asc' : 'desc');
  }

  toggleFavorite(item: WatchlistItem, event: MouseEvent): void {
    event.stopPropagation();
    this.updateItem(item, { favorite: !item.favorite });
  }

  toggleAlert(item: WatchlistItem, event: MouseEvent): void {
    event.stopPropagation();
    this.updateItem(item, { alert: !item.alert });
  }

  selectItem(itemId: string): void {
    this.selectedItemId.set(itemId);
  }

  isPositive(value: number): boolean {
    return value >= 0;
  }

  sortLabel(key: SortKey): string {
    return this.sortKey() === key
      ? this.sortDirection() === 'asc' ? 'arrow_upward' : 'arrow_downward'
      : 'unfold_more';
  }

  formatVolume(volume: number | null): string {
    if (volume === null) {
      return '—';
    }

    return new Intl.NumberFormat('en-IN', {
      notation: 'compact',
      maximumFractionDigits: 2,
    }).format(volume);
  }

  formatUpdatedAt(value: string | null): string {
    if (!value) {
      return 'Awaiting a market tick';
    }

    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'medium',
    }).format(new Date(value));
  }

  trendPoints(trend?: number[]): string {
    if (!trend || trend.length < 2) {
      return '';
    }

    const minimum = Math.min(...trend);
    const range = Math.max(...trend) - minimum || 1;

    return trend
      .map((point, index) => {
        const x = 8 + (index * 100) / (trend.length - 1);
        const y = 30 - ((point - minimum) / range) * 24;
        return `${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(' ');
  }

  private updateItem(item: WatchlistItem, update: Partial<Pick<WatchlistItem, 'favorite' | 'alert'>>): void {
    this.savingItemId.set(item.id);

    this.watchlistService
      .updateItem(item.id, update)
      .pipe(finalize(() => this.savingItemId.set(null)))
      .subscribe({
        next: (updatedItem) => this.watchlist.update((watchlist) => {
          if (!watchlist) {
            return watchlist;
          }

          return {
            ...watchlist,
            items: watchlist.items.map((existingItem) =>
              existingItem.id === updatedItem.id ? updatedItem : existingItem,
            ),
          };
        }),
        error: () => this.error.set(`ASTRA could not update ${item.symbol}. Please retry.`),
      });
  }

  private compareItems(left: WatchlistItem, right: WatchlistItem, key: SortKey): number {
    if (key === 'symbol') {
      return left.symbol.localeCompare(right.symbol);
    }

    if (key === 'volume') {
      return (left.volume ?? -1) - (right.volume ?? -1);
    }

    return left[key] - right[key];
  }
}
