import { type ReactNode, Suspense, lazy, useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Route, Switch, useLocation, Router as WouterRouter, Redirect } from 'wouter';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { CardSkeleton } from '@/components/common';
import NotFound from '@/pages/not-found';
import { Shell } from '@/components/shell';
import { I18nProvider } from '@/lib/i18n';
import { PilotProvider } from '@/lib/store';
import { AuthProvider, useAuth } from '@/lib/auth-context';
import { gate, releaseMisconfigured } from '@/lib/supabase';

import { ProtectedAdminRoute, ProtectedEmployerRoute, ProtectedWorkerRoute } from '@/components/route-guards';
import { FindJobs, JobDetail, SavedJobs, WorkerHome } from '@/pages/worker-jobs';
import { LiveSetup, PreproductionRestricted, Welcome, Legal } from '@/pages/public';

const Applications = lazy(() => import('@/pages/worker-more').then((m) => ({ default: m.Applications })));
const Interviews = lazy(() => import('@/pages/worker-more').then((m) => ({ default: m.Interviews })));
const Messages = lazy(() => import('@/pages/worker-more').then((m) => ({ default: m.Messages })));
const Notifications = lazy(() => import('@/pages/worker-more').then((m) => ({ default: m.Notifications })));
const Profile = lazy(() => import('@/pages/worker-more').then((m) => ({ default: m.Profile })));
const SettingsPage = lazy(() => import('@/pages/worker-more').then((m) => ({ default: m.SettingsPage })));
const Support = lazy(() => import('@/pages/worker-more').then((m) => ({ default: m.Support })));

const EmployerOverview = lazy(() => import('@/pages/employer').then((m) => ({ default: m.EmployerOverview })));
const EmployerJobs = lazy(() => import('@/pages/employer').then((m) => ({ default: m.EmployerJobs })));
const EmployerApplicants = lazy(() => import('@/pages/employer').then((m) => ({ default: m.EmployerApplicants })));
const EmployerCandidates = lazy(() => import('@/pages/employer').then((m) => ({ default: m.EmployerCandidates })));
const EmployerInterviews = lazy(() => import('@/pages/employer').then((m) => ({ default: m.EmployerInterviews })));
const EmployerNotifications = lazy(() => import('@/pages/employer').then((m) => ({ default: m.EmployerNotifications })));
const EmployerCompanyProfile = lazy(() => import('@/pages/employer').then((m) => ({ default: m.EmployerCompanyProfile })));
const EmployerBilling = lazy(() => import('@/pages/employer').then((m) => ({ default: m.EmployerBilling })));
const EmployerTeam = lazy(() => import('@/pages/employer').then((m) => ({ default: m.EmployerTeam })));
const EmployerMessages = lazy(() => import('@/pages/employer').then((m) => ({ default: m.EmployerMessages })));

const AdminOverview = lazy(() => import('@/pages/admin').then((m) => ({ default: m.AdminOverview })));
const AdminJobs = lazy(() => import('@/pages/admin').then((m) => ({ default: m.AdminJobs })));
const AdminEmployers = lazy(() => import('@/pages/admin').then((m) => ({ default: m.AdminEmployers })));
const AdminReports = lazy(() => import('@/pages/admin').then((m) => ({ default: m.AdminReports })));
const AdminAudit = lazy(() => import('@/pages/admin').then((m) => ({ default: m.AdminAudit })));
const AdminSupport = lazy(() => import('@/pages/admin').then((m) => ({ default: m.AdminSupport })));

const PrivacyPage = lazy(() => import('@/pages/legal').then((m) => ({ default: m.PrivacyPage })));
const TermsPage = lazy(() => import('@/pages/legal').then((m) => ({ default: m.TermsPage })));
const SupportPage = lazy(() => import('@/pages/legal').then((m) => ({ default: m.SupportPage })));
const HelpPage = lazy(() => import('@/pages/legal').then((m) => ({ default: m.HelpPage })));

const LoginPage = lazy(() => import('@/pages/auth/login').then((m) => ({ default: m.LoginPage })));
const SignupPage = lazy(() => import('@/pages/auth/signup').then((m) => ({ default: m.SignupPage })));
const VerifyEmailPage = lazy(() => import('@/pages/auth/verify-email').then((m) => ({ default: m.VerifyEmailPage })));
const VerifyMobilePage = lazy(() => import('@/pages/auth/verify-mobile').then((m) => ({ default: m.VerifyMobilePage })));
const ForgotPasswordPage = lazy(() => import('@/pages/auth/forgot-password').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('@/pages/auth/reset-password').then((m) => ({ default: m.ResetPasswordPage })));
const AuthCallbackPage = lazy(() => import('@/pages/auth/callback').then((m) => ({ default: m.AuthCallbackPage })));

const WorkerOnboardingPage = lazy(() => import('@/pages/onboarding/worker-onboarding').then((m) => ({ default: m.WorkerOnboardingPage })));
const EmployerOnboardingPage = lazy(() => import('@/pages/onboarding/employer-onboarding').then((m) => ({ default: m.EmployerOnboardingPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 30000,
    },
  },
});

