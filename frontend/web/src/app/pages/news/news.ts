import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

import { PageHeader } from '../../shared/components/page-header/page-header';

type NewsScope = 'all' | 'market' | 'company' | 'macro' | 'filings';

@Component({
  selector: 'app-news',
  standalone: true,
  imports: [PageHeader],
  templateUrl: './news.html',
  styleUrl: './news.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class News {
  readonly activeScope = signal<NewsScope>('all');
  readonly query = signal('');
  readonly notice = signal('No news provider is connected yet.');

  setScope(scope: NewsScope): void {
    this.activeScope.set(scope);
  }

  setQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  openSourceConfiguration(): void {
    this.notice.set('Source configuration will be available when the ASTRA backend is connected.');
  }
}
