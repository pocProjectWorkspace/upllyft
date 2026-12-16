import { apiClient } from '@upllyft/api-client';

// ─── Types ───────────────────────────────────────────────────────

export interface PlatformStats {
  totalUsers: number;
  totalOrganizations: number;
  aiUsage: number;
  facilities: { CLINIC: number; NURSERY: number; SCHOOL: number };
  totalFacilities: number;
  totalLibraryResources: number;
}

export interface CommunityStats {
  totalCommunities: number;
  communitiesLast7Days: number;
  globalCommunities: number;
  orgCommunities: number;
  totalMembers: number;
  avgMembersPerCommunity: number;
}

export interface EngagementStats {
  newUsersLast7Days: number;
  dau: number;
  dauMauRatio: number;
  postsLast7Days: number;
  avgPostsPerUser: number;
  commentsLast7Days: number;
  avgCommentsPerPost: number;
  totalQuestions: number;
}

export interface ModerationStats {
  pendingVerifications: number;
  pendingTherapists: number;
  pendingEducators: number;
  totalFlagged: number;
  flaggedPosts: number;
  flaggedComments: number;
}

export interface EngagementTrend {
  date: string;
  posts: number;
  comments: number;
  questions: number;
}

export interface UserDistribution {
  role: string;
  count: number;
}

export interface RecentActivity {
  type: 'user' | 'post' | 'flag';
  description: string;
  time: string;
}

export interface AdminUser {
  id: string;
  name?: string;
  email: string;
  avatar?: string;
  role: string;
  status: string;
  createdAt: string;
  lastLoginAt?: string;
  verificationStatus?: string;
}

export interface FlaggedContent {
  id: string;
  type: 'post' | 'comment' | 'user';
  preview: string;
  fullContent: string;
  author: string;
  reason: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  reportedAt: string;
  status: 'pending' | 'reviewing' | 'resolved';
  flaggedBy: 'system' | 'user';
  aiAnalysis?: string | null;
}

export interface VerificationDocument {
  id: string;
  type: string;
  fileUrl: string;
  status: string;
  createdAt: string;
  reviewNotes?: string;
}

export interface PendingVerification {
  id: string;
  name: string;
  email: string;
  role: string;
  organization?: string;
  specialization?: string[];
  yearsOfExperience?: number;
  licenseNumber?: string;
  verificationStatus: string;
  createdAt: string;
  verificationDocs: VerificationDocument[];
}

export interface VerificationStats {
  pending: number;
  verified: number;
  rejected: number;
  total: number;
  verificationRate: number;
}

export interface AnalyticsData {
  userGrowth: { date: string; count: number }[];
  contentStats: { type: string; count: number }[];
  engagementMetrics: { metric: string; value: number }[];
  aiUsage: { feature: string; calls: number }[];
  topPosts: { title: string; views: number; author: string }[];
  topCategories: { category: string; posts: number }[];
}

/** INVITED → SETTING_UP → IN_REVIEW → ACTIVE, plus SUSPENDED. */
export type OrgStatus = 'INVITED' | 'SETTING_UP' | 'IN_REVIEW' | 'ACTIVE' | 'SUSPENDED';
export type OrgKind = 'CLINIC_GROUP' | 'NURSERY_GROUP' | 'SCHOOL_GROUP' | 'NGO' | 'PLATFORM';
export type OrgReviewAction = 'ACTIVATE' | 'SEND_BACK' | 'SUSPEND' | 'REACTIVATE';

export interface Organization {
  id: string;
  name: string;
  slug: string;
  description?: string;
  kind?: OrgKind;
  status?: OrgStatus;
  reviewNote?: string | null;
  setupSubmittedAt?: string | null;
  activatedAt?: string | null;
  region?: string | null;
  city?: string | null;
  address?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  registrationNumber?: string | null;
  website?: string | null;
  createdAt?: string;
  /** Only ACTIVE members are counted. */
  _count?: { members: number };
  admin?: { id: string; name: string | null; email: string } | null;
  pendingAdminInvite?: { email: string; name: string | null; expiresAt: string } | null;
}

