import { Module } from '@nestjs/common';

import { EvidenceFusionService } from './evidence-fusion.service';

@Module({
  providers: [EvidenceFusionService],
  exports: [EvidenceFusionService],
})
export class EvidenceFusionModule {}
