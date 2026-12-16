import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailService } from '../email/email.service';
import { PrismaService } from '../prisma/prisma.service';
import { OrgLifecycleService } from './org-lifecycle.service';

const ORG = {
  id: 'org1',
  name: 'Sunrise',
  slug: 'sunrise',
  kind: 'CLINIC_GROUP',
  status: 'SETTING_UP',
  description: 'Child development centre',
  logo: null,
  website: null,
  region: 'India',
  city: 'Chennai',
  address: null,
  contactEmail: 'hello@sunrise.example',
  contactPhone: null,
  registrationNumber: null,
  reviewNote: null,
  setupSubmittedAt: null,
};

function setup(org: Record<string, unknown> = ORG, opts: { role?: string; member?: { role: string; status: string } | null } = {}) {
  const prisma = {
    organization: {
      findUnique: jest.fn().mockResolvedValue(org),
      update: jest.fn(async ({ data }) => ({ ...org, ...data })),
    },
    user: { findUnique: jest.fn().mockResolvedValue({ role: opts.role ?? 'USER', name: 'Admin' }) },
    organizationMember: {
      findUnique: jest.fn().mockResolvedValue(opts.member === undefined ? { role: 'ADMIN', status: 'ACTIVE' } : opts.member),
      findMany: jest.fn().mockResolvedValue([{ user: { email: 'a@sunrise.example', name: 'A' } }]),
      count: jest.fn().mockResolvedValue(1),
    },
    organizationInvitation: { count: jest.fn().mockResolvedValue(0) },
  };
  const email = { sendEmail: jest.fn().mockResolvedValue({ success: true }), sendInvitationEmail: jest.fn() };
  const config = { get: (_k: string, d: string) => d };
  const service = new OrgLifecycleService(
    prisma as unknown as PrismaService,
    email as unknown as EmailService,
    config as unknown as ConfigService,
  );
  return { service, prisma, email };
}

describe('OrgLifecycleService.review', () => {
  it('activates an org in review, records who and when, and emails its admins', async () => {
    const { service, prisma, email } = setup({ ...ORG, status: 'IN_REVIEW' });
    await service.review('org1', 'ACTIVATE', undefined, 'platform-admin');

    const data = prisma.organization.update.mock.calls[0][0].data;
    expect(data.status).toBe('ACTIVE');
    expect(data.activatedById).toBe('platform-admin');
    expect(data.activatedAt).toBeInstanceOf(Date);
    expect(email.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 'a@sunrise.example' }));
  });

  it.each([
    ['ACTIVATE', 'INVITED'],
    ['SEND_BACK', 'SETTING_UP'],
    ['SUSPEND', 'IN_REVIEW'],
    ['REACTIVATE', 'ACTIVE'],
  ] as const)('refuses %s from %s', async (action, status) => {
    const { service, prisma } = setup({ ...ORG, status });
    await expect(service.review('org1', action, 'note', 'p')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.organization.update).not.toHaveBeenCalled();
  });

  it('requires a note to send setup back', async () => {
    const { service } = setup({ ...ORG, status: 'IN_REVIEW' });
    await expect(service.review('org1', 'SEND_BACK', '  ', 'p')).rejects.toThrow(/what needs to change/);
  });
});

describe('OrgLifecycleService.submitSetup', () => {
  it('moves a complete setup to IN_REVIEW', async () => {
    const { service, prisma } = setup();
    await service.submitSetup('sunrise', 'u1');
    expect(prisma.organization.update.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ status: 'IN_REVIEW', reviewNote: null }),
    );
  });

  it('lists what is missing instead of submitting', async () => {
    const { service, prisma } = setup({ ...ORG, description: '', city: null, contactEmail: null });
    await expect(service.submitSetup('sunrise', 'u1')).rejects.toThrow(
      'Please add: description, city, contact email or phone',
    );
    expect(prisma.organization.update).not.toHaveBeenCalled();
  });

  it('is for the org’s own admins only', async () => {
    const { service } = setup(ORG, { member: { role: 'MEMBER', status: 'ACTIVE' } });
    await expect(service.submitSetup('sunrise', 'u1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('cannot be submitted twice', async () => {
    const { service } = setup({ ...ORG, status: 'IN_REVIEW' });
    await expect(service.submitSetup('sunrise', 'u1')).rejects.toThrow(/already been submitted/);
  });
});
