import { Module } from '@nestjs/common';

import { JarvisModule } from '../jarvis/jarvis.module';
import { DevelopmentAutomationProvisionerService } from './development-automation-provisioner.service';

@Module({
  imports: [JarvisModule],
  providers: [DevelopmentAutomationProvisionerService],
  exports: [DevelopmentAutomationProvisionerService],
})
export class DevelopmentProvisioningModule {}
