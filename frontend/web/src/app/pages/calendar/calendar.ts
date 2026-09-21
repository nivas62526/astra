import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

import { PageHeader } from '../../shared/components/page-header/page-header';

type CalendarScope = 'today' | 'week' | 'earnings' | 'macro' | 'corporate';

@Component({
  selector: 'app-calendar',
  standalone: true,
  imports: [PageHeader],
  templateUrl: './calendar.html',
  styleUrl: './calendar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Calendar {
  readonly activeScope = signal<CalendarScope>('today');
  readonly notice = signal('No calendar provider is connected yet.');

  setScope(scope: CalendarScope): void {
    this.activeScope.set(scope);
  }

  openConfiguration(): void {
    this.notice.set('Calendar sources and alert rules will be configured through the ASTRA backend.');
  }
}
