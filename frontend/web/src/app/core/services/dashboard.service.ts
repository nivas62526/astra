import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { DashboardVm } from '../../layout/workspace/models/dashboard.model';

@Injectable({
  providedIn: 'root'
})
export class DashboardService {

  private readonly http = inject(HttpClient);

  private readonly endpoint = '/api/dashboard';

  getDashboard(): Observable<DashboardVm> {
    return this.http.get<DashboardVm>(this.endpoint);
  }
}