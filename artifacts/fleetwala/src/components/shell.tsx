import { useState, type ReactNode } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import {
  AlertTriangle, Bell, Bookmark, Building2, CalendarClock, ChevronDown, ChevronLeft, ChevronRight,
  ClipboardList, CreditCard, FileClock, Gavel, Home, Languages, LayoutDashboard, LifeBuoy,
  ListChecks, LogIn, LogOut, MapPin, Menu, MessageSquare, Plus, Search, Settings,
  UserRound, Users, UsersRound, WifiOff, Briefcase,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useQuery } from '@tanstack/react-query';
import { usePilot } from '@/lib/store';
import { useAuth } from '@/lib/auth-context';
import { resolveAccountIdentity } from '@/lib/identity';
import { loadSavedAnonLocation } from '@/lib/locations';
import { liveMode } from '@/lib/supabase';
import { getLiveNotifications, getLiveWorkerProfile } from '@/lib/repo';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type Workspace = 'worker' | 'employer' | 'admin';
type NavItem = { href: string; label: string; icon: LucideIcon; short?: string };

export function workspaceFor(path: string): Workspace {
  if (path.startsWith('/employer')) return 'employer';
  if (path.startsWith('/admin')) return 'admin';
  return 'worker';
}

function isActive(href: string, loc: string) {
  if (href === '/') return loc === '/';
  if (href === '/jobs') return loc === '/jobs' || loc.startsWith('/jobs/');
  if (href === '/employer' || href === '/admin') return loc === href;
  return loc.startsWith(href);
}

export function Wordmark({ dark }: { dark?: boolean }) {
  return (
    <Link href="/welcome" className="flex items-center gap-2 shrink-0" data-testid="link-home-logo">
      <span className="flex h-8 overflow-hidden rounded-[6px] border-2 border-primary bg-primary text-primary-foreground shadow-xs">
        <span className="w-1.5 bg-accent" />
        <span className="flex items-center px-1.5 font-mono text-[11px] font-bold">FW</span>
      </span>
      <span className={cn('font-display text-lg font-extrabold tracking-tight md:text-xl', dark ? 'text-sidebar-foreground' : 'text-foreground')}>
        Fleet<span className="text-primary">Wala</span>
      </span>
    </Link>
  );
}

export function PilotChip() {
  return null;
}

