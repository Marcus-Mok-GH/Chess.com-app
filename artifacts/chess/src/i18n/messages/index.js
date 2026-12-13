import enContent from './en/content';
import enUi from './en/ui';
import enOnboarding from './en/onboarding';
import zhCNContent from './zh-CN/content';
import zhCNUi from './zh-CN/ui';
import zhCNOnboarding from './zh-CN/onboarding';
import zhTWContent from './zh-TW/content';
import zhTWUi from './zh-TW/ui';
import zhTWOnboarding from './zh-TW/onboarding';
import msContent from './ms/content';
import msUi from './ms/ui';
import msOnboarding from './ms/onboarding';
import taContent from './ta/content';
import taUi from './ta/ui';
import taOnboarding from './ta/onboarding';
import hiContent from './hi/content';
import hiUi from './hi/ui';
import hiOnboarding from './hi/onboarding';

/**
 * One flat catalog per locale. Keys are the English source strings used in the
 * components (`t('Play')`), which keeps lookups greppable and means a missing
 * translation falls back to readable English instead of a placeholder key.
 *
 * `content.js` holds long-form copy (bot banter, lesson text); `ui.js` holds
 * interface strings; `onboarding.js` holds the first-visit tour. Adding a
 * locale means adding those three files and one entry here plus
 * `SUPPORTED_LOCALES` in `../locales.js`.
 */
export const CATALOGS = {
  en: { ...enContent, ...enUi, ...enOnboarding },
  'zh-CN': { ...zhCNContent, ...zhCNUi, ...zhCNOnboarding },
  'zh-TW': { ...zhTWContent, ...zhTWUi, ...zhTWOnboarding },
  ms: { ...msContent, ...msUi, ...msOnboarding },
  ta: { ...taContent, ...taUi, ...taOnboarding },
  hi: { ...hiContent, ...hiUi, ...hiOnboarding },
};

export default CATALOGS;
