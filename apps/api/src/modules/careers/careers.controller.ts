import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import * as fsSync from 'node:fs';
import {
  AuthenticatedContextUser,
  CurrentUser,
  RequirePermissions,
  SkipCsrf,
} from '../../core/decorators';
import { CsrfGuard, RolesGuard, SessionAuthGuard } from '../../core/guards';
import { CareersService } from './careers.service';
import type { UploadedCvInput } from './cv-security';

@ApiTags('Careers & Job Applications')
@Controller()
export class CareersController {
  constructor(@Inject(CareersService) private readonly careers: CareersService) {}

  // ============================================================================
  // PUBLIC STOREFRONT ENDPOINTS
  // ============================================================================

  @Get('catalog/careers')
  @ApiOperation({ summary: 'List published & open career vacancies for active locale' })
  listPublicCareers(@Query('locale') locale?: string, @Req() req?: Request) {
    const cookieLoc = req?.cookies?.bosla_locale as string | undefined;
    return this.careers.listPublishedPublicJobs(locale || cookieLoc);
  }

  @Get('catalog/careers/:slug')
  @ApiOperation({ summary: 'Get published career vacancy detail by slug or ID for active locale' })
  getPublicCareer(
    @Param('slug') slug: string,
    @Query('locale') locale?: string,
    @Req() req?: Request,
  ) {
    const cookieLoc = req?.cookies?.bosla_locale as string | undefined;
    return this.careers.getPublicJobBySlug(slug, locale || cookieLoc);
  }

