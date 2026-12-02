import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  AllowPendingEnrollment,
  AuthenticatedContextUser,
  CurrentUser,
  SkipCsrf,
} from '../../core/decorators';
import {
  CsrfGuard,
  SESSION_COOKIE_NAME,
  SessionAuthGuard,
} from '../../core/guards';
import { isRequestHttps } from '../../core/http-security.helper';
import { AuthService } from './auth.service';

@ApiTags('Authentication, WebAuthn Passkeys & Non-OTP Recovery')
@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  private setSessionCookie(
    req: Request,
    res: Response,
    rawToken: string,
    expiresAt: Date,
  ) {
    res.cookie(SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isRequestHttps(req),
      expires: expiresAt,
      path: '/',
    });
  }

  private clearSessionCookie(req: Request, res: Response) {
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isRequestHttps(req),
      path: '/',
    });
  }

  @Get('me')
  @UseGuards(SessionAuthGuard)
  @AllowPendingEnrollment()
  @ApiOperation({ summary: 'Get authenticated session user details and CSRF token' })
  async getMe(@CurrentUser() user: AuthenticatedContextUser) {
    const profile = await this.authService.getSessionUserDetails(user.id);
    return {
      user: profile,
      csrfToken: user.csrfSecret,
      requiresPasskeyEnrollment: profile.status === 'ENROLLMENT_PENDING',
      lastRecentAuthAt: user.lastRecentAuthAt,
    };
  }

  @Get('providers')
  @SkipCsrf()
  @ApiOperation({ summary: 'Get runtime-enabled login & verification capabilities' })
  getAuthProviders() {
    return this.authService.getAuthCapabilities();
  }

  @Get('google/redirect')
  @SkipCsrf()
  @ApiOperation({ summary: 'Start Google OAuth2 authorization code redirect flow using runtime config' })
  async googleRedirect(
    @Query('next') nextPath: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const origin = req.headers.origin || `${req.protocol}://${req.get('host')}`;
    const { url, stateCookieToken } = await this.authService.startGoogleOAuthRedirect(
      origin,
      nextPath || '/student',
    );
    res.cookie('bosla_oauth_state', stateCookieToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isRequestHttps(req),
      maxAge: 10 * 60 * 1000,
      path: '/',
    });
    return res.redirect(url);
  }

  @Get('google/callback')
  @SkipCsrf()
  @ApiOperation({ summary: 'Google OAuth2 authorization code callback handler' })
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') oauthError: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const webOrigin = (process.env.WEB_PUBLIC_URL || process.env.APP_URL || '').replace(/\/$/, '');
    const stateCookieToken = req.cookies?.['bosla_oauth_state'] as string | undefined;
    res.clearCookie('bosla_oauth_state', {
      httpOnly: true,
      sameSite: 'lax',
      secure: isRequestHttps(req),
      path: '/',
    });
    if (oauthError) {
      return res.redirect(`${webOrigin}/login?googleError=${encodeURIComponent(oauthError)}`);
    }
    const origin = req.headers.origin || `${req.protocol}://${req.get('host')}`;
    try {
      const result = await this.authService.handleGoogleOAuthCallback({
        code,
        state,
        stateCookieToken,
        requestOrigin: origin,
        ip: req.ip,
        ua: req.headers['user-agent'],
      });
      this.setSessionCookie(req, res, result.rawToken, result.expiresAt);
      return res.redirect(`${webOrigin}${result.nextPath}`);
    } catch (err: any) {
      return res.redirect(
        `${webOrigin}/login?googleError=${encodeURIComponent(err?.message || 'google_auth_failed')}`,
      );
    }
  }

  @Post('google')
  @SkipCsrf()
  @ApiOperation({ summary: 'Option A: Authenticate or auto-create student account via Google OIDC (no OTP/password)' })
  async googleAuth(
    @Body() body: { credential: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.authenticateWithGoogle(
      body,
      req.ip,
      req.headers['user-agent'],
    );
    this.setSessionCookie(req, res, result.rawToken, result.expiresAt);
    return {
      user: result.user,
      csrfToken: result.csrfSecret,
      isNewAccount: result.isNewAccount,
      requiresPasskeyEnrollment: result.requiresPasskeyEnrollment,
    };
  }

  @Post('login/email')
  @SkipCsrf()
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @ApiOperation({ summary: 'Log in with verified email and password' })
  async loginEmail(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.loginWithEmail(
      body,
      req.ip,
      req.headers['user-agent'],
    );
    this.setSessionCookie(req, res, result.rawToken, result.expiresAt);
    return {
      user: result.user,
      csrfToken: result.csrfSecret,
      requiresPasskeyEnrollment: result.requiresPasskeyEnrollment,
    };
  }

  @Post('email/verify/request')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @AllowPendingEnrollment()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Send single-use email verification link to current user email' })
  requestEmailVerification(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const origin = req.headers.origin || `${req.protocol}://${req.get('host')}`;
    return this.authService.requestEmailVerification(user.id, body, origin, req.ip);
  }

  @Post('email/verify/confirm')
  @SkipCsrf()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Confirm single-use email verification token' })
  confirmEmailVerification(@Body() body: unknown, @Req() req: Request) {
    return this.authService.confirmEmailVerification(body, req.ip);
  }

  @Post('register/phone')
  @SkipCsrf()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Option B: Register student with mobile (E.164) + Argon2id password, optionally requiring WhatsApp OTP per admin policy' })
  async registerPhone(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.registerWithPhone(
      body,
      req.ip,
      req.headers['user-agent'],
    );
    if ('requiresPhoneOtp' in result && result.requiresPhoneOtp) {
      return result;
    }
    this.setSessionCookie(req, res, result.rawToken, result.expiresAt);
    return {
      requiresPhoneOtp: false,
      user: result.user,
      csrfToken: result.csrfSecret,
      requiresPasskeyEnrollment: result.requiresPasskeyEnrollment,
    };
  }

  @Post('register/phone/verify-otp')
  @SkipCsrf()
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @ApiOperation({ summary: 'Verify WhatsApp OTP for pending registration and activate student session' })
  async verifyRegisterPhoneOtp(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.verifyPhoneRegistrationOtp(
      body,
      req.ip,
      req.headers['user-agent'],
    );
    this.setSessionCookie(req, res, result.rawToken, result.expiresAt);
    return {
      user: result.user,
      csrfToken: result.csrfSecret,
      requiresPasskeyEnrollment: result.requiresPasskeyEnrollment,
    };
  }

  @Post('register/phone/resend-otp')
  @SkipCsrf()
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @ApiOperation({ summary: 'Resend WhatsApp OTP for pending phone registration' })
  resendRegisterPhoneOtp(@Body() body: unknown, @Req() req: Request) {
    return this.authService.resendPhoneRegistrationOtp(body, req.ip);
  }

  @Post('login/phone')
  @SkipCsrf()
  @ApiOperation({ summary: 'Log in with registered mobile number and password' })
  async loginPhone(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.loginWithPhone(
      body,
      req.ip,
      req.headers['user-agent'],
    );
    this.setSessionCookie(req, res, result.rawToken, result.expiresAt);
    return {
      user: result.user,
      csrfToken: result.csrfSecret,
      requiresPasskeyEnrollment: result.requiresPasskeyEnrollment,
    };
  }

  @Post('logout')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @AllowPendingEnrollment()
  @ApiOperation({ summary: 'Revoke current session and clear httpOnly session cookie' })
  async logout(
    @CurrentUser() user: AuthenticatedContextUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.revokeSession(user.sessionId, user.id, req.ip);
    this.clearSessionCookie(req, res);
    return { loggedOut: true };
  }

  // ============================================================
  // WEBAUTHN PASSKEYS (ENROLLMENT + LOGIN + ACCOUNT MANAGEMENT)
  // ============================================================

  @Post('passkeys/register/options')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @AllowPendingEnrollment()
  @ApiOperation({ summary: 'Generate WebAuthn registration options for mandatory enrollment or additional Passkey' })
  startPasskeyRegistration(
    @CurrentUser() user: AuthenticatedContextUser,
    @Headers('origin') originHeader: string | undefined,
  ) {
    return this.authService.startPasskeyRegistration(user.id, originHeader);
  }

  @Post('passkeys/register/verify')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @AllowPendingEnrollment()
  @ApiOperation({ summary: 'Verify WebAuthn registration, activate account if pending, and return one-time recovery codes' })
  verifyPasskeyRegistration(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: { response: any; friendlyName?: string },
    @Headers('origin') originHeader: string | undefined,
    @Req() req: Request,
  ) {
    return this.authService.verifyPasskeyRegistration({
      userId: user.id,
      sessionId: user.sessionId,
      response: body.response,
      friendlyName: body.friendlyName,
      requestOrigin: originHeader,
      ip: req.ip,
    });
  }

  @Post('passkeys/login/options')
  @SkipCsrf()
  @ApiOperation({ summary: 'Start WebAuthn authentication challenge for Passkey login' })
  startPasskeyLogin(
    @Body() body: { countryCode?: string; phoneNumber?: string },
    @Headers('origin') originHeader: string | undefined,
  ) {
    return this.authService.startPasskeyLogin(body, originHeader);
  }

  @Post('passkeys/login/verify')
  @SkipCsrf()
  @ApiOperation({ summary: 'Verify WebAuthn assertion and create authenticated session' })
  async verifyPasskeyLogin(
    @Body() body: { response: any },
    @Headers('origin') originHeader: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.verifyPasskeyLogin(
      body.response,
      originHeader,
      req.ip,
      req.headers['user-agent'],
    );
    this.setSessionCookie(req, res, result.rawToken, result.expiresAt);
    return {
      user: result.user,
      csrfToken: result.csrfSecret,
      requiresPasskeyEnrollment: false,
    };
  }

  @Get('passkeys')
  @UseGuards(SessionAuthGuard)
  @ApiOperation({ summary: 'List registered WebAuthn Passkeys for current account' })
  listPasskeys(@CurrentUser() user: AuthenticatedContextUser) {
    return this.authService.listUserPasskeys(user.id);
  }

  @Delete('passkeys/:passkeyId')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @ApiOperation({ summary: 'Delete a Passkey after recent secure reauthentication' })
  deletePasskey(
    @CurrentUser() user: AuthenticatedContextUser,
    @Param('passkeyId') passkeyId: string,
    @Req() req: Request,
  ) {
    return this.authService.deleteUserPasskey(user.id, user.sessionId, passkeyId, req.ip);
  }

  // ============================================================
  // REAUTHENTICATION & RECOVERY CODE REGENERATION
  // ============================================================

  @Post('reauth/password')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @ApiOperation({ summary: 'Confirm password to unlock sensitive account/Passkey settings' })
  reauthPassword(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: { password: string },
  ) {
    return this.authService.reauthWithPassword(user.id, user.sessionId, body.password);
  }

  @Post('reauth/passkey/options')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @ApiOperation({ summary: 'Start Passkey reauthentication challenge' })
  reauthPasskeyOptions(
    @CurrentUser() user: AuthenticatedContextUser,
    @Headers('origin') originHeader: string | undefined,
  ) {
    return this.authService.startReauthPasskey(user.id, originHeader);
  }

  @Post('reauth/passkey/verify')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @ApiOperation({ summary: 'Verify Passkey reauthentication challenge' })
  reauthPasskeyVerify(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: { response: any },
    @Headers('origin') originHeader: string | undefined,
  ) {
    return this.authService.verifyReauthPasskey(
      user.id,
      user.sessionId,
      body.response,
      originHeader,
    );
  }

  @Post('recovery-codes/regenerate')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @ApiOperation({ summary: 'Regenerate 10 single-use backup recovery codes after recent reauthentication' })
  regenerateRecoveryCodes(
    @CurrentUser() user: AuthenticatedContextUser,
    @Req() req: Request,
  ) {
    return this.authService.regenerateRecoveryCodes(user.id, user.sessionId, req.ip);
  }

  @Post('google/link')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @ApiOperation({ summary: 'Explicitly link Google identity after recent reauthentication' })
  linkGoogle(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: { credential: string },
    @Req() req: Request,
  ) {
    return this.authService.linkGoogleToAuthenticatedAccount(
      user.id,
      user.sessionId,
      body,
      req.ip,
    );
  }

  @Patch('profile')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @ApiOperation({ summary: 'Update profile details (fullName, optional email, bilingual headline/bio)' })
  updateProfile(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body()
    body: {
      fullName?: string;
      email?: string | null;
      headlineAr?: string | null;
      headlineEn?: string | null;
      bioAr?: string | null;
      bioEn?: string | null;
      preferredLocale?: 'ar' | 'en';
      preferredTheme?: 'light' | 'dark';
    },
  ) {
    return this.authService.updateProfile(user.id, body);
  }

  @Patch('preferences')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @AllowPendingEnrollment()
  @ApiOperation({ summary: 'Persist authenticated user language (ar | en) and UI theme (light | dark)' })
  updatePreferences(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: unknown,
  ) {
    return this.authService.updatePreferences(user.id, body);
  }

  // ============================================================
  // NON-OTP PASSWORD RECOVERY FLOWS
  // ============================================================

  @Post('recovery/identify')
  @SkipCsrf()
  @ApiOperation({ summary: 'Identify recovery options by registered mobile number (NO OTP)' })
  identifyRecovery(@Body() body: unknown, @Req() req: Request) {
    return this.authService.identifyRecoveryAccount(body, req.ip);
  }

  @Post('recovery/passkey/options')
  @SkipCsrf()
  @ApiOperation({ summary: 'Method A: Start Passkey challenge for non-OTP password recovery' })
  recoveryPasskeyOptions(
    @Body() body: unknown,
    @Headers('origin') originHeader: string | undefined,
  ) {
    return this.authService.startRecoveryPasskeyChallenge(body, originHeader);
  }

  @Post('recovery/passkey/verify')
  @SkipCsrf()
  @ApiOperation({ summary: 'Method A: Verify Passkey assertion and issue single-use password reset token' })
  recoveryPasskeyVerify(
    @Body() body: { countryCode?: string; phoneNumber: string; response: any },
    @Headers('origin') originHeader: string | undefined,
    @Req() req: Request,
  ) {
    return this.authService.verifyRecoveryPasskeyAssertion({
      countryCode: body.countryCode || '+20',
      phoneNumber: body.phoneNumber,
      response: body.response,
      requestOrigin: originHeader,
      ip: req.ip,
    });
  }

  @Post('recovery/code/verify')
  @SkipCsrf()
  @ApiOperation({ summary: 'Method B: Consume single-use hashed recovery code atomically and issue password reset token' })
  recoveryCodeVerify(@Body() body: unknown, @Req() req: Request) {
    return this.authService.verifyRecoveryCode(body, req.ip);
  }

  @Post('recovery/reset-password')
  @SkipCsrf()
  @ApiOperation({ summary: 'Complete password reset using verified single-use reset token and revoke all sessions' })
  resetPassword(@Body() body: unknown, @Req() req: Request) {
    return this.authService.confirmPasswordReset(body, req.ip);
  }

  @Post('recovery/email/request')
  @SkipCsrf()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Request single-use password reset link for a verified email (anti-enumeration)' })
  requestEmailRecovery(@Body() body: unknown, @Req() req: Request) {
    const origin = req.headers.origin || `${req.protocol}://${req.get('host')}`;
    return this.authService.requestEmailPasswordRecovery(body, origin, req.ip);
  }

  @Post('recovery/email/confirm')
  @SkipCsrf()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @ApiOperation({ summary: 'Consume single-use email password reset token and reset password' })
  confirmEmailRecovery(@Body() body: unknown, @Req() req: Request) {
    return this.authService.confirmEmailPasswordRecovery(body, req.ip);
  }

  @Post('recovery/whatsapp/request')
  @SkipCsrf()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @ApiOperation({ summary: 'Request WhatsApp OTP password recovery challenge for verified phone numbers' })
  requestWhatsappRecovery(@Body() body: unknown, @Req() req: Request) {
    return this.authService.requestWhatsappPasswordRecovery(body, req.ip);
  }

  @Post('recovery/whatsapp/resend')
  @SkipCsrf()
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @ApiOperation({ summary: 'Resend WhatsApp OTP password recovery challenge' })
  resendWhatsappRecovery(@Body() body: unknown, @Req() req: Request) {
    return this.authService.resendWhatsappPasswordRecovery(body, req.ip);
  }

  @Post('recovery/whatsapp/verify')
  @SkipCsrf()
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @ApiOperation({ summary: 'Verify WhatsApp OTP and issue single-use password reset token' })
  verifyWhatsappRecovery(@Body() body: unknown, @Req() req: Request) {
    return this.authService.verifyWhatsappPasswordRecovery(body, req.ip);
  }

  @Post('login/whatsapp/request')
  @SkipCsrf()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @ApiOperation({ summary: 'Request passwordless WhatsApp OTP login challenge (when enabled by admin)' })
  requestWhatsappLogin(
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.authService.requestWhatsappLogin(
      body,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post('login/whatsapp/resend')
  @SkipCsrf()
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @ApiOperation({ summary: 'Resend passwordless WhatsApp OTP login challenge' })
  resendWhatsappLogin(@Body() body: unknown, @Req() req: Request) {
    return this.authService.resendWhatsappLogin(body, req.ip);
  }

  @Post('login/whatsapp/verify')
  @SkipCsrf()
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @ApiOperation({ summary: 'Verify passwordless WhatsApp OTP login challenge and start session' })
  async verifyWhatsappLogin(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.verifyWhatsappLogin(
      body,
      req.ip,
      req.headers['user-agent'],
    );
    this.setSessionCookie(req, res, result.rawToken, result.expiresAt);
    return {
      user: result.user,
      csrfToken: result.csrfSecret,
      requiresPasskeyEnrollment: result.requiresPasskeyEnrollment,
    };
  }

  @Post('phone/request-otp')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @AllowPendingEnrollment()
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @ApiOperation({ summary: 'Request WhatsApp OTP to verify current phone, add phone, or verify phone change' })
  requestUserPhoneOtp(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.authService.requestUserPhoneOtp(
      user.id,
      user.sessionId,
      body,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post('phone/resend-otp')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @AllowPendingEnrollment()
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @ApiOperation({ summary: 'Resend WhatsApp OTP for authenticated phone verification or change' })
  resendUserPhoneOtp(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.authService.resendUserPhoneOtp(
      user.id,
      user.sessionId,
      body,
      req.ip,
    );
  }

  @Post('phone/confirm-otp')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @AllowPendingEnrollment()
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @ApiOperation({ summary: 'Verify WhatsApp OTP and save verified phone on authenticated account' })
  confirmUserPhoneOtp(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.authService.confirmUserPhoneOtp(
      user.id,
      user.sessionId,
      body,
      req.ip,
    );
  }

  @Post('phone/update')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @AllowPendingEnrollment()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Add or change phone directly when WhatsApp OTP verification policy is not required' })
  updateUserPhoneDirect(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.authService.updateUserPhoneDirectly(user.id, body, req.ip);
  }

  @Post('recovery/support-request')
  @SkipCsrf()
  @ApiOperation({ summary: 'Method C: Submit support-assisted recovery request when Passkey and recovery codes are unavailable' })
  submitSupportRequest(@Body() body: unknown, @Req() req: Request) {
    return this.authService.submitSupportRecoveryRequest(body, req.ip);
  }
}
