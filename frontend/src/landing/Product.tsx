import { useState } from 'react';
import { benefits, challenges, comparison, profiles, steps } from './content';
import { container, eyebrow, heading, lead, link, section, split, subheading } from './styles';
import { InvestmentCase } from './InvestmentCase';

const illustrations = [
  <div className="flex size-full items-center justify-center bg-[linear-gradient(#103c26bb,#103c26dd),url('/landing/context-lng.jpg')] bg-cover bg-center">
    {[0, 1, 2, 3].map(i => <span key={i} className="flex items-center not-first:before:h-0.5 not-first:before:w-10 not-first:before:bg-auth-panel"><i className="size-4 rounded-full border-2 border-auth-panel bg-[#a8d65e]" /></span>)}
  </div>,
  <div className="grid w-3/4 gap-1 text-left">Pozo · 120<i className="h-3 rounded-full bg-[#16794a]" />Gasoducto · 80<i className="h-3 w-2/3 rounded-full bg-[#ad5a33]" /></div>,
  <div className="flex size-full items-center justify-evenly bg-[#0f4429] text-auth-action-text">
    {['P10','P50','P90'].map(label => <span className="grid justify-items-center gap-3 before:size-3 before:rounded-full before:bg-[#a8d65e]" key={label}>{label}</span>)}
  </div>,
  <div className="flex flex-wrap justify-center gap-2 [&_span]:rounded-lg [&_span]:bg-auth-panel [&_span]:p-2"><span>VAN</span><span>TIR</span><span>Recupero</span></div>,
  <div className="grid w-3/4 gap-3 [&_i]:h-3 [&_i]:rounded-full"><i className="bg-[#16794a]" /><i className="w-2/3 bg-[#61945e]" /><i className="w-1/2 bg-[#91b178]" /></div>,
  <div className="flex items-center gap-3"><span className="rounded-lg bg-auth-panel p-2">Base</span><span>→</span><span className="border-l-2 border-[#16794a] pl-3 leading-8">Pozo<br />Gasoducto</span></div>,
];

function Profiles() {
  const [active, setActive] = useState(0);
  return (
    <section id="para-quien" className={section + " bg-[#0f4429] bg-[linear-gradient(100deg,#072b1edb,#072b1e99,#071c158a),url('/landing/audience-flng.jpeg')] bg-cover bg-position-[center_62%] text-auth-action-text"}>
      <div className={container}>
        <p className="mb-4 text-xs font-bold tracking-[0.17em] text-[#c6e48c] uppercase">Para quién es</p>
        <h2 className={heading}>Del análisis técnico a la decisión ejecutiva.</h2>
        <div role="tablist" aria-label="Perfiles de trabajo" className="mt-9 mb-5 flex flex-wrap gap-2">
          {profiles.map(({ id, tab }, i) => <button key={id} role="tab" id={'tab-' + id} aria-controls={'profile-' + id} aria-selected={active === i}
            tabIndex={active === i ? 0 : -1} onClick={() => setActive(i)}
            className="rounded-full border border-auth-panel/50 bg-[#082b1e]/80 px-4 py-2 text-sm font-bold motion-safe:transition-colors motion-safe:duration-200 aria-selected:bg-auth-panel aria-selected:text-[#0f4429]"
            onKeyDown={event => {
              const next = ({ ArrowRight: (i + 1) % profiles.length, ArrowLeft: (i + profiles.length - 1) % profiles.length,
                Home: 0, End: profiles.length - 1 } as Record<string, number>)[event.key];
              if (next === undefined) return;
              event.preventDefault();
              setActive(next);
              document.getElementById('tab-' + profiles[next].id)?.focus();
            }}>{tab}</button>)}
        </div>
        {/* Sharing a grid cell reserves the tallest panel at the current width, including wrapped text. */}
        <article id="profile" className="grid grid-cols-1 rounded-3xl bg-[#082b1e]/90 p-5 sm:p-9">
          {profiles.map((profile, i) => (
            <div key={profile.id} role="tabpanel" id={'profile-' + profile.id} aria-labelledby={'tab-' + profile.id}
              inert={active !== i} aria-hidden={active !== i} tabIndex={active === i ? 0 : -1}
              className={'col-start-1 row-start-1 grid min-w-0 content-center items-center gap-6 md:grid-cols-2 md:gap-12 ' +
                (active === i
                  ? 'motion-safe:transition-[opacity,translate] motion-safe:duration-300 motion-safe:ease-out'
                  : 'invisible opacity-0 motion-safe:translate-y-2')}>
              <div><h3 className={subheading}>{profile.title}</h3><p>{profile.text}</p></div>
              <div className="rounded-2xl bg-auth-panel/10 p-4">
                <h4 className="mb-3 font-bold text-[#c6e48c]">{profile.label}</h4>
                {profile.values.map(([key, value]) => <div key={key}>
                  <p className="flex flex-wrap justify-between gap-2 py-1">{key}<strong>{value}</strong></p>
                  {profile.id === 'tecnico' && <meter className="w-full" aria-label={key} max={120} value={Number(value)} />}
                </div>)}
              </div>
            </div>
          ))}
        </article>
        <a className="mt-6 inline-block font-bold hover:opacity-80" href="#caso">Volver al caso ilustrativo ↑</a>
      </div>
    </section>
  );
}

