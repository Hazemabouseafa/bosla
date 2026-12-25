import { BadRequestException, Body, Controller, Delete, Get, Inject, Optional, Param, Patch, Post, Put, Query, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type {
  EditorialStatus,
  LeadStatus,
  SupportRecoveryStatus,
  UserRole,
  UserStatus,
} from '@bosla/db';
import {
  AuthenticatedContextUser,
  CurrentUser,
  RequirePermissions,
  ExactSuperAdmin,
  Roles,
} from '../../core/decorators';
import { CsrfGuard, RolesGuard, SessionAuthGuard } from '../../core/guards';
import { VideoService } from '../video/video.service';
import { IntegrationsMailService } from '../integrations-mail/integrations-mail.service';
import { PaymentSettingsService } from '../membership/payment-settings.service';
import { RecommendationsService } from '../learning/recommendations.service';
import { AdminOperationsService } from './admin-operations.service';
import { AdminService } from './admin.service';
import { LiveEditorAndPaymobService } from './live-editor-paymob.service';

@ApiTags('Admin Control Panel')
@Controller('admin')
@UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
@Roles('ADMIN')
export class AdminController {
  constructor(
    @Inject(AdminService) private readonly admin: AdminService,
    @Inject(AdminOperationsService) private readonly ops: AdminOperationsService,
    @Inject(VideoService) private readonly videoService: VideoService,
    @Inject(LiveEditorAndPaymobService)
    private readonly livePaymob: LiveEditorAndPaymobService,
    @Inject(IntegrationsMailService)
    private readonly integrationsMail: IntegrationsMailService,
    @Inject(RecommendationsService)
    private readonly recommendations: RecommendationsService,
    @Optional()
    @Inject(PaymentSettingsService)
    private readonly paymentSettings?: PaymentSettingsService,
  ) {}

  @Get('overview')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  @ApiOperation({ summary: 'Get admin KPIs, queues, revenue, and VPS media health' })
  getOverview(@CurrentUser() user: AuthenticatedContextUser) {
    return this.admin.getOverview(user);
  }

  // USERS & INSTRUCTORS
  @Get('users')
  listUsers(
    @Query('role') role?: UserRole,
    @Query('status') status?: UserStatus,
    @Query('q') q?: string,
  ) {
    return this.admin.listUsers({ role, status, q });
  }

  @ExactSuperAdmin()
  @Post('users')
  createUser(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.ops.createUserAccount(admin.id, body, req.ip);
  }

  @Get('users/:userId/details')
  getUserDetails(@Param('userId') userId: string) {
    return this.ops.getUserDetails(userId);
  }

  @ExactSuperAdmin()
  @Patch('users/:userId/profile')
  updateUserProfile(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.ops.updateUserProfile(admin.id, userId, body, req.ip);
  }

  @ExactSuperAdmin()
  @Post('users/:userId/revoke-sessions')
  revokeUserSessions(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('userId') userId: string,
    @Req() req: Request,
  ) {
    return this.ops.revokeUserSessions(admin.id, userId, req.ip);
  }

  @ExactSuperAdmin()
  @Patch('users/:userId')
  updateUser(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.updateUserRoleAndStatus(admin.id, userId, body, req.ip);
  }

  @Get('instructors')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  async listInstructorOptions() {
    const instructors = await this.admin.listHomepageTrainersForAdmin();
    return instructors.map(({ userId, fullName, headlineAr, headlineEn }) =>
      ({ id: userId, fullName, headlineAr, headlineEn }));
  }

  @Post('instructors')
  createInstructor(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: any,
    @Req() req: Request,
  ) {
    return this.admin.createInstructorAccount(admin.id, body, req.ip);
  }

  // CATEGORIES & COURSES
  @Get('categories')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('courses.manage')
  listCategories() {
    return this.admin.listCategories();
  }

  @Post('categories')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  saveCategory(@Body() body: any) {
    return this.admin.upsertCategory(body);
  }

  @Delete('categories/:id')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  deleteCategory(@Param('id') id: string) {
    return this.admin.deleteCategory(id);
  }

  @Get('courses')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('courses.manage')
  listAllCourses() {
    return this.admin.listAllCourses();
  }

  @Post('courses')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  createCourse(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: any,
  ) {
    return this.admin.createCourse(admin.id, {
      ...body,
      introVideoId: body?.introVideoId ?? body?.introVideoAssetId ?? undefined,
    });
  }

  @Post('courses/bulk-action')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.publish')
  bulkCourseAction(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.ops.bulkCourseAction(admin.id, body, req.ip);
  }

  @Post('courses/:courseId/duplicate')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  duplicateCourse(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('courseId') courseId: string,
    @Req() req: Request,
  ) {
    return this.ops.duplicateCourse(admin.id, courseId, req.ip);
  }

  @Patch('courses/:courseId')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  updateCourse(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('courseId') courseId: string,
    @Body() body: any,
  ) {
    return this.admin.updateCourse(admin.id, courseId, {
      ...body,
      introVideoId: body?.introVideoId ?? body?.introVideoAssetId ?? undefined,
    });
  }

  @Patch('courses/:courseId/international-price')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  updateCourseInternationalPrice(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('courseId') courseId: string,
    @Body() body: unknown,
  ) {
    return this.admin.updateCourseInternationalPrice(admin.id, courseId, body);
  }

  @Post('courses/:courseId/publish')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.publish')
  publishCourseNow(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('courseId') courseId: string,
  ) {
    return this.admin.publishCourseNow(admin.id, courseId);
  }

  @Post('courses/:courseId/unpublish')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.publish')
  unpublishCourseNow(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('courseId') courseId: string,
    @Req() req: Request,
  ) {
    return this.admin.unpublishCourseNow(admin.id, courseId, req.ip);
  }

  @Post('courses/:courseId/archive')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.publish')
  archiveCourseNow(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('courseId') courseId: string,
    @Req() req: Request,
  ) {
    return this.admin.archiveCourseNow(admin.id, courseId, req.ip);
  }

  @Get('removed-courses')
  removedCourses() {
    return this.admin.removedCourses();
  }

  @Post('removed-courses/:courseId/restore')
  restoreRemoved(@CurrentUser() admin: AuthenticatedContextUser, @Param('courseId') courseId: string) {
    return this.admin.restoreRemoved(admin.id, admin.role, courseId);
  }

  @ExactSuperAdmin()
  @Delete('courses/:courseId')
  deleteCourse(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('courseId') courseId: string,
    @Body() confirmation: { courseId?: string; slug?: string },
    @Req() req: Request,
  ) {
    return this.admin.deleteCourse(admin.id, courseId, confirmation, req.ip, admin.role);
  }

  // LEARNING PATHS (REUSING COURSES)
  @Get('learning-paths')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('courses.manage')
  listLearningPaths() {
    return this.admin.listLearningPaths();
  }

  @Post('learning-paths')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  createLearningPath(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.createLearningPath(admin.id, body, req.ip);
  }

  @Patch('learning-paths/:id')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  updateLearningPath(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.updateLearningPath(admin.id, id, body, req.ip);
  }

  @Post('learning-paths/:id/status')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.publish')
  setLearningPathStatus(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('id') id: string,
    @Body() body: { status: EditorialStatus; scheduledPublishAt?: string },
  ) {
    return this.admin.setLearningPathStatus(
      admin.id,
      id,
      body.status,
      body.scheduledPublishAt,
    );
  }

  @ExactSuperAdmin()
  @Delete('learning-paths/:id')
  deleteLearningPath(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.admin.deleteLearningPath(admin.id, id, req.ip);
  }

  // DIPLOMAS (REUSING COURSES) & PROJECT GRADING
  @Get('diplomas')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('courses.manage')
  listDiplomas() {
    return this.admin.listDiplomas();
  }

  @Post('diplomas')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  createDiploma(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.createDiploma(admin.id, body, req.ip);
  }

  @Patch('diplomas/:id')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  updateDiploma(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.updateDiploma(admin.id, id, body, req.ip);
  }

  @Post('diplomas/:id/status')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.publish')
  setDiplomaStatus(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('id') id: string,
    @Body() body: { status: EditorialStatus },
  ) {
    return this.admin.setDiplomaStatus(admin.id, id, body.status);
  }

  @ExactSuperAdmin()
  @Delete('diplomas/:id')
  deleteDiploma(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.admin.deleteDiploma(admin.id, id, req.ip);
  }

  @Get('diplomas/submissions')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('lms.grade')
  listDiplomaSubmissions() {
    return this.admin.listDiplomaSubmissions();
  }

  @Post('diplomas/submissions/:submissionId/grade')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('lms.grade')
  gradeSubmission(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('submissionId') submissionId: string,
    @Body() body: { scorePercent: number; feedbackAr?: string },
  ) {
    return this.admin.gradeDiplomaSubmission(admin.id, submissionId, body);
  }

  // MEMBERSHIP PLANS & REVISIONS
  @Get('membership-plans')
  listMembershipPlans() {
    return this.admin.listMembershipPlansAdmin();
  }

  @Post('membership-plans')
  createMembershipPlan(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.createOrUpdateMembershipPlan(admin.id, body, undefined, req.ip);
  }

  @Patch('membership-plans/:planId')
  updateMembershipPlan(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('planId') planId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.createOrUpdateMembershipPlan(admin.id, body, planId, req.ip);
  }

  // PAYMENTS, CERTIFICATES & SUPPORT RECOVERY
  @Get('payments')
  listPayments() {
    return this.admin.listPaymentsAndWebhooks();
  }

  @Get('certificates')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('certificates.issue')
  listCertificates() {
    return this.admin.listCertificatesAdmin();
  }

  @ExactSuperAdmin()
  @Post('certificates/:id/revoke')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('certificates.revoke')
  revokeCertificate(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('id') id: string,
  ) {
    return this.admin.revokeCertificate(admin.id, id);
  }

  @Get('support-recovery')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'SUPPORT')
  @RequirePermissions('support.manage')
  listSupportRecovery() {
    return this.admin.listSupportRecoveryRequests();
  }

  @ExactSuperAdmin()
  @Post('support-recovery/:requestId/resolve')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'SUPPORT')
  @RequirePermissions('support.manage')
  resolveSupportRecovery(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('requestId') requestId: string,
    @Body() body: { status: SupportRecoveryStatus; resolutionNotes?: string },
    @Req() req: Request,
  ) {
    return this.admin.resolveSupportRecoveryRequest(admin.id, requestId, body, req.ip);
  }

  // CMS, SETTINGS, LEADS & AUDIT LOGS
  @Get('cms/pages')
  listCmsPages() {
    return this.admin.listCmsPages();
  }

  @Put('cms/pages/:slug')
  upsertCmsPage(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('slug') slug: string,
    @Body() body: any,
  ) {
    return this.admin.upsertCmsPage(admin.id, slug, body);
  }

  @Get('cms/collections')
  getCmsCollections() {
    return this.admin.getCmsCollections();
  }

  @Post('cms/testimonials')
  saveTestimonial(@Body() body: any) {
    return this.admin.saveCmsTestimonial(body);
  }

  @Delete('cms/testimonials/:id')
  deleteTestimonial(@Param('id') id: string) {
    return this.admin.deleteCmsTestimonial(id);
  }

  @Post('cms/faqs')
  saveFaq(@Body() body: any) {
    return this.admin.saveCmsFaq(body);
  }

  @Delete('cms/faqs/:id')
  deleteFaq(@Param('id') id: string) {
    return this.admin.deleteCmsFaq(id);
  }

  @Post('cms/partners')
  savePartner(@Body() body: unknown) {
    return this.admin.saveCmsPartner(body);
  }

  @Put('cms/partners/:id')
  @Patch('cms/partners/:id')
  updatePartner(@Param('id') id: string, @Body() body: unknown) {
    const payload =
      body && typeof body === 'object' && !Array.isArray(body) ? body : {};
    return this.admin.saveCmsPartner({ ...payload, id });
  }

  @Delete('cms/partners/:id')
  deletePartner(@Param('id') id: string) {
    return this.admin.deleteCmsPartner(id);
  }

  // HOMEPAGE TRAINERS ORDER (Careers moved to dedicated CareersController with independent RBAC)
  @Get('trainers/homepage')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  listHomepageTrainersForAdmin() {
    return this.admin.listHomepageTrainersForAdmin();
  }

  @Put('trainers/homepage')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  updateHomepageTrainersConfig(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.updateHomepageTrainersConfig(admin.id, body, req.ip);
  }

  // SUBSCRIPTIONS, ENROLLMENTS, CERTIFICATES OVERRIDES
  @ExactSuperAdmin()
  @Post('subscriptions/grant')
  grantSubscription(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.ops.grantSubscription(admin.id, body, req.ip);
  }

  @ExactSuperAdmin()
  @Post('subscriptions/:subscriptionId/status')
  updateSubscriptionStatus(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('subscriptionId') subscriptionId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.ops.updateSubscriptionStatus(admin.id, subscriptionId, body, req.ip);
  }

  @ExactSuperAdmin()
  @Post('enrollments/grant')
  grantCourseEnrollment(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.ops.grantCourseEnrollment(admin.id, body, req.ip);
  }

  @ExactSuperAdmin()
  @Delete('enrollments/:userId/:courseId')
  revokeCourseEnrollment(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('userId') userId: string,
    @Param('courseId') courseId: string,
    @Req() req: Request,
  ) {
    return this.ops.revokeCourseEnrollment(admin.id, userId, courseId, req.ip);
  }

  @ExactSuperAdmin()
  @Post('certificates/issue')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('certificates.issue')
  issueCertificate(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.ops.issueCertificate(admin.id, body, req.ip);
  }

  @ExactSuperAdmin()
  @Post('certificates/:certificateId/restore')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('certificates.revoke')
  restoreCertificate(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('certificateId') certificateId: string,
  ) {
    return this.admin.restoreCertificate(admin.id, certificateId);
  }

  // REVIEWS, NOTIFICATIONS BROADCAST & MEDIA ASSET MANAGER
  @Get('reviews')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'SUPPORT')
  @RequirePermissions('community.moderate')
  listReviews() {
    return this.ops.listCourseReviews();
  }

  @Patch('reviews/:reviewId')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'SUPPORT')
  @RequirePermissions('community.moderate')
  toggleReview(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('reviewId') reviewId: string,
    @Body() body: { isPublished: boolean },
    @Req() req: Request,
  ) {
    return this.ops.setCourseReviewPublished(admin.id, reviewId, Boolean(body.isPublished), req.ip);
  }

  @Delete('reviews/:reviewId')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'SUPPORT')
  @RequirePermissions('community.moderate')
  deleteReview(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('reviewId') reviewId: string,
    @Req() req: Request,
  ) {
    return this.ops.deleteCourseReview(admin.id, reviewId, req.ip);
  }

  @Post('notifications/broadcast')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('courses.manage')
  broadcastNotification(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.ops.broadcastNotification(admin.id, body, req.ip);
  }

  @Get('media/videos')
  listMediaVideos() {
    return this.videoService.listVideosForAdmin();
  }

  @ExactSuperAdmin()
  @Delete('media/videos/:videoAssetId')
  deleteMediaVideo(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('videoAssetId') videoAssetId: string,
    @Query('force') force: string | undefined,
    @Req() req: Request,
  ) {
    return this.videoService.deleteVideoAssetForAdmin(admin.id, videoAssetId, {
      force: force === 'true',
      ip: req.ip,
    });
  }

  @Get('media/images')
  listMediaImages() {
    return this.videoService.listCoverImagesForAdmin();
  }

  @ExactSuperAdmin()
  @Delete('media/images/:filename')
  deleteMediaImage(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('filename') filename: string,
    @Req() req: Request,
  ) {
    return this.videoService.deleteCoverImageForAdmin(admin.id, filename, req.ip);
  }

  @Get('media/fonts')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'List uploaded custom Web fonts for Live Editor typography' })
  listMediaFonts() {
    return this.videoService.listCustomFontsForAdmin();
  }

  @Post('media/fonts')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('settings.manage')
  @UseInterceptors(
    FileInterceptor('fontFile', {
      limits: { fileSize: 8 * 1024 * 1024 },
    }),
  )
  @ApiOperation({ summary: 'Upload custom Web font (.woff2/.woff/.ttf/.otf) for Arabic or English typography' })
  uploadMediaFont(
    @CurrentUser() admin: AuthenticatedContextUser,
    @UploadedFile() file: { originalname?: string; buffer?: Buffer } | undefined,
    @Body() body: { filename?: string; base64Data?: string; displayName?: string } | undefined,
    @Req() req: Request,
  ) {
    if (file?.buffer) {
      return this.videoService.uploadCustomFont({
        userId: admin.id,
        userRole: admin.role,
        originalFilename: file.originalname || 'custom-font.woff2',
        displayName: body?.displayName,
        buffer: file.buffer,
        ip: req.ip,
      });
    }
    const base64Raw = typeof body?.base64Data === 'string' ? body.base64Data.trim() : '';
    if (!base64Raw) {
      throw new BadRequestException('يرجى إرفاق ملف خط صالح (WOFF2 / WOFF / TTF / OTF)');
    }
    const cleanB64 = base64Raw.includes(',') ? base64Raw.slice(base64Raw.indexOf(',') + 1) : base64Raw;
    return this.videoService.uploadCustomFont({
      userId: admin.id,
      userRole: admin.role,
      originalFilename: body?.filename || 'custom-font.woff2',
      displayName: body?.displayName,
      buffer: Buffer.from(cleanB64, 'base64'),
      ip: req.ip,
    });
  }

  @ExactSuperAdmin()
  @Delete('media/fonts/:filename')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Delete unused uploaded custom Web font' })
  deleteMediaFont(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('filename') filename: string,
    @Req() req: Request,
  ) {
    return this.videoService.deleteCustomFontForAdmin(admin.id, filename, req.ip);
  }

  @ExactSuperAdmin()
  @Get('settings/assistant')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Get bilingual Muse AI assistant (Ask Sara) settings for Arabic & English' })
  getMuseAssistantSettings() {
    return this.livePaymob.getMuseAssistantSettingsForAdmin();
  }

  @ExactSuperAdmin()
  @Put('settings/assistant')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Update bilingual Muse AI assistant settings and sync with published site layouts' })
  updateMuseAssistantSettings(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.livePaymob.updateMuseAssistantSettings(admin, body, req.ip);
  }

  @ExactSuperAdmin()
  @Put('settings/:key')
  upsertSetting(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('key') key: string,
    @Body() body: Record<string, unknown>,
  ) {
    const resolvedValue =
      body && typeof body === 'object' && 'value' in body ? body.value : body;
    return this.admin.upsertSiteSetting(admin.id, key, resolvedValue);
  }

  @Get('company-consultations')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('crm.manage')
  listCompanyConsultations() {
    return this.admin.listCompanyConsultations();
  }

  @Get('leads')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'SUPPORT')
  @RequirePermissions('crm.manage')
  listLeads() {
    return this.admin.listLeads();
  }

  @Patch('leads/:leadId')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'SUPPORT')
  @RequirePermissions('crm.manage')
  updateLead(
    @Param('leadId') leadId: string,
    @Body() body: { status: LeadStatus; notes?: string },
  ) {
    return this.admin.updateLeadStatus(leadId, body.status, body.notes);
  }

  @Get('audit-logs')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'FINANCE_OFFICER')
  @RequirePermissions('audit.read')
  listAuditLogs(@Query('limit') limit?: string) {
    return this.admin.listAuditLogs(limit ? Number(limit) : 100);
  }

  // MULTI-INSTRUCTOR REVENUE SHARES, PROGRAM FINANCIAL ACCOUNTS, INSTRUCTOR STATEMENTS & COMPETENCY REQUESTS
  @Get('finance/overview')
  @Roles('ADMIN', 'FINANCE_OFFICER', 'ACADEMY_MANAGER')
  @RequirePermissions('instructor.finance.manage')
  getFinanceOverview() {
    return this.admin.getFinanceOverview();
  }

  @ExactSuperAdmin()
  @Put('programs/:targetType/:targetId/instructors')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('instructor.finance.manage')
  setProgramInstructors(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('targetType') targetType: 'COURSE' | 'LEARNING_PATH' | 'DIPLOMA',
    @Param('targetId') targetId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.setProgramInstructorAssignments(admin.id, targetType, targetId, body, req.ip);
  }

  @Post('finance/instructors/:instructorId/payout')
  @Roles('ADMIN', 'FINANCE_OFFICER')
  @RequirePermissions('settlements.payout')
  recordInstructorPayout(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('instructorId') instructorId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.recordInstructorPayout(admin.id, instructorId, body, req.ip);
  }

  @Get('competency-requests')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('certificates.issue')
  listCompetencyRequests() {
    return this.admin.listCompetencyRequests();
  }

  @Post('competency-requests/:requestId/review')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('certificates.issue')
  reviewCompetencyRequest(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('requestId') requestId: string,
    @Body() body: unknown,
  ) {
    return this.admin.reviewCompetencyRequest(admin.id, requestId, body);
  }

  // ==========================================================================
  // SECTION 6: IN-PRODUCT LIVE EDITOR (DRAFT, PUBLISH, VERSION ROLLBACK)
  // Requires explicit settings.manage (NEVER grants careers.applications.manage)
  // ==========================================================================
  @ExactSuperAdmin()
  @Get('live-editor/state')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Get per-locale Live Editor draft, published state, version history, and available courses/plans' })
  getLiveEditorState(
    @Query('pageKey') pageKey?: string,
    @Query('locale') locale?: string,
  ) {
    return this.livePaymob.getEditorState(pageKey || 'home', locale || 'ar');
  }

  @ExactSuperAdmin()
  @Put('live-editor/draft')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Save Live Editor draft per (pageKey, locale) with XSS sanitization, placeholder checks & 409 conflict guard' })
  saveLiveEditorDraft(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.livePaymob.saveDraft(admin, body, req.ip);
  }

  @ExactSuperAdmin()
  @Post('live-editor/publish')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Publish current Live Editor draft for (pageKey, locale) and archive previous published version' })
  publishLiveEditorDraft(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.livePaymob.publishDraft(admin, body, req.ip);
  }

  @ExactSuperAdmin()
  @Post('live-editor/copy-locale')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Explicit opt-in copy of Live Editor config/draft from sourceLocale to targetLocale draft' })
  copyLiveEditorLocale(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.livePaymob.copyFromOtherLocale(admin, body, req.ip);
  }

  @ExactSuperAdmin()
  @Post('live-editor/rollback/:revisionId')
  @Roles('ADMIN', 'ACADEMY_MANAGER', 'TRAINING_COORDINATOR')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Rollback public site layout to a previous revision from version history' })
  rollbackLiveEditorRevision(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('revisionId') revisionId: string,
    @Req() req: Request,
  ) {
    return this.livePaymob.rollbackToRevision(admin, revisionId, req.ip);
  }

  // ==========================================================================
  // SECTION 8: ENCRYPTED MULTI-GATEWAY PAYMENT SETTINGS (PAYMOB / KASHIER / SHA7NAWY / EASYKASH)
  // ==========================================================================
  @ExactSuperAdmin()
  @Get('payments/gateways')
  @ApiOperation({ summary: 'Get masked payment configuration, readiness, field guides, and webhook URLs for all gateways' })
  getAllPaymentGateways() {
    if (!this.paymentSettings) {
      throw new BadRequestException('خدمة إعدادات الدفع غير متاحة');
    }
    return this.paymentSettings.getAllGatewaysForAdmin();
  }

  @ExactSuperAdmin()
  @Put('payments/gateways/paymob')
  @ApiOperation({ summary: 'Save Paymob configuration with AES-256-GCM encryption for secrets' })
  updatePaymobGatewayConfig(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.livePaymob.updatePaymobConfigForAdmin(admin, body, req.ip);
  }

  @ExactSuperAdmin()
  @Put('payments/gateways/kashier')
  @ApiOperation({ summary: 'Save Kashier Test/Live configuration with AES-256-GCM encryption for secrets' })
  updateKashierGatewayConfig(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    if (!this.paymentSettings) {
      throw new BadRequestException('خدمة إعدادات الدفع غير متاحة');
    }
    return this.paymentSettings.updateKashierConfigForAdmin(admin, body, req.ip);
  }

  @ExactSuperAdmin()
  @Put('payments/gateways/sha7nawy')
  @ApiOperation({ summary: 'Save Sha7nawy Gate configuration with AES-256-GCM encryption for keys' })
  updateSha7nawyGatewayConfig(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    if (!this.paymentSettings) {
      throw new BadRequestException('خدمة إعدادات الدفع غير متاحة');
    }
    return this.paymentSettings.updateSha7nawyConfigForAdmin(admin, body, req.ip);
  }

  @ExactSuperAdmin()
  @Put('payments/gateways/easykash')
  @ApiOperation({ summary: 'Save EasyKash configuration with AES-256-GCM encryption for API Key & HMAC Secret' })
  updateEasykashGatewayConfig(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    if (!this.paymentSettings) {
      throw new BadRequestException('خدمة إعدادات الدفع غير متاحة');
    }
    return this.paymentSettings.updateEasykashConfigForAdmin(admin, body, req.ip);
  }

  @ExactSuperAdmin()
  @Post('payments/gateways/:provider/verify')
  @ApiOperation({ summary: 'Verify gateway credentials & live connectivity safely without charging' })
  verifyPaymentGateway(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('provider') provider: string,
    @Req() req: Request,
  ) {
    const key = String(provider || '').trim().toUpperCase();
    if (key !== 'PAYMOB' && key !== 'KASHIER' && key !== 'SHA7NAWY' && key !== 'EASYKASH') {
      throw new BadRequestException('بوابة الدفع غير معروفة');
    }
    if (!this.paymentSettings) {
      throw new BadRequestException('خدمة إعدادات الدفع غير متاحة');
    }
    return this.paymentSettings.verifyGatewayForAdmin(admin, key, req.ip);
  }

  @ExactSuperAdmin()
  @Get('payments/paymob/config')
  @ApiOperation({ summary: 'Get masked Paymob configuration, readiness checklist, and copyable webhook URLs' })
  getPaymobConfig() {
    return this.livePaymob.getPaymobConfigForAdmin();
  }

  @ExactSuperAdmin()
  @Put('payments/paymob/config')
  @ApiOperation({ summary: 'Save Paymob Test/Live configuration with AES-256-GCM encryption for secrets' })
  updatePaymobConfig(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.livePaymob.updatePaymobConfigForAdmin(admin, body, req.ip);
  }

  @ExactSuperAdmin()
  @Post('payments/paymob/verify')
  @ApiOperation({ summary: 'Verify Paymob configuration completeness and HMAC SHA-512 readiness' })
  verifyPaymobConfig(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Req() req: Request,
  ) {
    return this.livePaymob.verifyPaymobConfigForAdmin(admin, req.ip);
  }

  // ==========================================================================
  // SECTION 9: GOOGLE OAUTH & OUTBOUND SMTP MAIL RUNTIME SETTINGS
  // ==========================================================================
  @ExactSuperAdmin()
  @Get('integrations/google')
  @ApiOperation({ summary: 'Get masked Google OAuth runtime config and callback URL' })
  getGoogleIntegration(@Req() req: Request) {
    return this.integrationsMail.getGoogleConfigForAdmin(
      req.headers.origin || `${req.protocol}://${req.get('host')}`,
    );
  }

  @ExactSuperAdmin()
  @Put('integrations/google')
  @ApiOperation({ summary: 'Update Google OAuth Client ID and encrypted Client Secret' })
  updateGoogleIntegration(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.integrationsMail.updateGoogleConfigForAdmin(
      admin,
      body,
      req.ip,
      req.headers.origin || `${req.protocol}://${req.get('host')}`,
    );
  }

  @ExactSuperAdmin()
  @Get('integrations/mail')
  @ApiOperation({ summary: 'Get masked Outbound SMTP Mail config and delivery status' })
  getMailIntegration() {
    return this.integrationsMail.getSmtpConfigForAdmin();
  }

  @ExactSuperAdmin()
  @Put('integrations/mail')
  @ApiOperation({ summary: 'Update Outbound SMTP Mail config with encrypted password' })
  updateMailIntegration(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.integrationsMail.updateSmtpConfigForAdmin(admin, body, req.ip);
  }

  @ExactSuperAdmin()
  @Post('integrations/mail/test')
  @ApiOperation({ summary: 'Send a live test email through configured Outbound SMTP' })
  sendTestMail(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.integrationsMail.sendTestSmtpEmail(admin, body, req.ip);
  }

  @ExactSuperAdmin()
  @Get('integrations/mail/logs')
  @ApiOperation({ summary: 'List outbound email dispatch logs with statuses and errors' })
  listMailLogs(@Query('limit') limit?: string) {
    return this.integrationsMail.listEmailDispatchLogs(limit ? Number(limit) : 60);
  }

  // ==========================================================================
  // SECTION 10: ADMIN RECOMMENDATION LETTER OVERSIGHT & REVOCATION
  // ==========================================================================
  @Get('recommendations')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('recommendations.manage')
  @ApiOperation({ summary: 'List recommendation letter requests across academy' })
  listAllRecommendations() {
    return this.recommendations.listForAdmin();
  }

  @Post('recommendations/:id/revoke')
  @Roles('ADMIN', 'ACADEMY_MANAGER')
  @RequirePermissions('recommendations.manage')
  @ApiOperation({ summary: 'Revoke an issued recommendation letter with mandatory reason' })
  revokeRecommendation(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.recommendations.revokeByAdmin(admin, id, body, req.ip);
  }
}
