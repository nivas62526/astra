import { Component, signal } from '@angular/core';

@Component({
  selector: 'app-ai-panel',
  standalone: true,
  imports: [],
  templateUrl: './ai-panel.html',
  styleUrl: './ai-panel.css'
})
export class AiPanel {

  readonly prompt = signal('');

  readonly menuOpen = signal(false);

  toggleMenu(): void {
    this.menuOpen.update(value => !value);
  }

  onPromptInput(event: Event): void {

    const input = event.target as HTMLInputElement;

    this.prompt.set(input.value);
  }

  selectPrompt(value: string): void {
    this.prompt.set(value);
  }

  submitPrompt(): void {

    const value = this.prompt().trim();

    if (!value) {
      return;
    }

    /*
     * Backend integration point.
     *
     * The prompt will eventually be sent through
     * the ASTRA AI / orchestration layer.
     *
     * No fake response is generated here.
     */

    console.log('ASTRA command:', value);
  }
}
