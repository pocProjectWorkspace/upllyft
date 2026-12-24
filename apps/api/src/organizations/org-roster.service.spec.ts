import { NotFoundException } from '@nestjs/common';
import { NurseryService } from '../nursery/nursery.service';
import { PrismaService } from '../prisma/prisma.service';
import { OrgRosterService } from './org-roster.service';

const ORG = {
  id: 'org1',
  facilities: [
    { id: 'fac-a', name: 'Sunrise Nursery' },
    { id: 'fac-b', name: 'Sunrise Clinic' },
  ],
};

const ROW = {
  childId: 'c1',
  facilityId: 'fac-a',
  facilityName: 'Sunrise Nursery',
};

function setup(
  opts: {
    org?: typeof ORG | null;
    orgMember?: boolean;
    siteMember?: boolean;
  } = {},
) {
  const prisma = {
    organization: {
      findUnique: jest
        .fn()
        .mockResolvedValue(opts.org === undefined ? ORG : opts.org),
    },
    organizationMember: {
      findFirst: jest
        .fn()
        .mockResolvedValue(opts.orgMember ? { id: 'om1' } : null),
    },
    facilityMember: {
      findFirst: jest
        .fn()
        .mockResolvedValue(opts.siteMember ? { id: 'fm1' } : null),
    },
  };
  const nursery = { rosterRows: jest.fn().mockResolvedValue([ROW]) };
  const service = new OrgRosterService(
    prisma as unknown as PrismaService,
    nursery as unknown as NurseryService,
  );
  return { service, prisma, nursery };
}

const USER = { id: 'u1', role: 'EDUCATOR' };

describe('OrgRosterService.children', () => {
  it('returns the roster of every site for an active org member', async () => {
    const { service, nursery } = setup({ orgMember: true });
    await expect(service.children(USER, 'sunrise')).resolves.toEqual([ROW]);
    expect(nursery.rosterRows).toHaveBeenCalledWith(['fac-a', 'fac-b']);
  });

  it('lets staff of one site see the group they work in', async () => {
    const { service, prisma, nursery } = setup({ siteMember: true });
    await service.children(USER, 'sunrise');
    expect(prisma.facilityMember.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'u1',
          status: 'ACTIVE',
          facility: { organizationId: 'org1' },
        },
      }),
    );
    expect(nursery.rosterRows).toHaveBeenCalledWith(['fac-a', 'fac-b']);
  });

  it.each(['ADMIN', 'SUPERADMIN'])(
    'does not look up membership for platform %s',
    async (role) => {
      const { service, prisma, nursery } = setup();
      await service.children({ id: 'p1', role }, 'sunrise');
      expect(prisma.organizationMember.findFirst).not.toHaveBeenCalled();
      expect(prisma.facilityMember.findFirst).not.toHaveBeenCalled();
      expect(nursery.rosterRows).toHaveBeenCalledWith(['fac-a', 'fac-b']);
    },
  );

  it('answers 404, not 403, to a non-member', async () => {
    const { service, nursery } = setup();
    await expect(service.children(USER, 'sunrise')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(nursery.rosterRows).not.toHaveBeenCalled();
  });

  it('404s an unknown slug', async () => {
    const { service } = setup({ org: null });
    await expect(service.children(USER, 'nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('narrows to one site with ?facilityId', async () => {
    const { service, nursery } = setup({ orgMember: true });
    await service.children(USER, 'sunrise', 'fac-b');
    expect(nursery.rosterRows).toHaveBeenCalledWith(['fac-b']);
  });

  it("404s a facilityId that is not one of the organisation's sites", async () => {
    const { service, nursery } = setup({ orgMember: true });
    await expect(
      service.children(USER, 'sunrise', 'fac-elsewhere'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(nursery.rosterRows).not.toHaveBeenCalled();
  });
});
