import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

@Component({
  selector: 'app-stat-card',
  standalone: true,
  templateUrl: './stat-card.html',
  styleUrl: './stat-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatCard {
  @Input() label = '';
  @Input() value = '';
  @Input() change = '';
  @Input() changeLabel = '';
  @Input() icon = '';
  @Input() trend: 'up' | 'down' | 'neutral' = 'neutral';
  @Input() variant: 'default' | 'success' | 'danger' | 'primary' = 'default';
  @Input() loading = false;
}