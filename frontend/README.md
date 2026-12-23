# EnerScope — Frontend

React + Vite + TypeScript client. Styling is **Tailwind CSS only** — the single
stylesheet is `src/index.css` (`@import "tailwindcss";` plus the brand design
tokens under `@theme`).

Ships the **authentication portal**: an `AuthProvider`/`useAuth` context
(login/register/logout/refresh + role state), reusable `LoginForm`/`RegisterForm`
components and role-gated routes. The single create-user form assigns the new
user to an organization via an **optional picker** (choose an existing org or
create one inline); with no org chosen it creates a platform account.

It also ships the **application shell**: a full-width top bar (brand, a trail
that starts with the active project switcher, user menu) above a sidebar that is fixed on wide screens and
an overlay on narrow ones. User-facing copy in the shell is in **Spanish**;
identifiers, file names and route paths stay in English.

And the product screens built on it: **Projects** (`/projects`), **Equipo del
proyecto** (members and per-version roles), **Versionado**, the value-chain map
(**Cadena de valor**, `/editor`), scenario configuration and simulation, and
the administration screens (users, organizations, CSV import).

- React 19 · Vite 7 · TypeScript
- Tailwind CSS v4 (via `@tailwindcss/vite`)
- React Router (route guards by auth + platform role)
- Axios API client with automatic token refresh

## Running the frontend

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173
```

Other scripts:

```bash
npm test         # node:test unit suite (tests/*.test.mjs), no extra dependency
npm run build    # type-check + production build into dist/
npm run preview  # preview the production build
npm run lint     # eslint
```

`npm test` runs on the built-in `node:test` runner (990 tests on
2026-12-03, all passing). The per-file catalog is in
[docs/testing.md](../docs/testing.md) → *Frontend unit tests*.

The dev server proxies `/api` to the backend at `http://localhost:8080`, so run
the backend alongside it (see [backend/README.md](../backend/README.md)).

## Environment variables

None are required for local development — the Vite proxy handles API routing.
See `.env.example`. Vite only exposes variables prefixed with `VITE_`.

## Production (Cloudflare Pages)

The app is hosted on Cloudflare Pages, connected to the GitHub repository, so
every push to `master` publishes a new build (and every other branch gets a
preview URL). In production, `functions/api/[[path]].js` — a Pages Function —
plays the role of the Vite dev proxy: it forwards every `/api/*` request to the
backend on AWS Lightsail. The client keeps calling relative `/api/v1/...` URLs,
so there is no API URL in the build and no CORS between browser and API.

The Pages project needs a single environment variable, `BACKEND_URL` — the
Lightsail container service's public URL (origin only). Project settings and
the backend side are in [docs/deploy.md](../docs/deploy.md).

## User guide

The user guide is one self-contained HTML file (styles, scripts and logo inline, no external requests) at
`public/guia/index.html`; Vite and Cloudflare Pages serve it as a static file at `/guia/index.html`, and the question
mark in the top bar opens it in a new tab. To update it, replace that file with the new version of the guide, without
editing it by hand, and run `npm run test:browser -- guide`.

## Folder structure

```
frontend/
├─ index.html
├─ vite.config.ts          Vite + React + Tailwind, /api dev proxy
├─ functions/api/[[path]].js  Cloudflare Pages Function: /api/* → backend (production proxy)
├─ tests/                  node:test unit suite (*.test.mjs), the navigation golden
│                          (permissionsNav.golden.json) and Playwright scripts (*-browser.mjs, browserHarness.mjs)
├─ src/
│  ├─ main.tsx             React entry point
│  ├─ App.tsx              Router, route guards, providers (AuthProvider at the root)
│  ├─ index.css            Tailwind import + brand design tokens (@theme)
│  ├─ assets/              Brand artwork (monogram and full logo, dark and inverse)
│  ├─ api/                 All HTTP: client.ts (axios + refresh), session.ts (tokens),
│  │                       auth, users, organizations, projects, versionAccess (/access and
│  │                       version roles), diagram, economics, scenarioConfiguration,
│  │                       errors.ts (ApiResponse message + Spanish translations of known errors)
│  ├─ permissions/         access.ts — the role checks (platform admin, project admin/editor,
│  │                       version capabilities) in one place
│  ├─ hooks/               Providers and hooks: AuthProvider/useAuth, ActiveProjectProvider/
│  │                       useActiveProject, MyOrganizationsProvider/useMyOrganizations,
│  │                       SidebarProvider/useSidebar, ThemeProvider, useNavigationTree,
│  │                       useProjectAccess (/access), useVersions, useCsvUserImport, …
│  ├─ routes/              ProtectedRoute, RoleRoute, ProjectRouteGuard, OrganizationMemberRoute,
│  │                       OrganizationOwnerRoute, DashboardRedirect
│  ├─ components/
│  │  ├─ ui/               Brand-styled primitives (Button, TextField, Card, Modal, Tabs, Alert, …)
│  │  ├─ layout/           AppLayout, TopBar, Sidebar, navItems, ProjectSwitcher, UserMenu
│  │  ├─ versionRoles/     Roles por versión: VersionRolesTab, VersionPicker, VersionRolesPanel,
│  │  │                    MyAccessCard, AssignVersionRoleForm
│  │  ├─ versions/         Version tree, new/delete/merge/conflict dialogs, ImportVersionCsvModal
│  │  ├─ projects/ members/ organizations/ users/ import/   Admin and team screens (import/ = CSV flow)
│  │  ├─ editor/           Cadena de valor: canvas, map, node forms, nodeCatalog (labels)
│  │  ├─ comparison/       Comparaciones: selection, result sections, DetailedReports (links to Reportes)
│  │  ├─ reports/          Reportes: SimulationReports, CashFlowReport, OperationsReport, ComparisonReport
│  │  └─ economics/ auth/ dashboard/ settings/
│  ├─ pages/               One component per route
│  ├─ utils/               Pure functions kept free of React and of the API client so they are
│  │                       unit-testable: activeProject, versionRoles, csvImport, csvImportBatches,
│  │                       workspaceRoutes, projectPermissions, membershipGuards, …
│  └─ types/               Types mirroring the backend DTOs (auth, project, versionAccess, …)
```

## The application shell

`AppLayout` renders a full-width `TopBar` above a `Sidebar` and the routed page,
inside the `MyOrganizationsProvider` and the sidebar provider.

- **Active project.** `ActiveProjectProvider` loads `GET /projects` and resolves
  the active project in this order: the `projectId` of `/projects/:projectId/*`,
  then the last selection (`lastProjectId` in LocalStorage), then the first
  project. A route id that is not in the caller's list resolves to **none** —
  never silently to another project. Read it with `useActiveProject()`; never
  fetch projects from a component. The pure rules are in
  `utils/activeProject.ts`.
- **`ProjectRouteGuard`** wraps every `/projects/:projectId/*` route (team,
  versions, scenario configuration, simulations, economics). If the id is not in
  the list (deleted, or someone else's) it redirects to the same module of the
  stored or first project, or to `/projects`; while the list loads it shows a
  loader. `/versions` (*Versionado*) is only an index: with an active project it
  redirects to `/projects/{active}/versions`, otherwise it lists the projects.
  Switching project in the top bar keeps the module and drops version and
  evaluation ids of the old one.
- **Sidebar.** Two modes, no preference (`hooks/sidebarMode.ts`, one media
  query, `FIXED_QUERY = (min-width: 80rem)`). At **80rem (1280px) and wider** it
  is always a fixed column: full height, the logo inside it, the top bar to its
  right, the content pushed; no hamburger, and `Ctrl`/`Cmd`+`B` does nothing.
  Below **80rem** it is a drawer under the top bar (56px, 64px from `lg`):
  the hamburger (*Abrir/Cerrar menú*) or `Ctrl`/`Cmd`+`B` opens it over a scrim,
  `Tab` is trapped, and `Escape`, a press outside, any navigation or crossing
  80rem closes it, returning focus to the hamburger. There is no pin; the old
  `sidebarPinned` LocalStorage key is removed once per load. Exactly one item is highlighted as current (`activeLeaf` in
  `navItems.tsx` picks the best match). The sections the caller cannot reach are
  hidden (`useNavigationTree`); entries without a `to` render locked on purpose
  (padlock, lighter weight, never dimmed — dimming made them unreadable).
  Platform admins also get an "Administración" group.
- **Organizations.** `MyOrganizationsProvider` fetches
  `GET /organizations?mine=true` (the caller's own memberships — platform admins
  included), `GET /organizations/owned` and, for a platform admin, the full list,
  once; `useMyOrganizations()` and `useOwnedOrganizations()` read from it. It
  decides who sees *Mis organizaciones*.

## Permissions and `/access`

- **Where the checks live.** `src/permissions/access.ts` holds the platform,
  project and version role checks; pages and hooks import from it instead of
  re-deriving them inline.
- **`/access` is the source of truth for versions.** `useProjectAccess(projectId)`
  calls `GET /projects/{id}/access` (through `api/versionAccess.ts`) and returns,
  per version, the caller's `source` (`PLATFORM_ADMIN`, `PROJECT_ADMIN`,
  `VERSION_ROLES`, `PROJECT_FALLBACK`), roles and `can*` flags. Whether someone
  may **manage the roles** of a version is decided by `canManageRoles` only — not
  by `canManage`: a version administrator who is not a project administrator
  can delete or merge the version but sees a notice instead of the assignment
  form. The backend enforces the same rule; the frontend only hides what would
  be refused.
- **Editor gates (`utils/editorPermissions.ts`).** `editorGates(access, versionId,
  failed, loading)` turns `/access` into what the editor may do: `canEdit` (create,
  move, rename, edit and delete **nodes**), `canEditConnections` (create and delete
  **connections**), `canCreateRoot`, `canBranchFrom(parentId)` and `readOnly`.
  **Deny by default:** no access data, a failed load or a load in flight give
  `false` everywhere. `EditorPage` also checks `canEdit` / `canEditConnections`
  **inside each handler** (`if (!canEdit) return;`), not only by hiding buttons, so
  a shortcut, a drag or a stale panel cannot reach the API. The role-based check
  `canEditProjectByRole` was **removed** (a test fails if it comes back): the
  backend flags are the only source.
