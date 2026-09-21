import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import {
  UpdateWatchlistItemRequest,
  WatchlistItem,
  WatchlistVm,
} from '../models/watchlist.model';

@Injectable({ providedIn: 'root' })
export class WatchlistService {
  private readonly http = inject(HttpClient);

  getWatchlist(): Observable<WatchlistVm> {
    return this.http.get<WatchlistVm>('/api/watchlist');
  }

  updateItem(
    itemId: string,
    update: UpdateWatchlistItemRequest,
  ): Observable<WatchlistItem> {
    return this.http.patch<WatchlistItem>(
      `/api/watchlist/items/${encodeURIComponent(itemId)}`,
      update,
    );
  }
}
