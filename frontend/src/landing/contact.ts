type Action = 'demo_cta_click' | 'investment_case_click' | 'demo_email_draft';
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function enableAnalytics(id: string) {
  if (!/^G-[A-Z0-9]+$/.test(id) || window.gtag) return;
  window.dataLayer ??= [];
  // Keep the arguments object expected by the GA4 command queue.
  // eslint-disable-next-line prefer-rest-params
  window.gtag = function () { window.dataLayer!.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', id, { send_page_view: false });
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
  document.head.appendChild(script);
}

export function track(action: Action, location: string) {
  window.gtag?.('event', action, { cta_location: location });
}

export function draft(data: FormData) {
  const field = (key: string) => String(data.get(key) ?? '').trim();
  const name = field('name');
  const email = field('email');
  const plan = field('plan');
  const message = field('message');
  if (!name) return { invalid: 'name' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { invalid: 'email' };
  if (!message) return { invalid: 'message' };
  const body = 'Nombre: ' + name + '\nEmail: ' + email + (plan ? '\nPlan: ' + plan : '') + '\n\n' + message;
  return { url: 'mailto:consultas@enerscope.org?subject=' +
    encodeURIComponent('Solicitud de demo de EnerScope | Landing') + '&body=' + encodeURIComponent(body) };
}
