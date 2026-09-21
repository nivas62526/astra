import { Global, Module } from '@nestjs/common';
import { UeidService } from './ueid.service';

@Global()
@Module({
  providers: [UeidService],
  exports: [UeidService],
})
export class UeidModule {}