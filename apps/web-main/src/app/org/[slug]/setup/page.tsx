'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, Input, Label, Textarea, useToast } from '@upllyft/ui';
import {
  getOrgSetup,
  inviteOrgMember,
  myOrganizationsKey,
  orgKeys,
  submitOrgSetup,
  updateOrgSettings,
  updateOrgSetup,
  uploadOrgAsset,
  type OrgSetup,
  type OrgSetupUpdate,
} from '@/lib/api/organizations';
import { TherapistImport } from '@/components/onboarding/therapist-import';
import { FormSkeleton } from '@/components/skeletons';
import { useAuth } from '@upllyft/api-client';

const STEPS = ['Profile', 'Contact & location', 'Team', 'Review & submit'] as const;
const COUNTRIES = ['India', 'UAE', 'Saudi Arabia'];

type Draft = Required<{ [K in keyof OrgSetupUpdate]: string }>;

function toDraft(s: OrgSetup): Draft {
  return {
    description: s.profile.description ?? '',
    website: s.profile.website ?? '',
    logo: s.profile.logo ?? '',
    region: s.contact.region ?? '',
    city: s.contact.city ?? '',
    address: s.contact.address ?? '',
    contactEmail: s.contact.contactEmail ?? '',
    contactPhone: s.contact.contactPhone ?? '',
    registrationNumber: s.contact.registrationNumber ?? '',
  };
}

/**
 * The org admin's first stop: profile, contact details and team, then submit for review.
 * OrgProtect sends every member of a not-yet-active org here; the page also covers the
 * "in review" and "suspended" states so there is always something sensible to show.
 */
