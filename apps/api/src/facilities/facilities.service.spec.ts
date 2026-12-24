import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FacilitiesService } from './facilities.service';
import { CreateFacilityDto } from './dto/facilities.dto';

const CLINIC_DTO: CreateFacilityDto = {
  name: 'Sunrise Clinic',
  type: 'CLINIC',
  organizationId: 'org1',
  licenseAuthority: 'DHA',
};

/**
 * Enough Prisma to get `create()` through its transaction and the `detail()` read it
 * returns. `orgAdmin` controls the OrganizationMember lookup both the clinic gate and
 * `resolveOrganization` make.
 */
function setup(opts: { orgAdmin?: boolean } = {}) {
  const created = { id: 'fac1', type: 'CLINIC', organizationId: 'org1' };
  const prisma: any = {
    facility: {
      // By slug (uniqueSlug): free. By id (SUPERADMIN detail()): the row just created.
      findUnique: jest.fn(({ where }: { where: { id?: string } }) =>
        Promise.resolve(where.id ? { id: where.id } : null),
      ),
      create: jest.fn().mockResolvedValue(created),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ ...created, rooms: [] }),
    },
    facilityMember: {
      create: jest.fn().mockResolvedValue({ id: 'fm1' }),
      findFirst: jest
        .fn()
        .mockResolvedValue({ facilityId: 'fac1', role: 'OWNER' }),
    },
    organizationMember: {
      findFirst: jest
        .fn()
        .mockResolvedValue(opts.orgAdmin ? { id: 'om1' } : null),
    },
    organization: { create: jest.fn() },
  };
  prisma.$transaction = jest.fn(async (fn: (tx: any) => Promise<unknown>) =>
    fn(prisma),
  );
  const service = new FacilitiesService(prisma as PrismaService);
  return { service, prisma };
}

describe('FacilitiesService.create — CLINIC', () => {
  it('lets an ACTIVE org ADMIN add a clinic to their organisation, as a DRAFT facility', async () => {
    const { service, prisma } = setup({ orgAdmin: true });
    await service.create({ id: 'u1', role: 'ORGANIZATION' }, CLINIC_DTO);

    expect(prisma.organizationMember.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId: 'org1',
          userId: 'u1',
          status: 'ACTIVE',
          role: 'ADMIN',
        },
      }),
    );
    expect(prisma.facility.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        type: 'CLINIC',
        organizationId: 'org1',
        licenseAuthority: 'DHA',
        complianceStatus: 'DRAFT',
      }),
    );
    expect(prisma.facilityMember.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        facilityId: 'fac1',
        userId: 'u1',
        role: 'OWNER',
      }),
    );
    expect(prisma.organization.create).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'SUPERADMIN'])(
    'lets a platform %s add a clinic without membership',
    async (role) => {
      const { service, prisma } = setup();
      await service.create({ id: 'p1', role }, CLINIC_DTO);
      expect(prisma.facility.create).toHaveBeenCalled();
    },
  );

  it('refuses a member who is not an org admin, and says who can', async () => {
    const { service, prisma } = setup({ orgAdmin: false });
    await expect(
      service.create({ id: 'u1', role: 'THERAPIST' }, CLINIC_DTO),
    ).rejects.toThrow(/platform admin or an admin of the organisation/);
    expect(prisma.facility.create).not.toHaveBeenCalled();
  });

  it('refuses a clinic with no organisation named, unless platform staff', async () => {
    const { service, prisma } = setup({ orgAdmin: true });
    await expect(
      service.create(
        { id: 'u1', role: 'ORGANIZATION' },
        { ...CLINIC_DTO, organizationId: undefined },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.organizationMember.findFirst).not.toHaveBeenCalled();
    expect(prisma.facility.create).not.toHaveBeenCalled();
  });

  it('keeps the licence-authority invariant: a clinic is never KHDA-licensed', async () => {
    const { service, prisma } = setup({ orgAdmin: true });
    await expect(
      service.create(
        { id: 'u1', role: 'ORGANIZATION' },
        { ...CLINIC_DTO, licenseAuthority: 'KHDA' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.facility.create).not.toHaveBeenCalled();
  });
});
