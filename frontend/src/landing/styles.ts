// Marketing typography and fixed light surfaces, scoped to the public entry.
export const container = 'mx-auto w-full max-w-[1240px] px-5 sm:px-10';
export const section = 'scroll-mt-[72px] py-16 md:py-24 lg:py-28';
export const split = container + ' grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20';
export const eyebrow = 'mb-4 text-xs font-bold uppercase tracking-[0.17em] text-[#16794a]';
export const heading = 'max-w-[30ch] text-balance text-[clamp(2rem,4.2vw,3.2rem)] leading-[1.05] font-bold tracking-tight';
export const subheading = 'mb-2 text-[1.4rem] font-bold leading-tight';
export const lead = 'mt-5 max-w-[65ch] text-[1.08rem] leading-relaxed text-[#505c55]';
export const link = 'mt-5 inline-block font-bold text-[#126840] underline-offset-4 hover:opacity-80';
export const pill = 'inline-flex items-center justify-center rounded-full px-6 py-3 font-bold transition-colors';
export const primary = pill + ' bg-[#16794a] text-auth-action-text hover:bg-[#105734]';

// Native disclosures still toggle immediately on browsers without ::details-content.
export const disclosureMotion =
  'motion-safe:[interpolate-size:allow-keywords] motion-safe:[&::details-content]:overflow-clip ' +
  'motion-safe:[&::details-content]:h-0 motion-safe:open:[&::details-content]:h-auto ' +
  'motion-safe:[&::details-content]:opacity-0 motion-safe:open:[&::details-content]:opacity-100 ' +
  'motion-safe:[&::details-content]:transition-[height,opacity,content-visibility] ' +
  'motion-safe:[&::details-content]:transition-discrete motion-safe:[&::details-content]:duration-300 ' +
  'motion-safe:[&::details-content]:ease-out';