- **`ProjectAccessProvider`** (mounted in `AppLayout`) keeps the
  `/projects/{id}/access` answer of the project being viewed so navigating between
  screens does not refetch it. It never fetches on its own: screens ask through
  `useGuardedProjectAccess(projectId)` (`ensure` loads unless the answer is
  cached, fresh or in flight; `retry` always refetches). Shared by **Editor,
  Versionado, Configuración del escenario, Escenarios and Economía**. The state
  machine is in `utils/projectAccessState.ts`.
  - **Where it invalidates:** at the API layer, not in the screens.
    `api/projects.ts`, `api/versionAccess.ts` and `api/organizations.ts` wrap the
    calls that change who can do what (roles, members, versions, deactivations)
    in `invalidatesAccess(...)`, which emits through `api/accessEvents.ts` once the
    request succeeds. The provider listens and drops the cache of that project
    (or of all when no id is given); mounted screens then refetch.
  - **Equipo del proyecto** does **not** use the cache: `ProjectTeamPage` has its
    own hook, `useProjectAccess(projectId, { withSummaries })`, which also loads
    version summaries and reloads after each change made on that screen.
  - **Limit:** invalidation only follows changes made **in this tab**. A change
    from another tab, another browser or another person is not seen until the
    cache is refetched (a retry, a project switch or a reload); the backend still
    refuses what the user may no longer do.
- **Characterization tests and the golden.** `tests/permissionsCharacterization.test.mjs`
  pins the sidebar for every combination of platform role, project role,
  organization membership, project present and loading against
  `tests/permissionsNav.golden.json`, and checks `src/permissions` against the
  inline checks it replaced. When the menu changes **on purpose**, regenerate the
  golden with:

  ```bash
  RECORD_PERMISSIONS_GOLDEN=1 npm test
  ```

  then read the diff of the JSON and commit it with the change. Never regenerate
  it to make an unexpected failure go away.

## Screens worth knowing

- **Equipo del proyecto** (`/projects/:projectId/team`) has two tabs, kept in the
  URL (`?tab=roles&version=…`): *Integrantes* (the project members; the project
  administrator adds, changes and removes them) and *Roles por versión*. The
  second shows **Mis accesos** (what the caller can do on each version), a
  version picker (searchable; *Solo las que administro* filters it) and, for the
  selected version, its members and the form that assigns a role (Administrador
  de versión, Editor of one vertical, Simulador). Only the project administrator
  and the platform administrator can assign or revoke roles.
- **Detalle de usuario** (`/admin/users`, `UserDetailModal`) offers the role
  change and the deactivation (or reactivation) from inside the detail, reusing
  `ChangeRoleModal` and `DeactivateUserDialog` — the same ones as the list. Which
  actions appear is decided by `userDetailActions` (`utils/userDetail.ts`). After
  an action the page bumps `refreshToken` so the detail is read again; a failed
  load or a failed reactivation shows the error inside the detail with
  *Reintentar*.
- **Versionado** (`/projects/:projectId/versions`). **Nueva versión** from an
  existing version is offered to anyone who can edit the project; the **first
  (root) version** of a project only to the project administrator. An editor on
  an empty project sees *Pedile al administrador del proyecto que cree la primera
  versión.* The parent choices of **Nueva versión** are limited to versions the
  caller can edit, and **Mergear** appears only when the caller can manage the
  parent (both read from `/projects/:id/access`). Deleting a version deletes the
  whole subtree and needs permission on every version in it.
  Who can create a root (`canCreateRootVersions`) also gets *Sin versión padre
  (versión vacía)* as the last parent choice, with *Empieza sin nodos ni escenarios
  heredados.* The suggestion does not change: the requested version, else the
  project's oldest root (`utils/newVersion.ts`). The tree shows the roots oldest
  first; every one of them (a version with no parent) is labelled *Base*.
  **Layout** (`components/versions/VersionTree`): one card per family (a root and
  its descendants), the children as nested lists with connector lines, and a green
  accent on the row of every base (a version with no parent). A row has the name and its labels (*Base*,
  conflicts) and a secondary line: *Creada {fecha}*, the number of
  nodes (`nodes` of the list answer) and, when there are any, of direct child
  versions. **No** scenario count (it would take one request per version) and
  **no** *Última modificación*: `lastModified` does not follow content changes
  (`docs/considerations.md`, tanda M). The actions are **Mergear {versión}**,
  **Importar CSV a {versión}** and **Eliminar {versión}**. Under `md` they go below
  the text, names wrap (never cut), and the indent shrinks with depth: 20px for
  the first two nested levels, 8px for the next three, none from the sixth (no
  connectors there; the lists stay nested). The delete dialog only says that the project runs out of versions when no version
  remains (`rootDeletionNote`).
- **Roles del proyecto** are labelled *Administrador del proyecto*, *Editor del
  proyecto* and *Ejecutivo* (`PROJECT_MEMBER_TYPE_LABELS`). An **Ejecutivo**
  (`EXECUTIVE`) only reads the whole project; `EXECUTIVE_LIMITS` (in
  `projectMemberTypeLabels.ts`) is the copy shown when adding one or confirming a
  role change, next to `EDITOR_LIMITS`. `assignableMembers` leaves Ejecutivos (and
  administrators and inactive accounts) out of the version-role form, because an
  Ejecutivo cannot hold version roles. The **Cadena de valor** editor stays
  **read-only** for them: `/access` grants no edit, so `editorGates` returns
  `readOnly`. In the projects table, members who cannot administer see **Ver
  equipo** instead of the manage button.
