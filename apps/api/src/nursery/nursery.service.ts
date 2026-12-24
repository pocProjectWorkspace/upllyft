import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FacilityRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { hasConsent } from '../common/consent';
import { ClaimsService, CLAIM_TTL_DAYS, type GuardianDetails } from '../child-claims/claims.service';
import { assertFacilityMember, type FacilityActor } from '../common/facility-scope';
import { attachChildToFacility, childOnRoster } from '../common/child-scope';
import { AddRosterChildDto, UpdateRosterPlacementDto } from './dto/nursery.dto';

/**
 * The consent a nursery needs to hold a child's observations. One constant, used by
 * the grant, the roster flag and the access gate alike — if these three ever drift
 * apart, the roster will cheerfully report "consented" for a consent that does not
 * open the record.
 */
export const NURSERY_CONSENT_TYPE = 'DATA_PROCESSING' as const;

/** Roles that may put a child on a roster. A KEYWORKER observes; they do not enrol. */
const ROSTER_ADMIN_ROLES: FacilityRole[] = ['OWNER', 'ADMIN', 'INCLUSION_LEAD'];

@Injectable()
export class NurseryService {
  private readonly logger = new Logger(NurseryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly claims: ClaimsService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
  ) {}

  /**
   * The roster. Names and consent status — NOT records.
   *
   * Uses `childOnRoster`, which includes PENDING_CONSENT children, because a nursery
   * must be able to see who it is still waiting on in order to chase them. Opening
   * any of those children's records is a different question, answered by
   * `resolveChildAccess`, which requires an ACTIVE affiliation AND a live consent.
   * List is not read. That split is the whole design.
   */
  async roster(actor: FacilityActor, facilityId: string) {
    await assertFacilityMember(this.prisma, actor, facilityId);

    // One site: the facility is the path parameter, so its columns are dropped.
    return (await this.rosterRows([facilityId])).map(
      ({ facilityId: _facilityId, facilityName: _facilityName, ...row }) => row,
    );
  }

