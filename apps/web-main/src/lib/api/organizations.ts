import { apiClient } from '@upllyft/api-client';

// ── Types ──────────────────────────────────────────────────────────

export interface OrgDetails {
  id: string;
  name: string;
  slug: string;
  description?: string;
  logo?: string;
  banner?: string;
  website?: string;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  accentColor?: string | null;
  status?: OrgStatus;
}

export interface OrgStats {
  org: OrgDetails;
  memberCount: number;
  communityCount: number;
  upcomingEventCount: number;
  pendingApprovals: number;
  pendingFamilies: number;
}

/** The organisation's own lifecycle, not the member's. Only ACTIVE orgs open the dashboard. */
export type OrgStatus = 'INVITED' | 'SETTING_UP' | 'IN_REVIEW' | 'ACTIVE' | 'SUSPENDED';

export interface MyOrgMembership {
  role: 'ADMIN' | 'MEMBER';
  status: string;
  joinedAt: string | null;
  organization: {
    id: string;
    name: string;
    slug: string;
    logo?: string | null;
    primaryColor?: string | null;
    status?: OrgStatus;
  };
}

export interface OrgSetup {
  id: string;
  name: string;
  slug: string;
  kind: string;
  status: OrgStatus;
  reviewNote: string | null;
  setupSubmittedAt: string | null;
  profile: { description: string | null; logo: string | null; website: string | null };
  contact: {
    region: string | null;
    city: string | null;
    address: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    registrationNumber: string | null;
  };
  team: { memberCount: number; pendingInvites: number };
  /** Human-readable fields still needed before submitting. */
  missing: string[];
}

export type OrgSetupUpdate = Partial<OrgSetup['profile'] & OrgSetup['contact']>;

export interface OrgEvent {
  id: string;
  title: string;
  description: string;
  coverImage?: string | null;
  eventType: string;
  format: 'VIRTUAL' | 'IN_PERSON' | 'HYBRID';
  startDate: string;
  endDate?: string | null;
  venue?: string | null;
  city?: string | null;
  location?: string | null;
  meetingLink?: string | null;
  status: string;
  isCancelled: boolean;
  attendeeCount: number;
  maxAttendees?: number | null;
  community?: { id: string; name: string; slug: string } | null;
  creator?: { id: string; name: string | null; image?: string | null } | null;
  host?: { id: string; name: string | null; image?: string | null } | null;
  _count?: { interests: number };
}

export interface OrgMember {
  id: string;
  userId: string;
  role: 'ADMIN' | 'MEMBER';
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED' | 'REJECTED' | 'INVITED' | 'AWAITING_REVIEW';
  joinedAt: string | null;
  invited?: boolean;
  user: {
    id: string;
    name: string | null;
    email: string;
    image?: string | null;
    role: string;
    verificationStatus: string;
    therapistProfile?: { branch: string | null } | null;
  };
}

export interface OrgCommunity {
  id: string;
  name: string;
  description?: string;
  memberCount: number;
  isActive: boolean;
  type?: string;
  condition?: string | null;
  isPrivate?: boolean;
  inviteOnly?: boolean;
  tags?: string[];
  organization?: { name: string; logo?: string };
  _count?: { members: number };
}

export interface OnboardingSettings {
  parentOnboardingEnabled: boolean;
  therapistOnboardingEnabled: boolean;
}

export interface OrgCommission {
  id: string;
  name: string;
  commissionPercentage: number | null;
  effectiveCommission: number;
  therapistCount: number;
  totalBookings: number;
  totalRevenue: number;
}

export interface OrgCommissionsResponse {
  organizations: OrgCommission[];
  globalCommission: number;
}

// ── Organization CRUD ──────────────────────────────────────────────

export async function getOrganization(slug: string): Promise<OrgDetails> {
  const { data } = await apiClient.get<OrgDetails>(`/organizations/${slug}`);
  return data;
}