export default function OrgSetupPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);

  const { data: setup, isLoading, isError } = useQuery({
    queryKey: orgKeys.setup(slug),
    queryFn: () => getOrgSetup(slug),
  });

  useEffect(() => {
    if (setup && !draft) setDraft(toDraft(setup));
  }, [setup, draft]);

  const onSaved = (next: OrgSetup) => {
    qc.setQueryData(orgKeys.setup(slug), next);
  };

  const save = useMutation({
    mutationFn: (payload: OrgSetupUpdate) => updateOrgSetup(slug, payload),
    onSuccess: onSaved,
    onError: (e: any) =>
      toast({ title: e?.response?.data?.message ?? 'Could not save', variant: 'destructive' }),
  });

  const submit = useMutation({
    mutationFn: () => submitOrgSetup(slug),
    onSuccess: (next) => {
      onSaved(next);
      // OrgProtect reads the org status from the membership list.
      qc.invalidateQueries({ queryKey: myOrganizationsKey(user?.id) });
      toast({ title: 'Submitted for review', description: 'We’ll email you once your organisation is activated.' });
    },
    onError: (e: any) =>
      toast({ title: e?.response?.data?.message ?? 'Could not submit', variant: 'destructive' }),
  });

  if (isLoading || (setup && !draft)) {
    return (
      <Shell>
        <FormSkeleton />
      </Shell>
    );
  }
  if (isError || !setup || !draft) {
    return (
      <Shell>
        <Card className="p-6 text-sm text-gray-600">We couldn’t load this organisation’s setup.</Card>
      </Shell>
    );
  }

  if (setup.status !== 'SETTING_UP') {
    return (
      <Shell name={setup.name}>
        <StatusPanel setup={setup} />
      </Shell>
    );
  }

  const set = (key: keyof Draft) => (e: { target: { value: string } }) =>
    setDraft({ ...draft, [key]: e.target.value });

  const saveAndGo = (fields: (keyof Draft)[], next: number) => {
    const payload = Object.fromEntries(fields.map((f) => [f, draft[f]])) as OrgSetupUpdate;
    save.mutate(payload, { onSuccess: () => setStep(next) });
  };

  return (
    <Shell name={setup.name}>
      {setup.reviewNote && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">The Upllyft team asked for some changes</p>
          <p className="mt-1 whitespace-pre-wrap">{setup.reviewNote}</p>
        </div>
      )}

      <ol className="flex flex-wrap gap-2" aria-label="Setup steps">
        {STEPS.map((label, i) => (
          <li key={label}>
            <button
              type="button"
              onClick={() => setStep(i)}
              aria-current={i === step ? 'step' : undefined}
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                i === step ? 'bg-teal-600 text-white' : 'bg-white text-gray-600 hover:bg-teal-50'
              }`}
            >
              <span className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ${i === step ? 'bg-white/25' : 'bg-gray-100'}`}>
                {i + 1}
              </span>
              {label}
            </button>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <Card className="space-y-5 p-6">
          <StepIntro title="Tell families who you are" text="This appears on your organisation’s page." />
          <LogoField slug={slug} logo={draft.logo} onChange={(logo) => setDraft({ ...draft, logo })} />
          <div className="space-y-2">
            <Label htmlFor="description">About your organisation *</Label>
            <Textarea id="description" rows={4} value={draft.description} onChange={set('description')} placeholder="What you do, who you support, your approach…" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="website">Website</Label>
            <Input id="website" value={draft.website} onChange={set('website')} placeholder="https://" />
          </div>
          <StepActions onNext={() => saveAndGo(['description', 'website'], 1)} busy={save.isPending} />
        </Card>
      )}

      {step === 1 && (
        <Card className="space-y-5 p-6">
          <StepIntro title="Where you are and how to reach you" text="Used by the Upllyft team to review and contact you." />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="region">Country *</Label>
              <select
                id="region"
                value={draft.region}
                onChange={set('region')}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                <option value="">Choose…</option>
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
                {draft.region && !COUNTRIES.includes(draft.region) && <option value={draft.region}>{draft.region}</option>}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="city">City *</Label>
              <Input id="city" value={draft.city} onChange={set('city')} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="address">Address</Label>
            <Textarea id="address" rows={2} value={draft.address} onChange={set('address')} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="contactEmail">Contact email</Label>
              <Input id="contactEmail" type="email" value={draft.contactEmail} onChange={set('contactEmail')} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contactPhone">Contact phone</Label>
              <Input id="contactPhone" type="tel" value={draft.contactPhone} onChange={set('contactPhone')} />
            </div>
          </div>
          <p className="-mt-2 text-xs text-gray-500">An email or a phone number is required.</p>
          <div className="space-y-2">
            <Label htmlFor="registrationNumber">Registration / licence number</Label>
            <Input id="registrationNumber" value={draft.registrationNumber} onChange={set('registrationNumber')} />
          </div>
          <StepActions
            onBack={() => setStep(0)}
            onNext={() => saveAndGo(['region', 'city', 'address', 'contactEmail', 'contactPhone', 'registrationNumber'], 2)}
            busy={save.isPending}
          />
        </Card>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <Card className="space-y-5 p-6">
            <StepIntro
              title="Bring in your team"
              text="Optional now — you can add people any time. Invitations go out straight away; colleagues get access once your organisation is activated."
            />
            <p className="text-sm text-gray-600">
              {setup.team.memberCount} member{setup.team.memberCount === 1 ? '' : 's'} · {setup.team.pendingInvites} pending invitation
              {setup.team.pendingInvites === 1 ? '' : 's'}
            </p>
            <InviteForm slug={slug} onInvited={() => qc.invalidateQueries({ queryKey: orgKeys.setup(slug) })} />
          </Card>
          <details className="group rounded-2xl border border-gray-100 bg-white">
            <summary className="cursor-pointer list-none px-6 py-4 text-sm font-semibold text-gray-900">
              Add many therapists from a spreadsheet <span className="text-gray-400 group-open:hidden">▸</span>
            </summary>
            <div className="px-6 pb-6">
              <TherapistImport apiBase={`/organizations/${encodeURIComponent(slug)}/onboarding`} organizationName={setup.name} />
            </div>
          </details>
          <Card className="p-6">
            <StepActions onBack={() => setStep(1)} onNext={() => setStep(3)} />
          </Card>
        </div>
      )}

      {step === 3 && (
        <Card className="space-y-5 p-6">
          <StepIntro title="Check and submit" text="The Upllyft team reviews every new organisation before its dashboard opens." />
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Summary label="About" value={setup.profile.description} />
            <Summary label="Website" value={setup.profile.website} />
            <Summary label="Location" value={[setup.contact.city, setup.contact.region].filter(Boolean).join(', ')} />
            <Summary label="Address" value={setup.contact.address} />
            <Summary label="Contact" value={[setup.contact.contactEmail, setup.contact.contactPhone].filter(Boolean).join(' · ')} />
            <Summary label="Registration no." value={setup.contact.registrationNumber} />
            <Summary label="Team" value={`${setup.team.memberCount} member(s), ${setup.team.pendingInvites} invited`} />
          </dl>
          {setup.missing.length > 0 && (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Still needed: {setup.missing.join(', ')}.
            </p>
          )}
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setStep(2)}>Back</Button>
            <Button onClick={() => submit.mutate()} disabled={submit.isPending || setup.missing.length > 0}>
              {submit.isPending ? 'Submitting…' : 'Submit for review'}
            </Button>
          </div>
        </Card>
      )}
    </Shell>
  );
}

