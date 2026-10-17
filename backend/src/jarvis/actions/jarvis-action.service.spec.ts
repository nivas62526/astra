jest.mock('../../events/event-bus.service', () => ({
  EventBusService: jest.fn(),
}));

import { JarvisActionService } from './jarvis-action.service';

describe('JarvisActionService', () => {
  it('always previews an action without executing it', async () => {
    const ueidService = { generate: jest.fn().mockReturnValue('JACT-001') };
    const auditService = { record: jest.fn() };
    const eventBus = { publish: jest.fn() };
    const service = new JarvisActionService(
      ueidService as never,
      auditService as never,
      eventBus as never,
    );

    await expect(
      service.preview({
        type: 'OPEN_APPLICATION',
        summary: 'Open the calendar application',
        parameters: { application: 'calendar' },
      }),
    ).resolves.toMatchObject({
      actionUeid: 'JACT-001',
      status: 'CONFIRMATION_REQUIRED',
      executionAvailable: false,
      type: 'OPEN_APPLICATION',
    });

    expect(eventBus.publish).toHaveBeenCalledWith(
      'jarvis.action.previewed',
      expect.objectContaining({ executionAvailable: false }),
    );
  });
});
