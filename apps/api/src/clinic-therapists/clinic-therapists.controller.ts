import {
  Controller,
  Get,
  Patch,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { ClinicTherapistsService } from './clinic-therapists.service';
import { resolveFacilityOrClinicScope } from '../common/facility-or-clinic-scope';
import {
  ListTherapistsQueryDto,
  TherapistScheduleQueryDto,
  UpdateCredentialsDto,
} from './dto/clinic-therapists.dto';

/**
 * The clinic's therapist directory. EVERY method is facility-scoped: this module
 * previously filtered on `isActive` and nothing else, so any clinic admin saw every
 * therapist on the platform — and could edit their credentials.
 *
 * Scope: `?facilityId=` names the clinic explicitly (organisation workspaces that
 * run several clinics); without it the token's clinicId applies, exactly as before.
 * See ClinicPatientsController.
 */
@Controller('admin/therapists')
@UseGuards(JwtAuthGuard)
export class ClinicTherapistsController {
  constructor(
    private readonly clinicTherapistsService: ClinicTherapistsService,
    private readonly prisma: PrismaService,
  ) {}

  private scope(req: any, facilityId?: string, write = false) {
    return resolveFacilityOrClinicScope(this.prisma, req.user, facilityId, {
      write,
      legacyClinicAdmin: write,
    });
  }

  @Get()
  async listTherapists(
    @Query() query: ListTherapistsQueryDto,
    @Req() req: any,
    @Query('facilityId') facilityId?: string,
  ) {
    return this.clinicTherapistsService.listTherapists(query, await this.scope(req, facilityId));
  }

  @Get('schedule')
  async getConsolidatedSchedule(
    @Query() query: TherapistScheduleQueryDto,
    @Req() req: any,
    @Query('facilityId') facilityId?: string,
  ) {
    return this.clinicTherapistsService.getConsolidatedSchedule(
      query,
      await this.scope(req, facilityId),
    );
  }

  @Get(':id')
  async getTherapistDetail(
    @Param('id') id: string,
    @Req() req: any,
    @Query('facilityId') facilityId?: string,
  ) {
    return this.clinicTherapistsService.getTherapistDetail(id, await this.scope(req, facilityId));
  }

  @Get(':id/schedule')
  async getTherapistSchedule(
    @Param('id') id: string,
    @Query() query: TherapistScheduleQueryDto,
    @Req() req: any,
    @Query('facilityId') facilityId?: string,
  ) {
    return this.clinicTherapistsService.getTherapistSchedule(
      id,
      query,
      await this.scope(req, facilityId),
    );
  }

  /** Verifying a licence is how a therapist becomes assignable. Own facility only. */
  @Patch(':id/credentials')
  async updateCredentials(
    @Param('id') id: string,
    @Body() dto: UpdateCredentialsDto,
    @Req() req: any,
    @Query('facilityId') facilityId?: string,
  ) {
    return this.clinicTherapistsService.updateCredentials(
      id,
      dto,
      await this.scope(req, facilityId, true),
      req.user,
    );
  }
}
