import { Module } from '@nestjs/common';
import { IntegrationsMailModule } from '../integrations-mail/integrations-mail.module';
import { VideoModule } from '../video/video.module';
import { CareersController } from './careers.controller';
import { CareersService } from './careers.service';

@Module({
  imports: [VideoModule, IntegrationsMailModule],
  controllers: [CareersController],
  providers: [CareersService],
  exports: [CareersService],
})
export class CareersModule {}
