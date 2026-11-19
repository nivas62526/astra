import { Routes } from '@angular/router';

export const routes: Routes = [

  // ASTRA Intelligence Layer is the default entry screen
  { path: '', redirectTo: 'astra', pathMatch: 'full' },

  {
    path: 'dashboard',
    loadComponent: () =>
      import('./pages/dashboard/dashboard').then(m => m.Dashboard),
  },
  {
    path: 'market',
    loadComponent: () => import('./pages/market/market').then(m => m.Market),
  },
  {
    path: 'portfolio',
    loadComponent: () =>
      import('./pages/portfolio/portfolio').then(m => m.Portfolio),
  },
  {
    path: 'research',
    loadComponent: () =>
      import('./pages/research/research').then(m => m.Research),
  },
  {
    path: 'assistant',
    loadComponent: () =>
      import('./pages/assistant/assistant').then(m => m.Assistant),
  },
  {
    path: 'watchlist',
    loadComponent: () =>
      import('./pages/watchlist/watchlist').then(m => m.Watchlist),
  },
  {
    path: 'news',
    loadComponent: () => import('./pages/news/news').then(m => m.News),
  },
  {
    path: 'calendar',
    loadComponent: () =>
      import('./pages/calendar/calendar').then(m => m.Calendar),
  },
  {
    path: 'settings',
    loadComponent: () =>
      import('./pages/settings/settings').then(m => m.Settings),
  },

  {
    path: 'automation',
    loadComponent: () =>
      import('./pages/automation/automation').then(m => m.AutomationPage),
  },

  {
    path: 'astra',
    loadComponent: () =>
      import('./features/astra-core/astra.component')
        .then(m => m.AstraComponent)
  },

  { path: '**', redirectTo: 'astra' }

];