- **Inicio** (`/app`, "Tu espacio de trabajo") fits a 1280×720 screen without scrolling. From `lg` it is a 12-column grid
  (`gap-6`, `gap-5` on a viewport ≤ 760px tall): the recent project (hero, 8 columns) and the project counter (4); below,
  **Escenarios** (7) and, on the right (5), **Proyectos recientes** (up to 3) and **Accesos rápidos** (up to 4 chips, an
  icon and a title each; the description is the tooltip and the accessible name). Below `lg` the blocks stack in that order.
  **Escenarios** shows the recent project's scenarios from calls that already exist: `GET /projects/:p/access` (cached),
  `GET /projects/:p/versions`, and `GET /projects/:p/versions/:v/scenarios` for the **root version** (the oldest root the
  person can view; with none visible, the oldest visible version) — nothing was added to the backend. Up to 5 rows (4 on a
  viewport ≤ 760px tall): the default scenario first, then the most recently modified; each row has the name, the status chip
  (the same texts as the version lists, plus **Borrador** when `draftPending`), the relative date and one action — *Simular*
  (opens the existing simulation dialog) when it needs a run and the person may start it, *Ver* otherwise (a scenario whose
  configuration is not `ready` opens its configuration), nothing while it is simulating. Rows sit at the top at their natural height; the card has its own height (it does not stretch to the right
  column), at least about three rows. Under the rows, a **next-step footer** (`scenarioFooter`): no scenario → *Todavía no hay
  escenarios* + **Crear escenario**; one → *Agregá otro escenario para poder compararlos* + **Nuevo escenario** (both buttons
  only if `createBlockedReason` allows it, and they open the scenario list's own name dialog); two or three with something to
  simulate → *N escenarios por simular* + *Ver todos*; all up to date → the last saved comparison (`GET /projects/:p/comparisons`,
  when the person can read it); four or more rows → no footer. **Comparar** (header, `secondary` button variant) and the
  **Comparar escenarios** chip appear when the sidebar reaches Comparaciones; below 2 scenarios in the shown version Comparar
  carries the title *Se necesitan al menos 2 escenarios* (the comparison screen needs 2 in the whole project and never disables
  itself). Chips: administrators
  get *Nuevo proyecto, Comparar escenarios, Usuarios, Organizaciones*; everyone else *Nuevo proyecto, Comparar escenarios,
  Mis organizaciones, Mi perfil*, each only if the sidebar's rules offer it (`quickActionsFor`, built on `useNavigationTree`).
  The logic lives in `src/utils/homeScenarios.ts` (tests: `tests/homeScenarios.test.mjs`); the layout is checked by the
  manual `tests/homeLayout-browser.mjs`.
- **Escenarios** (flow: version → its scenarios → one scenario). A **version** is the physical base; a **scenario** is the
  economic and simulation configuration that rests on it. `Configuración de escenarios` (`/projects/:p/scenario-configurations`,
  sidebar entry **Escenarios**, layers icon) is one index (`ConfigurationPage`): a block per version ("N
  escenarios", no date; **Nuevo escenario** with a «+») with its scenarios as rows, each with its own date, the default one first; the whole row is the single link to
  the scenario's form, with *Configurar ›* (*Ver configuración ›* for who cannot edit) as its cue in `brand-800`, no
  underline and a decorative chevron; hover and the keyboard ring cover the whole row, «⋯» included. The form is titled
  *Configuración de escenario* and its *← Configuración de escenarios* comes back. Beside the link, who may edit the version gets a **⋯** menu (`ScenarioRowMenu`) with **Duplicar**,
  **Renombrar** and **Eliminar**: same dialogs and rules as the version's list (below), an unavailable item shows its
  reason, only that block reloads, and it works by keyboard (Enter/Space, arrows, Esc). Each version loads and fails on
  its own; a version without view access says so. *Nuevo escenario* is shown to who
  may edit that version (disabled with the reason at 20), uses the same name dialog as the version's list, stays on the
  index and refreshes that block. Its rules are in `utils/configurationIndex.ts` (tests: `tests/configurationIndex.test.mjs`;
  layout and menu: the manual `tests/configurationLayout-browser.mjs`).
  **Simulaciones** (`/projects/:p/simulations`, h1 *Simulación de escenarios*) first lists the **versions** ("Versión (base física)", with
  search). A version has its scenario list (`/projects/:p/versions/:v/scenarios` for configuration, no longer reached from
  the index; `/versions/:v/simulations` for simulation): name, status (*Al día / Desactualizado / Sin simular / Simulando…*, read from the API), last simulation,
  and **Nuevo escenario** (the name is always typed), **Duplicar** (asks a name; copies only the economic configuration),
  **Renombrar** and **Eliminar** (the confirmation says results and saved comparisons are kept). Buttons follow
  `/projects/:id/access` and deny by default (`utils/scenarioRules.ts`): create/duplicate/rename/edit need to edit the
  version, delete needs to administer it, simulate needs to simulate it, the read-only Ejecutivo only reads; a disabled
  button carries the reason. A scenario opens at `/versions/:v/scenarios/:s/configuration` (economic configuration;
  **"Operación" is not edited here**: a note and **Editar operación en la versión** lead to the version's node editor,
  `/editor?versionId=…`; an *Desactualizado* scenario shows "La base cambió: revisá este escenario.", and a recovered draft
  that carried node values shows "Este borrador traía cambios de operación; editalos en el nodo." with *Descartar
  borrador*) and `/versions/:v/scenarios/:s/history|results/:evaluationId?`. The old `/versions/:v/economics/...` routes
  redirect to the version's default scenario. «Descartar cambios» is the bordered secondary button and the «Resumen de la configuración» rows are 44px buttons with a state chip and icon (`chipClasses(tone, true)`). The form box's grid (from 1280px) is `9rem · minmax(0,5fr) · minmax(18rem,3fr)`: it fills the box and the summary reaches its right edge; the fields' columns follow the panel's width (`fieldGrid`, 13rem minimum, 46rem at most). The economic form's fields are the shared `TextField`/`SelectField` in the 44px `dense` density (`components/economics/denseFields.tsx`; no other screen uses it). The «Configuración de cadena de valor» box lists the version's node count per value-chain group (`groupNodeCounts`: group colour marker plus name and number, empty groups muted). In the economic form, each income, investment and cost (the three sections share `components/economics/CollapsibleBlock.tsx`) is a block inside one big `Card` (the fourth box, same accent, icon and title as the three above; what it holds is flat, with a soft border and no shadow) with one disclosure button (`aria-expanded`/`aria-controls`) that expands and collapses it (AJ-04): all start collapsed except a just-added one and those with an error or notice; the state is local (not stored) and is rebuilt when a save or discard settles; the «Modalidad» dropdown offers fixed amount, produced volume and exported volume only (distributed volume is billed from the separate «Por volumen distribuido» block); the collapsed row shows only the concept, the modality and the main value already in the form, plus the first error/notice with an alert icon. Collapsing keeps the values and the validation (`initialExpandedRules`, `ruleIssues` in `utils/economicDraft.ts`). All scenario calls are in `api/scenarios.ts`
  (`/projects/{p}/scenarios/{s}/...`); their errors are translated in `api/errors.ts`. The comparison screens are unchanged.
- **Simulation screens.** A scenario's *Historial* and *Resultados* are titled with the scenario's name, with
  *Versión: <name> · escenario por defecto* under it (the suffix only for the default one; no line if the version's name
  cannot be read) and no state line. *Ejecuciones de simulación* rows follow the *Escenarios* rows: rounds
  (`roundsLabel`, `utils/rounds.ts`), the seed's last six digits (whole in the tooltip and through **Copiar**), a
  progress bar with a visible track (`JobProgress`), and **Actualizar avance** / **Ocultar**-**Mostrar**. When the poll
  sees a queued or running run end (`onJobSettled`), *Evaluaciones guardadas* and the scenario are read again; the
  polling intervals are unchanged. Actions that open a screen use `components/ui/ActionLink` (*Ver resultados ›*).
- **Configuración del escenario**: *Guardar* follows the version-edit permission (`utils/scenarioRules.ts`); *Crear copia simple*
  creates a **new scenario** (typed name) with the simple equivalent of an advanced configuration; a failure leaves the
  empty scenario in the list and says so.
- A 403 for a user cached as platform administrator re-reads the user (at most
  once every 5 s, `api/authEvents.ts`); if the session cannot be renewed the app
  returns to the login, which says *Tu sesión venció*; unsaved edits are lost.
- **Cerrar sesión** with unsaved changes, in *Cadena de valor* or a scenario configuration, asks first
  (*Hay cambios sin guardar*), through the screen's leave guard (`guardLeave`).
- **Error messages** from the backend are translated in `api/errors.ts`, including
  those of branching, merging, per-vertical edits and lineage (*No tenés permiso
  para editar esta versión*, *No se pueden relacionar versiones de proyectos
  distintos*, *El diagrama tiene un ciclo…*). A message that is not in the table
  is shown as the backend sent it, in English.
- Access flags come from `GET /projects/:id/access`. The API field
  `canCreateVersions` was renamed `canCreateRootVersions` (true only for the
  project and platform administrators); the `ProjectAccess` type carries it, but
  no screen reads it — *Nueva versión* decides the root case from
  `canCreateRoot`, fed by the project-administrator check.
- **Cadena de valor** (`/editor`) is in Spanish: screen copy and every node,
  field, state and vertical label live in `components/editor/nodeCatalog.ts`
  (Pozo, Red de recolección, Planta de tratamiento, Gasoducto, Planta
  compresora, Planta de licuefacción en tierra, Unidad FLNG, Terminal portuaria,
  Buque metanero, Consumo interno/industrial; Extracción, Transporte,
  Licuefacción, Exportación). Stored values and API enums stay in English; add a
  Spanish label there whenever you add a node type or field. The catalog also
  holds the connection rules (`ALLOWED_CONNECTIONS`) and `buildNodePayload`.
  - **Conexión de gasoducto** is the node type `PIPELINE_CONECTION` (spelled
    that way in the API; vertical Transporte). Connection rule, confirmed by the
    team: it **only receives from a `PIPELINE`** and sends to the **same
    destinations as a `PIPELINE`** (`PIPELINE_TARGETS`). Its fields are
    *Capacidad de transferencia* and *Prioridad de salida*.
  - **Unidad FLNG** has two more fields, *Capacidad del buque* (`shipCapacity`)
    and *Consumo de gas* (`gasConsumption`).
  - `buildNodePayload` sends **`0`** for any numeric type field the form left
    empty, so every field of the type always travels in the payload.
  - **Known debt:** the catalog's `integer` flag is **not applied** anywhere —
    nothing reads it. A decimal typed in an integer field (e.g. *Capacidad del
    buque*) travels as a decimal, and how the backend treats it (reject,
    truncate or accept) has **not been verified**.
- **Importación de nodos por CSV en una versión** (`components/versions/ImportVersionCsvModal`,
  `hooks/useVersionCsvImport`, `utils/versionCsvImport.ts`, `projectsApi.importVersionNodesCsv`).
  *Versionado* → botón **Importar CSV** de cada fila de versión (ícono de subida), solo en las
  versiones donde `/access` da `canEdit` (deniega por defecto). Importa en una versión que **ya
  existe**: el backend (`POST /version/{id}/nodes/import`, multipart, campo `file`, hasta 10 MB y
  10.000 filas) **solo agrega** nodos nuevos, no actualiza ni reemplaza los existentes, y una fila
  `SCENARIO` reemplaza la configuración económica del escenario por defecto de la versión. El modal lee
  la lista de escenarios al abrirse (`scenariosApi.list`) y muestra su nombre real; si no lo tiene, dice
  «el escenario por defecto de esta versión». Es todo o nada: si falla
  algo, no se importa nada. Flujo del modal:
  1. Elegir el archivo. El cliente lo lee con las mismas reglas del backend (comillas, BOM, CRLF,
     líneas vacías; el encabezado es la línea 1) y muestra qué trae (nodos, conexiones, economía)
     o los problemas que el backend rechazaría seguro, con su número de línea. Detecta, entre otros,
     una `identity` repetida en el archivo o que no es un UUID. **Que una `identity` ya exista en la
     versión solo lo sabe el backend** (`400`).
  2. Permisos del archivo contra `/access` de esa versión: las verticales de sus nodos
     (`editableVerticals`), las conexiones (`canEditConnections`) y la economía
     (`canEditEconomicConfiguration`). Si falta algo, se explica y no se puede importar.
  3. Sin recuadro de avisos ni casilla para tildar: con el archivo limpio y los permisos, el botón
     importa (la introducción ya dice que se agrega y adónde va la economía).
  4. Al pulsar **Importar**, el modal vuelve a leer el diagrama de la versión (`diagramApi.get`) y
     compara las filas `NODE` con sus nodos visibles (los `REMOVED` no cuentan) por nombre y tipo,
     sin distinguir mayúsculas ni espacios de más (`utils/nodeMatch.ts`). Si alguno ya está, si el
     archivo trae `SCENARIO` y la versión ya tiene nodos (sus perfiles económicos del escenario por
     defecto se pierden), o si no se pudo leer la versión, pide confirmación: **Cancelar** (con el foco) o
     **Importar igual**. Sin nada de eso, envía directo. El envío normal **no** lleva
     `allowDuplicates`; *Importar igual* lo manda en `true` solo si el aviso era de repetidos (o no se
     pudo leer la versión). Si el servidor responde `409` `DUPLICATE_NODES_IN_VERSION` (otra persona
     importó mientras tanto, o se reintenta una importación cancelada que sí terminó), se abre el mismo
     paso con sus datos (`getDuplicateNodesConflict` en `api/errors.ts`, nunca un error genérico) y
     *Importar igual* reenvía con `allowDuplicates=true`.
  5. Importar, con **Cancelar importación** mientras se envía. Cancelar, perder la conexión, el
     tiempo de espera o un `5xx` (por ejemplo el `504` de un proxy) **no prueban que no se importó**:
     el modal lee la versión enseguida y después cada 3 s durante 60 s (`waitForImport`), comparando
     con la lectura hecha justo antes de enviar. Si aparecen los nodos del archivo (la versión tiene
     al menos tantos nodos más como filas `NODE` y todas las filas coinciden por nombre y tipo),
     muestra el resultado habitual aclarando que terminó después de la espera. Si no, queda en
     **Resultado incierto** con el aviso de que reimportar duplica y solo **Comprobar de nuevo**
     (una lectura más) y **Cerrar**: el botón de importar desaparece y para volver a importar hay que
     cerrar y reabrir el modal. Sin lectura previa de la versión lee una sola vez. También refresca la
     lista de versiones detrás.
  6. Resultado con la cantidad de nodos, las advertencias del servidor, el aviso corto de revisar la
     economía antes de simular y los botones **Ver en el editor** y **Ver escenarios**.
  Se sube **un solo archivo** (nodos y, opcionalmente, conexiones y economía). El selector es
  `components/ui/FilePicker`: el input nativo queda oculto solo a la vista (conserva foco, etiqueta,
  Enter y Espacio) y los textos son propios, en español. Tres plantillas alternativas: la principal,
  `plantilla-nodos-y-conexiones.csv` (sin economía), y los ejemplos secundarios `plantilla-nodos.csv`
  y `plantilla-nodos-con-economia.csv` (este deshabilitado sin `canEditEconomicConfiguration`). Las
  conexiones de ejemplo (`TREATMENT_PLANT → PIPELINE`) cumplen `canConnect`. Van **sin columna
  `identity`** para que un ejemplo no choque. Las plantillas no se combinan en una misma versión e
  importar el mismo archivo dos veces duplica (las dos plantillas con conexiones traen los mismos dos
  nodos); si la versión ya tiene esos nodos, el paso **Importar igual** lo avisa. La ayuda sobre `type` e `identity` está en un
  desplegable cerrado; aclara que `identity` es opcional y, si viene, no puede existir ya en la
  versión ni repetirse en el archivo. Con un archivo listo para confirmar, las plantillas y la ayuda
  se ocultan (así la ventana entra en 1280×720) y el botón dice qué se importa («Importar 2 nodos y
  1 conexión»). Los errores
  del backend (en inglés, uno por vez) se traducen en `api/errors.ts` por expresión regular
  (`translateCsvImportMessage`, `describeCsvImportError`): «Línea N: …» con el motivo; lo que no se
  reconoce se muestra con un texto genérico y el original como detalle. Las tres plantillas se
  verifican contra el importador real en `VersionNodeCsvImportTemplatesTest` (copias en
  `backend/src/test/resources/csv-templates/`: regenerarlas si cambian las plantillas; un test del
  frontend falla si no son idénticas byte a byte).
- **Escenario que no se puede simular** (Comparaciones, `components/comparison/ScenarioTile` y
  `utils/readiness.ts`): los motivos del backend (`readinessErrors`) se muestran traducidos. Si son
  del diagrama (conexión no válida, buque metanero sin terminal, ciclo) el enlace es *Revisar el
  diagrama* (editor de la versión); si falta configuración, *Completar configuración*; si el
  escenario no se pudo verificar, no hay enlace. No hay estados nuevos: `ScenarioStatusChip` no cambia.
- **Importación de usuarios por CSV** (`components/import`, `hooks/useCsvUserImport`,
  `utils/csvImport*.ts`). Opened with **Agregar integrantes** on an organization
  (*Administración → Organizaciones*) or from the organization's team screen.
  The file takes up to **500 rows and 1 MB**, with the columns `mail`,
  `firstName`, `lastName` and optionally `role` and `jobTitle` (alias `puesto`);
  the template can be downloaded. The valid rows are sent in **sequential batches
  of 50**, each its own request, with a progress bar and a *Cancelar* button.
  Things to keep in mind:
  - Failures show the **real line of the file** the user uploaded, not the line
    inside a batch.
  - **A cut can leave partial writes.** After a network error or a `5xx` the
    client cannot know whether that batch was written; it reports the rows that
    may exist and the rows never sent. Cancelling aborts the request in
    flight.
  - The **credentials** (`mail,password`) of what was created exist only in the
    response: after a cut or a cancel they can still be downloaded, and closing
    the dialog without downloading them asks for confirmation.
  - The backend refuses a file of more than 500 rows (`400`) and one above 1 MB
    (`413`), so both limits are enforced on both sides. A `413` shows *El archivo
    supera el tamaño máximo de 1 MB.* (the server answers it before checking
    permissions).

## Conventions

- **Styling:** Tailwind utility classes only. Do not add `.css` files or
  inline styles. Reuse the brand design tokens (`bg-brand-*`, `text-ink-*`)
  defined under `@theme` in `index.css`; extend the theme there if a new token
  is genuinely needed. The ramps are anchored on the logo's colours
  (`brand-500 #4CAF50`, `brand-900 #1B5E20`, `ink-800 #232B33`) — never
  hard-code a hex in a component.
- **Where colour goes.** The page is `ink-50`; cards, the top bar, the menus
  and the form controls are white. That one step of separation, plus
  a `shadow-sm`, is what makes a card read as a sheet — never tint the card.
  Brand green is an *accent, never a surface*: primary buttons, links, and the
  active navigation item, and nothing else. Every other surface, border, icon
  and text colour comes from the ink ramp. Analysts sit in this tool for hours;
  green earns attention because it is rare. **One exception: the sidebar** is a
  deep forest-green rail (`bg-sidebar`: `#114636` in the light theme, a deeper
  `#0e2f26` in the dark one, 1.33:1 above the dark page), styled only from its
  own `sidebar-*` tokens — white labels (10.75:1 light, 14.45:1 dark), section
  titles at 85% white, a pill for the current row (light `#D6F5C3` with
  `#1B5E20` text, 6.64:1; dark `#2D6A53` with white text, 6.37:1), a white focus
  ring. Never reuse those tokens elsewhere, and never point `nav-*` at them:
  the top bar and its popovers use `nav-*`. `tests/sidebarTheme.test.mjs` holds
  every pair to AA in both themes.
- **Cadena de valor: layout («Lienzo», option C of the mock-up).** The page is
  built like *Inicio*: the top bar carries no title, and a 72px header
  (`EDITOR_HEADER_HEIGHT`) over the canvas column holds the page's h1, a
  `PageHeader` at *Inicio*'s place (24px from the left, 32px under the bar),
  visible at every width. That column is the page's `<main>`, named by the h1
  (`aria-labelledby`); the node panel is beside it, as tall as the editor. The
  canvas fills the rest; there is no control row and no fixed palette. The
  project is picked only in the top bar's `ProjectSwitcher`. From `md` the
  version card starts under the h1, 24px in. Over the canvas
  float, in `ToolCard`s (`components/editor/CanvasTools.tsx`), each in the slot
  `CANVAS_CONTROL_SLOTS` (`canvasLayout.ts`) gives it and marked `data-slot`:
  **top left** the version select and its **+** (`NewVersionModal`, only with
  permission to create a version); **top middle** *Vista* (*Diagrama*/*Mapa*);
  **top right** the **«?»** help (`CanvasHelp.tsx`, 40px, `aria-expanded`; a
  popover that Escape closes, giving the focus back, as does a click outside;
  its text, in `canvasHelpText.ts`, only lists what the person may do);
  **bottom left** the zoom; **bottom middle** **Agregar nodo** (only for who may
  edit; on the map *Proyección* 2D/3D sits to its left); **bottom right**
  *Minimapa* (diagram) or *Referencias* (map). From
  600px of canvas the top row is a three-column grid (`TOOL_ROW_GRID`): the
  middle is centred while the sides leave room and pushed aside, never
  overlapped, when they do not (the docked panel at 1280×720 and 1024×768).
  **Under 600px** (`TOOL_ROW_STACK_BELOW`; a container query on the canvas's
  width, not the window's) it takes two lines, the version over *Diagrama/Mapa*
  and the «?», and *Minimapa* shows only its icon (still named). The rows are
  click-through except for their cards. Alerts and hints float under the top
  row, clear of the open help; the reveal and new nodes keep clear of both rows
  (`topClearance(width)`: 72px, or 138px under two lines;
  `CANVAS_BOTTOM_CLEARANCE`, 72px), and the fit keeps 4px less
  (`FIT_CLEARANCE_TRIM`), still clear of the cards. The zoom controls look like
  a tool card, with 32px buttons.
  An empty diagram shows a short message in the canvas that points who may
  edit to *Agregar nodo*.
  **Agregar nodo** (`NodeTypeMenu.tsx`) is a menu button (`aria-haspopup`,
  `aria-expanded`): Enter, space or a click open, above it, the 12 node types
  grouped along the value chain (`NODE_TYPE_GROUPS` in `nodeCatalog.ts`; one
  `group` per stretch, named by its heading), each with its icon and full name,
  32px rows, scrolling inside if the canvas is short (`addMenuMaxHeight`: never
  past the top row). Arrows (wrapping), Home and End walk it; Escape closes it
  and returns the focus to the button; Tab or a click outside close it.
  Choosing a type opens the create form in the docked panel on that type, with
  the focus on its first field; the node goes to the middle of the visible
  canvas, clear of other nodes (`newNodeArea` + `placeNewNode`), when the form
  is sent. **Agregar nodo** stays in the bottom row while the form is open
  (choosing again starts a new form); the only **Cancelar** is the form's. A
  **double click** on empty canvas opens the same form for a node at that point,
  with the focus on *Tipo*. There is no drag and drop.
  **Node form** (`NodeFormPanel.tsx`): a fixed header (type icon, title, on edit
  the type as subtitle, and a *Cerrar* ✕), the fields, which scroll, and a fixed
  footer (*Cancelar*, *Crear nodo* / *Guardar nodo*). Order: *Tipo* (create
  only), *Nombre*, *Estado*, *Operación y mantenimiento*, *Parámetros de <tipo>*,
  *Curva de declinación* (wells). Controls are 40px
  (`density="compact"` on `TextField`/`SelectField`; other screens keep 48px).
  Labels are complete and keep their units; a field of the type whose label
  does not fit half the panel has `wide` in `nodeCatalog.ts` — set it on a new
  long label (`canvasLayout-browser.mjs` checks the well form only).
  Required fields use `requiredMark`: the asterisk sits outside the `<label>`,
  so the accessible name is the label alone. Enter in a field sends the form;
  Escape inside the panel closes it, asking first if something was typed.
  Changing the type keeps what was typed; only the chosen type's fields are
  sent. No section folds: the useful life is required, so it is in view.
  The economics note links *Escenarios* to the active project's
  `/scenario-configurations`.
  **Required** (asterisk; empty blocks the save with *Completá este campo.*):
  *Nombre*, *Vida útil (meses)* for every type, the well's curve and the fields
  marked `required` in `nodeCatalog.ts`: well collection capacity; gathering
  network transport capacity; treatment capacity; pipeline flow capacity;
  pipeline-connection transfer capacity; compression capacity; ground and FLNG
  processing capacity, MTPA ratio and intermediate storage (FLNG also ship
  capacity); seaport intermediate storage and ship capacity; carrier ship
  capacity; the four seasonal consumptions and the industrial consumption. An
  explicit 0 is accepted in them. Every other number is optional and, because the
  backend has no «no value» for it, **empty is saved as 0**; the form says so under
  the parameters.
  **Validation** (`nodeFormRules.ts`) covers only rules the code already
  defines: *Nombre* up to 320 characters (`BaseNode.name`); useful life whole and
  above 0 (with 0 the node never operates); capacities, storage, lengths, losses
  and consumptions 0 or more; *Consumo de gas* and *Pérdidas del proceso* 0–100 and
  their sum at most 100; length × loss per km or per metre at most 100, in single
  precision (all as in `SimulationParameters`); *Duración del mantenimiento
  (horas)* not negative (`NodeService.applyMaintenanceDuration`), *Riqueza del gas*
  0–1 (backend `Well`), the curve, and numeric inputs refusing text that is not a
  number (`validity.badInput`). *Pérdidas (%)* (`wastePercentage`) has no range:
  neither the backend nor the simulator defines one. Do not add ranges without a
  backend or domain source. An error shows under its field (`aria-invalid`,
  `aria-describedby`) after leaving it or trying to send; a blocked send shows
  *Revisá N campos* in the footer and focuses the first invalid field.
  **A failed save** keeps the form and is told only in its footer
  (`role="alert"`): `describeNodeSaveError` (`api/errors.ts`) gives one plain
  message for any 5xx and puts the `data` map of a *Validation error* on its
  fields. So `useDiagram`'s `addNode`/`editNodeData` only reject; if the form
  was closed meanwhile, the message goes to the canvas alert (`reportError`).
  Closing or saving
  returns the focus to **Agregar nodo** (create) or to the node or its map
  marker (edit), and a created node ends selected and in view
  (`findCreatedNode`).
  The **node panel** (`NodeSidePanel.tsx`, `nodePanel.ts`) is a 360px column
  docked to the right of the canvas — a full-height card that scrolls inside —
  open only while a node is selected or a node form is open, in the diagram
  **and on the map** (same data, same permissions). The canvas gets narrower
  while it is open; the selected node, and a node focused with the keyboard, is
  kept clear of the tool rows and the panel by moving the view as
  little as needed (`revealOffset`); the map resizes and pans the same way.
  Where the editor is narrower than 1000px (`nodePanelPlacement`) the panel
  floats over the canvas under the tool row instead. Its close button clears
  the selection and returns the focus to the node. Picking another node,
  clearing the selection, closing or opening another form with unsaved edits
  in the panel asks first (`DiscardChangesDialog`). So does leaving
  (`unsavedChanges.ts`): `useBlocker` for any navigation in the app, back
  button included; `registerLeaveGuard` of the active-project context for a
  change of project, which on `/editor` does not navigate; and `beforeunload`
  for reload or close. react-router allows one blocker at a time. `EditorPage`
  keeps its workspace mounted while the project list reloads. The diagram's **minimap**
  is folded behind a *Minimapa* button (bottom right, `aria-expanded`), kept per
  person in this browser (`valueChainMinimapOpen:<userId>`); the zoom controls
  are zoom in, zoom out and fit (no lock). On the map, MapLibre's zoom is at
  the bottom left and its attribution is compact and folded (an «i» button).
  **Mapa** (`MapView.tsx`, MapLibre GL) offers the diagram's actions on the
  nodes' geographic positions: click selects (node or connection), double click
  on a node edits it, Delete removes the selected node or connection, a double
  click on empty map opens the create form at that point (`onCreateAt`; the
  node is saved there and gets a free diagram spot, `diagramPositionForMapNode`),
  **Agregar nodo** creates at the centre of the view, markers are dragged to
  move a node, *Conectar* works from the node panel, and a node with no position
  is chosen under *Referencias* → *Sin ubicación* and placed with a click.
  *Proyección* switches **2D** (flat, north up) and **3D** (globe, tilted 60°,
  rotatable; it opens over the placed nodes, pulled back 1.5 zoom levels from the 2D framing so the
  curvature and the whole chain read at once). The three kinds of element read apart at a glance
  (`mapModel.ts`): a **facility** is a round badge with its type icon; a
  **pipeline-network node** (`PIPELINE`, `PIPELINE_CONECTION`) a diamond; a
  connection that touches the pipeline network is a **gasoducto** — a thick
  pipe with dark casing, the transport colour and a light sheen — and any
  other connection a thin dashed **link**; both carry flow arrows and follow a
  great circle. In 3D each node is also a small low-poly model of its type
  (`nodeModels.ts`, drawn by the custom WebGL layer `NodeModelsLayer.ts`) in
  its group colour, at a constant screen size (24px at zoom 3 up to 42px from
  zoom 6), with the marker as a ring at its base; if the layer fails the map
  keeps the 2D badges. Removed nodes are grey and faded, the selection is
  amber. Labels appear from zoom 7 or on the selected node. The basemap is
  muted (and inverted in the dark theme) through its raster paint. The
  *Referencias* panel (`MapLegend.tsx`) explains the shapes and the stage
  colours. MapLibre's worker is loaded through Vite (`?worker&url` and
  `setWorkerUrl`); without it no GeoJSON layer (lines) ever rendered.
  `tests/canvasLayout-browser.mjs` checks the slots and the overlaps at
  1440×800, 1280×720 and 1024×768, with the node panel closed and open, the
  open menu, help, connect hint and minimap, in the diagram and on the map
  (and the floating panel at 960×700), and at 320, 375, 768 and 1280px that no
  control is cut off or covered and the h1 sits where *Inicio*'s does.
  The **node card** (`EnerNode.tsx`) is 218px wide and at least 78px tall
  (`NODE_SIZE`, `NODE_MIN_HEIGHT` in `canvasLayout.ts`; it grows with its
  content): category icon, the name on up to two lines (full name in its
  `title` and in the node's accessible name *nombre, tipo, estado*), then the
  type and a compact state label in 12px text, the label wrapping under a long
  type. Borders and colours per category and state are unchanged
  (`NODE_STATE_STYLES` in `nodeCatalog.ts`). Each connection point is a 32×32
  pointer area (`HANDLE_HIT_SIZE`, ≥ 24px on screen at the first fit) around a
  12px dot; keyboard focus outlines the card. The first fit never zooms out
  below **0.75** (`INITIAL_FIT_MIN_ZOOM`: 12px text stays ≥ 9px); the zoom
  buttons, the wheel and *Ajustar la vista* reach React Flow's 0.5, or, for a
  network too big to fit at zoom 1, half the zoom that fits it whole
  (`canvasMinZoom`, never below 0.02), so a large map can be seen entire. New
  nodes keep `NEW_NODE_GAP` (40) from the others, and nodes without a saved
  position fall on a 266 × 138 grid (`FALLBACK_GRID`); saved and imported
  positions are never moved. That grid (`fallbackLayout`) starts one step under
  the lowest placed node, aligned with the leftmost one, follows the order the
  server lists the nodes (the diagram carries no creation date) and moves every
  repeat of a name and type to a later row, so the same template imported twice
  shows as two rows, not as one row of look-alikes. It keeps its slots while
  only positions change (`reuseFallbackLayout`), so dragging one node out does
  not shift the rest. Display only: nothing is saved until a node is moved.
  `tests/nodeCard-browser.mjs` measures it; `tests/csvImportDuplicates-browser.mjs`
  checks the grid and the import window's duplicate warning.
- **Project switcher (top bar).** It starts the bar's trail, at the left; the
  trigger reads *Organización / Proyecto*, has no fill or border and uses the
  app's focus ring. The menu groups the projects by organization, alphabetically
  (`utils/projectSwitcherGroups.ts`), and lists the organizations from
  `useMyOrganizations` that have no project with *Esta organización no tiene
  proyectos* and, where the person may create one, an *Ir a Proyectos* link
  (`/projects`). With one project and no empty organization it is a plain label.
  The switcher only picks: projects are not created in the top bar (use
  *Proyectos*, or *Nuevo proyecto* on Inicio), and organizations are created in
  *Administración › Organizaciones*. It is on every signed-in route, those
  without a project in their address included, where it shows the stored one.
- **Where am I: the h1 in the page, the trail in the top bar.** Every screen's
  title is its `PageHeader` (24px, like *Inicio*); the bar never repeats it. The
  trail is a `<nav aria-label="Ruta de navegación">` with a list: the switcher,
  then, from `md` (768px), links to the levels **above** a nested screen
  (`upperLevelsFor(pathname)` in `navItems.tsx`). A chevron goes **between**
  items, none after the last; organization and project are joined by «/». On a
  first-level screen the trail is the switcher alone. Under `md` it shows no
  level, and `PageHeader`'s `back` link is the page's first line instead (it is
  `md:hidden`, so **`back.to` must be the route's last upper level**; the
  exception is *← Proyectos*). There is no *Proyectos* level: the switcher
  stands for the project, and *Todos los proyectos* is in the sidebar.

  | Screen | Levels after the switcher (≥ 768px) | «Volver» (< 768px) |
  | --- | --- | --- |
  | A version's scenarios (configuration) and a scenario's configuration | *Escenarios* | *← Escenarios* |
  | A version's simulations | *Simulaciones* | *← Simulaciones* |
  | A scenario's *Historial* and *Resultados* | *Simulaciones › Escenarios de la versión: {name}* | *← Escenarios de la versión* |
  | A comparison's result | *Comparaciones* | *← Comparar otros escenarios* |
  | A project's *Versionado* and *Equipo del proyecto* | none | *← Proyectos* |
  | An organization's team | *Mis organizaciones* | *← Mis organizaciones* |

  The version's name comes from the project's access already cached by the
  screen (`ProjectAccessProvider`): the bar asks for nothing, and until it is
  there the level reads *Escenarios de la versión*.
- **Names in the top bar are never cut** (no ellipsis, width cap or tooltip).
  `useTrailFit` (`hooks/useTrailFit.ts`) measures the line and sets `data-fit`
  on the nav: `full`; `compact`, where the organization is only visually hidden
  (it stays in the accessible name and in the menu); then `wrap`, more than one
  line inside the same bar height (56px, 64px from `lg`), breaking inside a word
  only if a name alone does not fit. If even that is taller than the bar (names
  of about 100 characters without spaces on a phone), the list scrolls
  vertically.

  **One name per module.** The bar, a «volver» to a module, the browser tab and
  the sidebar row's accessible name say the sidebar's visible name; the `h1` is
  the more descriptive one, in sentence case. The sidebar row has no
  `aria-label`: `fullLabel` is only its tooltip. `MODULE_TITLES` (`navItems.tsx`)
  holds the tab names; `tests/moduleNames.test.mjs` holds the table.

  | Module (bar, tab, sidebar) | `h1` of its first screen |
  | --- | --- |
  | *Escenarios* | *Configuración de escenarios* |
  | *Simulaciones* | *Simulación de escenarios* |
  | *Comparaciones* | *Comparar escenarios* |
  | *Proyectos* | *Proyectos* |
  | *Mis organizaciones* | *Mis organizaciones* |

  A comparison's «volver», *Comparar otros escenarios*, names an action and stays.
  Module levels take the sidebar's visible name. A link under an error message
  (*← Volver a elegir escenarios*, *Volver a las versiones*) is the way out of
  that error and shows at every width. The tab title still comes from
  `breadcrumbsFor`, which keeps the current page and the project name.
- **Project switcher pill.** At rest `bg-nav` with 12px corners, the folder,
  *organization / **project*** (grey and regular, ink and bold) and a chevron;
  `bg-nav-hover` under the pointer and while open (chevron turned); the app's
  focus ring. With no project picked it reads *Elegí un proyecto*. With a single
  project and nothing else to offer it is the same pill without chevron or
  hover; *Cargando proyectos…*, *Proyectos no disponibles* and *Sin proyectos*
  stay plain text. With the sidebar fixed the pill's edge is at x=264. The order
  in which names give way is `useTrailFit`'s; the pill's padding is part of the
  width it measures.
- **Guide link** (`TopBarDecorations`): the question mark, a real link to the
  user guide named *Guía de uso* (new tab, 44px, focus ring), left of the user
  menu, from `md` up. The decorative search and notification icons that used to
  sit beside it were removed (2026-12-08); a future search or notification
  control must be a real button with an `aria-label`. The container does not
  shrink, so the trail's nav is what is left.
- **Top bar on narrow screens** (320px, or 200% zoom). The menu button, the
  brand and the user menu keep their size; the switcher takes the rest and wraps
  its project name. The folder is dropped only under 400px and only when the
  names do not fit on one line. The bar does not scroll sideways. Below `sm` the switcher's menu hangs from the header's left
  edge. Measured by `tests/topBarHeadings-browser.mjs`.
- **One left edge for every module.** A page's title, subtitle and content
  start 24px from the fixed sidebar (x=264) or from the window, at every width.
  `PaddedMain` has 24px of padding on both sides and caps its content at
  1600px, aligned left and **never centred** (no `mx-auto`): do not add a
  centred container in a page. The editor's canvas keeps the full width; its
  header and its version card follow the same edge.
  `tests/pageAlignment-browser.mjs` measures it.
- **Cadena de valor: deleting and keyboard.**
  - **Deleting always asks first** (`DeleteElementsDialog`, a `Modal` with the
    focus on *Cancelar*): `Backspace` or `Delete` on a selected node or
    connection, the panel's *Eliminar nodo* and a double click on a connection.
    Deleting a node only marks it `REMOVED`: its connections stop being shown
    and are **not** deleted. React Flow never removes anything itself
    (`onBeforeDelete` returns `false`).
  - **Keyboard.** `Enter` or space on a focused node selects it and opens its
    data panel; `Escape` clears the selection. With edit permission the arrows
    move the selected node 5 units (20 with Shift) and the position is saved on
    key release, as at the end of a drag.
  - Screen reader texts (node `aria-label`, canvas help) and the delete rules
    are in `components/editor/diagramInteraction.ts`. The help only offers what
    the person's permissions allow.
  - Nodes are painted by the colour of their **group** (`GROUP_COLORS` in
    `components/editor/nodeCatalog.ts`: Extracción y tratamiento, Transporte,
    Licuefacción y exportación, Consumo), through the one shared `verticalColor()`. Light group
    colours must clear 3:1 and stay ΔE ≥ 25 apart (≥ 15 for deuteranopia/protanopia)
    (`tests/nodeColorContrast.test.mjs`, `tests/groupColors.test.mjs`).
- **Surfaces come from tokens.** `body` carries the page background in
  `index.css`; a full-height page container must use `bg-ink-50` rather than a
  hard-coded white, so a change to the token reaches every screen.
- **Page title, tables, empty and loading states come from `components/ui`, not from markup written in a screen.**
  - A page title is `<PageHeader title description back eyebrow actions>`: one
    `h1` per page, `text-2xl font-semibold text-ink-800`, `mb-6` below. Inside a
    container that already spaces its children (`flex gap-6`, `space-y-*`) pass
    `spaced={false}`. Sign-in keeps its own; `titleId` names the h1 for a
    landmark it labels (the editor's `<main>`). `back` shows only under `md` (see *Where am I*, above); the `eyebrow`
    at every width (no screen uses it: a line over the title moves it off the shared position). **Loading and error states carry it too**: until the entity's name is
    known the title is the screen's (*Configuración de escenario*, *Resultado de
    la comparación*, *Versionado*, *Equipo del proyecto*; the last one keeps
    that title once loaded, with the project's name as its subtitle). Long names break
    (`break-words`). A «volver» link says where it goes, with the module's name
    from `navItems.tsx` when it goes to one. A text link takes `linkFocus`
    (`ui/focusClasses.ts`); `PageHeader`'s back link and the scenario tables
    already do.
  - A data table takes its cells from `ui/tableClasses.ts`: `tableHeaderCell` /
    `tableBodyCell` (`px-4 py-3`, for a table that is the content of a page) or
    the `…Compact` pair (`px-3 py-2`, for a modal, a side panel or a dense
    numeric table). The header is the small uppercase `ink-500` label. Add
    `align-top`, `whitespace-nowrap` or `text-right` where the table is written.
  - "Nothing here" inside a card or section is `<EmptyState action={…}>`;
    "still loading" is `<LoadingState what="versiones" />` (the `Spinner` and
    «Cargando versiones…», one `role="status"` paragraph; `fullScreen` for a page
    waiting on the session). Options and sidebar labels use `loadingText(what)`.
  - `tests/pageHeader.test.mjs`, `tableClasses.test.mjs` and `emptyState.test.mjs`
    fail on a hand-written `<h1>`, table-cell copy or `px-4 py-8 text-center`.
- **The economic flow uses the same controls as the rest of the app.**
  - A `<select>` is `SelectField` (a form, 48px) or `FilterSelect` (a filter
    with a hidden label, 40px); never a hand-written one. A text button is
    `Button`; a link that must look like a button is `ButtonLink` (same
    variants), because an action with an address is an `<a>`.
  - A sheet is `Card`, with `padded={false}` plus a `className` when it needs
    another padding. A box *inside* a card is not a `Card` (it would add a second
    shadow): give it `rounded-control border border-ink-200`.
  - A dialog is `Modal`. Never a native `<dialog>`; a dialog that must not close
    while it submits passes `onClose={() => { if (!busy) onClose(); }}`.
  - `tests/economicsControls.test.mjs` fails on a `<select>`, a `<dialog>`, a
    hand-drawn card or an undocumented `<button>` in the economic module.
- **Type scale: six steps and two outside it.** The family is the system sans
  (nothing is declared or loaded), weights are `semibold` for titles and buttons,
  `medium` for labels and `normal` for text. Sizes are named by role:

  | Step | Classes | Used for |
  |---|---|---|
  | `title-page` | `text-2xl font-semibold text-ink-800` | the page's `h1` (`PageHeader`) |
  | `title-section` | `text-lg font-semibold text-ink-800` | `h2` of a card, a section or a modal |
  | `title-block` | `text-base font-semibold text-ink-800` | `h3`, a block inside a card |
  | `body` | `text-sm text-ink-700` | text, table cells, form controls |
  | `caption` | `text-xs text-ink-500` | hints, metadata, errors (`text-danger-600`) |
  | `label-caps` | `text-xs font-medium uppercase tracking-wide text-ink-500` | table headers, definition labels |

  Outside the scale: **display**, only the sign-in headline and title
  (`clamp(...)`, in `LoginPage`), and **micro**, `text-[11px]`, only for badges
  and a small caption. No new size without a role
  here; `tests/uiLegibility.test.mjs` pins where an arbitrary pixel size may
  appear. `ink-500` is the floor for text: `ink-300` / `ink-400` are for borders,
  icons and placeholders, and the same test fails on one used as a text colour.
  Take `title-section` and `title-block` from `ui/headingClasses.ts`
  (`blockHeading`, `subHeading`) and add only layout classes; no `h2` or `h3` is
  bigger than the `h1`. A badge or the label of a figure is not a heading.
  The canvas help's popover takes `popoverHeading` (14px), its only use. In the
  editor the node panels are `h2`, and the form's sections and the data
  panel's *Datos* `h3`, under the page's `h1`. `tests/headingHierarchy.test.mjs` fails on a heading with its own look,
  apart from the listed exceptions (sign-in, the hero of *Inicio*, figure
  cards, one dialog overline and one `sr-only`).
  *What the code does today that this table does not say:* KPI figures are `text-xl` / `text-3xl`
  (`ProjectsCounter`, `EconomicSummary`; the comparison's figures are on the scale: 24px in its conclusion, 18px for
  the VAN of each scenario),
  the Inicio hero is `text-3xl`, and the value-chain editor has two
  `text-[10px]` (`EnerNode`, `EditorPage`).
- **Spacing is on the 4px grid, and sections are 24px apart.** Sections and
  cards of a page: `gap-6` or `space-y-6`, and the page header's own `mb-6`
  (`PageHeader`). Inside a card or a form: `gap-4` / `space-y-4`. A row of
  related items: `gap-2` or `gap-3`. **Never `space-y-5` or `space-y-10`**:
  there is none left, and `tests/uiLegibility.test.mjs` fails on a new one.
  Half steps (`py-2.5`, `gap-1.5`) are off the grid.
- **Tabs.** In-page panels are `Tabs` (`role="tablist"`); tabs that are routes are
  `RouteTabs` (a `nav` of links with `aria-current`). Both look the same
  (`ui/tabClasses.ts`). The result types (`ScenarioResults`) take the same classes
  and keep their own tab list, whose panels stay mounted.
- **Links, segments, menus, chips and disclosures** have one look each, in `ui/`.
  The classes are looks only: keyboard handling stays in each component. 40px
  tall, 44px below 768px.

  | What | Use |
  |---|---|
  | an action of its own, «Ver resultados ›» | `ActionLink`; `actionLinkClasses` without the «›» for a back link, a toggle or a title |
  | a link in a text | `textLinkClasses()`; `textLinkClasses('inherit')` takes the text's colour. Pass `standalone` when it is not inside a sentence: only then is it 40/44px tall |
  | a text action that is a button | `Button variant="link"` (the standalone text link) |
  | a navigation that looks like a button | `ButtonLink` |
  | one choice among a few | `segmentGroupClasses` + `segmentClasses(selected, fill)` (`SegmentedControl` on the canvas) |
  | sections of one screen | `sectionNavClasses(active)` with `aria-current` |
  | a menu item, a picker row, a suggestion | `menuItemClasses({ tone, selected, highlighted, disabled })` |
  | a clickable chip | `chipClasses('danger' \| 'warn' \| 'brand')`: 24px drawn, an `::after` makes the area 40/44px |
  | a `<summary>` | `disclosureClasses` (no `flex`: it removes the ▸) |
  | a `<select>` | `controlField` (48px) or `selectCompact` (40/44px) |
  | trying again | «Reintentar» is a `secondary` button |

  Not on these: `ProjectSwitcher` (its menu keeps its own items) and the
  sign-in's *¿Olvidaste tu contraseña?*. `tests/linkAndMenuSystem.test.mjs` holds
  the rules and `tests/menus-browser.mjs` the menus' keyboard and the sizes.
- **Shared components: use them, do not rebuild them.** `PageHeader` (a page's
  title), `tableClasses` (a table's cells), `EmptyState` and `LoadingState`
  (inside a card or a section), `ButtonLink` (a navigation that looks like a
  button), `Card` (a sheet), `Modal` + `ModalFooter` (a dialog), and, as before,
  `Button`, `TextField` / `TextArea` / `SelectField`, `SearchField` /
  `FilterSelect`, `Alert`, `Tabs`, `IconButton`, `RowButton`. A `className` on a
  `Button` or `IconButton` may lay it out (`mt-4`, `w-full`) but not recolour it,
  not even with `!`: a look that is missing is a new variant.
- **Buttons** (`ui/buttonClasses.ts`, `ui/iconButtonClasses.ts`; the decision and
  what is still to be unified: `docs/considerations.md`, 2026-11-30).

  | Role | Use |
  |---|---|
  | the one main action | `Button` (`primary`) |
  | any other action | `secondary`: a `control-border` edge, no fill. There is no `outline` and no dark filled button |
  | the quietest one (Cancelar, Reintentar in a line) | `ghost` |
  | confirming a destruction, in its dialog | `danger` |
  | «Eliminar» beside ordinary actions | `danger-soft`: `danger-700` text, `danger-50` on hover |
  | on the petrol plate of Inicio | `on-dark` |
  | an icon alone | `IconButton`: `label` required, 44×44px, `tone="danger"` for a trash can, `surface="tinted"` on a row that fills on hover, `surface="bar"` for the top bar's menu button; with `aria-expanded` it is filled while open |

  `size="compact"` is 40px, and 44px below 768px. Table rows use `RowButton`,
  which is an `IconButton` that stays focusable when disabled (`aria-disabled`).
  A text link, a notice action or a `<summary>` takes `linkFocus` (or `focusRing`
  when it has its own shape) from `ui/focusClasses.ts`.
  `tests/buttonSystem.test.mjs` holds these rules.
- **Touch targets.** The tabs are 44px tall with a hit area bigger than what is
  drawn (the 36px button extended 4px above and below with an `::after`). An
  `IconButton` is a real **44×44** box around a 16–20px icon. In a table row
  `RowButton` pulls it back with `-my-2.5`, so it takes 24px of the row's height
  and uses the cell's own 12px of padding: rows keep their height, but a row of
  actions is wider than before (44px per button in a table). The version tree uses
  `IconButton` at its full 44px, 4px apart, and under 768px puts the actions on
  their own line (the `tight` variant of `RowButton`, which only the tree used, is
  gone). Compact buttons are 44px below
  768px. `tests/uiLegibility.test.mjs` holds the arithmetic and
  `tests/iconButtons-browser.mjs` measures it.
- **Brand mark.** `<Logo variant="mark">` is the monogram for tight spots (the
  top bar); `<Logo variant="full">` adds the wordmark, for sign-in. Both are
  sized by one side only (`size="sm" | "md" | "lg"` by height; `xl` by width, `w-32 h-auto`, 128px ≈ 53% of the 240px rail, 66px high, is the green sidebar's logo, in a cell with `py-3`), never both. `tone` names the
  **artwork**, not the surface: the default `dark` is the charcoal original for
  light backgrounds, `tone="light"` is the white cut for `ink-900` ones, and
  `tone="sidebar"` is the white cut with its dark greens lifted to clear 3:1 on
  the green rail (where the pinned sidebar carries the logo). Never fake any
  of them with a CSS filter — inverting turns the brand green magenta.
- **Contrast.** Every text/background pair meets WCAG AA (4.5:1), including the
  tinted hovers. The practical rules that follow from the ramp:
  - `ink-500` (5.69:1 on white, 5.30:1 on the `ink-50` page) is the **floor for
    text** — secondary copy, metadata and labels included.
  - `ink-300` and `ink-400` are for borders, dividers, decorative icons and
    placeholders. Never for text.
  - White text needs `brand-800` or darker (`brand-700` is 4.12:1 and only
    clears AA at large sizes, so it is not enough for a 14px button label).
  - `brand-800` on `brand-50` (4.56:1) is the active-navigation pair.
- **Type scale.** Four steps, and hierarchy is carried by size and weight rather
  than by colour alone: page title `text-2xl font-semibold text-ink-800`,
  section title `text-lg font-semibold text-ink-800`, body `text-sm
  text-ink-700`, label/metadata `text-xs font-medium uppercase tracking-wide
  text-ink-500`.
- **Spacing.** Stay on the 4px grid: `1 2 3 4 6 8` (4/8/12/16/24/32px). Avoid
  the half steps (`py-2.5`, `gap-1.5`), which land on a 2px grid and drift out
  of rhythm with everything else.
- **Copy:** user-facing text in Spanish; identifiers, file names, folders,
  code comments and route paths in English. That includes the fallback strings
  passed to `getErrorMessage` and thrown from the providers — every screen is
  Spanish now, so an English fallback would surface as a language break the
  moment a request fails. **Caveat:** `getErrorMessage` prefers the backend's
  `ApiResponse.message`, and the backend still answers in English, so a real
  API error still reaches the user in English. Fixing that is a backend card.
- **Auth:** read auth state and actions through `useAuth()`; never touch tokens
  or call the auth endpoints directly from components.
- **Naming:** all identifiers, files and folders in English. Components in
  `PascalCase`, everything else in `camelCase`.
- **API access:** always go through `src/api/*`. Never call `axios` directly in
  components — use `authApi` / the shared `client` so token handling and refresh
  stay centralised.
- **Session:** read and write tokens only through `session` (`src/api/session.ts`).
- **Types:** keep `src/types/*` in sync with the backend DTOs.
- **Tests:** the bar is `npm test`, `npm run build` (type-check) and `npm run
  lint`; all three must pass. New logic goes in `src/utils` or `src/permissions`
  as pure functions (no React, no API client) so it can be tested with
  `node:test`; register every new test in [docs/testing.md](../docs/testing.md).
  If the sidebar changes on purpose, regenerate the golden (see *Permissions and
  `/access`*). The `tests/*-browser.mjs` Playwright scripts are separate:
  see *Browser tests* below.

## Value chain editor: requests per action

`tests/diagramRequests.test.mjs` fixes how many requests each action makes.

- A write reloads the diagram **once** and silently (`reload({ silent: true })` leaves `loading` alone; `busy` is what
  shows the spinner of the tool row).
- Deleting a selection goes through `useDiagram.removeElements`: one write per node (soft delete) and per loose
  connection, in order, and one reload at the end. It stops at the first failure and reloads if anything was written.
- The selected node's detail (`hooks/useSelectedNodeDetail.ts`) is read again only when another node is selected, when
  the diagram shows it differently (name, state or position) or when a node's data was edited (`detailRevision`). A new
  kind of write that changes the selected node's data **without** changing any of that must bump `detailRevision`, or
  the edit form would send old values back.

## Browser tests

```bash
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:browser
npm run test:browser -- formInputs      # one or several; --bail stops at the first failure
```

Not part of `npm test` nor of CI. Each script in `tests/*-browser.mjs` starts its own Vite and headless Chrome
(`tests/browserHarness.mjs`) on port **5231** (`--port` or `BROWSER_PORT`; 5173, 5432, 8080 and busy ports are
refused), mocks the API, and needs no backend: the `/api` proxy is pointed at a dead port. Playwright is not a project
dependency. `routes-live-browser.mjs` is left out because it needs a real API. State of each script and variables:
[docs/testing.md](../docs/testing.md#browser-scripts-current-state).

## Scenario economics

Open **Escenarios** (every version with its scenarios) or **Simulaciones** (pick a
**version**, the physical base) with an active project, choose one of its **scenarios**, configure a simplified economic evaluation and inspect saved
results (flow described under *Escenarios* above).
See [economic frontend](../docs/economic-module/economic-frontend.md) for routes, assumptions,
permissions and historical compatibility.

Run `npm test` for the dependency-free Node test runner covering the economic
configuration adapter and indicator display. The optional browser fixture check
is documented in the economic frontend guide.

Saved results include **Operativos** and **Económicos** tabs. Operational results
show annual metrics for a selected node using the saved simulation snapshot.
Run the optional results browser checks with node tests/results-browser.mjs;
see the economic frontend guide for fixture screenshots and prerequisites.

Guardar preserves incomplete economic drafts in the database. Guardar y simular 
requires a complete configuration; the summary lists every pending section and 
simulation attempts open the first invalid one.

## Probabilistic evaluation results 

Guardar y simular saves configuration and submits 1–100 rounds with an optional seed 
string. Progress polls every two seconds while visible. A statistical summary opens 
completed evaluations; one round selector drives both economic/operational tabs. 
Old snapshots stay individual. Editors can repeat failed/interrupted jobs. 
The physical well editor remains outside this delivery.

Validation: `npm test`, `npm run build` and `npm run lint`; the screens, with `npm run test:browser` (see *Browser tests*).
See [economic module](../docs/economic-module/economic-module.md).

### Scenario creation

In the Configuración index, or inside a version (`/projects/:p/versions/:v/scenarios`), users who may edit that version
select **Nuevo escenario**
and type a name (unique in the version ignoring case, up to 20 scenarios per version). It creates an empty
**scenario**, never a version. **Duplicar** asks a name and copies only the economic configuration. A scenario has
no map of its own: **Editar operación en la versión** opens the version's node editor. Project selection is shared
with the global header.


### Scenario configuration and simulation

Configuration starts at `/projects/:projectId/scenario-configurations` (versions with their scenarios) and goes on to `.../versions/:versionId/scenarios/:scenarioId/configuration`; simulation starts at `/projects/:projectId/simulations` (the index with every version's scenarios; a version's detail is `/versions/:versionId/simulations`), with a rounds/seed dialog. The old `/versions/:versionId/economics/*` routes redirect to the version's default scenario. The map is unchanged. Browser acceptance: `economic`, `scenarioPresentation`, `results`, `probabilistic` and `summaryVisuals` (see *Browser tests*).

## Scenario comparison

**Análisis → Comparaciones** has two screens, neither with a step label. Their titles sit where every module's does.
**Layout of the picker:** the list is one grid of 1, 2 or 3 columns by its own width (container query: 2 from 612px,
3 from 924px; a card is never under 300px there). A version spans as many columns as it has scenarios (`groupLayout` in
`ComparisonsPage`), so versions with one or two sit side by side. A card is the checkbox and name, *Versión: …* under
them and, at the foot, the state beside *Simular ahora* (a long state sends the button to a second line); the state is a
second label of the checkbox, so clicking it still selects. A selected card has a green edge and a soft green fill.
Under 768px: one column, 44px targets, and long names wrap here and in *Tu comparación*. *Tu comparación* (20rem; each chosen scenario is its name and *Versión: …* on two lines, wrapped, never cut) is
sticky from `xl` (1280px). The boxes are `repeat(auto-fit, minmax(max(13rem, …/4), 1fr))` (they share the whole width; a lone box is at most 28rem): three side by side at 1280, 1366 and
1536px, up to four from 1536px. The checkbox and *Elegido* share the box's first line and an unchosen box with a history
shows the selector disabled (`SimulationChoicePreview`, no history read), so choosing never changes a box's height. The search field is
at most 24rem wide (the whole width on a phone).

The first screen, `/projects/:projectId/comparisons`:
pick 2–8 scenarios of **the project in the URL** (no project selector; search over scenario
tiles grouped by version). Each tile says whether its latest simulation is usable ("al día"), changed
since ("cambió"), was never run or is running, and can be simulated right there
(10 rounds); *Simular* is disabled, with the reason beside it, when the scenario is not ready or the person may not
simulate it, and a `400 SCENARIO_INCOMPLETE` lists what is missing in the tile. A **selected** tile with a history also has
*Simulación a comparar* (`SimulationChoice`, `GET …/evaluations`, read only for selected tiles): *Última* (default; sends no
`evaluationId`) or a saved one («Simulación del 29/11, 5 rondas»; the time is added when two share a day). Choosing one with
`upToDate: false` shows *Simulación anterior a un cambio del escenario.* and does not block. The panel "Tu comparación" lists
the choice, can simulate everything pending at once and enables **Comparar escenarios** only when every scenario is up to
date, or is outdated with a simulation chosen; a run in progress is always waited for. Removing a scenario forgets its
choice. A link to the picker may carry `escenarios` and `simulaciones=scenario:evaluation,…`: the latest simulation of an
up-to-date scenario comes back as *Última*, any other comes back chosen, and an evaluation that is no longer in the history
goes back to *Última* (`simulationsFromQuery`, `restoredChoices`). Earlier runs are listed below. Comparing saves
the run and opens the second screen, `/projects/:projectId/comparisons/:comparisonId`.
The result (`ComparisonResults`, described in `docs/scenario-comparison.md` → *Step 2 — result*) has the comparison's
name as its `h1` with attribute chips, one card per scenario (version, date, rounds, whether its simulation was up to
date), *Diferencias contra* (screen state), the conclusion (highest NPV, its lead over the second, TIR and payback), the NPV of
every scenario with its range, *Líder por indicador*, *Ventajas y desventajas*, *Rango de cada indicador*, *Dónde se
limita la cadena de valor* (one row per scenario, one column per stage, the use of capacity of each node with a 0–100 % bar, «Mayor uso» and «Saturado» from 95 %; the loss of each node in the box's tooltip, and as the main figure only in a scenario without capacity data), *Evolución año por año*
(tabs, crosshair, names at the end of the lines, table of values), *Más indicadores económicos*, and *Reportes detallados*: four
informative cards and one «Ir a Reportes» link to this comparison in Reportes (an unsaved comparison carries its result in
the navigation state). Scenarios are compared with each other — there is no reference. Negative figures use `−`
(U+2212). Scenario colours are the `series-1…8` tokens in `src/index.css` (used only by Comparaciones), one *slot* per chosen scenario: the first free one when it is chosen, kept until it is removed (`assignSlot`/`releaseSlot` in `utils/comparison.ts`). The selection screen hands its slot map to the result through the navigation state; a result opened without it derives slots by the order of the comparison. Charts and their legends add a stroke pattern and a marker shape per slot; headers, the «Elegido» chip and «Tu comparación» use the colour only.

Code: `src/pages/ComparisonsPage.tsx`, `src/pages/ComparisonResultPage.tsx`,
`src/components/comparison/*`, `src/api/comparisons.ts`, `src/types/comparison.ts`
(keep in sync with the backend DTOs) and the pure helpers in
`src/utils/comparison.ts` (covered by `tests/comparison.test.mjs`). Rules and API:
[scenario comparison](../docs/scenario-comparison.md).

## Reportes (2026-12-02)

`/projects/:projectId/reports/:tab` (Análisis → *Reportes*, `requires: 'scenarioReports'`, shown and enabled like
Comparaciones) has three tabs that are routes (`RouteTabs`):

- **Flujo de fondos** (`cash-flow`): pick a scenario (grouped by version; only simulated scenarios of versions whose
  results the caller may see), a simulation and, for a simulation with rounds, a view («Media de N rondas» or one
  round). Shows the indicators and the statement: one column per year (the first is the investment), the 12 lines of
  the economic model, cumulative and discounted cumulative, and a *Total* column. A simulation with rounds only keeps
  the statistics of each year's cash flow for the whole set, so the mean view shows mean, P10/P50/P90, min, max and the
  cumulative mean, with a notice to pick a round for every line; each round has the full statement.
- **Valores operativos** (`operations`): the horizon totals of each node (input, output, exported, losses, loss share,
  hours, stops, with units) and a node's years. For the mean view, each value is the mean of the rounds.
- **Comparaciones** (`comparisons`): pick a saved comparison (or the unsaved one handed over by the result screen) and
  read its four sections: *Todos los indicadores* (value, position and gap to the best, by category), *Flujos por nodo*
  (with «Solo nodos con diferencias relevantes»), *Rondas y semillas* (percentiles, and each round with its seed loaded
  on demand) and *Año por año* (cash flow, cumulative, volumes).

The choice lives in the address (`?escenario=…&simulacion=…&vista=…`, `?comparacion=…` and the section as `#…`), so a
report reloads and shares as is; tabs keep the query and switching project drops it. Missing values read «—»,
«No disponible» or «No hay dato», never zero, and negatives use `−` (U+2212). Every table downloads as CSV with raw
numbers. Tables scroll sideways inside themselves (first column fixed), never the page.

Code: `src/pages/ReportsPage.tsx`, `src/components/reports/*` and the pure helpers in `src/utils/reports.ts` (covered by
`tests/reports.test.mjs`; browser check `tests/reports-browser.mjs`).

## Simulaciones index and evaluation notice (2026-11-29)

**Escenarios rows** show *Actualizado 29/11/2026* (the scenario's `lastModified`, which since 2026-11-30 includes its
economic configuration). Both indexes share the card and the row (`VersionCard`, `VersionHeader`, `ScenarioRow`) and, in
both, version and scenario names wrap and are never cut (no tooltips) and, under `md`, the header stacks (what goes
beside the name moves below it) and each row stacks the link's content. The one difference in the header: Escenarios
passes `dated={false}` (count only, each row has its date); Simulaciones keeps *Actualizada <date> · N escenarios*,
because that is the **version's** date and its rows only show the last simulation. In Escenarios «⋯» stays at the right
of the row and the link is named *Configurar <scenario>* (*Ver configuración <scenario>*) and described by the row's
date; Simulaciones passes `asideBelow`, so under `md` **Simular** and **Ver resultados** go below the link.

`/projects/:projectId/simulations` (`pages/ScenariosPage.tsx`) looks like the Escenarios index: a search by version name and
one card per version (`VersionCard`, `VersionHeader` and `ScenarioRow`, shared with `VersionScenariosBlock`; the Simulaciones
body is `SimulationVersionBlock`). Each row has the name, *Por defecto*, the simulation status plus *Configuración
incompleta*, the last simulation (`29/11/2026 · 5 rondas`, *determinista* or *Sin simulaciones*), **Simular** (disabled with
`simulateBlockedReason`'s text) and **Ver resultados**; the rest of the row opens the scenario's *Historial*. *Ver detalle de
la versión* opens the version's own list (`VersionScenariosPage`, simulation mode), which stays. It reads
`GET /comparisons/scenarios` once per visit and **does not poll**: reload to see a run that ended. A version the person
cannot view says *Sin acceso a esta versión*. Rules: `utils/simulationIndex.ts` (`tests/simulationIndex.test.mjs`).

The evaluation screen (`EconomicsPage`) shows *La base cambió: revisá este escenario.* as a warning of its own while the
scenario is `OUTDATED`; it is re-read with the rest when a run ends (`onJobSettled`).

## Scenario configuration readiness (2026-11-29)

- `utils/economicDraft.ts` mirrors the backend's `ScenarioReadinessRules`: `draftIssues` (every missing field and rule as
  `{ section, path, message, severity }`), `sectionState` (*Vacío* / *Incompleto* / *Completo* per section of the
  summary; empty *Inversión* and *Costos* only warn, empty *Ingresos* blocks) and `fieldIssue` (marks a field). The node
  rule (useful life 0, start-up after the horizon) reads `lifespanInMonths`/`startupDate` from the configuration's nodes.
- Saving with missing items of the configuration shows a yellow *Guardado como borrador. Falta completar: …*; red is only
  for real failures. **A2:** items corrected on a node (`fixIn: 'NODE'`: useful life 0, start-up after the horizon) do
  not make it a draft: the save is published (*Configuración económica guardada. Para simular, falta corregir N dato(s)
  en los nodos…*) and the page lists them apart, from the scenario's `readinessErrors`, under *Falta corregir en los
  nodos de la versión* with a *Corregir en Cadena de valor* link (`versionOperationPath`). They disappear when the node
  is corrected, with no new save (`configurationSaveNotice`, `nodeIssues`, `configurationReady` in `economicDraft.ts`).
- `simulateBlockedReason` also uses the scenario's `ready`; *Simular* is disabled with the reason, and the simulation
  dialog lists `data.missing` when the backend answers `400 SCENARIO_INCOMPLETE` (`getScenarioIncomplete`).
- The configuration header says *Última simulación: Al día* and *Configuración: Completa/Incompleta* apart; the scenario
  list adds a *Configuración incompleta* chip next to the simulation status (`configurationStatusView`).
- New volume rules default the commercial unit to **Mt**, with the hint *Mt = millones de toneladas (cantidad anual)*.
- **Comparison name.** «Comparar escenarios» has an optional «Nombre de la comparación» field (`SelectionPanel`, max `COMPARISON_NAME_MAX` = 120, trimmed, placeholder = the default name «Version_A · Escenario base vs Version_B · …», cut to 120 without «…»); a blank field sends that default name; `toRequest(ids, choices, name)` sends the name only when not blank, and the result page title shows it. The screen's h1 is «Comparaciones de escenarios» (the panel button stays «Comparar escenarios»).
- **Info box next to a title.** `ui/InfoPopover` (the «Más información» «i» button, 44px, with a non-modal region box up to 24rem; click/Enter/Space open it, Escape/second click/click outside close it) goes in `PageHeader`'s `titleAccessory`. Used by «Comparar escenarios» (tanda S15); `comparisonsLayout-browser.mjs` covers it.
- **`PageHeader` `helpText`.** A long explanation of a screen goes in `helpText` (the «Más información» box next to the title) instead of `description`; a one-line description that names the screen stays a `description`. Used by Comparar escenarios, Simulación de escenarios, Escenarios de la versión, Gestión de usuarios and the organization's team (`pageHelp-browser.mjs`).
- **Every page explanation is a `helpText`.** Inicio, Proyectos, Versionado, Mis organizaciones, Gestión de organizaciones and Equipo del proyecto joined the screens of S15/S17; data under a title (the project's name, dates) and notices stay visible (`pageHelp-browser.mjs`).
- **Versionado and Configuración de escenarios** now carry a `helpText` «i» box too (the project's name stays under the title in Versionado); `pageHelp-browser.mjs` covers both.
- **Configuración de escenario** has its `helpText` «i» box next to the title; the page's Guardar / Descartar cambios portal buttons stay in the header, after it in Tab order (`pageHelp-browser.mjs`).

## Public landing

Run `npm run dev` and open the root URL. The public page, including `/#caso`,
`/#planes` and `/#nosotros`, uses the same production build as the app.
Keep the SPA fallback to `index.html` for deep links and the existing API proxy.
**Ingresar** loads `/login`. The app takes authenticated users to `/app`.

The public example in `src/landing/caseData.ts` contains illustrative coordinates
and three previously evaluated alternatives for 2031. Selecting a node or scenario
is local to the page. The 2D/3D views load the existing MapLibre editor map on
demand. They use OpenStreetMap tiles and require WebGL. The diagram works without
either. Drag nodes or move them with the arrow keys. Hover, tap or focus a node
to inspect its role. Reset restores the layout and keeps the selected scenario. No project API or sign-in is required.

The contact form opens an email draft to consultas@enerscope.org. The visitor
sends it from their mail app. Set `VITE_GA4_MEASUREMENT_ID` at build time to
enable the optional GA4 tag. The three events (`demo_cta_click`,
`investment_case_click`, `demo_email_draft`) pass only `cta_location`.
Count inquiries from incoming mail and completed demos from actual meetings.
