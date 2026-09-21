import { Component, Input } from '@angular/core';

import {
  DashboardVm
} from '../../models/dashboard.model';

@Component({
  selector: 'app-dashboard-hero',
  standalone: true,
  imports: [],
  templateUrl: './dashboard-hero.html',
  styleUrl: './dashboard-hero.css'
})
export class DashboardHero {

  @Input({ required: true })
  dashboard!: DashboardVm;

  formatAiStatus(
    status: DashboardVm['ai']['status']
  ): string {

    switch (status) {

      case 'ready':
        return 'Ready';

      case 'processing':
        return 'Processing';

      case 'degraded':
        return 'Degraded';

      case 'offline':
        return 'Offline';

      default:
        return 'Unknown';
    }
  }

  formatSystemStatus(
    status: DashboardVm['system']['backendStatus']
  ): string {

    switch (status) {

      case 'online':
        return 'Online';

      case 'degraded':
        return 'Degraded';

      case 'offline':
        return 'Offline';

      default:
        return 'Unknown';
    }
  }

  formatMarketStatus(
    status: DashboardVm['market']['marketStatus']
  ): string {

    switch (status) {

      case 'open':
        return 'Open';

      case 'closed':
        return 'Closed';

      case 'pre_open':
        return 'Pre-open';

      case 'post_market':
        return 'Post-market';

      default:
        return 'Unknown';
    }
  }

  formatSentiment(
    sentiment: DashboardVm['market']['sentiment']
  ): string {

    switch (sentiment) {

      case 'bullish':
        return 'Bullish';

      case 'bearish':
        return 'Bearish';

      case 'neutral':
        return 'Neutral';

      case 'mixed':
        return 'Mixed';

      default:
        return 'Awaiting intelligence';
    }
  }

  formatSyncTime(
    timestamp: string | null
  ): string {

    if (!timestamp) {
      return 'Awaiting synchronization';
    }

    const date = new Date(timestamp);

    if (Number.isNaN(date.getTime())) {
      return 'Unavailable';
    }

    return new Intl.DateTimeFormat(
      undefined,
      {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      }
    ).format(date);
  }
}