export interface Clinic {
  id: string;
  name: string;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  accentColor?: string | null;
  address?: string;
  phone?: string;
  email?: string;
  adminId: string;
  organizationId: string;
  createdAt: string;
  organization?: Organization;
  admin?: { id: string; name: string; email: string };
  therapists?: {
    id: string;
    user: {
      id: string;
      name: string;
      email: string;
      image?: string | null;
    }
  }[];
  _count?: { therapists: number; cases: number; bookings: number };
}

export interface BannerAd {
  id: string;
  title: string;
  imageUrl: string;
  targetUrl: string;
  placement: 'FEED' | 'SIDEBAR' | 'BANNER_TOP' | 'BANNER_BOTTOM';
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'EXPIRED';
  startDate: string | null;
  endDate: string | null;
  priority: number;
  impressions?: number;
  clicks?: number;
  createdAt: string;
  updatedAt: string;
}

export interface BannerAdsResponse {
  data: BannerAd[];
  total: number;
  page: number;
  pages: number;
}

export interface SystemSettings {
  siteName: string;
  siteDescription: string;
  maintenanceMode: boolean;
  registrationEnabled: boolean;
  aiEnabled: boolean;
  aiProvider: string;
  aiModel: string;
  maxTokensPerRequest: number;
  enableAutoModeration: boolean;
  moderationThreshold: number;
  requireEmailVerification: boolean;
  require2FA: boolean;
  sessionTimeout: number;
  maxLoginAttempts: number;
  maxPostLength: number;
  maxCommentLength: number;
  allowFileUploads: boolean;
  maxFileSize: number;
  allowedFileTypes: string[];
  emailNotifications: boolean;
  pushNotifications: boolean;
  digestFrequency: string;
}

// ─── Dashboard ───────────────────────────────────────────────────

export async function getAdminStats(): Promise<PlatformStats> {
  const { data } = await apiClient.get<PlatformStats>('/admin/stats');
  return data;
}

export async function getCommunityStats(): Promise<CommunityStats> {
  const { data } = await apiClient.get<CommunityStats>('/admin/stats/communities');
  return data;
}

export async function getEngagementStats(): Promise<EngagementStats> {
  const { data } = await apiClient.get<EngagementStats>('/admin/stats/engagement');
  return data;
}

export async function getModerationStats(): Promise<ModerationStats> {
  const { data } = await apiClient.get<ModerationStats>('/admin/stats/content-moderation');
  return data;
}

export async function getEngagementTrends(): Promise<EngagementTrend[]> {
  const { data } = await apiClient.get<EngagementTrend[]>('/admin/charts/engagement-trends');
  return data;
}

export async function getUserDistribution(): Promise<UserDistribution[]> {
  const { data } = await apiClient.get<UserDistribution[]>('/admin/charts/user-distribution');
  return data;
}

export async function getRecentActivity(): Promise<RecentActivity[]> {
  const { data } = await apiClient.get<RecentActivity[]>('/admin/recent-activity');
  return data;
}

// ─── Users ───────────────────────────────────────────────────────

