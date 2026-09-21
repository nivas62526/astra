import {
  Injectable,
  inject,
  signal
} from '@angular/core';

import {
  DashboardService
} from './dashboard.service';

import {
  DashboardVm
} from '../../layout/workspace/models/dashboard.model';


@Injectable({
  providedIn: 'root'
})
export class DashboardFacade {

   readonly dashboardService =
    inject(DashboardService);


  readonly dashboard =
    signal<DashboardVm | null>(null);


  readonly loading =
    signal(false);


  readonly error =
    signal<string | null>(null);


  loadDashboard(): void {

    this.loading.set(true);

    this.error.set(null);


    this.dashboardService
      .getDashboard()
      .subscribe({

        next: (data) => {

          this.dashboard.set(data);

          this.loading.set(false);

        },


        error: (error) => {

          console.error(
            'ASTRA Dashboard API Error:',
            error
          );

          this.error.set(
            'Unable to synchronize ASTRA intelligence.'
          );

          this.loading.set(false);

        }

      });

  }

}