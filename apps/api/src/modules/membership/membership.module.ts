import { Module } from '@nestjs/common';
import { EasykashClient } from './easykash.client';
import { KashierClient } from './kashier.client';
import { MembershipController } from './membership.controller';
import { MembershipService } from './membership.service';
import { PAYMENT_GATEWAY_PROVIDER } from './payment-gateway.interface';
import { PaymentSettingsService } from './payment-settings.service';
import { PaymobClient } from './paymob.client';
import { Sha7nawyClient } from './sha7nawy.client';

@Module({
  controllers: [MembershipController],
  providers: [
    MembershipService,
    PaymobClient,
    KashierClient,
    Sha7nawyClient,
    EasykashClient,
    PaymentSettingsService,
    {
      provide: PAYMENT_GATEWAY_PROVIDER,
      useExisting: PaymobClient,
    },
  ],
  exports: [
    MembershipService,
    PaymobClient,
    KashierClient,
    Sha7nawyClient,
    EasykashClient,
    PaymentSettingsService,
    PAYMENT_GATEWAY_PROVIDER,
  ],
})
export class MembershipModule {}
