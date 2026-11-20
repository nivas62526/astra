import { ChangeDetectorRef, NgZone } from '@angular/core';
import { Router } from '@angular/router';
import { JarvisService } from '../../core/services/jarvis.service';
import { AstraComponent } from './astra.component';

describe('AstraComponent camera and gesture guardrails', () => {
  let component: AstraComponent;
  let navigate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    navigate = vi.fn().mockResolvedValue(true);
    component = new AstraComponent(
      { runOutsideAngular: (fn: () => void) => fn() } as unknown as NgZone,
      { detectChanges: () => undefined } as ChangeDetectorRef,
      { navigate } as unknown as Router,
      {} as JarvisService,
    );
  });

  it('keeps gesture scanning off until the user explicitly enables it', async () => {
    expect(component.gestureScanEnabled).toBe(false);

    await component.toggleGestureScan();

    expect(component.gestureScanEnabled).toBe(false);
  });

  it('treats a detected gesture as visual feedback, never as a spoken or navigation command', () => {
    component.gestureScanEnabled = true;
    const showGestureTag = vi
      .spyOn(component as any, 'showGestureTag')
      .mockImplementation(() => undefined);
    const addPulse = vi.spyOn(component as any, 'addPulse').mockImplementation(() => undefined);
    const appendDebug = vi.spyOn(component as any, 'appendDebug').mockImplementation(() => undefined);
    const speak = vi.spyOn(component as any, 'speak').mockImplementation(() => undefined);

    (component as any).reactToGesture('SWIPE RIGHT');

    expect(showGestureTag).toHaveBeenCalledWith('SWIPE RIGHT');
    expect(addPulse).toHaveBeenCalledOnce();
    expect(appendDebug).toHaveBeenCalledWith(
      'Gesture candidate: SWIPE RIGHT. No command is executed automatically.',
    );
    expect(speak).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('suppresses gesture feedback while a voice turn is active', () => {
    component.gestureScanEnabled = true;
    (component as any).recognizing = true;
    const showGestureTag = vi.spyOn(component as any, 'showGestureTag');

    (component as any).reactToGesture('WAVE');

    expect(showGestureTag).not.toHaveBeenCalled();
  });

  it('maps explicit spoken camera and gesture commands to the intended local action', () => {
    expect((component as any).parseVisionVoiceAction('turn on camera')).toBe('camera-on');
    expect((component as any).parseVisionVoiceAction('camera on')).toBe('camera-on');
    expect((component as any).parseVisionVoiceAction('please turn the camera off')).toBe(
      'camera-off',
    );
    expect((component as any).parseVisionVoiceAction('enable gestures')).toBe('gestures-on');
    expect((component as any).parseVisionVoiceAction('disable gesture scanning')).toBe(
      'gestures-off',
    );
  });

  it('starts the camera through a spoken command without enabling gestures', async () => {
    const enableCamera = vi
      .spyOn(component as any, 'enableCamera')
      .mockResolvedValue(true);
    const speak = vi.spyOn(component as any, 'speak').mockImplementation(() => undefined);

    await (component as any).runVisionVoiceAction('camera-on');

    expect(enableCamera).toHaveBeenCalledOnce();
    expect(component.gestureScanEnabled).toBe(false);
    expect(speak).toHaveBeenCalledWith(
      'Camera preview is on. Gesture scanning remains off until you ask me to enable gestures.',
      'JARVIS',
    );
  });

  it('selects a named assistant only when its name is spoken', () => {
    expect((component as any).parseAgentInvocation('JARVIS, summarize the market')).toEqual({
      agent: 'JARVIS',
      message: 'summarize the market',
    });
    expect((component as any).parseAgentInvocation('hey FRIDAY open the calendar')).toEqual({
      agent: 'FRIDAY',
      message: 'open the calendar',
    });

    (component as any).activeAgent = 'FRIDAY';
    expect((component as any).parseAgentInvocation('what is next?')).toEqual({
      agent: 'FRIDAY',
      message: 'what is next?',
    });
  });
});

describe('AstraComponent hands-free listening', () => {
  let component: AstraComponent;
  let enableMic: any;

  beforeEach(() => {
    window.localStorage.removeItem('astra.voice.muted');
    component = new AstraComponent(
      { runOutsideAngular: (fn: () => void) => fn() } as unknown as NgZone,
      { detectChanges: () => undefined } as ChangeDetectorRef,
      { navigate: vi.fn().mockResolvedValue(true) } as unknown as Router,
      {} as JarvisService,
    );
    enableMic = vi.spyOn(component as any, 'enableMic').mockImplementation(function (
      this: any,
    ) {
      this.recognizing = true;
      this.engine.mode = 'listening';
    });
    vi.spyOn(component as any, 'getSpeechRecognitionConstructor').mockReturnValue(
      function FakeSpeechRecognition() {},
    );
  });

  afterEach(() => {
    (component as any).disableMic();
    window.localStorage.removeItem('astra.voice.muted');
    vi.restoreAllMocks();
  });

  it('resumes listening automatically after a spoken reply', () => {
    (component as any).engine.mode = 'speaking';

    (component as any).onSpeechComplete();

    expect(enableMic).toHaveBeenCalledOnce();
    expect((component as any).engine.mode).toBe('listening');
  });

  it('does not resume while the microphone is muted', () => {
    component.voiceMuted = true;

    (component as any).onSpeechComplete();

    expect(enableMic).not.toHaveBeenCalled();
    expect(component.currentModeText).toBe('MIC OFF');
  });

  it('does not open the microphone while a reply is in flight', () => {
    (component as any).respondingToJarvis = true;

    (component as any).resumeListening();

    expect(enableMic).not.toHaveBeenCalled();
  });

  it('does not open the microphone while a reply is playing', () => {
    (component as any).engine.mode = 'speaking';

    (component as any).resumeListening();

    expect(enableMic).not.toHaveBeenCalled();
  });

  it('toggles continuous listening and persists the preference', () => {
    const disableMic = vi
      .spyOn(component as any, 'disableMic')
      .mockImplementation(() => undefined);

    component.toggleVoiceMute();
    expect(component.voiceMuted).toBe(true);
    expect(window.localStorage.getItem('astra.voice.muted')).toBe('true');
    expect(disableMic).toHaveBeenCalledOnce();

    component.toggleVoiceMute();
    expect(component.voiceMuted).toBe(false);
    expect(window.localStorage.getItem('astra.voice.muted')).toBe('false');
    expect(enableMic).toHaveBeenCalledOnce();
  });

  it('keeps listening armed on a transient no-speech error instead of click-to-record', () => {
    let recognition: any;
    const FakeSpeechRecognition = function (this: any) {
      recognition = this;
      this.start = vi.fn();
      this.stop = vi.fn();
    };
    vi.spyOn(component as any, 'getSpeechRecognitionConstructor').mockReturnValue(
      FakeSpeechRecognition,
    );
    const startFallback = vi
      .spyOn(component as any, 'startFallbackRecording')
      .mockResolvedValue(undefined);

    (component as any).recognition = (component as any).buildRecognition();
    (component as any).recognizing = true;

    recognition.onerror({ error: 'no-speech' });

    expect(startFallback).not.toHaveBeenCalled();
    expect((component as any).recognizing).toBe(true);
  });
});