export async function getOrganizationStats(slug: string): Promise<OrgStats> {
  const { data } = await apiClient.get<OrgStats>(`/organizations/${slug}/stats`);
  return data;
}

/** Organizations the signed-in user belongs to, with their role in each. */
export async function getMyOrganizations(): Promise<MyOrgMembership[]> {
  const { data } = await apiClient.get<MyOrgMembership[]>('/organizations/my');
  return data;
}

/**
 * Shared TanStack Query key for `getMyOrganizations`. The "/" redirect for org
 * accounts and `OrgProtect` read the same cache entry, so landing in the org
 * workspace after login costs one `/organizations/my` call instead of two.
 */
export const myOrganizationsKey = (userId: string | undefined) =>
  ['organizations', 'my', userId] as const;

/**
 * Query keys for one org's workspace. The layout (sidebar/theme) and the dashboard
 * read the same `detail` entry, so the org is fetched once, not once per component.
 */
export const orgKeys = {
  all: (slug: string) => ['org', slug] as const,
  detail: (slug: string) => ['org', slug, 'detail'] as const,
  stats: (slug: string) => ['org', slug, 'stats'] as const,
  communities: (slug: string) => ['org', slug, 'communities'] as const,
  events: (slug: string) => ['org', slug, 'events'] as const,
  activity: (slug: string) => ['org', slug, 'activity'] as const,
  setup: (slug: string) => ['org', slug, 'setup'] as const,
  /** Not per-org: GET /facilities returns every site the caller staffs. */
  myFacilities: () => ['facilities', 'mine'] as const,
};

/** The org an ORGANIZATION account lands in: the one they administer, else the first active one. */
export function primaryOrganization(orgs: MyOrgMembership[] | undefined) {
  const active = orgs?.filter((m) => m.status === 'ACTIVE') ?? [];
  return active.find((m) => m.role === 'ADMIN') ?? active[0];
}

export async function getOrgEvents(slug: string): Promise<OrgEvent[]> {
  const { data } = await apiClient.get<OrgEvent[]>(`/organizations/${slug}/events`);
  return data;
}

export interface OrgActivityItem {
  kind: string;
  text: string;
  at: string;
}

export async function getOrgActivity(slug: string): Promise<OrgActivityItem[]> {
  const { data } = await apiClient.get<OrgActivityItem[]>(`/organizations/${slug}/activity`);
  return data;
}

// ── Members ────────────────────────────────────────────────────────

export async function getOrgMembers(slug: string): Promise<OrgMember[]> {
  const { data } = await apiClient.get<OrgMember[]>(
    `/organizations/${slug}/members`,
  );
  return data;
}

export async function getOrgMember(
  slug: string,
  memberId: string,
): Promise<OrgMember | undefined> {
  // No single-member endpoint yet; resolve from the org roster. Cheap for
  // clinic-sized orgs — swap for `GET /organizations/:slug/members/:id` when built.
  const members = await getOrgMembers(slug);
  return members.find((m) => m.id === memberId);
}

export async function inviteOrgMember(
  slug: string,
  payload: { email: string; role: string; name?: string; branch?: string; note?: string; memberType?: string },
): Promise<void> {
  await apiClient.post(`/organizations/${slug}/members`, payload);
}

export async function bulkInviteOrgMembers(
  slug: string,
  members: { email: string; role: string }[],
): Promise<{ invited: number; failed: number; errors: string[] }> {
  const { data } = await apiClient.post<{
    message: string;
    results: {
      successful: { email: string; role: string }[];
      failed: { email: string; role: string; error?: string }[];
    };
  }>(`/organizations/${slug}/invitations/confirm-bulk`, { invites: members });
  return {
    invited: data.results.successful.length,
    failed: data.results.failed.length,
    errors: data.results.failed.map((f) => `${f.email}: ${f.error ?? 'failed'}`),
  };
}

export async function suspendOrgMember(
  slug: string,
  memberId: string,
  reason?: string,
): Promise<void> {
  await apiClient.post(`/organizations/${slug}/members/${memberId}/suspend`, {
    reason,
  });
}

