import { Module } from '@nestjs/common';
import { DesktopChannelGateway } from './desktop-channel.gateway';
import { DesktopChannelService } from './desktop-channel.service';
import { AuditModule } from '../../audit/audit.module';
import { DatabaseModule } from '../../database/database.module';
import { IdentityModule } from '../../identity/identity.module';
import { CommonModule } from '../../common/common.module';

/**
 * DesktopChannelModule
 *
 * Provides the WebSocket gateway and session-registry service for the
 * backend → desktop push channel.
 *
 * Exports DesktopChannelService so AutomationModule can inject it into
 * the WorkflowExecutorService handler registration.
 */
@Module({
  imports: [DatabaseModule, AuditModule, IdentityModule, CommonModule],
  providers: [DesktopChannelGateway, DesktopChannelService],
  exports: [DesktopChannelService],
})
export class DesktopChannelModule {}
