import {
  BadRequestException,
  Body,
  Header,
  UnauthorizedException,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { ElectronicPaymentGatewayKey } from '@bosla/shared';
import {
  AuthenticatedContextUser,
  CurrentUser,
  SkipCsrf,
} from '../../core/decorators';
import { CsrfGuard, SessionAuthGuard } from '../../core/guards';
import { MembershipService } from './membership.service';

@ApiTags('Memberships & Multi-Gateway Payments')
@Controller()
export class MembershipController {
  constructor(@Inject(MembershipService) private readonly membership: MembershipService) {}

  @Get('payments/config')
  @ApiOperation({ summary: 'Public active payment gateway configuration, currency, mode, and enabled payment methods' })
  getPaymentGatewayConfig() {
    return this.membership.getPublicPaymentGatewayConfig();
  }

  @Get('memberships/plans')
  @ApiOperation({ summary: 'List public active monthly and annual membership plans' })
  listPlans() {
    return this.membership.listPublicPlans();
  }

  @Get('memberships/me')
  @UseGuards(SessionAuthGuard)
  @ApiOperation({ summary: 'Get authenticated student active subscription, entitlements, and transactions' })
  getMyMembership(@CurrentUser() user: AuthenticatedContextUser) {
    return this.membership.getMyMembershipSummary(user.id);
  }

  @Post('memberships/checkout/preview')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @ApiOperation({ summary: 'Preview membership subscription price with optional coupon discount' })
  previewCheckout(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: { planId: string; couponCode?: string | null },
  ) {
    return this.membership.previewMembershipCheckout(user.id, body?.planId, body?.couponCode);
  }

  @Post('memberships/checkout')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @ApiOperation({ summary: 'Initialize checkout for monthly or annual membership using active gateway' })
  initiateCheckout(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body()
    body: {
      planId: string;
      couponCode?: string | null;
      gateway?: ElectronicPaymentGatewayKey;
      locale?: 'ar' | 'en';
    },
  ) {
    return this.membership.initiateCheckout(
      user.id,
      body.planId,
      body?.couponCode,
      body?.gateway,
      body?.locale,
    );
  }

  @Post('memberships/checkout-item/preview')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @ApiOperation({ summary: 'Preview standalone Course, Learning Path, or Diploma price with optional coupon discount' })
  previewItemCheckout(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: unknown,
  ) {
    return this.membership.previewDirectItemCheckout(user.id, body);
  }

  @Post('memberships/checkout-item')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @ApiOperation({ summary: 'Initialize standalone checkout for a specific Course, Learning Path, or Diploma' })
  initiateItemCheckout(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: unknown,
  ) {
    return this.membership.initiateDirectItemCheckout(user.id, body);
  }

  @Get('memberships/transactions/:merchantOrderId')
  @UseGuards(SessionAuthGuard)
  @ApiOperation({ summary: 'Verify backend transaction status (never trust browser query flags alone)' })
  getTransactionStatus(
    @CurrentUser() user: AuthenticatedContextUser,
    @Param('merchantOrderId') merchantOrderId: string,
  ) {
    return this.membership.getTransactionStatus(user.id, merchantOrderId);
  }

  @Post('memberships/subscriptions/:id/cancel')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @ApiOperation({ summary: 'Cancel subscription renewal / schedule end of period cancellation' })
  cancelSubscription(
    @CurrentUser() user: AuthenticatedContextUser,
    @Param('id') id: string,
  ) {
    return this.membership.cancelSubscription(user.id, id);
  }

  @Post('payments/paymob/webhook')
  @SkipCsrf()
  @ApiOperation({ summary: 'Authenticated & idempotent Paymob transaction webhook' })
  handlePaymobWebhook(
    @Body() payload: Record<string, any>,
    @Query('hmac') hmac?: string,
  ) {
    return this.membership.processPaymobWebhook(payload, hmac);
  }

  @Post('payments/kashier/webhook')
  @SkipCsrf()
  @HttpCode(200)
  @ApiOperation({ summary: 'Authenticated & idempotent Kashier payment webhook (HMAC-SHA256)' })
  handleKashierWebhook(
    @Body() payload: Record<string, any>,
    @Headers('x-kashier-signature') signature?: string,
  ) {
    return this.membership.processKashierWebhook(payload, signature);
  }

  @Post('payments/sha7nawy/webhook')
  @SkipCsrf()
  @HttpCode(200)
  @ApiOperation({ summary: 'Authenticated & idempotent Sha7nawy Gate webhook (HMAC-SHA256 + link verification)' })
  handleSha7nawyWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Body() payload: Record<string, any>,
    @Headers('x-sha7nawy-signature-256') signatureHeader?: string,
    @Headers('x-sha7nawy-event') eventHeader?: string,
    @Headers('x-sha7nawy-delivery') deliveryHeader?: string,
  ) {
    return this.membership.processSha7nawyWebhook({
      rawBody: req.rawBody,
      payload,
      signatureHeader,
      eventHeader,
      deliveryHeader,
    });
  }

  // EasyKash also checks the callback URL with a bare GET during setup.
  @Get(['payments/easykash/webhook', 'commerce/webhooks/easykash'])
  @SkipCsrf()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'EasyKash callback reachability and signed GET notifications' })
  async receiveEasykashCallback(@Query() query: Record<string, unknown>) {
    if (!Object.keys(query).length) return { ok: true };
    if (!query.signatureHash) throw new UnauthorizedException('توقيع إشعار EasyKash مطلوب');
    const payload: Record<string, string> = {};
    for (const key of ['ProductCode', 'Amount', 'ProductType', 'PaymentMethod', 'status',
      'easykashRef', 'customerReference', 'signatureHash']) {
      const value = query[key];
      if (typeof value !== 'string' || !value.trim()) {
        throw new BadRequestException('بيانات إشعار EasyKash غير مكتملة');
      }
      payload[key] = value;
    }
    await this.membership.processEasykashWebhook(payload);
    return { ok: true };
  }

  @Post('payments/easykash/webhook')
  @SkipCsrf()
  @HttpCode(200)
  @ApiOperation({ summary: 'Authenticated & idempotent EasyKash webhook (HMAC-SHA512 signatureHash)' })
  handleEasykashWebhook(@Body() payload: Record<string, any>) {
    return this.membership.processEasykashWebhook(payload);
  }

  @Post('payments/paymob/sandbox-simulate')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @ApiOperation({ summary: 'Sandbox-only payment test trigger routed through HMAC webhook verification' })
  simulateSandbox(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: { merchantOrderId: string; outcome: 'PAID' | 'FAILED' },
  ) {
    return this.membership.triggerSandboxOutcome(user.id, body.merchantOrderId, body.outcome);
  }
}
