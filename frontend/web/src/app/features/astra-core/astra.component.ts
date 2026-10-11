import {
  Component,
  ElementRef,
  OnInit,
  AfterViewInit,
  OnDestroy,
  ViewChild,
  NgZone,
  ChangeDetectorRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';

interface GesturePoint { x: number; y: number; area: number; bw: number; bh: number; fill: number; t: number; }

@Component({
  selector: 'app-astra',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './astra.component.html',
  styleUrl: './astra.component.scss'
})
export class AstraComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('halo', { static: true }) haloRef!: ElementRef<HTMLCanvasElement>;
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
  camPreviewVisible = false;
  needClickToStart = false;
  showNavMenu = false;
  bgFilter = 'saturate(1.05) brightness(0.92)';
  bgTransform = 'scale(1.02)';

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
    audioData: new Array(32).fill(0)
  };

  private particles: { x: number; y: number; vx: number; vy: number; r: number; alpha: number }[] = [];
  private t0 = performance.now();
  private rafId: number | null = null;
  private transcriptTimer: any = null;
  private gestureTagTimer: any = null;
  private clockInterval: any = null;

  private recognition: any = null;
  private recognizing = false;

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
    present: false
  };
  private lastSpokenGestureAt = 0;

  public handPos = {
    targetX: 0,
    targetY: 0,
    currentX: 0,
    currentY: 0,
    present: false
  };

  private project3D(x: number, y: number, z: number, rx: number, ry: number, rz: number): { px: number; py: number; pz: number } {
    const cX = Math.cos(rx), sX = Math.sin(rx);
    const y1 = y * cX - z * sX;
    const z1 = y * sX + z * cX;

    const cY = Math.cos(ry), sY = Math.sin(ry);
    const x2 = x * cY + z1 * sY;
    const z2 = -x * sY + z1 * cY;

    const cZ = Math.cos(rz), sZ = Math.sin(rz);
    const x3 = x2 * cZ - y1 * sZ;
    const y3 = x2 * sZ + y1 * cZ;

    const fov = 750;
    const scale = fov / Math.max(100, fov - z2);
    return { px: x3 * scale, py: y3 * scale, pz: z2 };
  }

  private jokes = [
    "I tried to organize a hide and seek tournament. Good players are hard to find.",
    "I would tell you a UDP joke, but you might not get it.",
    "There are 10 kinds of people: those who understand binary, and those who don't."
  ];
  private ackPhrases = ['Noted.', 'Understood.', 'Got it — logged.', 'Processing that now.', 'Acknowledged.'];
  private gestureReplies: Record<string, string> = {
    'OPEN HAND': 'Hand recognized. Systems standing by.',
    'WAVE': 'Greetings. ASTRA core active.',
    'SWIPE RIGHT': 'Swipe Right confirmed. Navigating to Dashboard.',
    'SWIPE LEFT': 'Swipe Left confirmed. Navigating to Markets.',
    'RAISE': 'Hand Raised. Engaging tactical layer.',
    'FIST': 'Fist locked. Perimeter secured.'
  };

  constructor(
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
    private router: Router
  ) {}

  ngOnInit(): void {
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
    this.sctx = this.sampleCanvas.getContext('2d', { willReadFrequently: true } as any) as CanvasRenderingContext2D;

    this.initParticles();

    this.zone.runOutsideAngular(() => {
      this.rafId = requestAnimationFrame(this.frame);
    });

    this.enableMic();
    this.enableCamera();
    this.attachVolumeMeter();
  }

  ngOnDestroy(): void {
    window.removeEventListener('resize', this.onResize);
    if (this.rafId) cancelAnimationFrame(this.rafId);
    if (this.clockInterval) clearInterval(this.clockInterval);
    clearTimeout(this.transcriptTimer);
    clearTimeout(this.gestureTagTimer);
    this.disableMic();
    this.disableCamera();
  }

  toggleNavMenu(): void {
    this.showNavMenu = !this.showNavMenu;
    this.cdr.detectChanges();
  }

  onUserClick(): void {
    if (this.needClickToStart) {
      this.needClickToStart = false;
      this.cdr.detectChanges();
    }
    if (!this.recognizing) {
      this.enableMic();
    }
    if (!this.camStream) {
      this.enableCamera();
    }
    this.speak("ASTRA initialized. Systems full ready.");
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
        alpha: 0.2 + Math.random() * 0.5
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
    const cx = this.W * 0.5, cy = this.H * 0.5;
    const baseR = Math.min(this.W, this.H) * 0.17;
    const breathe = 0.5 + 0.5 * Math.sin(now / 1100);

    // Dynamic background image breathing & hand parallax transformation
    const lerpSpeed = Math.min(1, dt * 7);
    this.handPos.currentX += (this.handPos.targetX - this.handPos.currentX) * lerpSpeed;
    this.handPos.currentY += (this.handPos.targetY - this.handPos.currentY) * lerpSpeed;

    const scale = 1.02 + e.energy * 0.04 + breathe * 0.008;
    const transX = (this.handPos.currentX * 18).toFixed(1);
    const transY = (this.handPos.currentY * 18).toFixed(1);
    this.zone.run(() => {
      this.bgTransform = `scale(${scale.toFixed(3)}) translate(${transX}px, ${transY}px)`;
    });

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
      if (pt.y < 0) { pt.y = this.H; pt.x = Math.random() * this.W; }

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
      color: pulseCol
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
      this.engine.targetHue = 200; this.engine.targetEnergy = 0.45;
      this.bgFilter = 'saturate(1.2) brightness(1.02) hue-rotate(-6deg)';
    } else if (mode === 'speaking') {
      this.engine.targetHue = 40; this.engine.targetEnergy = 0.7;
      this.bgFilter = 'saturate(1.25) brightness(1.08)';
    } else if (mode === 'gesture') {
      this.engine.targetHue = 160; this.engine.targetEnergy = 0.65;
      this.bgFilter = 'saturate(1.3) brightness(1.05) hue-rotate(30deg)';
    } else {
      this.engine.targetHue = 200; this.engine.targetEnergy = 0.1;
      this.bgFilter = 'saturate(1.05) brightness(0.92)';
    }
    this.cdr.detectChanges();
  }

  private tickClock(): void {
    const d = new Date();
    this.clockText = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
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
    this.setMode('gesture');
    this.cdr.detectChanges();

    clearTimeout(this.gestureTagTimer);
    this.gestureTagTimer = setTimeout(() => {
      this.showGestureTagFlag = false;
      this.setMode(this.recognizing ? 'listening' : 'idle');
      this.cdr.detectChanges();
    }, 1800);
  }

  // ===================== Brain Response Logic =====================
  private respond(userText: string): void {
    const t = userText.toLowerCase();

    // Route Navigation Commands
    if (/dashboard/.test(t)) {
      this.speak('Opening Dashboard workspace.');
      setTimeout(() => this.router.navigate(['/dashboard']), 800);
      return;
    }
    if (/market/.test(t)) {
      this.speak('Opening Markets overview.');
      setTimeout(() => this.router.navigate(['/market']), 800);
      return;
    }
    if (/portfolio/.test(t)) {
      this.speak('Opening Portfolio tracker.');
      setTimeout(() => this.router.navigate(['/portfolio']), 800);
      return;
    }
    if (/research/.test(t)) {
      this.speak('Opening Research workspace.');
      setTimeout(() => this.router.navigate(['/research']), 800);
      return;
    }
    if (/assistant|copilot|ai/.test(t)) {
      this.speak('Opening AI Copilot.');
      setTimeout(() => this.router.navigate(['/assistant']), 800);
      return;
    }
    if (/watchlist/.test(t)) {
      this.speak('Opening Watchlists.');
      setTimeout(() => this.router.navigate(['/watchlist']), 800);
      return;
    }
    if (/news/.test(t)) {
      this.speak('Opening News feed.');
      setTimeout(() => this.router.navigate(['/news']), 800);
      return;
    }
    if (/calendar/.test(t)) {
      this.speak('Opening Financial Calendar.');
      setTimeout(() => this.router.navigate(['/calendar']), 800);
      return;
    }
    if (/setting/.test(t)) {
      this.speak('Opening Settings.');
      setTimeout(() => this.router.navigate(['/settings']), 800);
      return;
    }

    let reply: string;
    if (/\b(hi|hello|hey|jarvis)\b/.test(t)) reply = 'Greetings. ASTRA systems full online and ready.';
    else if (/time/.test(t)) reply = "Current time is " + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.';
    else if (/date|today/.test(t)) reply = 'Today is ' + new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) + '.';
    else if (/your name|who are you/.test(t)) reply = "I am ASTRA, your adaptive neural interface. Speech and vision channels active.";
    else if (/how are you|status/.test(t)) reply = 'All sub-systems operational. Core online, vision tracking active.';
    else if (/joke/.test(t)) reply = this.jokes[Math.floor(Math.random() * this.jokes.length)];
    else if (/thank/.test(t)) reply = 'Always at your service.';
    else reply = this.ackPhrases[Math.floor(Math.random() * this.ackPhrases.length)];
    this.speak(reply);
  }

  private speak(text: string): void {
    this.showTranscriptMsg('ASTRA', text);
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.02; u.pitch = 0.95; u.volume = 1;
      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find(v => /en/i.test(v.lang) && /male|daniel|google uk english male/i.test(v.name)) ||
        voices.find(v => /en/i.test(v.lang));
      if (preferred) u.voice = preferred;

      u.onstart = () => this.setMode('speaking');
      u.onend = () => this.setMode(this.recognizing ? 'listening' : 'idle');
      window.speechSynthesis.speak(u);
    } catch (e) { console.warn('Speech synthesis warning:', e); }
  }

  // ===================== Web Speech Recognition =====================
  private buildRecognition(): any {
    const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return null;
    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.lang = 'en-US';
    r.onresult = (ev: any) => {
      let finalText = '', interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res.isFinal) finalText += res[0].transcript;
        else interim += res[0].transcript;
      }
      if (interim) this.showTranscriptMsg('YOU', interim, false);
      if (finalText.trim()) {
        this.showTranscriptMsg('YOU', finalText.trim());
        this.respond(finalText.trim());
      }
    };
    r.onerror = (e: any) => {
      console.warn('Speech error:', e.error);
      if (e.error === 'not-allowed') {
        this.needClickToStart = true;
        this.disableMic();
      }
    };
    r.onend = () => {
      if (this.recognizing) { try { r.start(); } catch (e) {} }
    };
    return r;
  }

  private enableMic(): void {
    const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      this.showTranscriptMsg('ASTRA', "Speech Recognition non-supported in this browser. Please use Chrome/Edge.");
      return;
    }
    if (!this.recognition) this.recognition = this.buildRecognition();
    try {
      this.recognition.start();
      this.recognizing = true;
      this.setMode('listening');
    } catch (e) {
      this.needClickToStart = true;
    }
  }

  private disableMic(): void {
    this.recognizing = false;
    if (this.recognition) { try { this.recognition.stop(); } catch (e) {} }
    this.setMode('idle');
  }

  private async attachVolumeMeter(): Promise<void> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AC: any = (window as any).AudioContext || (window as any).webkitAudioContext;
      const ac = new AC();
      const src = ac.createMediaStreamSource(stream);
      const analyser = ac.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const loop = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          sum += data[i];
          this.engine.audioData[i] = data[i] / 255;
        }
        const avg = sum / data.length / 255;
        if (this.recognizing && this.engine.mode !== 'speaking') {
          this.engine.targetEnergy = Math.max(0.18, Math.min(1, avg * 2.8));
        }
        requestAnimationFrame(loop);
      };
      this.zone.runOutsideAngular(() => loop());
    } catch (e) {
      this.needClickToStart = true;
    }
  }

  // ===================== Robust Hand Gesture Vision Engine =====================
  private isSkin(r: number, g: number, b: number): boolean {
    if (r < 40 && g < 40 && b < 40) return false;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const diff = max - min;
    const rgbSkin = r > 50 && g > 25 && b > 15 && r > g && r > b && diff > 10 && Math.abs(r - g) > 8;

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

    const octx = overlay.getContext('2d') as CanvasRenderingContext2D;

    this.sctx.save();
    this.sctx.scale(-1, 1);
    this.sctx.drawImage(video, -this.SAMPLE_W, 0, this.SAMPLE_W, this.SAMPLE_H);
    this.sctx.restore();

    let img: ImageData;
    try { img = this.sctx.getImageData(0, 0, this.SAMPLE_W, this.SAMPLE_H); } catch (e) { return; }
    const d = img.data;
    let sumX = 0, sumY = 0, count = 0;
    let minX = this.SAMPLE_W, maxX = 0, minY = this.SAMPLE_H, maxY = 0;

    for (let y = 0; y < this.SAMPLE_H; y++) {
      for (let x = 0; x < this.SAMPLE_W; x++) {
        const i = (y * this.SAMPLE_W + x) * 4;
        if (this.isSkin(d[i], d[i + 1], d[i + 2])) {
          sumX += x; sumY += y; count++;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }

    const area = count / (this.SAMPLE_W * this.SAMPLE_H);
    const now = performance.now();

    octx.clearRect(0, 0, overlay.width, overlay.height);

    if (count > 20) {
      const sx = overlay.width / this.SAMPLE_W, sy = overlay.height / this.SAMPLE_H;
      const bx = minX * sx, by = minY * sy, bwPx = (maxX - minX) * sx, bhPx = (maxY - minY) * sy;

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
      const normX = (0.5 - (rawCx / this.SAMPLE_W)) * 2;
      const normY = ((rawCy / this.SAMPLE_H) - 0.5) * 2;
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
    const cx = sumX / count, cy = sumY / count;
    const bw = (maxX - minX) || 1, bh = (maxY - minY) || 1;
    const fill = count / (bw * bh);

    this.gestureState.history.push({ x: cx, y: cy, area, bw, bh, fill, t: now });
    if (this.gestureState.history.length > 16) this.gestureState.history.shift();
    if (this.gestureState.history.length < 5) return;

    this.classifyGesture(bw, area, now);
  }

  private classifyGesture(bw: number, area: number, now: number): void {
    const hist = this.gestureState.history;
    const first = hist[0], last = hist[hist.length - 1];
    const dx = last.x - first.x, dy = last.y - first.y;
    const dt = (last.t - first.t) / 1000 || 0.001;
    const speedX = dx / dt, speedY = dy / dt;

    let signChanges = 0;
    for (let i = 2; i < hist.length; i++) {
      const d1 = hist[i - 1].x - hist[i - 2].x, d2 = hist[i].x - hist[i - 1].x;
      if (Math.sign(d1) !== 0 && Math.sign(d2) !== 0 && Math.sign(d1) !== Math.sign(d2)) signChanges++;
    }

    let gesture: string | null = null;
    if (area > 0.15 && Math.abs(speedX) < 22 && Math.abs(speedY) < 22) gesture = 'OPEN HAND';
    else if (signChanges >= 2 && Math.abs(speedX) > 8) gesture = 'WAVE';
    else if (speedX > 32) gesture = 'SWIPE RIGHT';
    else if (speedX < -32) gesture = 'SWIPE LEFT';
    else if (speedY < -32) gesture = 'RAISE';
    else if (area < 0.07 && bw < 30) gesture = 'FIST';

    if (gesture && (gesture !== this.gestureState.lastGesture || now - this.gestureState.lastGestureAt > 1000)) {
      this.gestureState.lastGesture = gesture;
      this.gestureState.lastGestureAt = now;
      this.reactToGesture(gesture);
    }
  }

  private reactToGesture(g: string): void {
    this.showGestureTag(g);
    this.addPulse();

    const now = performance.now();
    const reply = this.gestureReplies[g];

    if (!this.recognizing && now - this.lastSpokenGestureAt > 2400 && reply) {
      this.lastSpokenGestureAt = now;
      this.speak(reply);
    } else if (reply) {
      this.showTranscriptMsg('ASTRA', reply);
    }

    if (g === 'SWIPE RIGHT') {
      setTimeout(() => this.router.navigate(['/dashboard']), 1200);
    } else if (g === 'SWIPE LEFT') {
      setTimeout(() => this.router.navigate(['/market']), 1200);
    }
  }

  private camLoop = () => {
    this.analyzeFrame();
    this.camRAF = requestAnimationFrame(this.camLoop);
  };

  private async enableCamera(): Promise<void> {
    if (this.camStream) return;
    try {
      const video = this.camVideoRef?.nativeElement;
      if (!video) return;
      this.camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 240 } }
      });
      video.srcObject = this.camStream;
      await video.play();
      this.camPreviewVisible = true;
      this.cdr.detectChanges();
      this.syncOverlaySize();
      this.zone.runOutsideAngular(() => this.camLoop());
    } catch (e) {
      console.warn('Camera stream warning:', e);
      this.needClickToStart = true;
    }
  }

  private disableCamera(): void {
    if (this.camRAF) cancelAnimationFrame(this.camRAF);
    this.camRAF = null;
    if (this.camStream) { this.camStream.getTracks().forEach(t => t.stop()); this.camStream = null; }
    this.camPreviewVisible = false;
    this.gestureState.present = false;
    this.gestureState.history.length = 0;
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