export interface AdminUserPage {
  users: AdminUser[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export async function getAdminUsers(params?: {
  role?: string;
  status?: string;
  search?: string;
  page?: number;
}): Promise<AdminUserPage> {
  const { data } = await apiClient.get<AdminUserPage>('/admin/users', { params });
  return data;
}

export async function updateUserRole(
  userId: string,
  role: string,
): Promise<void> {
  await apiClient.patch(`/admin/users/${userId}/role`, { role });
}

export async function banUser(userId: string): Promise<void> {
  await apiClient.patch(`/admin/users/${userId}/ban`);
}

// ─── Content Moderation ──────────────────────────────────────────

export async function getFlaggedContent(filter?: string): Promise<FlaggedContent[]> {
  const { data } = await apiClient.get<FlaggedContent[]>('/admin/moderation/flagged', {
    params: filter ? { filter } : undefined,
  });
  return data;
}

export async function moderateContent(
  contentId: string,
  action: 'approve' | 'remove',
  notes: string,
): Promise<void> {
  await apiClient.patch(`/admin/moderation/${contentId}`, { action, notes });
}

// ─── Verification ────────────────────────────────────────────────

export async function getVerificationQueue(params?: {
  status?: string;
  page?: number;
  limit?: number;
}): Promise<{ data: PendingVerification[]; total: number; pages: number }> {
  // The API answers { users, pagination: { total, pages } }.
  const { data } = await apiClient.get<{
    users: PendingVerification[];
    pagination: { total: number; pages: number };
  }>('/verification/queue', {
    params: { limit: 10, ...params },
  });
  return { data: data.users, total: data.pagination.total, pages: data.pagination.pages };
}

export async function getVerificationStats(): Promise<VerificationStats> {
  // The API answers { stats: {...}, recentActivity }, with verificationRate as a "12.3" string.
  const { data } = await apiClient.get<{
    stats: Omit<VerificationStats, 'verificationRate'> & { verificationRate: string | number };
  }>('/verification/statistics');
  return { ...data.stats, verificationRate: Number(data.stats.verificationRate) || 0 };
}

export async function verifyUser(
  userId: string,
  status: 'VERIFIED' | 'REJECTED',
  notes: string,
): Promise<void> {
  await apiClient.patch(`/verification/user/${userId}/verify`, { status, notes });
}

// ─── Analytics ───────────────────────────────────────────────────

export async function getAnalytics(range?: string): Promise<AnalyticsData> {
  const { data } = await apiClient.get<AnalyticsData>('/admin/analytics', {
    params: range ? { range } : undefined,
  });
  return data;
}

// ─── Organizations ───────────────────────────────────────────────

export async function getOrganizations(): Promise<Organization[]> {
  const { data } = await apiClient.get<Organization[]>('/organizations');
  return data;
}

/** Creates the org at INVITED and emails `adminEmail` an admin invitation. */
export async function createOrganization(payload: {
  name: string;
  description?: string;
  kind?: OrgKind;
  adminEmail: string;
  adminName?: string;
}): Promise<Organization> {
  const { data } = await apiClient.post<Organization>('/organizations', payload);
  return data;
}

export async function reviewOrganization(
  id: string,
  payload: { action: OrgReviewAction; note?: string },
): Promise<Organization> {
  const { data } = await apiClient.post<Organization>(`/organizations/admin/${id}/review`, payload);
  return data;
}

export async function resendOrganizationInvite(id: string): Promise<{ email: string }> {
  const { data } = await apiClient.post<{ email: string }>(`/organizations/admin/${id}/resend-invite`);
  return data;
}

// ─── Clinics ─────────────────────────────────────────────────────

export async function getClinics(): Promise<Clinic[]> {
  const { data } = await apiClient.get<Clinic[]>('/admin/clinics');
  return data;
}

export async function getClinicDetails(id: string): Promise<Clinic> {
  const { data } = await apiClient.get<Clinic>(`/admin/clinics/${id}`);
  return data;
}

export async function assignTherapistToClinic(clinicId: string, email: string) {
  const { data } = await apiClient.post(`/admin/clinics/${clinicId}/therapists`, { email });
  return data;
}

export async function removeTherapistFromClinic(clinicId: string, therapistId: string) {
  const { data } = await apiClient.delete(`/admin/clinics/${clinicId}/therapists/${therapistId}`);
  return data;
}

export async function createClinic(payload: {
  name: string;
  address?: string;
  phone?: string;
  email?: string;
  adminEmail: string;
  organizationId: string;
}): Promise<Clinic> {
  const { data } = await apiClient.post<Clinic>('/admin/clinics', payload);
  return data;
}

// ─── Clinic approvals (backlog #2) ───────────────────────────────

export type ClinicComplianceStatus = 'DRAFT' | 'IN_REVIEW' | 'ACTIVE' | 'SUSPENDED';
export type ClinicReviewDecision = 'ACTIVE' | 'SUSPENDED' | 'IN_REVIEW';

export interface ClinicReviewItem {
  id: string;
  name: string;
  country: string | null;
  licenseNo: string | null;
  licenseAuthority: string | null;
  emirate: string | null;
  isPublic: boolean;
  complianceStatus: ClinicComplianceStatus;
  complianceReviewedAt: string | null;
  complianceReviewedBy: string | null;
  createdAt: string;
  admin: { id: string; name: string | null; email: string } | null;
  organization: { id: string; name: string } | null;
  therapistCount: number;
  isSoloPractice: boolean;
}

export type ClinicReviewCounts = Record<ClinicComplianceStatus, number> & { pending: number };

/** `status` omitted = the pending queue (DRAFT + IN_REVIEW). */
export async function getClinicReviewQueue(status?: ClinicComplianceStatus): Promise<ClinicReviewItem[]> {
  const { data } = await apiClient.get<ClinicReviewItem[]>('/admin/clinics/review', {
    params: status ? { status } : undefined,
  });
  return data;
}

export async function getClinicReviewCounts(): Promise<ClinicReviewCounts> {
  const { data } = await apiClient.get<ClinicReviewCounts>('/admin/clinics/review/counts');
  return data;
}

export async function setClinicCompliance(
  id: string,
  payload: { status: ClinicReviewDecision; note?: string },
) {
  const { data } = await apiClient.patch(`/admin/clinics/${id}/compliance`, payload);
  return data;
}

// ─── Banner Ads ──────────────────────────────────────────────────

export async function getBannerAds(params?: {
  page?: number;
  limit?: number;
  status?: string;
  placement?: string;
  search?: string;
}): Promise<BannerAdsResponse> {
  const { data } = await apiClient.get<BannerAdsResponse>('/banner-ads', {
    params: { limit: 20, ...params },
  });
  return data;
}

export async function createBannerAd(
  payload: Omit<BannerAd, 'id' | 'impressions' | 'clicks' | 'createdAt' | 'updatedAt'>,
): Promise<BannerAd> {
  const { data } = await apiClient.post<BannerAd>('/banner-ads', payload);
  return data;
}

export async function updateBannerAd(
  id: string,
  payload: Partial<BannerAd>,
): Promise<BannerAd> {
  const { data } = await apiClient.patch<BannerAd>(`/banner-ads/${id}`, payload);
  return data;
}

export async function deleteBannerAd(id: string): Promise<void> {
  await apiClient.delete(`/banner-ads/${id}`);
}

// ─── System Settings ─────────────────────────────────────────────

export async function getSystemSettings(): Promise<SystemSettings> {
  const { data } = await apiClient.get<SystemSettings>('/admin/settings');
  return data;
}

export async function updateSystemSettings(
  payload: Partial<SystemSettings>,
): Promise<SystemSettings> {
  const { data } = await apiClient.patch<SystemSettings>('/admin/settings', payload);
  return data;
}

// ── Nursery onboarding (platform admin) ──

export interface OnboardNurseryPayload {
  name: string;
  type: 'NURSERY' | 'SCHOOL';
  adminEmail: string;
  licenseAuthority?: 'KHDA' | 'ADEK' | 'MOE' | 'OTHER';
  emirate?: string;
  licenseNo?: string;
}

export interface OnboardNurseryResult {
  organizationId: string;
  organizationSlug: string;
  facilityId: string;
  facilitySlug: string;
  admin: { email: string; name: string | null };
}

export async function onboardNursery(payload: OnboardNurseryPayload): Promise<OnboardNurseryResult> {
  const { data } = await apiClient.post<OnboardNurseryResult>('/facilities/onboard', payload);
  return data;
}