export async function deactivateOrgMember(
  slug: string,
  memberId: string,
  reason?: string,
): Promise<void> {
  await apiClient.post(
    `/organizations/${slug}/members/${memberId}/deactivate`,
    { reason },
  );
}

export async function reactivateOrgMember(
  slug: string,
  memberId: string,
): Promise<void> {
  await apiClient.post(
    `/organizations/${slug}/members/${memberId}/reactivate`,
  );
}

export async function approveOrgMember(
  slug: string,
  memberId: string,
  approve: boolean,
): Promise<void> {
  await apiClient.post(`/organizations/${slug}/members/${memberId}/approve`, {
    approve,
  });
}

// ── Add Therapist wizard: profile (Basic Info + Credentials) ──

export interface TherapistProfileData {
  title?: string | null;
  bio?: string | null;
  department?: string | null;
  phone?: string | null;
  branch?: string | null;
  country?: string | null;
  qualification?: string | null;
  university?: string | null;
  yearsExperience?: number | null;
  specializations?: string[];
  licenceNumber?: string | null;
  licenceExpiry?: string | null;
  licenseAuthority?: string | null;
  rciNumber?: string | null;
  councilNumber?: string | null;
  bcbaNumber?: string | null;
  emiratesId?: string | null;
  visaStatus?: string | null;
  insuranceProvider?: string | null;
  insurancePolicyNumber?: string | null;
  insuranceExpiry?: string | null;
  slidingScaleAvailable?: boolean;
  slidingScaleRate?: number | null;
}

export interface WizardSessionType {
  id: string;
  name: string;
  duration: number;
  defaultPrice: number;
  currency: string;
}