  @Post('catalog/careers/:slug/apply')
  @SkipCsrf()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @UseInterceptors(
    FileInterceptor('cvFile', {
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  @ApiOperation({ summary: 'Submit job application without account requirement with private CV validation' })
  submitApplication(
    @Param('slug') slug: string,
    @Body() body: Record<string, unknown>,
    @UploadedFile() file: UploadedCvInput | undefined,
    @Req() req: Request,
  ) {
    const headerIdem = req.headers['x-idempotency-key'];
    const idempotencyKey =
      typeof headerIdem === 'string' && headerIdem.trim()
        ? headerIdem.trim()
        : typeof body?.idempotencyKey === 'string'
          ? body.idempotencyKey.trim()
          : undefined;
    return this.careers.submitPublicApplication({
      slugOrId: slug,
      rawBody: {
        ...body,
        ...(idempotencyKey ? { idempotencyKey } : {}),
      },
      file,
      ipAddress: req.ip,
    });
  }

  @Get('careers/cv-download')
  @SkipCsrf()
  @ApiOperation({ summary: 'Download private CV using short-lived HMAC token issued after admin RBAC verification' })
  async downloadCvBySignedToken(@Query('token') token: string, @Res() res: Response) {
    const resolved = await this.careers.resolveCvFileBySignedToken(token);
    res.setHeader('Content-Type', resolved.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${resolved.downloadFilename}"; filename*=UTF-8''${encodeURIComponent(resolved.downloadFilename)}`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Content-Security-Policy', 'sandbox');
    res.setHeader('X-Frame-Options', 'DENY');
    fsSync.createReadStream(resolved.filePath).pipe(res);
  }

  // ============================================================================
  // ADMIN JOBS & APPLICATIONS MANAGEMENT (STRICTLY SEPARATED FROM LIVE EDITOR)
  // ============================================================================

  @Get('admin/careers')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
  @RequirePermissions('careers.manage')
  @ApiOperation({ summary: 'List all career vacancies with application counts' })
  listAdminCareers() {
    return this.careers.listJobsForAdmin();
  }

  @Post('admin/careers')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
  @RequirePermissions('careers.manage')
  @ApiOperation({ summary: 'Create or update a career vacancy (bilingual independent draft/publish)' })
  saveAdminCareer(
    @CurrentUser() actor: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.careers.saveCareerOpportunity(actor.id, body, req.ip);
  }

  @Patch('admin/careers/:id/publish-locale')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
  @RequirePermissions('careers.manage')
  @ApiOperation({ summary: 'Independently publish or unpublish AR or EN version of a vacancy' })
  publishLocale(
    @CurrentUser() actor: AuthenticatedContextUser,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.careers.setJobLocalePublish(actor, id, body, req.ip);
  }

  @Patch('admin/careers/:id/state')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
  @RequirePermissions('careers.manage')
  @ApiOperation({ summary: 'Close/reopen or archive/restore a vacancy without losing applications' })
  updateOperationalState(
    @CurrentUser() actor: AuthenticatedContextUser,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.careers.setJobOperationalState(actor, id, body, req.ip);
  }

  @Delete('admin/careers/:id')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
  @RequirePermissions('careers.manage')
  @ApiOperation({ summary: 'Delete empty draft vacancy (blocked if applications exist)' })
  deleteAdminCareer(
    @CurrentUser() actor: AuthenticatedContextUser,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.careers.deleteCareerOpportunity(actor.id, id, req.ip);
  }

  @Get('admin/careers/policy')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
  @RequirePermissions('careers.manage')
  @ApiOperation({ summary: 'Get recruitment notification email, CV size & retention policy settings' })
  getPolicy() {
    return this.careers.getCareersPolicyForAdmin();
  }

  @Put('admin/careers/policy')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
  @RequirePermissions('careers.manage')
  @ApiOperation({ summary: 'Update recruitment notification email, CV size & retention policy' })
  updatePolicy(
    @CurrentUser() actor: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.careers.updateCareersPolicyForAdmin(actor, body, req.ip);
  }

  @Get('admin/careers/applications')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
  @RequirePermissions('careers.applications.manage')
  @ApiOperation({ summary: 'List & filter job applications across active and archived vacancies' })
  listApplications(
    @Query('jobId') jobId?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('includeArchived') includeArchived?: string,
  ) {
    return this.careers.listApplicationsForAdmin({
      jobId,
      status,
      q,
      fromDate,
      toDate,
      includeArchived: includeArchived === 'false' ? false : true,
    });
  }

  @Get('admin/careers/applications/:id')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
  @RequirePermissions('careers.applications.manage')
  @ApiOperation({ summary: 'Get single job application detail, status audit log, and internal notes' })
  getApplicationDetail(@Param('id') id: string) {
    return this.careers.getApplicationDetailForAdmin(id);
  }

  @Patch('admin/careers/applications/:id/status')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
  @RequirePermissions('careers.applications.manage')
  @ApiOperation({ summary: 'Update job application status with audit trail (never auto-sends decision email)' })
  updateApplicationStatus(
    @CurrentUser() actor: AuthenticatedContextUser,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.careers.updateApplicationStatus(actor, id, body, req.ip);
  }

  @Post('admin/careers/applications/:id/notes')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
  @RequirePermissions('careers.applications.manage')
  @ApiOperation({ summary: 'Add internal recruitment note (never visible to applicants)' })
  addApplicationNote(
    @CurrentUser() actor: AuthenticatedContextUser,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.careers.addInternalNote(actor, id, body, req.ip);
  }

  @Post('admin/careers/applications/:id/cv-token')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
  @RequirePermissions('careers.applications.manage')
  @ApiOperation({ summary: 'Issue 60s short-lived HMAC signed URL token for CV download' })
  issueCvToken(
    @CurrentUser() actor: AuthenticatedContextUser,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.careers.issueCvDownloadToken(actor, id, req.ip);
  }

  @Get('admin/careers/applications/:id/cv')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
  @RequirePermissions('careers.applications.manage')
  @ApiOperation({ summary: 'Download private applicant CV directly after RBAC verification' })
  async downloadApplicationCv(
    @CurrentUser() actor: AuthenticatedContextUser,
    @Param('id') id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const resolved = await this.careers.resolveCvFileForAdmin(actor, id, req.ip);
    res.setHeader('Content-Type', resolved.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${resolved.downloadFilename}"; filename*=UTF-8''${encodeURIComponent(resolved.downloadFilename)}`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Content-Security-Policy', 'sandbox');
    res.setHeader('X-Frame-Options', 'DENY');
    fsSync.createReadStream(resolved.filePath).pipe(res);
  }

  @Delete('admin/careers/applications/:id')
  @UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
  @RequirePermissions('careers.applications.manage')
  @ApiOperation({ summary: 'Manually purge a job application and its private CV file' })
  deleteApplication(
    @CurrentUser() actor: AuthenticatedContextUser,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.careers.deleteApplicationAndFiles(actor, id, req.ip);
  }
}
