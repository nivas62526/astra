import { Component } from '@angular/core';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class Dashboard {

  refresh(): void {
    /*
     * Backend integration will be connected here.
     *
     * The dashboard intentionally does not generate
     * fake market values or fake intelligence.
     */
    console.log('ASTRA dashboard refresh requested');
  }

}