function RouteFallback() {
  return (
    <div className="mx-auto max-w-5xl p-4 grid gap-4 md:grid-cols-2">
      <CardSkeleton />
      <CardSkeleton />
    </div>
  );
}

function isPublic(loc: string) {
  return (
    loc === '/welcome' ||
    loc === '/login' ||
    loc === '/signup' ||
    loc === '/verify-email' ||
    loc === '/verify-mobile' ||
    loc === '/forgot-password' ||
    loc === '/reset-password' ||
    loc === '/auth/callback' ||
    loc === '/onboarding/worker' ||
    loc === '/onboarding/employer' ||
    loc === '/privacy' ||
    loc === '/terms' ||
    loc === '/support' ||
    loc === '/contact' ||
    loc === '/help' ||
    loc === '/faq' ||
    loc.startsWith('/legal')
  );
}

function isIndexablePublicRoute(loc: string) {
  return (
    loc === '/' ||
    loc === '/welcome' ||
    loc === '/jobs' ||
    loc.startsWith('/jobs/') ||
    loc === '/privacy' ||
    loc === '/terms' ||
    loc === '/help' ||
    loc === '/support' ||
    loc === '/faq' ||
    loc.startsWith('/legal')
  );
}

function RootIndexRoute() {
  const { session, roleStatus } = useAuth();
  if (session && roleStatus.isAdmin) {
    return <Redirect to="/admin" />;
  }
  if (session && (roleStatus.isEmployer || roleStatus.employerOrg)) {
    return <Redirect to="/employer" />;
  }
  return <WorkerHome />;
}

