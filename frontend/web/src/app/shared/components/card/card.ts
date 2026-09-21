import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

@Component({
  selector: 'app-card',
  standalone: true,
  templateUrl: './card.html',
  styleUrl: './card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Card {
  @Input() title = '';
  @Input() subtitle = '';
  @Input() icon = '';
  @Input() variant: 'default' | 'glass' | 'accent' | 'success' | 'warning' | 'danger' = 'default';
  @Input() padding: 'sm' | 'md' | 'lg' = 'md';
  @Input() hover = true;
  @Input() clickable = false;
}