import { Module } from '@nestjs/common';
import { UeidModule } from './ueid/ueid.module';
import { RequestContextModule } from './request-context/request-context.module';

/**
 * CommonModule — barrel that re-exports shared infrastructure modules.
 * Import this in feature modules that need UeidService, RequestContextService, etc.
 */
@Module({
  imports: [UeidModule, RequestContextModule],
  exports: [UeidModule, RequestContextModule],
})
export class CommonModule {}
