import { useEffect, useRef, useState } from 'react';
import { Product } from './Product';
import { Offer } from './Offer';
import { container, pill, primary } from './styles';
import { enableAnalytics, track } from './contact';

const navigation = [['caso','Producto'], ['beneficios','Valor agregado'], ['planes','Planes'], ['preguntas','Preguntas frecuentes']];

function Brand() {
  return <a href="#hero" className="flex items-center gap-3 text-xl font-bold" aria-label="EnerScope — inicio">
    <img className="size-11 rounded-full bg-[#fbf8f1] p-1.5" src="/landing/logo.png" alt="" />EnerScope
  </a>;
}

function Navigation() {
  const [open, setOpen] = useState(false);
  const [solid, setSolid] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const scroll = () => setSolid(window.scrollY > 24);
    const resize = () => { if (window.innerWidth >= 1024) setOpen(false); };
    scroll();
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('resize', resize);
    };
  }, []);
  return (
    <header className={'fixed inset-x-0 top-0 z-50 transition-colors ' + (solid || open ? 'bg-[#fbf8f1]/95 shadow-sm backdrop-blur' : 'text-auth-action-text')}
      onKeyDown={e => { if (e.key === 'Escape' && open) { setOpen(false); toggle.current?.focus(); } }}
      onClick={e => { if ((e.target as Element).closest('a')) setOpen(false); }}>
      <div className={container + ' flex h-[72px] items-center justify-between'}>
        <Brand />
        <button ref={toggle} className="size-11 text-2xl lg:hidden" aria-expanded={open} aria-controls="nav-links"
          aria-label={open ? 'Cerrar menú' : 'Abrir menú'} onClick={() => setOpen(!open)}>{open ? '×' : '☰'}</button>
        <nav id="nav-links" aria-label="Navegación principal"
          className={(open ? 'flex' : 'hidden') + ' items-center gap-5 text-sm font-bold max-lg:absolute max-lg:inset-x-0 max-lg:top-full max-lg:flex-col max-lg:bg-[#fbf8f1] max-lg:p-6 max-lg:shadow-lg max-lg:motion-safe:transition-[opacity,translate] max-lg:motion-safe:duration-200 max-lg:motion-safe:starting:-translate-y-2 max-lg:motion-safe:starting:opacity-0 lg:flex xl:gap-7'}>
          {navigation.map(([id, label]) => <a className="underline-offset-4 hover:opacity-80" key={id} href={'#' + id}>{label}</a>)}
          <a className="underline-offset-4 hover:opacity-80" href="/login">Ingresar</a>
          <a className={primary} href="#contacto" onClick={() => track('demo_cta_click', 'navegacion')}>Solicitar demo</a>
        </nav>
      </div>
    </header>
  );
}

export default function LandingPage() {
  useEffect(() => {
    enableAnalytics(import.meta.env.VITE_GA4_MEASUREMENT_ID?.trim() ?? '');
    // Hash links may arrive before the lazy entry has mounted.
    const target = document.getElementById(window.location.hash.slice(1));
    target?.scrollIntoView({ behavior: 'instant' });
    if (!target) return;
    const initialScroll = window.scrollY;
    let active = true;
    void document.fonts.ready.then(() => {
      if (active && window.scrollY === initialScroll) target.scrollIntoView({ behavior: 'instant' });
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!('IntersectionObserver' in window) || !Element.prototype.animate) return;
    const root = document.documentElement;
    root.classList.add('motion-safe:scroll-smooth');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    // Animate once on entry. Content remains visible without an observer or JS animation support.
    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        if (!reduced.matches && !target.matches(':focus-within')) {
          target.animate(
            [{ opacity: 0.15, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }],
            { duration: 460, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
          );
        }
      }
    });
    document.querySelectorAll('#contenido :is(h2, article, #solucion li, #nosotros li)').forEach(item => observer.observe(item));
    return () => {
      observer.disconnect();
      root.classList.remove('motion-safe:scroll-smooth');
    };
  }, []);

  return (
    <div className="bg-[#fbf8f1] font-['DM_Sans','Segoe_UI',sans-serif] leading-relaxed text-[#17211a] [color-scheme:light] [&_:is(h1,h2,h3,h4)]:font-['League_Spartan','Segoe_UI',sans-serif] [&_button]:cursor-pointer [&_summary]:cursor-pointer [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-2">
      <link rel="canonical" href="https://enerscope.org/" />
      <link rel="apple-touch-icon" href="/landing/favicon.png" />
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=League+Spartan:wght@500;600;700;800&display=swap" />
      <a className="sr-only focus:fixed focus:z-[60] focus:not-sr-only focus:bg-auth-panel focus:p-4" href="#contenido">Saltar al contenido</a>
      <Navigation />
      <main id="contenido">
        <section id="hero" className="relative isolate grid min-h-svh place-items-center bg-[#0f4429] px-5 pt-28 pb-16 text-center text-auth-action-text">
          <img src="/landing/hero-well.jpeg" alt="" fetchPriority="high" className="absolute inset-0 -z-20 size-full object-cover object-[42%_center]" />
          <div className="absolute inset-0 -z-10 bg-linear-to-b from-[#063120]/65 via-[#06281d]/55 to-[#071c15]/85" />
          <div className="flex flex-col items-center gap-6">
            {/* Compensate for the extra transparent space on the right of the PNG. */}
            <img src="/landing/logo-white.png" alt="EnerScope" width="1752" height="897" className="h-auto w-72 max-w-[90vw] translate-x-[2.6%] sm:w-96" />
            <h1 className="max-w-[21ch] text-[clamp(2.6rem,6.8vw,5.7rem)] leading-[1.01] font-bold tracking-tight text-balance">Descubrí dónde invertir para generar más valor.</h1>
            <p className="max-w-[55ch] text-[clamp(1.04rem,2vw,1.36rem)] text-pretty">Modelá la cadena de valor del GNL, anticipá cuellos de botella y compará la rentabilidad de tus inversiones antes de comprometer capital.</p>
            <div className="mt-2 flex gap-3 max-sm:w-full max-sm:flex-col">
              <a className={pill + ' bg-auth-panel text-[#0f4429] hover:bg-[#e1edd8]'} href="#caso" onClick={() => track('investment_case_click', 'portada')}>Explorar la plataforma</a>
              <a className={pill + ' border border-auth-panel/50 hover:bg-auth-panel/15'} href="#contacto" onClick={() => track('demo_cta_click', 'portada')}>Solicitar demo</a>
            </div>
          </div>
        </section>
        <Product />
        <Offer />
      </main>
      <footer className="bg-[#0a1d12] text-auth-action-text">
        <div className={container + ' flex flex-wrap items-center justify-between gap-7 border-t border-auth-panel/20 py-10 text-sm'}>
          <Brand />
          <nav aria-label="Navegación del pie" className="flex flex-wrap gap-5">
            {[...navigation, ['para-quien','Perfiles'], ['nosotros','Equipo'], ['contacto','Contacto']].map(([id, label]) =>
              <a key={id} href={'#' + id} className="hover:opacity-80">{label}</a>)}
          </nav>
          <p className="w-full text-auth-action-text/80">© {new Date().getFullYear()} EnerScope · Donde las inversiones encuentran su mejor escenario.</p>
        </div>
      </footer>
    </div>
  );
}
