import { Module } from '@nestjs/common';
import { ConfidenceCalibrationService } from './confidence-calibration.service';
import { ForecastCalibrationService } from './forecast-calibration.service';

@Module({
  providers: [ConfidenceCalibrationService, ForecastCalibrationService],
  exports: [ConfidenceCalibrationService, ForecastCalibrationService],
})
export class ConfidenceCalibrationModule {}
