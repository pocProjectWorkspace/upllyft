export enum UserRole {
  USER = 'USER',
  THERAPIST = 'THERAPIST',
  EDUCATOR = 'EDUCATOR',
  ORGANIZATION = 'ORGANIZATION',
  ADMIN = 'ADMIN',
  SUPERADMIN = 'SUPERADMIN',
  MODERATOR = 'MODERATOR',
  BILLING = 'BILLING',
}

export enum VerificationStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

export interface User {
  id: string;
  email: string;
  name?: string;
  role: UserRole;
  avatar?: string;
  bio?: string;
  phone?: string;
  location?: string;
  city?: string | null;
  state?: string | null;
  country?: string;
  preferredRegion?: string;
  /** Origin of the account, e.g. "onevoice" for users provisioned via OneVoice SSO. */
  ssoSource?: string | null;
  isVerified: boolean;
  verificationStatus: VerificationStatus;
  createdAt: string;
  updatedAt: string;
  clinic?: {
    id: string;
    name: string;
    logoUrl?: string | null;
    bannerUrl?: string | null;
    primaryColor?: string | null;
    secondaryColor?: string | null;
    accentColor?: string | null;
  } | null;
  /**
   * Every ACTIVE site membership, from GET /auth/me. The JWT carries a single
   * clinicId, so a multi-site admin's other sites only appear here. Optional: the
   * API fills it, other producers of a User (snapshots, tests) need not.
   */
  facilityMemberships?: UserFacilityMembership[];
  /** Every organisation membership, flattened for a switcher. Optional, as above. */
  organizationMemberships?: UserOrganizationMembership[];
}

/** Mirrors the shape AuthService.getProfile builds; the API cannot import this package. */
export interface UserFacilityMembership {
  facilityId: string;
  facilityName: string;
  facilityType: 'CLINIC' | 'NURSERY' | 'SCHOOL';
  organizationId: string;
  organizationSlug: string;
  role: string;
  status: string;
}

export interface UserOrganizationMembership {
  organizationId: string;
  slug: string;
  name: string;
  role: 'ADMIN' | 'MEMBER';
  status: string;
}

export interface UserProfile extends User {
  children?: Child[];
  followersCount: number;
  followingCount: number;
  postsCount: number;
}

export interface PostAuthor {
  id: string;
  name: string;
  avatar?: string;
  role: UserRole;
  isVerified: boolean;
}

// Inline import to avoid circular — Child is defined in child.ts
// but UserProfile references it. We re-export from index.ts.
import type { Child } from './child';
