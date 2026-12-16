import { Body, Controller, Get, Header, Inject, Param, Post, Query, UseGuards, BadRequestException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { normalizeBoslaLocale, leadSubmissionSchema, partnerApplicationSchema } from '@bosla/shared';
import { CsrfGuard, SessionAuthGuard } from '../../core/guards';
import { AuthenticatedContextUser, CurrentUser, SkipCsrf } from '../../core/decorators';
import { ZodValidationPipe } from '../../core/zod-validation.pipe';
import { LiveEditorAndPaymobService } from '../admin/live-editor-paymob.service';
import { CatalogService } from './catalog.service';

@ApiTags('Public Catalog & CMS')
@Controller('catalog')
export class CatalogController {
  constructor(
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(LiveEditorAndPaymobService)
    private readonly liveEditor: LiveEditorAndPaymobService,
  ) {}

  @Get('live-layout')
  @Header('Cache-Control', 'no-store, must-revalidate')
  @ApiOperation({ summary: 'Get published Live Editor layout per (pageKey, locale), ordered pricing plans, partners, FAQs, and data counts (never exposes drafts)' })
  getPublicLiveLayout(
    @Query('pageKey') pageKey?: string,
    @Query('locale') locale?: string,
  ) {
    return this.liveEditor.getPublicLiveLayout(pageKey || 'home', normalizeBoslaLocale(locale));
  }

  @Get('brand')
  @Header('Cache-Control', 'no-store')
  getBrand() { return this.catalog.getBrand(); }

  @Get('home')
  @Header('Cache-Control', 'no-store, must-revalidate')
  @ApiOperation({ summary: 'Get database-driven homepage CMS, featured courses, paths, diplomas, and specialization quiz' })
  getHomeBundle(@Query('locale') locale?: string) {
    return this.catalog.getHomeBundle(normalizeBoslaLocale(locale));
  }

  @Get('categories')
  @ApiOperation({ summary: 'List public course categories ordered by sortOrder' })
  listCategories() {
    return this.catalog.listCategories();
  }

  @Get('section-visibility')
  @Header('Cache-Control', 'no-store, must-revalidate')
  @ApiOperation({ summary: 'Get admin-controlled explicit visibility flags per locale for public storefront sections' })
  getSectionVisibility(@Query('locale') locale?: string) {
    return this.catalog.getPublicSectionVisibility(normalizeBoslaLocale(locale));
  }

  @Get('homepage-courses')
  @Header('Cache-Control', 'no-store, must-revalidate')
  @ApiOperation({
    summary:
      'Get narrowly scoped public metadata of admin-approved, published courses for the homepage showcase',
  })
  getHomepageCourses() {
    return this.catalog.getHomepageCourses();
  }

  @Get('courses')
  @Header('Cache-Control', 'no-store, must-revalidate')
  @ApiOperation({ summary: 'List published courses with search and filtering' })
  listCourses(
    @Query('search') search?: string,
    @Query('category') categorySlug?: string,
    @Query('difficulty') difficulty?: string,
    @Query('free') free?: string,
  ) {
    return this.catalog.listPublishedCourses({
      search,
      categorySlug,
      difficulty,
      freeOnly: free === 'true',
    });
  }

  @Get('courses/:slug')
  @ApiOperation({ summary: 'Get published course details by slug' })
  getCourse(@Param('slug') slug: string) {
    return this.catalog.getPublishedCourseBySlug(slug);
  }

  @Get('learning-paths')
  @ApiOperation({ summary: 'List published learning paths' })
  listLearningPaths() {
    return this.catalog.listPublishedLearningPaths();
  }

  @Get('learning-paths/:slug')
  @ApiOperation({ summary: 'Get published learning path details by slug' })
  getLearningPath(@Param('slug') slug: string) {
    return this.catalog.getPublishedLearningPathBySlug(slug);
  }

  @Get('diplomas')
  @ApiOperation({ summary: 'List published diplomas' })
  listDiplomas() {
    return this.catalog.listPublishedDiplomas();
  }

  @Get('diplomas/:slug')
  @ApiOperation({ summary: 'Get published diploma details by slug' })
  getDiploma(@Param('slug') slug: string) {
    return this.catalog.getPublishedDiplomaBySlug(slug);
  }

  @Get('pages/:slug')
  @Header('Cache-Control', 'no-store, must-revalidate')
  @ApiOperation({ summary: 'Get CMS static/legal page by slug' })
  getPage(@Param('slug') slug: string) {
    return this.catalog.getCmsPage(slug);
  }

  @Post('specialization/rank')
  @SkipCsrf()
  @ApiOperation({ summary: 'Rank career specialization domains based on quiz weights' })
  rankSpecializations(
    @Body()
    body: {
      dimensionScores: Record<string, number>;
      speciesScores: Record<string, number>;
    },
  ) {
    return this.catalog.rankSpecializations(body);
  }

  @Post('leads')
  @SkipCsrf()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({ summary: 'Submit individual, corporate B2B, sponsor, or waitlist lead' })
  submitLead(@Body(new ZodValidationPipe(leadSubmissionSchema)) body: any) {
    return this.catalog.submitLead(body);
  }

  @Get('business-requests/mine')
  @UseGuards(SessionAuthGuard)
  myBusinessRequest(@CurrentUser() actor: AuthenticatedContextUser) {
    return this.catalog.businessRequestFor(actor.id);
  }

  @Post('business-requests')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @Throttle({ default: { limit: 4, ttl: 60_000 } })
  submitBusinessRequest(@CurrentUser() actor: AuthenticatedContextUser, @Body() body: unknown) {
    if (!body || typeof body !== 'object') throw new BadRequestException('بيانات الطلب مطلوبة');
    return this.catalog.submitBusinessRequest(actor.id, body);
  }

  @Post('company-consultations')
  @SkipCsrf()
  @Throttle({ default: { limit: 4, ttl: 60_000 } })
  submitConsultation(@Body() body: unknown) {
    if (!body || typeof body !== 'object') throw new BadRequestException('بيانات الطلب مطلوبة');
    return this.catalog.submitBusinessRequest(null, { ...body, service: 'CONSULTATION' });
  }

  @Post('partner-applications')
  @SkipCsrf()
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @ApiOperation({ summary: 'Submit a validated partner application persisted cleanly to LeadSubmission' })
  submitPartnerApplication(@Body(new ZodValidationPipe(partnerApplicationSchema)) body: any) {
    return this.catalog.submitPartnerApplication(body);
  }

  @Get('instructors/:id')
  @ApiOperation({ summary: 'Get trainer public profile and published courses' })
  getInstructorProfile(@Param('id') id: string) {
    return this.catalog.getInstructorPublicProfile(id);
  }
}
