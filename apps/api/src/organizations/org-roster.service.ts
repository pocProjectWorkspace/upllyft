import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NurseryService } from '../nursery/nursery.service';
import type { FacilityActor } from '../common/facility-scope';

/**
 * The organisation-wide roster — every child affiliated to any site of a group,
 * for Upllyft for Organisations.
 *
 * Authority is the UNION of the ways a person can belong to a group: platform
 * staff, an ACTIVE OrganizationMember (runs the account), or an ACTIVE
 * FacilityMember of any of its sites (runs a site). A nursery owner whose group
 * admin never added them as an org member still sees the group they work in.
 *
 * FAIL-CLOSED, and NOT-FOUND rather than FORBIDDEN, for the same reason as
 * `assertFacilityMember`: a 403 confirms the slug is real.
 */
@Injectable()
export class OrgRosterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly nursery: NurseryService,
  ) {}

  async children(
    actor: FacilityActor | undefined,
    slug: string,
    facilityId?: string,
  ) {
    const facilities = await this.visibleFacilities(actor, slug);

    let facilityIds = facilities.map((f) => f.id);
    if (facilityId) {
      // A site from another organisation must 404, not leak that it exists.
      if (!facilityIds.includes(facilityId))
        throw new NotFoundException('Facility not found.');
      facilityIds = [facilityId];
    }

    return this.nursery.rosterRows(facilityIds);
  }

  /** The organisation's facilities, if the actor may see the organisation at all. */
  private async visibleFacilities(
    actor: FacilityActor | undefined,
    slug: string,
  ) {
    if (!actor) throw new ForbiddenException('Not authenticated');

    const org = await this.prisma.organization.findUnique({
      where: { slug },
      select: { id: true, facilities: { select: { id: true, name: true } } },
    });
    if (!org) throw new NotFoundException('Organization not found');

    if (actor.role === 'ADMIN' || actor.role === 'SUPERADMIN')
      return org.facilities;

    const orgMember = await this.prisma.organizationMember.findFirst({
      where: { organizationId: org.id, userId: actor.id, status: 'ACTIVE' },
      select: { id: true },
    });
    if (orgMember) return org.facilities;

    const siteMember = await this.prisma.facilityMember.findFirst({
      where: {
        userId: actor.id,
        status: 'ACTIVE',
        facility: { organizationId: org.id },
      },
      select: { id: true },
    });
    if (siteMember) return org.facilities;

    // Not a member => as far as this caller is concerned, it does not exist.
    throw new NotFoundException('Organization not found');
  }
}
