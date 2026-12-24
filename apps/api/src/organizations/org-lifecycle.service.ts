import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrgKind, OrgLifecycleStatus, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { AdminCreateOrganizationDto, OrgReviewAction, UpdateOrgSetupDto } from './dto/org-lifecycle.dto';

/** Admin invitations last longer than member invites: a new customer may take a while. */
const ADMIN_INVITE_DAYS = 14;

/**
 * Which review action is allowed from which status, and where it leads.
 * ACTIVATE is also allowed from SETTING_UP so a platform admin can skip the
 * wizard for an org they set up by hand.
 */
const TRANSITIONS: Record<OrgReviewAction, { from: OrgLifecycleStatus[]; to: OrgLifecycleStatus }> = {
  ACTIVATE: { from: ['IN_REVIEW', 'SETTING_UP'], to: 'ACTIVE' },
  SEND_BACK: { from: ['IN_REVIEW'], to: 'SETTING_UP' },
  SUSPEND: { from: ['ACTIVE'], to: 'SUSPENDED' },
  REACTIVATE: { from: ['SUSPENDED'], to: 'ACTIVE' },
};

/** Fields an org admin fills in during setup; all must be present to submit. */
function missingForSubmit(org: {
  description: string | null;
  region: string | null;
  city: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
}): string[] {
  const missing: string[] = [];
  if (!org.description?.trim()) missing.push('description');
  if (!org.region?.trim()) missing.push('country');
  if (!org.city?.trim()) missing.push('city');
  if (!org.contactEmail?.trim() && !org.contactPhone?.trim()) missing.push('contact email or phone');
  return missing;
}

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

/**
 * The organisation onboarding journey: a platform admin creates the org and invites
 * its admin (INVITED), the admin accepts and fills in setup (SETTING_UP), submits it
 * (IN_REVIEW), and a platform admin activates it (ACTIVE) or sends it back.
 */
@Injectable()
export class OrgLifecycleService {
  private readonly logger = new Logger(OrgLifecycleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
  ) {}

  private get frontendUrl(): string {
    return this.config.get<string>('FRONTEND_URL', 'http://localhost:3000').replace(/\/$/, '');
  }

  /**
   * Where an organisation ADMIN lands: Upllyft for Organisations when ORG_APP_URL is
   * set, otherwise the hub. Member invites (OrganizationsService.inviteMember) still
   * go to the hub — a therapist joining a practice works there, not in the org app.
   */
  private get orgAppUrl(): string {
    return (this.config.get<string>('ORG_APP_URL') || this.frontendUrl).replace(/\/$/, '');
  }

  // ─── Platform admin ─────────────────────────────────────────

