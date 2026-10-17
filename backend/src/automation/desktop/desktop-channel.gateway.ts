import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { WebSocket } from 'ws';
import { DesktopChannelService } from './desktop-channel.service';
import {
  ExecutionReportPayload,
  RegisterPayload,
  WS_MESSAGE_TYPE,
  WsErrorPayload,
} from './desktop-channel.types';
import type { WsEnvelope } from './desktop-channel.types';

/**
 * DesktopChannelGateway
 *
 * WebSocket gateway that desktop ASTRA agents connect to.
 * Path: ws://<host>/ws/automation
 *
 * Message flow:
 *   1. Desktop connects    → handleConnection() — socket is registered but NOT yet authenticated
 *   2. Desktop → REGISTER  → handleRegister()   — identity + device verified; session created
 *   3. Backend → DISPATCH  → via DesktopChannelService.dispatch() (called from WorkflowExecutor)
 *   4. Desktop → EXECUTION_REPORT → handleReport() — result recorded; timeout cancelled
 *   5. Desktop disconnects → handleDisconnect() — session + pending executions cleaned up
 *
 * The gateway is pure transport. All business logic (identity checks, approval
 * enforcement, state transitions) lives in DesktopChannelService or
 * AutomationTaskService.
 */
@WebSocketGateway({ path: '/ws/automation', transports: ['websocket'] })
export class DesktopChannelGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(DesktopChannelGateway.name);

  constructor(private readonly channelService: DesktopChannelService) {}

  // ─── Connection lifecycle ────────────────────────────────────────────────

  handleConnection(client: WebSocket & { id?: string }): void {
    client.id = this.generateSocketId();
    this.channelService.registerSocket(client.id, client);
    this.channelService.onConnect(client.id);
    this.logger.debug(`Connection opened: socketId=${client.id}`);
  }

  handleDisconnect(client: WebSocket & { id?: string }): void {
    if (client.id) {
      this.channelService.onDisconnect(client.id);
      this.channelService.deregisterSocket(client.id);
    }
  }

  // ─── REGISTER ───────────────────────────────────────────────────────────

  @SubscribeMessage(WS_MESSAGE_TYPE.REGISTER)
  async handleRegister(
    @ConnectedSocket() client: WebSocket & { id?: string },
    @MessageBody() envelope: WsEnvelope<RegisterPayload>,
  ): Promise<void> {
    if (!client.id) {
      this.sendError(client, 'INTERNAL', 'Socket has no assigned ID.', envelope?.correlationId);
      return;
    }

    const payload = envelope?.payload;
    if (
      !payload?.actorUeid ||
      !payload?.deviceUeid ||
      !Array.isArray(payload?.supportedActions)
    ) {
      this.sendError(
        client,
        'BAD_REQUEST',
        'REGISTER requires actorUeid, deviceUeid, and supportedActions[].',
        envelope?.correlationId,
      );
      return;
    }

    const result = await this.channelService.register(client.id, payload);

    if (!result.ok) {
      this.sendError(client, result.code, result.reason, envelope?.correlationId);
      this.logger.warn(`REGISTER rejected socket=${client.id}: [${result.code}] ${result.reason}`);
      return;
    }

    this.send(client, {
      type: WS_MESSAGE_TYPE.DISPATCH_ACK,
      correlationId: envelope?.correlationId,
      payload: { status: 'REGISTERED', deviceUeid: payload.deviceUeid },
    });

    this.logger.log(`REGISTER accepted: socket=${client.id} device=${payload.deviceUeid}`);
  }

  // ─── EXECUTION_REPORT ───────────────────────────────────────────────────

  @SubscribeMessage(WS_MESSAGE_TYPE.EXECUTION_REPORT)
  async handleReport(
    @ConnectedSocket() client: WebSocket & { id?: string },
    @MessageBody() envelope: WsEnvelope<ExecutionReportPayload>,
  ): Promise<void> {
    if (!client.id) {
      this.sendError(client, 'INTERNAL', 'Socket has no assigned ID.', envelope?.correlationId);
      return;
    }

    const payload = envelope?.payload;
    if (
      !payload?.taskUeid ||
      !payload?.executionUeid ||
      typeof payload?.success !== 'boolean'
    ) {
      this.sendError(
        client,
        'BAD_REQUEST',
        'EXECUTION_REPORT requires taskUeid, executionUeid, and success (boolean).',
        envelope?.correlationId,
      );
      return;
    }

    const result = await this.channelService.handleReport(client.id, payload);

    if (!result.accepted) {
      this.sendError(client, 'REPORT_REJECTED', result.reason, envelope?.correlationId);
      this.logger.warn(`Report rejected socket=${client.id}: ${result.reason}`);
      return;
    }

    this.send(client, {
      type: WS_MESSAGE_TYPE.DISPATCH_ACK,
      correlationId: envelope?.correlationId,
      payload: { status: 'REPORT_ACCEPTED', executionUeid: payload.executionUeid },
    });
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  private send(client: WebSocket, envelope: WsEnvelope): void {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(envelope));
    }
  }

  private sendError(
    client: WebSocket,
    code: string,
    message: string,
    correlationId?: string,
  ): void {
    const envelope: WsEnvelope<WsErrorPayload> = {
      type: WS_MESSAGE_TYPE.ERROR,
      correlationId,
      payload: { code, message },
    };
    this.send(client, envelope);
  }

  private generateSocketId(): string {
    return `dsk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
}
