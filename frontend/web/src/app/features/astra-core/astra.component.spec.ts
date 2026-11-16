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
