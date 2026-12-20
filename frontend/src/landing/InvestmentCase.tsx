import { LoadingState } from '../components/ui/LoadingState';
import { disclosureClasses } from '../components/ui/disclosureClasses';
import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import { NodeIcon } from '../components/editor/nodeIcons';
import { chain, money, outcome, quantity, scenarios } from './caseData';
import { container, eyebrow, heading, lead, link, section, subheading } from './styles';
import { track } from './contact';

const CaseMap = lazy(() => import('./CaseMap'));
const views = { diagram: 'Diagrama', mercator: 'Mapa 2D', globe: 'Mapa 3D' } as const;
type View = keyof typeof views;
const choice = 'rounded-full px-3 py-2 text-sm max-sm:px-2 font-bold hover:bg-[#dfe9da] aria-pressed:bg-[#0f4429] aria-pressed:text-auth-action-text';

// Keep the diagram and scenario controls usable on devices without WebGL.
class MapBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <p role="status" className="p-6">No pudimos cargar el mapa. Elegí Diagrama para seguir explorando los nodos.</p>
      : this.props.children;
  }
}

export function InvestmentCase() {
  const [view, setView] = useState<View>('diagram');
  const [scenario, setScenario] = useState<typeof scenarios[number]>(scenarios[0]);
  const [selected, setSelected] = useState<string>(scenario.focus);
  const node = chain.find(item => item.id === selected)!;
  const choose = (next: typeof scenario) => {
    setScenario(next);
    setSelected(next.focus);
  };
  const capacity = (id: string) => id === 'WELL' ? scenario.well : id === 'PIPELINE' ? scenario.pipeline : null;
  return (
    <section className={section} id="caso">
      <div className={container}>
        <p className={eyebrow}>Caso de inversión · Cuenca Neuquina</p>
        <h2 className={heading}>Tenés USD 50.000 para invertir. ¿Dónde los colocarías?</h2>
        <p className={lead + ' scroll-mt-24'} id="contexto">En este caso ilustrativo, el pozo puede entregar 120 unidades por hora y el gasoducto admite 80. Probá ampliar el pozo o el gasoducto y compará el resultado.</p>

        <div className="mt-8 rounded-3xl border border-[#d8dfd4] bg-auth-panel shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-6">
            <h3 className={subheading}>Explorá la cadena de GNL</h3>
            <div className="flex flex-wrap rounded-3xl bg-[#f1f4ef] p-1" role="group" aria-label="Vista de la cadena">
              {(Object.keys(views) as View[]).map(key =>
                <button key={key} className={choice} aria-pressed={view === key} onClick={() => setView(key)}>{views[key]}</button>
              )}
            </div>
          </div>
          {view !== 'diagram' && <>
            <div className="relative isolate h-[380px] sm:h-[420px] overflow-hidden bg-[#f1f4ef] font-sans text-ink-800">
              <MapBoundary>
                <Suspense fallback={<LoadingState what="mapa" />}>
                  <CaseMap projection={view} selected={selected} onSelect={setSelected} />
                </Suspense>
              </MapBoundary>
            </div>
            <p className="px-5 py-3 text-sm text-[#505c55]">Ubicaciones ilustrativas. Seleccioná un marcador para conocer su función.</p>
          </>}
          {view === 'diagram' && <ol className="grid grid-cols-2 gap-x-5 gap-y-3 px-4 py-5 sm:grid-cols-3 sm:px-6 lg:grid-cols-6" aria-label="Flujo del gas">
            {chain.map((item, i) =>
              <li key={item.id} className="relative flex">
                <button aria-pressed={item.id === selected} aria-controls="node-detail" onClick={() => setSelected(item.id)}
                  className="flex w-full flex-col items-center justify-center gap-1 rounded-xl border border-[#becdbb] bg-[#f6f9f4] px-1 py-3 text-sm font-bold text-[#0f4429] transition-colors hover:bg-[#dfebd6] aria-pressed:bg-[#0f4429] aria-pressed:text-auth-action-text">
                  <NodeIcon type={item.type.nodeType} className="size-7" />
                  {item.name}
                  {capacity(item.id) && <span className="text-xs font-medium">{capacity(item.id)} u/h</span>}
                </button>
                {i < chain.length - 1 && <span aria-hidden="true" className="absolute top-1/2 left-full hidden w-5 -translate-y-1/2 text-center text-[#16794a] lg:block">→</span>}
              </li>
            )}
          </ol>}
          <p id="node-detail" aria-live="polite" className="px-5 pb-5 sm:px-6"><strong>{node.name}. </strong>{node.description} {capacity(node.id) && <>Capacidad de {capacity(node.id)} unidades por hora.</>}</p>
          <div className="rounded-b-3xl bg-[#edf3e8] p-5 sm:p-6">
            <div role="group" aria-label="Escenario de inversión" className="flex flex-wrap items-center gap-2">
              <strong className="mr-2 max-sm:w-full">Elegí un escenario</strong>
              {scenarios.map(item => <button key={item.label} className={choice + ' bg-auth-panel'} aria-pressed={item === scenario}
                onClick={() => choose(item)}>{item.label}</button>)}
            </div>
            <div aria-live="polite" aria-atomic="true">
              <dl className="my-5 grid gap-3 border-y border-[#0f4429]/15 py-5 sm:grid-cols-3 [&_dd]:text-2xl [&_dd]:font-bold [&_dd]:text-[#0f4429] [&_dt]:text-sm">
                <div><dt>Exportado en 2031 (unidades)</dt><dd>{quantity(scenario.volume)}</dd></div>
                <div><dt>VAN (USD)</dt><dd>{money(scenario.npv)}</dd></div>
                <div><dt>Inversión adicional (USD)</dt><dd>{quantity(scenario.investment)}</dd></div>
              </dl>
              <p>{outcome(scenario)}</p>
            </div>
          </div>
        </div>
        <a className={link + ' text-sm'} href="/landing/base-model.png" target="_blank" rel="noopener">Ver captura del modelo base ↗</a>
        <div className="mt-9 overflow-x-auto" tabIndex={0} role="region" aria-label="Comparación de los tres escenarios">
          <table className="w-full min-w-[534px] text-right text-sm tabular-nums sm:text-base [&_td]:p-2 [&_th]:p-2 [&_th:first-child]:text-left md:[&_td]:p-4 md:[&_th]:p-4">
            <caption className="pb-3 text-left font-bold">Resultados de la simulación · Año operativo 2031</caption>
            <thead className="bg-[#0f4429] text-auth-action-text"><tr>
              <th scope="col">Escenario</th><th scope="col">Inversión adicional (USD)</th><th scope="col">Volumen exportado (unidades)</th><th scope="col">VAN (USD)</th>
            </tr></thead>
            <tbody>{scenarios.map(item =>
              <tr key={item.label} aria-current={item === scenario} className="border-b border-[#dedfd5] aria-[current=true]:bg-[#e1edd8]">
                <th scope="row"><button onClick={() => choose(item)} className="text-left hover:opacity-80">{item.label}</button>
                  {item.investment > 0 && <small className="block font-normal">De {item.focus === 'WELL' ? '120 a 160' : '80 a 120'} unidades/h</small>}
                </th>
                <td>{quantity(item.investment)}</td><td>{quantity(item.volume)}</td><td>{money(item.npv)}</td>
              </tr>
            )}</tbody>
          </table>
        </div>
        <p className="my-6 max-w-[72ch] text-xl">Ampliar el pozo deja el mismo volumen en el buque. Ampliar el gasoducto permite exportar <strong>350.000 unidades más</strong> en el año y eleva el VAN en <strong>USD 175.454,55</strong> frente al caso base.</p>
        <details className="max-w-[80ch] space-y-3 [--color-ink-800:var(--color-auth-panel-ink)]">
          <summary className={disclosureClasses}>Ver supuestos de la comparación</summary>
          <p>Inversión base de USD 100.000 al cierre de 2030. Cada ampliación lleva el desembolso total a USD 150.000. El modelo evalúa un año operativo de 8.760 horas, con una tasa de descuento del 10 %, un precio de USD 1 por unidad exportada y un impuesto ilustrativo del 30 %. El volumen cuenta cargas despachadas por el buque, de 1.000 unidades cada una.</p>
          <p>Las unidades son propias del simulador. Los importes y capacidades corresponden a un ejercicio simplificado con supuestos constantes y sin gastos operativos. El VAN corresponde al escenario completo. La demo muestra resultados de simulaciones ya ejecutadas.</p>
        </details>
        <a className={link} href="#contacto" onClick={() => track('demo_cta_click', 'caso')}>Solicitar una demo con mi infraestructura →</a>
      </div>
    </section>
  );
}
