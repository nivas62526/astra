import { Test, TestingModule } from '@nestjs/testing';
import { DesktopChannelGateway } from './desktop-channel.gateway';
import { DesktopChannelService } from './desktop-channel.service';
import { WebSocket } from 'ws';

// ─── Mock service ─────────────────────────────────────────────────────────────

const mockChannelService = {
  onConnect: jest.fn(),
  onDisconnect: jest.fn(),
  register: jest.fn(),
  handleReport: jest.fn(),
  registerSocket: jest.fn(),
  deregisterSocket: jest.fn(),
};

function makeClient(id?: string): WebSocket & { id?: string } {
  return {
    id,
    readyState: WebSocket.OPEN,
    send: jest.fn(),
  } as unknown as WebSocket & { id?: string };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('DesktopChannelGateway', () => {
  let gateway: DesktopChannelGateway;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DesktopChannelGateway,
        { provide: DesktopChannelService, useValue: mockChannelService },
      ],
    }).compile();

    gateway = module.get<DesktopChannelGateway>(DesktopChannelGateway);
  });

  // ─── Connection lifecycle ──────────────────────────────────────────────────

  it('handleConnection assigns a socketId and calls registerSocket + onConnect', () => {
    const client = makeClient();
    gateway.handleConnection(client);
    expect(client.id).toBeDefined();
    expect(mockChannelService.registerSocket).toHaveBeenCalledWith(client.id, client);
    expect(mockChannelService.onConnect).toHaveBeenCalledWith(client.id);
  });

  it('handleDisconnect calls onDisconnect and deregisterSocket', () => {
    const client = makeClient('socket-1');
    gateway.handleDisconnect(client);
    expect(mockChannelService.onDisconnect).toHaveBeenCalledWith('socket-1');
    expect(mockChannelService.deregisterSocket).toHaveBeenCalledWith('socket-1');
  });

  it('handleDisconnect is a no-op when client has no id', () => {
    const client = makeClient(undefined);
    expect(() => gateway.handleDisconnect(client)).not.toThrow();
    expect(mockChannelService.onDisconnect).not.toHaveBeenCalled();
  });

  // ─── REGISTER ─────────────────────────────────────────────────────────────

  describe('handleRegister()', () => {
    it('sends DISPATCH_ACK with status REGISTERED on success', async () => {
      mockChannelService.register.mockResolvedValue({ ok: true });
      const client = makeClient('socket-1');
      await gateway.handleRegister(client, {
        type: 'REGISTER',
        correlationId: 'corr-1',
        payload: { actorUeid: 'USR-1', deviceUeid: 'DEV-1', supportedActions: ['LOCK_SCREEN'] },
      });
      expect(client.send).toHaveBeenCalledWith(
        expect.stringContaining('"status":"REGISTERED"'),
      );
    });

    it('sends ERROR when service returns ok:false', async () => {
      mockChannelService.register.mockResolvedValue({ ok: false, code: 'FORBIDDEN', reason: 'No permission' });
      const client = makeClient('socket-1');
      await gateway.handleRegister(client, {
        type: 'REGISTER',
        correlationId: 'corr-2',
        payload: { actorUeid: 'USR-1', deviceUeid: 'DEV-1', supportedActions: [] },
      });
      const sent = JSON.parse((client.send as jest.Mock).mock.calls[0][0]);
      expect(sent.type).toBe('ERROR');
      expect(sent.payload.code).toBe('FORBIDDEN');
    });

    it('sends BAD_REQUEST when payload is missing required fields', async () => {
      const client = makeClient('socket-1');
      await gateway.handleRegister(client, {
        type: 'REGISTER',
        payload: { actorUeid: 'USR-1' } as never,
      });
      const sent = JSON.parse((client.send as jest.Mock).mock.calls[0][0]);
      expect(sent.type).toBe('ERROR');
      expect(sent.payload.code).toBe('BAD_REQUEST');
    });
  });

  // ─── EXECUTION_REPORT ─────────────────────────────────────────────────────

  describe('handleReport()', () => {
    it('sends DISPATCH_ACK with status REPORT_ACCEPTED on success', async () => {
      mockChannelService.handleReport.mockResolvedValue({ accepted: true });
      const client = makeClient('socket-1');
      await gateway.handleReport(client, {
        type: 'EXECUTION_REPORT',
        correlationId: 'corr-3',
        payload: { taskUeid: 'ATASK-1', executionUeid: 'AEXEC-1', success: true },
      });
      const sent = JSON.parse((client.send as jest.Mock).mock.calls[0][0]);
      expect(sent.type).toBe('DISPATCH_ACK');
      expect(sent.payload.status).toBe('REPORT_ACCEPTED');
    });

    it('sends ERROR when report is rejected', async () => {
      mockChannelService.handleReport.mockResolvedValue({ accepted: false, reason: 'Not pending.' });
      const client = makeClient('socket-1');
      await gateway.handleReport(client, {
        type: 'EXECUTION_REPORT',
        payload: { taskUeid: 'ATASK-1', executionUeid: 'AEXEC-1', success: false },
      });
      const sent = JSON.parse((client.send as jest.Mock).mock.calls[0][0]);
      expect(sent.type).toBe('ERROR');
      expect(sent.payload.code).toBe('REPORT_REJECTED');
    });

    it('sends BAD_REQUEST when payload is malformed', async () => {
      const client = makeClient('socket-1');
      await gateway.handleReport(client, {
        type: 'EXECUTION_REPORT',
        payload: { taskUeid: 'ATASK-1' } as never,
      });
      const sent = JSON.parse((client.send as jest.Mock).mock.calls[0][0]);
      expect(sent.type).toBe('ERROR');
      expect(sent.payload.code).toBe('BAD_REQUEST');
    });
  });
});