  /** Creates the org at INVITED and emails its admin an invitation. The creator is NOT added. */
  async createWithAdmin(dto: AdminCreateOrganizationDto, actorId: string) {
    const name = dto.name.trim();
    const slug = slugify(name);
    if (!slug) throw new BadRequestException('Organization name must contain letters or numbers');
    if (await this.prisma.organization.findUnique({ where: { slug }, select: { id: true } })) {
      throw new BadRequestException('Organization name already taken');
    }

    const adminEmail = dto.adminEmail.toLowerCase().trim();
    const token = randomBytes(32).toString('hex');

    const { org, actor } = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name,
          slug,
          description: dto.description?.trim() || null,
          kind: dto.kind ?? OrgKind.CLINIC_GROUP,
          status: 'INVITED',
        },
      });
      await tx.organizationInvitation.create({
        data: {
          email: adminEmail,
          name: dto.adminName?.trim() || null,
          organizationId: org.id,
          role: 'ADMIN',
          token,
          status: 'PENDING',
          invitedById: actorId,
          expiresAt: new Date(Date.now() + ADMIN_INVITE_DAYS * 86_400_000),
        },
      });
      const actor = await tx.user.findUnique({ where: { id: actorId }, select: { name: true } });
      return { org, actor };
    });

    await this.sendAdminInvite(adminEmail, token, actor?.name ?? 'The Upllyft team', org.name);
    this.logger.log(`Org ${org.slug} created INVITED by ${actorId}; admin invite to ${adminEmail}`);
    return org;
  }

  /** New token, fresh expiry, email again. Only while the org is still waiting for its admin. */
  async resendAdminInvite(orgId: string, actorId: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new NotFoundException('Organization not found');
    if (org.status !== 'INVITED') {
      throw new BadRequestException('This organisation has already accepted its invitation');
    }
    const invitation = await this.prisma.organizationInvitation.findFirst({
      where: { organizationId: orgId, role: 'ADMIN', status: { in: ['PENDING', 'EXPIRED'] } },
      orderBy: { createdAt: 'desc' },
    });
    if (!invitation) throw new NotFoundException('No admin invitation found for this organisation');

    const token = randomBytes(32).toString('hex');
    await this.prisma.organizationInvitation.update({
      where: { id: invitation.id },
      data: { token, status: 'PENDING', expiresAt: new Date(Date.now() + ADMIN_INVITE_DAYS * 86_400_000) },
    });
    const actor = await this.prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
    await this.sendAdminInvite(invitation.email, token, actor?.name ?? 'The Upllyft team', org.name);
    return { success: true, email: invitation.email };
  }

  /** Every org with its status, its admin (or the pending admin invite) and member count. */
  async adminList() {
    const orgs = await this.prisma.organization.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { members: { where: { status: 'ACTIVE' } }, communities: true } },
        members: {
          where: { role: 'ADMIN', status: 'ACTIVE' },
          select: { user: { select: { id: true, name: true, email: true } } },
          orderBy: { createdAt: 'asc' },
          take: 1,
        },
        invitations: {
          where: { role: 'ADMIN', status: 'PENDING' },
          select: { email: true, name: true, expiresAt: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    return orgs.map(({ members, invitations, ...org }) => ({
      ...org,
      admin: members[0]?.user ?? null,
      pendingAdminInvite: invitations[0] ?? null,
    }));
  }

  async review(orgId: string, action: OrgReviewAction, note: string | undefined, actorId: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new NotFoundException('Organization not found');

    const rule = TRANSITIONS[action];
    if (!rule.from.includes(org.status)) {
      throw new BadRequestException(`Cannot ${action.toLowerCase().replace('_', ' ')} an organisation that is ${org.status}`);
    }
    if (action === 'SEND_BACK' && !note?.trim()) {
      throw new BadRequestException('Say what needs to change when sending setup back');
    }

    const data: Prisma.OrganizationUpdateInput = { status: rule.to, reviewNote: note?.trim() || null };
    if (rule.to === 'ACTIVE') {
      data.activatedAt = new Date();
      data.activatedById = actorId;
    }
    const updated = await this.prisma.organization.update({ where: { id: orgId }, data });

    this.logger.log(`Org ${org.slug}: ${org.status} → ${rule.to} (${action}) by ${actorId}`);
    await this.notifyAdmins(updated.id, action, updated.name, updated.slug, note);
    return updated;
  }

  // ─── Org admin (setup wizard) ───────────────────────────────

  async getSetup(slug: string, userId: string) {
    const org = await this.loadForOrgAdmin(slug, userId);
    const [memberCount, pendingInvites] = await Promise.all([
      this.prisma.organizationMember.count({ where: { organizationId: org.id, status: 'ACTIVE' } }),
      this.prisma.organizationInvitation.count({ where: { organizationId: org.id, status: 'PENDING' } }),
    ]);
    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      kind: org.kind,
      status: org.status,
      reviewNote: org.reviewNote,
      setupSubmittedAt: org.setupSubmittedAt,
      profile: {
        description: org.description,
        logo: org.logo,
        website: org.website,
      },
      contact: {
        region: org.region,
        city: org.city,
        address: org.address,
        contactEmail: org.contactEmail,
        contactPhone: org.contactPhone,
        registrationNumber: org.registrationNumber,
      },
      team: { memberCount, pendingInvites },
      missing: missingForSubmit(org),
    };
  }

  async updateSetup(slug: string, userId: string, dto: UpdateOrgSetupDto) {
    const org = await this.loadForOrgAdmin(slug, userId);
    if (org.status !== 'SETTING_UP') {
      throw new BadRequestException('Setup can only be edited while the organisation is being set up');
    }
    const clean = (v: string | undefined) => (v === undefined ? undefined : v.trim() || null);
    await this.prisma.organization.update({
      where: { id: org.id },
      data: {
        description: clean(dto.description),
        website: clean(dto.website),
        region: clean(dto.region),
        city: clean(dto.city),
        address: clean(dto.address),
        contactEmail: clean(dto.contactEmail?.toLowerCase()),
        contactPhone: clean(dto.contactPhone),
        registrationNumber: clean(dto.registrationNumber),
      },
    });
    return this.getSetup(slug, userId);
  }

  async submitSetup(slug: string, userId: string) {
    const org = await this.loadForOrgAdmin(slug, userId);
    if (org.status !== 'SETTING_UP') {
      throw new BadRequestException(`Setup has already been submitted (status: ${org.status})`);
    }
    const missing = missingForSubmit(org);
    if (missing.length) {
      throw new BadRequestException(`Please add: ${missing.join(', ')}`);
    }
    await this.prisma.organization.update({
      where: { id: org.id },
      data: { status: 'IN_REVIEW', setupSubmittedAt: new Date(), reviewNote: null },
    });
    this.logger.log(`Org ${org.slug} submitted setup for review`);
    return this.getSetup(slug, userId);
  }

  // ─── Helpers ────────────────────────────────────────────────

  /** The org, if `userId` is one of its ACTIVE admins or platform staff. Any status. */
  private async loadForOrgAdmin(slug: string, userId: string) {
    const org = await this.prisma.organization.findUnique({ where: { slug } });
    if (!org) throw new NotFoundException('Organization not found');

    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user?.role === 'ADMIN' || user?.role === 'SUPERADMIN') return org;

    const member = await this.prisma.organizationMember.findUnique({
      where: { userId_organizationId: { userId, organizationId: org.id } },
      select: { role: true, status: true },
    });
    if (member?.role !== 'ADMIN' || member.status !== 'ACTIVE') {
      throw new ForbiddenException('Only this organisation’s admins can do this');
    }
    return org;
  }

  private async sendAdminInvite(email: string, token: string, inviterName: string, orgName: string) {
    const link = `${this.orgAppUrl}/accept-invitation?token=${token}`;
    try {
      await this.email.sendInvitationEmail(email, token, inviterName, orgName, link);
    } catch (error) {
      // The invitation row exists either way; the admin console can resend.
      this.logger.error(`Admin invitation email to ${email} failed: ${(error as Error).message}`);
    }
  }

  private async notifyAdmins(orgId: string, action: OrgReviewAction, orgName: string, slug: string, note?: string) {
    const admins = await this.prisma.organizationMember.findMany({
      where: { organizationId: orgId, role: 'ADMIN', status: 'ACTIVE' },
      select: { user: { select: { email: true, name: true } } },
    });
    if (!admins.length) return;

    const link = `${this.frontendUrl}/org/${slug}`;
    const copy: Record<OrgReviewAction, { subject: string; body: string }> = {
      ACTIVATE: {
        subject: `${orgName} is now live on Upllyft`,
        body: `Your organisation has been reviewed and activated. Your full dashboard is ready:\n${link}`,
      },
      SEND_BACK: {
        subject: `${orgName}: a few changes before activation`,
        body: `The Upllyft team reviewed your setup and asked for some changes:\n\n${note ?? ''}\n\nUpdate and resubmit here:\n${link}/setup`,
      },
      SUSPEND: {
        subject: `${orgName} has been suspended`,
        body: `Your organisation's access to Upllyft has been suspended.${note ? `\n\nReason: ${note}` : ''}\n\nReply to this email if you think this is a mistake.`,
      },
      REACTIVATE: {
        subject: `${orgName} has been reactivated`,
        body: `Your organisation's access to Upllyft has been restored:\n${link}`,
      },
    };
    const { subject, body } = copy[action];

    await Promise.all(
      admins.map(async ({ user }) => {
        const text = `Hi ${user.name || 'there'},\n\n${body}\n\nThe Upllyft Team`;
        const html = `<div style="font-family:sans-serif;white-space:pre-wrap">${escapeHtml(text)}</div>`;
        try {
          await this.email.sendEmail({
            to: user.email,
            subject,
            text,
            html,
            idempotencyKey: `org-${orgId}-${action}-${Date.now()}`,
            tags: ['organisation', 'transactional'],
          });
        } catch (error) {
          this.logger.error(`Org status email to ${user.email} failed: ${(error as Error).message}`);
        }
      }),
    );
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
