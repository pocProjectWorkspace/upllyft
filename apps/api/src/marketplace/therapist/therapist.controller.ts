import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards, Req, NotFoundException } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/decorators/roles.decorators';
import { Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AvailabilityService } from '../booking/availability.service';
import {
    SetAvailabilityDto,
    AddAvailabilityExceptionDto,
    GetAvailableSlotsDto
} from '../booking/dto/booking.dto';
import { inferDepartment } from '../matching/matching.util';
import { TherapistSearchService, type TherapistSearchQuery } from './therapist-search.service';
import {
    BOOKABLE_THERAPIST_WHERE,
    LISTED_THERAPIST_WHERE,
    PUBLIC_THERAPIST_SELECT,
    normalizeCountry,
    toPublicTherapist,
} from '../common/therapist-discovery';

@Controller('marketplace/therapists')
@UseGuards(JwtAuthGuard)
export class TherapistProfileController {
    constructor(
        private prisma: PrismaService,
        private availabilityService: AvailabilityService,
        private therapistSearch: TherapistSearchService,
    ) { }

    /**
     * Parent-facing search: listed therapists (verified or pending), in the parent's country, with
     * optional city / discipline / source / price filters. See TherapistSearchService.
     */
    @Get()
    async searchTherapists(@Req() req: any, @Query() query: TherapistSearchQuery) {
        return this.therapistSearch.search(req.user, query);
    }

    /**
     * Get specific therapist profile - REORDERED: Must be after specific routes like 'me/profile', 'me/availability'
     * BUT 'me/*' routes are defined after this one? NO.
     * Express/NestJS routes scan order matters.
     * We should define specific paths BEFORE parameter paths.
     * Ideally 'me/profile' and 'me/availability' should be first if :id conflicts.
     * However, in this file, 'me/profile' is defined later.
     * Let's move 'me/*' routes to the TOP to be safe.
     */

