// Prevent ESM parse errors from @nestjs/event-emitter in Jest's CJS transform.
jest.mock('@nestjs/event-emitter', () => ({
  EventEmitter2: class EventEmitter2 {},
}));

import { AutomationController } from './automation.controller';
import { AutomationTaskService } from './automation-task.service';

describe('AutomationController response contract', () => {
  const task = {
    ueid: 'ATASK-001',
    status: 'PENDING_APPROVAL',
    actionType: 'OPEN_APPLICATION',
    summary: 'Open Notepad',
    createdAt: new Date('2026-11-16T00:00:00.000Z'),
  };
  const service = {
    create: jest.fn(),
    findAll: jest.fn(),
    findByUeid: jest.fn(),
    approve: jest.fn(),
    reject: jest.fn(),
    cancel: jest.fn(),
  };
  const controller = new AutomationController(
    service as unknown as AutomationTaskService,
  );

  beforeEach(() => jest.clearAllMocks());

  it('returns raw handler data for the global response envelope', async () => {
    service.create.mockResolvedValue(task);
    await expect(
      controller.create('USR-001', {
        actionType: 'OPEN_APPLICATION',
        summary: 'Open Notepad',
      }),
    ).resolves.toEqual({
      taskUeid: 'ATASK-001',
      status: 'PENDING_APPROVAL',
      actionType: 'OPEN_APPLICATION',
      summary: 'Open Notepad',
      createdAt: task.createdAt,
    });
  });

  it('does not nest list responses inside a second success/data envelope', async () => {
    service.findAll.mockResolvedValue([task]);
    await expect(controller.findAll('USR-001')).resolves.toEqual([task]);
  });

  it('returns the terminal task status for lifecycle changes', async () => {
    service.approve.mockResolvedValue({
      ueid: 'ATASK-001',
      status: 'APPROVED',
    });
    await expect(controller.approve('ATASK-001', 'USR-001')).resolves.toEqual({
      taskUeid: 'ATASK-001',
      status: 'APPROVED',
    });
  });
});
