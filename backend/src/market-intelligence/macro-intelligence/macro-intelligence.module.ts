import { Module } from '@nestjs/common';
import { MacroIntelligenceService } from './macro-intelligence.service';

@Module({
  providers: [MacroIntelligenceService],
  exports: [MacroIntelligenceService],
})
export class MacroIntelligenceModule {}
