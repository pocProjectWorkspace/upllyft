import {
    Controller,
    Get,
    Post,
    Patch,
    Delete,
    Body,
    Param,
    Query,
    UseGuards,
    Req,
    ForbiddenException,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorators';
import { Role } from '@prisma/client';
import { ClinicService } from './clinic.service';
import { ClinicAdminGuard, managedClinicFor } from '../common/clinic-admin';
import { PrismaService } from '../prisma/prisma.service';
import { resolveFacilityOrClinicScope } from '../common/facility-or-clinic-scope';
import {
    CreateClinicTherapistDto,
    UpdateTherapistScheduleDto,
    UpdateClinicDto,
    CreateSessionTypeDto,
    UpdateSessionTypeDto,
    UpsertSessionPricingDto,
    SetupPracticeDto,
} from './dto/clinic.dto';

/**
 * A therapist's own practice: see whether they run one, and set one up. Setting up
 * makes them its owner — the admin of that one clinic (see ClinicService.setupPractice).
 */
@Controller('clinic/practice')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PracticeController {
    constructor(private readonly clinicService: ClinicService) { }

    /** Also answers "may this user administer a clinic?" for the /clinic section. */
    @Get()
    @Roles(Role.ADMIN, Role.THERAPIST)
    async getStatus(@Req() req: any) {
        return this.clinicService.getPracticeStatus(req.user);
    }

    @Post()
    @Roles(Role.THERAPIST)
    async setup(@Body() dto: SetupPracticeDto, @Req() req: any) {
        return this.clinicService.setupPractice(req.user.id, dto);
    }
}

/**
 * Clinic administration: platform/clinic ADMINs and anyone who owns or administers
 * a clinic facility (e.g. a therapist running their own practice). Every handler
 * acts on req.managedClinic, set by ClinicAdminGuard.
 *
 * The therapist routes also accept `?facilityId=` (organisation workspaces that run
 * several clinics): the clinic is then that facility (Clinic.id === Facility.id),
 * and authority is resolved against it instead of the caller's managed clinic.
 */
@Controller('admin/clinic')
@UseGuards(JwtAuthGuard)
export class ClinicController {
    constructor(
        private readonly clinicService: ClinicService,
        private readonly prisma: PrismaService,
    ) { }

    /** The clinic a therapist-management call acts on. */
    private async clinicFor(req: any, facilityId?: string): Promise<string | null> {
        if (facilityId) {
            return resolveFacilityOrClinicScope(this.prisma, req.user, facilityId, { write: true });
        }
        // No facility named: exactly what ClinicAdminGuard + req.managedClinic did.
        const user = req.user;
        const managed = await managedClinicFor(this.prisma, user);
        if (user.role === 'ADMIN' || user.role === 'SUPERADMIN') return managed;
        if (managed) return managed;
        throw new ForbiddenException('Only the clinic owner or administrators can do this.');
    }

    @Get()
    @UseGuards(ClinicAdminGuard)
    async getClinic(@Req() req: any) {
        return this.clinicService.getClinic(req.managedClinic);
    }

    @Patch()
    @UseGuards(ClinicAdminGuard)
    async updateClinic(@Body() dto: UpdateClinicDto, @Req() req: any) {
        return this.clinicService.updateClinic(req.managedClinic, dto);
    }

    @Get('therapists')
    async getTherapists(@Req() req: any, @Query('facilityId') facilityId?: string) {
        return this.clinicService.getClinicTherapists(await this.clinicFor(req, facilityId));
    }

    @Post('therapists')
    async createTherapist(
        @Body() dto: CreateClinicTherapistDto,
        @Req() req: any,
        @Query('facilityId') facilityId?: string,
    ) {
        return this.clinicService.createClinicTherapist(await this.clinicFor(req, facilityId), dto);
    }

    @Patch('therapists/:therapistId/schedule')
    async updateSchedule(
        @Param('therapistId') therapistId: string,
        @Body() dto: UpdateTherapistScheduleDto,
        @Req() req: any,
        @Query('facilityId') facilityId?: string,
    ) {
        return this.clinicService.updateTherapistSchedule(therapistId, dto, await this.clinicFor(req, facilityId));
    }

    // --- Session Types ---

    @Get('therapists/:therapistId/session-types')
    async getSessionTypes(
        @Param('therapistId') therapistId: string,
        @Req() req: any,
        @Query('facilityId') facilityId?: string,
    ) {
        return this.clinicService.getTherapistSessionTypes(await this.clinicFor(req, facilityId), therapistId);
    }

    @Post('therapists/:therapistId/session-types')
    async createSessionType(
        @Param('therapistId') therapistId: string,
        @Body() dto: CreateSessionTypeDto,
        @Req() req: any,
        @Query('facilityId') facilityId?: string,
    ) {
        return this.clinicService.createSessionType(await this.clinicFor(req, facilityId), therapistId, dto);
    }

    @Patch('therapists/:therapistId/session-types/:sessionTypeId')
    async updateSessionType(
        @Param('therapistId') therapistId: string,
        @Param('sessionTypeId') sessionTypeId: string,
        @Body() dto: UpdateSessionTypeDto,
        @Req() req: any,
        @Query('facilityId') facilityId?: string,
    ) {
        return this.clinicService.updateSessionType(await this.clinicFor(req, facilityId), therapistId, sessionTypeId, dto);
    }

    @Delete('therapists/:therapistId/session-types/:sessionTypeId')
    async deleteSessionType(
        @Param('therapistId') therapistId: string,
        @Param('sessionTypeId') sessionTypeId: string,
        @Req() req: any,
        @Query('facilityId') facilityId?: string,
    ) {
        return this.clinicService.deleteSessionType(await this.clinicFor(req, facilityId), therapistId, sessionTypeId);
    }

    // --- Pricing ---

    @Get('therapists/:therapistId/pricing')
    async getPricing(
        @Param('therapistId') therapistId: string,
        @Req() req: any,
        @Query('facilityId') facilityId?: string,
    ) {
        return this.clinicService.getTherapistPricing(await this.clinicFor(req, facilityId), therapistId);
    }

    @Post('therapists/:therapistId/pricing')
    async upsertPricing(
        @Param('therapistId') therapistId: string,
        @Body() dto: UpsertSessionPricingDto,
        @Req() req: any,
        @Query('facilityId') facilityId?: string,
    ) {
        return this.clinicService.upsertSessionPricing(await this.clinicFor(req, facilityId), therapistId, dto);
    }
}
