import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { resolveFacilityOrClinicScope } from './facility-or-clinic-scope';

jest.mock('./clinic-admin', () => ({ managedClinicFor: jest.fn() }));
import { managedClinicFor } from './clinic-admin';

const FACILITY = { id: 'fac-1', type: 'CLINIC', organizationId: 'org-1' };

function db(overrides: Partial<Record<'facility' | 'member' | 'orgMember', any>> = {}) {
  return {
    facility: {
      findUnique: jest.fn().mockResolvedValue('facility' in overrides ? overrides.facility : FACILITY),
    },
    facilityMember: { findFirst: jest.fn().mockResolvedValue(overrides.member ?? null) },
    organizationMember: { findFirst: jest.fn().mockResolvedValue(overrides.orgMember ?? null) },
  } as any;
}

describe('resolveFacilityOrClinicScope', () => {
  describe('without facilityId (legacy token scope)', () => {
    it('keeps the JWT clinic for ADMIN / THERAPIST', async () => {
      await expect(
        resolveFacilityOrClinicScope(db(), { id: 'u', role: 'THERAPIST', clinicId: 'c-1' }),
      ).resolves.toBe('c-1');
    });

    it('is platform-wide for SUPERADMIN', async () => {
      await expect(resolveFacilityOrClinicScope(db(), { id: 'u', role: 'SUPERADMIN' })).resolves.toBeNull();
    });

    it('refuses other platform roles, as @Roles(ADMIN, THERAPIST) did', async () => {
      await expect(
        resolveFacilityOrClinicScope(db(), { id: 'u', role: 'PARENT', clinicId: 'c-1' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('with legacyClinicAdmin, a therapist must own the token clinic (what ClinicAdminGuard did)', async () => {
      (managedClinicFor as jest.Mock).mockResolvedValueOnce(null);
      await expect(
        resolveFacilityOrClinicScope(db(), { id: 'u', role: 'THERAPIST', clinicId: 'c-1' }, undefined, {
          legacyClinicAdmin: true,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      (managedClinicFor as jest.Mock).mockResolvedValueOnce('c-1');
      await expect(
        resolveFacilityOrClinicScope(db(), { id: 'u', role: 'THERAPIST', clinicId: 'c-1' }, undefined, {
          legacyClinicAdmin: true,
        }),
      ).resolves.toBe('c-1');
      (managedClinicFor as jest.Mock).mockClear();
      await expect(
        resolveFacilityOrClinicScope(db(), { id: 'u', role: 'ADMIN', clinicId: 'c-1' }, undefined, {
          legacyClinicAdmin: true,
        }),
      ).resolves.toBe('c-1');
      expect(managedClinicFor).not.toHaveBeenCalled();
    });

    it('fails closed for an unauthenticated request', async () => {
      await expect(resolveFacilityOrClinicScope(db(), undefined)).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('with facilityId', () => {
    it('lets a platform admin open any clinic facility', async () => {
      const prisma = db();
      await expect(resolveFacilityOrClinicScope(prisma, { id: 'u', role: 'ADMIN' }, 'fac-1')).resolves.toBe(
        'fac-1',
      );
      expect(prisma.facilityMember.findFirst).not.toHaveBeenCalled();
    });

    it('lets an ACTIVE facility member of any role read', async () => {
      const prisma = db({ member: { role: 'RECEPTION' } });
      await expect(resolveFacilityOrClinicScope(prisma, { id: 'u', role: 'PARENT' }, 'fac-1')).resolves.toBe(
        'fac-1',
      );
    });

    it('refuses a write from a non-clinical seat but allows a clinical lead', async () => {
      await expect(
        resolveFacilityOrClinicScope(db({ member: { role: 'RECEPTION' } }), { id: 'u', role: 'PARENT' }, 'fac-1', {
          write: true,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        resolveFacilityOrClinicScope(
          db({ member: { role: 'CLINICAL_LEAD' } }),
          { id: 'u', role: 'PARENT' },
          'fac-1',
          { write: true },
        ),
      ).resolves.toBe('fac-1');
    });

    it('lets an ACTIVE organisation ADMIN in without a facility seat', async () => {
      const prisma = db({ orgMember: { id: 'om-1' } });
      await expect(resolveFacilityOrClinicScope(prisma, { id: 'u', role: 'PARENT' }, 'fac-1')).resolves.toBe(
        'fac-1',
      );
      expect(prisma.organizationMember.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ organizationId: 'org-1', userId: 'u', status: 'ACTIVE', role: 'ADMIN' }),
        }),
      );
    });

    it('answers 404, not 403, to an outsider', async () => {
      await expect(
        resolveFacilityOrClinicScope(db(), { id: 'u', role: 'THERAPIST' }, 'fac-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('answers 404 for a facility that is not a clinic', async () => {
      await expect(
        resolveFacilityOrClinicScope(
          db({ facility: { ...FACILITY, type: 'NURSERY' } }),
          { id: 'u', role: 'ADMIN' },
          'fac-1',
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