function Router() {
  const [loc] = useLocation();
  const { ready: authReady, session, roleStatus, logout } = useAuth();
  useEffect(() => {
    const titles: Record<string, string> = {
      '/': 'Find delivery jobs', '/worker': 'Worker dashboard', '/jobs': 'Search delivery jobs',
      '/saved': 'Saved jobs', '/applications': 'My applications', '/interviews': 'Interviews',
      '/messages': 'Messages', '/notifications': 'Notifications', '/profile': 'My profile',
      '/settings': 'Privacy and settings', '/support': 'Help, grievance and safety',
      '/contact': 'Contact support', '/help': 'Help center', '/faq': 'Frequently asked questions',
      '/employer': 'Hiring overview', '/employer/jobs': 'Manage jobs',
      '/employer/applicants': 'Applicants', '/employer/candidates': 'Candidate discovery',
      '/employer/interviews': 'Employer interviews', '/employer/notifications': 'Employer notifications',
      '/employer/company': 'Company profile',
      '/employer/billing': 'Billing policy', '/employer/team': 'Employer team',
      '/employer/messages': 'Employer messages',
      '/admin': 'Trust overview', '/admin/jobs': 'Job moderation',
      '/admin/employers': 'Employer verification', '/admin/reports': 'Safety reports',
      '/admin/audit': 'Audit log', '/admin/support': 'Support queue',
      '/welcome': 'Delivery-only hiring platform', '/login': 'Sign in', '/signup': 'Create account',
      '/verify-email': 'Verify your email', '/verify-mobile': 'Verify your mobile number', '/forgot-password': 'Reset password',
      '/reset-password': 'Set new password', '/auth/callback': 'Signing in',
      '/onboarding/worker': 'Worker setup', '/onboarding/employer': 'Employer setup',
      '/terms': 'Terms of service', '/privacy': 'Privacy policy',
      '/legal/terms': 'Terms of service', '/legal/privacy': 'Privacy policy',
    };
    const title = `${titles[loc] ?? (loc.startsWith('/jobs/') ? 'Delivery job details' : 'Page not found')} · FleetWala`;
    document.title = title;
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', title);
    document.querySelector('meta[name="description"]')?.setAttribute(
      'content', `${titles[loc] ?? 'Delivery hiring'} on FleetWala — India's delivery-only hiring marketplace.`,
    );
    document.querySelector('meta[name="robots"]')?.setAttribute(
      'content', isIndexablePublicRoute(loc) ? 'index, follow' : 'noindex, nofollow',
    );
  }, [loc]);

  const isLegalOrSupport =
    loc === '/privacy' ||
    loc === '/terms' ||
    loc === '/support' ||
    loc === '/contact' ||
    loc === '/help' ||
    loc === '/faq' ||
    loc.startsWith('/legal');

  if (
    authReady &&
    session &&
    !roleStatus.isAdmin &&
    !roleStatus.preproductionAuthorized &&
    !isLegalOrSupport &&
    loc !== '/auth/callback'
  ) {
    return <PreproductionRestricted onSignOut={logout} />;
  }

  if (isPublic(loc)) {
    return (
      <RoutedErrorBoundary>
        <Suspense fallback={<RouteFallback />}>
          <Switch>
            <Route path="/welcome" component={Welcome} />
            <Route path="/login" component={LoginPage} />
            <Route path="/signup" component={SignupPage} />
            <Route path="/verify-email" component={VerifyEmailPage} />
            <Route path="/verify-mobile" component={VerifyMobilePage} />
            <Route path="/forgot-password" component={ForgotPasswordPage} />
            <Route path="/reset-password" component={ResetPasswordPage} />
            <Route path="/auth/callback" component={AuthCallbackPage} />
            <Route path="/onboarding/worker" component={WorkerOnboardingPage} />
            <Route path="/onboarding/employer" component={EmployerOnboardingPage} />
            <Route path="/privacy" component={PrivacyPage} />
            <Route path="/terms" component={TermsPage} />
            <Route path="/support" component={SupportPage} />
            <Route path="/contact" component={SupportPage} />
            <Route path="/help" component={HelpPage} />
            <Route path="/faq" component={HelpPage} />
            <Route path="/legal/:doc" component={Legal} />
            <Route component={NotFound} />
          </Switch>
        </Suspense>
      </RoutedErrorBoundary>
    );
  }

  if (gate.blocked || releaseMisconfigured) return <LiveSetup />;

  return (
    <Shell>
      <RoutedErrorBoundary>
        <Suspense fallback={<RouteFallback />}>
          <Switch>
            <Route path="/" component={RootIndexRoute} />
            <Route path="/worker">
              <ProtectedWorkerRoute><WorkerHome /></ProtectedWorkerRoute>
            </Route>
            <Route path="/jobs" component={FindJobs} />
            <Route path="/jobs/:id" component={JobDetail} />

            {/* Protected Worker Routes */}
            <Route path="/saved">
              <ProtectedWorkerRoute><SavedJobs /></ProtectedWorkerRoute>
            </Route>
            <Route path="/applications">
              <ProtectedWorkerRoute><Applications /></ProtectedWorkerRoute>
            </Route>
            <Route path="/interviews">
              <ProtectedWorkerRoute><Interviews /></ProtectedWorkerRoute>
            </Route>
            <Route path="/messages">
              <ProtectedWorkerRoute><Messages /></ProtectedWorkerRoute>
            </Route>
            <Route path="/notifications">
              <ProtectedWorkerRoute><Notifications /></ProtectedWorkerRoute>
            </Route>
            <Route path="/profile">
              <ProtectedWorkerRoute><Profile /></ProtectedWorkerRoute>
            </Route>
            <Route path="/settings">
              <ProtectedWorkerRoute><SettingsPage /></ProtectedWorkerRoute>
            </Route>

            {/* Protected Employer Routes */}
            <Route path="/employer">
              <ProtectedEmployerRoute><EmployerOverview /></ProtectedEmployerRoute>
            </Route>
            <Route path="/employer/jobs">
              <ProtectedEmployerRoute><EmployerJobs /></ProtectedEmployerRoute>
            </Route>
            <Route path="/employer/applicants">
              <ProtectedEmployerRoute><EmployerApplicants /></ProtectedEmployerRoute>
            </Route>
            <Route path="/employer/candidates">
              <ProtectedEmployerRoute><EmployerCandidates /></ProtectedEmployerRoute>
            </Route>
            <Route path="/employer/billing">
              <ProtectedEmployerRoute><EmployerBilling /></ProtectedEmployerRoute>
            </Route>
            <Route path="/employer/team">
              <ProtectedEmployerRoute><EmployerTeam /></ProtectedEmployerRoute>
            </Route>
            <Route path="/employer/messages">
              <ProtectedEmployerRoute><EmployerMessages /></ProtectedEmployerRoute>
            </Route>
            <Route path="/employer/interviews">
              <ProtectedEmployerRoute><EmployerInterviews /></ProtectedEmployerRoute>
            </Route>
            <Route path="/employer/notifications">
              <ProtectedEmployerRoute><EmployerNotifications /></ProtectedEmployerRoute>
            </Route>
            <Route path="/employer/company">
              <ProtectedEmployerRoute><EmployerCompanyProfile /></ProtectedEmployerRoute>
            </Route>

            {/* Protected Admin Routes */}
            <Route path="/admin">
              <ProtectedAdminRoute><AdminOverview /></ProtectedAdminRoute>
            </Route>
            <Route path="/admin/jobs">
              <ProtectedAdminRoute><AdminJobs /></ProtectedAdminRoute>
            </Route>
            <Route path="/admin/employers">
              <ProtectedAdminRoute><AdminEmployers /></ProtectedAdminRoute>
            </Route>
            <Route path="/admin/reports">
              <ProtectedAdminRoute><AdminReports /></ProtectedAdminRoute>
            </Route>
            <Route path="/admin/audit">
              <ProtectedAdminRoute><AdminAudit /></ProtectedAdminRoute>
            </Route>
            <Route path="/admin/support">
              <ProtectedAdminRoute><AdminSupport /></ProtectedAdminRoute>
            </Route>

            <Route component={NotFound} />
          </Switch>
        </Suspense>
      </RoutedErrorBoundary>
    </Shell>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <I18nProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <PilotProvider>
            <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
              <AuthProvider>
                <Router />
                <Toaster />
              </AuthProvider>
            </WouterRouter>
          </PilotProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </I18nProvider>
  );
}

export default App;
