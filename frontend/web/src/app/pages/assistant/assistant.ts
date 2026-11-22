import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { JarvisService, JarvisTurnResponse } from '../../core/services/jarvis.service';

export interface ConversationMessage {
  role: 'user' | 'assistant' | 'error';
  content: string;
  timestamp: Date;
  limitations?: string[];
}
// â”€â”€â”€ Browser Speech Recognition types â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
interface SpeechRecognitionEvent extends Event {
  results: SpeechRecognitionResultList;
}
interface SpeechRecognitionError extends Event {
  error: string;
}
interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechRecognitionEvent) => void) | null;
  onerror: ((e: SpeechRecognitionError) => void) | null;
  onend: (() => void) | null;
}
declare const webkitSpeechRecognition: new () => SpeechRecognition;
declare const SpeechRecognition: new () => SpeechRecognition;

@Component({
  selector: 'app-assistant',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './assistant.html',
  styleUrl: './assistant.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Assistant implements OnInit, OnDestroy {
  @ViewChild('chatBody') chatBody?: ElementRef<HTMLElement>;
  @ViewChild('messageInput') messageInputRef?: ElementRef<HTMLInputElement>;

  private readonly jarvisService = inject(JarvisService);
  private readonly cdr = inject(ChangeDetectorRef);

  // â”€â”€â”€ State â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  messages: ConversationMessage[] = [];
  inputText = '';
  conversationUeid: string | undefined = undefined;
  loading = false;
  backendStatus: 'checking' | 'ready' | 'unavailable' = 'checking';
  voiceState: 'idle' | 'listening' | 'recording' | 'transcribing' | 'unavailable' = 'idle';
  voiceAvailable = false;
  speaking = false;
  transcript = '';

  // â”€â”€â”€ Internals â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  private subscription?: Subscription;
  private recognition: SpeechRecognition | null = null;
  private voiceFinalTranscript = '';
  private recorder: MediaRecorder | null = null;
  private recordingStream: MediaStream | null = null;
  private recordingChunks: Blob[] = [];
  private recordingStopTimer: number | null = null;
  private submitRecording = false;
  private recordingStarting = false;
  private synth = typeof window !== 'undefined' ? window.speechSynthesis : null;

  // â”€â”€â”€ Lifecycle â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  ngOnInit(): void {
    this.detectVoiceCapabilities();
    this.checkBackendHealth();
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
    this.stopListening();
    this.stopSpeaking();
  }

  // â”€â”€â”€ Backend health â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  checkBackendHealth(): void {
    this.backendStatus = 'checking';
    this.cdr.markForCheck();
    this.subscription = this.jarvisService.checkHealth().subscribe({
      next: (h) => {
        this.backendStatus = h.status === 'ready' ? 'ready' : 'unavailable';
        this.cdr.markForCheck();
      },
      error: () => {
        this.backendStatus = 'unavailable';
        this.cdr.markForCheck();
      },
    });
  }

  // â”€â”€â”€ Voice capability detection â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  private detectVoiceCapabilities(): void {
    this.voiceAvailable =
      !!this.getSpeechRecognitionConstructor() ||
      (typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia);
  }

  // â”€â”€â”€ Voice input â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  toggleVoice(): void {
    if (!this.voiceAvailable) {
      this.voiceState = 'unavailable';
      this.cdr.markForCheck();
      return;
    }
    if (this.voiceState === 'transcribing') return;
    if (this.voiceState === 'recording') {
      this.stopFallbackRecording(true);
      return;
    }
    if (this.voiceState === 'listening') {
      this.stopListening();
    } else {
      this.startListening();
    }
  }

  private getSpeechRecognitionConstructor(): (new () => SpeechRecognition) | null {
    return typeof SpeechRecognition !== 'undefined'
      ? SpeechRecognition
      : typeof webkitSpeechRecognition !== 'undefined'
        ? webkitSpeechRecognition
        : null;
  }

  private startListening(): void {
    this.stopSpeaking();

    const SpeechRecognitionClass = this.getSpeechRecognitionConstructor();

    if (!SpeechRecognitionClass) {
      void this.startFallbackRecording();
      return;
    }

    this.voiceFinalTranscript = '';
    this.transcript = '';
    this.inputText = '';

    const recognition = new SpeechRecognitionClass();
    this.recognition = recognition;

    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = 'en-IN';

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interimTranscript = '';

      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        const spokenText = result[0].transcript.trim();

        if (result.isFinal && spokenText) {
          this.voiceFinalTranscript += (this.voiceFinalTranscript ? ' ' : '') + spokenText;
        } else if (!result.isFinal) {
          interimTranscript += spokenText + ' ';
        }
      }

      this.transcript = [this.voiceFinalTranscript, interimTranscript.trim()]
        .filter(Boolean)
        .join(' ');

      this.cdr.markForCheck();
    };

    recognition.onerror = (event: SpeechRecognitionError) => {
      console.warn('[ASTRA Voice] Speech recognition error:', event.error);

      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        this.voiceState = 'unavailable';
        this.recognition = null;
      } else {
        this.recognition = null;
        void this.startFallbackRecording();
      }

      this.transcript = '';
      this.voiceFinalTranscript = '';
      this.recognition = null;
      this.cdr.markForCheck();
    };

    recognition.onend = () => {
      if (this.recognition !== recognition) {
        return;
      }

      this.voiceState = 'idle';

      const finalText = this.voiceFinalTranscript.trim();
      this.inputText = finalText;
      this.transcript = '';
      this.voiceFinalTranscript = '';
      this.recognition = null;

      // Submit only finalized speech, never an interim transcript.
      if (finalText) {
        this.sendMessage();
      }

      this.cdr.markForCheck();
    };

    try {
      recognition.start();
      this.voiceState = 'listening';
    } catch (error) {
      console.error('[ASTRA Voice] Could not start recognition:', error);
      this.recognition = null;
      this.voiceFinalTranscript = '';
      void this.startFallbackRecording();
    }

    this.cdr.markForCheck();
  }

  private stopListening(): void {
    const recognition = this.recognition;

    // Invalidate the session before aborting so it cannot submit old text.
    this.recognition = null;
    this.voiceFinalTranscript = '';
    this.transcript = '';

    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;

      try {
        recognition.abort();
      } catch {
        // The recognition session may already have ended.
      }
    }

    this.cancelFallbackRecording();

    if (this.voiceState === 'listening' || this.voiceState === 'recording') {
      this.voiceState = 'idle';
    }

    this.cdr.markForCheck();
  }
  private selectRecordingMimeType(): string | undefined {
    if (typeof MediaRecorder === 'undefined') return undefined;
    return ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg'].find(
      (mimeType) => MediaRecorder.isTypeSupported(mimeType),
    );
  }

  private async startFallbackRecording(): Promise<void> {
    if (this.recordingStarting || this.recorder?.state === 'recording') return;
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.voiceState = 'unavailable';
      this.cdr.markForCheck();
      return;
    }

    this.recordingStarting = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const mimeType = this.selectRecordingMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      this.recordingStream = stream;
      this.recorder = recorder;
      this.recordingChunks = [];
      this.submitRecording = false;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) this.recordingChunks.push(event.data);
      };
      recorder.onstop = () => {
        const shouldSubmit = this.submitRecording;
        const recording = new Blob(this.recordingChunks, {
          type: recorder.mimeType || mimeType || 'audio/webm',
        });
        this.cleanupRecording();
        if (shouldSubmit) void this.transcribeRecording(recording);
      };
      recorder.start(250);
      this.voiceState = 'recording';
      this.transcript = 'Listening… click the microphone again when you finish speaking.';
      this.recordingStopTimer = window.setTimeout(() => this.stopFallbackRecording(true), 15_000);
    } catch {
      this.voiceState = 'unavailable';
      this.transcript = 'Microphone access was blocked. Allow it in your browser and try again.';
    } finally {
      this.recordingStarting = false;
      this.cdr.markForCheck();
    }
  }

  private stopFallbackRecording(submit: boolean): void {
    if (!this.recorder || this.recorder.state === 'inactive') return;
    this.submitRecording = submit;
    this.voiceState = submit ? 'transcribing' : 'idle';
    this.transcript = submit ? 'Transcribing your recording…' : '';
    try {
      this.recorder.stop();
    } catch {
      this.cleanupRecording();
    }
    this.cdr.markForCheck();
  }

  private async transcribeRecording(recording: Blob): Promise<void> {
    if (recording.size === 0) {
      this.voiceState = 'idle';
      this.transcript = 'No audio was captured. Please try again.';
      this.cdr.markForCheck();
      return;
    }

    try {
      const text = await this.jarvisService.transcribeSpeech(recording);
      this.inputText = text;
      this.transcript = text;
      this.voiceState = 'idle';
      this.sendMessage();
    } catch (error) {
      this.voiceState = 'idle';
      this.transcript =
        error instanceof Error ? error.message : 'Could not transcribe that recording.';
    }
    this.cdr.markForCheck();
  }

  private cancelFallbackRecording(): void {
    this.submitRecording = false;
    if (this.recorder?.state === 'recording') {
      try {
        this.recorder.stop();
      } catch {
        this.cleanupRecording();
      }
      return;
    }
    this.cleanupRecording();
  }

  private cleanupRecording(): void {
    if (this.recordingStopTimer !== null) clearTimeout(this.recordingStopTimer);
    this.recordingStopTimer = null;
    this.recordingStream?.getTracks().forEach((track) => track.stop());
    this.recordingStream = null;
    this.recorder = null;
    this.recordingChunks = [];
    this.submitRecording = false;
  }

  private currentAudio: HTMLAudioElement | null = null;

  private speak(text: string): void {
    this.stopSpeaking();
    // Try Fish Audio TTS from backend first.
    this.fetchFishAudioTts(text).then((audioUrl) => {
      if (audioUrl) {
        this.playAudioUrl(audioUrl, text);
      } else {
        // Fallback: browser SpeechSynthesis.
        this.speakWithBrowser(text);
      }
    });
  }

  private async fetchFishAudioTts(text: string): Promise<string | null> {
    return (await this.jarvisService.fetchSpeechAudio(text)).url;
  }

  private playAudioUrl(url: string, fallbackText: string): void {
    const audio = new Audio(url);
    this.currentAudio = audio;
    audio.onplay = () => {
      this.speaking = true;
      this.cdr.markForCheck();
    };
    audio.onended = () => {
      this.speaking = false;
      this.currentAudio = null;
      URL.revokeObjectURL(url);
      this.cdr.markForCheck();
    };
    audio.onerror = () => {
      this.currentAudio = null;
      URL.revokeObjectURL(url);
      // Fallback to browser TTS on audio playback error.
      this.speakWithBrowser(fallbackText);
    };
    audio.play().catch(() => {
      this.currentAudio = null;
      URL.revokeObjectURL(url);
      this.speakWithBrowser(fallbackText);
    });
  }

  private speakWithBrowser(text: string): void {
    if (!this.synth) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-IN';
    utterance.rate = 0.9;
    utterance.onstart = () => {
      this.speaking = true;
      this.cdr.markForCheck();
    };
    utterance.onend = () => {
      this.speaking = false;
      this.cdr.markForCheck();
    };
    utterance.onerror = () => {
      this.speaking = false;
      this.cdr.markForCheck();
    };
    this.synth.speak(utterance);
  }

  stopSpeaking(): void {
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
      this.currentAudio = null;
    }
    if (this.synth?.speaking) {
      this.synth.cancel();
    }
    this.speaking = false;
    this.cdr.markForCheck();
  }

  // â”€â”€â”€ Message submission â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  sendMessage(): void {
    const message = this.inputText.trim();
    if (!message || this.loading) return;

    this.inputText = '';
    this.loading = true;
    this.stopSpeaking();

    const userMsg: ConversationMessage = {
      role: 'user',
      content: message,
      timestamp: new Date(),
    };
    this.messages = [...this.messages, userMsg];
    this.cdr.markForCheck();
    this.scrollToBottom();

    this.subscription = this.jarvisService
      .submitTurn({ message, conversationUeid: this.conversationUeid })
      .subscribe({
        next: (response: JarvisTurnResponse) => {
          this.conversationUeid = response.conversationUeid;
          this.loading = false;

          if (response.assistant.status === 'COMPLETED' && response.assistant.message?.content) {
            const reply = response.assistant.message.content;
            const assistantMsg: ConversationMessage = {
              role: 'assistant',
              content: reply,
              timestamp: new Date(),
            };
            this.messages = [...this.messages, assistantMsg];
            this.speak(reply);
          } else {
            const limitations = response.limitations;
            const errorMsg: ConversationMessage = {
              role: 'error',
              content:
                limitations.length > 0
                  ? limitations[0]
                  : 'ASTRA received your message but no response provider is available.',
              timestamp: new Date(),
              limitations,
            };
            this.messages = [...this.messages, errorMsg];
          }
          this.cdr.markForCheck();
          this.scrollToBottom();
        },
        error: (err: Error) => {
          this.loading = false;
          const errorMsg: ConversationMessage = {
            role: 'error',
            content: err.message ?? 'Could not reach the ASTRA backend.',
            timestamp: new Date(),
          };
          this.messages = [...this.messages, errorMsg];
          this.cdr.markForCheck();
          this.scrollToBottom();
        },
      });
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendMessage();
    }
  }

  startNewConversation(): void {
    this.conversationUeid = undefined;
    this.messages = [];
    this.inputText = '';
    this.stopSpeaking();
    this.stopListening();
    this.cdr.markForCheck();
  }

  // â”€â”€â”€ Template helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  get isListening(): boolean {
    return this.voiceState === 'listening' || this.voiceState === 'recording';
  }

  get backendStatusLabel(): string {
    if (this.backendStatus === 'checking') return 'Checkingâ€¦';
    if (this.backendStatus === 'ready') return 'Ready';
    return 'Unavailable';
  }

  get activeTranscript(): string {
    return this.transcript;
  }

  // â”€â”€â”€ Suggestion prompts â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  useSuggestion(prompt: string): void {
    this.inputText = prompt;
    this.sendMessage();
  }

  private scrollToBottom(): void {
    requestAnimationFrame(() => {
      if (this.chatBody?.nativeElement) {
        this.chatBody.nativeElement.scrollTop = this.chatBody.nativeElement.scrollHeight;
      }
    });
  }
}
