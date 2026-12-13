import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type SupportedLanguage = 'en' | 'si' | 'ta';

const STORAGE_KEY = 'drivora_lang';

const MESSAGES: Record<SupportedLanguage, Record<string, string>> = {
  en: {
    'nav.fleet': 'Fleet',
    'nav.concierge': 'Concierge',
    'nav.locations': 'Locations',
    'nav.trips': 'My Trips',
    'nav.partner': 'Partners',
    'nav.operations': 'Operations',
    'nav.signIn': 'Sign In',
    'nav.signOut': 'Sign Out',
    'nav.settings': 'Settings',
    'settings.title': 'Display & Interface Settings',
    'theme.system': 'System default',
    'theme.light': 'Light',
    'theme.dark': 'Dark',
    'hero.tagline': 'Your Journey. Your Way.',
    'fleet.title': 'Curated Sri Lanka Fleet',
    'concierge.title': 'Sri Lanka Route & Fleet Concierge',
    'preview.banner':
      'Local Preview Mode Active — Data resets on server restart. Production Neon PostgreSQL & Vercel Blob fail-closed safeguards remain enforced for deployment.',
    'common.loading': 'Loading...',
    'common.save': 'Save',
    'common.cancel': 'Cancel',
    'common.retry': 'Retry',
  },
  si: {
    'nav.fleet': 'රථවාහන',
    'nav.concierge': 'උපදේශක',
    'nav.locations': 'මධ්‍යස්ථාන',
    'nav.trips': 'මගේ ගමන්',
    'nav.partner': 'හවුල්කරුවන්',
    'nav.operations': 'මෙහෙයුම්',
    'nav.signIn': 'පිවිසෙන්න',
    'nav.signOut': 'පිටවන්න',
    'nav.settings': 'සැකසුම්',
    'settings.title': 'පෙනුම සහ අතුරුමුහුණත් සැකසුම්',
    'theme.system': 'පද්ධති පෙරනිමිය',
    'theme.light': 'ආලෝක ප්‍රකාරය',
    'theme.dark': 'අඳුරු ප්‍රකාරය',
    'hero.tagline': 'ඔබේ ගමන. ඔබේ ක්‍රමයට.',
    'fleet.title': 'ශ්‍රී ලංකා තෝරාගත් රථ පෙළ',
    'concierge.title': 'ශ්‍රී ලංකා මාර්ග සහ රථ උපදේශක',
    'preview.banner':
      'පෙරදසුන් ප්‍රකාරය (Local Preview) — සේවාදායකය නැවත ආරම්භ කිරීමේදී දත්ත යළි සැකසේ. නිෂ්පාදන ආරක්ෂණ ක්‍රමවේද එලෙසම පවතී.',
    'common.loading': 'පූරණය වේ...',
    'common.save': 'සුරකින්න',
    'common.cancel': 'අවලංගු කරන්න',
    'common.retry': 'නැවත උත්සාහ කරන්න',
  },
  ta: {
    'nav.fleet': 'வாகனங்கள்',
    'nav.concierge': 'வழிகாட்டி',
    'nav.locations': 'நிலையங்கள்',
    'nav.trips': 'என் பயணங்கள்',
    'nav.partner': 'கூட்டாளர்கள்',
    'nav.operations': 'நிர்வாகம்',
    'nav.signIn': 'உள்நுழை',
    'nav.signOut': 'வெளியேறு',
    'nav.settings': 'அமைப்புகள்',
    'settings.title': 'காட்சி மற்றும் இடைமுக அமைப்புகள்',
    'theme.system': 'கணினி இயல்புநிலை',
    'theme.light': 'ஒளி பயன்முறை',
    'theme.dark': 'இருள் பயன்முறை',
    'hero.tagline': 'உங்கள் பயணம். உங்கள் வழியில்.',
    'fleet.title': 'இலங்கை தேர்வு வாகனத் தொகுப்பு',
    'concierge.title': 'இலங்கை வழி & வாகன வழிகாட்டி',
    'preview.banner':
      'உள்ளூர் முன்னோட்ட நிலை (Local Preview) — சர்வர் மறுதொடக்கத்தில் தரவு மீட்டமைக்கப்படும். தயாரிப்பு பாதுகாப்பு விதிகள் மாற்றமின்றி உள்ளன.',
    'common.loading': 'ஏற்றப்படுகிறது...',
    'common.save': 'சேமி',
    'common.cancel': 'ரத்து செய்',
    'common.retry': 'மீண்டும் முயற்சி',
  },
};

interface I18nContextValue {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  t: (key: string, fallback?: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  language: 'en',
  setLanguage: () => {},
  t: (key, fallback) => fallback ?? MESSAGES.en[key] ?? key,
});

function readInitialLanguage(): SupportedLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'si' || saved === 'ta') return saved;
  } catch {
    // ignore storage restriction
  }
  return 'en';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<SupportedLanguage>(readInitialLanguage);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, language);
      document.documentElement.lang = language;
    } catch {
      // ignore
    }
  }, [language]);

  function setLanguage(lang: SupportedLanguage) {
    setLanguageState(lang);
  }

  function t(key: string, fallback?: string): string {
    return MESSAGES[language]?.[key] ?? MESSAGES.en[key] ?? fallback ?? key;
  }

  return (
    <I18nContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
