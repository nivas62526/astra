import {
  Component,
  OnInit,
  inject
} from '@angular/core';

import { DashboardHero } from './components/dashboard-hero/dashboard-hero';

import { DashboardFacade } from '../../core/services/dashboard.facade';

@Component({
  selector: 'app-workspace',
  standalone: true,
  imports: [
    DashboardHero
  ],
  templateUrl: './workspace.html',
  styleUrl: './workspace.css'
})
export class Workspace implements OnInit {

  readonly dashboardFacade =
    inject(DashboardFacade);

  readonly dashboard =
    this.dashboardFacade.dashboard;

  readonly loading =
    this.dashboardFacade.loading;

  readonly error =
    this.dashboardFacade.error;

  ngOnInit(): void {
    this.dashboardFacade.loadDashboard();
  }
}