    /**
     * Get current user's therapist profile
     */
    @Get('me/profile')
    async getMyProfile(@Req() req: any) {
        const userId = req.user.id;

        const therapist = await this.prisma.therapistProfile.findFirst({
            where: { userId },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        image: true,
                    },
                },
                sessionTypes: {
                    where: { isActive: true },
                },
            },
        });

        if (!therapist) {
            throw new NotFoundException('Therapist profile not found');
        }

        return therapist;
    }

    /**
     * Get current user's availability
     */
    @Get('me/availability')
    async getMyAvailability(@Req() req: any) {
        const userId = req.user.id;

        const therapistProfile = await this.prisma.therapistProfile.findFirst({
            where: { userId },
        });

        if (!therapistProfile) {
            throw new Error('Only therapists can view availability');
        }

        return this.availabilityService.getTherapistAvailability(therapistProfile.id);
    }

    /**
     * Create therapist profile
     */
    @Post('me/profile')
    async createProfile(@Body() dto: any, @Req() req: any) {
        const userId = req.user.id;

        // Check if profile already exists
        const existing = await this.prisma.therapistProfile.findFirst({
            where: { userId },
        });

        if (existing) {
            throw new Error('Therapist profile already exists');
        }

        // Location defaults to the account's own; the profile page lets them change it.
        const account = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { country: true, preferredRegion: true, city: true },
        });

        return this.prisma.therapistProfile.create({
            data: {
                userId,
                bio: dto.bio,
                credentials: dto.credentials || [],
                specializations: dto.specializations || [],
                yearsExperience: dto.yearsExperience,
                title: dto.title,
                profileImage: dto.profileImage,
                languages: dto.languages || [],
                defaultTimezone: dto.defaultTimezone || 'Asia/Kolkata',
                department: dto.department || inferDepartment(dto.title, dto.specializations),
                country: normalizeCountry(dto.country)
                    ?? normalizeCountry(account?.country)
                    ?? normalizeCountry(account?.preferredRegion),
                city: dto.city?.trim() || account?.city?.trim() || null,
            },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        image: true,
                    },
                },
            },
        });
    }

    /**
     * Update therapist profile
     */
    @Patch('me/profile')
    async updateProfile(@Body() dto: any, @Req() req: any) {
        const userId = req.user.id;

        const profile = await this.prisma.therapistProfile.findFirst({
            where: { userId },
        });

        if (!profile) {
            throw new NotFoundException('Therapist profile not found');
        }

        // Full name lives on the user, the same field the organisation's set-up wizard edits.
        if (typeof dto.name === 'string' && dto.name.trim()) {
            await this.prisma.user.update({ where: { id: userId }, data: { name: dto.name.trim() } });
        }

        // Fields shared with the organisation's set-up wizard: blank clears, undefined keeps.
        const optionalText = (v: unknown) =>
            typeof v === 'string' ? v.trim() || null : undefined;

        return this.prisma.therapistProfile.update({
            where: { id: profile.id },
            data: {
                phone: optionalText(dto.phone),
                branch: optionalText(dto.branch),
                qualification: optionalText(dto.qualification),
                university: optionalText(dto.university),
                bio: dto.bio,
                credentials: dto.credentials,
                specializations: dto.specializations,
                yearsExperience: dto.yearsExperience,
                title: dto.title,
                profileImage: dto.profileImage,
                languages: dto.languages,
                defaultTimezone: dto.defaultTimezone,
                // A therapist without a department gets one from what they just saved,
                // so discipline search finds them.
                ...(dto.department
                    ? { department: dto.department }
                    : !profile.department && (dto.title || dto.specializations)
                        ? { department: inferDepartment(dto.title ?? profile.title, dto.specializations ?? profile.specializations) }
                        : {}),
                ...(dto.country !== undefined ? { country: normalizeCountry(dto.country) } : {}),
                ...(dto.city !== undefined ? { city: dto.city?.trim() || null } : {}),
                ...(typeof dto.acceptingBookings === 'boolean' ? { acceptingBookings: dto.acceptingBookings } : {}),
                // Sliding scale / insurance-covered rate, also set in the organisation's Fees step.
                ...(typeof dto.slidingScaleAvailable === 'boolean' ? { slidingScaleAvailable: dto.slidingScaleAvailable } : {}),
                ...(dto.slidingScaleRate !== undefined
                    ? { slidingScaleRate: dto.slidingScaleRate === null || dto.slidingScaleRate === '' ? null : Number(dto.slidingScaleRate) }
                    : {}),
            },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        image: true,
                    },
                },
            },
        });
    }

    /**
     * Therapist: Set recurring availability
     */
    @Post('me/availability')
    async setAvailability(@Body() dto: SetAvailabilityDto, @Req() req: any) {
        const userId = req.user.id;

        const therapistProfile = await this.prisma.therapistProfile.findFirst({
            where: { userId },
        });

        if (!therapistProfile) {
            throw new Error('Only therapists can set availability');
        }

        return this.availabilityService.setRecurringAvailability(
            therapistProfile.id,
            dto.dayOfWeek,
            dto.startTime,
            dto.endTime,
            dto.timezone,
        );
    }

    /**
     * Therapist: Add availability exception
     */
    @Post('me/availability/exceptions')
    async addException(@Body() dto: AddAvailabilityExceptionDto, @Req() req: any) {
        const userId = req.user.id;

        const therapistProfile = await this.prisma.therapistProfile.findFirst({
            where: { userId },
        });

        if (!therapistProfile) {
            throw new Error('Only therapists can add exceptions');
        }

        return this.availabilityService.addAvailabilityException(
            therapistProfile.id,
            new Date(dto.date),
            dto.type,
            dto.startTime,
            dto.endTime,
            dto.reason,
        );
    }

    /**
     * Therapist: Remove an availability exception (leave / blocked time)
     */
    @Delete('me/availability/exceptions/:id')
    async deleteException(@Param('id') exceptionId: string, @Req() req: any) {
        const therapistProfile = await this.prisma.therapistProfile.findFirst({
            where: { userId: req.user.id },
        });
        if (!therapistProfile) {
            throw new NotFoundException('Only therapists can remove exceptions');
        }
        return this.availabilityService.deleteAvailabilityException(exceptionId, therapistProfile.id);
    }

    /**
     * Therapist: Delete availability
     */
    @Delete('me/availability/:id')
    async deleteAvailability(@Param('id') availabilityId: string, @Req() req: any) {
        const userId = req.user.id;

        const therapistProfile = await this.prisma.therapistProfile.findFirst({
            where: { userId },
        });

        if (!therapistProfile) {
            throw new Error('Only therapists can delete availability');
        }

        return this.availabilityService.deleteAvailability(availabilityId, therapistProfile.id);
    }

    /**
     * Phone and email of a directory listing, for a signed-in parent (or admin) who
     * pressed "Show contact". Only directory therapists — bookable ones are reached
     * through booking, so their details stay private.
     */
    @Get(':id/contact')
    @UseGuards(RolesGuard)
    @Roles(Role.USER, Role.ADMIN)
    async getDirectoryContact(@Param('id') therapistId: string) {
        const therapist = await this.prisma.therapistProfile.findFirst({
            where: { id: therapistId, directoryOnly: true, ...LISTED_THERAPIST_WHERE },
            select: { phone: true, user: { select: { email: true, phone: true } } },
        });
        if (!therapist) {
            throw new NotFoundException('Contact details are not available for this therapist');
        }
        return { phone: therapist.phone || therapist.user.phone || null, email: therapist.user.email };
    }

    /**
     * Get specific therapist profile
     * (Moved down to avoid conflict with 'me' routes if validation is strict, though unlikely for 'me' vs UUID)
     */
    @Get(':id')
    async getTherapistProfile(@Param('id') therapistId: string, @Req() req: any) {
        // A family that already booked this therapist can still open the profile after
        // they stop being listed; everyone else sees listed therapists only.
        const therapist = await this.prisma.therapistProfile.findFirst({
            where: {
                id: therapistId,
                OR: [LISTED_THERAPIST_WHERE, { bookings: { some: { patientId: req.user.id } } }],
            },
            select: PUBLIC_THERAPIST_SELECT,
        });

        if (!therapist) {
            throw new NotFoundException('Therapist not found');
        }

        const bookable = await this.prisma.therapistProfile.count({
            where: { id: therapistId, ...BOOKABLE_THERAPIST_WHERE },
        });

        return { ...toPublicTherapist(therapist), bookable: bookable > 0 };
    }

    /**
     * Get session types for a therapist
     */
    @Get(':id/session-types')
    async getTherapistSessionTypes(@Param('id') therapistId: string) {
        return this.prisma.sessionType.findMany({
            where: {
                therapistId,
                isActive: true,
            },
        });
    }

    /**
     * Get pricing for a therapist
     */
    @Get(':id/pricing')
    async getSessionPricing(@Param('id') therapistId: string) {
        return this.prisma.sessionPricing.findMany({
            where: { therapistId },
            include: {
                sessionType: true,
            },
        });
    }

    /**
     * Get therapist's available slots for a date
     */
    @Get(':id/slots')
    async getAvailableSlots(
        @Param('id') therapistId: string,
        @Query() query: GetAvailableSlotsDto,
    ) {
        const sessionType = await this.prisma.sessionType.findUnique({
            where: { id: query.sessionTypeId },
        });

        if (!sessionType) {
            throw new Error('Session type not found');
        }

        const parsedDate = new Date(query.date);

        return this.availabilityService.getAvailableSlots(
            therapistId,
            parsedDate,
            sessionType.duration,
            query.timezone,
        );
    }

    /**
     * Get all availability for a therapist (Public/Admin view)
     */
    @Get(':id/availability')
    async getTherapistAvailability(@Param('id') therapistId: string) {
        return this.availabilityService.getTherapistAvailability(therapistId);
    }
}
