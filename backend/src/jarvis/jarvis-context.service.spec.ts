jest.mock('../events/event-bus.service', () => ({
  EventBusService: jest.fn(),
}));

import { JarvisContextService } from './jarvis-context.service';

describe('JarvisContextService', () => {
  it('keeps the most recent bounded conversation context in chronological order', async () => {
    const messageService = {
      findAll: jest.fn().mockResolvedValue(
        Array.from({ length: 14 }, (_, index) => ({
          ueid: `MSG-${index + 1}`,
          role: index.isEven ? 'user' : 'assistant',
          content: `message ${index + 1}`,
          createdAt: new Date(
            `2026-01-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
          ),
        })),
      ),
    };
    const service = new JarvisContextService(messageService as never);

    await expect(service.build('USR-001', 'CON-001')).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ueid: 'MSG-3', content: 'message 3' }),
        expect.objectContaining({ ueid: 'MSG-14', content: 'message 14' }),
      ]),
    );

    expect(messageService.findAll).toHaveBeenCalledWith('USR-001', 'CON-001');

    const context = await service.build('USR-001', 'CON-001');
    expect(context).toHaveLength(12);
    expect(context[0].ueid).toBe('MSG-3');
    expect(context[context.length - 1].ueid).toBe('MSG-14');
  });
});
