import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './settings.html',
  styleUrl: './settings.css',
})
export class Settings {

  activeSection = 'general';

  sections = [
    {
      id: 'general',
      icon: 'tune',
      title: 'General',
      description: 'Workspace preferences'
    },
    {
      id: 'intelligence',
      icon: 'auto_awesome',
      title: 'AI & Intelligence',
      description: 'ASTRA intelligence behaviour'
    },
    {
      id: 'trading',
      icon: 'candlestick_chart',
      title: 'Market & Trading',
      description: 'Index F&O configuration'
    },
    {
      id: 'notifications',
      icon: 'notifications',
      title: 'Notifications',
      description: 'Alerts and intelligence updates'
    },
    {
      id: 'security',
      icon: 'shield',
      title: 'Security & Privacy',
      description: 'Access and privacy'
    },
    {
      id: 'system',
      icon: 'dns',
      title: 'System',
      description: 'ASTRA system information'
    }
  ];

  setSection(section: string): void {
    this.activeSection = section;
  }
}