import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'hi';

const DICT = {
  en: {
    // Navigation
    navHome: 'Home',
    navFindJobs: 'Find Jobs',
    navApplications: 'Applications',
    navMessages: 'Messages',
    navProfile: 'Profile',
    navSaved: 'Saved Jobs',
    navNotifications: 'Notifications',
    navSettings: 'Settings',
    navHelp: 'Help & FAQ',
    empOverview: 'Overview',
    empJobs: 'My Jobs',
    empApplicants: 'Applicants',
    empCandidates: 'Find Candidates',
    empInterviews: 'Interviews',
    empMessages: 'Messages',
    empBilling: 'Billing',
    empTeam: 'Team',
    empCompany: 'Company Profile',
    postJob: 'Post a Job',
    signIn: 'Sign in',
    register: 'Register',
    logOut: 'Log out',

    // Landing & Auth
    heroHeadline: 'Find Delivery Jobs Near You',
    heroSubtitle: 'Discover delivery opportunities, apply for free and connect with verified logistics employers across India.',
    ctaFindJobs: 'Find Delivery Jobs',
    ctaHireWorkers: 'Hire Delivery Workers',
    authRoleTitle: 'What would you like to do?',
    authRoleWorker: 'I want a delivery job.',
    authRoleEmployer: 'I want to hire delivery workers.',
    continueGoogle: 'Continue with Google',
    freeBadge: '100% Free for Delivery Workers · Never pay any deposit',

    // Search & Cards
    searchPlaceholder: 'Search delivery job, area, pincode or company',
    allCities: 'All India Cities',
    allCategories: 'All Delivery Roles',
    filters: 'Filters',
    clearFilters: 'Clear all filters',
    applyNow: 'Apply Now',
    applied: 'Applied',
    saveJob: 'Save job',
    savedJob: 'Saved',
    safetyNotice: 'Safety Guarantee: Genuine FleetWala employers never ask for joining fees, deposits, or OTPs.',
    reportJob: 'Report Job',
    noJobsTitle: 'No matching delivery jobs yet',
    noJobsBody: 'Try expanding your radius, clearing filters, or switching to nearby localities.',

    // Statuses
    statusApplied: 'Applied',
    statusReviewing: 'Under Review',
    statusShortlisted: 'Shortlisted',
    statusInterview: 'Interview Scheduled',
    statusSelected: 'Selected',
    statusHired: 'Hired',
    statusJoined: 'Joined',
    statusRejected: 'Not Selected',
    statusWithdrawn: 'Withdrawn',

    // Interviews
    acceptInterview: 'Accept Interview',
    declineInterview: 'Decline',
    rescheduleInterview: 'Request Reschedule',
    upcomingInterviews: 'Upcoming Interviews',
  },
  hi: {
    navHome: 'होम',
    navFindJobs: 'नौकरियां खोजें',
    navApplications: 'आवेदन',
    navMessages: 'संदेश',
    navProfile: 'प्रोफ़ाइल',
    navSaved: 'सेव जॉब्स',
    navNotifications: 'सूचनाएं',
    navSettings: 'सेटिंग्स',
    navHelp: 'सहायता व FAQ',
    empOverview: 'डैशबोर्ड',
    empJobs: 'मेरी नौकरियां',
    empApplicants: 'आवेदक',
    empCandidates: 'उम्मीदवार खोजें',
    empInterviews: 'इंटरव्यू',
    empMessages: 'संदेश',
    empBilling: 'बिलिंग',
    empTeam: 'टीम',
    empCompany: 'कंपनी प्रोफ़ाइल',
    postJob: 'नौकरी पोस्ट करें',
    signIn: 'लॉग इन करें',
    register: 'रजिस्टर करें',
    logOut: 'लॉग आउट',

    heroHeadline: 'अपने नज़दीक डिलीवरी की नौकरी पाएं',
    heroSubtitle: 'पूरे भारत में डिलीवरी के अवसर खोजें, मुफ्त आवेदन करें और सत्यापित लॉजिस्टिक्स नियोक्ताओं से जुड़ें।',
    ctaFindJobs: 'डिलीवरी जॉब्स खोजें',
    ctaHireWorkers: 'डिलीवरी स्टाफ हायर करें',
    authRoleTitle: 'आप क्या करना चाहते हैं?',
    authRoleWorker: 'मुझे डिलीवरी की नौकरी चाहिए।',
    authRoleEmployer: 'मुझे डिलीवरी वर्कर हायर करने हैं।',
    continueGoogle: 'Google से जारी रखें',
    freeBadge: 'डिलीवरी वर्कर्स के लिए 100% मुफ्त · कोई जमा राशि न दें',

    searchPlaceholder: 'डिलीवरी जॉब, इलाका, पिनकोड या कंपनी खोजें',
    allCities: 'सभी भारतीय शहर',
    allCategories: 'सभी डिलीवरी रोल',
    filters: 'फ़िल्टर',
    clearFilters: 'सभी फ़िल्टर हटाएं',
    applyNow: 'आवेदन करें',
    applied: 'आवेदन किया',
    saveJob: 'सेव करें',
    savedJob: 'सेव है',
    safetyNotice: 'सुरक्षा गारंटी: असली नियोक्ता कभी जॉइनिंग फीस, डिपॉजिट या OTP नहीं मांगते।',
    reportJob: 'जॉब रिपोर्ट करें',
    noJobsTitle: 'अभी कोई मिलती डिलीवरी नौकरी नहीं मिली',
    noJobsBody: 'दूरी बढ़ाएं, फ़िल्टर साफ करें या आसपास के इलाके देखें।',

    statusApplied: 'आवेदन किया',
    statusReviewing: 'समीक्षा में',
    statusShortlisted: 'शॉर्टलिस्ट',
    statusInterview: 'इंटरव्यू तय',
    statusSelected: 'चयनित',
    statusHired: 'हायर्ड',
    statusJoined: 'जॉइन किया',
    statusRejected: 'चयन नहीं हुआ',
    statusWithdrawn: 'वापस लिया',

    acceptInterview: 'इंटरव्यू स्वीकार करें',
    declineInterview: 'अस्वीकार करें',
    rescheduleInterview: 'समय बदलने का अनुरोध',
    upcomingInterviews: 'आगामी इंटरव्यू',
  },
} as const;

export type I18nKey = keyof typeof DICT.en;

interface I18nContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: I18nKey) => string;
}

const STORAGE_LANG_KEY = 'fleetwala.lang.v2';

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  setLang: () => {},
  t: (k) => DICT.en[k],
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_LANG_KEY) : null;
      return saved === 'hi' ? 'hi' : 'en';
    } catch {
      return 'en';
    }
  });

  const setLang = (next: Lang) => {
    setLangState(next);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(STORAGE_LANG_KEY, next);
      }
    } catch {}
  };

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const t = (key: I18nKey): string => DICT[lang][key] ?? DICT.en[key];

  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
