import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  CurrentUser,
  ExactSuperAdmin,
  type AuthenticatedContextUser,
} from '../../core/decorators';
import { CsrfGuard, RolesGuard, SessionAuthGuard } from '../../core/guards';
import { InstructorApplicationsService } from './instructor-applications.service';

@ApiTags('Instructor Applications')
@Controller('instructor-applications')
@UseGuards(SessionAuthGuard, CsrfGuard)
export class InstructorApplicationsController {
  constructor(
    @Inject(InstructorApplicationsService)
    private readonly service: InstructorApplicationsService,
  ) {}

  @Get('me')
  getMine(@CurrentUser() user: AuthenticatedContextUser) {
    return this.service.getMyApplication(user);
  }

  @Post()
  submit(
    @CurrentUser() user: AuthenticatedContextUser,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.service.submitMyApplication(user, body, req.ip);
  }
}

@ApiTags('Admin - Instructor Applications')
@Controller('admin/instructor-applications')
@UseGuards(SessionAuthGuard, RolesGuard, CsrfGuard)
@ExactSuperAdmin()
export class InstructorApplicationsAdminController {
  constructor(
    @Inject(InstructorApplicationsService)
    private readonly service: InstructorApplicationsService,
  ) {}

  @Get()
  list(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Query('status') status?: string,
  ) {
    return this.service.listApplicationsForAdmin(admin, status);
  }

  @Get('pending-count')
  pendingCount(@CurrentUser() admin: AuthenticatedContextUser) {
    return this.service.getPendingCountForAdmin(admin);
  }

  @Get(':id')
  detail(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('id') id: string,
  ) {
    return this.service.getApplicationDetailForAdmin(admin, id);
  }

  @Post(':id/review')
  review(
    @CurrentUser() admin: AuthenticatedContextUser,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.service.reviewApplication(admin, id, body, req.ip);
  }
}