export function Product() {
  return <>
    <section id="problema" className={section + ' bg-[#f1ecde]'}>
      <div className={split}>
        <header>
          <p className={eyebrow}>El desafío</p>
          <h2 className={heading}>¿Y si invertir más no significa exportar más?</h2>
          <p className={lead}>Cuando el gasoducto ya trabaja al límite, aumentar la producción del pozo puede dejar el volumen exportado exactamente igual.</p>
          <a className={link} href="#caso">Probar una inversión de USD 50.000 ↓</a>
        </header>
        <div>{challenges.map(([title, text]) => <article key={title} className="border-t border-[#c8cbbd] py-5">
          <h3 className={subheading}>{title}</h3><p>{text}</p>
        </article>)}</div>
      </div>
    </section>
    <InvestmentCase />
    <section id="solucion" className={section + ' bg-[#f1ecde]'}>
      <div className={container}>
        <p id="capacidades" className={eyebrow + ' scroll-mt-24'}>Cómo funciona</p>
        <h2 className={heading}>De la cadena física a la decisión de inversión.</h2>
        <ol className="mt-10 grid gap-8 md:grid-cols-3">{steps.map(([title, text], i) =>
          <li key={title} className="border-t-2 border-[#16794a] pt-5">
            <h3 className={subheading}><span className="mr-2 text-[#16794a]">0{i + 1}</span>{title}</h3><p>{text}</p>
          </li>
        )}</ol>
      </div>
    </section>
    <section id="beneficios" className={section + ' ' + container}>
      <p className={eyebrow}>Valor agregado</p>
      <h2 className={heading}>¿Qué cambia cuando ves toda la cadena?</h2>
      <p className={lead}>Seguí el recorrido del gas y vinculá cada restricción operativa con su impacto en la inversión.</p>
      <div className="mt-10 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
        {benefits.map(([title, text], i) => <article key={title}>
          <div aria-hidden="true" className="mb-5 grid h-36 place-items-center overflow-hidden rounded-2xl bg-[#e4eddb] text-sm font-bold text-[#0f4429]">{illustrations[i]}</div>
          <h3 className={subheading}>{title}</h3><p>{text}</p>
        </article>)}
      </div>
      <dl className="mt-12 grid gap-6 border-t border-[#dedfd5] pt-8 sm:grid-cols-3">
        {[['Tipos de nodos','12'],['Escenarios por versión','Hasta 20'],['Escenarios en una comparación','Hasta 8']].map(([label, total]) =>
          <div key={label} className="flex flex-col-reverse justify-end"><dt>{label}</dt><dd className="text-4xl font-bold text-[#16794a]">{total}</dd></div>
        )}
      </dl>
    </section>
    <section id="proceso" className={section + ' bg-[#f1ecde]'}>
      <div className={split}>
        <header>
          <p className={eyebrow}>Proceso de trabajo</p>
          <h2 className={heading}>¿Qué pasa cuando cambia un supuesto?</h2>
          <p className={lead}>Si cambia la capacidad de un gasoducto, tu equipo puede revisar el efecto en los despachos y en el retorno del proyecto desde el mismo modelo.</p>
        </header>
        <table className="w-full table-fixed text-left text-sm sm:text-base [&_td]:border-b [&_td]:border-[#c8cbbd] [&_td]:p-3 [&_th]:p-3">
          <thead><tr><th scope="col">Con archivos separados</th><th scope="col" className="rounded-t-xl bg-[#0f4429] text-auth-action-text">Con EnerScope</th></tr></thead>
          <tbody>{comparison.map(([before, after]) => <tr key={before}><td>{before}</td><td className="bg-[#e2ead7] font-bold text-[#0f4429]">{after}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
    <Profiles />
  </>;
}
