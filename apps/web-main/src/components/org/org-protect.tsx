'use client';

import { useRequireAuth } from '@upllyft/api-client';
import { useQuery } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { getMyOrganizations, myOrganizationsKey } from '@/lib/api/organizations';

import { DashboardSkeleton } from '@/components/skeletons';
interface OrgProtectProps {
  slug: string;
  children: ReactNode;
}

/**
 * Gates the /org/[slug] workspace. Being authenticated is not enough — the user
 * must hold an ACTIVE membership of *this* org, or be platform staff (the API's
 * assertMember lets ADMIN/SUPERADMIN through, and the admin console links here).
 * This only avoids rendering a shell the user has no data for.
 *
 * Shares its query with the "/" redirect for org accounts, so arriving from
 * login reuses the membership list that was just fetched.
 *
 * Until a platform admin activates the org, its members only get the setup page
 * (`/org/<slug>/setup`), which shows the wizard, "in review" or "suspended".
 */
export function OrgProtect({ slug, children }: OrgProtectProps) {
  const { user, isReady } = useRequireAuth();
  const router = useRouter();
  const pathname = usePathname();
  const isPlatformAdmin = user?.role === 'ADMIN' || user?.role === 'SUPERADMIN';

  const { data: orgs, isError } = useQuery({
    queryKey: myOrganizationsKey(user?.id),
    queryFn: getMyOrganizations,
    enabled: isReady && !!user && !isPlatformAdmin,
  });

  const membership = orgs?.find((m) => m.organization.slug === slug && m.status === 'ACTIVE');
  const isMember = isPlatformAdmin || !!membership;
  const denied = !isPlatformAdmin && (isError || (orgs !== undefined && !membership));

  const setupPath = `/org/${slug}/setup`;
  const orgStatus = membership?.organization.status ?? 'ACTIVE';
  const needsSetup = !isPlatformAdmin && !!membership && orgStatus !== 'ACTIVE' && pathname !== setupPath;

  useEffect(() => {
    if (denied) router.replace('/');
    else if (needsSetup) router.replace(setupPath);
  }, [denied, needsSetup, setupPath, router]);

  if (!isReady || !isMember || needsSetup) {
    return (
      <DashboardSkeleton />
    );
  }

  return <>{children}</>;
}
