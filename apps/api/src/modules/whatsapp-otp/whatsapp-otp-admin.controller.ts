import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ExactSuperAdmin, CurrentUser, RequirePermissions, Roles, type AuthenticatedContextUser } from '../../core/decorators';
import { CsrfGuard, RolesGuard, SessionAuthGuard } from '../../core/guards';
import { ArabyBotSettingsService } from './arabybot-settings.service';
import { WhatsAppOtpService } from './whatsapp-otp.service';

@ApiTags('Admin Integrations - ArabyBot WhatsApp OTP')
@ExactSuperAdmin()
@Controller('admin/integrations/whatsapp-otp')
@UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
@Roles('ADMIN', 'ACADEMY_MANAGER')
@RequirePermissions('settings.manage')
export class WhatsAppOtpAdminController {
  constructor(
    @Inject(ArabyBotSettingsService) private readonly settings: ArabyBotSettingsService,
    @Inject(WhatsAppOtpService) private readonly otp: WhatsAppOtpService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get masked ArabyBot WhatsApp OTP settings, status, and policies' })
  getSettings() {
    return this.settings.getSettingsForAdmin();
  }

  @Put()
  @ApiOperation({ summary: 'Update ArabyBot WhatsApp OTP credentials (AES-256-GCM), limits, and policies' })
  updateSettings(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.settings.updateSettingsForAdmin(admin, body, req.ip);
  }

  @Post('test-connection')
  @ApiOperation({ summary: 'Test live connectivity against official ArabyBot /ping endpoint' })
  testConnection(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.settings.testConnectionForAdmin(admin, req.ip, body);
  }

  @Post('test-send')
  @ApiOperation({ summary: 'Send a live WhatsApp OTP test message using configured ArabyBot credentials' })
  testSend(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.otp.sendAdminTestOtp(admin, body, req.ip);
  }

  @Post('test-verify')
  @ApiOperation({ summary: 'Verify a live WhatsApp OTP test challenge against ArabyBot' })
  testVerify(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.otp.verifyAdminTestOtp(admin, body, req.ip);
  }

  @Post('test-resend')
  @ApiOperation({ summary: 'Resend a live WhatsApp OTP test challenge through ArabyBot' })
  testResend(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.otp.resendAdminTestOtp(admin, body, req.ip);
  }

  @Get('test-status/:challengeToken')
  @ApiOperation({ summary: 'Query real-time status from ArabyBot /status/{request_id} for an admin test challenge' })
  testStatus(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('challengeToken') challengeToken: string,
  ) {
    return this.otp.checkTestStatusForAdmin(admin, challengeToken);
  }

  @Get('monitoring')
  @ApiOperation({ summary: 'Get WhatsApp OTP usage analytics, daily/monthly counts, activity, and provider errors' })
  getMonitoring(@Query('limit') limit?: string) {
    return this.otp.getUsageMonitoringForAdmin(limit ? Number(limit) : 30);
  }
}
