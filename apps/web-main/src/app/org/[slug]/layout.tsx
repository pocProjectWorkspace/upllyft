'use client';

import Image from '@/components/app-image';
import { useAuth } from '@upllyft/api-client';
import { usePathname, useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getOrganization, orgKeys } from '@/lib/api/organizations';
import { OrgProtect } from '@/components/org/org-protect';
import { orgThemeVars } from '@/components/org/org-theme';
import { SignOutButton } from '@/components/sign-out-button';

const navItems = (slug: string) => [
  {
    label: 'Hub',
    href: `/org/${slug}/hub`,
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
      </svg>
    ),
  },
  {
    label: 'Dashboard',
    href: `/org/${slug}`,
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
    exact: true,
  },
  {
    label: 'Members',
    href: `/org/${slug}/members`,
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
      </svg>
    ),
  },
  {
    label: 'Clients',
    href: `/org/${slug}/families`,
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 20a6 6 0 0112 0v1H3v-1zM12 8a4 4 0 11-8 0 4 4 0 018 0zM17 11a3 3 0 100-6 3 3 0 000 6zM17.5 14a4.5 4.5 0 014.5 4.5V21h-4" />
      </svg>
    ),
  },
  {
    label: 'Communities',
    href: `/org/${slug}/communities`,
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8h2a2 2 0 012 2v6a2 2 0 01-2 2h-2v4l-4-4H9a1.994 1.994 0 01-1.414-.586m0 0L11 14h4a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2v4l.586-.586z" />
      </svg>
    ),
  },
  {
    label: 'Events',
    href: `/org/${slug}/events`,
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    label: 'Bookings',
    href: `/org/${slug}/bookings`,
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
  {
    label: "Today's Board",
    href: `/org/${slug}/board`,
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
      </svg>
    ),
  },
  {
    label: 'Resources',
    href: `/org/${slug}/resources`,
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
      </svg>
    ),
  },
  {
    label: 'Settings',
    href: `/org/${slug}/settings`,
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
];

export default function OrgLayout({ children }: { children: ReactNode }) {
  const params = useParams();
  const slug = params.slug as string;
  const pathname = usePathname();
  const { user } = useAuth();
  // Same cache entry as the dashboard page: the org is fetched once per workspace.
  const { data: org = null } = useQuery({
    queryKey: orgKeys.detail(slug),
    queryFn: () => getOrganization(slug),
    enabled: !!slug,
  });

  // For an ORGANIZATION account the org workspace *is* the app: "/" bounces them
  // straight back here, so the link was a loop. Platform admins do have a home
  // dashboard to return to, so they keep it.
  const showBackToApp = user?.role !== 'ORGANIZATION';

  const items = navItems(slug);

  // Setup runs before the org is live: no workspace navigation to pages it can't use yet.
  if (pathname === `/org/${slug}/setup`) {
    return (
      <OrgProtect slug={slug}>
        <div className="min-h-screen bg-gray-50/50" style={orgThemeVars(org)}>
          {children}
        </div>
      </OrgProtect>
    );
  }

  return (
    <OrgProtect slug={slug}>
      <div className="min-h-screen flex bg-gray-50/50" style={orgThemeVars(org)}>
        {/* Sidebar */}
        <aside className="hidden md:flex w-64 bg-white border-r border-gray-100 flex-col fixed inset-y-0 left-0 z-40">
          <div className="p-4 border-b border-gray-100">
            <a href={`/org/${slug}/hub`} className="flex items-center gap-3">
              {org?.logo ? (
                <Image
                  src={org.logo}
                  alt={org.name}
                  className="w-8 h-8 rounded-lg object-cover"
                  width={32}
                  height={32}
                />
              ) : (
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center"
                  style={{ backgroundColor: 'var(--org-primary-soft)' }}
                >
                  <span className="font-bold text-sm" style={{ color: 'var(--org-primary)' }}>
                    {org?.name?.charAt(0) || 'O'}
                  </span>
                </div>
              )}
              <span className="font-semibold text-gray-900 truncate">
                {org?.name || 'Organization'}
              </span>
            </a>
          </div>

          <nav className="flex-1 px-2 py-3 space-y-1 overflow-y-auto">
            {items.map((item) => {
              const isActive = item.exact
                ? pathname === item.href
                : pathname.startsWith(item.href);
              return (
                <a
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    isActive ? '' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                  style={
                    isActive
                      ? { backgroundColor: 'var(--org-primary-soft)', color: 'var(--org-primary)' }
                      : undefined
                  }
                >
                  <span className="flex-shrink-0">{item.icon}</span>
                  <span>{item.label}</span>
                </a>
              );
            })}
          </nav>

          <div className="p-3 border-t border-gray-100 space-y-1">
            {showBackToApp && (
              <a
                href="/"
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900 transition-colors"
              >
                <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 17l-5-5m0 0l5-5m-5 5h12" />
                </svg>
                <span>Back to App</span>
              </a>
            )}
            <SignOutButton />
          </div>
        </aside>

        {/* Main */}
        <main className="flex-1 md:ml-64">
          {/* Mobile header */}
          <div className="md:hidden flex items-center gap-3 p-4 bg-white border-b border-gray-100">
            <a href={`/org/${slug}/hub`} className="flex items-center gap-2">
              {org?.logo ? (
                <Image src={org.logo} alt={org.name} className="w-6 h-6 rounded object-cover" width={24} height={24} />
              ) : (
                <div
                  className="w-6 h-6 rounded flex items-center justify-center"
                  style={{ backgroundColor: 'var(--org-primary-soft)' }}
                >
                  <span className="font-bold text-xs" style={{ color: 'var(--org-primary)' }}>
                    {org?.name?.charAt(0) || 'O'}
                  </span>
                </div>
              )}
              <span className="font-semibold text-gray-900 text-sm truncate">{org?.name || 'Organization'}</span>
            </a>
            <SignOutButton variant="compact" className="ml-auto" />
          </div>
          {/* The sidebar is desktop-only; without this a phone has no way to move between sections. */}
          <nav className="md:hidden flex gap-1 overflow-x-auto bg-white border-b border-gray-100 px-2 py-2">
            {items.map((item) => {
              const isActive = item.exact ? pathname === item.href : pathname.startsWith(item.href);
              return (
                <a
                  key={item.href}
                  href={item.href}
                  className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium ${
                    isActive ? '' : 'text-gray-600 hover:bg-gray-50'
                  }`}
                  style={
                    isActive
                      ? { backgroundColor: 'var(--org-primary-soft)', color: 'var(--org-primary)' }
                      : undefined
                  }
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
            {children}
          </div>
        </main>
      </div>
    </OrgProtect>
  );
}
