import { Component, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';

interface JarvisMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

@Component({
  selector: 'app-ai-panel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './ai-panel.html',
  styleUrl: './ai-panel.css'
})
export class AiPanel {
  private readonly http = inject(HttpClient);

  readonly prompt = signal('');
  readonly menuOpen = signal(false);
  readonly sending = signal(false);
  readonly messages = signal<JarvisMessage[]>([]);
  readonly lastError = signal<string | null>(null);

  /** Conversation continuity — persisted per session in memory. */
  private conversationUeid: string | null = null;

  toggleMenu(): void {
    this.menuOpen.update(v => !v);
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
    if (!value || this.sending()) return;

    // Add user message to history immediately
    this.messages.update(msgs => [
      ...msgs,
      { role: 'user', content: value, timestamp: new Date() },
    ]);
    this.prompt.set('');
    this.sending.set(true);
    this.lastError.set(null);

    this.http
      .post<{
        success: boolean;
        data: {
          conversationUeid: string;
          assistant: { status: string; message?: { content?: string } };
          limitations?: string[];
        };
      }>('/api/v1/jarvis/turns', {
        message: value,
        conversationUeid: this.conversationUeid ?? undefined,
        client: 'WEB',
      })
      .subscribe({
        next: response => {
          this.sending.set(false);
          if (!response.success) {
            this.lastError.set('ASTRA returned an unexpected response.');
            return;
          }
          this.conversationUeid = response.data.conversationUeid;
          const content = response.data.assistant.message?.content;
          const limitations = response.data.limitations ?? [];

          if (content) {
            this.messages.update(msgs => [
              ...msgs,
              { role: 'assistant', content, timestamp: new Date() },
            ]);
          } else {
            const hint = limitations.length > 0
              ? limitations[0]
              : 'JARVIS received your message but no response provider is configured.';
            this.lastError.set(hint);
          }
        },
        error: () => {
          this.sending.set(false);
          this.lastError.set(
            'Could not reach the ASTRA backend. Verify the backend is running at the expected address.',
          );
        },
      });
  }

  clearHistory(): void {
    this.messages.set([]);
    this.conversationUeid = null;
    this.lastError.set(null);
    this.menuOpen.set(false);
  }
}
