'use client';

import { useState } from 'react';
import {
  Card,
  Badge,
  Button,
  Input,
  Label,
  Textarea,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  Skeleton,
  useToast,
} from '@upllyft/ui';
import {
  useOrganizations,
  useCreateOrganization,
  useOnboardNursery,
  useResendOrganizationInvite,
  useReviewOrganization,
} from '@/hooks/use-admin';
import type { OnboardNurseryResult, Organization, OrgKind, OrgReviewAction, OrgStatus } from '@/lib/api/admin';

const STATUS: Record<OrgStatus, { label: string; color: 'green' | 'blue' | 'yellow' | 'red' | 'gray' | 'purple' }> = {
  INVITED: { label: 'Invited', color: 'gray' },
  SETTING_UP: { label: 'Setting up', color: 'yellow' },
  IN_REVIEW: { label: 'In review', color: 'blue' },
  ACTIVE: { label: 'Active', color: 'green' },
  SUSPENDED: { label: 'Suspended', color: 'red' },
};
const STATUS_ORDER: OrgStatus[] = ['IN_REVIEW', 'SETTING_UP', 'INVITED', 'ACTIVE', 'SUSPENDED'];

const KINDS: Array<[OrgKind, string]> = [
  ['CLINIC_GROUP', 'Clinic / therapy centre'],
  ['NURSERY_GROUP', 'Nursery group'],
  ['SCHOOL_GROUP', 'School group'],
  ['NGO', 'NGO'],
];

const REVIEW_COPY: Record<OrgReviewAction, { title: string; button: string; noteLabel?: string; noteRequired?: boolean }> = {
  ACTIVATE: { title: 'Activate', button: 'Activate' },
  SEND_BACK: { title: 'Send setup back', button: 'Send back', noteLabel: 'What needs to change (sent to the org admin)', noteRequired: true },
  SUSPEND: { title: 'Suspend', button: 'Suspend', noteLabel: 'Reason (sent to the org admin)' },
  REACTIVATE: { title: 'Reactivate', button: 'Reactivate' },
};

const EMPTY_NURSERY = {
  name: '',
  type: 'NURSERY' as 'NURSERY' | 'SCHOOL',
  adminEmail: '',
  licenseAuthority: 'KHDA' as 'KHDA' | 'ADEK' | 'MOE' | 'OTHER',
  emirate: 'DUBAI',
  licenseNo: '',
};

const EMPTY_ORG = { name: '', kind: 'CLINIC_GROUP' as OrgKind, adminEmail: '', adminName: '', description: '' };

