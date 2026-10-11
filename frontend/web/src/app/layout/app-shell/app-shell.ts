import { Component, inject } from '@angular/core';
import { Router, RouterOutlet, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs';

import { Sidebar } from '../sidebar/sidebar';
import { Topbar } from '../topbar/topbar';
import { AiPanel } from '../ai-panel/ai-panel';
import { Statusbar } from '../statusbar/statusbar';

@Component({
  selector: 'app-app-shell',
  standalone: true,
  imports: [
    RouterOutlet,
    Sidebar,
    Topbar,
    AiPanel,
    Statusbar
  ],
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.css'
})
export class AppShell {
  private router = inject(Router);
  isAstraRoute = false;

  constructor() {
    this.checkRoute(this.router.url);
    this.router.events
      .pipe(filter(e => e instanceof NavigationEnd))
      .subscribe((e: any) => {
        this.checkRoute(e.urlAfterRedirects || e.url);
      });
  }

  private checkRoute(url: string): void {
    const cleanUrl = url.split('?')[0].split('#')[0];
    this.isAstraRoute = cleanUrl === '/astra' || cleanUrl === '/' || cleanUrl === '';
  }
}
