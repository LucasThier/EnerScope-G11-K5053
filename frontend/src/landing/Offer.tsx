import { disclosureClasses } from '../components/ui/disclosureClasses';
import { controlField, controlTextArea } from '../components/ui/controlClasses';
import { textLinkClasses } from '../components/ui/linkClasses';
import { useState, type FormEvent } from 'react';
import { plans, questions, team } from './content';
import { draft, track } from './contact';
import { container, disclosureMotion, eyebrow, heading, lead, link, pill, primary, section, split, subheading } from './styles';

function HelpAndTeam() {
  return <>
    <section id="preguntas" className={section + ' bg-[#f1ecde]'}>
      <div className={split}>
        <header>
          <p className={eyebrow}>Ayuda</p>
          <h2 className={heading}>Preguntas frecuentes</h2>
          <p className={lead}>¿Querés consultar por tu proyecto?</p>
          <a className={link} href="#contacto">Hablar con el equipo →</a>
        </header>
        <div>{questions.map(([question, answer]) =>
          <details key={question} className={disclosureMotion + ' border-t border-[#c8cbbd] py-2 last:border-b [--color-ink-800:var(--color-auth-panel-ink)] [&_summary]:text-lg'}>
            <summary className={disclosureClasses}>{question}</summary>
            <p className="pt-3">{answer}</p>
          </details>
        )}</div>
      </div>
    </section>
    <section id="nosotros" className={section + ' ' + container}>
      <header className="mb-12 grid items-end gap-6 md:grid-cols-2">
        <div>
          <p className={eyebrow}>Quiénes somos</p>
          <h2 className={heading}>El equipo detrás de EnerScope</h2>
        </div>
        <p className="text-lg text-[#505c55]">Somos cinco estudiantes de Ingeniería en Sistemas de Información de la UTN Buenos Aires. Creamos EnerScope como proyecto final para ayudar a los equipos del sector energético a evaluar dónde invertir en la cadena de GNL.</p>
      </header>
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-9 text-center">
        {team.map(([image, name, role]) =>
          <li key={image} className="w-[calc(50%-8px)] sm:w-[calc(33.33%-11px)] lg:w-[calc(20%-13px)]">
            <div className="relative aspect-[13/17] overflow-hidden rounded-2xl bg-[#e4e8dc]">
              <img src={'/landing/team/' + image} alt="" loading="lazy" decoding="async"
                className={image.startsWith('theo-') ? 'absolute -top-[8.36%] -left-[30.92%] w-[151.5%] max-w-none'
                  : 'size-full object-cover ' + (image.startsWith('franco-') ? 'object-[center_0.8%]' : '')} />
            </div>
            <h3 className="mt-4 grid min-h-[2.5em] place-items-center text-balance text-lg leading-tight font-bold">{name}</h3>
            <p className="text-sm text-[#505c55]">{role}</p>
          </li>
        )}
      </ul>
    </section>
  </>;
}

const field = 'mt-1 w-full ' + controlField;

export function Offer() {
  const [plan, setPlan] = useState('');
  const [invalid, setInvalid] = useState('');
  const [prepared, setPrepared] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = draft(new FormData(event.currentTarget));
    if (result.invalid !== undefined) {
      setInvalid(result.invalid);
      event.currentTarget.querySelector<HTMLElement>('[name="' + result.invalid + '"]')?.focus();
      return;
    }
    track('demo_email_draft', 'contacto');
    setPrepared(true);
    window.location.href = result.url;
  }

  return <>
    <section className={section + ' ' + container} id="planes">
      <p className={eyebrow}>Comparación de planes</p>
      <h2 className={heading}>Elegí según cómo trabajás.</h2>
      <p className={lead}>Las tres modalidades contemplan el editor de cadena, mapas 2D y 3D, evaluación económica, simulaciones probabilísticas y exportación CSV.</p>
      <p className="mt-3 text-sm">Propuesta comercial orientativa. Consultá precios, cupos y condiciones de soporte antes de contratar.</p>
      <div className="mt-10 grid gap-5 lg:grid-cols-3">
        {plans.map(item =>
          <article key={item.name} className={'flex flex-col rounded-3xl border p-6 ' +
            (item.name === 'Profesional'
              ? 'border-[#0f4429] bg-[#0f4429] text-[#fbf8f1] shadow-lg [&_dl>div]:border-[#fbf8f1]/25'
              : 'border-[#dfdfd5] bg-auth-panel [&_p]:text-[#505c55] [&_dd]:text-[#0f4429] [&_dl>div]:border-[#dedfd5]')}>
            <h3 className={subheading}>{item.name}</h3>
            <p className="mb-5 lg:min-h-20">{item.description}</p>
            <dl className="mb-6 flex-1 text-sm">{item.features.map(([label, value]) =>
              <div key={label} className="flex justify-between gap-3 border-t py-3 lg:min-h-16">
                <dt>{label}</dt><dd className="text-right font-bold">{value}</dd>
              </div>
            )}</dl>
            <a href="#contacto" aria-label={item.cta + ' · ' + item.name}
              className={pill + (item.name === 'Profesional'
                ? ' bg-[#c6e48c] text-[#0a2f1c] hover:bg-[#fbf8f1]'
                : ' border border-[#16794a] text-[#126840] hover:bg-[#e1edd8]')}
              onClick={() => { setPlan(item.name); setPrepared(false); track('demo_cta_click', item.location); }}>{item.cta}</a>
          </article>
        )}
      </div>
    </section>
    <HelpAndTeam />
    <section className={section + ' bg-linear-to-b from-[#0f4429] to-[#0a1d12] text-auth-action-text'} id="contacto">
      <div className={split}>
        <header>
          <p className="mb-4 text-xs font-bold tracking-[0.17em] text-[#c6e48c] uppercase">Contacto</p>
          <h2 className={heading}>Conocé EnerScope en una demo.</h2>
          <p className="my-6 text-lg">Contanos qué proyecto querés evaluar y quiénes participan. Podemos mostrarte cómo armar el modelo y comparar tus alternativas.</p>
          <a className={textLinkClasses('inherit', true)} href="mailto:consultas@enerscope.org">consultas@enerscope.org</a>
        </header>
        <form id="contact-form" noValidate className="grid gap-4 [--color-ink-800:var(--color-auth-panel-ink)] [--color-surface:var(--color-auth-panel)]" onSubmit={submit}
          onInput={() => { setInvalid(''); setPrepared(false); }} aria-describedby="contact-help">
          <p id="contact-help">Al preparar el correo se abre tu aplicación de email. Enviá el mensaje desde allí para completar la consulta.</p>
          <label>Nombre<input className={field} id="name" name="name" autoComplete="name" required aria-invalid={invalid === 'name'} /></label>
          <label>Email<input className={field} id="email" name="email" type="email" autoComplete="email" required aria-invalid={invalid === 'email'} /></label>
          <label>Plan de interés<select id="plan" name="plan" className={field} value={plan} onChange={e => setPlan(e.target.value)}>
            <option value="">Quiero orientación</option>{plans.map(item => <option key={item.name}>{item.name}</option>)}
          </select></label>
          <label>Mensaje<textarea className={'mt-1 w-full ' + controlTextArea} id="message" name="message" required rows={4} aria-invalid={invalid === 'message'} /></label>
          <button type="submit" className={primary}>Preparar correo</button>
          <p role="status">{invalid ? 'Revisá el campo marcado antes de continuar.' : prepared && 'Enviá el mensaje desde tu aplicación de correo. Si no se abrió, escribí a consultas@enerscope.org.'}</p>
        </form>
      </div>
    </section>
  </>;
}