export default function OrganizationsPage() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<OrgStatus | 'ALL'>('ALL');
  const [showCreate, setShowCreate] = useState(false);
  const [newOrg, setNewOrg] = useState(EMPTY_ORG);
  const [showOnboard, setShowOnboard] = useState(false);
  const [nursery, setNursery] = useState(EMPTY_NURSERY);
  const [onboarded, setOnboarded] = useState<OnboardNurseryResult | null>(null);
  const [reviewing, setReviewing] = useState<{ org: Organization; action: OrgReviewAction } | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const { toast } = useToast();

  const { data: orgs, isLoading } = useOrganizations();
  const create = useCreateOrganization();
  const onboard = useOnboardNursery();
  const review = useReviewOrganization();
  const resend = useResendOrganizationInvite();

  const handleOnboard = () => {
    if (!nursery.name.trim() || !nursery.adminEmail.trim()) return;
    onboard.mutate(
      {
        name: nursery.name.trim(),
        type: nursery.type,
        adminEmail: nursery.adminEmail.trim(),
        licenseAuthority: nursery.licenseAuthority,
        emirate: nursery.emirate,
        licenseNo: nursery.licenseNo.trim() || undefined,
      },
      {
        onSuccess: (res) => {
          setOnboarded(res);
          setNursery(EMPTY_NURSERY);
        },
        onError: (e: any) =>
          toast({
            title: e?.response?.data?.message ?? 'Could not onboard the nursery',
            variant: 'destructive',
          }),
      },
    );
  };

  const counts = (orgs ?? []).reduce<Partial<Record<OrgStatus, number>>>((acc, o) => {
    const st = o.status ?? 'ACTIVE';
    acc[st] = (acc[st] ?? 0) + 1;
    return acc;
  }, {});

  const filtered = (orgs ?? []).filter((o) => {
    if (statusFilter !== 'ALL' && (o.status ?? 'ACTIVE') !== statusFilter) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return o.name.toLowerCase().includes(q) || o.slug.toLowerCase().includes(q);
  });

  const canCreate = !!newOrg.name.trim() && !!newOrg.adminEmail.trim();

  const handleCreate = () => {
    if (!canCreate) return;
    const adminEmail = newOrg.adminEmail.trim();
    create.mutate(
      {
        name: newOrg.name.trim(),
        kind: newOrg.kind,
        adminEmail,
        adminName: newOrg.adminName.trim() || undefined,
        description: newOrg.description.trim() || undefined,
      },
      {
        onSuccess: (org) => {
          toast({ title: 'Organization created', description: `${adminEmail} has been invited to set up ${org.name}` });
          setShowCreate(false);
          setNewOrg(EMPTY_ORG);
        },
        onError: (e: any) =>
          toast({ title: e?.response?.data?.message ?? 'Failed to create organization', variant: 'destructive' }),
      },
    );
  };

  const openReview = (org: Organization, action: OrgReviewAction) => {
    setReviewNote('');
    setReviewing({ org, action });
  };

  const handleReview = () => {
    if (!reviewing) return;
    const { org, action } = reviewing;
    review.mutate(
      { id: org.id, action, note: reviewNote.trim() || undefined },
      {
        onSuccess: (updated) => {
          toast({ title: `${org.name}: ${STATUS[updated.status ?? 'ACTIVE'].label}` });
          setReviewing(null);
        },
        onError: (e: any) =>
          toast({ title: e?.response?.data?.message ?? 'Could not update the organisation', variant: 'destructive' }),
      },
    );
  };

  const handleResend = (org: Organization) =>
    resend.mutate(org.id, {
      onSuccess: (r) => toast({ title: 'Invitation re-sent', description: r.email }),
      onError: (e: any) =>
        toast({ title: e?.response?.data?.message ?? 'Could not resend the invitation', variant: 'destructive' }),
    });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Organizations</h1>
          <p className="text-gray-500 mt-1">Manage platform organizations</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => { setOnboarded(null); setShowOnboard(true); }}>
            <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5" />
            </svg>
            Onboard Nursery
          </Button>
          <Button onClick={() => setShowCreate(true)}>
            <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Create Organization
          </Button>
        </div>
      </div>

      {/* Onboard nursery — the combined action: org + first site + named admin. */}
      <Dialog open={showOnboard} onOpenChange={setShowOnboard}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{onboarded ? 'Nursery onboarded' : 'Onboard a nursery'}</DialogTitle>
          </DialogHeader>

          {onboarded ? (
            <div className="space-y-4">
              <p className="text-sm text-gray-600">
                <span className="font-medium text-gray-900">{onboarded.admin.name ?? onboarded.admin.email}</span>{' '}
                is now the admin. Next time they log in they’ll be asked to complete setup; it then appears here as{' '}
                <span className="font-medium">In review</span> for you to activate.
              </p>
              <div className="flex gap-2">
                <a
                  href={`/org/${onboarded.organizationSlug}`}
                  className="text-sm font-medium text-teal-700 hover:text-teal-800"
                >
                  Open the org workspace →
                </a>
              </div>
              <DialogFooter>
                <Button onClick={() => setShowOnboard(false)}>Done</Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-gray-500">
                Creates the organisation, its first site, and names the admin in one step. The
                admin must already have an Upllyft account — they’re invited, not created here.
              </p>
              <div>
                <Label htmlFor="n-name">Nursery name</Label>
                <Input id="n-name" value={nursery.name} onChange={(e) => setNursery({ ...nursery, name: e.target.value })} placeholder="Little Explorers Nursery" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="n-type">Type</Label>
                  <select id="n-type" value={nursery.type} onChange={(e) => setNursery({ ...nursery, type: e.target.value as 'NURSERY' | 'SCHOOL' })} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500">
                    <option value="NURSERY">Nursery</option>
                    <option value="SCHOOL">School</option>
                  </select>
                </div>
                <div>
                  <Label htmlFor="n-auth">Licensed by</Label>
                  <select id="n-auth" value={nursery.licenseAuthority} onChange={(e) => setNursery({ ...nursery, licenseAuthority: e.target.value as any })} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500">
                    <option value="KHDA">KHDA — Dubai</option>
                    <option value="ADEK">ADEK — Abu Dhabi</option>
                    <option value="MOE">MOE</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="n-em">Emirate</Label>
                  <select id="n-em" value={nursery.emirate} onChange={(e) => setNursery({ ...nursery, emirate: e.target.value })} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500">
                    {['ABU_DHABI','DUBAI','SHARJAH','AJMAN','UMM_AL_QUWAIN','RAS_AL_KHAIMAH','FUJAIRAH'].map((e) => (
                      <option key={e} value={e}>{e.split('_').map((w) => w[0] + w.slice(1).toLowerCase()).join(' ')}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="n-lic">Licence no.</Label>
                  <Input id="n-lic" value={nursery.licenseNo} onChange={(e) => setNursery({ ...nursery, licenseNo: e.target.value })} />
                </div>
              </div>
              <div>
                <Label htmlFor="n-admin">Admin’s Upllyft email</Label>
                <Input id="n-admin" type="email" value={nursery.adminEmail} onChange={(e) => setNursery({ ...nursery, adminEmail: e.target.value })} placeholder="admin@thenursery.ae" />
                <p className="text-xs text-gray-500 mt-1">They become the org admin and the site owner.</p>
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setShowOnboard(false)}>Cancel</Button>
                <Button onClick={handleOnboard} disabled={onboard.isPending || !nursery.name.trim() || !nursery.adminEmail.trim()}>
                  {onboard.isPending ? 'Onboarding…' : 'Onboard'}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Search + status */}
      <Card className="space-y-3 p-4">
        <Input
          placeholder="Search organizations..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          {(['ALL', ...STATUS_ORDER] as const).map((st) => {
            const n = st === 'ALL' ? orgs?.length ?? 0 : counts[st] ?? 0;
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  active ? 'bg-teal-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {st === 'ALL' ? 'All' : STATUS[st].label} · {n}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Table */}
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Admin</TableHead>
              <TableHead>Members</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <TableRow key={i}>
                  {Array.from({ length: 5 }).map((_, j) => (
                    <TableCell key={j}><Skeleton className="h-5 w-full" /></TableCell>
                  ))}
                </TableRow>
              ))
            ) : !filtered.length ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-gray-400">
                  No organizations found
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((org) => {
                const status = org.status ?? 'ACTIVE';
                return (
                  <TableRow key={org.id}>
                    <TableCell>
                      <div className="font-medium text-gray-900">{org.name}</div>
                      <div className="text-xs text-gray-400">{org.slug}</div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {org.admin ? (
                        <>
                          <div className="text-gray-900">{org.admin.name ?? org.admin.email}</div>
                          {org.admin.name && <div className="text-xs text-gray-400">{org.admin.email}</div>}
                        </>
                      ) : org.pendingAdminInvite ? (
                        <>
                          <div className="text-gray-600">{org.pendingAdminInvite.email}</div>
                          <div className="text-xs text-gray-400">invitation pending</div>
                        </>
                      ) : (
                        <span className="text-gray-400">No admin</span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-gray-600">{org._count?.members ?? 0}</TableCell>
                    <TableCell>
                      <Badge color={STATUS[status].color}>{STATUS[status].label}</Badge>
                      {status === 'SETTING_UP' && org.reviewNote && (
                        <div className="mt-1 text-xs text-amber-700">Changes requested</div>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        {status === 'IN_REVIEW' && (
                          <>
                            <Button size="sm" onClick={() => openReview(org, 'ACTIVATE')}>Review</Button>
                            <Button size="sm" variant="outline" onClick={() => openReview(org, 'SEND_BACK')}>Send back</Button>
                          </>
                        )}
                        {status === 'INVITED' && (
                          <Button size="sm" variant="outline" disabled={resend.isPending} onClick={() => handleResend(org)}>
                            Resend invite
                          </Button>
                        )}
                        {status === 'ACTIVE' && (
                          <Button size="sm" variant="ghost" onClick={() => openReview(org, 'SUSPEND')}>Suspend</Button>
                        )}
                        {status === 'SUSPENDED' && (
                          <Button size="sm" variant="outline" onClick={() => openReview(org, 'REACTIVATE')}>Reactivate</Button>
                        )}
                        <a href={`/org/${org.slug}`}>
                          <Button variant="outline" size="sm">View</Button>
                        </a>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Create dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Organization</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-gray-500">
              We email the admin an invitation. They set the organisation up, then it comes back here for you to activate.
            </p>
            <div className="space-y-2">
              <Label htmlFor="o-name">Organization name *</Label>
              <Input id="o-name" placeholder="Sunrise Therapy Centre" value={newOrg.name} onChange={(e) => setNewOrg({ ...newOrg, name: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="o-kind">Type</Label>
              <select
                id="o-kind"
                value={newOrg.kind}
                onChange={(e) => setNewOrg({ ...newOrg, kind: e.target.value as OrgKind })}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                {KINDS.map(([v, label]) => (
                  <option key={v} value={v}>{label}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="o-admin-email">Admin email *</Label>
                <Input id="o-admin-email" type="email" placeholder="director@centre.com" value={newOrg.adminEmail} onChange={(e) => setNewOrg({ ...newOrg, adminEmail: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="o-admin-name">Admin name</Label>
                <Input id="o-admin-name" value={newOrg.adminName} onChange={(e) => setNewOrg({ ...newOrg, adminName: e.target.value })} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="o-desc">Description</Label>
              <Textarea id="o-desc" placeholder="Optional — the admin can fill this in during setup" value={newOrg.description} onChange={(e) => setNewOrg({ ...newOrg, description: e.target.value })} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={create.isPending || !canCreate}>
              {create.isPending ? 'Creating...' : 'Create & invite'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Review dialog */}
      <Dialog open={!!reviewing} onOpenChange={(open) => !open && setReviewing(null)}>
        <DialogContent>
          {reviewing && (
            <>
              <DialogHeader>
                <DialogTitle>{REVIEW_COPY[reviewing.action].title}: {reviewing.org.name}</DialogTitle>
              </DialogHeader>
              {(reviewing.action === 'ACTIVATE' || reviewing.action === 'SEND_BACK') && <SetupSummary org={reviewing.org} />}
              {REVIEW_COPY[reviewing.action].noteLabel && (
                <div className="space-y-2">
                  <Label htmlFor="review-note">{REVIEW_COPY[reviewing.action].noteLabel}</Label>
                  <Textarea id="review-note" rows={3} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} />
                </div>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => setReviewing(null)}>Cancel</Button>
                <Button
                  onClick={handleReview}
                  disabled={review.isPending || (!!REVIEW_COPY[reviewing.action].noteRequired && !reviewNote.trim())}
                >
                  {review.isPending ? 'Saving…' : REVIEW_COPY[reviewing.action].button}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** What the org admin submitted, so the reviewer can decide without leaving the dialog. */
function SetupSummary({ org }: { org: Organization }) {
  const rows: Array<[string, string | null | undefined]> = [
    ['About', org.description],
    ['Location', [org.city, org.region].filter(Boolean).join(', ')],
    ['Address', org.address],
    ['Contact', [org.contactEmail, org.contactPhone].filter(Boolean).join(' · ')],
    ['Registration no.', org.registrationNumber],
    ['Website', org.website],
    ['Admin', org.admin ? `${org.admin.name ?? ''} <${org.admin.email}>`.trim() : null],
    ['Submitted', org.setupSubmittedAt ? new Date(org.setupSubmittedAt).toLocaleString() : null],
  ];
  return (
    <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-2 rounded-xl bg-gray-50 p-4 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-gray-500">{label}</dt>
          <dd className="whitespace-pre-wrap text-gray-900">{value || <span className="text-gray-400">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}
