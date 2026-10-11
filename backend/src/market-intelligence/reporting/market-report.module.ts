import { Module } from '@nestjs/common';
import { MarketReportService } from './market-report.service';

@Module({ providers: [MarketReportService], exports: [MarketReportService] })
export class MarketReportModule {}
