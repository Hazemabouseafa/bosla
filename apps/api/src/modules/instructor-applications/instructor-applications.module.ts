import { Module } from '@nestjs/common';
import {
  InstructorApplicationsAdminController,
  InstructorApplicationsController,
} from './instructor-applications.controller';
import { InstructorApplicationsService } from './instructor-applications.service';

@Module({
  controllers: [
    InstructorApplicationsController,
    InstructorApplicationsAdminController,
  ],
  providers: [InstructorApplicationsService],
  exports: [InstructorApplicationsService],
})
export class InstructorApplicationsModule {}
