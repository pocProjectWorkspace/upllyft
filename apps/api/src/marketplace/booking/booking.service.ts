import { Injectable, BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { PaymentService } from '../payment/payment.service';
import { GoogleMeetService } from '../common/google-meet.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { addHours, addMinutes, differenceInHours, isPast } from 'date-fns';
import { BOOKABLE_THERAPIST_WHERE } from '../common/therapist-discovery';

@Injectable()
export class BookingService {
    private readonly logger = new Logger(BookingService.name);

    constructor(
        private prisma: PrismaService,
        private paymentService: PaymentService,
        private googleMeetService: GoogleMeetService,
        private eventEmitter: EventEmitter2,
    ) { }

    /**
     * Create a new booking
     */
    async createBooking(
        patientId: string,
        therapistId: string,
        sessionTypeId: string,
        startDateTime: Date,
        timezone: string,
        patientNotes?: string,
        patientFiles?: string[],
        childId?: string,
    ) {
        // A booking may name which child it is for — but only the child's own guardian
        // can make that link.
        if (childId) {
            const child = await this.prisma.child.findUnique({
                where: { id: childId },
                select: { profile: { select: { userId: true } } },
            });
            if (!child) throw new BadRequestException('Child not found');
            if (child.profile?.userId !== patientId) {
                const guardian = await this.prisma.guardian.findFirst({
                    where: { childId, userId: patientId, hasAuthorityToConsent: true },
                    select: { id: true },
                });
                if (!guardian) throw new BadRequestException('You do not have access to this child');
            }
        }

        // Same rule as search: a therapist hidden from parents cannot be booked by link.
        const therapist = await this.prisma.therapistProfile.findFirst({
            where: { id: therapistId, ...BOOKABLE_THERAPIST_WHERE },
            include: { user: true },
        });

        if (!therapist) {
            throw new BadRequestException('Therapist is not available for bookings');
        }

        // Validate session type
        const sessionType = await this.prisma.sessionType.findUnique({
            where: { id: sessionTypeId },
        });

        if (!sessionType || !sessionType.isActive) {
            throw new BadRequestException('Session type not found or inactive');
        }
        if (sessionType.therapistId && sessionType.therapistId !== therapistId) {
            throw new BadRequestException('Session type does not belong to this therapist');
        }

        // Calculate end time
        const endDateTime = addMinutes(startDateTime, sessionType.duration);

        // Check minimum notice requirement (12 hours)
        const hoursUntilSession = differenceInHours(startDateTime, new Date());
        if (hoursUntilSession < 12) {
            throw new BadRequestException('Bookings must be made at least 12 hours in advance');
        }

        // Check if slot is available
        const conflictingBooking = await this.prisma.booking.findFirst({
            where: {
                therapistId,
                startDateTime: {
                    lte: endDateTime,
                },
                endDateTime: {
                    gte: startDateTime,
                },
                status: {
                    in: ['PENDING_ACCEPTANCE', 'CONFIRMED', 'IN_PROGRESS'],
                },
            },
        });

        if (conflictingBooking) {
            throw new BadRequestException('This time slot is no longer available');
        }

        // Get session price
        const pricing = await this.getSessionPrice(therapistId, sessionTypeId);

        // Determine organization ID
        const orgLink = await this.prisma.therapistOrganizationLink.findFirst({
            where: {
                therapistId,
                status: 'APPROVED',
            },
        });

        const organizationId = orgLink?.organizationId || null;

        // Get commission percentage (therapist-specific > org-specific > global platform)
        const platformFeePercent = await this.getCommissionPercentage(therapistId, organizationId);
        const platformFee = pricing.price * (platformFeePercent / 100);
        const therapistAmount = pricing.price - platformFee;

        // Check if therapist has Stripe payment setup
        const hasPaymentSetup = therapist.stripeAccountId && therapist.stripeOnboardingComplete;

        // Create booking
        const booking = await this.prisma.booking.create({
            data: {
                patientId,
                therapistId,
                sessionTypeId,
                organizationId,
                startDateTime,
                endDateTime,
                timezone,
                duration: sessionType.duration,
                status: hasPaymentSetup ? 'PENDING_PAYMENT' : 'PENDING_ACCEPTANCE',
                subtotal: pricing.price,
                platformFee,
                platformFeePercentage: platformFeePercent,
                therapistAmount,
                organizationAmount: 0,
                currency: pricing.currency,
                patientNotes,
                patientFiles: patientFiles || [],
                childId: childId || null,
                acceptanceDeadline: addHours(new Date(), 4),
            },
        });

        // Create payment intent if therapist has Stripe setup
        if (hasPaymentSetup) {
            const paymentIntent = await this.paymentService.createBookingPaymentIntent(
                booking.id,
                pricing.price,
                pricing.currency,
            );

            return {
                booking,
                clientSecret: paymentIntent.clientSecret,
                acceptanceDeadline: booking.acceptanceDeadline,
            };
        }

        // No payment setup — booking goes directly to pending acceptance
        this.logger.warn(`Therapist ${therapistId} has no Stripe setup — skipping payment for booking ${booking.id}`);

        return {
            booking,
            clientSecret: null,
            acceptanceDeadline: booking.acceptanceDeadline,
        };
    }

    /**
     * Get session pricing for therapist/session type
     */
    private async getSessionPrice(therapistId: string, sessionTypeId: string) {
        // Check if therapist has custom pricing
        const customPricing = await this.prisma.sessionPricing.findUnique({
            where: {
                therapistId_sessionTypeId: {
                    therapistId,
                    sessionTypeId,
                },
            },
        });

        if (customPricing) {
            return {
                price: customPricing.price,
                currency: customPricing.currency,
            };
        }

        // Use default session type pricing
        const sessionType = await this.prisma.sessionType.findUnique({
            where: { id: sessionTypeId },
        });

        if (!sessionType) {
            throw new BadRequestException('Session type not found');
        }

        return {
            price: sessionType.defaultPrice,
            currency: sessionType.currency,
        };
    }

    /**
     * Get commission percentage for a booking
     * Priority: Therapist-specific > Organization-specific > Global platform setting
     */
    private async getCommissionPercentage(therapistId: string, organizationId: string | null): Promise<number> {
        // 1. Check if therapist has a custom commission rate
        const therapist = await this.prisma.therapistProfile.findUnique({
            where: { id: therapistId },
            select: { commissionPercentage: true },
        });

        if (therapist?.commissionPercentage !== null && therapist?.commissionPercentage !== undefined) {
            return therapist.commissionPercentage;
        }

        // 2. Check if organization has a custom commission rate
        if (organizationId) {
            const organization = await this.prisma.organization.findUnique({
                where: { id: organizationId },
                select: { commissionPercentage: true },
            });

            if (organization?.commissionPercentage !== null && organization?.commissionPercentage !== undefined) {
                return organization.commissionPercentage;
            }
        }

        // 3. Fall back to global platform setting
        const platformSettings = await this.prisma.platformSettings.findFirst();
        return platformSettings?.platformCommissionPercentage || 15; // Default to 15% if no settings exist
    }

    /**
     * Therapist accepts booking
     */
    async acceptBooking(bookingId: string, therapistId: string) {
        const booking = await this.prisma.booking.findUnique({
            where: { id: bookingId },
            include: {
                patient: true,
                therapist: { include: { user: true } },
                sessionType: true,
            },
        });

        if (!booking) {
            throw new NotFoundException('Booking not found');
        }

        if (booking.therapistId !== therapistId) {
            throw new BadRequestException('Unauthorized to accept this booking');
        }

        if (booking.status !== 'PENDING_ACCEPTANCE') {
            throw new BadRequestException('Booking is not in pending acceptance state');
        }

        // Check if acceptance deadline has passed
        if (booking.acceptanceDeadline && isPast(booking.acceptanceDeadline)) {
            // Auto-cancel and refund
            await this.cancelBookingAutomatically(bookingId, 'Acceptance deadline expired');
            throw new BadRequestException('Acceptance deadline has passed');
        }

        // Generate Google Meet link and calendar event
        const { meetLink, calendarEventId } = await this.generateGoogleMeetLink(booking);

        // Update booking
        const updatedBooking = await this.prisma.booking.update({
            where: { id: bookingId },
            data: {
                status: 'CONFIRMED',
                therapistAcceptedAt: new Date(),
                googleMeetLink: meetLink,
                calendarEventId,
            },
        });

        this.logger.log(`Therapist ${therapistId} accepted booking ${bookingId}`);

        // Emit event for push notifications
        this.eventEmitter.emit('booking.confirmed', {
            bookingId: booking.id,
            patientId: booking.patientId,
            therapistUserId: booking.therapist.user.id,
            therapistName: booking.therapist.user.name || 'Therapist',
            patientName: booking.patient.name || 'Patient',
            startDateTime: booking.startDateTime.toISOString(),
            endDateTime: booking.endDateTime.toISOString(),
        });

        return updatedBooking;
    }

    /**
     * Therapist rejects booking
     */
    async rejectBooking(bookingId: string, therapistId: string, reason: string) {
        const booking = await this.prisma.booking.findUnique({
            where: { id: bookingId },
        });

        if (!booking) {
            throw new NotFoundException('Booking not found');
        }

        if (booking.therapistId !== therapistId) {
            throw new BadRequestException('Unauthorized to reject this booking');
        }

        if (booking.status !== 'PENDING_ACCEPTANCE') {
            throw new BadRequestException('Booking is not in pending acceptance state');
        }

        // Process refund
        await this.paymentService.processCancellationRefund(bookingId, therapistId);

        // Update booking
        await this.prisma.booking.update({
            where: { id: bookingId },
            data: {
                therapistRejectedAt: new Date(),
                rejectionReason: reason,
            },
        });

        this.logger.log(`Therapist ${therapistId} rejected booking ${bookingId}`);

        // TODO: Send notification to patient

        return { message: 'Booking rejected and refunded' };
    }

    /**
     * Patient cancels booking
     */
    async cancelBooking(bookingId: string, userId: string, reason?: string) {
        const booking = await this.prisma.booking.findUnique({
            where: { id: bookingId },
        });

        if (!booking) {
            throw new NotFoundException('Booking not found');
        }

        if (booking.patientId !== userId && booking.therapistId !== userId) {
            throw new BadRequestException('Unauthorized to cancel this booking');
        }

        if (!['PENDING_ACCEPTANCE', 'CONFIRMED'].includes(booking.status)) {
            throw new BadRequestException('Booking cannot be cancelled in current state');
        }

        // Process refund based on cancellation policy
        await this.paymentService.processCancellationRefund(bookingId, userId);

        this.logger.log(`Booking ${bookingId} cancelled by user ${userId}`);

        // TODO: Send notifications

        return { message: 'Booking cancelled successfully' };
    }

    /**
     * Move a booking to a new time. Either side can do it: the parent who booked, or the
     * therapist (matched by user, since Booking.therapistId is the TherapistProfile id).
     * Same rules as booking: 12 hours' notice and no overlap with the therapist's other
     * sessions. Price, payment and status stay as they are.
     */
    async rescheduleBooking(bookingId: string, userId: string, startDateTime: Date, timezone: string) {
        const booking = await this.prisma.booking.findUnique({
            where: { id: bookingId },
            include: { therapist: { include: { user: true } }, patient: true },
        });
        if (!booking) throw new NotFoundException('Booking not found');

        const isPatient = booking.patientId === userId;
        const isTherapist = booking.therapist.userId === userId;
        if (!isPatient && !isTherapist) {
            throw new BadRequestException('Unauthorized to reschedule this booking');
        }

        if (!['PENDING_ACCEPTANCE', 'ACCEPTED', 'CONFIRMED'].includes(booking.status)) {
            throw new BadRequestException('Booking cannot be rescheduled in its current state');
        }
        if (booking.startDateTime <= new Date()) {
            throw new BadRequestException('This session has already started');
        }
        if (Number.isNaN(startDateTime.getTime())) {
            throw new BadRequestException('Invalid start time');
        }
        if (startDateTime.getTime() === booking.startDateTime.getTime()) {
            throw new BadRequestException('Choose a different time');
        }
        if (differenceInHours(startDateTime, new Date()) < 12) {
            throw new BadRequestException('Sessions must be rescheduled at least 12 hours in advance');
        }

        const endDateTime = addMinutes(startDateTime, booking.duration);
        const conflict = await this.prisma.booking.findFirst({
            where: {
                id: { not: bookingId },
                therapistId: booking.therapistId,
                startDateTime: { lt: endDateTime },
                endDateTime: { gt: startDateTime },
                status: { in: ['PENDING_ACCEPTANCE', 'ACCEPTED', 'CONFIRMED', 'IN_PROGRESS'] },
            },
            select: { id: true },
        });
        if (conflict) throw new BadRequestException('This time slot is no longer available');

        const updated = await this.prisma.booking.update({
            where: { id: bookingId },
            data: { startDateTime, endDateTime, timezone, rescheduledAt: new Date() },
        });

        // Keep the Meet invite in step; a calendar failure must not undo the reschedule.
        if (booking.calendarEventId) {
            try {
                await this.googleMeetService.updateMeetingEvent(booking.calendarEventId, startDateTime, endDateTime, timezone);
            } catch (error) {
                this.logger.error(`Calendar update failed for booking ${bookingId}: ${(error as Error).message}`);
            }
        }

        this.eventEmitter.emit('booking.rescheduled', {
            bookingId,
            patientId: booking.patientId,
            therapistUserId: booking.therapist.userId,
            rescheduledBy: isPatient ? 'PATIENT' : 'THERAPIST',
            byName: (isPatient ? booking.patient.name : booking.therapist.user.name) || (isPatient ? 'The parent' : 'Your therapist'),
            startDateTime: startDateTime.toISOString(),
        });

        this.logger.log(`Booking ${bookingId} rescheduled by ${isPatient ? 'patient' : 'therapist'} ${userId}`);
        return updated;
    }

    /**
     * Auto-cancel booking (e.g., when acceptance deadline expires)
     */
    private async cancelBookingAutomatically(bookingId: string, reason: string) {
        await this.prisma.booking.update({
            where: { id: bookingId },
            data: {
                status: 'CANCELLED_BY_PATIENT',
                cancelledAt: new Date(),
                cancellationReason: reason,
            },
        });

        // Process full refund
        await this.paymentService.processCancellationRefund(bookingId, 'SYSTEM');
    }

    /**
     * Mark session as completed by patient or therapist
     */
    async confirmSessionCompletion(bookingId: string, userId: string, userType: 'PATIENT' | 'THERAPIST') {
        const booking = await this.prisma.booking.findUnique({
            where: { id: bookingId },
        });

        if (!booking) {
            throw new NotFoundException('Booking not found');
        }

        if (userType === 'PATIENT' && booking.patientId !== userId) {
            throw new BadRequestException('Unauthorized');
        }

        if (userType === 'THERAPIST' && booking.therapistId !== userId) {
            throw new BadRequestException('Unauthorized');
        }

        const updateData: any = {};

        if (userType === 'PATIENT') {
            updateData.patientConfirmedCompletion = true;
        } else {
            updateData.therapistConfirmedCompletion = true;
        }

        // Update booking
        const updatedBooking = await this.prisma.booking.update({
            where: { id: bookingId },
            data: updateData,
        });

        // If both confirmed, mark as completed
        if (updatedBooking.patientConfirmedCompletion && updatedBooking.therapistConfirmedCompletion) {
            await this.prisma.booking.update({
                where: { id: bookingId },
                data: {
                    status: 'COMPLETED',
                    sessionCompletedAt: new Date(),
                },
            });

            this.logger.log(`Booking ${bookingId} marked as completed`);

            // TODO: Trigger escrow release after 2 hours
        }

        return { message: 'Session completion confirmed' };
    }

    /**
     * Get booking details
     */
    async getBooking(bookingId: string, userId: string) {
        const booking = await this.prisma.booking.findUnique({
            where: { id: bookingId },
            include: {
                patient: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        image: true,
                    },
                },
                therapist: {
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
                },
                sessionType: true,
            },
        });

        if (!booking) {
            throw new NotFoundException('Booking not found');
        }

        // Verify user has access
        if (booking.patientId !== userId && booking.therapist.userId !== userId) {
            throw new BadRequestException('Unauthorized to view this booking');
        }

        return booking;
    }

    /**
     * Get patient's bookings
     */
    async getPatientBookings(patientId: string, status?: string) {
        const where: any = { patientId };

        if (status) {
            where.status = status;
        }

        return this.prisma.booking.findMany({
            where,
            take: 100,
            include: {
                therapist: {
                    include: {
                        user: {
                            select: { id: true, name: true, image: true },
                        },
                    },
                },
                sessionType: true,
            },
            orderBy: {
                startDateTime: 'desc',
            },
        });
    }

    /**
     * Get therapist's bookings
     */
    async getTherapistBookings(therapistId: string, status?: string) {
        const where: any = { therapistId };

        if (status) {
            where.status = status;
        }

        return this.prisma.booking.findMany({
            where,
            take: 100,
            include: {
                patient: {
                    select: { id: true, name: true, image: true },
                },
                sessionType: true,
            },
            orderBy: {
                startDateTime: 'desc',
            },
        });
    }

    /**
     * Generate Google Meet link via Google Calendar API
     */
    private async generateGoogleMeetLink(booking: any): Promise<{ meetLink: string; calendarEventId: string | null }> {
        const therapistName = booking.therapist?.user?.name || 'Therapist';
        const therapistEmail = booking.therapist?.user?.email;
        const patientName = booking.patient?.name || 'Patient';
        const patientEmail = booking.patient?.email;
        const sessionTitle = booking.sessionType?.name || 'Therapy Session';

        return this.googleMeetService.createMeetingEvent(
            therapistEmail,
            patientEmail,
            patientName,
            therapistName,
            sessionTitle,
            new Date(booking.startDateTime),
            new Date(booking.endDateTime),
            booking.timezone || 'UTC',
            booking.id,
        );
    }
}
