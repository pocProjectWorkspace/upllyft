import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { ClinicOutcomesService } from './clinic-outcomes.service';
import { resolveFacilityOrClinicScope } from '../common/facility-or-clinic-scope';

/** Scope: see ClinicPatientsController. `?facilityId=` or the token's clinic. */
@Controller('admin/outcomes')
@UseGuards(JwtAuthGuard)
export class ClinicOutcomesController {
  constructor(
    private readonly outcomesService: ClinicOutcomesService,
    private readonly prisma: PrismaService,
  ) {}

  private scope(req: any, facilityId?: string) {
    return resolveFacilityOrClinicScope(this.prisma, req.user, facilityId);
  }

  @Get('summary')
  async getClinicSummary(@Req() req: any, @Query('facilityId') facilityId?: string) {
    return this.outcomesService.getClinicSummary(await this.scope(req, facilityId));
  }

  @Get('goals')
  async getGoalProgress(@Req() req: any, @Query('facilityId') facilityId?: string) {
    return this.outcomesService.getGoalProgress(await this.scope(req, facilityId));
  }

  @Get('screening-trends')
  async getScreeningTrends(@Req() req: any, @Query('facilityId') facilityId?: string) {
    return this.outcomesService.getScreeningTrends(await this.scope(req, facilityId));
  }

  @Get('patients')
  async getPatientOutcomes(
    @Req() req: any,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: 'asc' | 'desc',
    @Query('therapistId') therapistId?: string,
    @Query('facilityId') facilityId?: string,
  ) {
    return this.outcomesService.getPatientOutcomes({
      sortBy,
      sortOrder,
      therapistId,
      facilityId: await this.scope(req, facilityId),
    });
  }

  @Get('patient/:childId')
  async getPatientOutcomeDetail(
    @Param('childId') childId: string,
    @Req() req: any,
    @Query('facilityId') facilityId?: string,
  ) {
    return this.outcomesService.getPatientOutcomeDetail(childId, await this.scope(req, facilityId));
  }
}
