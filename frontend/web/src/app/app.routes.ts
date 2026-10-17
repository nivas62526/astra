import { Routes } from '@angular/router';

import { Dashboard } from './pages/dashboard/dashboard';
import { Market } from './pages/market/market';
import { Portfolio } from './pages/portfolio/portfolio';
import { Research } from './pages/research/research';
import { Assistant } from './pages/assistant/assistant';
import { Settings } from './pages/settings/settings';
import { Watchlist } from './pages/watchlist/watchlist';
import { News } from './pages/news/news';
import { Calendar } from './pages/calendar/calendar';

export const routes: Routes = [

  // ASTRA Intelligence Layer is the default entry screen
  { path: '', redirectTo: 'astra', pathMatch: 'full' },

  { path: 'dashboard', component: Dashboard },
  { path: 'market', component: Market },
  { path: 'portfolio', component: Portfolio },
  { path: 'research', component: Research },
  { path: 'assistant', component: Assistant },
  { path: 'watchlist', component: Watchlist },
  { path: 'news', component: News },
  { path: 'calendar', component: Calendar },
  { path: 'settings', component: Settings },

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