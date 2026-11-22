import {
  Component,
  ElementRef,
  OnInit,
  AfterViewInit,
  OnDestroy,
  ViewChild,
  NgZone,
  ChangeDetectorRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AstraAgent, JarvisService } from '../../core/services/jarvis.service';
import {
  AutomationActionType,
  AutomationService,
} from '../../core/services/automation.service';

interface GesturePoint {
  x: number;
  y: number;
  area: number;
  bw: number;
  bh: number;
  fill: number;
  t: number;
}

type VisionVoiceAction = 'camera-on' | 'camera-off' | 'gestures-on' | 'gestures-off';

interface VoiceAutomationCommand {
  actionType: AutomationActionType;
  summary: string;
  parameters?: Record<string, unknown>;
}

@Component({
  selector: 'app-astra',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './astra.component.html',
  styleUrl: './astra.component.scss',
})
export class AstraComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('halo', { static: true }) haloRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('bgImg', { static: true }) bgImgRef!: ElementRef<HTMLImageElement>;
  @ViewChild('camVideo', { static: false }) camVideoRef?: ElementRef<HTMLVideoElement>;
  @ViewChild('camOverlay', { static: false }) camOverlayRef?: ElementRef<HTMLCanvasElement>;

  // ---- template-bound state ----
  clockText = '--:--:--';
  brandListening = false;
  brandSpeaking = false;
  brandGesture = false;
  currentModeText = 'ONLINE';
  transcriptWho = '';
  transcriptBody = '';
  showTranscript = false;
  gestureTagText = '';
  showGestureTagFlag = false;
  gestureScanEnabled = false;
  needClickToStart = false;
  voiceMuted = false;
  showNavMenu = false;
  bgFilter = 'saturate(1.05) brightness(0.92)';

  private hctx!: CanvasRenderingContext2D;
  private W = 0;
  private H = 0;
  private DPR = Math.min(window.devicePixelRatio || 1, 2);

  private engine = {
    mode: 'idle' as 'idle' | 'listening' | 'speaking' | 'gesture',
    energy: 0,
    targetEnergy: 0,
    hue: 40,
    targetHue: 40,
    ringSpeed: 0.15,
    pulses: [] as { born: number; color: string }[],
    audioData: new Array(32).fill(0),
  };

  private particles: { x: number; y: number; vx: number; vy: number; r: number; alpha: number }[] =
    [];
  private t0 = performance.now();
  private rafId: number | null = null;
  private transcriptTimer: any = null;
  private gestureTagTimer: any = null;
  private clockInterval: any = null;

  private recognition: any = null;
  private recognizing = false;
  private recognitionRestartTimer: number | null = null;
  private autoListenTimer: number | null = null;
  private readonly voiceMutedStorageKey = 'astra.voice.muted';

  private camStream: MediaStream | null = null;
  private camRAF: number | null = null;
  private readonly SAMPLE_W = 96;
  private readonly SAMPLE_H = 72;
  private sampleCanvas = document.createElement('canvas');
  private sctx!: CanvasRenderingContext2D;

  public gestureState = {
    history: [] as GesturePoint[],
    lastGesture: null as string | null,
    lastGestureAt: 0,
    present: false,
  };
  public handPos = {
    targetX: 0,
    targetY: 0,
    currentX: 0,
    currentY: 0,
    present: false,
  };

  // ---- named assistants / TTS state ----
  private readonly conversationUeids: Record<AstraAgent, string | null> = {
    JARVIS: null,
    FRIDAY: null,
  };
  private activeAgent: AstraAgent = 'JARVIS';
  private currentAudio: HTMLAudioElement | null = null;
  private speakingWatchdog: number | null = null;
  private speakGeneration = 0;
  private respondingToJarvis = false;
  private processingVisionCommand = false;
  private audioCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private micStreamRequest: Promise<MediaStream> | null = null;
  private micMeterRaf: number | null = null;
  private fallbackRecorder: MediaRecorder | null = null;
  private fallbackChunks: Blob[] = [];
  private fallbackStopTimer: number | null = null;
  private submitFallbackRecording = false;
  private fallbackStarting = false;
  private pendingVoiceTask: { ueid: string; summary: string; agent: AstraAgent } | null = null;

  // ---- Internal diagnostics (never rendered or persisted) ----
  debugMic = 'NOT STARTED';
  debugStt = 'INIT';
  debugLastHeard = '';
  debugJarvis = 'IDLE';
  debugTts = 'IDLE';
  debugLog = '';
  debugMicLevel = '---';

  private appendDebug(msg: string): void {
    const ts = new Date().toLocaleTimeString();
    this.debugLog = `[${ts}] ${msg}\n` + (this.debugLog || '').substring(0, 500);
    // Keep diagnostics opt-in so voice transcripts and provider responses are
    // not written to the browser console during normal use.
    if (window.localStorage.getItem('astra.debug') === 'true') {
      console.debug(`[ASTRA] ${msg}`);
    }
  }

  private project3D(
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
  ): { px: number; py: number; pz: number } {
    const cX = Math.cos(rx),
      sX = Math.sin(rx);
    const y1 = y * cX - z * sX;
    const z1 = y * sX + z * cX;

    const cY = Math.cos(ry),
      sY = Math.sin(ry);
    const x2 = x * cY + z1 * sY;
    const z2 = -x * sY + z1 * cY;

    const cZ = Math.cos(rz),
      sZ = Math.sin(rz);
    const x3 = x2 * cZ - y1 * sZ;
    const y3 = x2 * sZ + y1 * cZ;

    const fov = 750;
    const scale = fov / Math.max(100, fov - z2);
    return { px: x3 * scale, py: y3 * scale, pz: z2 };
  }

  constructor(
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
    private router: Router,
    private jarvisService: JarvisService,
    private automationService: AutomationService,
  ) {}

  ngOnInit(): void {
    try {
      this.voiceMuted = window.localStorage.getItem(this.voiceMutedStorageKey) === 'true';
    } catch {
      this.voiceMuted = false;
    }
    if (this.voiceMuted) {
      this.currentModeText = 'MIC OFF';
    }
    this.tickClock();
    this.clockInterval = setInterval(() => {
      this.tickClock();
      this.cdr.detectChanges();
    }, 1000);
  }

  ngAfterViewInit(): void {
    this.resize();
    window.addEventListener('resize', this.onResize);

    this.sampleCanvas.width = this.SAMPLE_W;
    this.sampleCanvas.height = this.SAMPLE_H;
    this.sctx = this.sampleCanvas.getContext('2d', {
      willReadFrequently: true,
    } as any) as CanvasRenderingContext2D;

    this.initParticles();

    this.zone.runOutsideAngular(() => {
      this.rafId = requestAnimationFrame(this.frame);
    });

    this.debugMic = this.voiceMuted ? 'MUTED' : 'STARTING';
    this.debugStt = this.getSpeechRecognitionConstructor() ? 'READY' : 'RECORDING FALLBACK READY';
    this.appendDebug(
      this.getSpeechRecognitionConstructor()
        ? 'Hands-free listening is enabled. Speak at any time; no click is needed between turns.'
        : 'Browser speech recognition is unavailable. Click the ASTRA surface to record for secure server transcription.',
    );

    // Start listening as soon as the page is ready. If the browser has not yet
    // granted microphone permission, this surfaces the one-time permission
    // prompt instead of waiting for a core tap on every turn.
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    if (!this.voiceMuted) {
      if (this.getSpeechRecognitionConstructor()) {
        this.autoListenTimer = window.setTimeout(() => this.resumeListening(), 500);
      } else {
        this.currentModeText = 'TAP TO RECORD';
      }
    }

    // Auto-resume AudioContext on first user interaction anywhere
    const unlockAudio = () => {
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().then(() => {
          this.appendDebug('AudioContext auto-unlocked by user interaction ✅');
        });
      }
    };
    window.addEventListener('click', unlockAudio, { once: false });
    window.addEventListener('keydown', unlockAudio, { once: false });
  }

  ngOnDestroy(): void {
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    if (this.autoListenTimer !== null) clearTimeout(this.autoListenTimer);
    if (this.recognitionRestartTimer !== null) clearTimeout(this.recognitionRestartTimer);
    if (this.rafId) cancelAnimationFrame(this.rafId);
    if (this.clockInterval) clearInterval(this.clockInterval);
    clearTimeout(this.transcriptTimer);
    clearTimeout(this.gestureTagTimer);
    this.disableMic();
    this.stopVolumeMeter();
    this.disableCamera();
    this.stopSpeaking();
  }

  toggleNavMenu(): void {
    this.showNavMenu = !this.showNavMenu;
    this.cdr.detectChanges();
  }

  onUserClick(): void {
    // Resume suspended AudioContext (Chrome requires user gesture)
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().then(() => {
        this.appendDebug('AudioContext resumed on click ✅');
      });
    }
    if (this.needClickToStart) {
      this.needClickToStart = false;
      this.cdr.detectChanges();
    }
    if (this.respondingToJarvis) {
      this.appendDebug(
        'Still waiting on the JARVIS backend. The next voice turn starts when that reply arrives.',
      );
      return;
    }
    if (this.engine.mode === 'speaking') {
      this.stopSpeaking();
      this.setMode('idle');
      this.appendDebug('Interrupted the current reply and opened the microphone.');
    }
    if (this.voiceMuted) {
      this.setMode('idle');
      this.currentModeText = 'MIC OFF';
      this.appendDebug('Microphone is muted. Click the status badge to resume hands-free listening.');
      return;
    }
    if (this.isFallbackRecording()) {
      this.stopFallbackRecording(true);
      return;
    }
    if (!this.recognizing) {
      // SpeechRecognition can resume without another gesture once permission
      // has been granted. The recording fallback still needs an explicit click.
      if (this.getSpeechRecognitionConstructor()) {
        this.resumeListening();
      } else {
        this.enableMic();
      }
    }
    void this.attachVolumeMeter();
  }

  /**
   * Turn continuous listening on or off. The preference survives reloads so a
   * muted microphone stays muted, while the default is hands-free listening.
   */
  toggleVoiceMute(): void {
    this.voiceMuted = !this.voiceMuted;
    try {
      window.localStorage.setItem(this.voiceMutedStorageKey, String(this.voiceMuted));
    } catch {
      // The in-memory preference still applies when storage is unavailable.
    }

    if (this.voiceMuted) {
      this.disableMic();
      this.currentModeText = 'MIC OFF';
      this.showTranscriptMsg(
        'ASTRA',
        'Hands-free listening is off. Click the status badge to turn it back on.',
        false,
      );
    } else {
      this.needClickToStart = false;
      this.showTranscriptMsg('ASTRA', 'Hands-free listening is on. Just speak.', false);
      // Resume after the current reply instead of opening the mic into TTS.
      if (this.engine.mode !== 'speaking') this.enableMic();
    }
    this.cdr.detectChanges();
  }

  private onVisibilityChange = (): void => {
    if (document.visibilityState === 'visible') this.resumeListening();
  };

  /**
   * Keep the microphone armed between turns. Called after a reply finishes and
   * when the page becomes visible again; never while ASTRA is thinking/speaking.
   */
  private resumeListening(): void {
    if (this.voiceMuted) return;
    if (this.respondingToJarvis) return;
    if (this.engine.mode === 'speaking') return;
    if (this.recognizing || this.isFallbackRecording()) return;
    if (document.visibilityState === 'hidden') return;
    if (!this.getSpeechRecognitionConstructor()) return;
    this.enableMic();
  }

  get cameraActive(): boolean {
    return this.camStream !== null;
  }

  async toggleCamera(): Promise<void> {
    if (this.camStream) {
      this.disableCamera();
      this.appendDebug('Camera stopped.');
    } else if (await this.enableCamera()) {
      this.appendDebug('Camera started. Gesture scanning remains off until explicitly enabled.');
    }
    this.cdr.detectChanges();
  }

  async toggleGestureScan(): Promise<void> {
    if (this.gestureScanEnabled) {
      this.gestureScanEnabled = false;
      this.resetGestureTracking();
      this.appendDebug('Gesture scanning paused.');
    } else if (!this.camStream) {
      this.appendDebug('Start the camera preview before enabling gesture scanning.');
    } else {
      this.gestureScanEnabled = true;
      this.appendDebug(
        'Gesture scanning enabled in visual-only mode. Voice always takes priority.',
      );
    }
    this.cdr.detectChanges();
  }

  private onResize = () => this.resize();

  private resize(): void {
    const canvas = this.haloRef.nativeElement;
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    canvas.width = this.W * this.DPR;
    canvas.height = this.H * this.DPR;
    canvas.style.width = this.W + 'px';
    canvas.style.height = this.H + 'px';
    this.hctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    this.hctx.setTransform(this.DPR, 0, 0, this.DPR, 0, 0);
  }

  private initParticles(): void {
    this.particles = [];
    for (let i = 0; i < 40; i++) {
      this.particles.push({
        x: Math.random() * (this.W || 800),
        y: Math.random() * (this.H || 600),
        vx: (Math.random() - 0.5) * 0.4,
        vy: -0.3 - Math.random() * 0.5,
        r: 1 + Math.random() * 2,
        alpha: 0.2 + Math.random() * 0.5,
      });
    }
  }

  // ===================== Ambient JARVIS Halo & Core Waveform Animation =====================
  private frame = (now: number) => {
    const dt = Math.min(0.05, (now - this.t0) / 1000);
    this.t0 = now;
    const e = this.engine;

    e.energy += (e.targetEnergy - e.energy) * Math.min(1, dt * 5);
    e.hue += (e.targetHue - e.hue) * Math.min(1, dt * 4);

    this.hctx.clearRect(0, 0, this.W, this.H);
    const cx = this.W * 0.5,
      cy = this.H * 0.5;
    const baseR = Math.min(this.W, this.H) * 0.17;
    const breathe = 0.5 + 0.5 * Math.sin(now / 1100);

    // Dynamic background image breathing & hand parallax transformation
    const lerpSpeed = Math.min(1, dt * 7);
    this.handPos.currentX += (this.handPos.targetX - this.handPos.currentX) * lerpSpeed;
    this.handPos.currentY += (this.handPos.targetY - this.handPos.currentY) * lerpSpeed;

    const scale = 1.02 + e.energy * 0.04 + breathe * 0.008;
    const transX = (this.handPos.currentX * 18).toFixed(1);
    const transY = (this.handPos.currentY * 18).toFixed(1);
    // Update the background directly. Routing a per-frame transform through an
    // Angular binding triggered dev-mode change-detection errors and forced a
    // change-detection pass on every animation frame.
    const bg = this.bgImgRef?.nativeElement;
    if (bg) {
      bg.style.transform = `scale(${scale.toFixed(3)}) translate(${transX}px, ${transY}px)`;
    }

    // Determine JARVIS core color
    let col = '95,208,255'; // Cyan (Listening / Idle)
    if (e.mode === 'speaking') {
      col = '255,210,122'; // Solar Gold (Speaking)
    } else if (e.mode === 'gesture') {
      col = '0,255,204'; // Emerald (Gesture Recognized)
    }

    // 1. Central Core Radial Energy Glow
    const glowR = baseR * (1.2 + e.energy * 0.8 + breathe * 0.08);
    const g = this.hctx.createRadialGradient(cx, cy, 0, cx, cy, glowR);
    g.addColorStop(0, `rgba(${col},${0.4 + e.energy * 0.35})`);
    g.addColorStop(0.4, `rgba(${col},${0.15 + e.energy * 0.2})`);
    g.addColorStop(1, `rgba(${col},0)`);
    this.hctx.fillStyle = g;
    this.hctx.beginPath();
    this.hctx.arc(cx, cy, glowR, 0, Math.PI * 2);
    this.hctx.fill();

    // 5. Floating Ambient Particles
    for (const pt of this.particles) {
      pt.y += pt.vy;
      pt.x += pt.vx;
      if (pt.y < 0) {
        pt.y = this.H;
        pt.x = Math.random() * this.W;
      }

      this.hctx.beginPath();
      this.hctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      this.hctx.fillStyle = `rgba(${col},${pt.alpha * (0.3 + e.energy * 0.7)})`;
      this.hctx.fill();
    }

    this.rafId = requestAnimationFrame(this.frame);
  };

  private addPulse(): void {
    let pulseCol = '95,208,255';
    if (this.engine.mode === 'speaking') pulseCol = '255,210,122';
    if (this.engine.mode === 'gesture') pulseCol = '0,255,204';

    this.engine.pulses.push({
      born: performance.now(),
      color: pulseCol,
    });
    if (this.engine.pulses.length > 6) this.engine.pulses.shift();
  }

  private setMode(mode: 'idle' | 'listening' | 'speaking' | 'gesture'): void {
    this.engine.mode = mode;
    this.brandListening = mode === 'listening';
    this.brandSpeaking = mode === 'speaking';
    this.brandGesture = mode === 'gesture';
    this.currentModeText = mode.toUpperCase();

    if (mode === 'listening') {
      this.engine.targetHue = 200;
      this.engine.targetEnergy = 0.45;
      this.bgFilter = 'saturate(1.2) brightness(1.02) hue-rotate(-6deg)';
    } else if (mode === 'speaking') {
      this.engine.targetHue = 40;
      this.engine.targetEnergy = 0.7;
      this.bgFilter = 'saturate(1.25) brightness(1.08)';
    } else if (mode === 'gesture') {
      this.engine.targetHue = 160;
      this.engine.targetEnergy = 0.65;
      this.bgFilter = 'saturate(1.3) brightness(1.05) hue-rotate(30deg)';
    } else {
      this.engine.targetHue = 200;
      this.engine.targetEnergy = 0.1;
      this.bgFilter = 'saturate(1.05) brightness(0.92)';
    }
    this.cdr.detectChanges();
  }

  private tickClock(): void {
    const d = new Date();
    this.clockText = d.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  private showTranscriptMsg(who: string, text: string, hold = true): void {
    this.transcriptWho = who;
    this.transcriptBody = text;
    this.showTranscript = true;
    this.cdr.detectChanges();

    clearTimeout(this.transcriptTimer);
    if (hold) {
      this.transcriptTimer = setTimeout(() => {
        this.showTranscript = false;
        this.cdr.detectChanges();
      }, 4500);
    }
  }

  private showGestureTag(text: string): void {
    this.gestureTagText = text;
    this.showGestureTagFlag = true;
    if (!this.isVoicePriorityActive()) {
      this.setMode('gesture');
    }
    this.cdr.detectChanges();

    clearTimeout(this.gestureTagTimer);
    this.gestureTagTimer = setTimeout(() => {
      this.showGestureTagFlag = false;
      if (this.engine.mode === 'gesture') {
        this.setMode(this.recognizing ? 'listening' : 'idle');
      }
      this.cdr.detectChanges();
    }, 1800);
  }

  private isVoicePriorityActive(): boolean {
    return (
      this.recognizing ||
      this.respondingToJarvis ||
      this.processingVisionCommand ||
      this.engine.mode === 'speaking'
    );
  }

  // ===================== Named assistant response logic =====================
  private respond(userText: string): void {
    const invocation = this.parseAgentInvocation(userText);
    const agent = invocation.agent;
    this.activeAgent = agent;
    const message = invocation.message;

    if (!message) {
      this.speak(`Yes, I am ${agent}. What would you like to do?`, agent);
      return;
    }

    const t = message.toLowerCase();
    if (this.pendingVoiceTask && /^(?:yes|confirm|approve|open it|go ahead)\b/.test(t)) {
      this.approvePendingVoiceTask();
      return;
    }
    if (this.pendingVoiceTask && /^(?:no|cancel|stop|reject)\b/.test(t)) {
      this.rejectPendingVoiceTask();
      return;
    }

    const automationCommand = this.parseVoiceAutomationCommand(t);
    if (automationCommand) {
      this.createVoiceAutomationTask(automationCommand, agent);
      return;
    }
    if (/\b(?:send|message|text)\b/.test(t) && /\bwhatsapp\b/.test(t)) {
      this.speak(
        'I can open WhatsApp, but I will not send a message from voice alone. Ask me to open WhatsApp, then review the recipient and message before sending it yourself.',
        agent,
      );
      return;
    }
    const visionAction = this.parseVisionVoiceAction(t);
    if (visionAction) {
      void this.runVisionVoiceAction(visionAction, agent);
      return;
    }
    if (/\b(camera|vision|gestures?)\b/.test(t)) {
      this.speak(
        'Say "turn on camera" or "turn off camera". Gesture scanning stays off unless you explicitly ask for it.',
        agent,
      );
      return;
    }

    // ── Fast-path: local navigation commands (no backend needed) ──
    const navRoutes: [RegExp, string, string][] = [
      [/dashboard/, '/dashboard', 'Opening Dashboard workspace.'],
      [/market/, '/market', 'Opening Markets overview.'],
      [/portfolio/, '/portfolio', 'Opening Portfolio tracker.'],
      [/research/, '/research', 'Opening Research workspace.'],
      [/assistant|copilot|ai/, '/assistant', 'Opening AI Copilot.'],
      [/watchlist/, '/watchlist', 'Opening Watchlists.'],
      [/news/, '/news', 'Opening News feed.'],
      [/calendar/, '/calendar', 'Opening Financial Calendar.'],
      [/setting/, '/settings', 'Opening Settings.'],
    ];

    for (const [pattern, route, msg] of navRoutes) {
      if (pattern.test(t)) {
        this.speak(msg, agent);
        setTimeout(() => this.router.navigate([route]), 800);
        return;
      }
    }

    if (this.respondingToJarvis) {
      this.showTranscriptMsg(agent, 'Processing the previous request. Please wait.');
      this.appendDebug('BLOCKED — still responding to previous request');
      return;
    }

    this.respondingToJarvis = true;
    this.debugJarvis = `${agent}: CALLING BACKEND...`;
    this.showTranscriptMsg(agent, 'Thinking...', false);
    this.appendDebug(`Calling ${agent} backend with: "${message}"`);

    this.jarvisService
      .submitTurn({
        agent,
        message,
        conversationUeid: this.conversationUeids[agent] ?? undefined,
        conversationTitle: `${agent} voice conversation`,
        client: 'WEB',
      })
      .subscribe({
        next: (res) => {
          this.respondingToJarvis = false;
          const responseAgent = res.agent ?? agent;
          if (res.conversationUeid) {
            this.conversationUeids[responseAgent] = res.conversationUeid;
          }
          const reply =
            res.assistant?.message?.content ||
            res.limitations?.[0] ||
            (res.assistant?.status
              ? `Status: ${res.assistant.status}`
              : 'Response received but empty.');

          if (res.assistant?.message?.content) {
            this.debugJarvis = `${responseAgent}: GOT RESPONSE`;
            this.appendDebug(`${responseAgent} replied: "${reply.substring(0, 80)}..."`);
          } else {
            this.debugJarvis = `${responseAgent}: UNAVAILABLE`;
            this.appendDebug(`${responseAgent} non-complete response: ${reply}`);
          }
          this.speak(reply, responseAgent);
        },
        error: (err) => {
          this.respondingToJarvis = false;
          this.debugJarvis = `${agent}: ERROR`;
          this.appendDebug(`${agent} ERROR: ${err?.message ?? JSON.stringify(err)}`);
          console.error(`${agent} backend error:`, err);
          this.speak(
            `I encountered an error reaching the ${agent} service. ${err?.message ?? ''}`,
            agent,
          );
        },
      });
  }

  private parseAgentInvocation(userText: string): {
    agent: AstraAgent;
    message: string;
  } {
    const trimmed = userText.trim();
    const match = trimmed.match(/^(?:hey\s+)?(jarvis|friday)\b(?:[\s,.:!\-]+)?/i);
    if (!match) {
      return { agent: this.activeAgent, message: trimmed };
    }

    const agent = match[1].toUpperCase() as AstraAgent;
    return { agent, message: trimmed.slice(match[0].length).trim() };
  }

  private parseVoiceAutomationCommand(text: string): VoiceAutomationCommand | null {
    const apps: Array<[RegExp, string, string]> = [
      [/\b(?:open|launch|start)\s+(?:google\s+)?chrome\b/, 'chrome', 'Open Google Chrome'],
      [/\b(?:open|launch|start)\s+whatsapp\b/, 'whatsapp', 'Open WhatsApp'],
      [/\b(?:open|launch|start)\s+notepad\b/, 'notepad', 'Open Notepad'],
      [/\b(?:open|launch|start)\s+(?:the\s+)?calculator\b/, 'calculator', 'Open Calculator'],
      [/\b(?:open|launch|start)\s+(?:paint|mspaint)\b/, 'mspaint', 'Open Paint'],
    ];
    for (const [pattern, app, summary] of apps) {
      if (pattern.test(text)) {
        return { actionType: 'OPEN_APPLICATION', summary, parameters: { app } };
      }
    }
    if (/\b(?:take|capture)\s+(?:a\s+)?screenshot\b/.test(text)) {
      return { actionType: 'TAKE_SCREENSHOT', summary: 'Take a screenshot' };
    }
    const reminder = text.match(/\b(?:remind me to|create (?:a )?reminder to)\s+(.+)/i);
    if (reminder?.[1]?.trim()) {
      return {
        actionType: 'CREATE_REMINDER',
        summary: `Create a five-minute reminder: ${reminder[1].trim()}`,
        parameters: { message: reminder[1].trim() },
      };
    }
    return null;
  }

  private createVoiceAutomationTask(command: VoiceAutomationCommand, agent: AstraAgent): void {
    if (this.pendingVoiceTask) {
      this.speak(
        `A task to ${this.pendingVoiceTask.summary.toLowerCase()} is already waiting. Say confirm or cancel it first.`,
        agent,
      );
      return;
    }
    this.automationService
      .createTask({
        actionType: command.actionType,
        summary: command.summary,
        parameters: command.parameters,
      })
      .subscribe({
        next: (task) => {
          this.pendingVoiceTask = { ueid: task.taskUeid, summary: command.summary, agent };
          this.appendDebug(`Voice automation task ${task.taskUeid} created for ${command.actionType}.`);
          this.speak(
            `${command.summary} is ready. Say confirm to run it, or cancel to discard it.`,
            agent,
          );
        },
        error: () => {
          this.speak(
            `I could not create the task to ${command.summary.toLowerCase()}. Check that the desktop agent is connected and that your ASTRA session is active.`,
            agent,
          );
        },
      });
  }

  private approvePendingVoiceTask(): void {
    const pending = this.pendingVoiceTask;
    if (!pending) return;
    this.pendingVoiceTask = null;
    this.automationService.approveTask(pending.ueid).subscribe({
      next: () =>
        this.speak(
          `${pending.summary}. I sent the approved task to your connected desktop.`,
          pending.agent,
        ),
      error: () =>
        this.speak(
          `I could not approve ${pending.summary.toLowerCase()}. The task was not executed.`,
          pending.agent,
        ),
    });
  }

  private rejectPendingVoiceTask(): void {
    const pending = this.pendingVoiceTask;
    if (!pending) return;
    this.pendingVoiceTask = null;
    this.automationService.rejectTask(pending.ueid, 'Voice confirmation declined').subscribe({
      next: () => this.speak(`${pending.summary} was cancelled.`, pending.agent),
      error: () => this.speak(`I could not cancel the pending task.`, pending.agent),
    });
  }

  private parseVisionVoiceAction(text: string): VisionVoiceAction | null {
    const mentionsCamera = /\b(camera|vision)\b/.test(text);
    const mentionsGestures = /\bgestures?\b/.test(text);
    const turnsOff =
      /\b(turn off|switch off|stop|disable|close)\b/.test(text) ||
      /\b(?:camera|vision|gestures?)\s+off\b/.test(text) ||
      /\b(?:turn|switch)\s+(?:the\s+)?(?:camera|vision|gestures?)\s+off\b/.test(text);
    const turnsOn =
      /\b(turn on|switch on|start|enable|open)\b/.test(text) ||
      /\b(?:camera|vision|gestures?)\s+on\b/.test(text) ||
      /\b(?:turn|switch)\s+(?:the\s+)?(?:camera|vision|gestures?)\s+on\b/.test(text);

    if (mentionsGestures) {
      if (turnsOff) return 'gestures-off';
      if (turnsOn) return 'gestures-on';
    }
    if (mentionsCamera) {
      if (turnsOff) return 'camera-off';
      if (turnsOn) return 'camera-on';
    }
    return null;
  }

  private async runVisionVoiceAction(
    action: VisionVoiceAction,
    agent: AstraAgent = this.activeAgent,
  ): Promise<void> {
    if (this.processingVisionCommand) return;
    this.processingVisionCommand = true;
    try {
      switch (action) {
        case 'camera-on': {
          const started = await this.enableCamera();
          this.speak(
            started
              ? 'Camera preview is on. Gesture scanning remains off until you ask me to enable gestures.'
              : 'Camera permission is still blocked. Allow it in the browser, then ask again.',
            agent,
          );
          break;
        }
        case 'camera-off':
          this.disableCamera();
          this.speak('Camera is off.', agent);
          break;
        case 'gestures-on': {
          const started = await this.enableCamera();
          if (started) {
            this.gestureScanEnabled = true;
            this.cdr.detectChanges();
            this.speak(
              'Camera and gesture scanning are on. Gesture feedback is visual only, and your voice always takes priority.',
              agent,
            );
          } else {
            this.speak(
              'Camera permission is still blocked. Allow it in the browser, then ask again.',
              agent,
            );
          }
          break;
        }
        case 'gestures-off':
          this.gestureScanEnabled = false;
          this.resetGestureTracking();
          this.cdr.detectChanges();
          this.speak('Gesture scanning is off. The camera preview remains on.', agent);
          break;
      }
    } finally {
      this.processingVisionCommand = false;
    }
  }

  // ===================== TTS: selected Fish Audio voice =====================
  private speak(text: string, speaker: AstraAgent = this.activeAgent): void {
    this.stopSpeaking();
    const generation = ++this.speakGeneration;
    // Mark the entire TTS lifecycle as voice-priority, including the short
    // interval while the server is preparing Fish Audio bytes.
    this.setMode('speaking');
    this.armSpeakingWatchdog(20_000);
    this.showTranscriptMsg(speaker, text);
    this.debugTts = 'TRYING FISH AUDIO...';
    this.appendDebug(`speak() called: "${text.substring(0, 60)}..."`);

    // A hung Fish Audio request must not leave the voice turn locked. Do not
    // silently replace the selected Fish Audio voice with a browser default:
    // that is how a configured voice can unexpectedly become a different one.
    let settled = false;
    const fallbackTimer = window.setTimeout(() => {
      if (settled || generation !== this.speakGeneration) return;
      settled = true;
      this.completeWithoutSelectedVoice(text, speaker, 'timed out');
    }, 12_000);
    this.fetchFishAudioTts(text).then(({ url: audioUrl, failure }) => {
      if (settled || generation !== this.speakGeneration) {
        if (audioUrl) URL.revokeObjectURL(audioUrl);
        return;
      }
      settled = true;
      clearTimeout(fallbackTimer);
      if (audioUrl) {
        this.debugTts = 'PLAYING FISH AUDIO ✅';
        this.appendDebug('Fish Audio TTS success — playing audio');
        this.playAudioUrl(audioUrl, text, speaker);
      } else {
        this.completeWithoutSelectedVoice(text, speaker, failure ?? 'was unavailable');
      }
    });
  }

  private fetchFishAudioTts(text: string): Promise<{ url: string | null; failure?: string }> {
    return this.jarvisService.fetchSpeechAudio(text);
  }

  private playAudioUrl(url: string, fallbackText: string, speaker: AstraAgent): void {
    const audio = new Audio(url);
    const generation = this.speakGeneration;
    this.currentAudio = audio;
    const finish = () => {
      if (generation !== this.speakGeneration || this.currentAudio !== audio) return;
      this.currentAudio = null;
      this.clearSpeakingWatchdog();
      URL.revokeObjectURL(url);
      this.onSpeechComplete();
    };
    audio.onplay = () => {
      if (generation !== this.speakGeneration) return;
      this.setMode('speaking');
    };
    audio.onloadedmetadata = () => {
      if (generation !== this.speakGeneration) return;
      const durationMs = Number.isFinite(audio.duration) ? audio.duration * 1000 + 2500 : 45_000;
      this.armSpeakingWatchdog(durationMs);
    };
    audio.onended = finish;
    audio.onerror = () => {
      if (generation !== this.speakGeneration) return;
      this.currentAudio = null;
      URL.revokeObjectURL(url);
      this.completeWithoutSelectedVoice(fallbackText, speaker, 'could not be played');
    };
    audio.play().catch(() => {
      if (generation !== this.speakGeneration) return;
      this.currentAudio = null;
      URL.revokeObjectURL(url);
      this.completeWithoutSelectedVoice(fallbackText, speaker, 'could not be played');
    });
  }

  private completeWithoutSelectedVoice(
    text: string,
    speaker: AstraAgent,
    reason: string,
  ): void {
    this.debugTts = `FISH AUDIO UNAVAILABLE: ${reason}`;
    this.appendDebug(
      `Fish Audio ${reason}; selected voice was not replaced with a browser default.`,
    );
    this.showTranscriptMsg(
      speaker,
      `${text}\n\nVoice output is unavailable: ${reason} The selected Fish Audio voice was not substituted.`,
      false,
    );
    this.clearSpeakingWatchdog();
    this.onSpeechComplete();
  }

  private armSpeakingWatchdog(delayMs: number): void {
    this.clearSpeakingWatchdog();
    const generation = this.speakGeneration;
    this.speakingWatchdog = window.setTimeout(
      () => {
        if (generation !== this.speakGeneration || this.engine.mode !== 'speaking') return;
        this.appendDebug('Released a voice turn whose playback did not finish.');
        this.stopSpeaking();
        this.onSpeechComplete();
      },
      Math.min(90_000, Math.max(8_000, delayMs)),
    );
  }

  private clearSpeakingWatchdog(): void {
    if (this.speakingWatchdog !== null) {
      clearTimeout(this.speakingWatchdog);
      this.speakingWatchdog = null;
    }
  }

  stopSpeaking(): void {
    this.speakGeneration += 1;
    this.clearSpeakingWatchdog();
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
      this.currentAudio = null;
    }
    if ('speechSynthesis' in window && window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
    }
  }

  /**
   * A reply is over: return the orb to a listening state and re-arm the mic so
   * the user can simply speak the next turn. This is what removes the per-turn
   * core tap from the conversation loop.
   */
  private onSpeechComplete(): void {
    if (this.voiceMuted) {
      this.setMode('idle');
      this.currentModeText = 'MIC OFF';
      return;
    }
    this.setMode('idle');
    this.resumeListening();
  }

  // ===================== Speech recognition and recording fallback =====================
  private getSpeechRecognitionConstructor(): any {
    return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  }

  private buildRecognition(): any {
    const SR = this.getSpeechRecognitionConstructor();
    if (!SR) return null;
    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.lang = 'en-US';
    r.onresult = (ev: any) => {
      let finalText = '',
        interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res.isFinal) finalText += res[0].transcript;
        else interim += res[0].transcript;
      }
      if (interim) {
        this.debugStt = 'HEARING...';
        this.debugLastHeard = interim;
        this.showTranscriptMsg('YOU', interim, false);
        this.cdr.detectChanges();
      }
      if (finalText.trim()) {
        const spokenText = finalText.trim();
        this.debugStt = 'FINAL RESULT';
        this.debugMic = 'PROCESSING';
        this.debugLastHeard = spokenText;
        this.appendDebug(`STT final: "${spokenText}"`);
        // A recognition session must not stay open while ASTRA is responding:
        // otherwise its speaker output may be interpreted as the next command.
        // Clearing the reference first also makes late stop/error events no-ops.
        this.recognizing = false;
        this.recognition = null;
        try {
          r.stop();
        } catch {
          // Recognition may already have ended after producing the final result.
        }
        this.showTranscriptMsg('YOU', spokenText);
        this.respond(spokenText);
      }
    };
    r.onerror = (e: any) => {
      if (this.recognition !== r) return;
      this.debugStt = 'ERROR: ' + e.error;
      this.appendDebug(`STT error: ${e.error}`);
      console.warn('Speech error:', e.error);
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.debugMic = 'BLOCKED — allow microphone';
        this.needClickToStart = true;
        this.disableMic();
        this.currentModeText = 'MIC BLOCKED';
        this.showTranscriptMsg(
          'ASTRA',
          'Microphone access is blocked. Allow it once in the browser address bar; ASTRA will then listen continuously without more taps.',
          false,
        );
        this.cdr.detectChanges();
      } else if (e.error === 'audio-capture') {
        this.debugMic = 'NO MICROPHONE';
        this.needClickToStart = true;
        this.disableMic();
        this.currentModeText = 'MIC BLOCKED';
        this.showTranscriptMsg(
          'ASTRA',
          'No microphone was found. Connect one, allow access in the browser, then click the status badge to retry.',
          false,
        );
      } else {
        // no-speech, aborted, network, and transient browser failures are part
        // of a long-running session. Keep the mic armed instead of dropping
        // into the click-to-record fallback.
        this.appendDebug(`STT ${e.error}; keeping hands-free listening armed.`);
        this.scheduleRecognitionRestart(r);
      }
    };
    r.onend = () => {
      if (this.recognition !== r) return;
      this.appendDebug('STT session ended — keeping hands-free listening armed.');
      if (this.recognizing) this.scheduleRecognitionRestart(r);
    };
    return r;
  }

  private scheduleRecognitionRestart(expected: any): void {
    if (this.voiceMuted || this.respondingToJarvis) return;
    if (document.visibilityState === 'hidden') return;
    if (this.recognitionRestartTimer !== null) return;
    this.recognitionRestartTimer = window.setTimeout(() => {
      this.recognitionRestartTimer = null;
      if (this.recognition !== expected || !this.recognizing) return;
      if (this.voiceMuted || this.respondingToJarvis) return;
      if (document.visibilityState === 'hidden') return;
      try {
        expected.start();
      } catch {
        // A late onend will schedule the next attempt once the browser is ready.
      }
    }, 400);
  }

  private enableMic(): void {
    if (this.voiceMuted) return;
    const SR = this.getSpeechRecognitionConstructor();
    if (!SR) {
      void this.startFallbackRecording();
      return;
    }
    if (this.recognizing) return;
    if (this.recognitionRestartTimer !== null) {
      clearTimeout(this.recognitionRestartTimer);
      this.recognitionRestartTimer = null;
    }
    this.showTranscript = false;
    this.appendDebug('Browser SpeechRecognition API found.');
    if (!this.recognition) this.recognition = this.buildRecognition();
    try {
      this.recognition.start();
      this.recognizing = true;
      this.needClickToStart = false;
      this.debugMic = 'ACTIVE';
      this.debugStt = 'RECOGNIZING';
      this.appendDebug('Mic started — listening for speech');
      this.setMode('listening');
    } catch (e: any) {
      this.debugMic = 'FAILED: ' + (e?.message ?? 'unknown');
      this.appendDebug('Mic start FAILED: ' + (e?.message ?? e));
      this.needClickToStart = true;
    }
  }

  private isFallbackRecording(): boolean {
    return this.fallbackRecorder?.state === 'recording';
  }

  private selectRecordingMimeType(): string | undefined {
    if (typeof MediaRecorder === 'undefined') return undefined;
    return ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg'].find(
      (mimeType) => MediaRecorder.isTypeSupported(mimeType),
    );
  }

  private async getMicrophoneStream(): Promise<MediaStream> {
    if (this.micStream) return this.micStream;
    if (!this.micStreamRequest) {
      this.micStreamRequest = navigator.mediaDevices
        .getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        })
        .then((stream) => {
          this.micStream = stream;
          this.appendDebug('Microphone stream acquired.');
          return stream;
        })
        .finally(() => {
          this.micStreamRequest = null;
        });
    }
    return this.micStreamRequest;
  }

  private async startFallbackRecording(): Promise<void> {
    if (this.isFallbackRecording() || this.fallbackStarting) return;
    if (typeof MediaRecorder === 'undefined') {
      this.debugMic = 'RECORDING UNSUPPORTED';
      this.debugStt = 'UNAVAILABLE';
      this.showTranscriptMsg(
        'ASTRA',
        'This browser cannot capture audio. Please use a current Chromium, Edge, or Firefox browser.',
      );
      this.appendDebug('MediaRecorder API is unavailable.');
      return;
    }

    this.fallbackStarting = true;
    try {
      const stream = await this.getMicrophoneStream();
      const mimeType = this.selectRecordingMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      this.fallbackRecorder = recorder;
      this.fallbackChunks = [];
      this.submitFallbackRecording = false;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) this.fallbackChunks.push(event.data);
      };
      recorder.onstop = () => {
        const shouldSubmit = this.submitFallbackRecording;
        const audio = new Blob(this.fallbackChunks, {
          type: recorder.mimeType || mimeType || 'audio/webm',
        });
        this.fallbackRecorder = null;
        this.fallbackChunks = [];
        this.submitFallbackRecording = false;
        if (this.fallbackStopTimer !== null) clearTimeout(this.fallbackStopTimer);
        this.fallbackStopTimer = null;
        if (shouldSubmit) void this.transcribeFallbackRecording(audio);
      };
      recorder.start(250);
      this.recognizing = true;
      this.debugMic = 'RECORDING';
      this.debugStt = 'RECORDING — CLICK TO SEND';
      this.appendDebug(
        'Recording voice clip. Click the ASTRA surface again to send it for transcription.',
      );
      this.showTranscriptMsg('ASTRA', 'Listening. Click again when you finish speaking.', false);
      this.setMode('listening');
      void this.attachVolumeMeter();
      this.fallbackStopTimer = window.setTimeout(() => this.stopFallbackRecording(true), 15_000);
    } catch (e: any) {
      this.recognizing = false;
      this.debugMic = 'MICROPHONE BLOCKED';
      this.debugStt = 'UNAVAILABLE';
      this.needClickToStart = true;
      this.appendDebug('Recording fallback failed: ' + (e?.message ?? e));
      this.setMode('idle');
      this.currentModeText = 'MIC BLOCKED';
      this.showTranscriptMsg(
        'ASTRA',
        'Microphone access was blocked. Allow it in your browser and try again.',
        false,
      );
    } finally {
      this.fallbackStarting = false;
    }
  }

  private stopFallbackRecording(submit: boolean): void {
    const recorder = this.fallbackRecorder;
    if (!recorder || recorder.state === 'inactive') return;
    this.submitFallbackRecording = submit;
    this.recognizing = false;
    this.debugMic = submit ? 'TRANSCRIBING' : 'READY — CLICK TO SPEAK';
    this.debugStt = submit ? 'SENDING AUDIO' : 'IDLE';
    this.setMode('idle');
    try {
      recorder.stop();
    } catch {
      this.fallbackRecorder = null;
    }
  }

  private async transcribeFallbackRecording(audio: Blob): Promise<void> {
    if (audio.size === 0) {
      this.debugMic = 'READY — CLICK TO SPEAK';
      this.debugStt = 'NO AUDIO';
      this.showTranscriptMsg('ASTRA', 'No audio was captured. Please try again.');
      return;
    }

    try {
      this.debugStt = 'TRANSCRIBING';
      this.appendDebug(`Sending ${audio.size} byte recording for transcription.`);
      const text = await this.jarvisService.transcribeSpeech(audio);
      this.debugMic = 'READY — CLICK TO SPEAK';
      this.debugStt = 'FINAL RESULT';
      this.debugLastHeard = text;
      this.appendDebug(`Transcription final: "${text}"`);
      this.showTranscriptMsg('YOU', text);
      this.respond(text);
    } catch (e: any) {
      this.debugMic = 'READY — CLICK TO SPEAK';
      this.debugStt = 'TRANSCRIPTION FAILED';
      this.appendDebug('Transcription failed: ' + (e?.message ?? e));
      this.showTranscriptMsg('ASTRA', 'I could not transcribe that recording. Please try again.');
    } finally {
      this.cdr.detectChanges();
    }
  }

  private cancelFallbackRecording(): void {
    if (this.fallbackStopTimer !== null) clearTimeout(this.fallbackStopTimer);
    this.fallbackStopTimer = null;
    this.submitFallbackRecording = false;
    this.fallbackStarting = false;
    if (this.fallbackRecorder?.state === 'recording') {
      try {
        this.fallbackRecorder.stop();
      } catch {
        // The recorder may have already stopped.
      }
    }
    this.fallbackRecorder = null;
    this.fallbackChunks = [];
  }

  private disableMic(): void {
    this.cancelFallbackRecording();
    if (this.recognitionRestartTimer !== null) {
      clearTimeout(this.recognitionRestartTimer);
      this.recognitionRestartTimer = null;
    }
    this.recognizing = false;
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch (e) {}
      this.recognition = null;
    }
    this.setMode('idle');
  }

  private async attachVolumeMeter(): Promise<void> {
    if (this.micStream && this.audioCtx) {
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume().catch(() => undefined);
      }
      return;
    }

    try {
      const stream = await this.getMicrophoneStream();
      const AC: any = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AC) throw new Error('Web Audio API is unavailable in this browser.');
      const ac = new AC();
      this.audioCtx = ac;
      // Try to resume immediately (may fail without user gesture)
      if (ac.state === 'suspended') {
        this.appendDebug('AudioContext suspended — click anywhere on page to activate mic');
        ac.resume().catch(() => {});
      }
      const src = ac.createMediaStreamSource(stream);
      const analyser = ac.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.15;
      src.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      let frameCount = 0;

      const loop = () => {
        analyser.getByteTimeDomainData(data);
        let sumSquares = 0;
        for (let i = 0; i < data.length; i++) {
          const sample = (data[i] - 128) / 128;
          sumSquares += sample * sample;
          if (i < this.engine.audioData.length) {
            this.engine.audioData[i] = Math.min(1, Math.abs(sample) * 4);
          }
        }
        // RMS measures actual waveform amplitude. The previous frequency-bin
        // average commonly reported 0% for a valid voice stream.
        const rms = Math.sqrt(sumSquares / data.length);
        const level = Math.min(1, rms * 5);
        if (this.recognizing && this.engine.mode !== 'speaking') {
          this.engine.targetEnergy = Math.max(0.18, level);
        }
        // Update debug mic level every 15 frames (~4x/sec)
        frameCount++;
        if (frameCount % 15 === 0) {
          const pct = Math.round(level * 100);
          const bar =
            '█'.repeat(Math.min(20, Math.round(pct / 5))) +
            '░'.repeat(Math.max(0, 20 - Math.round(pct / 5)));
          this.debugMicLevel = `${pct}% [${bar}] ${ac.state}`;
          this.cdr.detectChanges();
        }
        this.micMeterRaf = requestAnimationFrame(loop);
      };
      this.zone.runOutsideAngular(() => loop());
    } catch (e: any) {
      this.micStream = null;
      this.debugMicLevel = 'FAILED';
      this.appendDebug('Volume meter FAILED: ' + (e?.message ?? e));
      this.needClickToStart = true;
    }
  }

  private stopVolumeMeter(): void {
    if (this.micMeterRaf !== null) cancelAnimationFrame(this.micMeterRaf);
    this.micMeterRaf = null;
    this.micStream?.getTracks().forEach((track) => track.stop());
    this.micStream = null;
    void this.audioCtx?.close();
    this.audioCtx = null;
  }

  // ===================== Robust Hand Gesture Vision Engine =====================
  private isSkin(r: number, g: number, b: number): boolean {
    if (r < 40 && g < 40 && b < 40) return false;
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b);
    const diff = max - min;
    const rgbSkin =
      r > 50 && g > 25 && b > 15 && r > g && r > b && diff > 10 && Math.abs(r - g) > 8;

    // YCbCr Color space
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const ycbcrSkin = cr >= 133 && cr <= 173 && cb >= 77 && cb <= 127;

    return rgbSkin || ycbcrSkin;
  }

  private analyzeFrame(): void {
    const video = this.camVideoRef?.nativeElement;
    const overlay = this.camOverlayRef?.nativeElement;
    if (!video || !overlay || video.readyState < 2) return;
    const octx = overlay.getContext('2d');
    if (!octx) return;

    // Camera may be active for preview, but vision work is strictly opt-in and
    // pauses while a voice turn or reply is active. This keeps camera frames
    // from competing with speech recognition or replacing its transcript.
    if (!this.gestureScanEnabled || this.isVoicePriorityActive()) {
      octx.clearRect(0, 0, overlay.width, overlay.height);
      this.resetGestureTracking();
      return;
    }

    this.sctx.save();
    this.sctx.scale(-1, 1);
    this.sctx.drawImage(video, -this.SAMPLE_W, 0, this.SAMPLE_W, this.SAMPLE_H);
    this.sctx.restore();

    let img: ImageData;
    try {
      img = this.sctx.getImageData(0, 0, this.SAMPLE_W, this.SAMPLE_H);
    } catch (e) {
      return;
    }
    const d = img.data;
    let sumX = 0,
      sumY = 0,
      count = 0;
    let minX = this.SAMPLE_W,
      maxX = 0,
      minY = this.SAMPLE_H,
      maxY = 0;

    for (let y = 0; y < this.SAMPLE_H; y++) {
      for (let x = 0; x < this.SAMPLE_W; x++) {
        const i = (y * this.SAMPLE_W + x) * 4;
        if (this.isSkin(d[i], d[i + 1], d[i + 2])) {
          sumX += x;
          sumY += y;
          count++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const area = count / (this.SAMPLE_W * this.SAMPLE_H);
    const now = performance.now();

    octx.clearRect(0, 0, overlay.width, overlay.height);

    if (count > 20) {
      const sx = overlay.width / this.SAMPLE_W,
        sy = overlay.height / this.SAMPLE_H;
      const bx = minX * sx,
        by = minY * sy,
        bwPx = (maxX - minX) * sx,
        bhPx = (maxY - minY) * sy;

      // Draw Vision Hand Bounding Reticle
      octx.strokeStyle = '#00ffcc';
      octx.lineWidth = 2;
      octx.strokeRect(bx, by, bwPx, bhPx);

      // Centroid Marker
      const cxPx = (sumX / count) * sx;
      const cyPx = (sumY / count) * sy;
      octx.fillStyle = '#ffd27a';
      octx.beginPath();
      octx.arc(cxPx, cyPx, 4, 0, Math.PI * 2);
      octx.fill();

      if (this.gestureState.lastGesture) {
        octx.fillStyle = '#00ffcc';
        octx.font = 'bold 9px sans-serif';
        octx.fillText(this.gestureState.lastGesture, bx, Math.max(10, by - 4));
      }

      const rawCx = sumX / count;
      const rawCy = sumY / count;
      const normX = (0.5 - rawCx / this.SAMPLE_W) * 2;
      const normY = (rawCy / this.SAMPLE_H - 0.5) * 2;
      this.handPos.present = true;
      this.handPos.targetX = Math.max(-1, Math.min(1, normX));
      this.handPos.targetY = Math.max(-1, Math.min(1, normY));
    }

    if (count < 20) {
      this.handPos.present = false;
      this.handPos.targetX = 0;
      this.handPos.targetY = 0;
      this.gestureState.present = false;
      this.gestureState.history.length = 0;
      return;
    }

    this.gestureState.present = true;
    const cx = sumX / count,
      cy = sumY / count;
    const bw = maxX - minX || 1,
      bh = maxY - minY || 1;
    const fill = count / (bw * bh);

    this.gestureState.history.push({ x: cx, y: cy, area, bw, bh, fill, t: now });
    if (this.gestureState.history.length > 16) this.gestureState.history.shift();
    if (this.gestureState.history.length < 5) return;

    this.classifyGesture(bw, area, now);
  }

  private classifyGesture(bw: number, area: number, now: number): void {
    const hist = this.gestureState.history;
    const first = hist[0],
      last = hist[hist.length - 1];
    const dx = last.x - first.x,
      dy = last.y - first.y;
    const dt = (last.t - first.t) / 1000 || 0.001;
    const speedX = dx / dt,
      speedY = dy / dt;

    let signChanges = 0;
    for (let i = 2; i < hist.length; i++) {
      const d1 = hist[i - 1].x - hist[i - 2].x,
        d2 = hist[i].x - hist[i - 1].x;
      if (Math.sign(d1) !== 0 && Math.sign(d2) !== 0 && Math.sign(d1) !== Math.sign(d2))
        signChanges++;
    }

    // This is intentionally only an experimental motion heuristic, not a
    // trained gesture recognizer. Static silhouettes ("open hand", "fist")
    // are deliberately excluded: colour segmentation cannot identify them
    // reliably and used to repeatedly announce a hand from ordinary frames.
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    let gesture: string | null = null;
    if (signChanges >= 2 && absDx > 18 && Math.abs(speedX) > 18) gesture = 'WAVE';
    else if (speedX > 45 && absDx > 22) gesture = 'SWIPE RIGHT';
    else if (speedX < -45 && absDx > 22) gesture = 'SWIPE LEFT';
    else if (speedY < -45 && absDy > 18) gesture = 'RAISE';

    if (
      gesture &&
      (gesture !== this.gestureState.lastGesture || now - this.gestureState.lastGestureAt > 1500)
    ) {
      this.gestureState.lastGesture = gesture;
      this.gestureState.lastGestureAt = now;
      this.reactToGesture(gesture);
    }
  }

  private reactToGesture(g: string): void {
    if (!this.gestureScanEnabled || this.isVoicePriorityActive()) return;

    this.showGestureTag(g);
    this.addPulse();
    this.appendDebug(`Gesture candidate: ${g}. No command is executed automatically.`);
  }

  private camLoop = () => {
    this.analyzeFrame();
    this.camRAF = requestAnimationFrame(this.camLoop);
  };

  private async enableCamera(): Promise<boolean> {
    if (this.camStream) return true;
    try {
      const video = this.camVideoRef?.nativeElement;
      if (!video) return false;
      this.camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 240 } },
      });
      video.srcObject = this.camStream;
      await video.play();
      this.cdr.detectChanges();
      this.syncOverlaySize();
      this.zone.runOutsideAngular(() => this.camLoop());
      return true;
    } catch (e) {
      console.warn('Camera stream warning:', e);
      this.camStream?.getTracks().forEach((track) => track.stop());
      this.camStream = null;
      const video = this.camVideoRef?.nativeElement;
      if (video) video.srcObject = null;
      this.needClickToStart = true;
      this.appendDebug('Camera could not start. Allow camera access and try again.');
      return false;
    }
  }

  private disableCamera(): void {
    if (this.camRAF) cancelAnimationFrame(this.camRAF);
    this.camRAF = null;
    if (this.camStream) {
      this.camStream.getTracks().forEach((t) => t.stop());
      this.camStream = null;
    }
    const video = this.camVideoRef?.nativeElement;
    if (video) video.srcObject = null;
    this.gestureScanEnabled = false;
    this.resetGestureTracking();
    const overlay = this.camOverlayRef?.nativeElement;
    overlay?.getContext('2d')?.clearRect(0, 0, overlay.width, overlay.height);
  }

  private resetGestureTracking(): void {
    this.gestureState.present = false;
    this.gestureState.history.length = 0;
    this.gestureState.lastGesture = null;
    this.gestureState.lastGestureAt = 0;
    this.handPos.present = false;
    this.handPos.targetX = 0;
    this.handPos.targetY = 0;
  }

  private syncOverlaySize(): void {
    const overlay = this.camOverlayRef?.nativeElement;
    if (!overlay) return;
    const wrap = overlay.parentElement as HTMLElement;
    if (wrap && overlay) {
      overlay.width = wrap.clientWidth || 144;
      overlay.height = wrap.clientHeight || 108;
    }
  }
}
