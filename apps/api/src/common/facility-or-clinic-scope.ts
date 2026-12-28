import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { FACILITY_ADMIN_ROLES } from './facility-scope';
import { resolveClinicScope, type TenantActor } from './tenant-scope';
import { managedClinicFor } from './clinic-admin';

/**
 * Clinic endpoints addressed by an EXPLICIT facility (`?facilityId=`), with the
 * JWT clinic as the fallback.
 *
 * `resolveClinicScope()` pins a caller to the single clinic stamped on their token.
 * An organisation running several clinics (the B2B workspace) opens them one at a
 * time, so the facility comes from the request and authority is resolved from the
 * DB against THAT facility:
 *
 *   - platform ADMIN / SUPERADMIN          -> any existing CLINIC facility
 *   - ACTIVE FacilityMember (any role)     -> that facility
 *   - ACTIVE org ADMIN of its organisation -> that facility
 *   - anyone else                          -> 404 (never 403: no enumeration oracle)
 *
 * Writes (`write: true`) additionally need a clinical/admin seat: platform admin,
 * org ADMIN, or a facility OWNER / ADMIN / CLINICAL_LEAD / THERAPIST.
 *
 * Without `facilityId` the old behaviour is kept byte-for-byte: platform roles
 * ADMIN / THERAPIST / SUPERADMIN only, scoped by the token's clinicId. That check
 * used to live in `@Roles(ADMIN, THERAPIST)` on the controller class, which had to
 * go because facility members and org admins may hold any platform role.
 * `legacyClinicAdmin: true` reproduces `ClinicAdminGuard` on that path instead:
 * platform admins, or the owner/administrator of the token's clinic.
 */

type Db = PrismaClient | Prisma.TransactionClient;

const LEGACY_ROLES = new Set(['ADMIN', 'THERAPIST', 'SUPERADMIN']);
const WRITE_ROLES = new Set<string>([...FACILITY_ADMIN_ROLES, 'CLINICAL_LEAD', 'THERAPIST']);

export async function resolveFacilityOrClinicScope(
  prisma: Db,
  actor: TenantActor | undefined,
  facilityId?: string | null,
  opts: { write?: boolean; legacyClinicAdmin?: boolean } = {},
): Promise<string | null> {
  if (!actor) throw new ForbiddenException('Not authenticated');

  if (!facilityId) {
    if (!LEGACY_ROLES.has(actor.role)) {
      throw new ForbiddenException('Only clinic admins and therapists can do this.');
    }
    const scope = resolveClinicScope(actor);
    if (opts.legacyClinicAdmin && actor.role !== 'ADMIN' && actor.role !== 'SUPERADMIN') {
      const managed = await managedClinicFor(prisma, actor);
      if (!managed || (scope && scope !== managed)) {
        throw new ForbiddenException('Only the clinic owner or administrators can do this.');
      }
      return managed;
    }
    return scope;
  }

  const facility = await prisma.facility.findUnique({
    where: { id: facilityId },
    select: { id: true, type: true, organizationId: true },
  });
  if (!facility || facility.type !== 'CLINIC') throw new NotFoundException('Facility not found.');

  if (actor.role === 'ADMIN' || actor.role === 'SUPERADMIN') return facility.id;

  const membership = await prisma.facilityMember.findFirst({
    where: { facilityId: facility.id, userId: actor.id, status: 'ACTIVE' },
    select: { role: true },
  });
  if (membership) {
    if (opts.write && !WRITE_ROLES.has(membership.role)) {
      throw new ForbiddenException('Only the clinic administrators and clinicians can do this.');
    }
    return facility.id;
  }

  const orgAdmin = await prisma.organizationMember.findFirst({
    where: {
      organizationId: facility.organizationId,
      userId: actor.id,
      status: 'ACTIVE',
      role: 'ADMIN',
    },
    select: { id: true },
  });
  if (orgAdmin) return facility.id;

  throw new NotFoundException('Facility not found.');
}