export function LanguageSwitch() {
  const { lang, setLang } = useI18n();
  return (
    <button
      type="button"
      onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
      className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border bg-card px-2.5 text-xs font-semibold text-foreground hover:bg-muted"
      aria-label="Switch language between English and Hindi"
      data-testid="button-language-switch"
    >
      <Languages className="h-3.5 w-3.5 shrink-0 text-primary" />
      <span>{lang === 'en' ? 'हिन्दी' : 'EN'}</span>
    </button>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const [loc, navigate] = useLocation();
  const search = useSearch();
  const { state, online } = usePilot();
  const { session, user, roleStatus, logout } = useAuth();
  const { lang, t } = useI18n();
  const [collapsed, setCollapsed] = useState(false);
  const [empMoreOpen, setEmpMoreOpen] = useState(false);

  const { data: liveNotices } = useQuery({
    queryKey: ['notifications-list', user?.id],
    enabled: Boolean(liveMode && session && user?.id),
    queryFn: () => getLiveNotifications(),
    staleTime: 30_000,
  });

  const { data: liveProfile } = useQuery({
    queryKey: ['worker-profile', user?.id],
    enabled: Boolean(liveMode && session && user?.id && !roleStatus.isEmployer && !roleStatus.isAdmin),
    queryFn: () => getLiveWorkerProfile(),
    staleTime: 60_000,
  });

  const effectiveRoleStatus =
    !roleStatus.isEmployer && !roleStatus.isAdmin && liveProfile
      ? { ...roleStatus, workerProfile: liveProfile }
      : roleStatus;

  const identity = resolveAccountIdentity({
    user,
    roleStatus: effectiveRoleStatus,
    lang,
  });

  const unread = liveMode && session
    ? (liveNotices ?? []).filter((n) => !n.read).length
    : state.notifications.filter((n) => !n.read).length;

  const userPrimaryWorkspace: Workspace = roleStatus.isAdmin
    ? 'admin'
    : roleStatus.isEmployer || roleStatus.employerOrg
    ? 'employer'
    : 'worker';

  const currentViewWorkspace = workspaceFor(loc);
  const ws = session ? userPrimaryWorkspace : currentViewWorkspace;
  const dark = ws !== 'worker';

  const NAV: Record<Workspace, NavItem[]> = {
    worker: [
      { href: '/', label: t('navHome'), icon: Home, short: t('navHome') },
      { href: '/jobs', label: t('navFindJobs'), icon: Search, short: lang === 'hi' ? 'जॉब्स' : 'Jobs' },
      { href: '/applications', label: t('navApplications'), icon: ClipboardList, short: lang === 'hi' ? 'आवेदन' : 'Applied' },
      { href: '/messages', label: t('navMessages'), icon: MessageSquare, short: lang === 'hi' ? 'चैट' : 'Chat' },
      { href: '/profile', label: t('navProfile'), icon: UserRound, short: t('navProfile') },
      { href: '/saved', label: t('navSaved'), icon: Bookmark },
      { href: '/notifications', label: t('navNotifications'), icon: Bell },
      { href: '/settings', label: t('navSettings'), icon: Settings },
      { href: '/help', label: t('navHelp'), icon: LifeBuoy },
    ],
    employer: [
      { href: '/employer', label: t('empOverview'), icon: LayoutDashboard, short: lang === 'hi' ? 'होम' : 'Home' },
      { href: '/employer/jobs', label: t('empJobs'), icon: Briefcase, short: lang === 'hi' ? 'जॉब्स' : 'Jobs' },
      { href: '/employer/applicants', label: t('empApplicants'), icon: ListChecks, short: lang === 'hi' ? 'आवेदक' : 'Applicants' },
      { href: '/employer/messages', label: t('empMessages'), icon: MessageSquare, short: lang === 'hi' ? 'चैट' : 'Chat' },
      { href: '/employer/candidates', label: t('empCandidates'), icon: UsersRound },
      { href: '/employer/interviews', label: t('empInterviews'), icon: CalendarClock },
      { href: '/employer/notifications', label: t('navNotifications'), icon: Bell },
      { href: '/employer/billing', label: t('empBilling'), icon: CreditCard },
      { href: '/employer/team', label: t('empTeam'), icon: Users },
      { href: '/employer/company', label: t('empCompany'), icon: Building2 },
      { href: '/support', label: t('navHelp'), icon: LifeBuoy },
    ],
    admin: [
      { href: '/admin', label: 'Trust overview', icon: LayoutDashboard },
      { href: '/admin/employers', label: 'Employers & KYC', icon: Building2 },
      { href: '/admin/jobs', label: 'Job moderation', icon: Gavel },
      { href: '/admin/reports', label: 'Reports & fraud', icon: AlertTriangle },
      { href: '/admin/support', label: 'Support queue', icon: LifeBuoy },
      { href: '/admin/audit', label: 'Audit log', icon: FileClock },
    ],
  };

  const nav = NAV[ws];
  const urlCity = new URLSearchParams(search).get('city')?.trim() || '';
  const anonSavedLoc = !session ? loadSavedAnonLocation() : null;
  const authWorkerLoc = session && liveProfile?.city
    ? `${liveProfile.area ? `${liveProfile.area}, ` : ''}${liveProfile.city}`
    : '';
  const workerLocLabel = urlCity || authWorkerLoc || (anonSavedLoc ? anonSavedLoc.city : '') || t('selectCityShort');

  return (
    <div className="min-h-[100dvh] bg-background">
      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-40 border-b bg-card/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-1.5 px-2 sm:gap-2 sm:px-3 md:px-4">
          <Wordmark />

          {ws === 'worker' && (
            <Link
              href={urlCity ? `/jobs?city=${encodeURIComponent(urlCity)}` : '/jobs'}
              className="hidden sm:inline-flex h-8 min-w-0 max-w-[210px] items-center gap-1 rounded-full border bg-muted/60 px-2.5 text-xs font-medium text-foreground/85 hover:bg-muted"
              data-testid="chip-current-location"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="truncate">{workerLocLabel}</span>
            </Link>
          )}

          {ws === 'employer' && session && (
            <span
              className="hidden sm:inline-flex h-7 max-w-[200px] items-center gap-1.5 rounded-full border bg-muted/60 px-2.5 text-xs font-medium text-foreground/85"
              data-testid="badge-employer-context"
            >
              <Building2 className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="truncate">
                {roleStatus.employerOrg?.legal_name || (lang === 'hi' ? 'एम्प्लॉयर पोर्टल' : 'Employer Portal')}
              </span>
            </span>
          )}

          <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1 sm:gap-1.5 md:gap-2">
            {!online && (
              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-destructive/10 px-2 py-1 text-xs font-medium text-destructive" data-testid="status-offline">
                <WifiOff className="h-3.5 w-3.5" /><span className="hidden sm:inline">Offline</span>
              </span>
            )}

            <LanguageSwitch />

            {session && (
              <Link
                href={ws === 'employer' ? '/employer/notifications' : '/notifications'}
                aria-label={`${t('navNotifications')}, ${unread}`}
                className="relative hidden min-[360px]:flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full hover:bg-muted"
                data-testid="link-notifications"
              >
                <Bell className="h-4.5 w-4.5" />
                {unread > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white">
                    {unread}
                  </span>
                )}
              </Link>
            )}

            {session ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-8 sm:h-9 min-w-0 shrink-0 gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 whitespace-nowrap text-xs font-semibold max-w-[92px] min-[370px]:max-w-[128px] sm:max-w-[260px]" data-testid="button-account-menu">
                    {identity.avatarUrl ? (
                      <img
                        src={identity.avatarUrl}
                        alt=""
                        className="h-5 w-5 shrink-0 rounded-full object-cover border border-border"
                      />
                    ) : (
                      <span
                        aria-hidden
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary"
                        data-testid="avatar-header-initials"
                      >
                        {identity.initials}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate font-medium" data-testid="text-header-account-name">
                      {identity.displayName}
                    </span>
                    <span className="hidden md:inline-flex items-center rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-primary">
                      {identity.roleSubtitle}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64" data-testid="menu-account-dropdown">
                  <DropdownMenuLabel className="p-3 font-normal">
                    <div className="flex items-start gap-2.5">
                      {identity.avatarUrl ? (
                        <img
                          src={identity.avatarUrl}
                          alt=""
                          className="h-9 w-9 shrink-0 rounded-full object-cover border border-border"
                        />
                      ) : (
                        <span
                          aria-hidden
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary"
                          data-testid="avatar-dropdown-initials"
                        >
                          {identity.initials}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <strong className="block break-words text-sm font-semibold leading-snug text-foreground" data-testid="text-dropdown-account-name">
                          {identity.displayName}
                        </strong>
                        <span className="block text-[11px] font-medium text-primary" data-testid="text-dropdown-role-subtitle">
                          {identity.roleSubtitle}
                        </span>
                        {identity.organizationName && (
                          <span className="mt-0.5 block truncate text-[11px] text-muted-foreground" data-testid="text-dropdown-org-name">
                            {identity.organizationName}
                          </span>
                        )}
                      </div>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {nav.slice(0, 6).map((item) => (
                    <DropdownMenuItem key={item.href} onSelect={() => navigate(item.href)} className="cursor-pointer">
                      <item.icon className="mr-2 h-4 w-4 text-muted-foreground" />
                      {item.label}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={logout} className="cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive" data-testid="menu-item-logout">
                    <LogOut className="mr-2 h-4 w-4" />{t('logOut')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <div className="flex shrink-0 items-center gap-1.5">
                <Link href="/login" className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2.5 text-xs font-semibold hover:bg-muted" data-testid="link-login">
                  <LogIn className="h-3.5 w-3.5 shrink-0" /><span>{t('signIn')}</span>
                </Link>
                <Link href="/signup" className="hidden sm:inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90" data-testid="link-signup">
                  {t('register')}
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Prominent Mobile Location Bar for Workers (< 640px) */}
        {ws === 'worker' && (
          <div className="border-t bg-muted/30 px-3 py-1.5 sm:hidden">
            <Link
              href={urlCity ? `/jobs?city=${encodeURIComponent(urlCity)}` : '/jobs'}
              className="flex items-center justify-between gap-2 text-xs font-medium text-foreground/90"
              data-testid="chip-current-location-mobile"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="truncate">{workerLocLabel}</span>
              </span>
              <span className="shrink-0 font-semibold text-primary">{t('changeLocation')}</span>
            </Link>
          </div>
        )}
      </header>

      <div className="mx-auto flex max-w-[1440px]">
        {/* Persistent Desktop Sidebar (Collapsible on Employer/Admin, clean Worker nav on desktop) */}
        <aside
          className={cn(
            'sticky top-14 hidden h-[calc(100dvh-3.5rem)] shrink-0 flex-col border-r transition-[width] duration-200 md:flex',
            dark ? 'bg-sidebar text-sidebar-foreground border-sidebar-border' : 'bg-card border-border',
            collapsed ? 'w-16' : 'w-60'
          )}
        >
          <div className="flex items-center justify-between px-4 pt-4 pb-2">
            {!collapsed && (
              <p className={cn('font-mono text-[10px] uppercase tracking-[0.18em]', dark ? 'text-sidebar-foreground/60' : 'text-muted-foreground')}>
                {ws === 'admin' ? 'Trust & Ops' : ws === 'employer' ? 'Recruiter Hub' : 'Delivery Portal'}
              </p>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className={cn('ml-auto rounded p-1 hover:bg-muted/20', dark ? 'text-sidebar-foreground/70' : 'text-muted-foreground')}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
          </div>

          <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 py-1" aria-label={`${ws} navigation`}>
            {nav.map((n) => {
              const active = isActive(n.href, loc);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  title={n.label}
                  data-testid={`nav-${n.href.replace(/\//g, '-') || 'home'}`}
                  className={cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    dark
                      ? active
                        ? 'bg-sidebar-primary text-sidebar-primary-foreground'
                        : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                      : active
                      ? 'bg-primary text-primary-foreground'
                      : 'text-foreground/80 hover:bg-muted'
                  )}
                >
                  <n.icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{n.label}</span>}
                  {!collapsed && n.href.includes('notifications') && unread > 0 && (
                    <span className="ml-auto rounded-full bg-destructive px-1.5 text-[10px] font-bold text-white">{unread}</span>
                  )}
                </Link>
              );
            })}
          </nav>

          {!collapsed && (
            <div className={cn('border-t p-4', dark ? 'border-sidebar-border' : 'border-border')}>
              {session && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={logout}
                  className={cn('mb-2 w-full justify-start gap-2 text-xs', dark ? 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-white' : 'text-muted-foreground hover:text-destructive')}
                  data-testid="button-sidebar-logout"
                >
                  <LogOut className="h-3.5 w-3.5" />{t('logOut')}
                </Button>
              )}
              <div className={cn('flex flex-wrap gap-x-3 gap-y-1 text-[11px]', dark ? 'text-sidebar-foreground/60' : 'text-muted-foreground')}>
                <Link href="/terms" className="hover:underline">{t('termsWord')}</Link>
                <Link href="/privacy" className="hover:underline">{t('privacyWord')}</Link>
                <Link href="/support" className="hover:underline">{t('supportWord')}</Link>
                <Link href="/help" className="hover:underline">{t('navHelp')}</Link>
              </div>
            </div>
          )}
        </aside>

        {/* Main Content Area */}
        <div className="min-w-0 flex-1">
          {ws === 'admin' && (
            <nav className="scrollbar-none flex gap-1 overflow-x-auto border-b bg-sidebar px-3 py-2 md:hidden" aria-label="Admin mobile navigation">
              {nav.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className={cn(
                    'shrink-0 rounded-md px-3 py-1.5 text-xs font-medium',
                    isActive(n.href, loc) ? 'bg-sidebar-primary text-sidebar-primary-foreground' : 'text-sidebar-foreground/80'
                  )}
                >
                  {n.label}
                </Link>
              ))}
            </nav>
          )}
          <main className={cn('px-3.5 py-5 sm:px-6 md:px-8 md:py-7', ws !== 'admin' && 'pb-24 md:pb-8')}>
            {children}
          </main>
        </div>
      </div>

      {/* Mobile Worker Bottom Navigation: Home | Find Jobs | Applications | Messages | Profile */}
      {ws === 'worker' && (
        <nav
          className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
          aria-label="Worker navigation"
        >
          {nav.slice(0, 5).map((n) => {
            const active = isActive(n.href, loc);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={cn(
                  'flex min-h-[56px] flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium',
                  active ? 'text-primary' : 'text-muted-foreground'
                )}
                data-testid={`tab-${(n.short ?? n.label).toLowerCase().replace(/\s/g, '-')}`}
              >
                <span className={cn('rounded-full px-3 py-0.5 transition-colors', active && 'bg-primary/12')}>
                  <n.icon className="h-5 w-5" />
                </span>
                <span className="truncate max-w-full px-0.5">{n.short ?? n.label}</span>
              </Link>
            );
          })}
        </nav>
      )}

      {/* Mobile Employer Bottom Navigation: Overview | Jobs | Applicants | Messages | More */}
      {ws === 'employer' && (
        <nav
          className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
          aria-label="Employer navigation"
        >
          {nav.slice(0, 4).map((n) => {
            const active = isActive(n.href, loc);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={cn(
                  'flex min-h-[56px] flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium',
                  active ? 'text-primary' : 'text-muted-foreground'
                )}
              >
                <span className={cn('rounded-full px-3 py-0.5', active && 'bg-primary/12')}>
                  <n.icon className="h-5 w-5" />
                </span>
                <span className="truncate">{n.short ?? n.label}</span>
              </Link>
            );
          })}
          <Sheet open={empMoreOpen} onOpenChange={setEmpMoreOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium text-muted-foreground"
                data-testid="button-employer-mobile-more"
              >
                <Menu className="h-5 w-5" />
                <span>More</span>
              </button>
            </SheetTrigger>
            <SheetContent side="bottom" className="rounded-t-2xl">
              <SheetHeader>
                <SheetTitle>Recruiter Workspace</SheetTitle>
              </SheetHeader>
              <div className="mt-4 grid grid-cols-2 gap-2 pb-4">
                {nav.slice(4).map((n) => (
                  <Link
                    key={n.href}
                    href={n.href}
                    onClick={() => setEmpMoreOpen(false)}
                    className="flex items-center gap-2.5 rounded-lg border bg-card p-3 text-sm font-medium hover:bg-muted"
                  >
                    <n.icon className="h-4 w-4 text-primary" />
                    <span>{n.label}</span>
                  </Link>
                ))}
              </div>
            </SheetContent>
          </Sheet>
        </nav>
      )}
    </div>
  );
}
