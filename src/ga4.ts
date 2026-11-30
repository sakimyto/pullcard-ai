export const GA4_MEASUREMENT_ID = 'G-S4896C0F2J'
export const GA4_SCRIPT_URL = 'https://www.googletagmanager.com/gtag/js?id=G-S4896C0F2J'
export const GA4_CANONICAL_HOST = 'pullcard.sakimyto.com'

export type Ga4Environment = {
  hostname: string
  pathname: string
  dnt: boolean
  gpc: boolean
}

export function shouldLoadGa4(env: Ga4Environment): boolean {
  if (env.hostname !== GA4_CANONICAL_HOST) return false
  if (env.pathname !== '/') return false
  if (env.dnt || env.gpc) return false
  return true
}

export function sanitizeReferrer(rawReferrer: string): string {
  if (!rawReferrer) return ''
  try {
    const parsed = new URL(rawReferrer)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return ''
    return `${parsed.origin}/`
  } catch {
    return ''
  }
}

export const GA4_INLINE_SCRIPT = `(() => {
  try {
    var nav = navigator;
    if (location.hostname !== 'pullcard.sakimyto.com' || location.pathname !== '/' || nav.doNotTrack === '1' || nav.globalPrivacyControl === true) return;
    var ref = '';
    try {
      if (document.referrer) {
        var u = new URL(document.referrer);
        if (u.protocol === 'https:' || u.protocol === 'http:') ref = u.origin + '/';
      }
    } catch (e) {}
    window.dataLayer = window.dataLayer || [];
    function gtag(){window.dataLayer.push(arguments);}
    gtag('js', new Date());
    gtag('config', 'G-S4896C0F2J', {
      send_page_view: false,
      page_location: 'https://pullcard.sakimyto.com/',
      page_referrer: ref,
      allow_google_signals: false,
      allow_ad_personalization_signals: false
    });
    gtag('event', 'page_view', {
      page_path: '/',
      page_location: 'https://pullcard.sakimyto.com/',
      page_referrer: ref
    });
    if (!document.querySelector('script[src="https://www.googletagmanager.com/gtag/js?id=G-S4896C0F2J"]')) {
      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtag/js?id=G-S4896C0F2J';
      document.head.appendChild(s);
    }
  } catch (e) {}
})();`
