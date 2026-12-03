# Scenario comparison

The comparison puts the **results of two to eight scenarios side by side** — all of
**one project**, from the same version or from different ones — **compared with each other: no scenario is a
reference**. A *scenario* is the economic and simulation configuration that rests on a *version* (the physical base);
what is compared is scenarios, never versions. For every indicator it says who leads, who comes last and how far each
one is from the best, and it points out the differences that matter, in a
form a non-technical reader (a director) can take in at a glance. A scenario's
"result" is a saved, immutable `EconomicEvaluation`: by default its **latest simulation**,
and only while it is **up to date** (if the scenario changed since, it has to be
simulated again, which the screen lets you do in place), or **one chosen from its history**.

Package: `org.enerscope.comparison` (`controller`, `service`, `repository`,
`model`, `model/enums`, `dto`). Frontend: `pages/ComparisonsPage.tsx` (step 1),
`pages/ComparisonResultPage.tsx` (step 2), `components/comparison/*`.

## Rules

- **Scenarios of the project in the URL only.** The caller needs `VIEW_PROJECT` there
  (otherwise `403` for the whole request, before anything is looked up: never a partial result). Each item names a
  **scenario** (`{ "items": [{ "scenarioId": … }] }`); one that does not exist, is deleted, rests on an inactive version or
  belongs to any other project answers the same generic `404` "Scenario not found", and nothing is checked or revealed
  about another project. Then `400` for two to eight scenarios, none twice, and every one without a chosen simulation
  simulated and up to date.
  The old item `{ "versionId": … }` is **deprecated** and still accepted: it means that version's default scenario. The comparison is saved in,
  and listed under, that project; saving and deleting need `EDIT_PROJECT`. (Until E1 a
  comparison could mix projects; those saved runs are removed with
  [`sql/cross-project-comparisons.sql`](sql/cross-project-comparisons.sql), see
  [*Cleaning old cross-project comparisons*](#cleaning-old-cross-project-comparisons).)
- **By default, the latest simulation.** An item without `evaluationId` uses its scenario's own newest evaluation, so
  two scenarios of the same version have their own results.
- **Which must be up to date.** `ScenarioStatusService.isUpToDate` compares what the
  simulation froze — economic configuration, physical nodes and connections —
  with the scenario as it is now (JSON round trip, entities sorted by id; audit
  timestamps and diagram positions ignored, since they never reach the simulator;
  unpublished drafts do not count). A changed scenario is refused with
  `Scenario changed since its last simulation: <name>`; one never simulated with
  `Scenario has never been simulated: <name>`.
- **A chosen simulation** (`evaluationId`, one of that scenario's; otherwise `404` "Economic evaluation not found") is
  never refused for being old: when it no longer matches the scenario the result warns `STALE_EVALUATION` for it
  (*Simulación anterior a un cambio del escenario.*), and the saved comparison keeps that warning (`stale_when_saved`,
  V29). `DIFFERENT_ROUND_COUNT` warns when the compared simulations differ in rounds. Request and response examples:
  [backend README](../backend/README.md#scenario-comparison-api).
- **Statuses** (`GET /scenarios`, one entry per scenario, listed grouped by version): `UP_TO_DATE`, `OUTDATED`, `NEVER_SIMULATED`,
  `SIMULATING` (a job queued or running, with its progress), plus whether the
  scenario can be simulated now (`ready` + `readinessErrors`, from the scenario
  configuration's readiness check) and whether the caller may (`canSimulate`,
  the per-version rule that authorizes submitting a simulation, from `VersionAccessService`). A job that failed after the latest result is
  reported too.
- 2–8 scenarios, the same one only once. Eight is the size of the validated
  categorical palette that identifies scenarios on screen.
- A saved comparison keeps the simulations it was made with: reopening it shows
  them even if the scenarios changed later (it is a record of that run). Each item stores, besides its evaluation, the
  **scenario** and the **names of the version and of the scenario as they were when it was saved** (`version_name`,
  `scenario_name`, V28). Reopening reads each item through **its own evaluation** (`EconomicService.evaluationById`), and
  needs neither the scenario nor the version to be active: if either was **deleted** (deactivated) after saving, the item is
  flagged `deleted`, shown with its stored names and data, and the screen says so ("(eliminado)" and a notice). An
  item saved before scenarios existed (no scenario, no names) reads through its evaluation with the live version name.
  The display name of a scenario in the findings is its scenario name, or "version · scenario" when the compared names
  repeat (the default scenarios of different versions are all called "Escenario base").

## What is compared

Every scenario is measured against the others. The order they were picked in has no meaning: «Tu comparación», the default name and the request follow
the order of the boxes (version, then scenario); each scenario's colour lives in its slot and does not change.

| Category | Indicator | Definition | Better |
| --- | --- | --- | --- |
| Financial | `NPV` | Saved net present value | higher |
| Financial | `IRR` | Saved IRR, only when `CALCULATED` | higher |
| Financial | `ROI` | Net cash flow over the horizon / CAPEX | higher |
| Financial | `ROE` | Average annual result after tax / CAPEX | higher |
| Financial | `SIMPLE_PAYBACK`, `DISCOUNTED_PAYBACK` | Saved recovery period, only when `RECOVERED` | lower |
| Cost | `CAPEX` | Capitalizable expense entries (asset purchases) | lower |
| Cost | `OPEX` | Other cash expense entries (excludes depreciation and income tax) | lower |
| Cash flow | `REVENUE` | Cash income entries | higher |
| Cash flow | `TAXES` | Sum of period taxes | neutral |
| Cash flow | `NET_CASH_FLOW` | Sum of period cash flows (undiscounted) | higher |
| Physical | `PRODUCED_VOLUME` | Output of **source nodes** (no connection feeds them) | higher |
| Physical | `EXPORTED_VOLUME` | Exported quantity over all nodes | higher |
| Physical | `LOSSES` | Losses over all nodes | lower |
| Physical | `OPERATING_HOURS` | Operating hours over all nodes | neutral |
| Physical | `EVENTS` | Maintenance/failure events over all nodes | lower |

- Entries are counted with the **economic engine's consolidation rule** (entity
  inside the boundary, internal transfers excluded) and only inside the horizon.
- **ROE assumption:** the economic model has no debt financing, so all invested
  capital (CAPEX) is equity. If financing is ever modelled, ROE must divide by
  equity instead. No investment makes ROI/ROE unavailable (`NO_INVESTMENT`).
- Physical values are raw simulator units totalled over the horizon; production
  is measured at source nodes so a serial chain is not counted twice. Per-node
  flows are matched across scenarios by node `identityId`; there is also an
  annual series per scenario (cash flow, cumulative cash flow, produced and
  exported volume).
- **Probabilistic simulations** are measured round by round and every indicator
  is the mean over the rounds where it exists, with `availableRounds/totalRounds`
  and the distribution. A missing value is **never** replaced by zero.

## Ranking and relevant differences

For each indicator with a favorable direction, every available value gets a
**position** (`rank`: 1 is the best; equal values share it), its **distance to the
best** (`gapToBest`, ≥ 0, in the indicator's unit, plus `relativeGapToBest`) and a
**standing**: `BEST`, `MIDDLE`, `WORST`, `TIED` (all equal), `UNRANKED` (neutral
indicators such as taxes or hours, or no value) or `NOT_COMPARABLE` (amounts in
different currencies). Each row lists its best and worst scenarios; each scenario
says in how many indicators it is the best.

The scenarios differ **relevantly** on an indicator when the gap between the best
and the worst value reaches 1 percentage point for rates, 1 year for paybacks, or 5 %
of the best value for anything else (any gap when the best is zero); and always when
NPV is positive for some and not for others, or an indicator exists for some
scenarios only for a real reason (e.g. the investment is never recovered). Nodes
present in some scenarios only, or whose output differs ≥ 5 %, are relevant too.
The thresholds are fixed defaults (the API still accepts `relevanceThreshold` /
`rateThreshold`; the screen does not offer them).

`findings` lists those differences, most important first, as short Spanish
sentences that name scenarios, never a reference:

- `NPV_SIGN_SPLIT` — "VAN: «Austral base» y «Ampliación» generan valor y «Conservador» pierde valor (-418,03)."
- `AVAILABILITY_SPLIT` — "Payback simple: no se recupera dentro del horizonte en «Conservador» (los demás: entre 3,0 años y 4,0 años)."
- `LARGE_GAP` — "ROI: «Ampliación» es el mejor (100,06 %) y «Conservador» el peor (-14,16 %); 114,22 p.p. de diferencia." (neutral indicators: "Impuestos: va de … a …")
- `NODE_PARTIAL` / `NODE_FLOW_GAP` — "Nodo «Pozo Este»: solo está en «Ampliación»." / "Nodo «Pozo Sur»: la salida va de … a …"

`warnings` flag, naming every scenario, when they do not share the currency, start
year, horizon, WACC, simulation version or mode (deterministic vs probabilistic),
and which ones have incomplete data.

## Screens

**Comparison name (S14, front only).** «Tu comparación» has an optional «Nombre de la comparación» field (max 120, trimmed, placeholder = the default «A vs B» once two scenarios are chosen; shown only to members who can save). It goes in `ComparisonRequestDTO.name`; blank is not sent and the backend names the comparison after its scenarios. The result page titles itself with the saved name, and «Comparaciones anteriores» lists comparisons by it. The backend has no rename endpoint yet.

**Step 1 — choose** (`/projects/:projectId/comparisons`). A search over the project's scenarios (by scenario or version name), shown as tiles **ordered by version** (no visible group titles: each version is a `role="group"` named «Versión: …» for screen readers; each tile has the scenario name as title and «Versión: <name>» below, with no «escenario por defecto»; an `auto-fit` grid of columns of at least 13rem and at most four per row, so the boxes share the grid's whole width (no empty columns) and three scenarios share one row from 1280px (one scenario: at most 28rem), with equal heights per row and the same height chosen or not: an unchosen box with a history shows «Simulación a comparar» disabled (reading «Última», without reading the history) until it is chosen; the search field is at most 24rem wide and aligned with the boxes; the panel «Tu comparación» is 20rem wide and sticky from 1280px, and each chosen scenario is two lines — the name in semibold and «Versión: X» under it — that wrap and are never cut with «…») as tiles with the status of each scenario ("Simulación
al día", "Cambió desde la última simulación", "Sin simular", "Simulando… 4 de 10
rondas"). A tile can be simulated from there (10 rounds) when it needs it and the
user may; otherwise it says why (incomplete configuration with a link to complete
it, or no permission). There is no project selector: only the scenarios of the project in the URL are offered. The side
panel "Tu comparación" lists the choice with its colour, offers "Simular los N escenarios pendientes", and enables
**Comparar escenarios** only when every scenario is up to date. Statuses refresh
every 2.5 s while something is simulating. Below: **Comparaciones anteriores**
(open or delete earlier runs). Comparing saves the run (named after its scenarios)
and opens step 2. `?escenarios=project:scenario,…` preselects scenarios: ids of another project are ignored, an id in the **old
`project:version` format** becomes that version's default scenario, and an id that no longer exists is dropped; the screen says
what it did. The tile's "Completar configuración" opens that scenario's configuration.

Saving a run needs `EDIT_PROJECT` (read from `/access`, like the other project
screens). **Read-only members** (e.g. the Ejecutivo type) still compare: the result
opens at `/projects/:projectId/comparisons/sin-guardar` from the preview, without
being saved, and the earlier runs list hides "Eliminar" for them.

**Step 2 — result** (`/projects/:projectId/comparisons/:comparisonId`; phases 1a, 1b and 1c of the redesign,
see `docs/considerations.md`), from most to least important, getting denser as it goes down. The structure, order
and content follow proposal A of the redesign mockup; every style comes from the app's own components and tokens.

1. **Header**: the comparison's name as the `h1` (or «A vs B» when unsaved) with attribute chips (date or «Sin
   guardar», number of scenarios, versions, project). No sentence and no «Modificar la selección».
2. **One card per scenario** (up to four a row, all of one height): colour and shape, name, version (left out
   when the name already carries it, «V1 · Base»), simulation date, rounds and whether its simulation was up to date
   (when saved, for a saved comparison).
3. **Diferencias contra** (screen state, never saved): «El mejor de cada indicador» or one scenario, which then
   wears «Base»; every difference below is measured against it.
4. **Conclusión**: the scenario with the highest NPV, with a «Mejor por VAN» chip and its colour framing the whole
   card (1px border plus a 4px left bar inside the padding) and the NPV box's border (IRR and payback stay neutral), and
   three equal boxes: NPV and its margin over the second (both in the compact form of the figure, the difference in bold), IRR and payback with their position. A tie
   («Empate en el primer lugar por VAN») names no winner and its card stays neutral, but keeps the three boxes: the shared NPV
   («A, B y C generan el mismo valor»), and the IRR and payback shared by the tied scenarios («Igual en los N
   escenarios») or, when they differ, the best of them with who has it («B: el mejor de 3 escenarios»). Without a
   value, «No se puede calcular» («No se recupera en el horizonte» keeps its words). «No hay un ganador general».
5. **Valor que genera (VAN)**: every scenario by mean NPV with its position, «Mejor en N», its range (P10–P90,
   median, mean) on a shared scale with zero and its difference against the base; a table of values. Batch 1d: the
   subtitles that only said how to read a block (order and base here, and in «Líder por indicador», «Ventajas y
   desventajas» and «Rango de cada indicador») are in the «i» next to its title, with the relevance thresholds; the
   ones that explain a state or the chart stay (the payback band note, the «Sin dato» line, each tab's description in
   «Evolución año por año»).
6. **Líder por indicador**: one row per indicator (economic and operational groups, including the NPV P10 computed
   in the front) with the leader only when the difference is relevant. The indicators without a relevant difference have no
   row: each group ends with one line («Sin diferencia relevante: …», in the usual order). The columns are shared by every
   row from 768 px (the figures line up) and the content is at most 56 rem wide.
7. **Ventajas y desventajas**: one column per scenario with what it has a favor and en contra.
8. **Rango de cada indicador**: the other headline indicators, one range box each, with no line between one scenario's row and the next.
9. **Potenciales cuellos de botella** (just before the chain): per scenario, in the chain's order and with the same colour
    marker, «Al límite» (every node using 100 % of its capacity or more) and «Cerca del límite» (the 7 with the highest
    use from 95 % to under 100 %, highest first; none repeats the first group). Each node: name (two lines, full name in
    the tooltip), stage, use with one decimal and a 4px bar on a 0–100 % scale, and a chip with its state. «No aplica»,
    «Sin capacidad» and «Sin dato» nodes are in neither group; a scenario with none says «Ningún nodo llega al 95 % de su
    capacidad», and an old simulation «Sin dato: …». It is a hint, not a verdict (the «i» says so). Data: only what the
    result already carries (`NodeFlowDTO.capacityUse`, node type; the stage from `NODE_STAGES`).
10. **Dónde se limita la cadena de valor** (collapsed when the screen opens; the title is the button that shows it): one row per scenario and one column per stage (Producción, Recolección,
    Tratamiento, Transporte, Compresión, Licuefacción, Despacho, Buques; a fixed map from the node type in the front,
    `NODE_STAGES`). Each node is a box with the colour and icon of its group of the value chain (the editor's), its
    name (up to two lines, the full name in the tooltip) and one line of data: «Capacidad» (see below; one decimal,
    «44,5 %», with a 4px bar on a common 0–100 % scale). Its loss = losses / input of its `NodeFlowDTO` (both means of
    the rounds) is no longer a line of the box: it is in the box's tooltip («Pérdida: 8,0 % de lo que le entra»; «No aplica»
    without input for the types that never receive gas — the well, the only type no connection of the catalogue ends
    at — and «No hay dato» when a node that receives gas has input 0 or a flow is missing) and in its accessible name.
    «Mayor uso» marks the node with the largest use of capacity of each scenario (compared on the use as shown, one
    decimal; only nodes with a measured figure; none in a tie or when the top is 0) and gets the `ink-800` border; the
    line under the scenario's name says «Mayor uso de capacidad en X: N %.». **A scenario with no node with a measured
    use** (a simulation from before the figure) keeps the older box: «Pérdida» with its bar (on a scale of its own: the
    largest loss of the scenarios that show it), «Mayor pérdida» and «Pierde más en X: N % de lo que le entra.»; both
    formats can be on one screen. Nodes of a stage are stacked; a stage without
    nodes keeps a dashed cell, «No tiene compresión», so rows stay aligned. Cells never stretch to their row
    (`items-start`); every box and every empty stage of a scenario has one fixed minimum height per layout and per kind
    of scenario (with capacity: 104px under 768px, 92px from 768px and 136px from 1280px, where «Capacidad» and its
    value do not fit on one line in the column of eight and the value goes under the label; with the loss: 104 / 92 / 120px). A node present in some chains only (`NodeCell.present`, the `NODE_PARTIAL` finding) says «En 2 de 3
    escenarios» under the box (which ones in the tooltip) and never counts as zero; one in a single chain says nothing
    under the box (no «Solo en este escenario», removed 2026-12-03 as noise), only its tooltip names the scenario. From 1280px the stages are eight columns; below, each scenario
    lists its stages one under the other (two a row from 768px). Phase 2a: each box shows «Capacidad» =
    `NodeFlowDTO.capacityUse` (input / capacity, see below), «No aplica» for wells, terminals, carriers and
    consumptions, «Sin dato» for simulations saved before the field (one line under the scenario says to simulate
    again) and «Sin capacidad» when the capacity is 0; «Saturado» (`SATURATION_THRESHOLD`, 95 %) is a warn chip next
    to «Mayor uso» (a neutral chip), and the box takes the warn border and tint. The bar's fill is `brand-600`, and
    `warn-700` on a «Saturado» node (the tone of «Al límite»); never the grey of the `ink-100` track (until 2026-12-03 it
    was `ink-500`, which at 100 % read as an empty, disabled bar). How to read the block is in its
    «i». The box is the same size whatever it says (both chips always take their place, invisible when
    they do not apply; the figures sit beside or under their label by the width of the box only).

    **Capacity per node (`NodeFlowDTO.capacity`, `capacityUse`).** The simulator adds, hour by hour, the hourly
    capacity of the node over the hours it operates (maintenance and hours outside its calendar do not count) for the
    types with a real throughput limit — gathering network, treatment plant, compressing plant, pipeline, pipeline
    connection, ground and FLNG liquefaction (`SimBaseNode.capacityBound`) — and stores the yearly amount in
    `AnnualNodeMetrics.capacity` (null for every other type). The extractor sums it over the years of each round and
    takes the mean over the rounds; `capacityUse` = mean input / mean capacity, like the loss share (mean losses / mean
    input). The numerator is the **input**, not the output: a liquefaction plant's output is LNG (feed × MTPA yield) and
    the output of the other types is net of losses, while the input never exceeds the capacity in any hour (the
    treatment plant's intermediate storage aside, negligible over a year). `capacityUse` is null when either figure is
    missing or the capacity is 0. Snapshots saved before the field read it as null (no migration: snapshots are JSON
    text), so those simulations show «Sin dato» until they run again.
11. **Evolución año por año**: one chart with tabs — «Recupero de la inversión» (`cumulativeCashFlow`, the running
    sum of the yearly means), «Flujo de caja anual» (`cashFlow`), «Volumen producido» and «Volumen exportado» —
    with a hover/arrow-key crosshair, the legend, the name of each scenario at the end of its line (moved apart
    when they would overlap; only when the chart is at least 560px wide) and the table of values. Drawn at its real
    width, so its text is 12px. Without yearly data, a plain empty state.
12. **Más indicadores económicos**: ROI, ROE, discounted payback, OPEX, revenue and net cash flow in one table, one
    row per scenario.
13. **Reportes detallados**: four informative cards (all the indicators, flows per node, rounds and seeds, year by
    year; no chip, no hover, nothing to click) and a single «Ir a Reportes» link to the right of the block title, to
    this comparison in Reportes (`/projects/:projectId/reports/comparisons?comparacion=<id>`). An unsaved comparison
    links with `comparacion=sin-guardar` and carries its result in the navigation state; a reload loses it and the
    report says so. The former collapsed «Detalle completo» was removed: its taxes, operating hours and node flows are
    in the report, together with every indicator.

The backend's `findings` sentences are not shown any more: the conclusion, the VAN box, «Líder por indicador»,
«Ventajas y desventajas» and the chain say the same thing with the screen's own words («No se puede calcular»,
«No se recupera en el horizonte»). Every negative figure uses the minus sign `−` (U+2212).

Scenario colours are the `--color-series-1…8` tokens (palette A of the colour study in
the light theme: `#298e5c #2020b6 #1c879c #828217 #302277 #206bb6 #523d5c #774d22`; the dark values
are unchanged), used only by this screen and never for text. A scenario takes the **first free
slot** when it is chosen and keeps it until it is removed; the others do not move and the freed slot
is reused. The selection screen passes its slot map to the result in the navigation state (no
backend change); a result opened from a link or the history derives slots by the order of the
comparison. Colour follows the scenario, never its rank. In the charts and their legends each slot
also has its own stroke pattern and marker shape.

## API

All routes are under `/api/v1/projects/{projectId}/comparisons`, use the
`ApiResponse<T>` envelope and fall through to `anyRequest().authenticated()` in
`SecurityConfig`. Permissions are checked in the services.

| Method | Path | Permission | Behavior |
| --- | --- | --- | --- |
| `GET` | `/scenarios` | `VIEW_PROJECT` | The project's scenarios with their simulation status |
| `POST` | `/preview` | `VIEW_PROJECT` | Compare without saving |
| `POST` | `/` | `EDIT_PROJECT` | Compare, save the run (201) and return it |
| `GET` | `/` | `VIEW_PROJECT` | Saved runs: name, scenario names, date |
| `GET` | `/{comparisonId}` | `VIEW_PROJECT` | A saved run, recalculated from its own simulations |
| `DELETE` | `/{comparisonId}` | `EDIT_PROJECT` | Soft delete |

Simulating from the screen uses `POST /projects/{projectId}/scenarios/{scenarioId}/simulations`. Who may save, confirmed
against the code and `ScenarioComparisonHttpTest`: saving needs `EDIT_PROJECT`, so the **Ejecutivo** only previews, and the
**Simulador** (a project editor with a version SIMULATOR role) **can save** — it is not preview-only.

## Persistence (V25)

Only the **definition** of a run is stored; simulations are immutable, so the
result is recalculated on read and always matches.

```mermaid
erDiagram
    project ||--o{ scenario_comparison : "has"
    scenario_comparison ||--|{ scenario_comparison_item : "compares"
    version ||--o{ scenario : "has"
    scenario ||--o{ scenario_comparison_item : "compared as"
    version ||--o{ scenario_comparison_item : "rests on"
    economic_evaluation ||--o{ scenario_comparison_item : "result"

    scenario_comparison {
        UUID id PK
        boolean active
        timestamptz created_at
        timestamptz last_modified
        UUID project_id FK
        varchar name
        text description
        numeric relevance_threshold
        numeric rate_threshold
    }
    scenario_comparison_item {
        UUID id PK
        boolean active
        timestamptz created_at
        timestamptz last_modified
        UUID comparison_id FK
        UUID version_id FK
        UUID scenario_id FK
        UUID evaluation_id FK
        int position
        varchar version_name
        varchar scenario_name
    }
    scenario {
        UUID id PK
        boolean active
        UUID version_id FK
        varchar name
        boolean is_default
    }
```

Constraints: `UNIQUE (comparison_id, position)`, `UNIQUE (comparison_id,
evaluation_id)`, `position >= 0`, both thresholds `> 0`. `project_id` is the project
the run is saved in; since E1 every item's version must belong to it (older runs that crossed projects are removed with the reviewed script above).

### V28: names kept in the items

`scenario_comparison_item` gains `version_name VARCHAR(320)` and `scenario_name VARCHAR(120)` (V28, expand only), filled when a
comparison is saved and backfilled for existing items with the current names (only items still without a name are touched; the
final control fails the migration if any is left; repeatable). Items point at their `scenario` (V26) and, as before, at the
`economic_evaluation`. Deleting a scenario only deactivates it, and a deactivated version keeps its rows, so the foreign keys never break and
the comparison keeps opening. **Deleting a version** (`DELETE /version/{id}`) is a physical delete, but it is **refused with `409`** ("La versión tiene
simulaciones o comparaciones guardadas y no se puede eliminar.") when the version, or any version below it, has simulation jobs, saved evaluations or saved
comparison items: so a version that a saved comparison depends on is never lost. A version without any of that is deleted with its scenarios. Logical deletion
of versions (deactivating them instead) is a pending product decision — see `considerations.md`.

## Classes

```mermaid
classDiagram
    BaseEntity <|-- ScenarioComparison
    BaseEntity <|-- ScenarioComparisonItem
    ScenarioComparison "*" --> "1" Project
    ScenarioComparison "1" *-- "2..8" ScenarioComparisonItem : items
    ScenarioComparisonItem "*" --> "1" Version
    ScenarioComparisonItem "*" --> "1" Scenario
    ScenarioComparisonItem "*" --> "1" EconomicEvaluation

    ScenarioComparisonController --> ScenarioComparisonService
    ScenarioComparisonController --> ScenarioStatusService
    ScenarioComparisonService --> EconomicService : authorize + read evaluation
    ScenarioComparisonService --> ProjectRepository : project of each version
    ScenarioComparisonService --> ScenarioStatusService : is it up to date?
    ScenarioComparisonService --> ScenarioComparisonRepository
    ScenarioComparisonService --> EconomicRoundRepository : probabilistic rounds
    ScenarioComparisonService --> ScenarioMetricsExtractor
    ScenarioComparisonService --> ScenarioComparisonCalculator
    ScenarioStatusService --> EconomicService
    ScenarioStatusService --> ScenarioConfigurationService : readiness
    ScenarioStatusService --> EconomicInputCodec : freeze current inputs
    ScenarioStatusService --> EconomicJobRepository
    ScenarioMetricsExtractor --> EconomicStatisticsCalculator
    ScenarioMetricsExtractor ..> ScenarioSource : reads
    ScenarioMetricsExtractor ..> ScenarioMetrics : builds
    ScenarioComparisonCalculator ..> ScenarioMetrics : compares
    ScenarioComparisonCalculator ..> ComparisonResultDTO : builds
    ScenarioStatusService ..> ComparableScenarioDTO : builds

    class ScenarioComparisonService {
        preview(projectId, request) ComparisonResultDTO
        save(projectId, request) SavedComparisonDTO
        list(projectId) List~ComparisonSummaryDTO~
        get(projectId, id) SavedComparisonDTO
        delete(projectId, id)
    }
    class ScenarioStatusService {
        list(projectId) List~ComparableScenarioDTO~
        isUpToDate(version, snapshot) boolean
    }
    class ScenarioMetricsExtractor {
        extract(ScenarioSource) ScenarioMetrics
    }
    class ScenarioComparisonCalculator {
        compare(List~ScenarioMetrics~, relevance, rate) ComparisonResultDTO
    }
```

Enums: `ComparisonMetric`, `MetricCategory`, `MetricUnit`, `MetricPreference`,
`Standing`, `FindingType`, `ComparabilityWarning`, `EvaluationMode`,
`ScenarioStatus`. DTOs: `ComparisonRequestDTO` (+`Item(scenarioId, versionId)`, `versionId` deprecated),
`ComparisonResultDTO` (+`Scenario` with project, `MetricRow` with best/worst,
`MetricCell` with rank, gap to the best and standing,
`NodeRow`, `NodeCell`, `Series`, `SeriesPoint`, `Warning`, `Finding`),
`MetricValueDTO`, `NodeFlowDTO`, `ComparableScenarioDTO` (+`SimulationJob`),
`ComparisonSummaryDTO` (scenario names), `SavedComparisonDTO` (+`Item(scenarioId, versionId, evaluationId,
scenarioName, versionName, deleted)`). Existing class touched: `EconomicRoundRepository` gains
`findByJobIdOrderByRoundNumberAsc`.

## Cleaning old cross-project comparisons

Only needed on a database that already held comparisons saved before E1. The script is **not** a Flyway migration;
it is reviewed and run by hand with `psql -f docs/sql/cross-project-comparisons.sql "$DATABASE_URL"`:

1. **Measure first.** Part 1 only reads: how many comparisons cross projects and which projects they touch.
2. **Back up** the two tables before anything else (the `pg_dump --data-only -t scenario_comparison -t
   scenario_comparison_item …` line is at the top of the script).
3. Part 2 deletes inside a transaction that **ends in `ROLLBACK` by default**: it shows what would go and changes
   nothing. To delete for real, review the counts and replace `ROLLBACK` by `COMMIT` in **your own copy**, never in the
   file of the repository.

## Demo data

[`docs/examples/seed-local-demo.mjs`](examples/seed-local-demo.mjs) (it replaced `seed-comparison-demo.mjs` on
2026-11-22) loads, through the public API and only against a local backend, the project **Demo - Cuenca Neuquina**
whose root version "Demo - Base" has three scenarios: "Escenario base" and "Demo - Costos altos" (both configured
and, with `--simulate`, simulated with 10 rounds) and "Demo - Borrador" (a pending draft). With `--simulate` it also
saves the comparison **Demo - Base vs Costos altos**. A second project, **Demo - Cuenca Austral**, checks the
cross-project `404`.

```bash
ENERSCOPE_SEED_LOCAL=yes ENERSCOPE_ADMIN_PASSWORD= ENERSCOPE_DEMO_PASSWORD= node docs/examples/seed-local-demo.mjs --simulate
```

It is idempotent, refuses any non-local target, needs both passwords from the environment, and has a `--cleanup`
mode. Users, roles, contents and cleanup: [demo-data.md](demo-data.md).