  /**
   * Roster rows for a set of facilities — one row per live (child, facility)
   * affiliation, each stamped with the facility it belongs to, so a group with
   * several sites sees a child enrolled at two of them twice, once per site.
   *
   * NO AUTHORISATION HERE. Callers assert membership first: `roster()` against the
   * one facility, the organisation-wide roster against the organisation. An empty
   * list returns nothing rather than everything.
   */
  async rosterRows(facilityIds: readonly string[]) {
    if (facilityIds.length === 0) return [];
    const facilityId = { in: [...facilityIds] };

    const children = await this.prisma.child.findMany({
      where: childOnRoster(facilityIds),
      select: {
        id: true,
        firstName: true,
        dateOfBirth: true,
        gender: true,
        affiliations: {
          where: {
            facilityId,
            status: { in: ['PENDING_CONSENT', 'ACTIVE'] },
            endedAt: null,
          },
          select: {
            id: true,
            status: true,
            dataScope: true,
            startedAt: true,
            facility: { select: { id: true, name: true } },
            room: { select: { id: true, name: true } },
            keyworker: {
              select: { id: true, user: { select: { id: true, name: true } } },
            },
          },
          orderBy: { startedAt: 'asc' },
        },
        // Both consents, not just the observation one. They are separate permissions
        // and the roster must not conflate them: a nursery that may note observations
        // still may not run a screening.
        consents: {
          where: { facilityId, revokedAt: null },
          select: { id: true, type: true, createdAt: true, facilityId: true },
        },
        guardians: {
          where: { isPrimaryContact: true },
          select: { fullName: true, email: true, userId: true },
          take: 1,
        },
        claims: {
          where: { facilityId },
          select: { id: true, status: true, expiresAt: true, facilityId: true },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { firstName: 'asc' },
    });

    return children.flatMap((c) => {
      const guardian = c.guardians[0];

      return c.affiliations.map((aff) => {
        // Consent and claims are granted TO A FACILITY. A consent held by the
        // nursery says nothing about the clinic next door in the same group.
        const consents = c.consents.filter(
          (x) => x.facilityId === aff.facility.id,
        );
        const claim = c.claims.find((x) => x.facilityId === aff.facility.id);
        const consentGranted = consents.some(
          (x) => x.type === NURSERY_CONSENT_TYPE,
        );
        const screeningConsentGranted = consents.some(
          (x) => x.type === 'ASSESSMENT',
        );

        return {
          facilityId: aff.facility.id,
          facilityName: aff.facility.name,
          childId: c.id,
          firstName: c.firstName,
          dateOfBirth: c.dateOfBirth,
          gender: c.gender,
          affiliationId: aff.id,
          affiliationStatus: aff.status,
          room: aff.room ?? null,
          keyworker: aff.keyworker
            ? { memberId: aff.keyworker.id, name: aff.keyworker.user.name }
            : null,
          // false => the record is LOCKED. The nursery may see this row and nothing
          // behind it. This is the gate working, not a bug.
          consentGranted,
          // A SEPARATE permission. Observing a child is not screening them.
          screeningConsentGranted,
          guardian: guardian
            ? {
                name: guardian.fullName,
                email: guardian.email,
                onPlatform: guardian.userId !== null,
              }
            : null,
          claim: claim
            ? { id: claim.id, status: claim.status, expiresAt: claim.expiresAt }
            : null,
        };
      });
    });
  }

  /**
   * Add a child to the roster, and invite their guardian to claim them.
   *
   * THE SHADOW-ACCOUNT TRAP, AND WHY WE DO NOT FALL INTO IT.
   *
   * `Child.profileId` is a REQUIRED FK to a parent's `UserProfile`, so a child cannot
   * exist without a parent account — but most nursery children have no parent on
   * Upllyft. The walk-in flow solved this by minting a `User` on the guardian's REAL
   * email with no password. That guardian could then neither register (`register()`
   * throws "User already exists") nor log in (`validateUser()` returns null with no
   * password), and the only way in was a password reset for an account they had no
   * idea existed.
   *
   * So: the placeholder child hangs off a SYNTHETIC profile, and the guardian's real
   * email lives on the `Guardian` row and the `ChildClaim` — never on a `User`. Their
   * address stays free, and the account they eventually hold is one they knowingly
   * created.
   *
   * AND NO CONSENT IS CREATED HERE. The affiliation lands at PENDING_CONSENT. A
   * nursery adding a child to a roster is a statement about attendance; it is not
   * the guardian agreeing to anything, and it must never be recorded as if it were.
   */
  async addChild(actor: FacilityActor, facilityId: string, dto: AddRosterChildDto) {
    await assertFacilityMember(this.prisma, actor, facilityId, ROSTER_ADMIN_ROLES);

    await this.assertPlacementValid(facilityId, dto.roomId, dto.keyworkerId);

    const dob = new Date(dto.dateOfBirth);
    if (Number.isNaN(dob.getTime()) || dob > new Date()) {
      throw new BadRequestException('Date of birth must be a real date in the past.');
    }

    const guardian: GuardianDetails = {
      name: dto.guardianName,
      email: dto.guardianEmail.toLowerCase().trim(),
      phone: dto.guardianPhone ?? null,
      relationship: dto.guardianRelationship ?? null,
    };

    const { childId, affiliationId, rawToken } = await this.prisma.$transaction(async tx => {
      const { childId } = await this.claims.createPlaceholderChild(tx, {
        firstName: dto.firstName,
        dateOfBirth: dob,
        gender: dto.gender,
        guardian,
        referralSource: 'Nursery roster',
      });

      const { affiliationId } = await attachChildToFacility(tx, childId, facilityId, {
        type: 'ENROLLED',
        roomId: dto.roomId ?? null,
        keyworkerId: dto.keyworkerId ?? null,
        // status defaults to PENDING_CONSENT for an enrolment. Stated, not assumed.
      });

      const rawToken = await this.claims.createInvite(tx, {
        childId,
        affiliationId,
        facilityId,
        guardian,
        createdById: actor.id,
      });

      return { childId, affiliationId, rawToken };
    });

    await this.claims.sendInvite(facilityId, guardian, dto.firstName, rawToken);

    this.logger.log(
      `Roster add: child ${childId} enrolled at facility ${facilityId} (PENDING_CONSENT) by ${actor.id}`,
    );

    return { childId, affiliationId, claimSent: true };
  }

  /** Move a child between rooms, or reassign their keyworker. */
  async updatePlacement(
    actor: FacilityActor,
    facilityId: string,
    affiliationId: string,
    dto: UpdateRosterPlacementDto,
  ) {
    await assertFacilityMember(this.prisma, actor, facilityId, ROSTER_ADMIN_ROLES);

    const affiliation = await this.prisma.childAffiliation.findFirst({
      where: { id: affiliationId, facilityId, endedAt: null },
      select: { id: true },
    });
    if (!affiliation) throw new NotFoundException('This child is not on your roster.');

    await this.assertPlacementValid(
      facilityId,
      dto.roomId ?? undefined,
      dto.keyworkerId ?? undefined,
    );

    return this.prisma.childAffiliation.update({
      where: { id: affiliationId },
      data: {
        ...(dto.roomId !== undefined && { roomId: dto.roomId }),
        ...(dto.keyworkerId !== undefined && { keyworkerId: dto.keyworkerId }),
      },
      select: { id: true, roomId: true, keyworkerId: true },
    });
  }

  /**
   * A child has left the nursery. ENDS the affiliation — it does not delete the
   * child, who exists independently of any one setting.
   */
  async endEnrolment(actor: FacilityActor, facilityId: string, affiliationId: string) {
    await assertFacilityMember(this.prisma, actor, facilityId, ROSTER_ADMIN_ROLES);

    const affiliation = await this.prisma.childAffiliation.findFirst({
      where: { id: affiliationId, facilityId, endedAt: null },
      select: { id: true },
    });
    if (!affiliation) throw new NotFoundException('This child is not on your roster.');

    await this.prisma.$transaction([
      this.prisma.childAffiliation.update({
        where: { id: affiliationId },
        data: { status: 'ENDED', endedAt: new Date() },
      }),
      // An unclaimed invite for a child who has left is a live link to a record the
      // facility no longer has any relationship with. Kill it.
      this.prisma.childClaim.updateMany({
        where: { affiliationId, status: 'PENDING' },
        data: { status: 'REVOKED' },
      }),
    ]);

    return { ended: true };
  }

  /**
   * Ask the guardian for permission to run a developmental screening.
   *
   * A SEPARATE ASK, DELIBERATELY. F3's consent lets the nursery note observations. A
   * screening is a different thing: a structured questionnaire producing a scored,
   * referable report about their child. Rolling it into the observation consent would
   * be exactly the silent scope creep that consent exists to prevent — so the nursery
   * has to ask, in as many words, and the guardian has to say yes.
   *
   * This does NOT create a consent. It sends an email. Only the guardian can grant.
   */
  async requestScreeningConsent(
    actor: FacilityActor,
    facilityId: string,
    affiliationId: string,
  ) {
    await assertFacilityMember(this.prisma, actor, facilityId, ROSTER_ADMIN_ROLES);

    const affiliation = await this.prisma.childAffiliation.findFirst({
      where: { id: affiliationId, facilityId, endedAt: null },
      select: {
        id: true,
        status: true,
        childId: true,
        child: {
          select: {
            firstName: true,
            guardians: {
              where: { isPrimaryContact: true },
              select: { fullName: true, email: true, userId: true },
              take: 1,
            },
          },
        },
        facility: { select: { name: true } },
      },
    });

    if (!affiliation) throw new NotFoundException('This child is not on your roster.');

    // You cannot ask for a second permission from someone who has not granted the
    // first. An unclaimed child has no guardian on the platform to ask.
    if (affiliation.status !== 'ACTIVE') {
      throw new BadRequestException(
        'This child’s guardian hasn’t confirmed them yet. They need to accept the invite first.',
      );
    }

    const existing = await hasConsent(
      this.prisma,
      affiliation.childId,
      facilityId,
      'ASSESSMENT',
    );
    if (existing) {
      throw new BadRequestException('This guardian has already agreed to screening.');
    }

    const guardian = affiliation.child.guardians[0];
    if (!guardian?.email) {
      throw new BadRequestException('We have no email address for this child’s guardian.');
    }

    const base = this.config.get<string>('FRONTEND_URL', 'http://localhost:3000');
    const link = `${base}/children/${affiliation.childId}/permissions`;
    const childName = affiliation.child.firstName;
    const facilityName = affiliation.facility.name;

    await this.email
      .sendEmail({
        to: guardian.email,
        subject: `${facilityName} would like to run a developmental check for ${childName}`,
        html: `
          <p>Hello ${guardian.fullName},</p>
          <p><strong>${facilityName}</strong> would like your permission to complete a developmental
             screening for <strong>${childName}</strong>.</p>
          <p>It's a questionnaire their keyworker fills in about what they see day to day — how
             ${childName} is moving, playing, talking and getting on with other children. It takes
             about 15 minutes and it is <strong>not a diagnosis</strong>. It's a way of noticing
             early whether anything might be worth a closer look.</p>
          <p>You'll see everything they record, and you can change your mind at any time.</p>
          <p><a href="${link}">Review this request</a></p>
          <p>It's completely fine to say no. ${childName}'s place and care are not affected either way.</p>
        `,
        text:
          `${facilityName} would like permission to complete a developmental screening for ${childName}. ` +
          `You'll see everything they record and can withdraw at any time. It's fine to say no. ` +
          `Review: ${link}`,
      })
      .catch((e: any) => {
        this.logger.error(`Screening-consent request to ${guardian.email} failed: ${e?.message}`);
      });

    this.logger.log(
      `Screening consent requested for child ${affiliation.childId} at facility ${facilityId} by ${actor.id}`,
    );

    return { requested: true, sentTo: guardian.email };
  }

  /** Re-send the claim link — the commonest support request there will ever be. */
  async resendClaim(actor: FacilityActor, facilityId: string, affiliationId: string) {
    await assertFacilityMember(this.prisma, actor, facilityId, ROSTER_ADMIN_ROLES);

    const claim = await this.prisma.childClaim.findFirst({
      where: { affiliationId, facilityId, status: 'PENDING' },
      select: {
        id: true,
        guardianEmail: true,
        guardianName: true,
        child: { select: { firstName: true } },
      },
    });
    if (!claim) throw new NotFoundException('No pending claim for this child.');

    // Rotate the token rather than re-sending the old one: the previous link may be
    // sitting in a forwarded email or a shared inbox.
    const { rawToken, tokenHash, codeHash } = this.claims.mintToken();

    await this.prisma.childClaim.update({
      where: { id: claim.id },
      data: {
        tokenHash,
        codeHash,
        expiresAt: new Date(Date.now() + CLAIM_TTL_DAYS * 86_400_000),
      },
    });

    await this.claims.sendInvite(
      facilityId,
      { name: claim.guardianName, email: claim.guardianEmail },
      claim.child.firstName,
      rawToken,
    );

    return { sent: true };
  }

  // ─── Internals ────────────────────────────────────────────────────────────

  /** A room or keyworker from another facility must not be assignable. */
  private async assertPlacementValid(
    facilityId: string,
    roomId?: string,
    keyworkerId?: string,
  ): Promise<void> {
    if (roomId) {
      const room = await this.prisma.room.findFirst({
        where: { id: roomId, facilityId },
        select: { id: true },
      });
      if (!room) throw new NotFoundException('Room not found at this facility.');
    }

    if (keyworkerId) {
      const member = await this.prisma.facilityMember.findFirst({
        where: { id: keyworkerId, facilityId, status: 'ACTIVE' },
        select: { id: true },
      });
      if (!member) throw new NotFoundException('Keyworker is not staff at this facility.');
    }
  }

}
