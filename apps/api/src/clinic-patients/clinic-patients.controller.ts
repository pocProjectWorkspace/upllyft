import {
  Controller,
  Get,
  Patch,
  Post,
  Param,
  Body,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { ClinicPatientsService } from './clinic-patients.service';
import { resolveFacilityOrClinicScope } from '../common/facility-or-clinic-scope';
import {
  ListPatientsQueryDto,
  UpdatePatientStatusDto,
  AssignTherapistDto,
  CreateWalkinPatientDto,
} from './dto/clinic-patients.dto';

/**
 * Scope: `?facilityId=` names the clinic explicitly (organisation workspaces that
 * run several clinics); without it the token's clinicId applies, exactly as before.
 * Role checks moved from `@Roles(ADMIN, THERAPIST)` into the resolver, because a
 * facility member or organisation admin may hold any platform role.
 */
@Controller('admin/patients')
@UseGuards(JwtAuthGuard)
export class ClinicPatientsController {
  constructor(
    private readonly clinicPatientsService: ClinicPatientsService,
    private readonly prisma: PrismaService,
  ) {}

  private scope(req: any, facilityId?: string, write = false) {
    return resolveFacilityOrClinicScope(this.prisma, req.user, facilityId, { write });
  }

  @Post()
  async createWalkinPatient(
    @Body() dto: CreateWalkinPatientDto,
    @Req() req: any,
    @Query('facilityId') facilityId?: string,
  ) {
    return this.clinicPatientsService.createWalkinPatient(dto, req.user.id, await this.scope(req, facilityId, true));
  }

  @Get()
  async listPatients(@Query() query: ListPatientsQueryDto, @Req() req: any, @Query('facilityId') facilityId?: string) {
    return this.clinicPatientsService.listPatients(query, await this.scope(req, facilityId));
  }

  @Get('therapists')
  async getTherapistsList(@Req() req: any, @Query('facilityId') facilityId?: string) {
    return this.clinicPatientsService.getTherapistsList(await this.scope(req, facilityId));
  }

  @Get(':childId')
  async getPatientDetail(
    @Param('childId') childId: string,
    @Req() req: any,
    @Query('facilityId') facilityId?: string,
  ) {
    return this.clinicPatientsService.getPatientDetail(childId, await this.scope(req, facilityId));
  }

  @Patch(':childId')
  async updatePatientStatus(
    @Param('childId') childId: string,
    @Body() dto: UpdatePatientStatusDto,
    @Req() req: any,
    @Query('facilityId') facilityId?: string,
  ) {
    return this.clinicPatientsService.updatePatientStatus(childId, dto, await this.scope(req, facilityId, true));
  }

  @Post(':childId/assign')
  async assignTherapist(
    @Param('childId') childId: string,
    @Body() dto: AssignTherapistDto,
    @Req() req: any,
    @Query('facilityId') facilityId?: string,
  ) {
    return this.clinicPatientsService.assignTherapist(childId, dto, await this.scope(req, facilityId, true));
  }
}
