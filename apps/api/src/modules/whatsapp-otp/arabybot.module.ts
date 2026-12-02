import { Global, Module } from '@nestjs/common';
import { ArabyBotSettingsService } from './arabybot-settings.service';
import { ArabyBotService } from './arabybot.service';
import {
  ARABYBOT_HTTP_TRANSPORT,
  OTP_PROVIDER_TOKEN,
} from './otp-provider.interface';
import { OtpRateLimitService } from './otp-rate-limit.service';
import { WhatsAppOtpAdminController } from './whatsapp-otp-admin.controller';
import { WhatsAppOtpService } from './whatsapp-otp.service';

@Global()
@Module({
  controllers: [WhatsAppOtpAdminController],
  providers: [
    {
      provide: ARABYBOT_HTTP_TRANSPORT,
      useValue: undefined,
    },
    ArabyBotService,
    {
      provide: OTP_PROVIDER_TOKEN,
      useExisting: ArabyBotService,
    },
    ArabyBotSettingsService,
    OtpRateLimitService,
    WhatsAppOtpService,
  ],
  exports: [
    ArabyBotService,
    OTP_PROVIDER_TOKEN,
    ArabyBotSettingsService,
    OtpRateLimitService,
    WhatsAppOtpService,
  ],
})
export class ArabyBotModule {}