function Shell({ name, children }: { name?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <div>
        <p className="text-sm font-medium text-teal-700">Set up your organisation</p>
        <h1 className="mt-1 text-2xl font-bold text-gray-900">{name ?? 'Organisation setup'}</h1>
      </div>
      {children}
    </div>
  );
}

function StepIntro({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      <p className="mt-1 text-sm text-gray-500">{text}</p>
    </div>
  );
}

function StepActions({ onBack, onNext, busy }: { onBack?: () => void; onNext: () => void; busy?: boolean }) {
  return (
    <div className="flex justify-between pt-2">
      {onBack ? <Button variant="ghost" onClick={onBack}>Back</Button> : <span />}
      <Button onClick={onNext} disabled={busy}>{busy ? 'Saving…' : 'Continue'}</Button>
    </div>
  );
}

function Summary({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <dt className="text-gray-500">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap text-gray-900">{value || <span className="text-gray-400">—</span>}</dd>
    </div>
  );
}

function LogoField({ slug, logo, onChange }: { slug: string; logo: string; onChange: (url: string) => void }) {
  const { toast } = useToast();
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const { url } = await uploadOrgAsset(slug, 'logo', file);
      await updateOrgSettings(slug, { logo: url });
      return url;
    },
    onSuccess: onChange,
    onError: () => toast({ title: 'Could not upload the logo', variant: 'destructive' }),
  });
  return (
    <div className="flex items-center gap-4">
      <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl bg-gray-100 text-xs text-gray-400">
        {/* eslint-disable-next-line @next/next/no-img-element -- just-uploaded, user-supplied */}
        {logo ? <img src={logo} alt="" className="h-full w-full object-cover" /> : 'Logo'}
      </div>
      <label className="cursor-pointer text-sm font-medium text-teal-700 hover:text-teal-800">
        {upload.isPending ? 'Uploading…' : logo ? 'Change logo' : 'Upload logo'}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={(e) => e.target.files?.[0] && upload.mutate(e.target.files[0])}
        />
      </label>
    </div>
  );
}

function InviteForm({ slug, onInvited }: { slug: string; onInvited: () => void }) {
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const invite = useMutation({
    mutationFn: () => inviteOrgMember(slug, { email: email.trim(), name: name.trim() || undefined, role: 'MEMBER' }),
    onSuccess: () => {
      toast({ title: 'Invitation sent', description: email.trim() });
      setEmail('');
      setName('');
      onInvited();
    },
    onError: (e: any) =>
      toast({ title: e?.response?.data?.message ?? 'Could not send the invitation', variant: 'destructive' }),
  });
  return (
    <form
      className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        if (email.trim()) invite.mutate();
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="invite-email">Email</Label>
        <Input id="invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@example.com" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="invite-name">Name</Label>
        <Input id="invite-name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <Button type="submit" variant="outline" disabled={invite.isPending || !email.trim()}>
        {invite.isPending ? 'Sending…' : 'Invite'}
      </Button>
    </form>
  );
}

function StatusPanel({ setup }: { setup: OrgSetup }) {
  if (setup.status === 'IN_REVIEW') {
    return (
      <Card className="space-y-3 p-6">
        <Badge color="blue">In review</Badge>
        <h2 className="text-lg font-semibold text-gray-900">Thanks — your setup is with the Upllyft team</h2>
        <p className="text-sm text-gray-600">
          We review every new organisation before its dashboard opens. You’ll get an email as soon as it’s activated,
          or if we need anything else.
        </p>
      </Card>
    );
  }
  if (setup.status === 'SUSPENDED') {
    return (
      <Card className="space-y-3 p-6">
        <Badge color="red">Suspended</Badge>
        <h2 className="text-lg font-semibold text-gray-900">This organisation is suspended</h2>
        {setup.reviewNote && <p className="whitespace-pre-wrap text-sm text-gray-600">{setup.reviewNote}</p>}
        <p className="text-sm text-gray-600">Please contact the Upllyft team if you think this is a mistake.</p>
      </Card>
    );
  }
  if (setup.status === 'INVITED') {
    return (
      <Card className="space-y-3 p-6">
        <Badge color="yellow">Invited</Badge>
        <p className="text-sm text-gray-600">Waiting for the organisation’s admin to accept their invitation.</p>
      </Card>
    );
  }
  return (
    <Card className="space-y-3 p-6">
      <Badge color="green">Active</Badge>
      <h2 className="text-lg font-semibold text-gray-900">Your organisation is live</h2>
      <Link href={`/org/${setup.slug}/hub`} className="text-sm font-medium text-teal-700 hover:text-teal-800">
        Go to your dashboard →
      </Link>
    </Card>
  );
}