export interface WizardAvailabilitySlot {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface MemberCredential {
  id: string;
  label: string;
  fileName: string;
  fileUrl: string;
  mimeType: string;
}

export async function uploadMemberCredential(
  slug: string,
  memberId: string,
  file: File,
  label: string,
): Promise<MemberCredential> {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('label', label);
  const { data } = await apiClient.post<MemberCredential>(
    `/organizations/${slug}/members/${memberId}/credentials`,
    fd,
  );
  return data;
}

export async function listMemberCredentials(
  slug: string,
  memberId: string,
): Promise<MemberCredential[]> {
  const { data } = await apiClient.get<MemberCredential[]>(
    `/organizations/${slug}/members/${memberId}/credentials`,
  );
  return data;
}

export async function getMemberTherapistProfile(
  slug: string,
  memberId: string,
): Promise<{
  member: { status: string; userId: string };
  user: { id: string; name: string | null; email: string } | null;
  profile: TherapistProfileData | null;
  sessionTypes: WizardSessionType[];
  availability: WizardAvailabilitySlot[];
}> {
  const { data } = await apiClient.get(
    `/organizations/${slug}/members/${memberId}/therapist-profile`,
  );
  return data;
}

export async function saveMemberAvailability(
  slug: string,
  memberId: string,
  slots: { dayOfWeek: number; startTime: string; endTime: string }[],
  timezone?: string,
): Promise<void> {
  await apiClient.put(`/organizations/${slug}/members/${memberId}/availability`, {
    slots,
    timezone,
  });
}

export async function saveMemberSessionTypes(
  slug: string,
  memberId: string,
  items: { name: string; duration: number; price: number; currency: string }[],
): Promise<void> {
  await apiClient.put(`/organizations/${slug}/members/${memberId}/session-types`, {
    items,
  });
}

export async function saveMemberTherapistProfile(
  slug: string,
  memberId: string,
  payload: TherapistProfileData & { name?: string },
): Promise<void> {
  await apiClient.patch(
    `/organizations/${slug}/members/${memberId}/therapist-profile`,
    payload,
  );
}

// ── Bookings calendar (clinic-wide) ──

export interface CalendarEvent {
  id: string;
  kind: 'session' | 'assessment';
  therapistId: string;
  therapistName: string;
  title: string;
  patientName: string | null;
  start: string;
  end: string | null;
  status: string;
}

export async function getOrgBookingsCalendar(
  slug: string,
  from: string,
  to: string,
): Promise<{ events: CalendarEvent[] }> {
  const { data } = await apiClient.get(`/organizations/${slug}/bookings-calendar`, {
    params: { from, to },
  });
  return data;
}

// ── Family Intake Journey ──

export interface OrgFamily {
  caseId: string;
  caseNumber: string;
  childName: string;
  childDob: string;
  parentName: string | null;
  submittedAt: string;
  assignedTherapistId: string | null;
  assignedTherapistName: string | null;
  status: 'PENDING_REVIEW' | 'ACCESS_GRANTED';
}

export interface OrgFamilyDetail {
  id: string;
  caseNumber: string;
  status: string;
  createdAt: string;
  child: {
    id: string;
    firstName: string;
    nickname: string | null;
    dateOfBirth: string;
    gender: string;
    primaryLanguage: string | null;
    schoolType: string | null;
    grade: string | null;
    currentSchool: string | null;
    referralSource: string | null;
    city: string | null;
    state: string | null;
    guardians: {
      fullName: string;
      relationship: string;
      email: string | null;
      phone: string | null;
      isPrimaryContact: boolean;
      isEmergencyContact: boolean;
      userId: string | null;
    }[];
  };
  primaryTherapist: { id: string; user: { name: string | null } } | null;
  intake: {
    state: string;
    presentingConcern: string | null;
    referralQuestions: string[];
    parentGoals: string[];
    urgencyFlag: string | null;
    aiSummary: string | null;
    consentAssessment: boolean;
    consentTherapy: boolean;
    consentSharing: boolean;
    consentAi: boolean;
  } | null;
  accessGranted: boolean;
  profileOwner: { name: string | null; email: string | null } | null;
}

export interface OrgTherapistOption {
  id: string;
  userId: string;
  name: string;
  department: string | null;
}

export async function getOrgFamilies(slug: string): Promise<OrgFamily[]> {
  const { data } = await apiClient.get<OrgFamily[]>(`/organizations/${slug}/families`);
  return data;
}

export interface FamilyDocument {
  id: string;
  title: string;
  createdAt: string;
}

export async function listFamilyDocuments(slug: string, caseId: string): Promise<FamilyDocument[]> {
  const { data } = await apiClient.get<FamilyDocument[]>(`/organizations/${slug}/families/${caseId}/documents`);
  return data;
}

export async function uploadFamilyDocument(slug: string, caseId: string, file: File, title: string): Promise<FamilyDocument> {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('title', title);
  const { data } = await apiClient.post<FamilyDocument>(`/organizations/${slug}/families/${caseId}/documents`, fd);
  return data;
}

export async function getFamilyDocumentUrl(slug: string, caseId: string, docId: string): Promise<{ url: string }> {
  const { data } = await apiClient.get<{ url: string }>(`/organizations/${slug}/families/${caseId}/documents/${docId}/url`);
  return data;
}

export async function getOrgFamilyDetail(
  slug: string,
  caseId: string,
): Promise<OrgFamilyDetail> {
  const { data } = await apiClient.get<OrgFamilyDetail>(
    `/organizations/${slug}/families/${caseId}`,
  );
  return data;
}

export async function getOrgTherapists(slug: string): Promise<OrgTherapistOption[]> {
  const { data } = await apiClient.get<OrgTherapistOption[]>(
    `/organizations/${slug}/therapists`,
  );
  return data;
}

export async function assignOrgFamilyTherapist(
  slug: string,
  caseId: string,
  therapistId: string,
): Promise<void> {
  await apiClient.post(`/organizations/${slug}/families/${caseId}/assign`, {
    therapistId,
  });
}

export async function grantOrgFamilyAccess(
  slug: string,
  caseId: string,
): Promise<{ success: boolean; message: string }> {
  const { data } = await apiClient.post(
    `/organizations/${slug}/families/${caseId}/grant-access`,
  );
  return data;
}

export async function createOrgFamilyIntakeLink(
  slug: string,
  caseId: string,
): Promise<{ token: string }> {
  const { data } = await apiClient.post(
    `/organizations/${slug}/families/${caseId}/intake-link`,
  );
  return data;
}

// ── Leave / holidays (shares the therapist's AvailabilityException records) ──

export interface LeaveRecord {
  id: string;
  therapistId: string;
  date: string;
  reason?: string | null;
}

export async function getMemberLeave(
  slug: string,
  memberId: string,
): Promise<LeaveRecord[]> {
  const { data } = await apiClient.get<LeaveRecord[]>(
    `/organizations/${slug}/members/${memberId}/leave`,
  );
  return data;
}

export async function addMemberLeave(
  slug: string,
  memberId: string,
  body: { fromDate: string; toDate?: string; reason?: string },
): Promise<void> {
  await apiClient.post(`/organizations/${slug}/members/${memberId}/leave`, body);
}

export async function removeMemberLeave(
  slug: string,
  memberId: string,
  exceptionId: string,
): Promise<void> {
  await apiClient.delete(
    `/organizations/${slug}/members/${memberId}/leave/${exceptionId}`,
  );
}

// ── Invitations ─────────────────────────────────────────────────────

export interface OrgInvitation {
  id: string;
  email: string;
  organizationId: string;
  role: string;
  token: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REVOKED' | 'EXPIRED';
  invitedById: string;
  expiresAt: string;
  createdAt: string;
  organization?: {
    name: string;
    logo?: string;
  };
  invitedBy?: {
    name: string;
    email: string;
  };
}

export async function getMyInvitations(): Promise<OrgInvitation[]> {
  const { data } = await apiClient.get<OrgInvitation[]>('/organizations/invitations/my');
  return data;
}

/** `nextPath` is set when the user should go somewhere specific (a founding admin → setup). */
export async function acceptInvitation(token: string): Promise<{ nextPath: string | null }> {
  const { data } = await apiClient.post<{ nextPath?: string | null }>('/organizations/invitations/accept', { token });
  return { nextPath: data?.nextPath ?? null };
}

export async function declineInvitation(token: string): Promise<void> {
  await apiClient.post('/organizations/invitations/decline', { token });
}

// ── Communities ─────────────────────────────────────────────────────

export async function getOrgCommunities(
  slug: string,
): Promise<OrgCommunity[]> {
  const { data } = await apiClient.get<OrgCommunity[]>(
    `/organizations/${slug}/communities`,
  );
  return data;
}

export interface CreateOrgCommunityPayload {
  name: string;
  description?: string;
  focusArea?: string;
  privacy?: 'invite' | 'open';
  eligibleBranches?: string[];
  eligibleSpecializations?: string[];
  guidelines?: string;
  moderatorUserIds?: string[];
  autoAddMatching?: boolean;
  publish?: boolean;
  // Legacy single-form callers still pass isPrivate/organizationId; both are accepted.
  isPrivate?: boolean;
  organizationId?: string;
}

export async function createOrgCommunity(
  slug: string,
  payload: CreateOrgCommunityPayload,
): Promise<OrgCommunity> {
  const { data } = await apiClient.post<OrgCommunity>(
    `/organizations/${slug}/communities`,
    payload,
  );
  return data;
}

export interface OrgCommunityDetail {
  id: string;
  name: string;
  description: string;
  focusArea: string;
  privacy: 'invite' | 'open';
  guidelines: string;
  tags: string[];
  moderatorUserIds: string[];
  isActive: boolean;
}

export async function getOrgCommunityDetail(slug: string, id: string): Promise<OrgCommunityDetail> {
  const { data } = await apiClient.get<OrgCommunityDetail>(`/organizations/${slug}/communities/${id}`);
  return data;
}

export async function updateOrgCommunity(
  slug: string,
  id: string,
  payload: CreateOrgCommunityPayload,
): Promise<OrgCommunity> {
  const { data } = await apiClient.patch<OrgCommunity>(`/organizations/${slug}/communities/${id}`, payload);
  return data;
}

// ── Events (org-scoped) ────────────────────────────────────────────

export async function createOrgEvent(payload: {
  title: string;
  description?: string;
  startDate: string;
  endDate?: string;
  location?: string;
  communityId?: string;
  organizationId?: string;
  hostId?: string;
  eventType: string; // EventCategory in Prisma
  format: string; // EventFormat in Prisma
  ageGroup: string[];
  languages: string[];
}): Promise<unknown> {
  const { data } = await apiClient.post('/events', payload);
  return data;
}

// ── Settings ───────────────────────────────────────────────────────

export async function updateOrgSettings(
  slug: string,
  payload: Partial<{
    name: string;
    description: string;
    website: string;
    logo: string;
    banner: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
  }>,
): Promise<OrgDetails> {
  const { data } = await apiClient.patch<OrgDetails>(
    `/organizations/${slug}/settings`,
    payload,
  );
  return data;
}

export async function uploadOrgAsset(
  slug: string,
  type: 'logo' | 'banner',
  file: File,
): Promise<{ url: string }> {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('type', type);
  const { data } = await apiClient.post<{ url: string }>(`/organizations/${slug}/asset`, fd);
  return data;
}

// ── Admin: Onboarding Settings ─────────────────────────────────────

export async function getOnboardingSettings(): Promise<OnboardingSettings> {
  const { data } = await apiClient.get<OnboardingSettings>(
    '/admin/onboarding/settings',
  );
  return data;
}

export async function updateOnboardingSettings(
  settings: OnboardingSettings,
): Promise<OnboardingSettings> {
  const { data } = await apiClient.put<OnboardingSettings>(
    '/admin/onboarding/settings',
    settings,
  );
  return data;
}

// ── Admin: Organization Commissions ────────────────────────────────

export async function getOrganizationsWithCommission(params?: {
  search?: string;
}): Promise<OrgCommissionsResponse> {
  const { data } = await apiClient.get<OrgCommissionsResponse>(
    '/marketplace/admin/organizations',
    { params },
  );
  return data;
}

export async function updateOrganizationCommission(
  organizationId: string,
  commissionPercentage: number | null,
): Promise<void> {
  await apiClient.patch(
    `/marketplace/admin/organizations/${organizationId}/commission`,
    { commissionPercentage },
  );
}

// ── Facilities under an organization (F3 tenancy) ──

export interface OrgFacility {
  id: string;
  name: string;
  slug: string;
  type: 'CLINIC' | 'NURSERY' | 'SCHOOL';
  organizationId: string;
  complianceStatus: string;
  licenseAuthority: string | null;
  emirate: string | null;
  _count: { rooms: number; members: number };
}

/** Facilities the current user staffs. Filter by organizationId for a given org's sites. */
export async function getMyFacilities(): Promise<OrgFacility[]> {
  const { data } = await apiClient.get<OrgFacility[]>('/facilities');
  return data;
}

// ─── Setup wizard ───────────────────────────────────────────────

export async function getOrgSetup(slug: string): Promise<OrgSetup> {
  const { data } = await apiClient.get<OrgSetup>(`/organizations/${slug}/setup`);
  return data;
}

export async function updateOrgSetup(slug: string, payload: OrgSetupUpdate): Promise<OrgSetup> {
  const { logo: _logo, ...body } = payload;
  const { data } = await apiClient.patch<OrgSetup>(`/organizations/${slug}/setup`, body);
  return data;
}

export async function submitOrgSetup(slug: string): Promise<OrgSetup> {
  const { data } = await apiClient.post<OrgSetup>(`/organizations/${slug}/setup/submit`);
  return data;
}
