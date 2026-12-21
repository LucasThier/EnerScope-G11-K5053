# Considerations & expectations

A running log of decisions, assumptions and things future work should keep in
mind. **Read this before making changes, and append to it when you introduce
something non-obvious.** Keep entries concise, dated, and human-readable.

Format: `- YYYY-MM-DD — <note>` (newest at the bottom of each section).

## Standing rules

- **The backend is the source of truth when a wireframe and the backend
  disagree.** Never implement something in the frontend that contradicts a
  security or design decision already taken in the backend. Adjust the frontend
  to what the backend actually allows, and record the mismatch as a separate
  note here so the team can decide whether to reopen that decision — do not
  reopen it on your own. Example: wireframe `1a` shows a self-service "Crear
  cuenta" tab, but `SecurityConfig` deliberately keeps `POST /auth/register`
  behind `hasRole("ADMIN")` because accounts are created by admins and
  organization owners. The login screen must therefore ship without a
  self-registration path.

## Current expectations

- The `User` model carries `mail`, `firstName`, `lastName`, `passwordHash`, a
  `platformRole` (`ADMIN`/`USER`) and an optional `jobTitle` — plus `BaseEntity`
  audit fields. There is still **no phone number**. The seeded
  `admin@enerscope.org` is an `ADMIN`. `platformRole` is the app-wide role;
  organization/project membership roles are scoped and separate. `jobTitle` is
  descriptive only and never affects authorization.
- Authentication is **stateless** (JWT). There is no session table, but every
  authenticated request loads the user by the token's `sub`: a deactivated or
  missing account is refused (`401`) and the platform role comes from the
  database, not from the token. There is still no per-token revocation — see
  the 2026-11-14 log entry.
- Flyway owns the schema; Hibernate runs in `validate`. The H2 profile used by
  tests disables Flyway and lets Hibernate build the schema — keep entities
  portable enough for both, or adjust the test profile deliberately.
- The frontend now has the **auth portal**: an `AuthProvider`/`useAuth`
  (login/register/logout/refresh + role state), reusable `LoginForm`/
  `RegisterForm`, role-gated routes and admin/user panels. Design tokens live in
  `src/index.css` under Tailwind v4 `@theme` (brand greens and the ink ramp, from
  the logo); reuse `bg-brand-*`/`text-ink-*` instead of raw hex. Tailwind only;
  no hand-written CSS beyond those tokens. **The page is `ink-50`, the sheets on
  it (cards, the chrome, the form controls) are white, and brand green is an
  accent, never a surface** — primary buttons, links and the active nav item
  only, with **one exception: the sidebar rail is green** (`--color-sidebar`
  `#114636`, the same in both themes, own `sidebar-*` tokens; see the
  2026-11-23 entry). **`ink-500` is the floor for text** (5.69:1 on white in the light theme;
  the dark theme restates the ramp and the floor holds there too); `ink-300` and
  `ink-400` are for borders, decorative icons and placeholders. White text needs
  `brand-800` or darker. Type hierarchy comes from size and weight, and
  spacing stays on the 4px grid — the full rules are in
  [`frontend/README.md`](../frontend/README.md) → Conventions.
- The design tokens are **two themes of one system**: every token is declared
  under `@theme` and restated under `html[data-theme='dark']`, keeping its
  **role** and changing only its **value**. Beyond colour they cover shape
  (`--radius-control`, `--radius-card`), control height (`--spacing-control`,
  `--spacing-control-compact`) and elevation (`--color-shadow`,
  `--shadow-raise`, `--shadow-float`). The accessibility bar for the whole app
  is **WCAG AA: 4.5:1 for text, 3:1 for non-text UI**; the one border that
  carries that 3:1 contract itself is `--color-control-border`, which is
  deliberately the same value in both themes. The sign-in screen has its own
  `auth-*` namespace and a panel that stays a light surface in both themes.
- **Forms and dialogs are assembled from `src/components/ui`**, not hand-rolled:
  `Field`/`useField` + `TextField`/`TextArea`/`SelectField` for inputs,
  `SearchField`/`FilterSelect` for filters, `Button`, `Card`, `Modal` +
  `ModalFooter`, `Alert`. They are what guarantees the labelling, the
  `aria-describedby`/`aria-invalid` wiring, the focus trap and the single set of
  control heights. Add a variant to the component rather than a one-off in a
  screen.
- The signed-in sidebar has **two modes and no preference**: at **`80rem`
  (1280px) and wider it is always a fixed column** — full height, the logo
  inside it, the top bar to its right, the content pushed — and **below `80rem`
  it is a drawer** under the top bar, opened from the hamburger (*Abrir/Cerrar
  menú*) or `Ctrl`/`Cmd`+`B`, with a scrim, a `Tab` trap, `inert` while closed,
  and closed by `Escape`, a press outside, any navigation or crossing `80rem`.
  There is no pin, no desktop overlay and no auto-open (2026-11-23; why `80rem`
  and not `64rem` is in that entry). The decision is the pure
  `hooks/sidebarMode.ts`. Exactly one leaf is highlighted as current
  (`activeLeaf`). `useNavigationTree` **hides** the sections the caller cannot
  reach.
- **Membership has four independent role scopes** (platform, organization,
  project and — on top of project membership — version), belonging to the organization is a prerequisite for belonging to one
  of its projects, and an organization's last owner / a project's last
  administrator cannot be removed or demoted — **not even by a platform
  admin**. See [`domain-model.md`](domain-model.md) → *Membership rules*.
- The frontend has a **test runner**: `npm test` (the built-in `node:test`, no
  dependency; 157 tests on 2026-11-15). The bar for a frontend change is
  `npm test`, `npm run build` (type-check) and `npm run lint`; screens that no
  unit test reaches stay on the manual checklist in
  [`testing.md`](testing.md) → *Manual verification (frontend)*. If the menu
  changes on purpose, regenerate `tests/permissionsNav.golden.json` with
  `RECORD_PERMISSIONS_GOLDEN=1 npm test` and review the diff.

## Pending

- **"Limpieza de datos tras las pruebas" (not started; nothing has been
  measured or deleted).** When testing is over, the test database has to be
  cleaned of what the tests left behind:
  - versions whose parent belongs to **another project**;
  - orphan `version_member` rows (no longer pointing at a live version, user or
    project membership);
  - test users, projects and data, such as the `verif-` and `carga500`
    families.
  - **Order of work.** First **read-only measurement queries** (counts and
    samples per category above, no `UPDATE`/`DELETE`), reviewed before anything
    else. Only then a **reviewed cleanup script** that runs inside a
    transaction and ends in **`ROLLBACK` by default** (committing is an explicit
    edit of the script, not a flag left on by accident), and only after a
    **backup** of the database taken beforehand.
  - Not done here: the queries and the script do not exist yet, so the
    criteria for "orphan" and for what counts as test data (name prefixes
    included) are still to be confirmed against the real data before writing them.

### Deuda de escenarios

Open items of the Version / Scenario work (branch `feature/escenarios-por-version`). Nothing here is done; each one
points at the dated entry of the [Log](#log) (2026-11-22, *Version / Scenario work*) that explains it.

- **E7, "contract", not done.** The `version_id` columns of `economic_configuration`, `economic_draft`,
  `scenario_draft`, `economic_evaluation`, `economic_job` and `scenario_comparison_item` are still written together
  with `scenario_id` (double write) and `scenario_id` is still nullable; `findByVersionId…` repository methods remain
  "only for tests and E7". Entries *E3*, *E4a*, *E4b*.
- **Logical deletion of versions** is a pending product decision: `DELETE /version/{id}` is physical (refused with
  `409` when it has jobs, evaluations or saved comparisons). Entries *E6* ("Correction found in E6b") and *E6c*.
- **The Simulador can save comparisons** (it holds `EDIT_PROJECT`); making it preview-only is a product decision and
  needs the version capability in the save check. Entry *E6* ("Who may save").
- **Duplicating with several verticals:** it needs the vertical rights of every rule it copies, so a one-vertical
  Editor may get a `403`. To be confirmed. Entries *E4b* and *E5* ("Not done").
- ~~**The `frontend/tests/*-browser.mjs` scripts are out of date**~~ Resolved on 2026-11-29 (tanda B, at the end of
  this file). Entry *E5* ("Not done").
- **"Desactualizado" does not say why** (its own configuration or its version's nodes changed): the screen shows a
  combined message ("La base cambió: revisá este escenario."). If it must be exact, the API needs an extra field. Entry *E5*.
- **The start-up date cannot be cleared with `null`** (edits keep the stored value when the field is absent); an
  explicit flag such as `clearStartupDate` is proposed, not implemented. Entry *E3b*.
- **Test-data cleanup** (see "Limpieza de datos tras las pruebas" above) is still not started, and the
  **cross-project comparisons** cleanup (`docs/sql/cross-project-comparisons.sql`, dry run with `ROLLBACK`) has never been
  run against real data. Entry *E1*; usage in `docs/scenario-comparison.md`.
- **Other endpoints that return entities** still fail with `spring.jpa.open-in-view=false`; the flag stays at its
  default `true` until they return DTOs (see the "Debts still open" and `GET /version/{id}` entries of 2026-11-15).
  `GET /version/{id}` itself returns a DTO since 2026-12-02 (*Read performance*).
- **Scenario status is recomputed on every listing** (and polled every 2.5 s while simulating): the largest read cost
  left after 2026-12-02 (*Read performance*, last point).

## Log

- 2026-07-03 — Initial scaffold: backend (auth/users/sessions/JWT/health),
  minimal frontend, docs, Docker, Flyway migration, admin seeder, tests.
- 2026-07-03 — Logging goes through the `AppLogger` interface; console output is
  the default (`ConsoleAppLogger`). Levels are configurable via `.env`
  (`LOG_LEVEL_APP`, `LOG_LEVEL_ROOT`).
- 2026-07-03 — Surefire loads Mockito as an explicit `-javaagent` (future JDKs
  disallow self-attaching); `maven-dependency-plugin` exposes the jar path.
- 2026-07-10 — Bulk user registration: `POST /users/bulk` (multipart `file`)
  parses a CSV, generates a strong password per row (`PasswordGenerator`,
  `SecureRandom`) and returns a `mail,password` CSV (`credentialsCsv`) plus a
  per-row failure list. Plaintext passwords are returned **once** in the
  response and never persisted; whoever calls the endpoint is responsible for
  distributing them securely. The endpoint is under `/users/**`, so it is
  **authenticated** (no `/auth` permitAll). As of 2026-08-30 this global endpoint
  was **removed** and replaced by an organization-scoped bulk endpoint (see that
  log entry). CSV parsing/writing uses a small in-repo helper
  (`common/CsvUtil`) instead of a new dependency; input is read fully into
  memory (fine for expected list sizes, bounded by Spring's multipart limits).
- 2026-07-10 — Backend packages reorganised **by feature, then by layer**.
  Feature packages with several classes now split into `controller`, `service`,
  `repository`, `model`, `filter`, `dto` subpackages (`user`, `auth`,
  `session`); the shared top-level `dto/` package was removed and each feature
  owns its DTOs (`user/dto`, `auth/dto`). The former `dto/session/*` records are
  now `auth/dto` (they belong to the auth endpoints). Single-class / infra
  packages (`jwt`, `health`, `money`, `seed`, `logging`, `util`, `common`,
  `config`) stay flat to avoid needless nesting. Convention documented in
  `AGENTS.md`; add new classes to the matching layer subpackage of their
  feature.
- 2026-07-10 — Added `AuthControllerTest` (`@WebMvcTest` + real
  `SecurityConfig`/`AuthFilter`, mocked services) covering register/login/
  refresh/logout, including validation (`400`), domain errors (`400`) and
  refresh failures (`401`). Test suite is now 44 cases. Introduced
  [`docs/testing.md`](testing.md) as a **test catalog** (class, type, per-case
  "what it verifies") and made keeping it in sync a Definition-of-done item in
  `AGENTS.md` — update it in the same change as any test add/remove/rename.
- 2026-08-22 — SCRUM-35 (ABM de Organización): added `organization/{model,
  repository,service,controller,dto}` following the `user`/`auth` layering,
  with `V3__create_organization_tables.sql` (`V2` is already taken twice by
  `V2__create_all_tables.sql`/`V2__create_nodes.sql`, so new migrations start
  at `V3`). Modeling decisions:
  - `OrganizationMember` is a join **entity** between `Organization` and
    `User` (not a direct `@ManyToMany`) because membership needs its own
    roles/permissions.
  - `OrganizationMemberRole` belongs to exactly one `OrganizationMember` (not
    a shared role catalog) — each membership owns its own role instance(s),
    per the provided class/ER diagrams.
  - The "add member" endpoint (`POST /organizations/{id}/members`) takes only
    `userId` + `memberType` (enum `OWNER`/`MEMBER`). The role's `name` and
    `permissions` are derived server-side from a fixed
    `memberType → permissions` map in `OrganizationService`
    (`OWNER` → `MANAGE_ORGANIZATION` + `VIEW_ORGANIZATION`, `MEMBER` →
    `VIEW_ORGANIZATION` only). There is **no API yet** to define a custom role
    name or a custom permission set — if that's needed later, extend
    `AddOrganizationMemberRequestDTO` instead of hardcoding more types.
  - `OrganizationMemberType` (`OWNER`, `MEMBER`) and
    `OrganizationMemberPermission` (`MANAGE_ORGANIZATION`,
    `VIEW_ORGANIZATION`) are intentionally minimal — the class diagram didn't
    pin concrete values, so these were chosen as the smallest set covering the
    ticket's scope. Extend them (with a migration, since permissions are
    persisted as strings) if a future ticket needs finer-grained roles.
  - Creating an organization does **not** auto-add the creator as a member —
    the ticket lists "create organization" and "add user" as separate steps,
    so that's how they're implemented. Revisit if product wants the creator
    to become `OWNER` automatically.
  - `Project` only has `name`/`description`/`organization` for this ticket —
    `members`/`versions` from the class diagram belong to a later
    ticket/module and were deliberately left out.
  - `(organization_id, user_id)` has a DB-level unique constraint (and a
    matching `@UniqueConstraint` on the entity) in addition to the
    application-level `existsByOrganizationIdAndUserId` check, mirroring how
    `app_user.mail` enforces uniqueness at both levels.
  - `gen_random_uuid()` (used by `id DEFAULT` on every new table) needs no
    extension: it's a PostgreSQL core builtin since v13, and
    `docker-compose.yml` pins `postgres:16-alpine`. Same as the pre-existing
    `V1`/`V2` migrations, which already rely on it without a `CREATE
    EXTENSION`.
- 2026-08-22 — Project ABM: moved `Project` out of
  `organization/` into its own `project/{model,repository,service,controller,
  dto}` package (new `ProjectService`, `ProjectController`), and added
  `project/model/{ProjectMember,ProjectMemberRole}` +
  `project/model/enums/{ProjectMemberType,ProjectMemberPermission}`, mirroring
  the `organization/` membership pattern from SCRUM-35. Migration
  `V4__create_project_member_tables.sql` (`V3` was already taken by the
  organization tables). Modeling decisions:
  - Project creation moved from `POST /organizations/{organizationId}/projects`
    to `POST /projects` (with `organizationId` in the body): now that `Project`
    has its own ABM (members with roles), it stands as a top-level resource
    instead of staying nested under `/organizations`. `OrganizationService`/
    `OrganizationController` no longer own project creation; `projectRepository`
    was removed from `OrganizationService`. `Organization.addProject` still
    exists as the domain method `ProjectService` calls (same relationship
    `OrganizationService.addMember` has with `Organization.addMember`).
  - `Project.members: List<ProjectMember>` was added (`@OneToMany
    mappedBy="project"`, cascade `ALL` + orphan removal), same shape as
    `Organization.members`. This is the field the class diagram already showed
    on `Project` but SCRUM-35 deliberately left out as future work.
  - `ProjectMemberType` is `ADMIN`/`EDITOR` — different vocabulary from
    `OrganizationMemberType`'s `OWNER`/`MEMBER` on purpose, per the ticket's
    own wording ("admin"/"modificador").
  - `ProjectMemberPermission` has **three** values (`MANAGE_PROJECT`,
    `EDIT_PROJECT`, `VIEW_PROJECT`) — one more than
    `OrganizationMemberPermission`'s two. This was needed so `EDITOR` gets an
    actual "can modify" permission distinct from `ADMIN`'s "can manage
    membership" permission; with only two values (mirroring organizations
    exactly) `EDITOR` would have ended up view-only, which contradicts the
    role's name. Mapping in `ProjectService`: `ADMIN` → all three, `EDITOR` →
    `EDIT_PROJECT` + `VIEW_PROJECT`. Same as organizations, there is no API yet
    to customize this mapping.
  - Same as `organization_member`, `(project_id, user_id)` has a DB-level
    unique constraint plus an application-level
    `existsByProjectIdAndUserId` check.
  - Versions/scenarios (`Version`, `NodeChange`, `ConnectionChange`) and
    project export remain explicitly out of scope for this ticket — not
    modeled, not stubbed. (A minimal `Version` entity was added afterwards;
    see the entry below.)
- 2026-08-22 — Minimal `Version` entity: added `version/{model,repository,
  service,controller,dto}` with only `name`, `project` (`@ManyToOne`) and
  `parentVersion` (self-reference `@ManyToOne`, nullable). Migration
  `V5__create_version_table.sql` — a single table, no join tables, no enums.
  `Project.versions: List<Version>` + `Project.addVersion(...)` added,
  mirroring `Project.members`/`addMember`. Modeling decisions:
  - No dedicated `creationDate` field — reuses `createdAt` inherited from
    `BaseEntity`, like every other entity in the codebase (`User`,
    `Organization`, `Project` don't redeclare it either), even though the
    class diagram lists `creationDate` as an explicit attribute of `Version`.
  - Endpoint stays nested: `POST /projects/{projectId}/versions` (not
    promoted to a top-level `/versions` resource like `Project` was). Unlike
    `Project`, this minimal `Version` has no sub-resource of its own yet
    (no "add X to version" endpoint) to justify promotion — revisit if/when
    one is added.
  - `VersionService.createVersion` rejects a `parentVersionId` that resolves
    to a version belonging to a different project than the one being created
    under (`IllegalArgumentException`, same style as every other domain
    validation in the codebase).
  - **Explicitly still out of scope**, and blocked on the same two issues
    already documented above: `nodeSnapshot`/`connectionSnapshot`
    (`VersionXNode`/`VersionXConnection` join tables) and
    `nodeChanges`/`connectionChanges` (`NodeChange`/`ConnectionChange`).
    Investigation found `node/model/NodeChange.java` and
    `node/model/ConnectionChange.java` are plain classes — no `@Entity`, no
    `@Id`, not persistable despite carrying JPA annotations — and that
    `node/`'s migrations have a Flyway version collision
    (`V2__create_all_tables.sql` and `V2__create_nodes.sql` both claim
    version `2`, which `spring.flyway.locations=classpath:db/migration`
    would load together against a real Postgres; the H2 test profile never
    exercises this because it disables Flyway). Neither is fixed by this
    change; both must be resolved before a `Version` with real node/
    connection snapshots can be built.
- 2026-08-30 — Platform roles + auth portal. Added `PlatformRole` (`ADMIN`/
  `USER`) to `User` (`V7__add_platform_role.sql`; column defaults `USER`, the
  default admin mail is promoted to `ADMIN`, and `AdminSeeder` now seeds the
  admin as `ADMIN`). The access-token gained a `role` claim; `AuthFilter` maps it
  to a `ROLE_*` authority so `SecurityConfig`/method security can gate on it.
  Decisions:
  - **Registration is no longer self-service.** `POST /auth/register` now
    requires an `ADMIN` (returns the created `UserSummaryDTO`, **not** a session —
    the admin stays logged in), and `POST /users/bulk` is likewise `ADMIN`-only.
    `RegisterRequestDTO` gained an optional `role` (admins can mint admins;
    defaults to `USER`; bulk always passes `USER`).
  - **Org-owner registration:** `POST /organizations/{id}/users` creates a
    `USER` account and adds it to the org as a `MEMBER`. Authorized for platform
    admins or an `OrganizationMember` with `MANAGE_ORGANIZATION` (checked in
    `OrganizationService` via `AuthUtil.currentSession()` + a new
    `findByOrganizationIdAndUserId`). Added `ForbiddenException` → HTTP `403` in
    `GlobalExceptionHandler`, and `SecurityConfig` now returns the `ApiResponse`
    envelope for `401`/`403` (auth entry point + access-denied handler).
  - `NewSessionDTO` now embeds a `UserSummaryDTO` (id/mail/name/role) so the
    frontend gets identity + role at login/refresh without decoding the JWT.
  - **Frontend:** `react-router-dom` added; `AuthProvider`/`useAuth`, reusable
    `LoginForm`/`RegisterForm` (the latter drives both the platform-admin and
    organization flows via props), `ProtectedRoute`/`RoleRoute` guards, and
    `AdminPanel`/`UserPanel`. Brand design tokens in `src/index.css` (`@theme`).
  - **Carries the migration prerequisites so this PR merges independently** of
    the migration-fix PR (`fix/migration-collision-check`), in any order: it
    removes the duplicate `V2__create_all_tables.sql` and adds the
    `well.surface` fix as `V6` — the same identical changes as that PR, so git
    merges them cleanly whichever lands first. This branch also adds
    `V7__add_platform_role.sql`. `V2__create_nodes.sql` is the surviving `V2`
    (matches the `@Inheritance(JOINED)` node entities).
  - Pre-existing gap noticed: `docs/testing.md` never catalogued the `node.*`
    and `strategyCost.*` test classes, so its total trails the actual `mvn test`
    count. Left as-is to keep this change scoped; worth a dedicated catalog
    reconciliation.
- 2026-08-30 — Bulk registration is now organization-scoped only. Removed the
  global `POST /users/bulk` (and `UserController`, `BulkRegistrationService`, the
  `user/dto` bulk records) and replaced it with
  `POST /organizations/{id}/users/bulk` (`OrganizationBulkRegistrationService`,
  bulk DTOs moved to `organization/dto`). Each CSV row creates a regular platform
  `USER` and adds them to the path organization as a member; an optional `role`
  column (`OWNER`/`MEMBER`, default `MEMBER`) sets the membership type.
  Authorization reuses the single-user path's rule (platform admin or org member
  with `MANAGE_ORGANIZATION`), extracted to the public
  `OrganizationService.assertCanManageUsers`; the member-type→permissions map is
  exposed via `OrganizationService.defaultPermissionsFor`. `PasswordGenerator`
  stays in `user/service` (reused cross-feature, like `UserService`).
- 2026-09-01 — Visual editor backend (SCRUM — módulo editor de diagrama). Prepares
  the backend for the canvas/map editor. Decisions:
  - **Two positions per node.** `NodeGraphData`'s previous single `coordinates`
    field was replaced by two `@Embeddable` value objects: `GraphPosition`
    (`graph_x`/`graph_y`, the abstract diagram-canvas position) and
    `GeographicalPosition` (`longitude`/`latitude`, the real-world position for
    the MapLibre 2D/globe view). Both nullable and independent. Migration
    `V10__split_node_graph_position.sql` (adds the 4 columns, migrates the old
    `x_position`/`y_position`, drops the 3 old columns; the old single
    `coordinates` value has no meaningful lng/lat mapping and is dropped).
  - **`id` vs `identityId`.** Confirmed with the class diagram: `id` is the table
    PK; `identityId` is the cross-version identity (same real node across
    versions). **Within a version, connections reference nodes by `id`** (that's
    what `addConnectionToVersion` validates and what the diagram read exposes) —
    identity-based referencing is reserved for the cross-version diff/merge work.
  - **Diagram read model.** `GET /version/{versionId}/diagram` returns a flat
    `DiagramDTO { versionId, nodes[], connections[] }` built from the version
    snapshot, so the API never serialises lazy JPA associations or the diff
    history. The canvas renders from this; per-type node detail beyond the common
    fields is a follow-up.
  - **Move persistence.** `PATCH /version/{versionId}/node/{nodeId}/position`
    updates a node's graph and/or geographical position in place **without**
    recording a `NodeChange` (a drag is presentation, not a structural edit).
    The full-node `PATCH /version/{versionId}/node/{nodeId}` still exists for
    structural edits.
  - **Project → versions navigation.** Added `GET /projects/{projectId}/versions`
    (`VersionSummaryDTO` list) so the editor can pick a version to open.
  - **Bug fixed:** `ProjectService.saveVersion` ended with
    `throw new UnsupportedOperationException(...)` after persisting, so
    `POST /projects/{projectId}/version` always returned `500`. It now returns the
    created version.
  - **Docs were stale:** `domain-model.md` claimed the version node/connection
    snapshots and `NodeChange`/`ConnectionChange` were "not modeled" and that a
    Flyway `V2` collision blocked them. Both were already resolved by the merged
    `version_module`; the docs were corrected in this change.
  - **Still out of scope (separate versioning module):** snapshot-every-N-versions
    and the diff engine's merge semantics. The base editor only needs a version to
    own its nodes/connections, which it does.
- 2026-08-30 — Added `GET /organizations` (list): a platform ADMIN gets every
  organization (`findAll`), any other user gets the ones they are a member of
  (`findDistinctByMembers_User_Id`). Drives the frontend org picker. `POST
  /organizations` (create) stays open to any bearer for now; the admin UI is the
  only surface that exposes it. Frontend: the two separate create-user forms were
  merged into **one** `RegisterForm` with an optional `OrganizationPicker`
  (select an existing org or create one inline) — empty selection creates a
  platform user, a selected org registers the user into it. The signed-in shell
  is now `AppLayout` with a role-aware `Sidebar` (admins: Users + Organizations;
  regular users: Workspace); `PanelLayout`/`AdminPanel`/`UserPanel` were removed.
- 2026-09-08 — Groundwork for the Vistas module (SCRUM-158/159/160). Three
  changes, scoped deliberately narrow:
  - **`User.jobTitle`** (`V7__add_job_title.sql`, nullable `VARCHAR(120)`).
    Optional on both registration DTOs and surfaced through `UserSummaryDTO`, so
    the top bar renders the user's title from the login/refresh payload with no
    extra call. It is **not** a JWT claim: `POST /auth/refresh` reloads the user
    from the database, so the claims did not need to change.
  - **`GET /organizations/{id}/members`** — readable by a platform admin or any
    member of the organization via the new
    `OrganizationService.assertCanViewOrganization`, which is deliberately more
    permissive than `assertCanManageUsers`: listing who has access is not a
    management action. `OrganizationMemberDTO` gained `firstName`, `lastName`,
    `jobTitle` and `active` (additive — the two existing POST responses simply
    return more fields).
  - **`GET /projects`** with an optional `?organizationId=`. Visibility follows
    **project** membership, not organization membership: a user in the org but
    not on the project does not see it. One endpoint serves both the top bar's
    project picker and the Projects screen's org filter. It returns
    `ProjectSummaryDTO` built by a JPQL projection with a `COUNT` subquery —
    `Project.organization` and `Project.members` are lazy, so mapping entities
    would have meant a `LazyInitializationException` outside a transaction plus
    an N+1 on the member count. `ProjectDTO` is untouched and stays the create
    response.
  - **Fixed `ProjectService.saveVersion`**, which persisted the version, linked
    it to the project and *then* threw `UnsupportedOperationException` — so the
    endpoint always answered `500` with the data already committed, and retries
    produced duplicate versions. It now returns the version and is
    `@Transactional`, making the insert and the project link one unit.
    `VersionService.saveVersion` is unannotated and joins that transaction.
  - Deliberately **out of scope**, each its own card: batch user creation from
    the UI (`POST /organizations/{id}/users/bulk` already exists and takes a
    multipart CSV — decide CSV vs. a JSON variant once that screen is designed);
    `PATCH`/`DELETE` for users and projects (the ABM screens show edit/delete
    actions with no endpoints behind them); an `INVITED` membership state (the
    Users screen shows Activo/Invitado/Suspendido but `BaseEntity.active` is a
    boolean, so only Activo/Suspendido are representable); and the "rol en la
    cadena de valor de GNL" field from the new-user modal, which has no backend
    concept at all.
  - Known debt left untouched on purpose: `VersionController.getVersion` and
    `POST /projects/{id}/version` return the raw `Version` **entity**, so Jackson
    serialises `nodeSnapshot`, `connectionSnapshot`, both change logs and the
    whole `parentVersion` chain. It does not fail today only because
    `spring.jpa.open-in-view` is left at its default (`true`). Now that
    `saveVersion` actually returns, that payload is real — a `VersionResponseDTO`
    is worth its own card. Also: `V6__add_platform_role.sql` has a `-- V7:`
    header typo, `common/EntityNotFoundException.class` is a compiled file
    committed under `src/main/java`, and `Version` is annotated with Spring's
    `@Lazy`, which does nothing on a JPA entity.
  - `docs/testing.md` was updated with the 24 new cases only. Its totals still
    trail `mvn test` by 24 cases for the pre-existing reasons noted above (the
    `node.*`/`strategyCost.*` classes are uncatalogued, a
    `version.controller.VersionControllerTest` is catalogued but does not exist,
    and `VersionServiceTest`/`MoneyAmountTest` counts drifted). Reconciling the
    catalog is still a separate task.
- 2026-09-08 — SCRUM-158: the signed-in shell (top bar + sidebar) now follows the
  product design.
  - **Brand tokens re-anchored** in `src/index.css` — `brand-500 #4CAF50`,
    `brand-900 #1B5E20`, `ink-800 #232B33`, `cream #FAF3E0`. The two brand
    anchors are Material Green 500/900, so the intermediate steps are that
    canonical ramp rather than invented values; `ink` keeps a single blue-tinted
    hue through the scale. Same three families and the same token names as
    before — **always extend the theme here, never introduce raw hex.**
  - **`Button` primary moved to `brand-700`.** White text on `brand-500` is
    2.8:1, under the 4.5:1 WCAG AA requires; `brand-700` is 4.6:1. The tokens
    themselves are untouched — only which one the primary variant uses.
  - **Layout restructured**: the top bar now spans the full width with the
    sidebar beneath it, matching the design. Previously the sidebar was a
    full-height column and the header only covered the content area.
  - **UI copy is in Spanish; identifiers, file names and route paths stay in
    English.** A URL is closer to an identifier than to copy, so `/projects`
    rather than `/proyectos` — a deliberate departure from the wireframe, which
    shows Spanish URLs. The auth and admin pages still have English copy: only
    the shell was migrated, the pages are their own cards.
  - **Active project** resolves URL → stored preference → first project, via
    `ActiveProjectProvider`. The URL branch reads `PROJECT_ROUTE_PATTERN`
    (`/projects/:projectId/*`); no such routes exist yet, so today the stored
    preference decides, and the branch starts working when SCRUM-160 adds them,
    with no change to the provider.
  - **Sidebar lists all eight sections, but the seven without a page render
    locked** (`aria-disabled`, no link, a padlock, and a lighter weight than a
    navigable entry — see the 2026-09-08 entry for why they are no longer
    dimmed). Showing the shape of the product is intentional; linking to pages
    that do not exist is not. Platform
    admins additionally get an "Administración" group with the existing
    `/admin/users` and `/admin/organizations` — those are not in the wireframe
    but are live functionality that would otherwise become unreachable.
  - The notification bell from the design was **left out**: nothing in the
    backend produces notifications, and an icon that does nothing is a false
    affordance. Same reasoning for "Configuración" in the user menu.
  - `RoleBadge` lost its only caller when the old top bar was replaced. Left in
    place rather than deleted — the users screen (SCRUM-159) may want it — but
    it is dead code until then.
  - The frontend still has **no test setup** (no `test` script, no vitest/RTL),
    so this shipped on `npm run build` type-check plus `npm run lint`, as
    `AGENTS.md` allows. Introducing the harness deserves its own card.
  - Verified manually against a preview session in the browser: palette, both
    sidebar states, the user menu, and the "Proyectos no disponibles" fallback
    the switcher shows when `GET /projects` cannot be reached.

- 2026-09-08 — UX pass over the SCRUM-158 shell, aimed at analysts who sit in
  the tool for hours: legibility over decoration.
  - **The logo is the real artwork.** `src/assets/logo.png` replaces the
    hand-drawn SVG approximation in `Logo.tsx`. The source JPEG had the cream
    background baked in, so it was cropped to the mark and keyed to
    transparency (the semi-transparent edges were un-multiplied, otherwise the
    antialiased outline keeps a cream halo on a white header). Recomposited
    over the original cream it differs by 2.33/255 on average, so the alpha
    extraction is faithful. Sized by height only (`h-8` in the top bar, `h-12`
    on sign-in) with `width`/`height` set from the artwork, so it can neither
    be squashed nor shift the layout while loading.
  - **The base surface is white; cream is gone.** The `--color-cream` tokens
    were deleted rather than redefined to `#fff` — a token named `cream`
    holding white is a trap for whoever reads it next. Brand green is now an
    accent only (primary buttons, links, active nav); every other surface,
    border and text comes from the ink ramp. Cards are separated from the page
    by their border, not by a tinted background.
  - **Contrast is WCAG AA across the shell.** Audited every text/background
    pair in `TopBar`, `Sidebar`, `UserMenu` and `ProjectSwitcher`: ten failed,
    all of them pre-existing. The systematic cause was `ink-400` (3.44:1) used
    as secondary text, so **`ink-500` (5.69:1) is now the floor for text** and
    `ink-300`/`ink-400` are reserved for borders, decorative icons and
    placeholders. The primary button was also below AA — `brand-700` gives
    4.12:1 under white, and a 14px semibold label is not "large text" — so it
    moved to `brand-800` (5.13:1), hover `brand-900`.
  - **Locked sidebar entries keep full contrast.** They were `ink-300`
    (2.06:1) and unreadable, which matters because seven of the eight sections
    are locked. WCAG exempts disabled controls, but these are a map of the
    product rather than dead controls, so they went to `ink-500` and the state
    moved to a padlock plus a lighter font weight. A padlock rather than a
    "Pronto" badge: it promises no date, keeps a constant width next to long
    labels like "Mapa de la Cadena de Valor", and still works on the collapsed
    rail as a small badge over the icon.
  - **The `ProjectSwitcher` trigger is ink, not green.** It names the current
    context rather than offering an action, and at `brand-700` it was 4.12:1
    anyway. Green stays on the selected row inside the menu, where it means
    "this one".
  - **Type scale and spacing were regularised.** Four steps (page title,
    section title, body, uppercase label) so hierarchy comes from size and
    weight instead of colour — most visible on `WorkspacePage`, where label and
    value were both `text-sm` separated only by a colour that failed contrast.
    Spacing snapped to the 4px grid; the half steps (`py-2.5`, `gap-1.5`) sit
    on a 2px grid and drifted. The top bar's horizontal padding is now 24px so
    the logo shares a vertical axis with the sidebar icons.
  - **Known gaps, deliberately left.** `TextField`'s border is `ink-200`
    (1.48:1), below the 3:1 that WCAG 1.4.11 asks of a control's boundary, and
    its placeholder is `ink-400` (3.44:1) — raised from `ink-300`, but a
    placeholder that fully clears AA reads as a filled value. Both are outside
    the four components this pass audited and deserve their own decision.
  - Verified with `npm run build` and `npm run lint`, plus before/after passes
    in the browser over the dashboard, the sign-in page, the admin users page
    and both sidebar states.

- 2026-09-09 — Depth pass over the whole front end: the logo has two variants,
  the page is no longer white, and the sign-in screen gained a brand panel.
  - **Two logo files, one component.** `logo.png` was replaced by
    `src/assets/logo-mark.png` (the "ES" monogram, 640×332) and
    `logo-full.png` (monogram + wordmark, 640×465), so `Logo` takes
    `variant="mark" | "full"` instead of `withWordmark`. The wordmark is now
    part of the artwork rather than type set next to it, which is why the
    variant replaces the flag: with `full` there is nothing left to compose.
    Both sources were JPEGs on a near-white ground (254,254,254) with no alpha
    — pasted as-is they would have drawn a visible rectangle on the ink-50
    page. Each was keyed to transparency on the deficit from white (a 4→26
    ramp, alpha under 0.04 clamped to zero to kill JPEG speckle), the edge
    pixels un-multiplied, then trimmed to the artwork and quantised.
    Recomposited over white they differ from the source by ~1.2/255 on
    average. Sized by height only, with `width`/`height` from the file, so the
    header cannot shift while they load.
  - **The page surface is `ink-50`, cards stay white.** `body` in `index.css`
    carries it, so any screen that does not hard-code a background inherits it.
    Four places did hard-code white and were the reason the token could not
    propagate on its own: `AppLayout` (which backs all three signed-in pages),
    `LoginPage`, `PageLoader` and `body` itself. The white that **stays** is
    deliberate: the top bar, the sidebar, the two popovers and the form
    controls are surfaces sitting *on* the page, and the whole point of the
    change is the one step of separation between them and it.
  - **Cards are lifted, not tinted.** `Card` keeps its `ink-100` border and
    `shadow-sm`, and gained `elevation="md"` for a card that carries a page on
    its own — sign-in is the only one today. It is a prop rather than a
    `className` override because `shadow-sm shadow-md` in one class list is
    decided by stylesheet order, not by the order they are written.
  - **Sign-in is a split screen from `lg` up** (the wireframe's 1a). The empty
    space on that page was horizontal, so a second column is what actually
    spends it: a `brand-50 → ink-50` wash carrying the full logo, a headline
    and three points, against the form card on the right. Below `lg` the panel
    is `hidden` and the layout is exactly what it was, with the logo above the
    card. The panel is a **light** wash on purpose — a dark green panel reads
    well but the monogram is charcoal, so it would have needed an inverted
    logo, i.e. new brand artwork derived from the source rather than given.
  - The panel's three points reuse `ValueChainIcon`/`FlaskIcon`/`CompareIcon`
    from the sidebar and describe sections that are still **locked**. That is
    accepted here where the shell's locked-entry rule is not: a sentence on a
    sign-in page describes the product, it is not a control that promises to
    navigate somewhere.
  - Its copy is **English**, like the rest of `LoginPage`. Spanish next to
    "Sign in" would read as a bug; migrating the auth and admin pages to
    Spanish is still its own card, and it is the whole page's copy or none.
  - Verified with `npm run build` and `npm run lint`, plus the sign-in page in
    the browser at desktop width. The narrow-viewport collapse was **not**
    checked in the browser — the resize tool did not take effect on the window
    — only that `lg:flex`/`lg:hidden` compile under the 64rem breakpoint. The
    three signed-in pages were not re-checked visually either: they change
    only through the `AppLayout` background and `Card`, both shared, but a
    look at them is worth doing.
- 2026-09-09 — SCRUM-160 (backend half): **creating a project now adds the
  creator as a project `ADMIN`.** `ProjectService.createProject` resolves the
  caller from `AuthUtil.currentSession()` (throwing `UnauthorizedException`
  when there is none, same as `listForCurrentUser`) and attaches them as a
  member with `MANAGE_PROJECT` + `EDIT_PROJECT` + `VIEW_PROJECT`.
  - **Why:** `GET /projects` filters by *project* membership, so before this a
    creator who is not a platform admin never saw the project they had just
    created — the Projects screen would answer a successful create with an
    unchanged, possibly empty table. This is the **opposite** of the decision
    taken for organizations, where creating one deliberately does not enrol the
    creator: an organization is an administrative container created *for*
    someone else, a project is created by the person who is going to work on it.
  - The creator is re-read through `userRepository.findById` instead of being
    taken straight off `session.getUser()`: that instance is detached and is
    about to be referenced by a new `project_member` row.
  - `createProject` is now `@Transactional`, so the project and its first
    member are one unit. A half-written create — project saved, membership
    lost — is precisely the invisible-project state this change exists to fix.
  - The member-building block (member + default role + `project.addMember` +
    save) moved to a private `attachMember(Project, User, ProjectMemberType)`
    shared with `addMember`, which keeps its own validations (project exists,
    user exists, not already a member) and only delegates the assembly.
  - Session check runs **before** the organization lookup: an anonymous caller
    gets `401`, not a `400` about an organization it never got to read.
  - **Still open, deliberately not fixed here:** `POST /projects` does not check
    that the creator belongs to the target organization, so any authenticated
    user can create a project inside any organization. That is a broader
    authorization gap (the same shape of check `OrganizationService` already
    has in `assertCanManageUsers`/`assertCanViewOrganization`) and is worth its
    own card rather than a patch on this one.
- 2026-09-09 — SCRUM-160 (frontend half): the **Projects screen** at `/projects`
  — table (Proyecto · Organización · Descripción · Integrantes · Actualizado ·
  Acciones), a search box, an organization filter and a "Nuevo proyecto" modal.
  The sidebar entry for Proyectos is no longer locked.
  - **The page reads `useActiveProject()`; it does not fetch.** The provider
    already loads `GET /projects` once inside `AppLayout`, so reusing it keeps a
    single source of truth and means creating a project refreshes the table and
    the top bar's `ProjectSwitcher` with one `reload()`. The consequence, taken
    on purpose: search and the organization filter are **client-side**, and the
    backend's `?organizationId=` goes unused for now. If the project count ever
    outgrows a single fetch, that parameter is where server-side filtering
    starts.
  - **The filter's options are derived from the loaded projects**, not from
    `GET /organizations`. Since filtering is client-side, listing an
    organization with no visible project would offer an option that can only
    ever produce an empty table. The **modal** does call `useOrganizations()` —
    there you need the full catalog to pick a leading organization — and it is
    the only new network call on the screen.
  - **`Modal` is a new primitive**, controlled (`open`/`onClose`) rather than
    built on `useDismissable`: that hook owns its own open state and binds a
    document `mousedown` meant for the top bar's popovers. The modal closes on
    Escape and on an overlay click, locks body scroll, and moves focus to its
    first field. Focus is **not** trapped inside it yet — worth a pass when
    there is a second modal to share the work.
  - **`TextArea` is a new primitive** too: `TextField` only wraps `<input>` and
    the description is a textarea. `Card` gained a `padded` prop — the table
    runs to the card's edges, and passing `p-0` through `className` would have
    been a Tailwind collision resolved by stylesheet order, not by the order of
    the classes in the string.
  - The modal mirrors the backend's validation client-side (name 2–120,
    description required and ≤ 500, organization required) instead of leaning on
    the `400`. Note the description is **`@NotBlank`** on `CreateProjectRequestDTO`,
    so it is a required field on the form, not an optional one.
  - **Rows are inert** — no navigation. `PROJECT_ROUTE_PATTERN`
    (`/projects/:projectId/*`) coexists with this listing route but no
    project-scoped page exists yet to link to. The **Acciones** column shows
    disabled edit/delete icons, the same "show the shape of the product, do not
    link to nothing" treatment as the locked sidebar entries, because
    `PATCH`/`DELETE /projects/{id}` do not exist.
  - No sorting in the client: `GET /projects` already returns
    `ORDER BY lastModified DESC`.
  - Dates are formatted `dd/mm/aaaa` through `src/utils/date.ts` with
    `Intl.DateTimeFormat('es-AR')` — no date library. It returns an em dash for
    a missing or unparseable value so a cell never reads "Invalid Date".
  - Four distinct empty/edge states, which are easy to collapse into one by
    accident: loading, error, "no projects at all" (with the create button), and
    "no project matches the search".
- 2026-09-09 — Sign-in brand panel (`LoginPage`): Spanish copy, a solid surface
  and a node-network texture.
  - **Copy migrated to Spanish** (voseo, matching the shell). The **form card on
    the right is still English** ("Sign in", "Welcome back…") — the auth pages
    were left as their own card on 2026-09-08 and only the panel was asked for
    here, so the page is deliberately half-migrated for now.
  - **The `brand-50 → ink-50` gradient is gone.** Its bottom stop was the same
    `ink-50` as the page next to it, so the panel dissolved into the background
    and read as a contrast bug rather than a wash. The panel is now solid
    **white**, the same surface role the sidebar already has in `AppLayout`.
    Solid `ink-50` was considered and rejected: the sign-in page *is* `ink-50`,
    so the panel would have been indistinguishable from it, and turning the
    right half white would cost the white card its "sheet" reading.
  - **`NodePattern`** is a tiled SVG texture (nodes and connections, echoing the
    logo) behind the panel, masked by a vertical gradient so it is absent behind
    the copy and densest at the bottom — the corner that was empty. Built with
    `<pattern patternUnits="userSpaceOnUse">` at a fixed 72px tile, **not** a
    scaled `viewBox`: the first attempt used `preserveAspectRatio="slice"` over
    a 400×620 viewBox, which magnified the mesh to the height of the panel and
    ran a heavy lattice straight through the headline. A background texture has
    to keep its cell size independent of the element it fills.
  - Verified in the browser at ~1440×950 only. The `resize_window` browser tool
    reports success but leaves `window.innerWidth/innerHeight` untouched in this
    setup, so **narrow and short viewports remain unverified** for this page —
    check `hidden lg:flex` and the short-viewport behaviour by hand.
- 2026-09-09 — `LoginPage` finished its migration to Spanish and had its
  vertical rhythm rebalanced.
  - **The whole page is Spanish now**, form included (`LoginForm` copy only —
    its logic is untouched). That closes the half-migrated state noted in the
    entry above. `label="Email"` was kept as "Email" rather than "Correo
    electrónico": it is what the product's users say, and it keeps a short label
    over a short field.
  - The welcome line is **"Hola de nuevo"**, not "Bienvenido de nuevo":
    "Bienvenido" genders the reader, and the page has no idea who is signing in.
  - Two calques from the English draft were rewritten: "de punta a punta"
    (end to end) became "Modelá **toda** la cadena de valor del GNL", and
    "lado a lado" (side by side) became "en una sola vista". Translating this
    panel means writing the Spanish sentence, not mapping the English one word
    by word — worth remembering for the auth and admin pages still to migrate.
  - **Vertical rhythm.** The panel is now top-anchored (`lg:justify-start`,
    `pt-[15vh]`) because the node pattern already fills its lower half, while
    the form column stays vertically centred with an upward bias
    (`pt-10 pb-24`). Top-anchoring the form column too was tried and rejected —
    it left a large void under the card, trading dead space at the top for more
    of it at the bottom.
  - **The green ring around the sign-in button is the `focus-visible` indicator,
    not a stray style.** With the button at rest the computed styles are
    `box-shadow: none`, `outline: none`, `border: 0`, `--tw-ring-shadow: 0 0
    #0000`; the ring (`brand-400` with a 2px white offset) appears only on
    `:focus-visible`. It is the WCAG keyboard-focus affordance and must not be
    removed — if it ever needs to be quieter, change its colour or drop the
    offset, never the ring.
- 2026-09-09 — Sign-in brand panel, **direction A ("dark plate")**. Three
  directions were built as throwaway mockups behind a temporary `/mockups`
  route and compared in the browser; A was chosen and the scaffolding deleted.
  - **A (chosen).** The panel is a solid `ink-900` plate. The headline runs at
    `clamp(2.75rem, 3.4vw, 3rem)` — 44px floor, 48px ceiling — and is anchored
    to the **bottom**, so the empty space falls above the type instead of below it
    — that alone supplies the asymmetry, with no compositional trick. The
    value-chain network (`NodeGraph`) bleeds off the top-right corner at real
    scale in `ink-700`/`ink-600` with three `brand-500` nodes. The bullet icons
    are gone: `01/02/03` numerals at 24px do the graphic work the 20px icons
    were too small to do.
  - **B (rejected) — "ink spine".** A full-height `ink-900` rail pinned to the
    panel's left edge, content pushed off-centre against it. It reads well and
    leaves the light system intact, but the vertical rail is a well-worn device
    and the rotated wordmark stays small, so the headline ends up carrying the
    composition alone — a better version of the old panel rather than a new one.
  - **C (rejected) — "diagram as hero".** Content top-anchored, icons enlarged
    to 40px as a three-column rail, an `ink-900` band across the base. The
    oversized icons genuinely worked, but the composition stayed a
    left-aligned stack and the base band read as a footer rather than an anchor.
  - **Type scale**: 48px headline → 24px numerals → 20px subhead → 14px body.
    The subhead was deliberately raised from 14px: at the body size it was
    indistinguishable from the bullets and the jump straight to 14px made
    everything below the headline read as a footnote. The headline itself was
    stepped **down** from an earlier `clamp(…, 4.6vw, 4.25rem)` (~60px), which
    dominated the composition rather than leading it; 44–48px keeps the tension
    against the 14px body without the panel turning into a poster.
  - **The sign-in button stays `brand-800`** — the standard `Button` `primary`
    variant, no override. Measured rather than assumed, because the plate
    changes the arithmetic: relative luminances are `ink-900` 0.0106,
    `brand-700` 0.2051, `brand-800` 0.1548, `brand-900` 0.0834, giving
    white-on-`brand-700` **4.12:1 (fails)**, white-on-`brand-800` **5.13:1**,
    white-on-`brand-900` **7.87:1**; and against the plate, `brand-800`
    **3.38:1** versus `brand-900` **2.20:1 (fails 1.4.11)**. `brand-900` is the
    safest tone on white and the wrong one here — it sinks into the plate.
    `brand-800` is the only tone that clears both. (In this layout the button
    actually sits on the white card, where it is 5.13:1 either way; the plate
    figures are what make the choice hold if it ever moves.)
  - **The logo needs a light plinth.** `logo-full.png` is dark artwork on
    transparency, so on `ink-900` it disappears; it sits on a white chip.
    Inverting is not an option — the green would go magenta. **A monochrome or
    light logo asset would remove the chip**, and is worth requesting.
  - The chip is a **flow child under `lg:justify-between`**, not an absolutely
    positioned one. The first pass positioned it and the enlarged headline grew
    straight into it; anchoring both ends of the column removes the collision
    structurally instead of by tuning numbers.
  - `NodePattern` (the tiled background texture) was **deleted** — superseded by
    `NodeGraph`, which is the same idea promoted from decoration to illustration,
    as the brief asked.
  - Verified at the browser's own viewport only (~1568×741 captured, 614px
    reported by the page — the panel does not scroll at either). `resize_window`
    still has no effect here, so **other viewport sizes remain unverified**.
- 2026-09-09 — **Light logo artwork**, so the sign-in plate drops the white chip.
  `logo-mark-inverse.png` and `logo-full-inverse.png` were generated from the
  originals and `Logo` gained a `tone` prop; the panel now sets the lockup
  straight on the `ink-900` surface.
  - `tone` names the **artwork, not the surface**: `dark` (default) is the
    charcoal original for light backgrounds, `light` is the white cut for dark
    ones. Every existing call site keeps the default, so nothing else moved.
  - **How the artwork was cut.** Neither Pillow nor ImageMagick is available on
    this machine and `sips` cannot recolour per pixel, so the conversion is a
    stdlib-only script (`zlib` + `struct`: parse IHDR/IDAT, reverse the PNG
    scanline filters, transform, re-emit). Per opaque pixel it measures
    "greenness" as `(G - max(R, B)) / 50`, clamped to 0–1, and blends the pixel
    toward white by the inverse. So brand green survives untouched, the charcoal
    goes to pure white, and the antialiased boundary between them fades
    smoothly instead of stair-stepping.
  - The divisor started at 60 and was **lowered to 50 after measuring**: at 60
    the dark green `#137a40` scored 0.967 and picked up 3% white, drifting to
    `#1b7e46`. At 50 it clamps to 1 and is preserved exactly. Verified by
    colour histogram: `#73c549` ×10293 and `#137a40` ×4448 are byte-identical
    before and after, while `#263138` ×71790 became `#ffffff`.
  - **Do not fake this with `filter: invert()`** — inverting the artwork turns
    the brand green magenta. That is why a second asset exists at all.
- 2026-09-10 — **The frontend is now fully Spanish.** The half-migrated state
  noted on 2026-09-08 ("only the shell was migrated, the pages are their own
  card") is closed: `WorkspacePage`, `AdminUsersPage`, `AdminOrganizationsPage`,
  `RegisterForm` and `OrganizationPicker` were translated, and every error
  fallback with them.
  - **The admin pages were translated even though they are slated for a
    redesign** (table + modal, like `ProjectsPage`). That is knowingly throwaway
    work, accepted because the app is being demonstrated and a screen reading
    "Proyectos" beside one reading "Create a user" is worse than the waste.
  - `RegisterForm` and `OrganizationPicker` are used **only** by
    `AdminUsersPage`, so translating them without the page around them would
    have split one card down the middle — English heading over a Spanish form.
    They move together or not at all.
  - **The success message was rebuilt, not translated.** It used to be
    `` `${mail} was registered ${where}.` `` with `where` swapped between two
    fragments. Spanish does not take that shape gracefully, so the two cases are
    now two whole sentences: "Se registró a … en la organización." and "Se creó
    la cuenta de plataforma de …". Composing a sentence from a translated tail
    is how UI copy ends up sounding machine-made.
  - **All twelve error fallbacks are Spanish**, including the shared default in
    `api/errors.ts` (`'Algo salió mal'`) and the three thrown inside
    `AuthProvider`/`useOrganizations`. These sit outside any page, which is why
    a screen-by-screen audit misses them.
  - **Still pending, its own card: the backend answers in English.**
    `getErrorMessage` prefers `ApiResponse.message`, so "Organization not
    found", "User is already a member of this project" and "Validation error"
    still reach the user verbatim. The Spanish fallbacks only show when the
    request never got an answer. **Translating the frontend did not finish the
    language problem** — it made the remaining half visible.
  - Deliberately **out of this pass** (kept out of the diff on purpose):
    `RoleBadge` is dead code that renders the raw `ADMIN`/`USER` enum, and the
    error states use Tailwind's default reds (`red-50/200/400/600/700`) with no
    `danger` ramp in `@theme`. Both are real, neither is about language.
- 2026-09-10 — **`GET /projects/{projectId}/members`** (backend half of the
  "see who is on a project" card, separate from SCRUM-160). Readable by a
  platform ADMIN or by any member of the project; `ProjectMemberDTO` gained the
  identity fields the screen lists.
  - **A `JOIN FETCH` returning entities, not a constructor projection.** The
    plan first called for a projection "like `ProjectRepository.findSummaries`",
    which is wrong: `findSummaries` can project because `memberCount` is a
    scalar `COUNT`, while a member row carries `ProjectMemberRole.permissions`,
    an `@ElementCollection` — **JPQL cannot build a collection into a record**.
    The right precedent was already in the codebase on the organization side
    (`OrganizationMemberRepository.findByOrganizationIdWithUser`), so
    `findByProjectIdWithUser` mirrors it: `JOIN FETCH m.user`,
    `LEFT JOIN FETCH m.roles`, `DISTINCT`, ordered by `createdAt`. Same problem
    solved (no lazy load per row), different tool.
  - **`ProjectMemberDTO` was extended, not duplicated**: `firstName`,
    `lastName`, `jobTitle`, `active`, mirroring `OrganizationMemberDTO`. The
    change is additive, so `POST /projects/{id}/members` simply answers with
    more fields — the same call the 2026-09-08 card made for the organization
    POSTs.
  - **`assertCanViewProject`** mirrors `assertCanViewOrganization` and is
    deliberately more permissive than any management check: listing who has
    access is not a management action. Platform ADMIN passes without a
    membership lookup at all; everyone else needs a row in `project_member`.
  - **`SecurityConfig` was checked and needs no entry**: `/projects/**` has no
    explicit matcher and falls through to `anyRequest().authenticated()`, which
    is the intended rule for this endpoint.
  - Seven new tests (`ProjectServiceTest` 17 → 22, `ProjectControllerTest`
    10 → 12); `mvn test` 148 → 155, all green.
- 2026-09-10 — **Project members screen** (frontend half of the card whose
  backend landed the same day). The eye action in the Projects table opens a
  read-only panel listing who is on the project.
  - **Only the eye is enabled.** The pencil and the trash stay disabled with
    their `aria-disabled` treatment, because `PATCH`/`DELETE /projects/{id}`
    still do not exist. `ProjectsTable` therefore has two action components: a
    real `<button>` (`RowButton`) for the enabled action and the original
    `<span aria-disabled>` (`RowAction`) for the blocked ones — a disabled
    action must not inherit a clickable element's affordances, or the reverse.
  - **The panel is thin but every block is labelled.** The first cut put the
    project name in the title and the organization as a bare line under it,
    which read as an orphan: nothing said whether "Austral LNG" was the
    organization, a client, or part of the project's name. Both blocks now
    carry a label — an `ORGANIZACIÓN` field in the app's label/value step, and
    an `Integrantes` heading with the count over the table, plus `DESCRIPCIÓN`
    and `ACTUALIZADO` as a labelled `<dl>`. **A thin panel is not the same as an
    unlabelled one** — the earlier objection to a "project details" modal was
    that repeating the row *unlabelled and unexplained* added nothing, not that
    the fields themselves were unwanted. Labelled, in a two-column definition
    list above the member table, they read as a project record rather than an
    echo of the row.
  - **`Modal` gained a `size` prop** (`md` default, `lg` for this panel).
    A four-column table inside the 512px `max-w-lg` default wrapped a job title
    across three lines. Same additive shape as `Card.padded`: existing callers
    keep the old geometry.
  - A suspended member is marked **next to the name**, not with a fifth column:
    the table lives inside a modal and cannot afford the width, but a members
    list that shows no difference between an active and a suspended person is
    lying about who has access. `active` is the only state available — `INVITED`
    remains unrepresentable.
  - Members are fetched **when the panel opens**, keyed on the project id, with
    a `cancelled` flag so a fast switch between projects cannot paint the wrong
    list. Nothing is requested for projects nobody opens.
  - Verified end to end against a restarted backend: a project with a member
    (name, mail, job title, translated role), and the empty state. Note the
    projects created before the `createProject` fix show **0 members** — they
    are pre-fix data, not a defect in the current code.

- 2026-09-16 — Economic evaluations are version-owned typed aggregates with immutable
  input/output snapshots. See `economic-module/economic-module.md` for rule semantics, annual
  365-day operational time, tax-loss expiry and explicit unit conversions. Do not
  import `BaseNode` legacy costs implicitly, mirror an internal transfer manually,
  or duplicate an asset purchase as an expense rule. Tax is calculated per entity
  before consolidation; delayed collections/payments use a separate cash adjustment.
  Capital working requirements must not duplicate receivable/payable timing.
- 2026-09-16 — V8/V9 add economic persistence and repair operational schema gaps:
  result year, result foreign-key mappings, maintenance duration and FLNG gas
  consumption. V1-V7 remain unchanged. Version creation now initializes empty
  snapshots, and `ProjectService.saveVersion` returns its saved version instead of
  throwing the previously unfinished-method exception.
- 2026-09-16 — The existing Draw.io pages are retained and economic views are added.
  `docs/tools/build-economic-document.py` regenerates the economic pages and Spanish
  PDF. The old minimal-Version descriptions are superseded by the actual snapshot
  model. Run the explicit `PostgreSqlEconomicIT` suite against a disposable database
  in addition to `mvn test`; it must not target an existing application database.
- 2026-09-28 — Economic snapshots now store IRR and simple/discounted annual-close
  Payback (schemaVersion 2, calculationVersion 1). They reuse consolidated after-tax
  cash flows and do not change physical simulation or hourly time. IRR uses bounded
  DECIMAL128 bisection in the discount factor for conventional flows only; unsupported
  or failed results have explicit statuses and null values, never a substitute zero.
- 2026-09-28 — Historical snapshots without indicators are enriched only in memory,
  from their saved complete annual series and saved WACC, for both list and detail.
  This qualifies the earlier "history is not recomputed" convention: existing NPV,
  taxes and flows are not recalculated, and persisted JSON is never changed. Response
  schemaVersion continues to identify the stored document; indicator origin/version
  identify the enrichment. Missing data is not obtained from current configuration.
- 2026-09-28 — Payback reports the first annual closing balance >= 0, with no
  interpolation, and flags a later negative cumulative balance within the horizon.
  Discounted Payback uses unrounded present values, independently of display rounding.
  No initial negative net cash flow means NOT_APPLICABLE.

- 2026-09-28 - PostgreSQL validation exposed pre-existing Result.year and
  ResultPerNode.nodeID column mismatches plus a broken HTTP fixture path. With
  explicit user authorization, the mappings now match existing V8/V7 columns and
  the fixture path points to existing resources. No migration or physical
  simulation change was required. All 215 current backend cases pass.

- 2026-09-29 — Added the scenario economic frontend and a permission-checked active
  version-summary GET endpoint. Simple editing covers one hypothetical entity,
  fixed/volume rules, assets and annual same-year cash. WACC/tax are entered as
  percentages; no legacy costs or physical unit factors are inferred.
- 2026-09-29 — Existing configurations are editable only when a complete round-trip
  through the simple adapter preserves all fields. Otherwise they remain read-only.
  Historical evaluations always display their own snapshot, including explicit
  unavailable indicator statuses. See economic-frontend.md.
- 2026-09-29 — RouterProvider enables unsaved-change blocking; economic tabs retain
  drafts, switching project returns to its scenario list, and invalid project URLs
  no longer select another project silently. Narrow screens collapse the sidebar.
- 2026-09-29 — Full Maven verification exposed pre-existing missing imports,
  permission fixtures and creator authentication in ProjectServiceTest. Repaired
  test setup without changing project production behavior or deleting test cases.
  The full default Maven suite now passes 256 tests; stale target reports from
  removed/explicit integration classes are not part of that invocation.

- 2026-10-01 — Pinned frontend Axios to 1.20.0 and refreshed the npm lockfile for upstream security fixes. Keep HTTP requests and token refresh in the existing src/api client; no API contract changes are required.
- 2026-09-16 — Economic evaluations are version-owned typed aggregates with immutable
  input/output snapshots. See `economic-module/economic-module.md` for rule semantics, annual
  365-day operational time, tax-loss expiry and explicit unit conversions. Do not
  import `BaseNode` legacy costs implicitly, mirror an internal transfer manually,
  or duplicate an asset purchase as an expense rule. Tax is calculated per entity
  before consolidation; delayed collections/payments use a separate cash adjustment.
  Capital working requirements must not duplicate receivable/payable timing.
- 2026-09-16 — V8/V9 add economic persistence and repair operational schema gaps:
  result year, result foreign-key mappings, maintenance duration and FLNG gas
  consumption. V1-V7 remain unchanged. Version creation now initializes empty
  snapshots, and `ProjectService.saveVersion` returns its saved version instead of
  throwing the previously unfinished-method exception.
- 2026-09-16 — The existing Draw.io pages are retained and economic views are added.
  `docs/tools/build-economic-document.py` regenerates the economic pages and Spanish
  PDF. The old minimal-Version descriptions are superseded by the actual snapshot
  model. Run the explicit `PostgreSqlEconomicIT` suite against a disposable database
  in addition to `mvn test`; it must not target an existing application database.
- 2026-09-28 — Economic snapshots now store IRR and simple/discounted annual-close
  Payback (schemaVersion 2, calculationVersion 1). They reuse consolidated after-tax
  cash flows and do not change physical simulation or hourly time. IRR uses bounded
  DECIMAL128 bisection in the discount factor for conventional flows only; unsupported
  or failed results have explicit statuses and null values, never a substitute zero.
- 2026-09-28 — Historical snapshots without indicators are enriched only in memory,
  from their saved complete annual series and saved WACC, for both list and detail.
  This qualifies the earlier "history is not recomputed" convention: existing NPV,
  taxes and flows are not recalculated, and persisted JSON is never changed. Response
  schemaVersion continues to identify the stored document; indicator origin/version
  identify the enrichment. Missing data is not obtained from current configuration.
- 2026-09-28 — Payback reports the first annual closing balance >= 0, with no
  interpolation, and flags a later negative cumulative balance within the horizon.
  Discounted Payback uses unrounded present values, independently of display rounding.
  No initial negative net cash flow means NOT_APPLICABLE.

- 2026-09-28 - PostgreSQL validation exposed pre-existing Result.year and
  ResultPerNode.nodeID column mismatches plus a broken HTTP fixture path. With
  explicit user authorization, the mappings now match existing V8/V7 columns and
  the fixture path points to existing resources. No migration or physical
  simulation change was required. All 215 current backend cases pass.

- 2026-10-01 — Added operational/economic result tabs for the same immutable
  evaluation. Operational volumes remain in simulator units and are shown per
  saved node, avoiding chain double-counting. Physical names and years use saved
  snapshots only; legacy/missing metrics are never replaced with zero. Cash flow
  remains economic. No new simulation, backend endpoint or schema is introduced.

- 2026-10-01 — Restored V6 by removing an accidental trailing 's'. Its Flyway checksum is again 1133901940, matching the existing database. Rebuilt the local API without changing schema history or deleting demo data.

- 2026-10-01 — Export-volume rules now select only LNG carriers (existing enum LNG_CAMER). Switching to an incompatible driver clears the node and conversion; invalid saved rules remain visible and block saving. The service validates actual carrier classes before save/evaluation, including contract conversions. Historical reads are unchanged.

- 2026-10-01 — Guardar persists incomplete editor strings in a separate version-owned economic_draft row (V13, schemaVersion 1). It never overwrites engine configuration or evaluates. Save-and-simulate retains strict validation and atomically clears the draft on configuration save. All pending sections explain their errors; simulation attempts open the first invalid section.

- 2026-09-10 — Diagram editor UX pass (frontend only). Decisions:
  - **Connection rules.** The canvas now only accepts edges that follow the
    real-world gas value chain. The allowed targets per node type live in
    `ALLOWED_CONNECTIONS` in `frontend/src/components/editor/nodeCatalog.ts`
    (`canConnect`/`allowedTargetTypes` helpers): well → gathering → treatment →
    pipeline/compression (pipelines may chain and reach either liquefaction
    type) → ground liquefaction → seaport terminal → LNG carrier, and FLNG →
    LNG carrier. Both connect paths (drag-to-connect and the "Connect to another
    node…" click flow) funnel through `EditorPage.handleConnect`, which rejects
    a disallowed pair with a floating warning instead of calling the API. This
    is **client-side only** for now; if the API needs to be authoritative,
    enforce the same map in `VersionService.addConnectionToVersion` (with tests).
  - **`REMOVED` is set on delete, not by hand.** `NODE_STATES` (the manual state
    dropdown options) no longer includes `REMOVED`. "Delete node" now soft-
    deletes: `useDiagram.removeNode` PATCHes the node's basics to
    `state = REMOVED` (via the existing `/basics` endpoint) rather than calling
    the DELETE endpoint, so the node stays in the version and can be brought back
    with `restoreNode` ("Restore node", sets `PROPOSED`). The forms still render
    `REMOVED` when a node already has it, but never offer it as a fresh choice.
    The hard-delete `deleteNode`/DELETE endpoint is left in place but is no
    longer wired to any UI control.
  - **Per-type icons & cursors.** `nodeIcons.tsx` now draws a distinct line icon
    for every `NodeType` (including the previously icon-less `PIPELINE_CONECTION`
    and `INTERNAL_CONSUMPTION`). Cursors were made intentful: an unselected node
    shows a crosshair (its body is a connection source), a selected node shows a
    grab cursor (drag to move), edges show a pointer (double-click removes), and
    the pane switches to a crosshair while a click-connection is pending. Edges
    render as `smoothstep` with a slightly larger arrowhead.
  - **Node palette.** A left rail (`NodePalette`, shown in diagram mode) lists
    every node type with its icon. A tile can be **dragged onto the canvas** to
    place a node at the drop point (`DiagramCanvas` handles `onDrop`/`onDragOver`,
    the drag carries the type under the `NODE_DRAG_TYPE` key), or **clicked** to
    add one near the current spread. Either path opens the create form
    pre-selected to that type (`NodeFormPanel` gained an `initialType`) so the
    user still names it. The canvas is now a flex sibling of the rail; the
    floating create/edit panel is positioned against a new `canvasWrapRef`
    (previously the whole body).
  - **Double-click to edit.** Double-clicking a node opens its full editable
    form (`DiagramCanvas.onNodeDoubleClick` → `EditorPage.openEditNode` →
    `handleEditData`). The data panel's button was renamed from "Edit all data"
    to just **"Edit"**.

- 2026-10-01 — Editor branch merged onto the new app shell (TopBar + Sidebar +
  `ActiveProjectProvider`). `GET /projects` is the single listing endpoint
  (`ProjectSummaryDTO`, optional `organizationId`); the editor's own
  `listByOrganization` endpoint was dropped in favour of it. The editor lives at
  `/editor` as a full-bleed page under `AppLayout` (the shell is `h-screen`;
  regular pages scroll inside `PaddedMain`) and is reached from the sidebar's
  "Mapa de la Cadena de Valor" entry. The editor still has its own
  organization/project/version pickers; wiring it to the active project from
  `ActiveProjectProvider` is a natural follow-up.
- 2026-10-01 — The node-position migration was renumbered `V7` → `V10` when merging
  master, which had already taken V7–V9 (`V7__add_job_title`, `V8`/`V9__create_results`).
  Check `ls db/migration` before picking a number.
- 2026-09-15 — **Authorization closed on projects, versions and the two create
  endpoints.** One card covering four holes that let any authenticated user act
  outside their own tenant. The worst was `POST /projects/{id}/members`, which
  ran **no check at all**: anyone could add themselves as `ADMIN` to any project
  by UUID and, since membership is what grants read access, walk straight into
  it. Now: `addMember` needs `MANAGE_PROJECT`, `createProject` needs membership
  of the target organization, `createOrganization` and
  `POST /organizations/{id}/members` are admin / org-owner, and every
  `/version/**` endpoint is checked through the project that owns the version.
  - **The rules live in a new `ProjectAccessGuard`, not on `ProjectService`,
    because the obvious home would have been a dependency cycle.**
    `ProjectService` already depends on `VersionService`, so having
    `VersionService` ask the service for a check closes the loop and the context
    does not start. The guard depends only on repositories, so both sides use
    it. This is why the project side looks different from the organization side,
    where `assertCanManageUsers` sits on `OrganizationService`: there,
    `OrganizationBulkRegistrationService → OrganizationService` is a single
    arrow and there is nothing to break.
  - **A version cannot reach its project on its own.** `Project.versions` is a
    unidirectional `@OneToMany` with `@JoinColumn`: the FK lives on the
    `version` table but `Version` has no field pointing back. Rather than add a
    back-reference (a second mapping of the same column, on an entity three
    other features touch), the guard resolves it with
    `ProjectRepository.findIdByVersionId` — a JPQL projection returning the
    **id**, so the lazy `organization`/`members` are never loaded for what is
    only an authorization check.
  - **The platform-admin shortcut runs before the owning project is resolved.**
    Otherwise a version attached to no project is refused for everyone, and the
    admin who created one through `POST /version/createtest` could not touch it
    afterwards. Pinned by
    `assertCanEditVersionAllowsPlatformAdminOnOrphanVersion`.
  - **`/version/createtest` was kept, not deleted.** The first plan was to
    remove it (nothing in the frontend calls `/version/**` or `/nodes/**`), but
    it stays behind a platform-admin check in case something undetected uses it.
    The check could not go inside `VersionService.saveVersion`, which
    `ProjectService.saveVersion` calls for the normal flow — that would have
    stopped regular users from creating versions in their own projects. So the
    exposed entry point and the internal one were split:
    `saveOrphanVersion` (public, admin-only) delegates to `saveVersion`
    (unguarded, with `saveVersionIsUnguardedBecauseItsCallersAuthorizeInstead`
    recording that the absence is deliberate).
  - **Every check runs after the entity is resolved and before any further
    lookup.** After, so an unknown id keeps answering `400` instead of turning
    into a `403`; before, so an unauthorized caller cannot use the endpoint to
    probe which user ids exist. The tests assert the second half with
    `verify(userRepository, never()).findById(any())`.
  - **`assertCanViewOrganization` was split into `assertIsMemberOf(id,
    action)`.** Same rule, but the verb is a parameter, so creating a project in
    an organization you do not belong to answers "You are not allowed to
    **create projects in** this organization" instead of "...to **view**...".
    The frontend prints `ApiResponse.message` verbatim, so the wording is the
    product, not a log detail.
  - **Deliberate duplication:** `assertIsPlatformAdmin` exists twice — on
    `ProjectAccessGuard` and privately on `OrganizationService`. Roughly eight
    lines, accepted so that `OrganizationService` does not depend on a guard
    belonging to the *projects* feature. The clean fix is to lift the primitive
    (`requireSession` + `requirePlatformAdmin`) into `util/AuthUtil`, which
    every service already uses; worth doing next time this area is touched.
  - **Test wiring is not uniform, on purpose.** `ProjectServiceTest` builds a
    **real** guard over its mocked repositories, because the `listMembers`
    cases that already existed assert authorization outcomes and a mocked guard
    would have reduced them to "the mock was called". `VersionServiceTest` and
    the `OrganizationService` collaborator in `ProjectServiceTest` are
    **mocked**, because no existing case there tested authorization and the
    rules have their own coverage in `ProjectAccessGuardTest`. A mocked guard is
    also what kept the nine pre-existing `VersionServiceTest` cases from needing
    a `SecurityContext` each.
  - **Known limitation, left open:** `deleteVersion` checks the permission on
    the **root** version's project. `deleteSubVersions` then walks the whole
    tree, so a child version attached to a *different* project would be deleted
    without that project being checked. Fixing it properly means reworking the
    cascade delete, not patching the check. `deleteSubVersions` is now private,
    so the tree walk is at least unreachable without going through the check.
  - **Still open after this card:** `POST /nodes/**` (10 endpoints) has no
    authorization. It creates nodes with no version and no project, so it
    exposes and modifies nothing of anyone else's — noise in the database rather
    than a leak — but it is the last unguarded surface. Separately, the platform
    role comes from the JWT claim, so a demoted user keeps their old role until
    the token expires; that predates this card and applies to every `assert*`.
  - `mvn test` 155 → 233, all green. New: `ProjectAccessGuardTest` (22) and
    `VersionControllerTest` (10, a class `docs/testing.md` had been listing for
    a while without it existing). The two `version.*` entries in that catalog
    described cases that were never written and were rewritten from the code.
- 2026-09-15 — **`Version` snapshots start empty instead of null.** `saveVersion`
  built a version with `nodeSnapshot`/`connectionSnapshot` set to `null` whenever
  there was no parent version, and `Version` was the only entity in the codebase
  whose collections had no field initialiser (`Project` and `Organization` both
  do `= new ArrayList<>()`).
  - **What it actually broke, and what it did not.** The visible defect was the
    payload: `POST /projects/{id}/version` answered `"nodeSnapshot": null` while
    a later read of the same version answers `[]`, so a client had to handle two
    shapes for one field. The NPE on `version.getNodeSnapshot().add(...)` was
    **latent, not live**: `addNodeToVersion` arrives in a separate request and
    Hibernate never loads a mapped collection as null — it installs an empty
    persistent collection. The null instance is the freshly constructed one, so
    the crash only happened inside the same persistence context, and in unit
    tests, where there is no Hibernate to paper over it. It was a trap set for
    the next person writing there, which is where the 19 unguarded
    `getNodeSnapshot()`/`getConnectionSnapshot()` dereferences in `VersionService`
    become relevant.
  - **Fixed in the entity, not only in the service.** `@AllArgsConstructor` was
    replaced by a hand-written constructor with the identical signature that
    turns a null collection into an empty one, next to field initialisers on all
    four lists. Lombok's generated constructor was overwriting those
    initialisers, which is exactly how the nulls got in; fixing only
    `saveVersion` would have left the door open for the next caller. No call site
    changed, because the signature did not.
  - The `@Setter` still accepts null on purpose — that is how
    `saveVersionFromParentWithNullSnapshotsDoesNotPropagateNull` simulates a row
    created before this change. `saveVersion` normalises what it copies from a
    parent, so legacy nulls stop at the parent and are not inherited.
  - **No migration.** Versions already stored have no rows in `versionXNode` or
    `versionXConnection`, so Hibernate already returns empty lists for them.
  - Written test-first: the four cases were red (one with the real
    `NullPointerException`) before the entity was touched. `mvn test` 233 → 237.
- 2026-09-16 — **The session and platform-ADMIN checks moved to `AuthUtil`.**
  Closes the duplication noted on 2026-09-15. The `session == null →
  UnauthorizedException("Authentication required")` block was written out **seven
  times** across `OrganizationService` (×4), `ProjectService` (×2) and
  `ProjectAccessGuard` (×1), the `platformRole == ADMIN` comparison five times,
  and `assertIsPlatformAdmin` twice in full. `AuthUtil` now owns
  `requireSession()`, `isPlatformAdmin(User)` and
  `requirePlatformAdmin(AppLogger, String)`.
  - **The logger is a parameter**, which is the one odd-looking part.
    `AuthUtil` is a static helper and `AppLogger` is an injected bean, so the
    alternative was either dropping the `warn` that records every refused
    platform-admin action, or leaving the two copies in place and only lifting
    the smaller pieces. Passing it keeps behaviour identical and removes the
    duplication completely; `util` depending on `logging` is fine, both are flat
    infrastructure packages.
  - **`ProjectAccessGuard.assertIsPlatformAdmin` was kept as a one-line
    delegation** rather than deleted: `VersionService` asks the guard for every
    other check, and sending it to `AuthUtil` for this one alone would split the
    guard's surface for no gain.
  - Pure refactor: no message, status code or behaviour changed, and the 237
    existing cases already covered the 401/403/allowed paths at every caller.
    The new `AuthUtilTest` (7) exists because `AuthUtil` had no tests of its own
    and now concentrates the rule — including that a refusal is logged with the
    caller's mail and that an unauthenticated call throws *before* logging,
    since there is no caller to name yet.
  - `mvn test` 237 → 244.
- 2026-09-16 — **`PATCH /users/me/password`**, the endpoint `UserService.
  changePassword` never had. The method had existed since the initial scaffold
  with no controller, no DTO, **no test** and no mention in any doc — the only
  reference in the repository was its own declaration.
  - **Exposed rather than deleted, for a reason that already shipped:**
    `POST /organizations/{id}/users/bulk` hands out generated passwords in a CSV
    and `POST /auth/register` lets an admin pick a password for someone else.
    Until now those passwords were permanent — there was no way, by any route,
    for their owner to replace one.
  - **First controller in the `user` feature.** `user/` already had `dto`,
    `model`, `repository` and `service`, so `controller` is the subpackage that
    was missing; `/users/me` is also where the pending user-ABM card will land.
    `AuthController` was the alternative and was rejected: it is where
    credentials are *exchanged*, not where an account is administered.
  - **The account comes from the session, never from the body.** There is no
    `userId` field to send, so the endpoint cannot be aimed at another user by
    construction rather than by a check. An admin resetting someone else's
    password is a different endpoint with its own authorization, and does not
    exist yet.
  - `currentPassword` carries `@NotBlank` but **no `@Size`**: it is verified
    against the stored hash, and rejecting it for being too short would leak
    that the stored password is short. `newPassword` keeps the 8-character
    minimum from `RegisterRequestDTO`.
  - `SecurityConfig` was checked and needs no entry: `/users/**` falls through
    to `anyRequest().authenticated()`, which is the intended rule.
  - **No screen yet, on purpose.** Decided as a separate card, so today the
    endpoint is only reachable from Swagger or a client. Until that card lands,
    a bulk-registered user still has no way to change their password *in the
    app* — the backend half is done, the loop is not closed for the end user.
  - `mvn test` 244 → 251: `UserServiceTest` 9 → 12 (the method had no coverage
    at all) and a new `UserControllerTest` (4).
- 2026-10-01 — **`Modal` now traps Tab and gives focus back on close.** The
  component already handled Escape, the scroll lock, `role="dialog"`,
  `aria-modal`, `aria-labelledby` and moving focus into the panel on open; what
  was missing was keeping Tab inside the panel and restoring focus afterwards.
  The fix lives entirely in `components/ui/Modal.tsx`, so `NewProjectModal` and
  `ProjectMembersModal` — the only two consumers — were not touched.
  - **No library.** `focus-trap-react` and Headless UI both solve this, but the
    frontend has four runtime dependencies and this is ~30 lines. There is
    precedent for hand-rolling it in `hooks/useDismissable.ts`.
  - **The focusable list is queried on every Tab, not captured on open.** This
    is the one decision the consumers force: `NewProjectModal` renders its
    organization `<select>` with `disabled={loadingOrganizations}`, and
    `ProjectMembersModal` replaces its whole body when `projectsApi.members()`
    resolves. A list captured at open time would be stale in both.
  - **`:disabled` was missing from the old selector**, which was a latent bug:
    `input, select, textarea, button, …` would have put the disabled `<select>`
    in the cycle, stalling Tab on a stop the browser refuses to focus. The
    selector now excludes disabled controls and filters out anything with no
    client rects.
  - **Only the two edges are intercepted.** In the middle of the panel the
    event is left alone, because the browser's own tab order reads the live DOM
    better than a hand-kept index. Verified: Tab on a middle element comes back
    with `defaultPrevented === false`.
  - **A document-level `keydown`, not a handler on the panel.** If focus ever
    leaves the panel — browser chrome, a programmatic `focus()` — a
    panel-scoped handler stops receiving events and the trap dies. The document
    listener detects that case and pulls focus back to the edge Tab was heading
    for.
  - **The focus-management effect depends on `open` alone, and must keep doing
    so.** `onClose` is an inline arrow at both call sites
    (`ProjectsPage.tsx:128` and `:134`), so a new identity on every parent
    render would re-run the cleanup and throw focus back to the page while the
    modal is still open. This is why it is a second effect rather than being
    merged into the Escape one, which does depend on `onClose`.
    `react-hooks/exhaustive-deps` is satisfied today because the effect body
    never reads `onClose`; keep it that way.
  - **The opener is restored only if `isConnected`.** It can be gone by the
    time the modal closes — a `ProjectsTable` row removed while the dialog was
    open — and focusing a detached node does nothing.
  - **The empty-list branch is deliberate, not dead code.** No panel can reach
    it while the close button renders, so it never fires today. It stays because
    the alternative, on a panel with nothing focusable, is Tab silently leaking
    to the page behind the dialog; it falls back to focusing the panel itself,
    which carries `tabIndex={-1}` for exactly that reason.
  - **Known, pre-existing, not changed here: the initial focus lands on the
    close button, not on the first field.** The header precedes the body in the
    panel, so the "Cerrar" button is the first focusable in document order —
    measured as
    `[button[aria-label="Cerrar"], input#name, select#org, textarea#desc, button#submit]`.
    The old `querySelector(FOCUSABLE)` picked it too, so this is not a
    regression, but it does mean a form modal opens with focus on dismiss
    rather than on the first input. Fixing it is a deliberate choice (focus the
    first field in the body, or the panel itself) and belongs in its own card.
  - **Verified without a frontend test setup, which is the real gap here.**
    There is still no vitest/jest in `frontend/`, so per `AGENTS.md` this
    shipped on `npm run build` + `npm run lint`. The behaviour was checked by
    rendering the real `Modal` under jsdom in a throwaway harness outside the
    repo, dispatching actual `Tab`/`Shift+Tab` events and asserting
    `document.activeElement`: 18 checks, all passing, covering a form-shaped
    panel with its `<select>` both enabled and disabled, a read-only panel whose
    only focusable is the close button, Tab and Shift+Tab at both edges and in
    the middle, focus pulled back after escaping the panel, focus restored on
    close, an opener detached while the dialog was open, and unmounting while
    open. **Note for whoever adds the test setup:** jsdom has no layout
    engine, so `getClientRects()` returns an empty list even for visible
    elements, which makes `focusablesIn` see nothing. The harness stubbed
    `Element.prototype.getClientRects`; a real suite will need the same stub or
    `happy-dom`. A focus trap is exactly the kind of thing that breaks silently
    in a later refactor, so this is a strong candidate for the first frontend
    test card.
- 2026-10-01 — **`docs/testing.md` now matches the code exactly.** The catalog
  described 228 of the 251 executions `mvn test` reports; the gap was the
  `node.*` classes (2 cases) and the `strategyCost.*` ones (20), which had never
  been catalogued, plus `money.MoneyAmountTest`, recorded as 6 cases when it has
  7 — `addsAll` was missing. Totals are now 237 catalogued cases, 251 surefire
  executions, and the "this catalog is still incomplete" warning is gone.
  - **`node.controller.NodeControllerTest` is filed as Unit, not Web**, even
    though it drives `MockMvc`. It builds the controller with
    `MockMvcBuilders.standaloneSetup`, so there is no Spring context and no
    `SecurityConfig`/`AuthFilter` chain — by the type legend at the top of the
    catalog that is Unit, and `Web` is reserved for `@WebMvcTest`. The
    distinction is not cosmetic: that test exercises a request which arrives
    already authorized, so it says nothing about who may create a node. The
    eleven `POST /nodes/**` endpoints still carry no authorization check.
  - **The catalog now records how thin the node coverage is.** One of the eleven
    creation endpoints is tested, and `NodeService`'s eleven save methods have
    one case between them. Writing that down is the point: the previous totals
    made the suite look like it covered more than it does.
  - **Counts were reconciled mechanically, not by eye.** Every case name in the
    catalog was matched against the `@Test`/`@ParameterizedTest` methods in
    `backend/src/test`, in both directions, so there are no documented cases
    that do not exist and no tests missing from the catalog: 23 classes, 237
    against 237. Per-class surefire output was then compared with the summary
    table. Worth repeating whenever the catalog drifts again, which it will.
- 2026-10-01 — **Project deletion will be a logical one (`active = false`), not a
  physical `DELETE`.** Decided by the team before any code was written, and it
  shapes both halves of the project ABM card.
  - **Why logical.** A physical delete depends on the still-open question of
    which project a child version belongs to: `Version.parentVersion` is a
    `@ManyToOne` with no cascade and `fk_version_parent` carries no
    `ON DELETE`, so deleting a project's versions in the wrong order violates
    that constraint, and a child living in another project would be left
    pointing at a parent that no longer exists. The logical delete does not
    touch that question. The history — versions, changes, who was a member — is
    also part of what the product is for.
  - **No FK in this schema cascades.** `project_member.project_id`,
    `version.versions_id`, `version.parent_version_id` and
    `project.organization_id` are all plain `REFERENCES`, so a physical delete
    would have depended entirely on Hibernate issuing child deletes in the
    right order, which the test profile cannot check: it runs H2 with
    `ddl-auto=create-drop` and Flyway disabled, so the real constraints are
    never exercised.
  - **Zero migrations.** `active BOOLEAN NOT NULL DEFAULT TRUE` already exists
    on `project` (V3), `project_member` (V4) and `version` (V5), and
    `BaseEntity` already carries `deactivate()`/`activate()`. The flag was
    there from the start and nothing read it: no repository query filtered on
    it, and its only consumers were two DTOs reporting a *user's* account state.
  - **The deactivation cascades to members and versions**, rather than leaving
    every read to remember filtering by the owning project's flag. The cascade
    walks `project.getVersions()` — the project's own list — and not the
    parent/child tree, which is what keeps it independent of the open modelling
    question. Verified that `project.addVersion` is called in exactly one place,
    `ProjectService.saveVersion`, so every version created through
    `POST /projects/{id}/version` is in that list; the only versions outside it
    are the detached ones from `POST /version/createtest`, which belong to no
    project by definition.
  - **A platform ADMIN still reaches versions of a deactivated project.**
    `assertCanViewVersion`/`assertCanEditVersion` return early for platform
    admins before resolving the owning project, so the filter never runs for
    them. Kept deliberately: without it there would be no way to inspect or
    revive a project after it was deactivated.
  - **The frontend cannot tell who may edit.** `ProjectSummaryDTO` does not
    carry the caller's permissions, so the row actions render for every user and
    an unauthorized click comes back as a `403` shown in an `Alert`. Extending
    the summary DTO with per-caller permissions is its own card.
  - **`Organization` has the same shape and is deliberately left alone** — an
    `@OneToMany` to `projects` with `CascadeType.ALL` and no DELETE endpoint.
    Whatever is decided here should eventually apply there; noted as future
    work, not done.
- 2026-10-01 — **`PATCH /projects/{projectId}`**, the first half of the project
  ABM card.
  - **`MANAGE_PROJECT`, not `EDIT_PROJECT`.** The guard already separates the
    two: `EDIT_PROJECT` is for a project's *contents* — its versions, nodes and
    connections — and `MANAGE_PROJECT` is for administering the project itself.
    Renaming is administration, so only project ADMINs and platform admins pass.
  - **True partial semantics: a null field means "leave it".** The DTO carries
    `@Size` but no `@NotBlank`, because Bean Validation skips nulls, and the
    service rejects the two degenerate bodies validation cannot catch — both
    fields null, and a field present but whitespace-only. `@Size(min = 2)`
    happily accepts two spaces, which is why the blank check exists at all.
  - **`organizationId` is not patchable.** Moving a project between
    organizations changes who can see it and has its own authorization rule
    (`createProject` requires membership of the target organization). Left out
    on purpose; it is a different card.
  - **A domain method on the entity, not `@Setter`.** `Project.updateDetails`
    ignores nulls, in the shape of `BaseEntity.deactivate()`. Lombok's
    `@Setter` on `Version` is exactly what produced the null-snapshot bug of
    2026-09-15, and that is not worth repeating for two fields.
  - **Body validation runs before the project lookup**, so a malformed patch
    answers `400` without revealing whether the id exists; the permission check
    still runs after the lookup, keeping an unknown id at `400` as the other
    endpoints do.
  - **The edit modal sends only what changed**, and closes without a request
    when nothing did. That uses the partial semantics instead of echoing both
    fields back, so an unchanged description cannot clobber a concurrent edit.
  - `mvn test` 251 → 267: `ProjectServiceTest` 31 → 41 and
    `ProjectControllerTest` 17 → 23.
- 2026-10-02 — **`DELETE /projects/{projectId}`**, the second half of the project
  ABM card, implementing the logical delete decided on 2026-10-01.
  - **`ProjectService.deactivateProject` deactivates the project, then every
    member and every version in `Project.versions`**, inside one transaction.
    The cascade walks the project's own version list rather than the
    parent/child tree, which is what keeps it clear of the open question about
    which project a child version belongs to.
  - **Idempotent.** Deleting an already inactive project resolves it,
    authorizes the caller, logs at `debug` and returns without a second write.
    That is what a `DELETE` is supposed to do, and it keeps a double click from
    bumping `lastModified`.
  - **`MANAGE_PROJECT`**, the same bar as `PATCH`: deleting is administering the
    project, not editing its contents.
  - **Five read points now filter on `active`.** `findSummaries` and
    `findSummariesForMember` filter `p.active`, their `memberCount` subqueries
    filter `pm.active`, `findIdByVersionId` filters both `v.active` and
    `p.active`, and `listMembers` moved from `existsById` to
    `existsByIdAndActiveTrue`. The project-list filter is not optional: without
    it the delete would do nothing visible.
  - **`findIdByVersionId` checks both flags on purpose.** The cascade already
    guarantees that a deactivated project has deactivated versions, so
    `v.active` alone would do. `p.active` is there so the guard still refuses if
    a project is ever deactivated by some path that does not cascade — a direct
    database edit, or a future endpoint that forgets.
  - **First `@DataJpaTest` in the repository**, and the reason it exists: no
    mocked test can tell whether a `@Query` actually excludes a row. The
    catalog's type legend gained a **Data** entry for it, because the slice is
    neither Unit (it has a real database) nor Web nor a full `@SpringBootTest`.
  - **Each filter was verified by mutation, not just by a passing test.** The
    four filters were removed one at a time and the suite re-run; each removal
    turned exactly one case red — `findSummariesExcludesADeactivatedProject`,
    `findIdByVersionIdIgnoresADeactivatedVersion`,
    `findIdByVersionIdIgnoresAVersionOfADeactivatedProject` and
    `findSummariesCountsOnlyActiveMembers`. A green test over a query nobody
    has tried to break proves very little; this is the cheap way to find out.
  - **The confirm button is a `primary`, not a `danger`.** `Button` has only
    `primary`/`secondary`/`ghost`, and the missing `danger` ramp in `@theme` was
    already noted on 2026-09-10. The dialog carries the weight in its copy
    instead, and says the project can be recovered, which is true under the
    logical delete.
  - **`RowAction` is gone from `ProjectsTable`.** It existed only to render the
    two disabled placeholders; with both actions wired there is nothing left for
    it to do.
  - `mvn test` 267 → 289: `ProjectServiceTest` 41 → 48,
    `ProjectControllerTest` 23 → 27, and a new `ProjectRepositoryTest` (11).
- 2026-10-02 — **`Modal` now puts the initial focus on the first field of the
  body, not on the close button.** This supersedes the note of 2026-10-01 that
  recorded the old behaviour as known and unchanged.
  - **A second ref on the body**, rather than filtering the close button out of
    the selector. The header precedes the body in the panel, so the X was simply
    the first focusable in document order. Initial focus now queries
    `focusablesIn(bodyRef.current)`; the Tab trap still queries the panel, so
    the X stays in the cycle — it only stops being where the modal opens.
  - **Where each modal now lands:** `NewProjectModal` and `EditProjectModal` on
    their name input, `DeleteProjectDialog` on "Cancelar", which is the safe
    action and a good default for a destructive dialog, and
    `ProjectMembersModal` on the panel itself, because its body is a read-only
    table with nothing focusable in it. Focusing the dialog is the standard
    fallback for that case: the panel carries `role="dialog"` and
    `aria-labelledby`, so a screen reader announces it, and Escape still closes.
  - **That fallback exposed a leak, which is fixed here.** With focus on the
    panel, the panel is not one of the focusables, so the old edge test —
    `active === firstFocusable` / `active === lastFocusable` — matched neither,
    and `panel.contains(active)` was true because `contains` includes the node
    itself. `Shift+Tab` therefore fell through uninterrupted and moved focus
    backwards out of the dialog, onto the page behind it.
  - **The edge test is now an index, not a containment check.**
    `focusables.indexOf(document.activeElement)` returning `-1` means "not in
    the cycle" and routes focus to the edge Tab was heading for, which covers
    both the panel and anything outside the dialog in one branch, and let the
    `contains` call go. Plain Tab from the panel now moves to the first
    focusable explicitly instead of relying on the browser doing it.
  - **Verified by re-running the jsdom harness**, which went from 18 checks to
    21: the three new ones cover the panel fallback, Tab from the panel entering
    the cycle, and the `Shift+Tab` leak. Restoring the old `contains` check
    turns four of them red, so the fix is load-bearing rather than cosmetic.
- 2026-10-02 — **A `danger` colour ramp and a matching `Button` variant.** The
  gap noted on 2026-09-10 — error states using Tailwind's default reds with no
  `danger` ramp in `@theme` — is half closed: the ramp exists and the button
  uses it.
  - **The ramp carries Tailwind v4's own red values, on purpose.** Declaring it
    in `@theme` follows what the file already asks for ("reuse these instead of
    raw hex"), while keeping the values identical to the reds already on screen
    means migrating `Alert`, `TextField`, `TextArea`, `NewProjectModal` and
    `OrganizationPicker` later is a find-replace with no visual diff at all.
    The steps declared — 50, 200, 400, 600, 700 — are exactly the ones those
    five files use, so nothing will be missing when that happens. Tailwind
    drops the unused ones from the build, so 50 and 200 cost nothing today.
  - **Contrast, measured rather than assumed**, since this file keeps a WCAG
    budget: `danger-600` is 4.76:1 against white and `danger-700` is 6.42:1, so
    white text on the fill and on the hover both clear AA for body text. It is
    the same shape as `primary`, which is `brand-800` (5.13:1) hovering to
    `brand-900` (7.87:1).
  - **The focus ring moved from `base` into the variants.** It had to:
    `ring-brand-400` and `ring-danger-400` set the same property, and which one
    wins is decided by the order of the generated stylesheet, not by the order
    of the class string, so a red button could not simply append its ring. The
    three existing variants kept `ring-brand-400`, so none of them changed.
  - **`danger-400` for the ring, knowing it is 2.89:1 against white** and so
    under the 3:1 that WCAG 2.2 asks of a non-text indicator. `brand-400`, the
    ring every other button has used since the beginning, is no better. Matching
    it keeps the system coherent; fixing the focus ring is a system-wide change
    and belongs in its own card.
- 2026-10-03 — **`PATCH /users/me`**, the first half of the user ABM. Only the
  caller's own profile: `firstName`, `lastName` and `jobTitle`.
  - **No authorization check, by construction.** The account comes from
    `AuthUtil.requireSession()` and there is no `userId` field in the DTO, so
    the endpoint cannot be aimed at another account — the same shape as
    `PATCH /users/me/password`. An admin editing somebody else is a different
    endpoint, and it is paused pending a team decision.
  - **`mail` and `platformRole` are not patchable.** `mail` is the login
    identity, is `UNIQUE`, is normalised by `User.normalizeMail` and travels in
    the JWT claims, so changing it invalidates live sessions in a way that is
    not obvious from the call. `platformRole` grants the platform-admin bypass
    present in every guard in the system; promoting someone is not editing a
    profile and belongs in its own endpoint with its own log.
  - **The three fields do not share the same blank rule, and that is
    deliberate.** Under partial semantics null means "leave it", so without an
    exception a job title could be set but never removed. `jobTitle` is
    nullable with no default — V7 says accounts predating it simply have none —
    so a blank job title clears it to `null`. `firstName` and `lastName` are
    `NOT NULL`, so a blank one is rejected with a `400`. `@Size(min = 2)` alone
    would accept two spaces, which is why the service checks for blanks at all.
  - **`User.updateJobTitle` was removed**, subsumed by the new
    `updateProfile(firstName, lastName, jobTitle)`. It had been dead since it
    was written: declared on the entity and called from nowhere, exactly like
    `changePassword` before its endpoint existed. **`updatePlatformRole` is
    still dead and was left alone** — the admin-edit card will use it.
  - **The blank-to-null rule lives on the entity**, not in the service, because
    "a blank job title means no job title" is a rule about the field rather than
    about the request. The service rejects what is invalid; the entity
    normalises what it stores.
  - **The frontend updates the cached user instead of re-reading it.** The top
    bar renders the name and job title from `useAuth().user`, so it would go
    stale after a save. Calling the existing `refresh()` would have worked, but
    it posts to `/auth/refresh`, which mints a whole new session — rotating both
    tokens as a side effect of saving your own name is a surprise waiting for
    whoever debugs it next. Instead `session.saveUser` and an `updateUser`
    action write the user the `PATCH` already returned. No extra round trip.
  - **The page sends only what changed**, and when nothing did it shows the
    success state without calling the API, which also avoids the all-fields-null
    `400`.
  - **`/profile` is outside `RoleRoute`**: every authenticated user has a
    profile, unlike `/admin/**`. Reachable from a new "Mi perfil" entry in
    `UserMenu`, which until now only offered logging out.
  - **This gives `jobTitle` its first screen.** The field has existed since V7
    in the database, the entity, `RegisterRequestDTO`, `UserSummaryDTO`,
    `OrganizationMemberDTO` and `ProjectMemberDTO`, and is displayed in the top
    bar and both member tables — but `RegisterForm` never sent it, so nothing in
    the app could set it.
  - **Still not closed: `PATCH /users/me/password` has no screen.** A profile
    page is its natural home and adding the form there needs no backend work.
    Kept out of this card on purpose, as its own next one.
  - `mvn test` 289 → 302: `UserServiceTest` 12 → 20 and
    `UserControllerTest` 4 → 9.
- 2026-10-03 — **`login` and `POST /auth/refresh` now refuse deactivated
  accounts.** `app_user.active` has existed since V1 with no query reading it,
  so until now a logical delete of a user would have been decorative: the
  account kept logging in.
  - **The active check runs after the password check, and the order is the
    point.** Login answers the same generic message for an unknown email and a
    wrong password, so it does not leak which addresses exist. Checking `active`
    first would have broken that: a distinctive "deactivated" reply would tell
    anyone that the address is registered. Checking it second means the specific
    message only reaches someone who already proved they know the password,
    which tells them nothing they did not have.
  - **Login answers `403`, not `401`**, and not for taste: the response
    interceptor in `api/client.ts` retries a refresh on **every** `401`, and
    `authApi.login` goes through that client. A `401` from login would make the
    interceptor try to refresh with whatever stale token is in storage and
    replay the login. A `403` reaches the form untouched.
  - **Refresh answers `401`**, matching the two returns already in that method
    and landing in the `catch` of `AuthProvider.refresh`, which clears the
    session and logs the user out.
  - **No per-request check, deliberately.** `SessionService` rebuilds the user
    from the JWT claims without touching the database, which is the stateless
    trade-off `SecurityConfig` already took. **The consequence: an access token
    issued before the deactivation keeps working until it expires — 60 minutes
    by default.** At that point the client refreshes, the refresh is refused and
    the session is cleared. Immediate revocation would need stateful sessions and
    is a separate decision.
  - **No log on the refresh branch.** `AuthController` has no `AppLogger`
    injected and adding one is a constructor change outside this card; the
    `warn` in `UserService.login` covers the case worth recording.
  - **Verified by mutation.** Removing the login check turns
    `loginRejectsADeactivatedAccount` red; moving it *before* the password check
    turns `loginChecksThePasswordBeforeTheActiveFlag` red with
    `expected IllegalArgumentException but was ForbiddenException`, which is the
    enumeration leak caught directly; removing the refresh check turns
    `refreshRejectsADeactivatedAccountWith401` red. In that last one the mutated
    path then crashes on an unstubbed mock and answers `500` rather than `200`,
    so the assertion carrying the real claim is the
    `verify(sessionService, never()).create(...)` beside it.
  - **A hole this opens, worth knowing before the delete endpoints land:** a
    platform admin who deactivates their own account is now locked out of the
    app, and `AdminSeeder` does not rescue them — it recreates the default admin
    only when the account does not exist, and a deactivated account exists. That
    is question 5 of the team's authorization document. Nothing here can trigger
    it, because this card adds no way to deactivate anybody; it becomes reachable
    with the user DELETE.
  - `mvn test` 302 → 306: `UserServiceTest` 20 → 22 and
    `AuthControllerTest` 14 → 16.
- 2026-10-03 — **The five authorization questions for the user ABM are
  answered.** Decided by the team; recorded here as the reference the remaining
  cards build on. The question that framed all of them is that a user can belong
  to several organizations (`UNIQUE (organization_id, user_id)`), so the account
  is the platform's, not any one organization's.
  - **A user edits their own profile.** `PATCH /users/me` with `firstName`,
    `lastName` and `jobTitle`. Already built.
  - **An organization OWNER does not edit other people's accounts.** Creating
    users stays theirs — single and bulk — but editing a profile belongs to the
    account's owner or to a platform admin. This is the most restrictive of the
    three options that were on the table, and it keeps an OWNER of one
    organization from changing what another organization sees.
  - **An OWNER removes a membership, never an account.** The reach is
    `DELETE /organizations/{organizationId}/members/{memberId}`: the user leaves
    that one organization and keeps signing in everywhere else. Deactivating the
    account platform-wide is not an OWNER's to do. **That endpoint does not
    exist yet** — it is a card of its own, and it is the one an OWNER actually
    wants when they say they need to remove somebody.
  - **Only a platform ADMIN changes `platformRole`,** and the operation refuses
    to leave the platform without one: an admin cannot demote themselves if they
    are the last active ADMIN. It is its own endpoint, not part of the profile
    `PATCH` — the role grants the platform-admin bypass present in every guard.
  - **The last active ADMIN cannot deactivate themselves.** Same rule from the
    other direction, and it closes the hole recorded with the login hardening:
    a self-deactivated admin is locked out of the app, and `AdminSeeder` does not
    rescue them because it only recreates the default admin when the account does
    not exist.
  - **What this changes about the cards that were paused.** The admin-edit card
    shrinks to platform admins only, so it needs no organization-scoped rule at
    all. The user-delete card gains the last-admin guard. And a third card
    appears that the original plan did not have: removing a membership, which is
    the operation an OWNER was missing. The listing card is unaffected — it was
    waiting on a different question, whether the list is per organization or
    platform-wide.
- 2026-10-03 — **`PATCH /users/me/password` finally has a screen.** The endpoint
  shipped on 2026-09-16 with the note that the loop was not closed for the end
  user; a bulk-registered account could not replace its generated password from
  inside the app. No backend work here — the endpoint and its seven tests were
  already in place.
  - **A second card on `ProfilePage`**, not a route or a modal of its own. Same
    "my account" context, the page is already routed, and a separate route for
    one form buys nothing. Both cards gained an `h2` now that there are two.
  - **Its own component in `components/auth/`**, beside `LoginForm` and
    `RegisterForm`, because `ProfilePage` already carried six pieces of state
    and a second form inline would have made it hard to read. Pages compose
    forms here; this keeps that split rather than opening a one-file directory.
  - **A confirmation field, unlike `RegisterForm`, and the difference is
    real.** There an admin types a temporary password they are about to hand
    over, and a typo is undone by handing over another one. Here the user
    replaces their own password, and **this application has no recovery path at
    all**: no forgot-password endpoint, no admin reset, nothing. A typo would
    mean fixing the row in the database. The confirmation is client-side only
    and does not touch the DTO.
  - **No "must differ from the current password" rule.** The backend has none,
    and adding it only in the client would be inventing a rule that a `curl`
    walks past.
  - **The wrong-password error goes in an `Alert`, not on the field.** The
    backend answers `400 Current password is incorrect`; pinning it to the field
    would mean matching that English string, which is fragile and breaks the day
    the language decision lands. Every other form in the app surfaces backend
    errors the same way.
  - **The session survives the change, and so do the ones on other devices.**
    The backend replaces the hash and nothing else: the JWT is stateless and
    there is no session revocation, so a token issued before the change stays
    valid until it expires, anywhere it was issued. Staying signed in here is
    right; invalidating the others would need stateful sessions, the same
    trade-off recorded with the login hardening. Logging the user out locally
    would only look like a fix.
  - **The three fields are cleared on success**, so the plaintext does not sit
    in component state afterwards.
  - `docs/testing.md` is unchanged: no new backend behaviour, so no new cases.
    `mvn test` stays at 306.
- 2026-10-03 — **`DELETE /organizations/{organizationId}/members/{memberId}`**,
  the endpoint decision 3.3 called for: an organization OWNER removes somebody
  from their own organization, and never deactivates the platform account.
  - **Physical delete, unlike `Project`.** The argument that decided `Project`
    does not apply: there the logical delete won because the history *is* the
    product, and a membership carries no history — nothing beyond the (user,
    organization) pair and its roles, while the work it gave access to lives in
    the projects and versions, which are untouched. Two things settled it. The
    unique constraint `uq_org_member_org_user (organization_id, user_id)` means
    a deactivated row keeps occupying the pair, so `addMember` — whose check
    does not read `active` — would answer "User is already a member" and the
    feature would be remove-once-never-re-add unless `addMember` learned to
    reactivate. And four read points would have needed an `active` filter, two
    of them authorization paths (`assertIsMemberOf` and `assertCanManageUsers`),
    which is four chances to forget. What is lost is an audit trail of who was
    in an organization when; nothing audits that today, and if the team wants it
    the answer is the logical delete plus the reactivation path.
  - **`OrganizationMember.active` stays unused, and the name is already taken.**
    The field has existed since V3 and no query reads it. The one `active` the
    API exposes, in `OrganizationMemberDTO`, carries `user.isActive()` — the
    account's state, not the membership's, as that record's own note says.
  - **Project memberships are removed with it.** Project access never consults
    organization membership: `ProjectAccessGuard` reads `projectMemberRepository`
    only, and the organization matters in `createProject` alone. Without the
    propagation, "removed from the organization" would leave every project
    permission intact, which is not a strange state but a hole.
  - **A project can be left with no ADMIN, and that is accepted.** If the person
    removed was its only ADMIN, the project keeps running with none. Decided as
    a consequence rather than an error; blocking it would make removing someone
    depend on project-level state the organization screen cannot show.
  - **Loaded entities and `deleteAll`, never a bulk `DELETE`.**
    `ProjectMember.roles` cascades with `orphanRemoval` and its `permissions` are
    an `@ElementCollection`, so a `@Modifying` bulk delete would skip both and
    violate `project_member_role.project_member_id`. It would read as an
    optimisation and break.
  - **The organization check lives in the query, not in a comparison.** The
    route carries two independent ids, so a member of another organization must
    not be removable by guessing an id. The first attempt compared
    `member.getOrganization().getId()` against the path id and threw a
    `NullPointerException` on the first test run; the fix was not to flip the
    comparison but to let the database answer, via
    `findByIdAndOrganizationId`. One query, no null equality, and it refuses a
    foreign member with the same `Member not found` as a non-existent one — a
    distinctive message would let an owner probe which membership ids exist
    elsewhere.
  - **An OWNER may remove themselves, and there is no last-owner guard.**
    `createOrganization` adds no members at all, so **an organization with zero
    owners is the state it is born in**, not an anomaly to defend. The guard
    from decisions 3.4 and 3.5 does not transfer: the last platform ADMIN is
    irrecoverable because nobody could promote anyone, while an organization with
    no owner is recovered by any platform admin adding one.
  - **The cascade test was worthless until a mutation exposed it.** It asserted
    zero `ProjectMemberRole` rows after the delete and passed with the cascade
    removed from the entity — because without the cascade the role was never
    written, so the assertion was vacuously true. It now asserts one role
    **before** the delete, and the mutation turns it red. The two query filters
    were mutation-checked the same way: dropping the organization filter breaks
    two cases, dropping the user filter breaks one.
  - **Still open, and the real fix: project access does not require organization
    membership.** Propagating on removal closes the case this endpoint opens, but
    somebody added straight to a project without belonging to the owning
    organization still gets in. Making every project guard consult organization
    membership is a change across all of them and belongs in its own card.
  - **No frontend.** There is no organization-members screen yet —
    `AdminOrganizationsPage` is a form and a list of names — so the UI waits on
    the Admin redesign, which is still blocked on whether the user list is per
    organization or platform-wide.
  - `mvn test` 306 → 325: `OrganizationServiceTest` 23 → 33,
    `OrganizationControllerTest` 18 → 22, and a new
    `ProjectMemberRepositoryTest` (5), the second `@DataJpaTest` in the
    repository.
- 2026-10-03 — **`PATCH /users/{id}/role` and `DELETE /users/{id}`**, built
  together because they share one invariant. Platform administrators only; the
  check runs in the service, which holds the `AppLogger` that
  `AuthUtil.requirePlatformAdmin` needs, the way `createOrganization` already
  does it.
  - **One invariant replaces two identity rules: at least one active ADMIN must
    remain.** Decisions 3.4 and 3.5 were written as protections against demoting
    or deactivating *yourself*, but the self-case is the only way to reach zero:
    a caller must be a platform ADMIN, so if the target is a *different* active
    ADMIN then two exist and removing one leaves one. The invariant is also
    strictly stronger than an identity check, because of the login hardening of
    the same day — a deactivated admin keeps a valid access token for up to an
    hour, and in that window could demote the last *other* active admin. Caller
    and target differ there, so an "is it you?" test would allow it; counting
    active admins refuses it.
  - **The guard is skipped where it cannot bite:** promotions, a target that is
    already a `USER`, a target that is an inactive ADMIN (never part of the
    count), and an unchanged role. Each of those is a case in the suite
    asserting the count query is never even called.
  - **Refused with `IllegalArgumentException` (400), not `ForbiddenException`
    (403).** The caller *is* authorized; it is the resulting state that is
    refused. Throughout this codebase a `403` means "wrong caller", and
    borrowing it for a state conflict would blur that. `409` would be the
    textbook answer and there is no handler for it.
  - **Deactivating a user propagates nothing**, and that is the design the UI
    already assumes. Both membership DTOs expose an `active` that carries
    `user.isActive()`, and `ProjectMembersModal` renders **"Suspendido"** beside
    the name from it — so the member lists were built to show a suspended
    account, and propagating would delete what that screen exists to display.
    The account cannot sign in anyway, keeping the row preserves who was on a
    project, and the project member count filters `pm.active`, so a suspended
    member still counts and the number still matches the rows on screen.
    `UserService` has no membership repository, so it cannot propagate by
    construction.
  - **Contrast with removing an organization membership**, shipped the same day:
    that is about one organization's roster and deletes the row; this is about
    the account and keeps every row. Different operations, different semantics.
  - **Third `@DataJpaTest`, and a trap it walked into.** The `test` profile
    points at `jdbc:h2:mem:enerscope;DB_CLOSE_DELAY=-1` — a *named* in-memory
    database that outlives each Spring context and is shared with the
    `@SpringBootTest` one, where `AdminSeeder` **commits**
    `admin@enerscope.org`. `app_user.mail` is `UNIQUE`, so the first version of
    `UserRepositoryTest`, which persisted that same address, did not fail
    cleanly: it blocked on a lock held by a surefire JVM that was still alive,
    and the run hung for minutes. Every address in that class is now prefixed
    `count-`. Worth knowing before the next repository test: committed seed data
    is visible to every context, and a colliding unique value hangs rather than
    throws.
  - **Mutation-checked, and a derived query resists the obvious mutation.**
    Renaming `countByPlatformRoleAndActiveTrue` breaks compilation at every call
    site, which is itself the argument for derived queries over hand-written
    JPQL: the name *is* the specification. The realistic mutation is someone
    replacing the derivation with explicit JPQL, so that is what was tried —
    dropping the `active` filter turns two cases red, dropping the role filter
    turns two red.
  - **No frontend, and the queue behind the Admin redesign is now four
    endpoints:** this pair, `PATCH /users/{id}/role`, and the organization
    membership removal all wait on a users screen, which waits on `GET /users`,
    which waits on the decision of whether that list is per organization or
    platform-wide. They are reachable from Swagger and absent from the product.
    That decision has stopped being one card among several.
  - **`PATCH /users/{id}` for someone else's profile was deliberately not
    built.** Since a user can edit their own name and job title, an admin
    editing other people's profiles unblocks nothing.
  - `mvn test` 325 → 353: `UserServiceTest` 22 → 38,
    `UserControllerTest` 9 → 17, and a new `UserRepositoryTest` (4).
- 2026-10-03 — **`GET /users` and the Usuarios screen (C1).** The list is
  platform-wide and platform-admin only. Decided that way because
  `POST /auth/register` creates accounts outside every organization, so a list
  scoped per organization would leave them visible from nowhere.
  - **`organizationCount` is in the projection, and it is the point.** Showing
    the account without it would still not say the account is *orphaned*; a `0`
    in that column is what makes the problem the decision was made for visible.
    It is a correlated subquery, the shape `ProjectSummaryDTO.memberCount`
    already uses. Organization *names* are not included: they are a collection,
    and JPQL cannot build one into a record — the limitation already written
    down for `ProjectMemberRepository.findByProjectIdWithUser`.
  - **It counts every membership row, with no `active` filter**, because
    removing an organization membership is a physical delete, so there are no
    inactive membership rows to exclude.
  - **This is the one list that must NOT filter on `active`**, which runs against
    the habit of the last four cards. Every other list learned to hide
    deactivated rows; here a platform admin has to see suspended accounts,
    because this screen is the only place one could ever be revived. The state
    is a column, not a filter, and a mutation adding `WHERE u.active = true`
    turns `listItemsIncludeDeactivatedAccounts` red.
  - **No pagination, consistent with every other list, and the note is that this
    one differs in kind.** `GET /projects` already returns every project
    unpaginated for an admin, so the precedent is set — but a project is created
    deliberately while `POST /organizations/{id}/users/bulk` can add hundreds of
    accounts from one CSV. Paginating only this endpoint would leave the
    repository with two conventions; when it is done it should cover the three
    lists together.
  - **Ordered by first then last name.** A roster table is read to find a
    person, and the search box covers lookup; `findSummaries` orders by
    `lastModified DESC` because a project list is read for recent activity.
  - **`RoleBadge` was dead code and this is its first use.** It was written for
    the auth portal, noted as unused on 2026-09-10, and renders the raw enum. It
    now carries a label map — "Administrador"/"Usuario" — matching what
    `UserMenu` already does inline, so the badge no longer puts `ADMIN` in a
    Spanish interface.
  - **`RowButton` was extracted to `components/ui/`.** It was private to
    `ProjectsTable`, and it is a genuine primitive: an icon button with an
    `aria-label` and a focus ring. `ProjectsTable` now imports it.
  - **`headerCell`/`bodyCell` were deliberately left duplicated.** They were
    already copied in `ProjectsTable` and `ProjectMembersModal`, and `UsersTable`
    makes a third. Extracting two short class strings across tables with
    different column counts pays little; noted rather than done.
  - **The create form moved into a modal behind a button**, the shape
    `ProjectsPage` uses, and it refreshes the table through `RegisterForm`'s
    existing `onSuccess` callback. `useUsers` is modelled on `useOrganizations`.
  - **The projection and its subquery were mutation-checked.** Decorrelating the
    subquery (counting every membership rather than the user's) turns
    `listItemsDoNotCountAnotherUsersOrganizations` red with `expected: <1> but
    was: <3>`.
  - **Timing note for whoever runs a single `@DataJpaTest` here.** Nine cases in
    `UserRepositoryTest` measure 0.38s in total, but the class took eight minutes
    when run on its own: the cost is Spring context startup scanning a classpath
    that lives on iCloud Drive, where cold files are materialised on demand. In
    the full suite the context is built once and shared by the three
    `@DataJpaTest` classes, and the whole run is about 20 seconds. The tests are
    not slow; the first context on cold files is.
  - **C2 and C3 are what remains.** The two user actions
    (`PATCH /users/{id}/role`, `DELETE /users/{id}`) go on this table next. The
    organization membership removal does **not**: it acts on one organization's
    roster, so it belongs to an organization-members screen, which needs the
    already-existing `GET /organizations/{id}/members` wired to a frontend.
  - `mvn test` 353 → 364: `UserServiceTest` 38 → 41,
    `UserControllerTest` 17 → 20, `UserRepositoryTest` 4 → 9.
- 2026-10-04 — **The Usuarios screen got its actions (C2), plus the reactivate
  endpoint the previous card left missing.**
  - **`POST /users/{id}/reactivate` was added rather than deferred.** C1's
    justification for listing deactivated accounts was that this is the only
    screen one could be revived from — and no endpoint could revive one:
    `BaseEntity.activate()` had been declared since the first migration and
    called from nowhere, dead in the same way `updateJobTitle` was. Shipping the
    column without it would have shown a state with no way out, which is worse
    than not showing it.
  - **It takes no last-admin check**, because reactivating can only *add* an
    active administrator. A case asserts the count query is never called, so the
    reasoning is pinned rather than just written here.
  - **`POST .../reactivate`, not a `PATCH` with an `active` field.** The second
    would have reused `PATCH /users/{id}`, which is precisely the
    edit-someone-else's-profile endpoint the team decided not to build, and a
    `DELETE` that toggles would be worse.
  - **The role modal is a select, not a pair of confirm dialogs.** With two
    roles a directional dialog ("promote?" / "demote?") needs two texts and
    breaks the day a third role appears; the select maps one-to-one onto
    `UpdateRoleRequestDTO` and shows the current role as its starting value. It
    closes without calling the API when the role is unchanged.
  - **`LockIcon` for the role, deliberately not `PencilIcon`.** In
    `ProjectsTable` the pencil means "edit this entity", and editing another
    person's profile is exactly what was decided against; a pencil here would
    promise something no endpoint does. The reactivate action needed an icon
    that did not exist, so `UndoIcon` was drawn into `icons.tsx` — the file
    exists to hold hand-drawn icons rather than pull in a dependency.
  - **A warning when an admin deactivates themselves.** Decision (B) allows it
    while other admins remain, so hiding the action on your own row would be
    wrong. What is not obvious is the consequence: the session is stateless, so
    the app keeps working until the access token expires — up to an hour — and
    only another admin can bring the account back. The dialog says so when
    `user.id === caller.id`.
  - **No per-row permission gating.** `/admin/users` sits behind
    `RoleRoute role="ADMIN"`, so only platform admins reach the page at all.
    This is the opposite of `ProjectsTable`, where the row actions render for
    everyone and an unauthorized click comes back as a `403`, because that page
    is open to every user.
  - **The last-admin refusal will read in English.** `getErrorMessage` prefers
    the backend message, so an admin demoting themselves as the last one sees
    "The platform would be left without an active administrator" in the alert.
    It is the most visible instance yet of the open language question, because
    it is a message an administrator will actually hit.
  - **Frontend untested, as every UI card here.** `npm run build` and
    `npm run lint` are the gate; the reactivate half is covered on the backend.
  - `mvn test` 364 → 372: `UserServiceTest` 41 → 47 and
    `UserControllerTest` 20 → 22.
- 2026-10-04 — **The Organizaciones screen and the membership removal (C3).**
  The page went from a form plus a list of names to the table-and-modal shape
  `ProjectsPage` uses, and the `DELETE .../members/{memberId}` endpoint from
  2026-10-03 finally has a caller.
  - **Two `Modal`s cannot be stacked, so the confirmation lives inside the
    members modal.** Both of `Modal`'s effects are document-level and keyed on
    `open`: two open modals mean two Escape listeners, two Tab traps each
    querying its own panel, and a scroll lock restored by whichever unmounts
    last. The members modal therefore has two states — the roster and the
    confirmation, with a "Volver" — rather than opening a second dialog over the
    first. Worth knowing before the next nested-dialog idea.
  - **The orphaned-project warning is written as a possibility, because the UI
    cannot know.** Detecting that the person was a project's only ADMIN would
    need per-project admin counts, and no endpoint gives them. The copy says "si
    era el único administrador de alguno de ellos, ese proyecto queda sin
    administrador" — conditional on purpose rather than asserting something
    unverified.
  - **The self-removal warning says the opposite of what it would elsewhere.**
    This page is behind `RoleRoute role="ADMIN"`, so only platform admins reach
    it, and a platform admin removing their own membership **keeps full access
    through the admin bypass**. The alert says they stop appearing as a member
    and that their access continues through the role, not the membership —
    unlike the user-deactivation dialog of the previous card, where access is
    genuinely lost.
  - **`OrganizationDTO` gained `memberCount`,** which turned
    `listForCurrentUser` from returning entities into returning the projection,
    mirroring `ProjectRepository.findSummaries`/`findSummariesForMember`. The
    derived `findDistinctByMembers_User_Id` it replaced was deleted rather than
    left unused. `DISTINCT` is not needed on the member-scoped query because
    `uq_org_member_org_user` already makes one row per (organization, user).
    `toDTO(Organization)` stays for `createOrganization` and passes `0L`, which
    is true of a freshly created organization.
  - **Fourth `@DataJpaTest`.** The correlated subquery is the kind of thing
    mocks cannot check; decorrelating it turns
    `summariesCountTheMembersOfEachOrganization` and
    `summariesDoNotCountAnotherOrganizationsMembers` red. Its emails are
    prefixed `orgs-` for the shared-H2 reason recorded with
    `UserRepositoryTest`.
  - **`memberType` and `permissions` are now unions in `types/auth.ts`,** which
    they had to be for the role labels and which closes a real inconsistency:
    the project equivalents in `types/project.ts` were already typed as unions
    while the organization ones were `string` and `string[]`.
  - **Future card: an organization OWNER has no screen for this.** The endpoint
    allows them — `assertCanManageUsers` covers `MANAGE_ORGANIZATION` — and
    decision 3.3 was written for them, but `/admin/organizations` sits behind
    `RoleRoute role="ADMIN"` and the sidebar reaches it only through
    `ADMIN_ITEMS`. **An OWNER still needs the API to remove anybody from their
    own organization.** Giving them a screen is a navigation decision — where it
    lives in the sidebar for a non-admin, whether it is one page per
    organization or a picker — and is bigger than this card, so it was left out
    deliberately rather than missed.
  - `mvn test` 372 → 378, all in the new `OrganizationRepositoryTest`.
- 2026-10-04 — **The nine loose `red-*` utilities were migrated to the `danger`
  ramp.** This closes the gap first noted on 2026-09-10 and half-closed on
  2026-10-02, when the ramp was added for the `Button` variant while the existing
  reds stayed on Tailwind's defaults.
  - **Twelve occurrences across five files** — `Alert`, `TextField`, `TextArea`,
    `NewProjectModal` and `OrganizationPicker` — replaced token for token:
    `red-NNN` became `danger-NNN` with the step numbers unchanged.
  - **The five steps in use are exactly the five the ramp declares** (50, 200,
    400, 600, 700), which is why the migration needed no new values. The ramp was
    declared with those steps in 2026-10-02 precisely so this day would be a
    find-and-replace; nothing had to be invented.
  - **Zero visual change, verified rather than asserted.** The ramp's values were
    compared against `--color-red-*` in the installed
    `node_modules/tailwindcss/theme.css`: all five match character for character,
    so no rendered colour moved. `grep` confirms no `red-[0-9]` remains anywhere
    in `frontend/src`, and the built stylesheet carries no `red-*` class.
  - **`danger-50` and `danger-200` now reach the build.** They were declared in
    2026-10-02 and tree-shaken out, because only the button used the ramp;
    `Alert` is what pulls them in, so all five variables are emitted now.
  - **Nine `danger` utilities are generated**, counting the variant forms:
    `bg-danger-50`, `bg-danger-600`, `border-danger-200`, `border-danger-400`,
    `focus:border-danger-400`, `focus-visible:ring-danger-400`,
    `hover:bg-danger-700`, `text-danger-600` and `text-danger-700`.
  - **What this does not fix:** the focus ring is still `brand-400` on every
    variant but `danger`, and both sit under the 3:1 that WCAG 2.2 asks of a
    non-text indicator. That remains its own card, unchanged by this one.
- 2026-10-04 — **`PATCH /organizations/{organizationId}` (SCRUM-55, first
  half).** Renames an organization, which is the only editable field it has:
  `Organization` carries `name` and two collections, everything else coming from
  `BaseEntity`.
  - **Platform admin only, and deliberately not an OWNER.** `createOrganization`
    already requires `requirePlatformAdmin`, so letting an OWNER rename or delete
    an organization they cannot create would be the odd asymmetry. There is a
    second reason: by the finding of the previous card, `/admin/organizations`
    sits behind `RoleRoute role="ADMIN"`, so an OWNER has no screen and the
    permission would only be exercisable through Swagger. If owners should rename
    their own organization, that belongs with the owner screen already recorded
    as future work.
  - **`assertCanManageUsers` was not reused**, which is a side benefit: its name
    says users while it actually checks `MANAGE_ORGANIZATION`, and borrowing it
    for organization edits would make that name worse.
  - **The name is required, not optional.** The project `PATCH` has partial
    semantics because it has two fields; with one field "partial" is degenerate —
    a null name leaves nothing to do, so the only outcome would be the
    "at least one field" error. `@NotBlank @Size(min = 2, max = 120)` matches
    `CreateOrganizationRequestDTO`, and it also removes the need for the
    service-side blank check the project card required: there `@Size(min = 2)`
    accepted two spaces, here `@NotBlank` rejects them.
  - **`organization.name` has no unique constraint** (V3 declares it
    `NOT NULL` only), so a rename cannot collide — unlike `app_user.mail`.
  - **The response carries the real member count.** `OrganizationDTO` gained
    `memberCount` in the previous card, and the service has the entity rather
    than the projection. Reusing the controller's `toDTO(Organization)` would
    have published `0L`, which is true of a freshly created organization and a
    lie about an existing one. The service builds the DTO itself with a new
    `countByOrganizationId` — it already holds `organizationMemberRepository`,
    which is also why the count lives in the service rather than injecting a
    repository into the controller. A case asserts the count is the real one.
  - **No `@DataJpaTest`.** This card adds no filtered query:
    `countByOrganizationId` is a derived query over a single criterion, where the
    method name is the specification. The `active` filters and their mutation
    checks are all in the second half.
  - **Second half (D2) is where the risk is:** `DELETE` and `reactivate` as a
    logical delete, plus the ten read points that resolve an organization and
    would otherwise keep letting writes into a deactivated one. Splitting was
    deliberate so the rename could be reviewed without that noise.
  - `mvn test` 378 → 388: `OrganizationServiceTest` 33 → 39 and
    `OrganizationControllerTest` 22 → 26.
- 2026-10-04 — **`DELETE /organizations/{id}` and
  `POST /organizations/{id}/reactivate` (SCRUM-55, second half).** A logical
  delete on the organization row alone, platform admin only.
  - **Physical delete was never an option here.** `Organization` cascades `ALL`
    with `orphanRemoval` to both `members` and `projects`, and through projects
    to project members, roles, permissions, versions, node and connection
    changes and the two snapshot join tables. No FK in the schema carries
    `ON DELETE CASCADE`, so it would have rested entirely on Hibernate ordering
    across that graph — including the `fk_version_parent` self-reference that
    made physical delete unacceptable for `Project`. The organization case
    contains the project case and adds a level.
  - **Nothing is propagated, which is the opposite of what `Project` does, and
    for a reason `Project` never faced.** Deep propagation would make
    reactivation lossy: a project already deactivated before the organization
    went down could not be told apart from one deactivated by the cascade, so
    reviving the organization would wrongly revive it. `Project` never hit this
    because project reactivation was never built. Here the state is shown in the
    table, and the lesson from the users screen is that a visible state with no
    way back is worse than no state at all — so reactivation had to be lossless,
    and that ruled out propagation. A case asserts that deactivating an
    organization leaves its project and its member with `active = true`.
  - **Nine read points filter instead.** `findSummariesForMember`, `listMembers`,
    `updateOrganization`, `addMember`, `registerUserInOrganization`,
    `removeMember`, the CSV batch, `createProject`, and both project list
    queries through their `JOIN p.organization o`. The five that would otherwise
    let a write into a deactivated organization each have an explicit rejection
    case.
  - **`updateOrganization` was the tenth point the approved list missed.**
    Renaming is a write into the organization, so leaving it open while blocking
    `addMember` would have been inconsistent. Added with the same one-line
    change as the others.
  - **The check was taken back out of `assertCanManageUsers` and
    `assertIsMemberOf`,** which the plan had put there for defence in depth. All
    six entry points resolve the organization with `findByIdAndActiveTrue`
    *before* calling a guard, so the guard's copy is unreachable in every
    existing path — and it cost 34 test failures whose fix would have been
    stubbing the same fact twice in every member-operation test, permanently.
    The invariant is now stated instead: **every public entry point resolves an
    active organization before it authorizes**, and `requireActiveOrganization`
    remains as the helper `listMembers` uses. If a future caller reaches a guard
    without resolving first, that invariant is what has to be re-checked.
  - **`GET /organizations` does not filter for a platform admin**, deliberately:
    `findSummaries` is the admin path and the suspended rows have to be visible
    for reactivation. `findSummariesForMember` does filter. A case asserts the
    admin list includes deactivated organizations, so the asymmetry is pinned
    against someone "fixing" it later. `OrganizationDTO` carries `active` for
    the column.
  - **`DELETE` and `reactivate` resolve with plain `findById`,** not the
    filtered one: with the filter the idempotent case would answer `400` instead
    of being the no-op it is meant to be.
  - **All nine filters were mutation-checked**, one at a time, and each turns at
    least one case red. Worth recording what kind of coverage each has: the two
    in the repositories are verified behaviourally against rows that really carry
    `active = false`, while the seven in the services are verified at the
    interaction level — a mocked repository cannot model "the row exists but is
    inactive", so what the service tests pin is *which* method is called. The
    behavioural backing for those is that `findByIdAndActiveTrue` and
    `existsByIdAndActiveTrue` are themselves proven in
    `OrganizationRepositoryTest`.
  - **An environment note worth knowing: the mutation run made iCloud fork the
    files.** Writing and restoring the same five sources in a quick loop left
    conflicted copies named `OrganizationService 2.java` and the like, which
    broke the build with duplicate-class errors. They were untracked, each
    original was verified to hold the correct filter before deleting the copies.
    A mutation loop on this repository should expect that.
  - `mvn test` 388 → 416.
- 2026-10-04 — **The organization owner finally has a screen for their own
  roster**, at `/organizations/:organizationId`. Closes the gap recorded on
  2026-10-03: the removal endpoint allowed owners and only platform admins could
  reach a page.
  - **`GET /organizations/owned` rather than a field on `OrganizationDTO`.**
    Adding `callerMemberType` to the projection would have meant a
    `LEFT JOIN ... ON m.user.id = :callerId` in the admin query — which can
    legitimately match no membership — plus a changed signature and reworked
    tests across two closed cards. The dedicated query is self-scoped, needs no
    guard beyond a session, and is exactly what the sidebar asks. **The page
    needs no new field at all:** `GET /organizations/{id}/members` already
    returns the caller among the members, with their `memberType`.
  - **It filters on the permission, not the member type.**
    `MANAGE_ORGANIZATION MEMBER OF r.permissions`, matching what
    `assertCanManageUsers` actually checks. Filtering on `memberType = OWNER`
    would miss a `MEMBER`-typed role that was ever granted the permission.
    `DISTINCT` because a member with two roles would otherwise duplicate the row.
  - **`GET /users/search?mail=` closes the real hole:** an owner can create
    accounts but had no way to learn the `userId` of somebody who already has
    one, and `POST /{id}/members` takes a `userId`. Exact match, case-insensitive
    through `LOWER()` on both sides, and a projection of nothing but id, name and
    address — no `platformRole`, no `active`, no counts.
  - **A suspended account answers the same `404` with the same fixed message as
    an address that was never registered,** so the endpoint cannot be used to
    probe account states. The message does not repeat the address that was
    searched, and two cases pin both properties: one asserts the two messages are
    identical, the other that the message does not contain the needle. The
    `warn` logged when a non-admin's lookup misses names the caller, never the
    address.
  - **`UserService` took `OrganizationRepository`, not `OrganizationService`.**
    `OrganizationService` already depends on `UserService`, so the reverse would
    close a cycle; a repository depends on nothing. Same reasoning
    `ProjectAccessGuard` documents for its own shape.
  - **The sidebar reuses the slot the design already reserved.** `NAV_ITEMS` has
    carried "Organización / Equipo" with a padlock since the shell was built;
    this card gives it a `to` **only when the caller owns an organization**, so a
    plain member still sees it locked. The list is now built inside the
    component rather than as a module constant.
  - **One entry, and a selector inside the page when there is more than one
    organization.** The sidebar does not grow with the number of organizations,
    the URL still identifies one organization so it stays shareable, and an
    owner of a single organization never sees a selector.
  - **`OrganizationOwnerRoute` is UX, not security.** Every operation is already
    guarded by `assertCanManageUsers`; the route only stops somebody who types
    the URL from seeing a shell and collecting `403`s. It shows `PageLoader`
    while the owned list loads instead of redirecting, because without that a
    refresh bounces to the home page. `RoleRoute` was deliberately **not**
    generalised: platform role and organization role are different questions, and
    one parameterised guard doing both reads worse than two of fifteen lines.
  - **The remove dialog says the opposite of the admin one.** An owner removing
    themselves **does** lose access — to the organization and, through the
    membership propagation built on 2026-10-03, to its projects — and only a
    platform admin can add them back. The page then redirects to `/app` rather
    than reloading a roster that would answer `403`.
  - **`OrganizationMembersTable` was extracted** from
    `OrganizationMembersModal`, which had the markup, the role labels and the
    cell classes inline. The admin modal and the owner page now share it; the
    confirmation copy stays duplicated on purpose, because the two dialogs say
    different things.
  - **Still missing, and worth its own card: the owner has no screen for
    creating a *new* user.** `POST /organizations/{id}/users` and
    `/users/bulk` both allow owners, `AdminUsersPage` is platform-admin only, and
    this card covers adding somebody who already has an account. An owner
    onboarding a brand-new person still needs the API.
  - **The mutation run used backups outside the iCloud volume this time**, after
    the forked-file incident of the previous card, and no conflicted copies
    appeared. Seven mutations, all red: the three filters of `findOwnedBy`, the
    permission filter of `ownsAnyActiveOrganization`, and the active, case and
    exact-match properties of the user lookup.
  - `mvn test` 416 → 440.
- 2026-10-05 — **Results schema: the migration is the design, the entities
  follow it.** `docker compose up` on a fresh database failed on a chain of
  mismatches (a table created twice, then columns the entities map and no
  migration creates). The migrations and the entities were written separately
  and nothing in the suite compares them: the tests build their H2 schema from
  the entities with Flyway off, so only Hibernate's `validate` on PostgreSQL
  notices. What was wrong and what was done:
  - `V8` and `V9` both created `result_per_node`. `V9` now only adds what `V8`
    lacks (`final_result` and its three percentile tables); `V8` is untouched.
  - `V11` adds two columns the entities already mapped:
    `base_node.maintenance_duration` and `flng_unit.gas_consumption`.
  - `Result.resultPerNodes` had no `@JoinColumn`, so JPA expected a join table
    (`result_result_per_nodes`) that no migration creates. It now maps
    `result_per_node.result_id`, the `NOT NULL` foreign key V8 designed, which
    also gives cascade delete in the database. `Version.results` maps
    `result.version_id` (it defaulted to `results_id`).
  - `ResultPerNode.nodeID` maps `node_id` explicitly. Spring's naming strategy
    only inserts an underscore before an upper-case letter that is followed by a
    lower-case one, so `nodeID` silently became `nodeid`. Prefer spelling out
    snake_case names for anything with an acronym in it.
  - `year` is a reserved word in H2 2.x: Hibernate cannot create `result` on the
    default H2 URL (it logs a WARN and carries on), so nothing could ever
    persist a result in the H2 tests. `ResultMappingTest` opts into
    `NON_KEYWORDS=YEAR`; do the same for any new test that touches `result`.
  - **To check when the `Probabilistica` work is merged:** `FinalResult` there
    declares three `@OneToMany List<ResultPerNode>` (`percentile90/50/10`) with
    no `@JoinColumn` or `@JoinTable`, while `V9` creates the join tables
    `final_result_p90/p50/p10`. Unless the mapping names those tables and
    columns, startup will fail the same way. Not run, only read.
  - **Worth its own card:** a test that applies the Flyway migrations to a real
    PostgreSQL (Testcontainers) and starts the context with `ddl-auto=validate`
    would have caught all of the above. It needs Docker on the CI runner, so it
    was left out here.
  - Anyone whose local database already ran an earlier copy of `V9` or `V11`
    needs a fresh one (`docker compose down -v`): Flyway rejects a migration
    whose checksum changed.

- 2026-10-08 — Master integration retains the economic data router and adds diagram, 
  profile and team routes. VersionQueryController is the single 
  GET /projects/{projectId}/versions endpoint, with node summaries, 
  parentVersionId and createdAt for both selectors. 
  The redundant incoming V11__add_missing_node_columns migration is omitted: 
  existing V12 already creates both columns, and economic V11/V12/V13 retain 
  their names and contents. Axios remains pinned at 1.20.0. 
  No local database is reset or migrated by this merge.

- 2026-10-08 — Merge verification: 684 backend executions, 24 frontend cases, build/lint and both browser acceptance scripts passed. Windows locked the old target directory, which contained classes from other branches; backend tests therefore used a temporary POM with only the output directory changed and a clean isolated build directory. The original pom.xml is unchanged. Consumption nodes now use stepOutput and participate in annual metric capture alongside the existing economic simulator. No PostgreSQL migration was applied to the user database.

- 2026-10-12 — Integrated master version-conflict support into modulo-resultados-v2. The incoming V12__create_version_conflict_tables.sql is V14 on this branch because V12 aligns operational columns and V13 stores economic drafts. Existing branch migration contents are unchanged. Database histories from master need reconciliation before deployment; this merge does not migrate or reset a database. Retained the mutable-empty-snapshot regression test alongside the incoming version tests.

- 2026-10-12 — Merge verification: 682 backend executions across 41 classes passed without failures, errors or skips, using a fresh isolated build directory to avoid stale/locked target classes. Frontend: 24 tests, build and lint passed. The original Maven POM is unchanged.

- 2026-10-12 — V15 normalizes the legacy Cyrillic export vertical in node_type_data to ASCII EXPORT after the enum rename from master. Both active and inactive rows are covered; node identifiers, other verticals and immutable economic snapshots are preserved. Existing migration files are unchanged.

- 2026-10-12 — Investment node filtering is view-only: all/general/per-node options preserve the full draft for saving and validation. Adding under a node filter preselects that node. Failed simulation clears the filter to reveal invalid assets. Top and bottom action groups share handlers and busy/permission state (the bottom one was removed on 2026-12-02, tanda S3: see the entry at the end).

- 2026-10-13 — Investment filter header now hides its visible label while retaining its accessible name, centers the selector beside the section heading, and removes the visible investment-count/save hint. Filtering and persistence are unchanged.

- 2026-10-13 — Economic result cards display VAN rounded toward positive infinity to whole currency units and annual IRR with two percentage decimals. Stored calculations and cash-flow precision are unchanged. Chart bars expose year and cash flow on hover or keyboard focus.

- 2026-10-13 — Cash-flow bars animate from the zero baseline when economic results become active, respecting reduced-motion preferences. The tooltip follows the pointer, anchors to keyboard focus, stays within the viewport, and dismisses on scroll/resize/Escape.

- 2026-10-13 — Operational bars animate from zero when entering the tab or changing nodes, respecting reduced motion. Summary units appear beside numeric totals. Simulator volumes remain generic until an explicit physical unit or commercial conversion is chosen; raw volumes must not be relabeled as commercial units.

- 2026-10-13 — Operational displays apply immutable saved commercial conversions by node/metric. A unique common node conversion also covers unconfigured volume metrics; ambiguous or missing conversions retain simulator units. Hours/events are unchanged. Differing output/export units use explicitly labeled independent chart scales.

- 2026-10-13 — Economic results use grouped profitability and recovery cards, a horizon-aware recovery timeline (coincident markers merge), and collapsible annual accounting detail. Cash-flow axes cover positive/negative values and preserve pointer/keyboard tooltips and reduced-motion behavior. All figures still come from the saved backend evaluation.

- 2026-10-13 — Economic context aligns left with the result heading. Profitability uses a single VAN pill label above its value, omits the repeated WACC and keeps its natural content height instead of stretching to the recovery card.

- 2026-10-13 — Result tabs precede the content. Economic context and profitability share the first desktop row; recovery spans the next row at the cash-flow card width. On narrow screens the content stacks in reading order. Operational results retain their own title/date below the selector.

- 2026-10-13 — The VAN heading is a sign-aware pill: VAN Positivo in green, VAN Negativo on red, VAN Nulo neutral for exact zero, and VAN neutral when unavailable. Classification uses the original value before display rounding.

- 2026-10-13 — Economic results header places currency/WACC/horizon to the right of title/date; profitability now occupies the next full-width row, followed by recovery and cash flows. Header wraps on narrow screens.

- 2026-10-13 — Operational annual node detail uses a native details/summary disclosure, closed by default, consistent with economic annual detail. Table values and node filtering are unchanged.

- 2026-10-13 — Operational bars now use pointer-following tooltips like economic flows, with metric/year/value/unit, keyboard focus, Escape dismissal and scroll/resize cleanup. Zero metrics retain a one-pixel focusable bar; missing metrics remain absent.

- 2026-10-14 - Physical uncertainty only; economics runs per round before statistics. Defaults: 10 rounds, range 1–100, ascending nearest-rank percentiles. Payback probabilities expose their applicable/determined denominator.

- 2026-10-14 - Frozen inputs retain distribution parameters and 64-bit seed strings. Stable node/round seed derivation and fresh simulators avoid shared JPA random state. Exact replay requires the same simulation version and UUIDs.

- 2026-10-14 - One worker application instance initially. Short transactions claim/save/publish; startup interrupts queued/running work. Retry copies frozen JSON/seed into a new job. Multi-instance startup recovery is not implemented.

- 2026-10-14 - Schema 3 stores statistics separately from full round detail. Schemas 1/2 retain saved individual results and historical indicator enrichment without rewriting JSON.

- 2026-10-14 - The user confirmed the probabilistic merge had not been applied to databases requiring preservation. Only conflicting incoming migration content was reconciled; V16 adds jobs/rounds. Validation used disposable PostgreSQL without repair/reset.

- 2026-10-14 - Explicit user decision: exclude the physical well editor. Its numeric decline payload/detail contract remains incompatible with distributions. Use the existing node API with a distribution object until that separate adaptation.

- 2026-10-14 — Economic configuration remains in Simulaciones / Escenarios. Physical node forms and detail panels exclude legacy monetary fields (upkeep, operating, DTM, treatment and hiring costs). Hidden values remain in the existing node payload contract; no automatic import into economic rules is introduced. The distribution editor remains outside this change.

- 2026-10-14 — Scenario names and the explicit Configurar y simular action open the economic configuration tab via absolute project/version URLs. The five-section editor and asynchronous save-then-submit flow remain available; existing bare economics URLs still default to configuration.

- 2026-10-14 — Advanced economic configurations now use a five-section full-configuration editor rather than a read-only summary. Field edits preserve shared ownership, contracts, timing, tax entities and unknown properties. Save validates the complete configuration through the existing API (no incomplete advanced draft); simple drafts retain their existing workflow.

- Execution history is shown in Results/History rather than above Configuration, keeping the economic form visible when a scenario opens.

- 2026-10-15 — Runtime upgrade from the October 12 database: restore its published V2/V8.5 migration contents and introduce distributions after existing history in V17. Legacy well decline values become CONSTANT distributions; retain the scalar audit column. V16 introduces evaluation jobs. Validate against a cloned database without Flyway repair, reset or disabling validation.

- 2026-10-15 — V18 adds the missing FLNG ship_capacity column without removing existing columns. Local runtime now uses enerscope_run_oct15 (copy of enerscope_run_oct12), selected in ignored backend/.env. Original database and backend-api:before-oct15 image remain available. Starting the old API image against a new frontend yields Resource not found for /evaluation-jobs; rebuild the API after backend changes.

- 2026-10-16 — Editor project selection shares ActiveProjectProvider with the header. Project changes remount editor state; version and diagram requests discard stale responses. Scenarios are project versions: New scenario creates an empty version or copies a parent from the same project, then opens economic configuration. ProjectService rejects foreign/inactive parent versions.

- 2026-10-16 — Current checkout cannot clean-build the probabilistic backend because required physical distribution sources are absent. Local runtime was patched from the previously validated October 15 build, with ProjectService and its tests replaced; do not treat this as validation of the entire current checkout.


- 2026-10-20 — **Separate scenario configuration and execution**
  - Configuration owns economic and operational edits; execution owns rounds/seed and submits without saving. Map frontend and physical simulation behavior are unchanged.
  - Joint invalid edits persist as drafts without partial publication; both legacy and joint drafts block new evaluations. Historical retry retains frozen inputs.
  - Version locks coordinate map edits, joint saves and job acceptance. Source/content tokens detect stale forms; graph positions are excluded. Full node clones remap version-local connections and economic references.
  - User authorized compatible fresh installation: new B18 baseline fixes the initial schema only for empty databases. V1–V18 remain unchanged; V19 introduces scenario_draft. Never repair or reset existing databases automatically
  - User requests the simple economic form only. Preserve complex originals and offer an explicitly confirmed simple copy; remap physical UUIDs by logical identity and preserve recognition-year gaps. Copies do not promise financial equivalence. Original databases are retained; runtime now uses enerscope_restored_examples_20261020 with the previous three examples/15 evaluations and the recent example/two evaluations.

- 2026-10-21 — **Optional descriptions and editable numeric inputs**
  - Project descriptions are optional on creation; null, omitted and whitespace-only input is normalized to an empty string, preserving the non-null database column. The 500-character limit remains. Editing permits clearing the description; an omitted PATCH field remains unchanged.
  - Node forms keep numeric input as text until submission, allowing empty fields and decimal typing. New zero-default fields start blank; the existing maintenance default of 30 days remains. Editing preserves saved values, including explicit zero. Numeric conversion occurs on submission; physical simulation rules are unchanged.

- 2026-10-21 — **Well decline distribution editor**
  - User now authorized the previously deferred map distribution editor. The map creates and edits CONSTANT, NORMAL and UNIFORM distributions using the existing node API (`type`, `val_a`, `val_b`). Constant/bounds use annual percentage points in [0,100]; normal standard deviation must be positive. Simulation clipping and additive decline are unchanged.
  - Node detail exposes `declineCurve` with persisted parameters. Reading a well never samples its distribution. The former sampled scalar is no longer emitted in `attributes`. The frontend keeps the complete distribution on edit, along with hidden legacy costs and logical identity.

- 2026-10-22 — **Explicit node request discriminator**
  - Node creation and editing now route by the existing `type.nodeType` field. Field-name deduction was ambiguous for ground liquefaction plants because FLNG includes the same fields. NodeRequestDeserializer uses a fixed allowlist of the nine supported editor DTO types; it never resolves arbitrary class names or falls back to guessing.
  - Missing, malformed, unknown and unsupported node types return HTTP 400. Frontend payload shape and persisted scenarios are unchanged. The concrete DTOs disable the inherited routing deserializer to avoid recursive dispatch.

- 2026-10-25 — Migration reconciliation preserves every SQL file: incoming V1.5/V11.5/V13.5/V14.5 are now V20/V21/V22/V23. V20/V21 preserve existing objects and values. Published V2/V8.5/V9 were restored from the October 16 runtime to retain applied checksums; incoming variants remain verbatim in docs/migration-reconciliation-20261025. No Flyway repair, validation bypass or database reset. Both a populated database clone and a fresh database successfully reached V23.

- 2026-10-25 — Startup fixes restore valid App route names, align Sidebar with SidebarProvider callbacks, restore the scoped Editor version loader and import operationalFields. Simulation listing uses /projects/:projectId/simulations, keeping version management separate.

- 2026-10-26 — Route integration preserves master version management at /versions and /projects/:id/versions, and economics configuration/history/results under their existing detail URLs. Simulation listing is /projects/:id/simulations. Data router restored for useBlocker; shared module patterns drive sidebar/title and project-switch targets. No permission expansion. Full inventory and audit: route-integration-20261026.md.

- 2026-10-26 — Both consumer node types are now supported by the editor and version-scoped node API. INDUSTRIAL_CONSUMPTION is a new discriminator in the existing string column; both consumers use INTERNAL_CONSUMPTION/SINK and its existing edit permissions. Treatment plants, pipelines and compressors can feed them; consumers have no outgoing editor connections. Scenario operations expose seasonal/constant demand with Spanish labels. Existing simulator units, timing and economic formulas remain unchanged. No schema migration or historical data rewrite.

- 2026-10-26 — Editor diagrams exclude REMOVED nodes and connections whose endpoints are not visible, on every reload. Both diagram/minimap and geographic map share the filtered state. Soft deletion, stored snapshots and historical records are preserved.

- 2026-10-26 — REMOVED nodes are excluded from current scenario operations, economic node eligibility, version summaries and newly frozen simulation inputs. Their touching connections are excluded from new inputs. Stored version rows, source tokens, historical results and historical retry inputs remain intact. Existing economic references to deleted nodes require review rather than silent financial-rule changes. Execution history can be minimized while polling continues and errors remain visible.

- 2026-10-26 — Result CSV exports are generated client-side from the selected immutable evaluation. Annual financial exports include all accounting columns and indicators at stored precision. Operational exports contain the selected node with the same saved unit conversions as the UI. Round exports identify the round; summary exports contain all nodes and statistical/status/probability rows. Files use UTF-8 BOM, comma separators, quoted cells, CRLF, decimal points and blank missing values; text formula prefixes are escaped. No simulation or backend mutation is performed.

- 2026-10-17 — **The sign-in headline's second line is green in the light
  theme.** `Una visión clara.` now takes `auth-accent` (`#1b5e20`) instead of
  repeating the heading ink, so the accent that used to be carried by the lone
  full stop carries the whole line. Nothing else about the headline moved: same
  single `h1`, same text, same size, weight, tracking and line breaks.
  - **`--color-auth-headline-accent` is gone.** It existed only to colour that
    line, and once the line takes `auth-accent` the token was a second name for
    a value `auth-accent` already held in both themes (`#1d2b2b`/`#66b86b` →
    `#1b5e20`/`#66b86b`). That is the duplication this palette is trying to
    avoid, and unlike `auth-focus` it carried no contract of its own, so it was
    deleted rather than kept as an alias.
  - **The dark theme is untouched by construction.** There the old token and
    `auth-accent` were both `#66b86b`, so the line keeps its colour: screenshots
    of the whole page before and after are pixel-identical at 768 and 1440 px
    (0 of 768 000 and 0 of 1 296 000 pixels differ), and the computed styles of
    the `h1` and both lines differ only by the absence of the deleted custom
    property.
  - **Contrast of the green over the photograph**, measured on the composited
    pixels in the x-height band of the line, worst pixel against `#1b5e20`:
    **7.27:1** at 390 px, **4.27:1** at 768 px, **3.70:1** at 1440 px. The bar is
    3:1 — the line is 34–68 px bold, large text everywhere. The margin narrows
    as the viewport widens because the veil over the photo thins out, so 1440 px
    (and wider, where the headline keeps growing over the same veil) is the
    width to re-measure if the artwork, the veils or the accent ever change.
  - **The hero is `sr-only` below `lg` when the viewport is 850 px tall or
    less**, so on a 390×844 phone the headline is not drawn at all; the 390 px
    measurement above is at 390×900, where it is.

- 2026-10-18 — **The design system grew a second axis: shape and elevation, and
  the one border with a contrast contract of its own.** Colour was already a
  token; a radius, a control height and a shadow were still numbers repeated in
  every component. They are tokens now, under `@theme` in `src/index.css`, and
  the shared components read them so a screen asks for the role and never
  repeats the number:
  - `--radius-control` (0.75rem/12px) for fields, buttons, error blocks and
    filter pills; `--radius-card` (1rem/16px) for cards and modals. Two steps,
    deliberately: a third would be a decision nobody can make consistently.
  - `--spacing-control` (3rem/48px) is the height of a control in a form and
    `--spacing-control-compact` (2.5rem/40px) the height of one inside a table
    row. Tailwind derives `h-control`/`h-control-compact` from them.
  - `--color-shadow` carries the tint (`#152c2626` in the light theme,
    `#00000059` in the dark one) and `--shadow-raise` / `--shadow-float` are
    the only two elevations: a card off the page, and a modal or popover above
    everything. **Every elevation shadow is tinted, never a neutral grey.** In
    the dark theme a drop shadow does almost nothing, so elevation there is
    carried by the four surface steps (`page` → `surface` → `raised` → the
    `ink-50` hover fill) and by borders a notch more visible than their light
    counterparts.
  - `--color-nav`, `--color-nav-hover` and `--color-nav-active` are the
    navigation rail (and the mobile drawer). The rail is **not a sheet**: in the
    light theme it is a step *darker* than the page (`#ecf0f5` against
    `#f5f7f9`), the opposite direction from a card, so the chrome recedes and
    the content reads first; in the dark theme it sits between the page and the
    surface (`#141a21` between `#0f141a` and `#181f26`), which reads as the same
    recession there. `nav-hover` is one step further from the page in whichever
    direction the theme went. `nav-active` is the fill behind the current
    section's row and is the one place green is a surface; it is never a large
    one.
  - `--color-control-border` (`#76838f`) is **the same value in both themes**,
    and that is not an oversight. It is the only band that clears 3:1 against a
    near-white and a near-black control fill at once: 3.88:1 on a white
    surface, 3.61:1 on the page and 3.39:1 on the navigation rail in the light
    theme, 4.29:1 on a card and 3.65:1 on a modal's raised panel in the dark
    one. `ink-200` — what a control's border used to be — is 1.48:1 on the
    navigation rail in the light theme and 2.22:1 in the dark one, which left a
    resting control with no edge a low-vision reader could find. It is therefore
    the **one border that does not come from the ink ramp**, because it is the
    only border carrying a contrast contract rather
    than a decorative job. `ink-200` keeps the decorative work: dividers,
    swatches, an alert's edge.
  - **The accessibility bar, written down once:** WCAG **AA** — 4.5:1 for text
    against its background, **3:1 for non-text UI** (a control's resting
    border, the focus indicator, a filled accent's edge). Large text (≥18.66px
    bold or ≥24px) is allowed AA's 3:1 large-text threshold; the sign-in
    headline over the photograph is where that matters, and the 2026-10-17 entry
    has the measurements. The ratios quoted in `index.css` are the budget:
    `ink-500` is the floor for text in both themes (5.69:1 on white, 7.60:1 on
    the dark `surface`); `ink-300` is never text in either, and `ink-400` is
    never text in the light theme (3.44:1) but clears 5.42:1 in the dark one,
    where it is allowed on placeholders and disabled labels; white text needs
    `brand-800` or darker.

- 2026-10-18 — **The sign-in screen's palette is a namespace of its own
  (`auth-*`), and the panel is a fixed light surface in both themes.** The login
  is a photograph with a translucent panel over it, which needs colours the rest
  of the app has no use for; keeping them under an `auth-` prefix is what stops
  them leaking into the app's own semantic roles. Two rules before changing any
  of them:
  - **Only the cover follows the theme.** `auth-page`, `auth-heading`,
    `auth-copy` and `auth-accent` invert in the dark block; everything that
    lands *inside* the panel (`auth-panel`, `auth-panel-ink`,
    `auth-panel-ink-strong`, `auth-panel-muted`, `auth-control`,
    `auth-divider`, `auth-action`, `auth-action-hover`, `auth-action-text`,
    `auth-focus`, `auth-error`, `auth-error-surface`, `auth-shadow`) keeps its
    light value, because the section carries `color-scheme: light`. Those tokens
    are **restated in the dark block rather than left to inherit**, so that
    block is the whole dark theme and not most of it.
  - **`auth-panel-ink-strong` (`#16201f`) exists for one reason:** small text on
    the glass panel, where the photograph showing through eats the ink's
    contrast. From `sm` up — exactly where the panel turns from an opaque sheet
    into glass — the two footer lines under "¿Necesitás una cuenta?" and the
    paragraph inside the "¿Olvidaste tu contraseña?" disclosure swap
    `auth-panel-muted` for it (`sm:text-auth-panel-ink-strong`); below `sm` the
    panel is opaque, so the muted grey is legible and stays. The disclosure's
    own `summary` is 14px on glass at every width, so it takes the strong ink
    unconditionally.
  - **`auth-focus` stays a token of its own** even though it equals
    `auth-action` in both themes: it carries the 3:1 focus contract and every
    element that draws it sits inside the light panel. The same reasoning is why
    `--color-auth-headline-accent` was deleted on 2026-10-17 and this one was
    not.
  - **The veils and the subtitle halo are tokens, not component logic.** The
    cover changes *treatment* between themes, not only colour: over the pale
    photo the veil stays thin and the halo is a wide, faint ellipse; over the
    night photo both close up and go nearly opaque. That lives in
    `--color-auth-veil-top/-mid`, `--color-auth-subtitle`,
    `--color-auth-subtitle-halo` and the three `--auth-subtitle-halo-*` values,
    so `LoginPage`/`LoginScene` never branch on the resolved theme to draw it.
  - `LoginScene` does not render below 640px at all, so the photograph is never
    fetched on a phone, and the hero section is `sr-only` below `lg` when the
    viewport is 850px tall or less.

- 2026-10-18 — **The shared component layer, and when to reach for which.**
  Every screen used to assemble its own label/input/error markup, which is how
  `aria-describedby` goes missing and how a control ends up 44px tall on one
  page and 48 on the next. The pieces now live in `src/components/ui`:
  - **`useField(id, { hint, error })`** is the wiring and nothing else. It
    returns `fieldId`/`hintId`/`errorId` plus a `controlProps` carrying `id`,
    `aria-invalid` (only when there is an error) and `aria-describedby` (the
    hint and the error, whichever exist). Reach for it directly when you own an
    exotic control — `ImportUsersCsvFlow`'s file input does.
  - **`Field`** is the layout around a control: the `<label>`, the children, the
    hint (`text-xs text-ink-500`) and the error (`text-xs text-danger-600` with
    an `AlertIcon`). It takes the ids from `useField`; it does not call it, so a
    component can own the hook and the markup separately.
  - **`TextField`** (`input`, plus an optional `endAdornment` for a
    show-password eye), **`TextArea`** (`rows` defaults to 4, resizes
    vertically) and **`SelectField`** (`density="md" | "compact"`) are the
    Field + control + `useField` combination for the three ordinary cases. All
    three forward the native props, so `type`, `required`, `autoComplete` and
    the rest work as usual.
  - **`SearchField`** is deliberately *not* a `Field`: it is a compact search
    input with an `sr-only` label and a leading icon, for filtering a table. It
    takes no hint and no error, because a filter that can fail validation is a
    form, not a filter. **`FilterSelect`** is its `select` counterpart (sr-only
    label, compact height, `onChange` hands you the value).
  - **`controlClasses.ts`** holds the four box styles the above share —
    `controlField`, `controlCompact`, `controlTextArea`, `controlFile` — so the
    resting border, the hover, the focus ring, the `aria-invalid` state and the
    disabled state are written once. A new control type is a fifth export here,
    not a pile of utilities in a screen.
  - **`Button`**: variants `primary` (brand fill), `secondary` (neutral ink
    fill), `danger`, `ghost` (text on a hover fill) and `link` (underlined,
    no box, ignores `size`); sizes `md` (48px) and `compact` (40px, for a table
    row). `loading` shows a `Spinner`, disables the button and sets
    `aria-busy`. **`type` defaults to `"button"`** so a secondary button in a
    form never submits it by accident — a submit button must say `type="submit"`.
  - **`Card`**: white sheet on the page, `elevation="sm"` (`shadow-raise`) by
    default and `"md"` (`shadow-float`) for a card that carries a page on its
    own; `padded={false}` for content that runs to the edges, which is what a
    table wants.
  - **`Modal`** owns the dialog mechanics: `role="dialog"`, `aria-modal`,
    `aria-labelledby` on the title, Escape to close, the body's scroll locked
    while open, the initial focus on the first focusable element **of the body**
    (not the close button), Tab trapped inside the panel, focus handed back to
    the opener on close, and a mousedown on the scrim — but not on the panel —
    closing it. `size="md"` carries a form, `"lg"` a table. **`ModalFooter`** is
    the right-aligned, wrapping action row; use it instead of hand-rolling the
    flex row, which is how two dialogs end up with their buttons in different
    orders.
  - **`Alert`**: tones `info`, `success`, `warning`, `error`. The tone picks the
    **ARIA role too** — `status` for `info`/`success`, `alert` for
    `warning`/`error` — so an error announces itself and a confirmation does
    not interrupt. It is live by default; **`live={false}`** drops the role
    entirely, which is what an alert that is part of the page on first paint
    wants (static guidance, a form's standing note), because announcing
    something the reader did not trigger is noise. Nothing passes it yet — every
    `Alert` in the app today is a reaction to an action — so it exists for the
    first static one.

- 2026-10-18 — **Navigation: the sidebar is an overlay the app opens for you,
  and the tree hides what you cannot reach.** The rail used to be a pinnable,
  persistent column; it is now transient, and `SidebarProvider` holds the whole
  policy in one place (`origin`, which records *why* it is open, is what makes
  the rules expressible):
  - **It opens by itself once**, on first landing on `/app` on a desktop
    viewport (`origin: 'route'`), and that is the only state where it **pushes
    the content** aside instead of floating over it. Any navigation closes it.
  - **The left edge opens it.** A mouse resting within 4px of the left edge,
    below the 64px top bar, with no button held, opens it after 150ms of hover
    intent (`origin: 'hover'`); moving into the panel promotes it to
    `'pointer'`, and leaving closes it after 300ms unless focus is inside.
    Pointer type is checked, so touch never triggers it.
  - **`Ctrl`/`Cmd`+`B` toggles it** (the top-bar button's tooltip says so), and
    it is ignored while the caret is in an input, textarea, select or
    contenteditable, or while a dialog is open. `Escape` closes it, but defers
    to an open dialog or menu.
  - **Below `64rem` it is a drawer**: it slides over the content under a scrim,
    traps Tab, and a row's click closes it. Crossing the breakpoint in either
    direction closes it, rather than leaving a drawer open as a desktop rail.
  - When hidden the `<aside>` is `inert`, so its links are out of the tab order
    and out of the accessibility tree instead of merely invisible.
  - **Modules and submodules.** `navItems.tsx` is the map: three groups
    (`Trabajo`, `Análisis`, `Administración`), each item either a leaf or a
    module with children (`Proyectos`, `Versionado`, `Organizaciones`). A module
    row is a disclosure that starts open when one of its children is the current
    page. `fullLabel` is the long name for the tooltip and the accessible name,
    so the visible label can stay short.
  - **`useNavigationTree` removes what the caller has no access to**, rather
    than showing it disabled: `requires: 'platformAdmin'` (from
    `user.platformRole`), `'ownedOrganization'` (from `useOwnedOrganizations`;
    the label becomes "Mis organizaciones" past one), `'manageableProject'`
    (from `canManageProject` in `utils/projectPermissions.ts` — a project
    `ADMIN` or a platform admin) and `'activeProject'` (any active project).
    **A module left with a single child collapses into a plain row** so nobody
    expands a disclosure to find one item; a module left with none disappears,
    and so does a group left empty. The collapse waits until the two async
    sources have settled, so the row does not flip shape mid-load.
  - **Locked entries are a different thing from hidden ones.** An item with no
    `to` is a section that exists in the product design and has no page yet; it
    renders with a padlock, keeps full-contrast text (`ink-500`) and signals the
    state through the icon and a lighter weight. Dimming the label is what made
    those rows unreadable before.
  - **The tab title follows the route.** `documentSectionFor` reuses the
    breadcrumb trail, takes its last crumb and appends the project or
    organization name when the route is scoped to one; `useDocumentTitle` then
    renders `<section> · <entity> · EnerScope`, falling back to `EnerScope`
    alone on a route with no title. The sign-in page sets `Ingresar`.
  - **`frontend/README.md` → *The application shell* still describes the old
    rail** ("the collapsed state is remembered per browser"), which stopped
    being true when the pin was removed. That file is outside the scope of this
    documentation pass; this entry is the accurate description until it is
    updated.
  - **`public/favicon.svg` is PROVISIONAL.** It is a hand-drawn 64×64 rounded
    tile with an `E` built from a vertical spine and three bars, drawn to stand
    in until the vector isotype exists — it is **not** the brand mark and must be replaced
    with the real artwork, at which point it should also stop disagreeing with
    `<Logo variant="mark">`, which is the "ES" monogram. It carries its own
    `@media (prefers-color-scheme: dark)` block (the tile flips to the dark
    theme's `brand-800`, the glyph to `on-accent`), which means it follows the
    **operating system**, not the app's theme toggle — see the debt entry below.

- 2026-10-18 — **The last owner of an organization and the last administrator of
  a project are now protected, and the organization cascade is refused rather
  than trimmed.** The rules, the exact messages and the reasoning are in
  [`domain-model.md`](domain-model.md) → *Membership rules*; what matters for
  future work:
  - `countOwnersByOrganization` and `countProjectsLeftWithoutAdmin` are JPQL
    counts that join through the roles and require **both** the membership and
    the user to be active, so a deactivated owner does not keep a seat warm.
    Anything that adds a new way to lose a role (a bulk operation, a
    deactivation path, a transfer) has to run the same guards: they live in the
    service, not in a controller or a DTO validation, precisely so a second
    caller cannot skip them.
  - **A platform `ADMIN` does not bypass them.** That is a deliberate split:
    the role check answers *may this caller act*, the guard answers *may the
    organization or project end up headless*. Those are different questions and
    the second one has no exemption.
  - The frontend disables the row's action with a reason before it is tried
    (`utils/membershipGuards.ts`), but it only knows the members of the screen
    it is on; the backend is the authority and its three messages are
    translated in `src/api/errors.ts`.

- 2026-10-18 — **Bulk user import by CSV, and adding an account that already
  exists to an organization.** Two separate paths into the same screen
  (`OrganizationTeamPage` for an owner, `OrganizationMembersModal` for a
  platform admin), both gated on the same rule.
  - **Who.** A platform `ADMIN`, or an active organization member holding
    `MANAGE_ORGANIZATION` (i.e. an `OWNER`). The frontend mirrors it with
    `canManageOrganizationUsers`; the backend enforces it with
    `OrganizationService.assertCanManageUsers`, which the bulk service calls
    **once up front**.
  - **The endpoint** is `POST /organizations/{organizationId}/users/bulk`,
    multipart, field name `file`. The client allows it a 180s timeout, because
    hashing a password per row is slow and the default would cut a large file
    off mid-flight (the frontend now sends batches of 50; see the limits below).
  - **The format.** A header row is required. `mail`, `firstName` and
    `lastName` are mandatory; `role` is optional and takes `OWNER`/`MEMBER`
    (case-insensitive), defaulting to `MEMBER`. Column names are matched
    case-insensitively against the same alias list on both sides:
    `mail` | `email` | `e-mail` | `correo`, `firstName` | `first_name` |
    `first name` | `nombre`, `lastName` | `last_name` | `last name` |
    `apellido`, `role` | `rol` | `memberType` | `member_type` |
    `member type` | `tipo`. A missing mandatory column is rejected for the whole
    file, not row by row.
  - **The frontend normalises before sending, which is the only reason Excel
    files work.** `utils/csvImport.ts` strips a UTF-8 **BOM**, folds `\r\n`/`\r`
    to `\n`, detects the delimiter by counting unquoted `,` against `;` on the
    first non-empty line, parses quoted fields and embedded newlines, then
    **re-emits a canonical comma-separated file** with the header
    `mail,firstName,lastName,role` and **only the valid rows**. The backend
    therefore never sees a semicolon or a BOM from this screen — which is also
    why it was never taught to handle them (see the limitations below).
  - **Validation happens twice on purpose.** The browser checks the email shape,
    names of 2–60 characters, duplicate addresses within the file
    (case-insensitively) and an unknown role, shows every row in a preview with
    its reason, and imports only the valid ones. The backend re-checks all of it
    and reports per-row failures with `line` (1-based, header is line 1) and
    `mail`. The two message sets are kept in step by `translateBackendMessage`.
  - **The limits are up to 500 users (data rows) and 1 MB per file, enforced in
    both the browser and the backend.** The client sends the valid rows in
    batches of 50, with a progress bar and a *Cancelar* button. The backend
    answers `400` if a file has more than 500 rows and `413` if the file exceeds
    1 MB (see the 2026-11-15 entries below). Over either limit the preview still
    renders, the import button stays disabled, and the message says to split the
    file. *(An earlier version of this entry said 100 rows, browser only.)*
  - **The generated passwords are shown once.** The response's `credentialsCsv`
    (`mail,password`) is never persisted and cannot be re-fetched. The screen
    says so, the download is a BOM-prefixed
    `credenciales-YYYY-MM-DD-HHMM.csv`, and closing the dialog without having
    downloaded it asks for confirmation first. The template
    (`plantilla-usuarios.csv`) is written with a BOM so Excel opens it as UTF-8,
    and its fields are guarded against formula injection (`=`, `+`, `-`, `@`,
    tab, CR get a leading apostrophe); the normalised upload is not, because
    nothing opens it in a spreadsheet.
  - **"Ya existía" is derived from the backend's message, not from a status
    code.** `countAlreadyExisting` matches the exact string
    `An account with that email already exists` to split the failure list into
    "ya existían" and real errors. **That coupling is load-bearing**: change the
    message in `UserService.register` and the summary silently reclassifies
    those rows as errors. The copy then points the operator at "Agregar a la
    organización" to attach the existing account by email.
  - **Adding an existing account** goes through
    `POST /organizations/{organizationId}/members` (`userId` + `memberType`).
    `AddOrganizationMemberCard` has two lookup modes: `lookup="email"` (the
    default) searches `GET /users/search?mail=` for an **exact** address, which
    is the only lookup an organization owner is allowed — `UserService.searchByMail`
    refuses a caller who neither is a platform admin nor owns an active
    organization; `lookup="list"` loads `GET /users` and offers a keyboard
    combobox over it, which is why it is only used in the platform-admin modal,
    and it falls back to the email mode if that request fails. Candidates
    already in the organization are filtered out client-side via
    `excludeUserIds`.
  - **Known backend limitations, all of them reachable by calling the endpoint
    directly:**
    - **The batch is not transactional.** `OrganizationBulkRegistrationService.register`
      carries no `@Transactional`, so each row's account and membership commit on
      their own. A crash or a timeout halfway through leaves the earlier
      accounts created **with their passwords lost** — the client warns about
      exactly this when a request fails with no response or a `5xx`, and tells
      the operator to check the member list before retrying, because a retry of
      the same file will report those rows as already existing.
    - **A file over the multipart limit answers `500`, not `400`.**
      `MaxUploadSizeExceededException` has no handler, so it falls through to
      `GlobalExceptionHandler`'s catch-all and comes back as
      `Internal error`. The 1 MB guard in the browser is a workaround, not a
      fix; the fix is a handler (and an explicit
      `spring.servlet.multipart.max-file-size`).
    - **`common/CsvUtil` normalises neither the BOM nor the delimiter.** It
      splits on commas only and does not strip a BOM, so a file saved by Excel
      as "CSV UTF-8" or with a semicolon delimiter, uploaded straight to the
      API, fails with `CSV header is missing required column(s): mail,
      firstName, lastName` — a message that tells the caller nothing about the
      real cause. Any second client of this endpoint has to repeat the
      frontend's normalisation or the parser has to grow it.

- 2026-10-18 — **Known technical debt, carried knowingly.** Collected here so
  none of it has to be rediscovered; none of these are blockers, all of them are
  real.
  - **The sign-in hero's subtitle is 4.21:1 in the light theme at 1440px.** The
    bar for it is 4.5:1 — it is `text-[1.375rem]` (22px) at `xl`, not bold, so
    it does not qualify as large text at that width. *The 4.21:1 figure comes
    from the design pass that built the screen; it was not re-measured when this
    entry was written, so re-measure before acting on the exact number — the
    shortfall itself follows from the type size and the thinning veil either
    way.* It reads over the pale photograph,
    where the veil thins out as the viewport widens, which is the same mechanism
    that narrows the headline's margin (2026-10-17). The headline clears its own
    3:1 large-text bar; the subtitle does not clear 4.5:1. Fixes, in order of
    preference: thicken `--color-auth-veil-*` at the wide breakpoints, darken
    `--color-auth-subtitle`, or widen the halo. **Re-measure at 1440px and
    wider, in the light theme, after touching the artwork, the veils or that
    token.**
  - **`theme-color` does not follow the app's theme toggle.** `index.html`
    declares two `<meta name="theme-color">` entries keyed on
    `(prefers-color-scheme)`, while the app's theme comes from the `theme`
    LocalStorage preference applied as `data-theme` by the inline boot script.
    Pick dark in Configuración on a light OS and the browser's own chrome stays
    `#ffffff`. The same mismatch applies to `public/favicon.svg`, which switches
    on `prefers-color-scheme` inside the SVG. Fixing it means updating the
    `theme-color` meta from `useTheme` (the favicon cannot be fixed that way and
    would need two files).
  - **`GET /organizations/owned` is fetched several times per page.** *(Resolved
    2026-11-15: `MyOrganizationsProvider` now holds it — see that entry.)*
    `useOwnedOrganizations` is a plain `useState` + `useEffect` per consumer
    with **no cache and no shared provider**, and it has five callers —
    `useNavigationTree`, `AppLayout`'s title hook, `QuickActions`,
    `OrganizationOwnerRoute` and `OrganizationTeamPage` — so a signed-in page
    issues the same request once per mounted consumer. It is cheap and
    idempotent, which is why it was left; the fix is the pattern the rest of the
    app already uses, an `OwnedOrganizationsProvider` beside
    `ActiveProjectProvider`.
  - **Radio groups have no shared component.** `AppearanceSettings` (the theme
    picker) and `ResolveConflictsDialog` (accept/reject) each hand-roll
    `type="radio"` inputs and their own labels and focus styling. They are the
    only two, which is why there is no `RadioField` yet; a third one is the
    signal to write it, with `useField` for the wiring and `controlClasses` for
    the box.
  - **`sidebarExpanded` is an orphaned LocalStorage key** (and `sidebarPinned`
    was one until 2026-11-15, when the pin came back — see that entry). The
    per-module expansion moved into React state when the sidebar became an
    overlay (it lives in `Sidebar`'s `expanded` map and resets on reload).
    Nothing reads or writes `sidebarExpanded` any more, so it lingers in the
    browsers of anyone who used an earlier build. Harmless, but do not reuse the
    name for something with a different shape — a stale value would be parsed
    as the new one. **`sidebarPinned` is retired (2026-11-23)**: the pin is
    gone, nothing reads it, and `SidebarProvider` removes it once per load
    (`forgetRetiredPreference`, guarded; that call can go once old builds are
    gone). Do not reuse the name for anything with a different shape.
  - **The frontend had no test runner when this was written (2026-10-18);
    `npm test` exists now** (see the 2026-11-05 entry and the 2026-11-15 one),
    so read the rest of this bullet as history. The bar then was `npm run build`
    plus `npm run lint`, and everything else manual — see
    [`testing.md`](testing.md) → *Manual verification*. The pure functions written on these branches
    (`utils/csvImport.ts`, `utils/membershipGuards.ts`,
    `utils/projectPermissions.ts`, `navItems.tsx`'s `moduleTitleFor` /
    `breadcrumbsFor` / `documentSectionFor`) were deliberately kept free of
    React and of the API client so they are unit-testable the day a runner
    exists; that is the first thing to cover.

- 2026-11-04 - Keep economic configuration and simulation links in the Analysis navigation group. Resolve destinations from the active project (fall back to Projects), and reuse workspaceRoutes patterns so economic pages never activate Version management. Preserve the grouped sidebar layout.

- 2026-11-04 - The well decline selector uses the shared SelectField; the merged selectClass reference was undefined and prevented frontend compilation.


- 2026-11-05 — Applied the visual round-summary plan directly on `modulo-resultados-v3`, without merging or importing v4. The mistakenly supplied Scenario/Revision/Simulation plan was not implemented.
- 2026-11-05 — Probabilistic summary charts read saved statistics only. Keep conditional IRR/payback denominators explicit; never replace absent statistics with zero or connect annual series across missing periods. Operational charts and CSV use the immutable snapshot conversions. Browser acceptance uses intercepted fixtures and never writes live project data.
- 2026-11-05 — Frontend validation currently includes the existing Node test runner (`npm test`), in addition to build and lint; the older note stating that no frontend runner exists is superseded by the current package scripts.

- 2026-11-05 — Scenario configuration is an existing-version list only; remove its creation state, form and submit handler, while preserving the shared createVersion API used by Version management. Summary charts use brand tokens and shared SelectField controls, without altering statistics. Algorithm names are omitted from presentation and IRR status counts remain in expandable detail.

- 2026-11-05 — Production deploy (see [`deploy.md`](deploy.md)): pushes to `master` that touch `backend/**` deploy the backend to the AWS Lightsail container service via `.github/workflows/deploy-backend.yml`; Cloudflare Pages builds `frontend/` through its own Git integration.
  - **`BACKEND_ENV` is the single source of the backend's production config.** Each deployment replaces the container's whole environment with it, so never edit env vars in the Lightsail console — they vanish on the next deploy. Add a new required variable to `REQUIRED_KEYS` in `.github/scripts/lightsail-deployment.mjs` so a deploy without it fails early.
  - **The frontend reaches the API through a Pages Function** (`frontend/functions/api/[[path]].js`), not a build-time URL. Keep `src/api/client.ts` on the relative `/api/v1` base; the function strips `Origin`, so CORS never applies to the SPA's own calls. Preview deployments work for the same reason.
  - **Keep the health check public.** Lightsail rolls out only when `GET /api/v1/health` answers 2xx; if that endpoint ever requires auth or moves, update `HEALTH_CHECK_PATH` in the deployment script, or every deploy will fail.
  - **No persistent disk on Lightsail containers**: PostgreSQL must stay outside the container service.

- 2026-11-12 — Scenario comparison (`org.enerscope.comparison`, see [`scenario-comparison.md`](scenario-comparison.md)), built from `master`. Franco's unmerged `modulo-comparacion-v3` (weighted multi-criteria scoring, its own V24) was discarded on purpose and nothing was taken from it; `lucas-mvp`'s version comparison only served as inspiration.
  - **It compares saved evaluations, never live configuration**, and reuses `EconomicService.getEvaluation` so legacy snapshots get the same in-memory indicator enrichment as the results screens. Probabilistic evaluations are measured from their saved rounds and compared by their means, with `availableRounds/totalRounds` kept explicit. Missing data stays `null` with a status — never zero.
  - **ROE divides by CAPEX because the economic model has no debt financing** (all capital is equity). Revisit if financing is ever modelled. ROI is net cash flow over the horizon / CAPEX. Both are unavailable (`NO_INVESTMENT`) without investment.
  - **Produced volume is the output of source nodes only** (nodes no connection feeds) to avoid double counting along a chain; other physical totals add over all nodes, in raw simulator units.
  - **Saved comparisons store only the definition** (V24): the result is recalculated on read, which is safe because evaluations are immutable. Saving stores the resolved evaluation even when the request asked for "latest". A saved comparison whose version is later deactivated can no longer be read.
  - Relevance defaults: 5 % relative for amounts/volumes, 1 percentage point for rates, 1 year for paybacks; NPV sign changes and "payback never recovered" are always relevant. Amounts in a different currency than the baseline's are not compared.
  - Run `MigrationCatalogTest` from `mvn clean test`: stale migrations from other branches in `target/classes` make it fail.
- 2026-11-12 — Scenario comparison frontend: the "Comparaciones" sidebar entry is no longer "soon"; it follows the active project like Configuración/Simulaciones (`scenarioComparison` requirement, `COMPARISON_PATTERN`), and switching projects from a saved comparison opens the new project's list (a comparison id never carries over). Save/delete are shown to platform admins and project members (ADMIN/EDITOR both hold `EDIT_PROJECT`); the backend still enforces it. Indicator and finding texts come from the backend; the UI only formats numbers and never shows a missing value as zero. Result containers use block layout (not flex) so wide tables scroll inside their card on mobile.
- 2026-11-12 — *(Superseded 2026-11-22: the script is now `docs/examples/seed-local-demo.mjs`, see the entry of that date and [demo-data.md](demo-data.md).)* Demo data for comparisons lived in `docs/examples/seed-comparison-demo.mjs` and goes through the public API (not a Flyway migration or a startup seeder) so it never reaches production databases and every validation applies. It builds on the backend's `economic-examples` fixtures: if those change shape, run the script again against a fresh database. V24 and the comparison endpoints were checked against PostgreSQL 16 (fresh database, all 24 migrations, Hibernate `validate`, demo data loaded and simulated, preview/save/read/delete and the cross-project `404`).
- 2026-11-12 — **`sr-only` needs a positioned ancestor inside the scrolling `<main>`.** The shell scrolls `<main>`, not the document; Tailwind's `sr-only` is `position: absolute`, so without a `relative` ancestor it is placed against the whole document and, below the fold, stretches it into a second scrollbar (seen on the comparison results: 768 → 1054 px). The comparison page root is `relative`; do the same on any page that renders `sr-only` text far down.
- 2026-11-12 — Comparison redesign (requested): scenarios can come from **several projects** (VIEW_PROJECT checked on each one; the run is saved under the URL project), a comparison **always uses each scenario's latest simulation and only if it is up to date**, and the relevance thresholds are no longer offered on screen (fixed defaults; the API still accepts them). This supersedes the earlier "comparisons only work inside one project" note and the evaluation picker.
  - **"Up to date" means the simulation's frozen inputs equal the current ones** (`ScenarioStatusService.isUpToDate`): economic configuration, physical nodes and connections after a JSON round trip, entity arrays sorted by id, `createdAt`/`lastModified`/`graphData` ignored. Any edit that reaches the simulator — including clone-on-write node edits, which change the node id — makes the scenario outdated. Unpublished drafts do not. If the simulator input format changes, keep this comparison in step or every scenario will look outdated.
  - `ScenarioStatusService.canEdit` repeats `EconomicService.authorizeProject`'s rule instead of calling it: that method throws inside a transactional proxy, and a caught exception there would mark the read-only transaction rollback-only.
  - Simulating from the comparison screen submits the existing evaluation job with 10 rounds and a random seed; the screen polls `/comparisons/scenarios` every 2.5 s while something runs.
  - The UI is laid out for non-technical readers: conclusion first, four key indicators as labelled bars, plain-language findings, then denser layers; the full tables are collapsed at the end. Scenario identity colours are the validated categorical tokens `--color-series-1…8` (both themes); the cap of 8 scenarios matches the palette, so colours never repeat. Light-theme slots 3–5 are under 3:1 on white, which is why every bar carries its text label.
  - Grids on these screens declare `grid-cols-1` at mobile width: an implicit grid column grows to the content's min-content (long names with `truncate`) and pushed the page to 528 px on a 375 px phone.
- 2026-11-13 — **No reference scenario** (requested): scenarios are compared with each other. Per indicator each value gets a rank (ties share it), its distance to the best and a standing (best / middle / worst / tied / unranked / not comparable); findings name the best and the worst, the scenarios that lose value or never recover the investment, and nodes present in some scenarios only. The selection order only picks colours. This supersedes the "baseline/reference" wording in the earlier entries of this day. Neutral indicators (taxes, hours) are never ranked. Different currencies: monetary indicators are not ranked at all (before, only the ones differing from the baseline were excluded).
  - Headline amounts use whole units with thousands separators below a million ("USD 1.233") and "M" above; "1,2 K" read unnaturally in Spanish.

- 2026-11-14 — Version access, node verticals and session validation
  (`update-frontend`). Five changes; tests in [`testing.md`](testing.md) →
  *Version access, node verticals and session validation*.
  - **Effective role per version.** A version role takes precedence over the
    project role on that version; with no version role the project role
    applies; a platform admin can do everything. `VersionAccess` computes the
    capabilities (`VersionCapability`: `VIEW`, `EDIT`, `EDIT_CONNECTIONS`,
    `SIMULATE`, `MANAGE`, each with its version permission and its project
    fallback) and `GET /projects/{id}/access` returns them per active version
    (`source`, `effectiveRole`, `editableVerticals`, `can*` flags).
    `VersionAccessGuard` uses the same enum and primitives; two tests check
    guard ⇔ `VersionAccess` for every role.
  - **Simulating** (`POST …/economics/evaluations`, `…/evaluation-jobs`,
    `…/evaluation-jobs/{j}/retry`) requires `EDIT_PROJECT` on the project and
    `assertCanSimulateVersion`. A version `EDITOR` may simulate **by a rule in
    code** (`VersionAccess`), not by a stored permission: `GET
    /version/{id}/members` shows `EDITOR` without `SIMULATE_VERSION`. Moving it
    to data needs a migration that adds the permission to existing roles.
  - **Saving** economic configuration, its draft, the scenario configuration
    and discarding the scenario draft requires `EDIT_PROJECT` and
    `assertCanEditVersion`; **reading** them stays `VIEW_PROJECT`, so a
    `SIMULATOR` reads what it cannot change. Diagram and node detail
    (`GET /version/{id}/diagram`, `GET /version/{id}/node/{n}`) require
    `assertCanViewVersion`. *(Corrected 2026-11-15: the check runs **before** the
    lookup, so a non-admin asking for a version that does not exist gets `403`,
    and only a platform admin gets `404`.)*
  - **`POST /nodes/*` (13 endpoints) and `GET /version/conflicts` are
    platform-admin only** (`assertIsPlatformAdmin`; `403 Only platform admins
    can create nodes outside a version` / `… list every conflict`). The check
    is in `NodeController`, not `NodeService`, because `VersionService` reuses
    the save methods. This closes the "still open" `POST /nodes/**` note of
    the 2026-09-15 authorization entry. Nothing in the frontend calls either.
  - **A version role only counts while its holder is a project member.** The
    guard reads `VersionMemberRepository.findEffectiveByVersionIdAndUserId`
    (the row plus an `EXISTS` on `project_member`; **since 2026-11-15 that
    `EXISTS` requires the membership to be active** — it used to count an
    inactive one), and the
    version member listing applies the same filter. Removing someone from a
    project (`ProjectService.removeMember`) or from an organization
    (`OrganizationService.removeMember`) deletes their `version_member` rows in
    the same transaction, after the last-admin guards; `addMember` purges
    leftover rows so a re-added member starts from the project role. Rows are
    loaded and `deleteAll`-ed, not bulk-deleted, because of the role and
    permission cascades. Deactivations (user, project, organization) and role
    changes do **not** touch version rows. There is no "last version admin"
    guard: the project admins (by fallback) and platform admins can still
    manage the version.
  - **The server derives a node's vertical** from `NodeTypeEnum.vertical()`
    (`PIPELINE_CONECTION` → `TRANSPORTATION`, both consumers →
    `INTERNAL_CONSUMPTION`). Creation authorizes against that vertical first
    (`403`) and then validates the declared one (`400 Node vertical does not
    match its type: …`); a missing declaration is filled in. Edits, moves,
    renames and deletes are authorized by the stored type, not the stored
    vertical; an edit cannot relabel the vertical, and `NodeService` applies
    the same check, so `POST /nodes/*` cannot store an inconsistent vertical
    either. Reads report the derived vertical, and an edit stores it, so a row
    saved with a wrong vertical would display correctly and be repaired on its
    next edit (covered with a seeded row in the tests); no migration. Whether
    any existing database actually holds such rows is **not verified**.
    Every new node type must declare its vertical in the enum constructor.
  - **`SessionService.validate` loads the user on every request.** A
    deactivated or missing account gets `401` on its next request; the
    platform role (and the `ROLE_*` authority) comes from the database, so a
    demotion or promotion applies at once. The `role` claim is still issued but
    no longer used to authorize. Cost: one primary-key lookup on `app_user`
    per authenticated request, no cache. `PostgreSqlEconomicIT` now persists
    the admin that signs its token. This closes the "platform role comes from
    the JWT claim" note of the 2026-09-15 authorization entry.
  - **Known gap: reactivation revives earlier tokens.** An access token issued
    before a deactivation works again if the account is reactivated within
    that token's 60-minute lifetime. Preventing it needs a per-user session
    version stored in `app_user`, i.e. a migration.
  - **Frontend, not changed:** a `401` already triggers one refresh, and the
    refresh of a deactivated account answers `401`, so the client clears its
    session. From reading the frontend code (not tested end to end): a
    demoted admin keeps seeing admin navigation (the stored `UserSummary` says
    `ADMIN`) until a reload, and those calls answer `403`.
  - **Update (2026-11-15, later):** the `POST /nodes/pipeline-connection` body
    now binds. `PIPELINE_CONECTION` was added to `NodeRequestDeserializer` (commit
    `fe54ddf`) and `NodeRequestDeserializerTest` covers it
    (`pipelineConnectionBodyKeepsItsOwnFields`, and the type is in
    `everySupportedNodeTypeSelectsItsDeclaredClass`). The endpoint
    itself is covered over HTTP too: `NodeCreateAccessHttpTest.everyEndpoint()`
    includes it (`200` for the platform admin, `403`/`401` for everyone else), and
    `platformAdminCreatingAPipelineConnectionStoresTransferCapacityAndOutputPriority`
    checks that `transferCapacity` and `outputPriority` are stored. **Still not
    verified:** whether existing databases hold node rows whose stored vertical
    does not match their type.

- 2026-11-14 — Branches, merge and conflicts no longer cross projects
  (`update-frontend`, commit `5d5ccc3`). Tests in [`testing.md`](testing.md) →
  *Branches, merge and conflicts across projects*. Throughout, **authorization
  runs first and the same-project validation second**: a caller without access
  gets `403`, and only a caller who is allowed gets the `400`.
  - **Creating a child version** (`POST /projects/{id}/version` with a parent)
    needs permission to edit the parent. The child gets a **snapshot copy of
    the parent's version roles**, vertical and permissions included; later
    changes to either side's roles do not propagate. Roles of people outside
    the project or removed from it are not copied; those of deactivated
    members are, so they stay narrow. A parent from another project answers
    `403` to someone who cannot edit it and then `400 Parent version must
    belong to the selected project` to someone who can; an unknown parent
    answers `403`, never `404`.
  - **Merge** needs administering the **destination** (the parent) and editing
    the vertical of every node the child touched; a connection change needs
    editing connections. Administering only the child is not enough. The child
    and the destination must belong to the same project (`400 The versions
    belong to different projects`), checked after authorization; a refused
    merge changes nothing.
  - **Resolving a conflict** needs administering the sibling, viewing the
    merged parent and editing the node's vertical (or connections) on the
    sibling, then the same-project check. A refusal copies nothing and leaves
    the conflict unresolved.
  - **Re-parenting** (`PATCH /version/{id}` with `parentVersion`) needs
    managing the version and editing the new parent, and the new parent must
    be in the same project (`400 Parent version must belong to the same
    project`) and not a descendant of the version (`400 A version cannot be
    its own ancestor`). Verified in `VersionService.modifyVersion`: without
    `parentVersion` in the body only editing the version is required, so a
    rename does not need administering it.
  - **Conflicts between projects** are skipped when a merge records them and
    omitted from `GET /version/{id}/conflicts`, so a child hung from another
    project's version neither receives nor reveals that project's data;
    conflicts of its own project stay listed.
  - **Nodes cloned into a child** store the vertical derived from their type,
    not the stored value.
  - **Not verified:** whether existing databases already hold a child whose
    parent is in another project — the new checks block creating one, they do
    not clean it up.

- 2026-11-15 — Version roles under the project administrator, cascading delete,
  root versions, 403 before 400, CSV cap, and the frontend that goes with them
  (`update-frontend`, commits `158532e`, `22c4504`, `e651e24`, `81f93ac` and the
  frontend commits before them). Tests in [`testing.md`](testing.md) → *Frontend
  unit tests* and *Version roles, cascade delete, root versions and CSV limit*.
  Each rule below was checked against the code on the date of this entry.
  - **Only the project `ADMIN` and the platform `ADMIN` manage version roles.**
    `VersionAccessGuard.assertCanManageVersionRoles` guards granting, revoking
    and listing roles (`POST/GET /version/{id}/members`,
    `DELETE …/members/{m}/roles/{r}`) and `GET /version/{id}/member-candidates`.
    A version `ADMIN` who is not a project admin gets `403 You are not allowed
    to manage the roles of this version`. There is no "change role": a change is
    a revoke plus a grant. **`MANAGE_VERSION` keeps the rest of its meaning:**
    deleting the version, being the destination of a merge, resolving conflicts
    and re-parenting (`assertCanManageVersion`). This supersedes the
    2026-11-14 wording that a version admin "can manage" without qualification.
  - **The project administrator administers every version.** Anyone holding
    `MANAGE_PROJECT` on an active membership passes every version check even
    when they hold a narrower version role (`isProjectAdmin` in the guard);
    `GET /projects/{id}/access` reports it as source `PROJECT_ADMIN`
    (`effectiveRole` `ADMIN`) and still lists their explicit roles, and each
    version carries `canManageRoles` (true only for `PLATFORM_ADMIN` and
    `PROJECT_ADMIN`). The project-level `canManageProject` and `canCreateVersions`
    flags are `MANAGE_PROJECT` and `EDIT_PROJECT`: **`canCreateVersions` is true
    for an editor, but a root version needs `canManageProject`** — the frontend
    does not read `canCreateVersions`. *(Superseded on 2026-11-15: the flag was
    renamed `canCreateRootVersions` and now follows `MANAGE_PROJECT`; see the
    last entry.)*
  - **Whoever creates a child version becomes its `ADMIN`.** After the parent's
    roles are copied, a creator who is an active project member but not a
    project admin gets `ADMIN` on the child — on the same membership row if
    the copy already holds one for them, without a second `ADMIN` role if the
    parent already made them admin. Project and platform admins get no row (they
    already administer it). The parent is untouched: the creator stays narrow
    there.
  - **A version role counts only while its holder is an active project
    member.** `VersionMemberRepository.findEffectiveByVersionIdAndUserId` now
    requires `project_member.active`; before, an inactive membership still
    counted. `ProjectAccessGuard.isActive` (active membership **and** active
    account) and `grants` (also an active role) are the single check used by
    the guard, `VersionAccess`, `EconomicService` and `VersionQueryService`.
    Deactivated members keep their version rows (and so stay narrow if
    reactivated); removal deletes them (2026-11-14).
  - **Cascading delete.** `VersionService.deleteVersion` is `@Transactional`:
    it needs `MANAGE` on the root, collects the subtree, then needs to manage
    **every** descendant (`assertCanManageDescendant`) before deleting anything.
    One refused descendant gives `403 You are not allowed to delete one or more
    versions below this one` — a generic message that names no version — and
    deletes nothing. A descendant that belongs to another project, or to none
    (legacy data), can only be deleted by a platform admin, even by the admin of
    that other project. The check runs before the lookup, so a non-admin
    deleting a version that does not exist gets `403` (a platform admin gets
    `404`).
  - **Root versions** (`POST /projects/{id}/version` without a parent) need
    `MANAGE_PROJECT` or a platform admin; a project `EDITOR` gets `403`. With a
    parent, `EDIT_PROJECT` plus editing the parent, as before. The frontend
    mirrors this: *Nueva versión* on an empty project is offered to the project
    administrator only, and an editor sees *Pedile al administrador del proyecto
    que cree la primera versión.*
  - **Authorization before validation (`403` before `400`)** in
    `ProjectService.updateProject` and `changeMemberRole`,
    `OrganizationService.changeMemberRole`, and the bulk CSV (the `403` comes
    before the empty-file and size checks of the service). The request body is
    no longer validated before the caller is known to be allowed. For economic
    configuration and the scenario save there are two layers: the version-level
    check (`assertCanEditVersion`, `403`) runs first; the **per-vertical**
    check (`ScenarioChangeScope`) runs after the structural validation in
    `EconomicService.save` / `saveDraft` (so an editor sending a malformed body
    still sees `400` first — *superseded on 2026-11-15: the vertical check now
    runs first in `EconomicService`, see the last entry*) and before the business validation in
    `ScenarioConfigurationService.save` (whose validation errors come back in a
    `200` body, so an editor changing another vertical's node gets `403`, not
    the list of errors). Do not assume "403 first" there without reading the
    order.
  - **`403` before `404` for versions, except the role endpoints.** The version
    reads (`getVersion`, diagram, node detail, node moves/renames/edits) and
    `deleteVersion` check access **before** looking the version up: a version
    that does not exist or is attached to no project answers `403 You are not
    allowed to access this version` to a non-admin, and a platform admin (who
    skips the check) gets `404`. The role endpoints (`addRole`, `listMembers`,
    `removeRole`, `member-candidates`) still look the version up first, so any
    authenticated caller can tell whether a version id exists from their `404`.
    Left as is; make them consistent if probing matters. *(Superseded on
    2026-11-15: they now check the permission first; see the last entry.)*
  - **Bulk CSV** (`POST /organizations/{id}/users/bulk`). New optional column
    `jobTitle` (aliases `job_title`, `job title`, `puesto`, `cargo`; ≤120
    characters, stored trimmed, blank = none; a longer one fails that row). A
    file with more than **500 data rows** (the header does not count) is refused
    whole with `400 The CSV file has more than 500 rows`, after authorization and
    before any row is created. Row failures carry the line within the uploaded
    batch (the header is line 1).
  - **Frontend CSV import.** The client allows 500 rows and 1 MB, and sends the
    valid rows in **sequential batches of 50**, each a separate
    `POST …/users/bulk`, merging the results (one credentials header). Failures
    are mapped back to the **real line of the original file**, not the batch
    line. There is a progress bar and a *Cancelar* button (the in-flight batch is
    aborted). **A cut can leave partial writes:** if a batch fails with a
    network error or a `5xx` the client cannot know whether it was written, so
    it keeps the credentials of the earlier batches, lists the uncertain rows
    and the rows never sent, and warns that the accounts may exist; a `4xx`
    batch counts as not sent. Credentials of what was created can be downloaded
    after a cut or a cancel, and closing without downloading them asks for
    confirmation. The action is **Agregar integrantes** (per active
    organization) in *Administración → Organizaciones*.
  - **Sidebar.** `SidebarProvider` keeps the menu **fixed** (pushing the
    content) when the viewport is ≥ `80rem` and the pin is on; the pin is the
    `sidebarPinned` LocalStorage key (boolean, default on), toggled from the pin
    button at the foot of the sidebar — which only exists at ≥ `80rem` — or by
    `Ctrl`/`Cmd`+`B` when it is fixed. Below `80rem`, or unpinned, it is the
    transient overlay of 2026-10 (opens once on `/app`, the left edge and
    `Ctrl`/`Cmd`+`B` open it, navigation closes it); below `64rem` a drawer.
    Exactly **one** item is current at a time (`activeLeaf` picks the best
    match). Resizing across `80rem` or `64rem` closes the overlay.
  - **Selected project.** `ProjectRouteGuard` wraps every
    `/projects/:projectId/*` route except `/projects` itself: a project id that
    is not in the caller's list (deleted, someone else's) redirects to the same
    module of the stored or first project (`projectRouteRedirect`) or to
    `/projects`, and shows a loader while the list loads. The active project
    resolves route → stored (`lastProjectId`) → first; a foreign route id
    resolves to none, never to the first. `/versions` is an index that redirects
    to `/projects/{active}/versions` when a project is active (*Versionado* per
    active project); a `403`/`404` on a read reloads the project list, while a
    forbidden save or mutation never does. `utils/activeProject.ts` holds the
    pure functions and is covered by `activeProjectResolution.test.mjs`.
  - **Project team screen** (`/projects/:projectId/team`) has two tabs,
    *Integrantes* and *Roles por versión* (`?tab=roles&version=…`). *Roles por
    versión* shows *Mis accesos* (what the caller can do on each version, from
    `/access`), a version picker (filter *Solo las que administro*) and,
    for the selected version, the members and the assignment form. Who can
    manage roles is decided **only by `canManageRoles`** from `/access` — not
    `canManage` — so a version administrator who is not a project admin sees
    their own access and a notice instead of the form.
    `permissions/access.ts` centralizes the role checks; the platform admin and
    the project administrator administer every version.
  - **`MyOrganizationsProvider`** loads `GET /organizations?mine=true` (only the
    caller's memberships, platform admins included), `GET /organizations/owned`
    and, for a platform admin, the full list, once, for the whole app; it feeds
    the navigation, `OrganizationMemberRoute`, `MyOrganizationsPage` and the
    workspace. `useOwnedOrganizations` now just reads `owned` from the same
    provider, so its five callers no longer each fetch `/organizations/owned`:
    the 2026-10-18 debt note about that is **resolved** (the provider lives in
    `AppLayout`, so it is only available inside the signed-in shell).
  - **Navigation tests.** `tests/permissionsCharacterization.test.mjs` pins the
    menu for every role / project role / membership / loading combination against
    `tests/permissionsNav.golden.json`. Regenerate the golden with
    `RECORD_PERMISSIONS_GOLDEN=1 npm test` **only** when the menu changes on
    purpose, and review the JSON diff. `npm test` is the built-in `node:test`
    runner (no dependency); this replaces every older "the frontend has no test
    runner" note.
  - **Cadena de valor module is in Spanish.** Screen copy and node/field labels
    live in `components/editor/nodeCatalog.ts` (`NODE_STATE_LABELS`,
    `VERTICAL_LABELS`, each node's `label` and field `label`s). Glossary used
    (keep it when adding a node type): *well* → **Pozo**, *gathering network* →
    **Red de recolección**, *treatment plant* → **Planta de tratamiento**,
    *pipeline* → **Gasoducto**, *compressing plant* → **Planta compresora**,
    *ground liquefaction plant* → **Planta de licuefacción en tierra**, *FLNG
    unit* → **Unidad FLNG**, *seaport terminal* → **Terminal portuaria**, *LNG
    carrier* → **Buque metanero**, *internal / industrial consumption* →
    **Consumo interno / industrial**; verticals **Extracción, Transporte,
    Licuefacción, Exportación, Consumo interno**; *decline curve* → **Curva de
    declinación**, *gas richness* → **Riqueza del gas**, *vessel depth* →
    **Calado**, *loss per km / per metre* → **Pérdidas por kilómetro / por
    metro**, *hiring cost* → **Costo de contratación**. DTM, MTPA and FLNG
    stay as acronyms. Stored values and API enums stay in English; only labels
    are translated, and the sidebar entry is *Cadena de valor* (full name *Mapa
    de la Cadena de Valor*). The backend still answers errors in English.
  - **Version role messages.** `api/errors.ts` translates the version
    endpoints' `403`/`400`/`404` messages (e.g. "ask a project administrator"
    for managing roles; the cascading-delete `403` is shown without naming
    versions). A `403` caused by a lost membership is handled by the project
    list reload above.
  - **Not verified (this entry):** the Playwright scripts
    (`tests/*-browser.mjs`, among them `sidebarPin-browser.mjs`) were not run;
    nothing here was exercised against a PostgreSQL by me — the `*IT` counts come
    from reports of a manual run earlier on the same day; whether any existing
    database holds a descendant version in another project (which only a
    platform admin can now delete) or roles whose holder is an inactive project
    member; and the behaviour of the screens in a real browser beyond what the
    unit tests cover.

- 2026-11-15 (later) — Active-only guards, `413`, `403` before `404`/`400`,
  `canCreateRootVersions` and the frontend that goes with them (`update-frontend`,
  commits `9a4a27f`, `b4dfa71`, `ff35593`). Tests in [`testing.md`](testing.md) →
  *Active-only guards, 413, 403 before 400 and the rewritten `ResultMappingTest`*
  and *Frontend unit tests*. Each rule below was checked against the code on the
  date of this entry. It supersedes the passages of the entry above that say
  otherwise (they carry a pointer to this one).
  - **A version role counts only while the project and the version are active.**
    `VersionMemberRepository.findEffectiveByVersionIdAndUserId` now also requires
    `v.active = true AND p.active = true`, on top of the active project
    membership. Deactivating a version or its project cuts off every holder of a
    version role (`403` on view/diagram/conflicts) while a platform admin still
    reads it. This is the single lookup the guards use, so the rule applies to
    all of them.
  - **`getVersion` and `getConflictsForVersion` are `@Transactional(readOnly =
    true)`** so the guard and the reads work with `spring.jpa.open-in-view=false`
    (the property is still unset in `application.properties`, i.e. `true`).
    `VersionReadWithoutOpenInViewHttpTest` pins that for the services and for
    `GET /version/{id}/conflicts`.
  - **`403` before `404` on the role endpoints.** `addRole`, `listMembers`,
    `removeRole` and `listMemberCandidates` call `assertCanManageVersionRoles`
    **before** looking the version up. The guard answers `403` for a version that
    does not exist or is attached to no project, so only a platform admin (who
    skips it) gets `404`; a project admin or anybody else can no longer probe
    whether a version id exists. This replaces the "left as is" note of the
    previous entry for those four endpoints.
  - **`403` before `400` in the economic configuration and draft.**
    `EconomicService.save` and `saveDraft` now call the per-vertical check
    (`ScenarioChangeScope.assertCanSave` / `assertCanSaveDraft`) **before**
    `validateConfiguration` / `draft.validateStructure()`. An editor who changes
    another vertical's node gets `403` even when the body is also invalid or
    malformed; with only an invalid value they still get `400`. A `null`
    configuration or draft body answers `IllegalArgumentException` (`400`), not a
    `NullPointerException`. This replaces the earlier note that structural
    validation came first in those two methods.
  - **`413` for a CSV above 1 MB.** `spring.servlet.multipart.max-file-size=1MB`
    and `max-request-size=2MB` are now set explicitly and
    `GlobalExceptionHandler.handleUploadTooLarge` answers `413 The uploaded file
    exceeds the maximum size of 1 MB` (it was `500 Internal error`).
    **The `413` is answered before any `403`:** the multipart is cut while the
    request is parsed, before it reaches the controller, so a caller who may not
    use `POST /organizations/{id}/users/bulk` still sees `413` for an oversized
    file, and a file under the limit gets the `403`. That order is a consequence of
    where Spring parses the body; it is **not covered by a test**
    (`BulkUploadSizeLimitHttpTest` sends the oversized file as a platform admin),
    and the 500-row `400` and the `403` of the previous entry only apply to files
    that fit under the limit. The frontend shows *El archivo supera el tamaño máximo de 1 MB.* for a
    `413` (`useCsvUserImport`), with no unit test.
  - **`canCreateVersions` is now `canCreateRootVersions`**
    (`ProjectAccessDTO`, the frontend `ProjectAccess` type): true for a platform
    admin or `MANAGE_PROJECT`, false for a project `EDITOR`, because only an admin
    can create a root version (it was `EDIT_PROJECT`, which was true for an
    editor). A client that still reads `canCreateVersions` gets `undefined`.
    `canCreateRootVersions` and the existing `canManageProject` carry the same
    condition today; keep them as separate flags in case the rules diverge.
  - **Javadoc fixed to match the guard.** The Javadoc of
    `VersionAccessGuard` (`assertCanEditVersion`, `assertCanManageVersion`,
    `assertCanEditNodeVertical`, `assertCanEditConnection`,
    `assertCanSimulateVersion`) said a version role is never topped up by the
    project permission; it now says an **ADMIN of the owning project always
    passes** (as the previous entry already described). The `DELETE
    /version/{id}` summary now says it deletes the subtree. Comments only.
  - **Frontend, this pass.**
    - `api/errors.ts` translates the branch, merge, vertical and lineage
      messages (*edit this version*, *this vertical's nodes*, *simulate this
      version*, *Node vertical does not match its type: …*, *The versions belong
      to different projects*, *Parent version must belong to the same project*,
      *A version cannot be its own ancestor*, *Simulation graph contains a cycle*,
      *Resource not found*, *Project permission required: VIEW_PROJECT*) and
      shortens *You are not allowed to manage this project* to *No tenés permiso
      para administrar este proyecto.* Messages not in the table still pass
      through in English.
    - **Session refresh on a `403` for a platform administrator.** The response
      interceptor (`api/client.ts`) calls `requestUserRefresh()`
      (`api/authEvents.ts`) once per request when the cached user is a platform
      admin, so a role change on the server is picked up without a reload. Refreshes
      are at least **5 s** apart (`MIN_USER_REFRESH_INTERVAL_MS`), so a burst of
      `403`s triggers one. `AuthProvider` registers the handlers; when the
      refresh-token exchange fails after a `401`, `notifySessionLost()` clears the
      user and the app returns to the login. A regular user's `403` refreshes
      nothing.
    - **Labels.** Project member types read *Administrador del proyecto* and
      *Editor del proyecto*. In the projects table, someone who cannot administer
      the project sees **Ver equipo** (the same `/projects/:id/team` screen)
      instead of the manage button.
    - **Permissions read from `/projects/:id/access`.** *Nueva versión* lists as
      parents only the versions the caller can edit (`canBranchFromParent`) and
      says so when there are none; *Mergear* appears only when the caller can
      manage the parent (`canMergeIntoParent`); in the scenario configuration,
      *Guardar* follows `canEditEconomicConfiguration` and *Crear copia simple*
      needs edit permission on **every** vertical of the scenario
      (`uneditableVerticals`, any node of an unknown type blocks it). If the
      access call fails, the screens fall back to the older project-level flags.
  - **Known debt found in this pass (left as is):**
    - **`GET /version/{id}` returns the `Version` entity and answers `500` with
      `spring.jpa.open-in-view=false`.** The lazy associations
      (`parentVersion`, the snapshots and change logs) are serialized by Jackson
      outside any session. It works today only because `open-in-view` is left at
      its default (`true`). `VersionReadWithoutOpenInViewHttpTest` therefore
      calls `getVersion` on the service, not over HTTP. Fix by returning a DTO
      (`VersionResponseDTO`, as already noted on 2026-11-14) before turning
      `open-in-view` off.
    - **`404` before `403` for a project that does not exist** in
      `EconomicService.authorizeProject` (so `authorize()` and every economic
      endpoint behind it) and in `VersionAccessService.resolveForProject`
      (`GET /projects/{id}/access`): both load the project first, so a
      non-admin learns whether a project id exists. Unlike the version
      endpoints, not changed.
    - **`ProjectService.copyVersionRoles` copies inert rows.** When a child is
      created, every role row of the parent is copied with no check on its
      holder (the code reads `findByVersionIdWithUser(parentId)` and copies all
      of it). For deactivated accounts and deactivated project memberships this
      is pinned by `VersionRoleCopyDeactivatedUsersHttpTest`: the rows are
      copied, grant nothing (`findEffectiveByVersionIdAndUserId` ignores them)
      and would reappear if the membership were reactivated. For a holder who is
      **not in the project at all** it is by reading the code only — no test
      builds a parent row for a non-member, and the PostgreSQL case
      `theChildDoesNotCopyTheRowOfSomeoneWhoIsNotInTheProject…` covers someone
      who has no row in the parent. Not filtered, not cleaned.
    - **`ResultMappingTest` does not cover `ddl-auto=validate` against a real
      PostgreSQL.** It is a `@DataJpaTest` on H2 with a Hibernate-generated
      schema (Flyway off), so it checks that the entities map to the table and
      column names the migrations use, not that `V8`/`V9` produce a schema
      Hibernate accepts. The Testcontainers-style check named on 2026-10-05 is
      still open (and `*IT` classes need a PostgreSQL started by hand). The
      rewritten class runs without `NON_KEYWORDS=YEAR` in its URL and passes; why
      `year` no longer needs it there was not investigated.
    - **A non-existent id answers `404`/`400` before the permission check, so a
      caller can tell whether it exists.** Besides the two project cases above:
      `ScenarioConfigurationService.readiness` (~150) loads the project (`404`)
      before `authorizeProject`; `VersionQueryService.list` (~23) answers `404
      Project not found` before checking membership; `ProjectService.listMembers`
      (~162) answers `400 Project not found` before `assertCanViewProject`; and
      `VersionConflictService.getConflictsForVersion` (~136) answers
      `VersionNotFoundException` before `assertCanViewVersion`. Not changed.
    - **`GET /users/search` exposes name and email across organizations.** It
      returns the name and email of any active platform user to an organization
      owner (lookup by exact email, not limited to their own organization).
      Product decision pending: keep it, or restrict it.
  - **Test counts and their source.** `mvn test` (run on 2026-11-15 for this
    entry): 1362 executions in 80 classes, 0 failures/errors/skipped, from the
    Surefire reports; 1238 cases counted in the sources. `npm test`: 173 tests in
    27 files, 0 failures. The five `*IT` classes: 49 executions, read from the
    reports a manual run left in `backend/target/surefire-reports` at 13:31 the
    same day.
  - **Not verified (this entry):** the five `*IT` classes were **not** re-run
    for this update (no PostgreSQL was started), so their 49 is only as current
    as that earlier manual run; the Flyway migrations and `ddl-auto=validate` on
    a real PostgreSQL; `npm run build` / `npm run lint` and the Playwright
    scripts (`tests/*-browser.mjs`), which were not run; the screens in a real
    browser; the `413`-before-`403` order and the frontend `413` message (no
    test); and whether any existing database holds role rows of deactivated
    users or versions that now stop counting.

- 2026-11-15 — Structural role, editor simulate permission, role change and project
  matrix (`update-frontend`, backend; tests in [`testing.md`](testing.md) → *Structural
  role, editor simulate permission, role change and project matrix*).
  - **Structural role is derived from the node type.** `NodeTypeEnum.role()` /
    `checkedRole()` next to `vertical()`; `role` is optional in the request and a
    different one is `400` (create and edit, `/nodes/*` and `/version/{id}/node`).
    `PIPELINE_CONECTION` is `INTERMEDIATE` (the frontend catalog does not create it).
    Cloning recomputes the role from a non-null type; with a null type it copies the
    stored one (commented in `NodeCloner`). Fixtures that sent `SEAPORT_TERMINAL` as
    `INTERMEDIATE` were corrected, not the validation.
    **Pending, read-only, to run on the real database:**
    `SELECT type, role, count(*) FROM node_type_data GROUP BY type, role ORDER BY type, role;`
    — rows whose role disagrees with the type are repaired by a later `V25` only
    after being seen; until then they are shown as stored and repaired when cloned.
  - **`V24` stores the editor's simulate permission.** It inserts `SIMULATE_VERSION`
    for every `EDITOR` role (active or not; `ON CONFLICT DO NOTHING`, so re-running
    is a no-op); `VersionMember.DEFAULT_PERMISSIONS` and `VersionAccess` no longer
    carry the rule in code. **Migration and code must be deployed together.**
    Validate with `VersionMemberRepositoryPostgreSqlIT` (by hand). This closes the
    2026-11-14 note that moving it to data needed a migration.
  - **`PUT /version/{id}/members/{memberId}/roles/{roleId}`** (project and platform
    admin only): order `403` → `404` → `400`; duplicate is the `400` of `POST`; same
    shape is a no-op. `VersionMemberRole` used to keep the caller's `Set`, which for
    the defaults is the shared static one, so changing permissions in place would
    have corrupted every later grant; the constructor now copies it.
  - **`GET /projects/{id}/version-members`** returns the active versions with the
    same member shape as the per-version listing (shared `VersionMemberDTO.from`);
    `403` before `404`. The N+1 on role permissions is resolved with `@BatchSize`,
    the permissions stay in the DTO. A `ProjectController` now depends on
    `VersionMemberService`.
  - **Frontend, cross-cutting (not re-documented in its README here):** `npm test`
    runs 220 tests, 0 failures (run for this entry). The editor denies by default
    from `/access`; project access is shared per project and invalidated at the API
    layer; the user detail screen has actions.
  - **Debts still open.** Other endpoints that return entities fail with
    `open-in-view=false` (see 2026-11-15, `GET /version/{id}`; this change adds none:
    the new endpoints return DTOs). The shared project-access cache is per browser
    tab: another tab is not told about an invalidation. The `backend-it` job in
    `.github/workflows/ci.yml` still runs with `continue-on-error: true`, so a
    failing `*IT` does not fail the build. *[Superado 2026-11-22: `continue-on-error` was removed from `backend-it`; see the entry "E3 — `scenario` table" and `docs/testing.md`. A failing `*IT` now fails the build.]*
  - **Test counts.** `mvn test`: 1463 executions in 85 classes, 0 failures/errors/
    skipped (1285 cases in the sources). The `*IT` classes were **not** run: the 49
    from the earlier manual run plus the 2 new cases (not run) make 51. Flyway on a
    real PostgreSQL and the `V24` run are unverified here.

- 2026-11-15 — Project member type `EXECUTIVE` (read-only), no version roles for it
  (`update-frontend`, backend; tests in [`testing.md`](testing.md) → *Project member
  type EXECUTIVE*; behaviour in [`backend/README.md`](../backend/README.md) and
  [`domain-model.md`](domain-model.md)). This implements what earlier notes treated
  as a missing read-only role; no earlier entry in this file was found to replace.
  - **Implemented.** `ProjectMemberType.EXECUTIVE` with only `VIEW_PROJECT`: it
    reads everything in the project and writes nothing; it cannot manage members or
    version roles. `myRole` in the project summaries has an `EXECUTIVE` branch after
    `ADMIN` and `EDITOR`. No migration (`member_type` is `VARCHAR(30)`, no `CHECK`).
  - **Decision: an `EXECUTIVE` never holds version roles.** Granting or changing one
    is `400` (after `403`/`404`); turning a member into an `EXECUTIVE` deletes their
    version memberships of that project in the same transaction. *Why:* a version
    role replaces the project role on that version, so an `EDITOR`/`SIMULATOR` role
    would have given a "read-only" member write access. *Cost:* the purge is
    irreversible — going back to `EDITOR` does not restore the roles — and leaves
    only an `INFO` log line, no audit record.
  - **Still not defined.** Seeing only some versions (an `EXECUTIVE` sees all of
    them); whether the purge should warn first or be reversible; an organization-
    level executive. Nothing here decides them.
  - **Test counts.** `mvn test`: 1488 executions in 87 classes, 0 failures/errors/
    skipped (1310 cases in the sources). `ProjectRepositoryPostgreSqlIT` gained one
    case (`summariesReportExecutiveAsMyRoleOnPostgreSql`) that was **not run**, like
    the two `VersionMemberRepositoryPostgreSqlIT` cases (V24 backfill, project
    matrix query count) from the previous entry: 52 `*IT` executions are written,
    49 of them seen in a manual run. The `backend-it` CI job is still
    `continue-on-error`. *[Superado 2026-11-22: no longer; the job fails the build. Failsafe today: 9 classes, 99 executions.]*


- 2026-11-15 (later) — `FLNG_UNIT` edit no longer copies the ship capacity into
  the gas consumption (`update-frontend`, commit `3d19cd7`; tests in
  [`testing.md`](testing.md) → *FLNG unit: ship capacity and gas consumption*).
  - **The bug.** `NodeService.editFLNGUnit` did
    `unit.setGasConsumption(dto.getShipCapacity())`; it now reads
    `dto.getGasConsumption()`. Separately, the node detail
    (`VersionService`, `typeAttributes`) omitted both fields; it now returns
    `shipCapacity` and `gasConsumption`.
  - **Data written before the fix may be wrong.** Any FLNG edited before this
    commit can have `gas_consumption` equal to `ship_capacity` because of the
    copy; nothing in the data says which edits did it, and **no migration repairs
    it** (the right value is not recoverable). A FLNG that never had its gas
    consumption edited also looks like that if both were created equal, so equal
    values are a hint, not proof. **To measure it after the merge** (not run
    yet): count FLNG rows with `ship_capacity = gas_consumption`, per version,
    and compare with the creation payloads if they are kept.
  - **Known debt found in this pass (left as is):**
    - **`TreatmentPlant.contaminantWaste` is not persisted.** The DTO field is
      accepted and passed to the constructor, but the entity does not keep it, so
      the node detail returns `0.0` (`VersionService` has a comment saying so).
      A value typed in the editor is lost on save.
    - **Numeric DTO fields unbox and throw `NullPointerException` on `null`.**
      `FLNGUnitDTO` and other DTOs declare wrapper types (`Integer shipCapacity`,
      `Float gasConsumption`) while the entities hold primitives (`int`, `float`),
      so a body that omits or nulls one throws `NullPointerException` at the
      setter call. Read from the code, **not tested**: the HTTP status it ends in
      was not checked (expected an unhandled `500`, not a `400`).
    - **The node DTOs have no `@Valid` / `@NotNull`.** Only the organization DTOs
      are validated, so nothing rejects a missing or out-of-range value before the
      service. Fixing the two points above properly means adding validation here.
  - **Test counts.** `mvn test`: 1493 executions in 88 classes, 0 failures/errors/
    skipped (1316 cases in the sources); +5 over the previous entry (1488): the
    FLNG tests (+4) and the pipeline-connection storage test (+1).
- 2026-11-19 — Comparison merged with `master`. `master` shipped its own `V24__editor_simulate_permission.sql`, so the comparison migration is **V25** (`V25__scenario_comparisons.sql`); the "V24" in the 2026-11-12/13 entries above means this migration. **A local database that already applied the old V24 (scenario comparisons) will not start with this code** (Flyway sees a different V24): recreate it, or drop the two `scenario_comparison*` tables and the V24 row from `flyway_schema_history` with explicit approval, then let Flyway apply V24 and V25.
  - The comparison follows master's access model: `canSimulate` per scenario comes from `VersionAccessService` (version roles first, then project), and the screens read `/access` instead of checking platform roles. Read-only members (Ejecutivo) can compare; their result is a preview at `/comparisons/sin-guardar`, never saved.

- 2026-11-10 — Node CSV imports may include an `economicProfile` JSON object on each `NODE` row and one separate `SCENARIO` row with `economicScenario` JSON. Profiles are bound to newly created node IDs; scenario fields are validated and saved atomically with the nodes. Existing CSVs remain node-only, and legacy node cost fields are not inferred as economic rules.

- 2026-11-12 — The complete node CSV format, required fields per `nodeKind`, nested JSON and economic-row rules are documented in [`importador-csv-nodos.md`](importador-csv-nodos.md). Keep the guide aligned with `VersionNodeCsvImportService` when the importer contract changes.
- 2026-11-12 — Node CSV imports accept an optional external `id` as a file-local reference key; the backend still generates persisted node IDs. `CONNECTION` rows use `fromNodeId`/`toNodeId` to refer to those keys and are saved after their nodes. Keep connection endpoints confined to nodes in the same import.
- 2026-11-15 — Economic CSV node references in conversions, contracts and assets must use the imported rows' external `id`; resolve them to generated node UUIDs and reject unknown references before persistence. Do not require UUIDs that are unavailable until node creation.

- 2026-11-22 — **Version / Scenario work, E1 + E2** (branch `feature/escenarios-por-version`; seven planned deliveries E1–E7, one at a time). Team decisions: **Versión = base física** (nodes, connections, branches); **Escenario = configuración económica y de simulación** that rests on a version. Several scenarios per version (limit 20, names unique per version ignoring case — an assumption), "Operación" moves to the version, duplicating a scenario is supported, deleting one needs version administration (assumption), saved comparisons must keep opening after a version/scenario is deleted (denormalized names + "eliminado" notice), and the default scenario created by the future V26 is called "Escenario base". Nothing of that exists yet in code: today there is still one economic configuration per version (`version_id UNIQUE`), so scenario and version share an id. *[Nota 2026-11-22: that sentence describes the starting point of E1–E2. The entry covers E1 to E6c; everything it plans exists since E3–E6c, except E7. See the entries below.]*
  - **E1 — a comparison never crosses projects.** `ScenarioComparisonService.owner()` answers the same generic `404` for a version of any other project as for an unknown one, without checking permissions on, or revealing anything about, that other project; without `VIEW_PROJECT` on the URL project the whole request is `403` first. The screen has no project selector and ignores `?escenarios=` entries of other projects. This supersedes the 2026-11-12 "scenarios from several projects" rule. **Existing saved comparisons that crossed projects can no longer be opened**: `docs/sql/cross-project-comparisons.sql` measures them (read-only) and deletes them in a dry run that ends in `ROLLBACK`; run it with a backup, and only switch to `COMMIT` after review. It is not a Flyway migration and was never run against real data. `ScenarioComparisonCalculator.displayNames` still adds the project name when scenarios come from several projects; it is now unreachable for new runs and harmless.
  - **E3 — `scenario` table, expand only (V26).** Adds `scenario` and a nullable `scenario_id` on `economic_configuration`, `economic_draft`, `scenario_draft`, `economic_evaluation`, `economic_job` and `scenario_comparison_item`, and creates **"Escenario base" for every version** (active or not, with or without economics; its `active` follows the version). Backfill is `UPDATE … WHERE scenario_id IS NULL` per table followed by a `DO $$` control that fails the whole migration if any version has no default or any row is left unlinked; every statement is repeatable (`IF NOT EXISTS`, `WHERE NOT EXISTS`), so re-running the file changes nothing. **Dual write, no read change:** `ScenarioDefaults.forVersion` (get-or-create under the version's write lock; the partial unique index on the default stops a race) feeds `scenario_id` in `EconomicService` (save, draft, evaluate), `ScenarioConfigurationService.save` (scenario draft), `EconomicJobService` (submit, retry, complete — a completed evaluation copies its job's scenario) and `ScenarioComparisonService.save` (items). Reads, endpoints and `findByVersionId` are untouched. **Assumptions to revisit:** name uniqueness is among active scenarios; `lower()` does not fold accents; the 20-per-version limit lives in `ScenarioLimits` (property `enerscope.scenarios.max-per-version`, env `SCENARIOS_MAX_PER_VERSION`) and nothing uses it until scenarios can be created (E4). The `UNIQUE (version_id)` of `economic_configuration`, `economic_draft` and `scenario_draft` are **kept** until **V27 at the start of E4**, the first change that can create a second scenario in a version. `scenario.version_id` is `ON DELETE CASCADE` like its siblings (versions are normally deactivated, not deleted). `ScenarioMigrationIT` needs a disposable PostgreSQL (`ECONOMIC_TEST_DATABASE_URL`, database name containing `enerscope_economic_test`); `mvn test` uses H2 with Hibernate-built schema and Flyway disabled, so it never runs V26.
  - **E4 is split: E4a (reads by scenario, no new behavior) and E4b (scenario API).** Team decisions for E4b, recorded now: deleting the default scenario is allowed while another remains (the oldest becomes the default; the old mark is removed before the new one is set, in one transaction, because of the partial unique index) and is `409` for the last one; creating an empty scenario is allowed; a version `SIMULATOR` neither creates nor renames; duplicate name and the 20-per-version limit answer `409`; error order is `403` (project) → `404` → `403` (version capability) → `400` → `409`.
  - **By design: editing a node makes every scenario of its version outdated.** A simulation freezes the economic configuration **and** the version's physical nodes and connections, and `ScenarioStatusService.isUpToDate` compares both with the current ones. Nodes belong to the version (the "Operación" values included), so any node or connection edit makes **all** the scenarios of that version `OUTDATED`, while editing the economic configuration of one scenario only outdates that one. The status the API already returns (`OUTDATED` per scenario) is what the interface must use to explain it in E5 ("el nodo cambió; volvé a simular").
  - **E6c — deleting a version that has results is refused (409).** `VersionService.deleteVersion` keeps its order — `403` (manage the version, and each descendant), `404`, and now `409` — and, after the permission checks, looks at the **whole subtree it would delete**: if any version in it has an `economic_job`, an `economic_evaluation` or a `scenario_comparison_item` (active or not; `existsByVersionIdIn` on each repository), it throws `VersionHasResultsException` (`GlobalExceptionHandler` → `409`, "La versión tiene simulaciones o comparaciones guardadas y no se puede eliminar.") before anything is deleted, so the `economic_job` / `scenario_comparison_item` foreign keys (no cascade) never raise and no evaluation is lost silently to the version cascade. Rule of thumb: **a version whose results exist cannot be deleted**; one with no jobs, evaluations or comparison items (also with several empty scenarios) is deleted as before, physically, with its scenarios. Descendants count: one simulated child blocks deleting its parent, while an empty sibling can still be deleted alone. A version that is only referenced by a saved comparison item (its own evaluation/job rows absent) is blocked too. Frontend: `api/errors.ts` translates the message; `DeleteVersionDialog` already shows any error from the delete inside the modal, so the screen does not break and the version stays in the list. **Pending product decision: logical deletion of versions** (deactivate instead of delete, keeping results and comparisons readable, possibly restorable) — not done; and E7 is not started.
  - **E6b — every active version always has its "Escenario base".** `VersionService.saveVersion` now calls `ScenarioDefaults.forVersion(saved)` in the same transaction that creates the version, so a **root version**, a **branch** (`ProjectService.saveVersion` → `VersionService.saveVersion`) and a **detached version** (`saveOrphanVersion`) each get exactly one active default scenario, "Escenario base", empty. This closes the E6 gap (versions created after V26 had no scenario until their first economic write and did not appear in the comparison picker). **A branch does not inherit its parent's scenarios or economics, and it never did:** branching has always copied only the physical nodes and connections (`cloneNodeForBranch`, connections remapped) and the version roles (`copyVersionRoles`); no code copies an economic configuration, draft or evaluation. So the branch is born with its own empty base scenario and the parent's scenarios, configurations and results are untouched (`VersionDefaultScenarioTest.branchingCreatesItsOwnEmptyBaseScenarioAndInheritsNothingFromTheParent`, also on PostgreSQL). To start a branch from the parent's economics, duplicate the parent's scenario by hand (duplicating is within one version, so the economic rules would have to be re-entered or exported). `ScenarioDefaults.forVersion` stays get-or-create for the old version-level writes. `Scenario.version` is mapped `@OnDelete(CASCADE)`, matching V26's foreign key, because a version row is deleted physically today (see the correction in the E6 entry) and H2's Hibernate-built schema had no cascade.
  - **E6 — comparison by scenario; V28.** What is compared is now a **scenario**: items are `{scenarioId}` (`{versionId}` is **deprecated**, kept so old clients work, and means that version's default scenario; `ComparisonRequestDTO.Item.ofVersion`). `ScenarioComparisonService` was rewritten around scenarios: the latest simulation is looked up **by scenario**, `ScenarioStatusService.isUpToDate(version, scenario, snapshot)` checks it against that scenario's configuration and its version's nodes, and `GET /comparisons/scenarios` lists **every scenario of every active version** grouped by version, each with its **own** status (`standingOf` logic), `scenarioId`, `scenarioName`, `defaultScenario`, readiness per scenario (`ScenarioConfigurationService.readinessOf`). `ComparisonResultDTO.Scenario`, `ScenarioMetrics` and `ScenarioSource` carry `scenarioId`, `scenarioName` and `deleted`; `SavedComparisonDTO.Item` is `(scenarioId, versionId, evaluationId, scenarioName, versionName, deleted)`; `ComparisonSummaryDTO` has `hasDeletedScenarios`.
    - **Order of answers**: `403` for the whole request without `VIEW_PROJECT` on the URL project (nothing is looked up) → generic `404` "Scenario not found" (unknown, deleted, inactive version, other project) → `400` (two to eight scenarios, none twice, thresholds and name, every scenario simulated and up to date). One deviation, deliberate: **more than eight items is rejected before anything is looked up** (so a huge request cannot cost a lookup per item); a single unknown scenario is a `404`, not the "too few" `400`.
    - **Who may save — checked against the code, and it differs from the brief**: saving needs `EDIT_PROJECT`. The **Ejecutivo** (VIEW only) previews; the **Simulador** is a project editor with a version SIMULATOR role, holds `EDIT_PROJECT`, and **can save** (`ScenarioComparisonHttpTest.everyRolePreviewsButOnlyThoseWhoCanEditTheProjectSave`). Not changed; if the team wants Simulador preview-only, the save check must also ask the version capability.
    - **Persistence (V28, expand only)**: `scenario_comparison_item` gains `version_name` and `scenario_name`, set when the comparison is saved (the item constructor records the version name; `assignScenario` records the scenario name) and backfilled for existing items with the current names (repeatable; it fails the migration if any item is left without a name; tested in `ScenarioMigrationIT` on PostgreSQL). `get()` reads **each item through its own evaluation** (`EconomicService.evaluationById`) with no requirement that the scenario or the version be active, and flags `deleted` when either is inactive. Deleting a **scenario** is a deactivation, so the foreign keys never break and no evaluation or comparison row is lost; the item keeps the names it was saved with. **Correction found in E6b: deleting a *version* (`DELETE /version/{id}`, `VersionService.deleteVersion` → `deleteAllById`) is a PHYSICAL delete, not a deactivation.** The version's scenarios go with it (V26 `ON DELETE CASCADE`), and so do its configurations, drafts and evaluations (V11/V13 cascades); but `economic_job.version_id` and `scenario_comparison_item.version_id` have **no** cascade, so deleting a version that has simulation jobs or appears in a saved comparison fails with a foreign-key error. **Closed in E6c (see its entry): the delete is now refused with `409` when the version (or any version below it) has jobs, evaluations or saved comparison items, so the foreign key never fires and a saved comparison can no longer lose a version.** **Pending product decision: making the deletion of versions *logical* (deactivating them, so their results and comparisons stay readable and a version could even be restored) instead of refusing it.** It is not done; today a version with results simply cannot be deleted, and one without any is deleted for good, with its scenarios.
    - **Display names** (backend findings and the screen, kept in step by `scenarioNames`): the scenario name when distinct among the compared scenarios, otherwise "versión · escenario", the version name for results saved before scenarios existed, `#position` when two evaluations of one scenario are compared; a deleted one carries "(eliminado)" on screen.
    - **Frontend**: the picker lists scenarios **grouped by version** (search matches scenario or version name); `ScenarioTile`/`SelectionPanel` show the scenario with its version; `?escenarios=` carries scenario ids — an id in the old `project:version` format becomes that version's default scenario and an unknown one is dropped, with a notice (`resolveSelection`, `selectionNotice`); a saved comparison with deleted items opens with a notice and "(eliminado)" on each, and "Modificar la selección" leaves deleted scenarios out. The "Completar configuración" link points at that scenario's configuration.
    - **Not done / open**: versions created after V26 have no default scenario until their first economic write, so they appear in the picker only once they have a scenario; E7 (contract) is not started. *[Superado por E6b (entry below): since E6b every active version has its "Escenario base" from creation. E7 is still not started.]*
  - **E5 — the frontend of the scenario flow.** Version → scenarios of that version → one scenario. New: `api/scenarios.ts` (every `/projects/{p}/scenarios/{s}/...` call), `types/scenario.ts`, `utils/scenarioRules.ts` (permissions from `/access`, name validation, status in words, blocked-action reasons), `utils/scenarioRoutes.ts` (paths and the legacy-route parser), `pages/VersionScenariosPage.tsx` (one page, `mode` "configuration" or "simulation"), `pages/LegacyEconomicsRedirect.tsx`, `components/scenarios/ScenarioDialogs.tsx`. `ScenariosPage` now only lists versions; `ScenarioConfigurationPage`, `EconomicsPage`, `EconomicJobs`, `ProbabilisticResults` and `SimulationDialog` work by scenario. `api/scenarioConfiguration.ts` (the version-level screen API) was removed: nothing used it any more. Routes: `/projects/:p/versions/:v/scenarios`, `.../simulations`, `.../scenarios/:s/configuration`, `.../scenarios/:s/history|results/:evaluationId?`; `/versions/:v/economics/*` redirects to the default scenario (so the comparison tile's "complete configuration" link, which still points there, keeps working — comparisons are E6). The sidebar entries keep pointing at `/scenario-configurations` and `/simulations` (version lists), so they show only the selected project; the route patterns in `utils/workspaceRoutes.ts` were widened and tested.
    - **Backend change made here (the API did not return what the screen needs):** the only per-scenario status was the comparison's, for the default scenario only, so `ScenarioDTO` gained `status` and `latestEvaluatedAt` (`ScenarioStatusService.standingOf`, tested). It is additive; nothing else in the backend changed.
    - **"Desactualizado" is shown as "La base cambió: revisá este escenario."** The API says *outdated* but not *why* (its own configuration or the version's nodes), so the notice explains both causes ("cambió la configuración de este escenario o los nodos de su versión"). If the reason must be exact, add a field in a later delivery.
    - **Operación**: the tab is gone from the scenario; the screen says node values belong to the version and links to `/editor?versionId=…`. Requests always send the nodes' *current* values (a recovered draft's old copy is not resent), so a legacy draft can be saved after discarding or after its economic part is completed; `draftOperationsIgnored` shows "Este borrador traía cambios de operación; editalos en el nodo." with *Descartar borrador*.
    - **Permissions** are `scenarioPermissions(access, versionId)`: edit = `EDIT_PROJECT` + version `canEdit`; delete = `EDIT_PROJECT` + version `canManage`; simulate = `EDIT_PROJECT` + version `canSimulate`; no access data means nothing is allowed. The server repeats every rule; a disabled button shows its reason as a tooltip (`title`) and, for creation, as a visible note.
    - **Not done**: the Playwright scripts under `frontend/tests/*-browser.mjs` still mock the old version-level endpoints and were neither run nor updated; the browser pass over the new screens is pending. Duplicating asks a name but, like the backend, needs the vertical rights of the rules it copies, so a one-vertical Editor may get the server's `403` message.
  - **E4b — the scenario API; "Operación" leaves the scenario.** New: `ScenarioController` (`/projects/{p}/versions/{v}/scenarios`, `/projects/{p}/scenarios/{s}`: list, create empty, read, rename, duplicate, delete) and `ScenarioEconomicsController` (`/scenarios/{s}/configuration`, `.../configuration/draft`, `.../simulations`, `.../evaluations`, rounds), over `ScenarioService`, `ScenarioEconomicsService` and `ScenarioAccess` (see `backend/README.md#scenario-api`). The services that served the old `/versions/{v}/...` routes now have scenario-addressed cores (`EconomicService.saveIn`/`configuration(Scenario)`/`evaluationsOf`, `EconomicJobService.submitIn`/`retryIn`/`jobsOf`, `ScenarioConfigurationService.saveIn`/`discardIn`/`viewOf`) and the old versions of the methods authorize, resolve the default scenario and call them — **a rule lives in one place**.
    - **Answer order**: `403` project permission → `404` generic "Scenario not found" (unknown, deleted, inactive version, other project) → `403` capability on the version → `400` (name, body) → `409` (repeated name, 20-per-version limit, deletion refused, stale token). Create/duplicate/rename/save: `EDIT_PROJECT` + `assertCanEditVersion`; delete: `EDIT_PROJECT` + `assertCanManageVersion` (version administrator, project administrator, platform administrator); simulate: `EDIT_PROJECT` + `assertCanSimulateVersion`; read: `VIEW_PROJECT` (Ejecutivo included). The limit and the name are checked under `economics.lock(version)`; the partial unique indexes are the last net. **Assumptions to confirm**: only the version-level rule decides who may rename/duplicate (a Simulador may not); duplicating needs the same vertical rights as saving the rules it copies (`ChangeScope.assertCanSave(version, null, null, config)`), so a one-vertical Editor cannot duplicate a scenario whose rules touch other verticals; the copy gets the name the person typed, nothing is generated.
    - **Delete** is logical. Refused with `409` for the last active scenario and while a job is `QUEUED`/`RUNNING`. Deleting the default clears its mark, deactivates it, and then marks the **oldest remaining** one (`createdAt`, then id) — two flushes in one transaction, because the partial unique index only allows one active default. Evaluations, jobs, drafts, configuration and comparison items stay in their tables, still pointing at the deleted scenario. **Saved comparisons keep opening**: `ScenarioComparisonService.get` now reads each item through the item's own scenario (not the version's current default), so deleting a scenario — or deleting the default and promoting another — does not hide what the comparison was made with. Comparisons of a deleted *version*, the stored names and the "eliminado" notice are still E6.
    - **"Operación" is the version's.** `ScenarioConfigurationService.save` no longer prepares, clones or replaces nodes or connections, no longer remaps node ids and no longer reports a node-list mismatch. A request whose `operations` would change node values (compared with `ScenarioChangeScope.changedNodes`) is a **`400`** "Los valores de operación de los nodos (…) se editan en cada nodo de la versión, no en el escenario" — refused, never silently dropped. A *stale* request is a `409` first (its node values may simply be the screen's old copy), so the order inside `saveIn` is vertical scope `403` → shape `400` → stale token `409` → node values `400`. `ScenarioChangeScope.assertCanSave` keeps its `supplied` parameter (the unit tests of the scope still exercise it) but scenario saves pass `null`: only references from the economic rules count. **Existing drafts that carried `operations`** stay stored; `ScenarioConfigurationDTO.draftOperationsIgnored` is `true` when a stored draft's node values differ from the version's nodes, so E5 can say "este borrador traía cambios de operación; editalos en el nodo". **Until E5, the current screen's "Operación" tab cannot save value changes** (the economic part saves normally); recovered drafts that carry changed values must be discarded.
    - **Editing a node makes every scenario of its version outdated, by design** (see above); `ScenarioReferenceService.remap` rewrites the references of **all** the version's scenarios when a node is cloned (`ScenarioLifecycleTest.editingANodeRemapsTheConfigurationOfEveryScenarioOfTheVersion`, also on PostgreSQL).
    - **Readiness** (`GET /projects/{p}/versions/simulation-readiness`, the default scenario of each active version) now reads the default scenarios, the pending drafts (scenario and legacy) and the stored configurations in **three batch queries** instead of three per version; validating and freezing each configuration is still per version (it needs the nodes). No service reads by `findByVersionId…` any more; those repository methods remain only for tests and E7.
    - **Entities**: `EconomicConfigurationEntity`, `EconomicDraftEntity` and `ScenarioDraft` declared `version_id` as `@OneToOne … unique = true`, which H2 (Hibernate-built schema) still enforced although V27 dropped it on PostgreSQL; they are now `@ManyToOne` with `scenario_id` unique, matching V27. `createVersion` was not touched and still creates only a version.
    - **Not done / next**: no WebMvc slice test for the new controllers (`ScenarioApiHttpTest` exercises the real binding, security and persistence, 78 executions); the interface (E5) and per-scenario comparison (E6) still use the default scenario.
  - **E4a — reads go by `scenario_id`; V27.** `V27__scenario_unique_per_scenario.sql` drops the inline `UNIQUE (version_id)` of `economic_configuration`, `economic_draft` and `scenario_draft` (found by their columns, not by name) and adds `UNIQUE (scenario_id)` indexes, plus a plain index on `version_id` per table. Nothing is deleted. All reads of configurations, drafts, scenario drafts, evaluations and jobs now use `findByScenarioId…`; the services keep their `versionId` signatures and resolve the default scenario inside: `ScenarioDefaults.existing` for reads (never creates; a version with no scenario has nothing stored), `forVersion` for writes. `ScenarioReferenceService.remap` now rewrites the configuration of **every** scenario of the version (`findAllByVersionId`), so a cloned node keeps being referenced by all of them. The `findByVersionId…` repository methods stay only for tests and the final clean-up (they are only valid while a version has one scenario); **do not call them from services**. Nothing in the application can create a second scenario yet. Test-support: rows persisted straight through the `EntityManager` must carry the default scenario (`ScenarioFixtures.defaultScenario`, `EconomicExample.scenarioDefaults()` for mocked services).
  - **E3b — fixed: editing a node no longer erases its `startupDate`.** Every `NodeService.edit*` now goes through `keepOptionalBaseValues`: a DTO without `startupDate` (or `maintenanceDuration`) **keeps the stored value**, a present one updates it, a negative duration is refused (`IllegalArgumentException`, 400). **Consequence: a start-up date cannot be cleared by sending `null`.** If clearing is ever needed, an explicit way is proposed rather than implemented: a separate flag in the node DTO (e.g. `clearStartupDate: true`) honoured only by the editor endpoint, so that "field absent" and "clear it" stay different things. `saveX` (create) now also applies `maintenanceDuration`, which the node constructors never took. `NodeDetailDTO` returns `startupDate` and `maintenanceDuration`; the edit form (`NodeFormPanel`, `baseValuesFromDetail`, `buildNodePayload`) round-trips them and now edits **Puesta en marcha** (a day; the stored instant is only replaced when another day is picked), **Duración del mantenimiento (horas)** and **Pérdidas (%)** — the three fields the "Operación" tab had and the map editor lacked, which E4/E5 need before "Operación" moves to the version. `wastePercentage` is still not null-safe on the backend (`Float` unboxed); the editor always sends it. CI: `continue-on-error` was removed from `backend-it`, which now covers V26.
  - **E2 — vocabulary only.** Glossary in `README.md` and `docs/domain-model.md`; the configuration list now says "Versión (base física)" and its subtitle explains version vs scenario, and the editor shows which version it belongs to. No behavior changed. Do not make the UI promise several scenarios per version until E4/E5 ship.
- 2026-11-22 — **Documentation audit after "escenarios por versión" (resolved items).** Docs brought in line with the code: `domain-model.md` (the scenario entity exists; configuration, draft and jobs belong to a scenario), `backend/README.md` (scenario fields and states, `draftOperationsIgnored`, `mvn -B verify`, V1–V28, `docker compose down -v` warning), `frontend/README.md`, `docs/testing.md` (current counts: Surefire 105 classes / 1797 executions, failsafe 9 / 99, frontend 268 in 34 files, verified from the reports and `npm test` of that day), `scenario-comparison.md`, `architecture.md`, `economic-module/*` and the `ScenarioLimits` javadoc. **Resolved:** `backend-it` no longer has `continue-on-error` (earlier entries that say otherwise are marked as superseded); every version has its "Escenario base" from creation (E6b supersedes the "Not done" of E6). No code behavior changed. Open items are in *Deuda de escenarios* (Pending).
- 2026-11-22 — **CSV importer: a NODE `identity` already in the version, or repeated in the file, is rejected before anything is written.** `addNodeToVersion` removes the snapshot row with the same `identityId` and adds a new one under a new id, which left the scenarios' economic references dangling without any warning. `VersionNodeCsvImportService` now fails the batch (`400`, `Invalid CSV record N (NODE): identity <uuid> already exists in this version` / `... is repeated in the file`) during row validation, so the import stays atomic; it reads the version's identities once (`VersionService.nodeIdentities`) and only when some row carries one. Nothing else in the importer changed; the CONNECTION `identity` column is not checked. Tests: `VersionNodeCsvImportServiceTest` (+5), `VersionNodeCsvImportIdentityTest` (H2) and `VersionNodeCsvImportIdentityPostgreSqlIT`. The same change found that `ScenarioReferenceService.remap` did not rewrite `scenario_draft` / `economic_draft` (resolved the same day, next entry).
- 2026-11-22 — **Resolved: `ScenarioReferenceService.remap` now rewrites the drafts too.** When an edit clones an inherited node, `remap` already rewrote the version's connections and the configuration of every scenario; a pending `scenario_draft` or legacy `economic_draft` that referenced the node kept the old id (found with two `@Disabled` tests, now enabled and passing). It now also rewrites, for **every scenario of the version**, both kinds of draft (`ScenarioDraftRepository.findAllByVersionId`, `EconomicDraftRepository.findAllByVersionId`, new), through the same `ScenarioConfigurationService.remapReferences` (keys `nodeId` and `deliveryNodeId`, so no logic is duplicated). A draft is only written when the rewrite changes something: blank text, `{}` and drafts that do not reference the node keep their exact text (and their `revision`, so the scenario token does not move because of them). The configuration path is unchanged. **Known limit, harmless:** the legacy `operations` map of a `scenario_draft` is keyed by node id and is not rewritten; it is already ignored on read (`draftOperationsIgnored`) and `ScenarioChangeScope.changedNodes` only looks up the current nodes, so a stale key matches nothing. Tests: `ScenarioReferenceServiceTest` (4, was 2) and `VersionNodeCsvImportIdentityTest` (7), also on PostgreSQL through `VersionNodeCsvImportIdentityPostgreSqlIT`. Counts: Surefire 106 classes / 1811 executions, failsafe 10 / 106, 0 skipped.
- 2026-11-22 — **Frontend: node CSV import into an existing version.** *Versionado* has an **Importar CSV** button per version row (only where `/access` says `canEdit` for that version; deny by default) that opens `ImportVersionCsvModal` (pick file → client analysis with line numbers → permission blockers by vertical / connections / economics → confirmation of the warnings → import with cancel → result with *Ver en el editor* and *Ver escenarios*). It only imports into a version that **already exists**; the importer **adds** nodes (never updates) and a SCENARIO row replaces the «Escenario base» configuration. Backend errors are translated by regex in `api/errors.ts` (`translateCsvImportMessage` / `describeCsvImportError`, including the two identity messages: exists in the version / repeated in the file); unknown ones keep the original as detail. A cancel, a lost connection or a `5xx` is reported as **uncertain**, not as "nothing imported". The templates have no `identity` column. *[Verified later the same day: both example files import cleanly through the real importer, see `VersionNodeCsvImportTemplatesTest`; copies in `backend/src/test/resources/csv-templates/`.]* Open: no "update by key" mode and no dry-run on the backend yet (see the evaluation of 2026-11-22), so the screen cannot show every row error at once nor preview what the server will accept.
- 2026-11-22 — **Fixed: deleting a version could end in a 500 (foreign keys without `ON DELETE CASCADE`).** `VersionService.deleteVersion` is a physical delete; `version_member` (V23) and `scenario_draft` (V19/V26) reference `version` with no cascade, so deleting a version that had members (every version created from a parent gets its creator as ADMIN member) or a scenario draft failed with `DataIntegrityViolationException` (`version_member_version_id_fkey`). It now deletes, for the whole subtree and after the 403 → 404 → 409 checks, the members (roles and permissions by JPA cascade), the scenario drafts, the legacy economic drafts and the stored economic configurations before the versions; the 409 for jobs, evaluations or saved comparisons is unchanged and a refusal touches nothing. Foreign keys to `version` and `scenario`, checked on a freshly migrated PostgreSQL 16 (port 55432): **CASCADE** — `scenario`, `economic_configuration`, `economic_draft`, `economic_evaluation`, `final_result`, `result` and `version_conflict` (merged/conflicting; `source_version_id` is SET NULL); **no cascade** — `version_member` and `scenario_draft` (fixed here), `economic_job` and `scenario_comparison_item` (guarded by the 409), `node_change`, `connection_change`, `versionxnode`, `versionxconnection` (owned by the `Version` entity, removed by Hibernate) and `version.parent_version_id` (children deleted first); every FK to `scenario` (`economic_configuration`, `economic_draft`, `economic_evaluation`, `economic_job`, `scenario_comparison_item`, `scenario_draft`) is also without cascade, which is fine because their rows go in the same statement or are refused first. The H2 schema Hibernate generates has **no cascade at all**, which is why `economic_configuration` is deleted explicitly too. No other table that a version delete can reach lacks a cascade or an explicit delete. **Alternative not done:** one migration adding `ON DELETE CASCADE` to `version_member`, `version_member_role`, `version_member_role_permission` and `scenario_draft`, so the database enforces it for any future caller; it was not done on purpose (explicit deletes were asked for). **Known, not changed:** `base_node` / `node_connection` rows created by a deleted version stay in the database (versions share nodes through snapshots; no reference counting exists), so a version delete does not remove its nodes. Tests: `VersionDeletionTest` +3 (also run on PostgreSQL by `VersionDeletionPostgreSqlIT`), `VersionServiceTest` +2; `mvn -B verify` on port 55432: Surefire 107 classes / 1818, failsafe 11 / 111, 0 failures/errors/skips.
- 2026-11-22 — **Frontend: the node CSV import now checks `type` (role / vertical / nodeType) per NODE row before sending.** `analyzeNodesCsv` compares each row's `type` JSON with `NODE_TYPE_RULES` (copied by hand from `NodeTypeEnum`; `type.nodeType` keeps the enum spelling `PIPELINE_CONECTION` / `GROUND_LIQUEFACTION_PLANT` / `LNG_CAMER`), reports every problem with its line and the expected value, lists the first 50 and counts the rest (`hiddenProblemCount`), and an unreadable `type` is an error too. The backend's `Node role/vertical does not match its type` messages are translated as well. If `NodeTypeEnum` changes, update `NODE_TYPE_RULES` and the matrix in `versionCsvImport.test.mjs`. **Backend inconsistency found here, resolved the same day (see the next bullet): `INDUSTRIAL_CONSUMPTION`.** `NodeTypeEnum` says vertical `INTERNAL_CONSUMPTION`; the importer's `NodeKind.INDUSTRIAL_CONSUMPTION` pre-check requires `EXPORT` (`validateNestedJson`), and `addNodeToVersion` → `alignDeclaredVertical` then enforces `NodeTypeEnum`. No `type.vertical` passes both, so such a node cannot be imported today (the existing unit test only passes because it does not run the real save). The client follows `NodeTypeEnum`; `NODE_KIND_VERTICAL` (used for the vertical-edit permission) still says `EXPORT` for it while the server checks `INTERNAL_CONSUMPTION`. Fix on the backend (align `NodeKind` with the enum), then align `NODE_KIND_VERTICAL`.
- 2026-11-22 — **Resolved: the node CSV importer can import `INDUSTRIAL_CONSUMPTION`.** The importer's `NodeKind` listed its own vertical per kind and said `EXPORT` for `INDUSTRIAL_CONSUMPTION`, while the save (`VersionService.addNodeToVersion` → `alignDeclaredVertical`) enforces `NodeTypeEnum`, which says `INTERNAL_CONSUMPTION` (the correct one, confirmed with the team); no `type.vertical` passed both. `NodeKind` no longer lists verticals: `expectedVertical` is `expectedNodeType.vertical()`, so the pre-check and the save use one source. Checked the 12 kinds one by one: the other 11 verticals already matched the enum (unchanged values), every `expectedNodeType` matches, and the importer has no role table (it only checks that `type.role` is a valid `StructuralRoleEnum`; the role/type coherence is `checkedRole` on save), so no role was misaligned. Frontend: `NODE_KIND_VERTICAL.INDUSTRIAL_CONSUMPTION` is now `INTERNAL_CONSUMPTION`, so the import asks for edit rights on *Consumo interno* for that kind, which is what the server checks (`assertCanEditNodeVertical(nodeType.vertical())`). **Why no test caught it:** `VersionNodeCsvImportServiceTest` mocks `VersionService`, so the save rule never ran, and its helpers had copied the importer's `EXPORT`. `VersionNodeCsvImportAllKindsTest` (+ `…PostgreSqlIT`) imports one node of each kind through the real importer and save with `type` built from `NodeTypeEnum`; with the old value put back it fails on the `INDUSTRIAL_CONSUMPTION` row. If a node type is added, add it to that test's list (a case fails otherwise).
- 2026-11-22 — **Local demo seed: `docs/examples/seed-local-demo.mjs` replaces `seed-comparison-demo.mjs`.** Same approach (public API, never a Flyway migration or a startup runner: a repeatable migration would run in QA and production, and a Spring `seed` profile would ship in the production jar and need fabricated sessions for `AuthUtil.requireSession()`). Now idempotent (look up by name/mail, create only what is missing; verified: second run `0 cambio(s)`, same row count in all 52 tables), double guard (loopback `http://` host **and** `ENERSCOPE_SEED_LOCAL=yes`), both passwords mandatory from the environment with no default and never printed, demo data marked by `Demo - ` and `@enerscope.test`, and `--cleanup --dry-run|--yes` that selects only by those markers. Facts it relies on, worth knowing: (1) a version role needs an active project membership, so "version admin outside the project" is modelled as project EDITOR + branch ADMIN; (2) creating a branch gives it **its own copy** of every node (same identity, new id), so "was this node edited in the branch" must be read from its values, not from the id; (3) `GET /version/{v}/node/{n}` returns the type-specific values under `attributes`; (4) cleanup cannot delete a simulated version (`409`, by design) and the app's deletes are mostly soft, so cleaned rows stay inactive; a reseed reactivates the demo users and organization and creates new projects. The full 12-type network passes `simulation-readiness` and simulates with the backend's economic fixture on the two wells. Details: [demo-data.md](demo-data.md).
- 2026-11-23 — **Frontend: the sidebar is a dark-green rail.** The one exception to "brand green is an accent, never a surface". New tokens in `index.css`, declared in `@theme` and restated unchanged in the dark block: `sidebar #114636`, `sidebar-hover #245546` (white at 8%), `sidebar-text #FFFFFF`, `sidebar-muted #DBE3E1` (white at 85%, section titles), `sidebar-icon-muted #A0B5AF` (white at 60%, locked icon and padlock), `sidebar-line #356254` (white at 15%, decorative borders), `sidebar-active #D6F5C3`, `sidebar-active-text #1B5E20`, `sidebar-focus #FFFFFF`. Measured WCAG ratios: text 10.75:1 on the rail and 8.53:1 on the hover, titles 8.24:1, current row 6.64:1 on its pill, locked icons 4.98:1, focus ring 10.75:1 / 8.53:1, pill against the rail 9.07:1; locked rows keep the full white label (M23). The side marker of the current row is gone (the pill marks it), and the pill is only ever on that one row: a module holding the current row gets `sidebar-hover` with semi-bold white (8.53:1) instead; a module collapsed to a single row (M22) is itself the leaf and keeps the pill. `nav-*` is untouched — the top bar, the user menu and the project switcher still use it. **The logo moves into the rail only when the sidebar is fixed** (≥ `80rem` and pinned at the time; since the second 2026-11-23 entry, ≥ `80rem` always): the rail then runs the full height (`top-0`, above the top bar) with the logo centred in a 64px cell (the top bar's height at lg+, so both share a vertical centre and a bottom line; the logo is `size="md"`, 44px tall and ~85px wide from the 640×332 art, 10px of air above and below), and the top bar's left cell stays as an empty 240px spacer. As an overlay (`64rem`–`80rem`, or unpinned) or a drawer (below `64rem`) the rail is not always on screen, so the logo stays in the top bar there. **Logo cut:** on `#114636` the plain white cut's dark swoosh and node measure 1.6–1.9:1, so `logo-mark-sidebar.png` / `logo-full-sidebar.png` (`<Logo tone="sidebar">`) were derived from the `-inverse` files: every pixel darker than the luminance at 4.2:1 had its relative luminance remapped linearly onto [3.2:1, 4.2:1] by scaling its linear RGB (same hue, shape and alpha; the swoosh keeps its two greens in order); the white and the bright greens are untouched. The originals are unchanged. Tests: `tests/sidebarTheme.test.mjs` (21 cases: tokens in both themes, the pairs above, and every opaque logo pixel ≥ 3:1).
- 2026-11-23 — **Frontend: the sidebar is always fixed on wide screens; the pin and the desktop overlay are gone.** Two modes only, decided by the pure `hooks/sidebarMode.ts` from one media query, `FIXED_QUERY = (min-width: 80rem)`: **fixed** at 1280px and wider (always visible, pushes the content, logo inside the rail, the top bar's left cell an empty 240px spacer, no hamburger, `Ctrl`/`Cmd`+`B` does nothing) and **drawer** below (hamburger *Abrir/Cerrar menú* and `Ctrl`/`Cmd`+`B`, scrim, `Tab` trap, `inert` while closed, closed by `Escape`, a press outside, any navigation and crossing `80rem`, focus returned to the hamburger; the logo is back in the top bar). Removed: the pin button, `isPinned`/`canPin`/`togglePin`, the 64rem desktop query, the overlay with its auto-open on `/app`, the left-edge hover with its 150/300 ms timers, and `origin`. Between 1024 and 1279px the top bar is 64px, so the drawer and the scrim now start at `lg:top-16` instead of covering 8px of it. **Why `80rem` and not `64rem` (option B over A):** a permanent 240px column at 1024px leaves 736px of usable content; the Projects and Users tables (`min-w-[56rem]`, 896px) would need a horizontal scroll up to a 1184px window, and the Comparisons catalogue (`lg:grid-cols-[1fr_22rem]`) would shrink to ~360px, because Tailwind's `lg:` layouts key on the window, not on the space left by the sidebar. At 1280px the content keeps the 992px it already had with the default pinned sidebar. **`sidebarPinned` is retired**: removed once per load by `forgetRetiredPreference` (guarded; the call can go once old builds are gone), never to be reused with another shape. Tests: `tests/sidebarMode.test.mjs` (5: the two modes, the layout of each, the key removal surviving a throwing or missing storage, and that the provider asks only `FIXED_QUERY`); `sidebarPin-browser.mjs` was rewritten as `sidebarLayout-browser.mjs` (**not run**, like every `*-browser.mjs`) and the other four scripts no longer seed `sidebarPinned`.
- 2026-11-23 — **Frontend: the sidebar logo sits 6px below its cell's centre.** At ≥ `80rem` the 44px mark, centred in the 64px rail cell, read high: closer to the top edge than to the first section title. Measured first: `logo-mark-sidebar.png` (640×332) has no transparent margin — the pixels with alpha > 0 span the full canvas (0px top, bottom, left and right; even at alpha > 128 it is 4/3/3/4px, about 0.5px at 44px tall), so there was no optical offset to correct and the asset is untouched. The `Link` around the logo gets `translate-y-1.5` (6px), leaving 16px above and 4px below inside the cell, within the 8px limit set for it. The cell stays `h-16`, the logo `h-11`, horizontal centring, the link's name and the focus order are unchanged (a transform does not move layout), and the focus ring moves with the logo. The top-bar logo below `80rem` is not affected. Not covered by an automated test: no test measured the logo's position before, and the `*-browser.mjs` scripts are not run; M32 in `testing.md` describes what to check.
- 2026-11-23 — **Frontend: UI standardisation, batches 1 and 2 (colour from tokens, one page-title size).** Branch `feature/estandarizar-ui`; a static audit of the whole front end preceded it. Decisions taken with it: **D1** the typeface stays the system one (no family is declared or loaded); **D2** every page title is `text-2xl font-semibold text-ink-800`, Inicio and Comparaciones included (sign-in and the editor keep their own; "Paso 1 de 2" / "Paso 2 de 2" in Comparaciones stay); **D3** the small uppercase labels of table headers and the sidebar stay; **D4** `PaddedMain` keeps `max-w-7xl`. What changed, classes only, no logic, text, route or permission: (1) **dark theme in the economic module** — the 13 literal `bg-white` (`economics/*`, `ScenarioConfigurationPage`) are `bg-surface`, so they no longer stay white on the dark page; `text-red-*`/`bg-red-*` are `danger-*` and `text-amber-*` is `warn-*` (`EconomicJobs`, `NodeFormPanel`, `EconomicSummary`, `PreviousComparisons`, `VersionScenariosPage`); the status chips `good` and `warn` of `VersionScenariosPage` use `brand-*` and `warn-*` (the same trio `Alert` uses); the two chart tooltips went from `bg-ink-800 text-white` (which is light-on-white in the dark theme, because `ink-800` inverts) to the existing `bg-fill-neutral-strong text-on-accent` pair, identical in the light theme; (2) **contrast** — `NodeDataPanel` labels `ink-400` to `ink-500`; (3) **focus** — the economic section buttons, the section `Select` and the results tabs (`EconomicEditor`, `ScenarioResults`) use `focus-visible:ring-2 ring-focus` like `ui/`, replacing `focus:ring-brand-400` (below 3:1 on white) and a bare outline; (4) **titles** — `text-3xl`/`text-4xl` to `text-2xl` in `ComparisonsPage`, `ComparisonResultPage` (twice) and `WorkspacePage` (`font-semibold`, no `tracking-tight`, no `sm:text-4xl`); `text-ink-800` added to the `h1` of `ScenarioConfigurationPage` and `EconomicsPage`; the Inicio and Comparaciones subtitles are the standard `mt-1 text-sm text-ink-500`; the "←" back links of those two pages are `text-sm font-semibold text-brand-800 hover:underline`; `ProfilePage` header `mb-6`. **Left as it was, on purpose** *(the `info` chip: superseded by the dark-theme entry below, which gave it its own `info-*` tokens)*: the `info` chip of `VersionScenariosPage` stays `sky-*` (mapping it to `ink-*` makes it identical to `neutral` and loses the meaning "running"; a real `info` tone is a decision for later); the `text-brand-700` of the "Restaurar nodo" button in `NodeDataPanel` is now `text-brand-800` but it is **overridden** by the `secondary` variant's `text-on-accent` in the compiled CSS, so the visible text did not change (the dead overrides there are worth deleting with the batch that touches `ui/`). Guard: `tests/themeTokens.test.mjs` (3 tests) fails on any `bg-white` or `red-*`/`amber-*` utility in `src/**/*.tsx`. `activeProjectResolution.test.mjs` still sees `isProjectAccessLoss(` exactly once in each of the three pages it reads.
- 2026-11-23 — **Frontend: UI standardisation, batches 3 to 5 (page header, table cells, empty and loading states).** Three shared pieces in `src/components/ui`, and the screens that wrote the same markup by hand now use them; classes and composition only, no logic, text, route or permission. **`PageHeader`** (title, description, `back` link, `eyebrow`, `actions`, children): the page's only `h1` (`text-2xl font-semibold text-ink-800`), `mb-6` below, the actions stacked under the title below `sm` and on its right from `sm`. `spaced={false}` drops the bottom margin for a page whose container already spaces its children (`flex gap-6`, `space-y-*`) — a prop and not a `className` override, for the reason `Card`'s `elevation` is one (two margin utilities on one element are decided by stylesheet order). Migrated: Inicio, Proyectos, Usuarios, Organizaciones, Mis organizaciones, Equipo de la organización, Equipo del proyecto, Versionado (both), Escenarios por versión (also the version's simulations), Lista de versiones, Configuración del escenario, Evaluación, Comparar escenarios, Resultado de comparación (both views) and Mi perfil. Small visible changes: actions that sat on the title's row now go under it below `sm`; the Resultado de comparación button aligns to the top, not the bottom, of the header; the "←" link of Configuración and Evaluación sits 8px above the title instead of 20px. **`tableClasses.ts`** (`tableHeaderCell`, `tableBodyCell`, plus `…Compact`): two densities on purpose — standard `px-4 py-3` for a table that is a page's content, compact `px-3 py-2` for one inside a modal or panel or a dense numeric one; the header stays the small uppercase `ink-500` label. Vertical alignment, `whitespace-nowrap` and `text-right` stay per table. Replaced the copies in `ProjectsTable`, `UsersTable`, `OrganizationsTable`, `MembersTable`, `ImportPreviewTable`, `VersionRolesPanel` and `MyAccessCard`, and styled the tables that had none (`VersionScenariosPage`, `ScenariosPage`, `EconomicsPage`, `EconomicResults`). `MembersTable` rows are 4px shorter (`py-2.5`, off the 4px grid, is now `py-2`). **Not migrated, on purpose:** `ComparisonResults` — its column headers are the scenario names with a colour dot, not labels, and the small uppercase style would shout them; its cells are already `p-3`. `ProbabilisticResults` and `OperationalResults` tables were not in the batch. **`EmptyState`** (message plus an optional `action`, `px-4 py-8 text-center text-sm text-ink-500`) and **`LoadingState`** (same look, `role="status"`): for the inside of a card or a section; `PageLoader` stays for a whole screen and `Spinner` for a label. Migrated the empty, no-match and loading blocks of Proyectos, Usuarios, Organizaciones, Versionado (both), Equipo de la organización, Mis organizaciones, Lista de versiones, Escenarios por versión and Evaluación. **Left as they were:** the three `py-6` loading paragraphs inside modals, the full-page "Cargando…" of Configuración, Comparar and Resultado de comparación (they are not inside a card), and the editor. **Rule from now on:** a page title is a `PageHeader`, a data table takes its cells from `tableClasses`, and an empty or loading block is `EmptyState`/`LoadingState`; none of them is written by hand. Guards: `pageHeader.test.mjs` (no `<h1>` outside `PageHeader` and the sign-in page), `tableClasses.test.mjs` (no table defines its own header or body cell) and `emptyState.test.mjs` (no `px-4 py-8 text-center` outside the two components).
- 2026-11-23 — **Frontend: UI standardisation, batches 6 and 7 (cards, dialog, link-buttons and native controls of the economic flow).** Composition and classes only: no logic, text, route, permission, hook or draft shape; the economic draft and adapter tests were not touched. **`ButtonLink`** (`ui/ButtonLink.tsx`): a router `Link` with the classes of a `Button`, same variants and sizes, for an action that is a navigation. The classes moved out of `Button.tsx` into `ui/buttonClasses.ts` (the `react-refresh` rule wants a component file to export components only, and it mirrors `controlClasses.ts`); `Button` renders exactly what it did. Used by both views of *Resultado de comparación* for "Modificar la selección". **That button changes look**: it was a white, outlined button written by hand — a look `Button` has no variant for — and is now the `secondary` variant (neutral ink fill, white label), the one every other secondary action uses. If the outline look is wanted, it is an `outline` variant of `Button` to add deliberately. **`SimulationDialog` is a `Modal`** (it was a native `<dialog>` with `showModal()`): `Modal` already carries the title, subtitle (the scenario's name), the body, `ModalFooter`, the focus trap, the initial focus on the first field, focus handed back to the opener, Escape, the scrim, the scroll lock and the theme. The one thing the dialog had that `Modal` lacks — not closing while the request is in flight — stays: `onClose` is `() => { if (!busy) onClose(); }`, which covers Escape, the scrim and the header close button together. Differences, all of them the standard `Modal`'s: a click on the scrim closes it when idle, there is a header close button, the scenario name truncates in one line. **Cards:** the hand-drawn boxes of `ScenarioConfigurationPage` (both) and the two action bars and the "no se ejecutó la simulación" notice of `EconomicEditor`, and the action bar of `AdvancedEconomicEditor`, are `Card padded={false}` with their old padding in `className` (`Card` has no padding prop beyond on/off); `Card` takes no `role`/`aria-*`, so a `section` / `role="group"` wraps it where one was needed. **Not turned into `Card`, on purpose:** the boxes that sit *inside* a card — the asset and rule items of `EconomicEditor`, the rule, asset and entity items of `AdvancedEconomicEditor`, the distribution `fieldset` of `ScenarioOperationsEditor` and the job items of `EconomicJobs` — because a `Card` there adds a second shadow and a 16px radius inside a sheet; they keep their border, with `rounded-xl` (12px) written as `rounded-control`, the same 12px. A flat `inset` tone of `Card` would be the way to unify them. `RowButton` is `rounded-control`. **Controls:** every `<select>` of the economic module is `SelectField` (the section forms, the node and distribution pickers, *Moneda*, *Modalidad*, the results view and node selectors; 48px, `control-border`, the standard focus ring) or `FilterSelect` (the asset filter, whose label is hidden); the local `Select` wrapper of `EconomicEditor` is gone. The text toggle "Ver desglose contable" is `Button variant="link"`. The tables of `ProbabilisticResults` (statistics) and `OperationalResults` (annual detail) take the compact `tableClasses` (units under the header keep their lowercase). **Not migrated, on purpose:** the vertical section menus of `EconomicEditor` and `AdvancedEconomicEditor` (they mark the current section with `aria-current` and a `brand-50` fill; `Button` has no "selected" state and `Tabs` is a horizontal tablist with panels), the two "go to section" links of the summary (they would turn green), the Operación / Económico segmented tablist of `ScenarioResults` (`Tabs` has no Home/End and unmounts the hidden panel, which these results rely on staying mounted) and the Historial / Resultados links of `EconomicsPage` (they are routes — real links, with `aria-current` — not tabs). Guards: `buttonLink.test.mjs` and `economicsControls.test.mjs` (no `<select>`, no `<button>` beyond the exact list above, no hand-drawn card, no `<dialog>`).
- 2026-11-23 — **Frontend: UI standardisation, batch 8 and clean-up; the type scale and the spacing standard written down.** Classes, composition and docs only. *(Three things this entry leaves open are closed in the entry that follows it: the `RowButton` area, `NodeGraph` and the `space-y` / `text-xl` deviations.)* **Touch targets (D5):** `Tabs` buttons are 44px tall: they were 38px (`py-2` + a 20px line + the 2px border, 36px of padding box), and an `::after` (`relative after:absolute after:inset-x-0 after:-inset-y-1`) extends the hit area by 4px above and below without changing what is drawn, and without widening it, so adjacent tabs cannot overlap (every label is far wider than 44px). **`RowButton` was NOT changed, because the constraints cannot all hold:** the button is 24×24 (`p-1` + a 16px icon) and the actions sit in a `flex gap-1` row, so the centres are 28px apart; a 44px area on each overlaps its neighbour's by 16px and, with the later sibling winning the overlap, leaves each about 28×44, not 44×44. Two ways to get there, both visible, to be decided: (a) below `sm` only, `p-3.5` and `gap-2` on the row — 44×44 buttons 48px apart, the desktop untouched, but the icons spread out and the rows of `UsersTable`, `OrganizationsTable` and `MembersTable` grow by 20px each on a phone; (b) a vertical-only `::after` (28×44), which keeps the picture exactly and meets WCAG 2.5.8 (24px minimum) but not the 44px guideline. **Contrast:** no `text-ink-300` / `text-ink-400` is left as a reading colour; the six that remain are a search icon, two chevrons, an `aria-hidden` separator in the top bar and the default colour of `NodeGraph`, and `tests/uiLegibility.test.mjs` fails on any new one (and on a changed count). **Dead classes:** a compiled-CSS check (the whole app built to a temporary folder before and after, the rule sets diffed, and the cascade of the affected buttons simulated) found classes that the variant already overrides and removed them without changing a rendered declaration: on "Restaurar nodo" `border-brand-300 text-brand-800 hover:bg-brand-50` (the `secondary` variant's `text-on-accent` and `hover:bg-fill-neutral-strong` come later in the stylesheet, and a border colour with a 0 border width paints nothing), on "Eliminar nodo" the `hover:bg-danger-50` (the `ghost` variant's `hover:bg-ink-50` wins, so its hover has always been grey, not red), and in `buttonClasses` the `link` variant's `focus-visible:ring-offset-0` (the base's `ring-offset-2` wins). The guard: no `<Button className>` may set a colour, border or radius without `!`. `ComparisonChart`'s `text-[12px]` is `text-xs` (the same 12px). **Type scale and spacing, written in `frontend/README.md` → Conventions:** six steps — `title-page` `text-2xl`, `title-section` `text-lg`, `title-block` `text-base`, `body` `text-sm`, `caption` `text-xs`, `label-caps` `text-xs uppercase tracking-wide` — and two outside it, `display` (sign-in) and `micro` (`text-[11px]`, badges and small captions); sections 24px apart (`gap-6` / `space-y-6`), 16px inside a card or form, never `space-y-5` or `space-y-10`. The code departs from them in places that were not changed: five section headings at `text-xl`, some `h3` at `text-sm`, KPI figures at `text-xl` to `text-5xl`, the Inicio hero at `text-3xl sm:text-4xl`, two `text-[10px]` in the editor, and ten `space-y-5` / `space-y-10` in the economic components, `ScenarioConfigurationPage`, `EconomicsPage` and `ComparisonsPage`; they are listed in the README and are pending, not rules. **`NodeGraph` (D7) was kept:** nothing imports it and no README or component index names it, but two historical entries of this file (2026-09-09, the sign-in brand panel) do, so it was not deleted; removing it is one file plus its line in the `INK_TEXT_EXCEPTIONS` map of `tests/uiLegibility.test.mjs`, and it does not touch those entries.
- 2026-11-23 — **Frontend: UI standardisation, closing batch (RowButton area, NodeGraph deleted, spacing and section headings unified).** Classes and one deleted file; no logic, text, route or permission. **`RowButton` touch area, option (b):** the 24×24 button keeps its size, its icon and the 4px gap of its row, and gets `relative after:absolute after:inset-x-0 after:-inset-y-2.5`: an invisible area **24×44** (24px + 10px above + 10px below, no sideways extension). It cannot overlap a neighbour in the row (the areas are as wide as the buttons, 4px apart) nor a row above or below: a standard table cell pads 12px (`py-3`) around the button and the extension is 10px; a project row is `h-14` (56px, 16px of air each side); a version-tree row is `py-3` as well; and a members row, the only compact one, always carries a 40px role select next to its remove button (`onRemove` and `onChangeRole` are passed together by every table that shows the button), so it is 56px tall. That meets **WCAG 2.2 AA, success criterion 2.5.8 (target size minimum, 24px)** and **does not meet the 44px guideline** (2.5.5, AAA, and the platform guides): reaching it would need 44px-wide buttons 48px apart, i.e. the row growing by about 20px on a phone, which was declined. **`NodeGraph` (`ui/NodeGraph.tsx`) is deleted**, with its line in the exceptions of `tests/uiLegibility.test.mjs`. The two entries of 2026-09-09 that mention it (the sign-in brand panel) are history and were not edited; nothing in `src/` imports it (the `moveNodeGraph` of `useDiagram` is unrelated). **Spacing is on the standard:** the ten `space-y-5` / `space-y-10` are `space-y-6` — `ProbabilisticResults`, `EconomicResults`, `ScenarioResults` and `OperationalResults` (the root of each, 20px to 24px), `EconomicEditor` and `AdvancedEconomicEditor` (the form `fieldset` of the section, 20px to 24px), `AdvancedEconomicEditor` (the list of rule cards, 20px to 24px), `ScenarioConfigurationPage` and `EconomicsPage` (the page root, 20px to 24px) and `ComparisonsPage` (the page root, 40px to 24px: the header, the selection and the results sit closer together). **Section headings are `text-lg`:** the five `h2` that were `text-xl` — "Rentabilidad" and "Recuperación de la inversión" (`EconomicSummary`), "Flujo de caja anual" (`EconomicResults`), "Indicadores clave" and "Más indicadores" (`ComparisonResults`) — now follow `title-section`; the KPI figures, the Inicio hero and the `h3` at `text-sm` were left alone. No existing test pinned any of these values. Guards, in `tests/uiLegibility.test.mjs` (now 8 tests): no `space-y-5` / `space-y-10` in `src/`, no `h2` at `text-xl`, and the `RowButton` arithmetic above. The README's spacing rule goes from "pending" to "met".

- 2026-11-23 — **Frontend: the dark theme, phase 2A (tokens and two hardcodes).** A static audit found no AA failure in the dark theme; what looked bad was **elevation and weight**: page, `nav` and `surface` stepped by only 1.05–1.11:1, shadows were invisible (35% black over the page is 1.05:1), the secondary button, avatar and tooltips were near-white slabs as loud as the primary, and the mint green (`#a5e8ad`, 59% saturation at 78% lightness) glared. Decisions taken with the audit: same cool blue-grey hue (D1), the palette below (D2), the theme still **defaults to light** (D3), the series stay as they are, series 6 included (D4), an inner highlight in the dark theme only (D5), a real `info` tone and quieter tooltips (D6), the scrim unchanged (D7). The light theme did not change: the compiled CSS before and after differs only in `bg-sky-50`/`text-sky-800`/`ring-sky-200` becoming `bg-info-50`/`text-info-800`/`ring-info-200` with the **same oklch values**, a new `fill-surface` (white in light, like the `fill-white` it replaces) and the dark-only rules. The sidebar, spotlight, hero, `auth-*`, `control-border`, `scrim`, `ink-300` and series 1–5, 7, 8 are untouched, and `sidebarTheme.test.mjs` passes unmodified.
  - **Layers (dark), before → after, and the luminance ratio each step now has:**

| Token | Before | After |
|---|---|---|
| `page` | `#0f141a` | `#0b0f12` |
| `nav` | `#141a21` | `#14191f` |
| `surface` | `#181f26` | `#1c242c` (1.23:1 over the page; was 1.11) |
| `raised` | `#232c35` | `#26323e` (1.20:1 over the surface; was 1.17) |
| `ink-50` (hover) | `#303a45` | `#2f3d4c` (1.41:1 over the surface) |
| `ink-100` / `200` | `#3a4550` / `#4a5663` | `#38475a` / `#4c5d72` |
| `ink-400` / `500` / `600` | `#8695a4` / `#a3b1bf` / `#bdc8d2` | `#8798ab` / `#a2b1c1` / `#bbc7d3` |
| `ink-700` / `800` / `900` | `#d8e0e7` / `#eef2f6` / `#f8fafb` | `#d4dde6` / `#ebf0f5` / `#f7fafc` |
| `brand-50` / `100` / `200` | `#16301c` / `#1d4024` / `#2a5c33` | `#12261a` / `#19341f` / `#2a5238` |
| `brand-400` / `500` / `600` / `700` | `#5fae6b` / `#6cc077` / `#7fcf89` / `#92dc9b` | `#4e9a5e` / `#5fb06e` / `#72bf80` / `#82cc8f` |
| `brand-800` / `900` | `#a5e8ad` / `#bdf2c3` | `#8fd49b` / `#a8e2b2` |
| `focus` | `#5fae6b` | `#5fb06e` |
| `on-accent` | `#111820` | `#0b140e` |
| `fill-neutral` / `-strong` | `#cfd8e0` / `#e4eaef` | `#b2bfcb` / `#c9d3dc` |
| `danger-50` / `200` / `600` / `700` | `#3a1518` / `#5c2328` / `#ffa8ad` / `#ffc2c6` | `#34161a` / `#6a2a31` / `#f09aa1` / `#f8b4ba` |
| `warn-50` / `800` | `#3a2a0c` / `#f7e2b4` | `#30240a` / `#f4d9a0` |
| `nav-hover` / `nav-active` | `#1f2731` / `#1b3a22` | `#212b36` / `#173a26` |
| `sample-dark-page` / `surface` / `accent` | `#0f141a` / `#232c35` / `#a5e8ad` | `#0b0f12` / `#1c242c` / `#8fd49b` |

  - **New `info-50` / `info-200` / `info-800`** (the `running` chip of `VersionScenariosPage`). Light: the values of Tailwind's `sky-50/200/800`, so nothing changes. Dark: `#112a3f` / `#2a577a` / `#a9d3f2` (9.31:1 text on its fill).
  - **Exception to the shadow rule of 2026-10-18 (D5).** "Every elevation shadow is tinted, never a neutral grey" still holds for the shadows; in the dark theme `shadow-raise` and `shadow-float` additionally carry a **1px inner top highlight of white at 5%** (a highlight, not a shadow), because over a dark ground the shadow alone does not lift a card. It is written as `html[data-theme='dark'] .shadow-raise, … .shadow-float { --tw-inset-shadow: … }` after the dark block, **not** by restating `--shadow-raise`: Tailwind inlines the theme value into the utility, so restating the token has no effect. `--tw-inset-shadow` is not inherited, hence the element selector.
  - **The secondary button, the avatar and the chart tooltips share `fill-neutral(-strong)`**, which must stay a light fill in the dark theme because `on-accent`, its label, is shared with the brand, danger and node-vertical fills (dark text on all of them). The grey is now `#b2bfcb` / `#c9d3dc`: 10.00:1 and 12.35:1 with the label (`darkThemeContrast.test.mjs`).
  - **Guards.** `tests/darkThemeContrast.test.mjs` reads the dark block of `index.css` and fails if text drops under 4.5:1, the focus ring or `control-border` under 3:1, or the layers under 1.2:1 (surface over page) and 1.15:1 (raised over surface). `themeTokens.test.mjs` now also rejects a literal `fill-white` / `stroke-white` / `text-white` outside `WHITE_INK_EXCEPTIONS` (the spotlight plate of Inicio, with its reason). The `EconomicSummary` timeline dot was the one that had slipped through (`fill-white` → `fill-surface`).
  - **Still open (phase 2B, not touched here):** the chart series 6 (`#008300`) is 3.17:1 on the new `surface` (3:1 floor), the node and vertical colours, the MapLibre controls and the React Flow chrome keep their own palette, and `theme-color` still follows the operating system instead of the app toggle. The dark `<meta name="theme-color">` is `#1c242c` (the new `surface`).

- 2026-11-23 — **Frontend: the dark theme gets its own, quieter sidebar. This replaces the rule "the sidebar is identical in both themes".** On the near-black dark page the `#114636` rail with the `#D6F5C3` lime pill read as too bright and too saturated, so **only in the dark theme** the `sidebar-*` tokens are restated with deeper values; the light theme keeps its exact values (frozen in `sidebarTheme.test.mjs`) and the compiled light CSS is unchanged. The earlier 2026-11-23 sidebar entry and the "unchanged in the dark theme" notes in `index.css` are superseded by this one. Not touched: the spotlight plate, `auth-*`, every other dark token, any component.

| Token | Light (unchanged) | Dark before | Dark after | Dark ratio |
|---|---|---|---|---|
| `sidebar` | `#114636` | `#114636` | `#0e2f26` | 1.33:1 above the page `#0b0f12` |
| `sidebar-hover` | `#245546` | `#245546` | `#214037` (white 8%) | text 11.33:1 |
| `sidebar-text` | `#ffffff` | `#ffffff` | `#ffffff` | 14.45:1 on the rail |
| `sidebar-muted` | `#dbe3e1` | `#dbe3e1` | `#dbe0de` (white 85%) | 10.82:1 |
| `sidebar-icon-muted` | `#a0b5af` | `#a0b5af` | `#9faca8` (white 60%) | 6.15:1 |
| `sidebar-line` | `#356254` | `#356254` | `#324e47` (white 15%, decorative) | 1.59:1 |
| `sidebar-active` (pill) | `#d6f5c3` | `#d6f5c3` | `#2d6a53` | 2.27:1 against the rail (≥ 1.8) |
| `sidebar-active-text` | `#1b5e20` | `#1b5e20` | `#ffffff` | 6.37:1 on the pill |
| `sidebar-focus` | `#ffffff` | `#ffffff` | `#ffffff` | 14.45:1 rail, 11.33:1 hover |

  - **Logo.** `logo-*-sidebar.png` were derived for the light rail (3:1 on `#114636`); on `#0e2f26` the weakest opaque pixel is 4.73:1 (mark) and 4.69:1 (full), so the same assets are kept (before, on the light rail: 3.52:1 and 3.49:1). Asserted per theme.
  - **Neighbours, dark.** Rail 1.33:1 over the page, 1.09:1 against the top bar (`surface`), and the spotlight plate `#1d4541` is 1.36:1 against the rail (was 1.01 with the old one): the plate now reads as the lighter of the two petrol greens. The pill is 3.02:1 against the page, and 1.78:1 against the hover fill (a hovered parent row next to the current pill).
  - **The tests.** `sidebarTheme.test.mjs` runs the same pairs on each theme's own tokens (text, hover, titles, locked icon, focus, pill against the rail at ≥ 1.8:1, label on the pill, logo ≥ 3:1) plus a frozen copy of the light values and a check that the dark rail is 1.3–1.5:1 above the dark page. `darkThemeContrast.test.mjs` does not read the sidebar and needed no change.
- 2026-11-23 — **Frontend: Inicio rearranged around the scenarios.** `WorkspacePage` is a 12-column grid that fits 1440×800 and 1280×720 without scrolling (see `frontend/README.md`, *Inicio*). Decisions: **(1) which version.** The app has no "active version"; Inicio shows the scenarios of the **root version** (oldest root the person can view, else the oldest visible version) of the most recently modified project. In the demo seed, *Demo - Base* is the root, so Inicio never lands on the empty *Demo - Ampliación*. **(2) three new calls, none on the backend:** `GET /projects/:p/access` (cached), `/versions` and `/versions/:v/scenarios`; plus an optional `GET /projects/:p/comparisons` for the last saved one (silent on failure). **(3) the indicators of Usuarios and Organizaciones left Inicio** (only the project counter stays); the administrator reaches both through the quick access chips and the sidebar, and `PlatformIndicators.tsx` is no longer used. **(4) chips.** The status texts stay as the version lists write them (*Al día*, *Desactualizado*, *Simulando…*, *Sin simular*); *Borrador* is the `draftPending` flag shown as a second chip, and when only one fits the priority is Simulando > Borrador > Desactualizado/Sin simular > Al día. The tones and the pill are one component (`ScenarioStatusChip`) used by Inicio and `VersionScenariosPage`; the tooltip is `title` plus an `aria-label` (the app has no tooltip component, so it is not visible on keyboard focus). **(5) "Al día" → "Vigente" was NOT applied** because the label comes from `scenarioStatusView`, shared with the version lists and the scenario screens; changing it in Inicio alone would make the same state read differently on two screens. Proposed for the whole app (not done): `utils/scenarioRules.ts:91`, `tests/scenarioFlow.test.mjs:102`, `frontend/README.md` (lines 248 and 553), and the comparison tile's *Simulación al día* (`utils/comparison.ts:443`, `tests/comparison.test.mjs:215`). **(6) Comparar.** The comparison screen lists every scenario of the project and simulates the pending ones from there, so it is useful even with 0 or 1 simulated scenarios; it only needs 2 scenarios in the project (`MIN_SCENARIOS`) and shows *Este proyecto todavía no tiene escenarios.* when there are none, so the button is not disabled. **(7) short screens.** From a viewport ≤ 760px tall the blocks tighten (`[@media(max-height:760px)]:` variants) and Escenarios shows 4 rows instead of 5; the Tailwind `max-[760px]:` variant is a *width* query, not a height one — do not use it for this.
- 2026-11-23 — **Frontend: Inicio, the Escenarios block anchored to the top.** *Bug:* the list and each row were `flex-1`, so a card stretched to the height of the right column spread its rows over all of it and a single scenario floated in the middle. *Fix:* rows have their natural height, the card has its own height (`lg:self-start`, minimum about three rows, so it does not jump while loading) and the space under the rows is a next-step footer instead of air: no scenario → *Crear escenario*, one → *Nuevo escenario* (the same permission and name dialog as the scenario list, `createBlockedReason` + `ScenarioNameDialog`, then it opens the new scenario's configuration), two or three with something to simulate → *N escenarios por simular*, all up to date → the last saved comparison, four or more rows → nothing (they fill the block; the former "+N más" is gone, *Ver todos* covers it). **Card height (decision D):** its own height, not aligned with the right column — with 1 or 2 scenarios a stretched card was a big empty sheet; with its own height the unused space is the page background. **Comparar** is the new `outline` variant of `buttonClasses` (an edge, no fill) instead of `secondary`, so "Continuar proyecto" stays the strongest action; below 2 scenarios in the shown *version* it carries the title *Se necesitan al menos 2 escenarios*, which can be wrong for a project whose other versions have more (the comparison screen counts the whole project); it is never disabled because the screen's own rule does not change. No endpoint, route or permission was added.
- 2026-11-28 — **Node CSV import is, and stays, a single file** (`recordType` marks NODE / CONNECTION / SCENARIO rows). The three downloadable templates are alternatives; the main one has connections and no economics. Every template connection must satisfy `canConnect` (tested). Open items are listed in the later 2026-11-28 backlog bullet. **Debt, the message does not name the separator:** a realistic `;`-separated file (JSON cells quoted, as in the templates) is rejected by the client with «Hay unas comillas dentro de un campo que no está entre comillas.», which never mentions `;`. **Resolved 2026-11-29 (tanda F).**
- 2026-11-28 — **A connection `identity` must be new in its version** (CSV import and `POST /version/{id}/connection`). It is compared only with the connections in the destination version's current snapshot, so an unrelated version may hold the same one. Before, `addConnectionToVersion` removed the connection that had it with no `DELETE` in the history, and a branch merge carried the loss into the parent. The silent `removeIf` is gone. Rows already lost this way are not repaired. The same problem remains for nodes added through the API: backlog item (4) below.
- 2026-11-28 — **A graph the simulator cannot process is contained per scenario.** Only the in-memory simulator work is translated into `InvalidSimulationGraphException` (an `IllegalArgumentException`, so 400), never anything that reads the database; scenario lists also contain any other unforeseen failure of one scenario, but rethrow database, transaction and access errors (`ScenarioCheckFailures`). `EconomicService.validateConfiguration`, `configuration(Scenario)` and `evaluationOf` need `noRollbackFor = RuntimeException.class`: without it the contained failure leaves the shared transaction rollback-only and the whole list fails with `UnexpectedRollbackException` (verified by test). A new per-element read inside those lists needs the same. No graph validation rule was added: the one new check, a carrier with no terminal, rejects only runs that would have thrown `NullPointerException` (a carrier that never operates within the horizon still runs). Readiness does **not** run the simulation, so a controlled failure that only appears while running can still show as ready: backlog item (5) below.
- 2026-11-28 — **Backlog of the node CSV import / connection graph, NOT done (estimates include tests and docs):** (1) **validate type pairs in the backend** (4–6 h) — **decided 2026-11-29: warn only, never refuse; done for the import (tanda F):** all 117 pairs the editor forbids are accepted and 64 of them simulate with no warning (e.g. `WELL → PIPELINE`); the rule lives only in `ALLOWED_CONNECTIONS`. (2) **Validate the graph structure** (5–7 h) — **resolved 2026-11-29 (tanda F):** self-loops, duplicate edges and endpoints outside the version are refused; **cycles: decided, warn only.** As first written: self-loops, duplicate edges and cycles were accepted by the import and by add connection. **Correction:** an edge to a node of another version was **not** accepted by the import (its rows can only name nodes of the same file); it was accepted by the **manual add and edit through the API**, which checked at most that the node existed (add) or nothing (edit). (3) **Client-side pre-validation and messages** (5–7 h) — **only the `;` message is resolved (tanda F, client and server); pre-validating `CONNECTION` rows and showing the physical line were left out on purpose:** the screen lets those files through, calls the record number «Línea N» (it differs from the physical line with blank lines or multi-line cells), and a realistic `;`-separated file gets a message about quotes that never names the separator. Added the same day, numbered
  in the order they were added, not by priority:
  - (4) **Refuse a repeated node `identity` when a node is added through the API** (1–2 h). `POST /version/{id}/node` goes to
    `addNodeToVersion`, which removes the node holding that `identity` and adds the new one: the loss fixed for connections.
    The importer guide warns that this leaves the scenarios' economic references dangling. The editor sends no `identity`
    when it creates a node, and edits go through `PATCH`.
    *Acceptance:* an `identity` the version already has answers `400` naming it, on the JSON add and on the CSV import, as
    does one repeated in a file; nothing is written. The import half is already met (`NodeIdentityGuard`, covered by
    `VersionNodeCsvImportIdentityTest`) and only has to stay green. *Verification:* the API replacement was **only read in
    the code, never run**; the import refusal is run by those tests.
  - (5) **«Ready to simulate» must not promise a run that fails** (2–4 h). A `PIPELINE_CONECTION` with no predecessor passes
    `freeze` and throws `Pipeline connection has no predecessor` only while running; the front has no translation for it.
    Related to (1): forbidden pairs can end in the same error. This note first said 3; the ones reproduced are **2**, `PIPELINE_CONECTION → WELL` and `PIPELINE_CONECTION → PIPELINE_CONECTION` (`nodeKind` `PIPELINE_CONNECTION`), so do not count on a third without reproducing it. But refusing pairs would not fix this, because a splice not yet
    connected is an incomplete graph, which (1) and (2) cannot refuse while it is being drawn.
    *Acceptance:* readiness and simulation share one graph pre-check, or readiness covers this case with its reason, without
    stating the rule twice (the carrier check, `requireTerminalForOperatingCarriers`, is the place and the pattern); a
    splice that never operates within the horizon is not rejected; the reason is shown in Spanish with the diagram link.
    *Verification:* **run** at service level (`freeze` + `simulate`, H2) on the 6 allowed pairs that start at a splice with no
    predecessor: all passed `freeze` and failed while running with that `IllegalArgumentException`. That the readiness
    endpoint answers ready and the API answers `400` follows from the code; neither was called for this case.
  - (6) **Reduce the log noise of a broken graph** (1–2 h). Every listing logs a `WARN` again, sometimes several per request:
    readiness logs one and, if the scenario has a saved simulation, the up-to-date check logs another. These warnings carry
    only the cause's class, **no stack trace**; an unforeseen failure does carry one and, from the code, can be logged more
    than once too.
    *Acceptance:* once per scenario and request (or an equivalent deduplication or level), with scenario and version ids;
    the first record keeps the stack trace; database, transaction and access errors still propagate.
    *Verification:* **run**: the H2 suite log shows 3 `WARN` for one broken version after one comparison list plus one
    version scenario list (which request wrote each follows from the code). The repeated unforeseen failure was only read.
- 2026-11-28 — **Frontend: the Configuración entry is one index (first step of the redesign).** `/projects/:p/scenario-configurations` lists every version with its scenarios (`ConfigurationPage`); the row is the only link to the form, whose back link is now *← Configuración*. `ScenariosPage` serves Simulación only. Deliberate limits: **(1)** no Duplicar/Renombrar/Eliminar/Simular/Comparar, status or search here; those actions stay in `VersionScenariosPage` (`/versions/:v/scenarios`, unchanged), which this index does not link to, and whose back link now lands here. **Open gap:** Versionado has no general link to that list. In the code it is reached from Inicio's *Ver todos* (only the version Inicio shows), *Ver escenarios* after a CSV import, the legacy-route fallback (a version with no scenario) or its address; so Duplicar/Renombrar/Eliminar of other versions have no everyday path until a later step adds one. **(2)** After *Nuevo escenario* the person stays on the index and that block reloads (the version's list and Inicio still open the new scenario's form). **(3)** No code was extracted: the name dialog (`ScenarioNameDialog`) and `createBlockedReason` were already shared. **(4)** Who cannot edit the version gets no create button and reads *Ver configuración*. **(5)** If the access check fails, the lists are still requested (the backend decides) and nothing can be created. **(6)** One list request per viewable version, all in parallel: fine for a few versions, revisit if a project has many. **(7)** Sidebar and breadcrumb keep «Configuración» / «Configuración del Escenario»; only the page title changed.
- 2026-11-28 — **Frontend: «⋯» menu per scenario in the Configuración index (second step).** Each row has Duplicar, Renombrar and Eliminar (`ScenarioRowMenu`), shown only to who may edit the version. This closes limit **(1)** of the previous entry for those three actions (and so its open gap); Simular, Comparar, status and search are still absent. **(1)** Same dialogs, rules and API calls as `VersionScenariosPage`, which was not modified: the dialogs and `scenarioRules` were already shared. Its three inline details (the menu's availability rules, the duplicate description text and "404 on delete means deleted") are **repeated** in the index (`scenarioMenuItems`, `VersionScenariosBlock`, `removeScenario`): change both, or move the old page to them. **(2)** As in the old list, *Eliminar* is not disabled for the default scenario (the dialog says the oldest remaining one is promoted) nor for the version's only scenario (the backend answers 409, shown in the dialog). **(3)** An unavailable item is `aria-disabled`, stays focusable and shows its reason as text, since a tooltip is out of keyboard reach. **(4)** The menu is `position: fixed` (no clipping, no extra scroll; it flips upwards when needed) and closes when its button moves or the window resizes. A transformed ancestor would break that positioning. **(5)** After an action only that version's list is requested again; a failure of that request shows the block's own error. **(6)** Rows of different versions may share a button name (*Más acciones de Escenario base*); the list around them is labelled with the version.
- 2026-11-28 — **Frontend: the sidebar logo is 36px tall, 20px from the top.** Replaces the 44px mark nudged with `translate-y-1.5` (16px above, 4px below; 2026-11-23 entry), which read too close to the top edge. The cell stays `h-16`, ending on the top bar's bottom line, so the nav's height does not change; it is now `items-start` with `pt-5`: 20px above, 8px below. `size="md"` of the mark is `h-9` (~69px wide, same 640×332 proportion); the sidebar is its only user. A taller cell was discarded because it would break the alignment with the top bar. The drawer's logo, in the top bar, is unchanged.
- 2026-11-28 — **Frontend: the index is named «Configuración de escenarios».** Replaces limit **(7)** of the Configuración index entry: page title, breadcrumb, tab title, the sidebar item's tooltip and accessible name, and the node form's note now share that name; the visible sidebar label stays «Configuración». **Still with the old name, on purpose:** the scenario form's title (*Configuración del Escenario: <name>*, another screen), the backend's pending-draft messages (`EconomicService`, `ScenarioConfigurationService`; no backend change here) and earlier dated entries. The form's *← Configuración* back link is also unchanged.
- 2026-11-28 — **Frontend: the scenario row cue is «Configurar ›», and the row looks like the one control it is.** Text in `brand-800`, no underline, decorative chevron, instead of underlined text; a compact bordered button was discarded because it suggests a smaller click area and repeats *Nuevo escenario* on every row. The `li` paints hover (also while its menu is open) and the link's focus ring; the link's `after:absolute after:inset-0` makes everything painted clickable, with «⋯» (`z-10`) and the name (`z-[1]`, to keep its tooltip) above. Keep the link unpositioned, and raise the button, not its wrapper: a raised wrapper would let later rows cover the open menu. The «⋯» hover is `ink-100`, a soft tint over the row's `ink-50`; `ink-100` is not used for the row, where the cue would fall under 4.5:1 in light. The cue column went from `w-36` to `w-40` (the read-only text takes 142px). The form is now titled *Configuración de escenario: <name>* with *← Configuración de escenarios*, which closes the first and third items left open by the previous naming entry; the backend messages and dated entries keep the old name.
- 2026-11-28 — **Frontend: the sidebar entry is «Escenarios», with a layers icon.** Replaces what the previous naming entries say about the sidebar: label, tooltip and accessible name are now just «Escenarios» (the item has no `fullLabel`). Page title, breadcrumb, tab title, the form's back link and the route keep «Configuración de escenarios» / `scenario-configurations`, so the menu and the page it opens are named differently on purpose. The node form's note points to «Escenarios». `SettingsIcon` (it read as a sun) had no other use and was replaced by `LayersIcon`, same inline `Icon` wrapper, so stroke, size and `currentColor` tones are unchanged. «Configuración» in the user's profile and «configuración» as a concept are untouched.
- 2026-11-28 — **Frontend: Cadena de valor, batch 1 (behaviour and accessibility; no layout redesign).** **(1)** Every
  deletion asks first. Node deletion now has **one** meaning, the panel button's: mark `REMOVED`. Before, `Backspace`
  also hard-deleted the node's connections (React Flow reports them in `onEdgesDelete`) while the button kept them;
  now neither does. Connections deleted that way earlier are gone. **(2)** A removed node and its connections stay
  stored but the editor still offers no way to see or restore it (undo and «Ver eliminados» were out of scope).
  **(3)** Keyboard moves use React Flow's step (5, 20 with Shift) and save on key release or blur, one request per
  move. **(4)** Creating an organization is offered to platform admins only (`AuthUtil.requirePlatformAdmin` in
  `OrganizationService.createOrganization`). `RegisterForm` also uses `createOrganization` and was not reviewed here.
  **(5)** For an organization without projects both selectors show the same empty state. Disabling such organizations
  was discarded: it would leave no way to create their first project from the editor. The empty state is screen state
  in `ActiveProjectProvider`; the active (stored) project is untouched and comes back on leaving the editor.
  **(6)** Light `EXTRACTION` is `#5a9d39` (3.10:1 on the canvas, was 2.15) and `LIQUEFACTION` `#47922f` (3.61:1,
  was 2.96). The four greens are now closer to each other; type icon and text label still identify the node, but the
  minimap and map markers rely on colour alone. **(7)** The toolbar's `Field` wraps button groups in a `<label>`,
  which names its first button after the label and makes a click on the caption press it. *Diagrama*/*Mapa* got
  explicit `aria-label`s; the *Proyección* group and the caption click are unchanged. **(8)** Still open:
  `projectScoping-browser.mjs` and `startup-browser.mjs` fail on stale steps after the editor part.
- 2026-11-28 — **Frontend: Cadena de valor, paso 2a (layout «Lienzo», option C of the mock-up, first part).** Replaces
  items **(4)**, **(5)** and **(7)** of the batch 1 entry. **(1)** No control row: the canvas fills everything under
  the top bar. Version select, its **+** and *Vista* (*Diagrama*/*Mapa*, a `SegmentedControl`: named group,
  `aria-pressed`, no wrapping `<label>`, so clicking the caption no longer presses the first button; *Proyección* the
  same) float at the top left; **Agregar nodo** (40px) at the top right. Their cards are `Card`s; the row around them is
  `pointer-events-none`. **(2)** The project is picked **only** in the top bar's `ProjectSwitcher`: *Organización /
  Proyecto* on the trigger, menu grouped by organization, and the organizations from `useMyOrganizations` without
  projects listed with *Esta organización no tiene proyectos* and *Crear proyecto* (`NewProjectModal`, preset; same rule
  as `ProjectService.createProject`: member of the organization or platform admin). This shows on **every** screen, not
  only the editor. The editor's "empty organization" screen state (`emptyOrganizationId`, `showEmptyOrganization`,
  `selectedOrganizationId`) was removed: an empty organization is now a menu entry, never a selection. **(3)** Creating
  an organization left the editor: it exists in *Administración › Organizaciones* (`AdminOrganizationsPage`,
  `NewOrganizationModal`; platform admins), so the switcher does not repeat it. No `window.prompt` is left in the editor.
  **(4)** Overlaps solved with the smallest change: the help card and the node panel open **below** the tool row
  (`CANVAS_TOOLS_CLEARANCE` = 72px), the first fit of the diagram and the fit button keep 72px clear at the top
  (`FIT_VIEW_OPTIONS`), alerts and the connect hints float under the row on the left and stop 352px from the right
  edge in the diagram so they never run under the panel, and a create form opened by double click is clamped below the
  row. The help card stays as it was (no «?» button). **(5)** *Agregar nodo* is hidden, not disabled, without edit
  permission or on the map (where its form never showed); *Nueva versión* is hidden without permission to create a root
  version or branch some version. **(6)** Known, out of scope: the help card and the data panel can still cover nodes on
  the right, and the minimap covers the bottom-right corner of the diagram; the help «?», collapsible minimap, palette
  and data-panel redesign are later steps. The map's own zoom control is top right, where nothing floats on the map.
- 2026-11-28 — **Frontend: Cadena de valor, paso 2b (node palette of the «Lienzo» layout).** **(1)** The palette is no
  longer a 192px column: it is a `Card` floating over the canvas at the left, under the tool row (`left-3 top-18`,
  `bottom-3` as a limit), so the canvas gets that width back. It grows with its content and only scrolls inside when
  the canvas is shorter than it (it fits at 1280×720, 1440×800 and 1024×768: 558px open, 542px folded, 572px
  available at 1280×720 — a margin of 14px; a taller font or a new node type there would bring the scroll back).
  **(2)** Grouped along the value chain, built from the verticals in `NODE_PALETTE_GROUPS` (`nodeCatalog.ts`) so a
  type cannot be left out or repeated: *Extracción y tratamiento* (pozo, red de recolección, planta de tratamiento),
  *Transporte* (gasoducto, conexión de gasoducto, planta compresora), *Licuefacción y exportación* (planta de
  licuefacción en tierra, unidad FLNG, terminal portuaria, buque metanero — FLNG liquefies and loads the carrier, so
  the two verticals share a group) and *Consumo* (interno, industrial). Full names, wrapping to two lines when needed
  (only *Planta de licuefacción en tierra* does, at `w-56`). **(3)** Foldable to 36px icons (`w-14`); the fold button
  has `aria-expanded`/`aria-controls`. Folded, a tile's accessible name is the full type name and a tooltip shows it on
  hover **and** keyboard focus, closed by Escape, blur or scroll; there is no tooltip component in the app, so it lives
  in `NodePalette` outside the scrolling list (which would clip it). **(4)** The folded state is remembered **per
  person in this browser** with the existing `useLocalPreference` (key `valueChainPaletteCollapsed:<userId>`); there
  is no server-side preference store. **(5)** Shown only with `canEdit`, which `editorGates` keeps false while
  `/access` loads, fails or denies, so it never flashes in; on the map it is hidden as before. **(6)** What sits beside
  it moves out of its way (`canvasLayout.ts`): alerts and hints start right of it (`ALERTS_LEFT`), React Flow's zoom
  controls sit at its right edge (`ZOOM_CONTROLS_CLASS`, `!` to beat React Flow's unlayered `left: 0`) — a visible
  change: with the palette shown the zoom buttons are no longer flush with the left edge — and the first fit keeps it
  clear (`fitViewOptions(palette)`, left padding = its right edge + 24px). **(7)** DOM order is tool row → palette →
  canvas, so the tab order is too. **(8)** Drag, click and Enter/space on a tile work as before; a drop or a double
  click still places the node at that point. A node added by **click or «Agregar nodo»** no longer cycles through six
  spots 40px apart (they landed on each other): `placeNewNode` centres it in the visible canvas (right of the palette,
  left of the 320px node panel, under the tool row) or on the nearest free cell of a grid one node + 24px apart, so it
  never overlaps a node. Saved and imported positions are untouched. The 11px caption is gone (`uiLegibility` table).
- 2026-11-29 — **Frontend: Cadena de valor, paso 2c (node panel, help and minimap of the «Lienzo» layout).**
  **(1)** The node panel is no longer a 320px card floating over the canvas: it is a 360px column docked to its
  right (`NodeSidePanel`, a 336px `Card` with a 12px inset, full height, scrolling inside), open only while a node is
  selected or a node form is open (`nodePanelContent`). The canvas gets narrower while it is open. It works the same
  in the diagram and **on the map** (before, the map could select a node but never showed its data); the create form
  opened by a double click or a drop now opens there too, no longer anchored at the click (`createAnchor` and
  `panelStyle` are gone). **(2)** Keeping the node in view: when the canvas changes width (panel opening or closing),
  when a node is selected and when one gets keyboard focus (`:focus-visible` only, so a click does not pan under the
  pointer), the view moves the least needed to keep it clear of the tool row, the palette and the panel
  (`revealArea`/`revealOffset`). Consequence seen in the tests: with few nodes at zoom 2, revealing one node can push
  another out of view; it comes back when focused or selected. The map resizes itself on the width change
  (`map.resize()` from a `ResizeObserver`, MapLibre also observes its container) and pans to keep the selected
  marker in view. MapLibre's zoom control moved from the top right (where the «?» now is) to the bottom right.
  **(3)** Unsaved changes: **there was no warning before this step** (the request assumed one); it was added here.
  Both panels report what differs from how they opened (`onDirtyChange`); another node, clearing the selection, the
  close buttons, another form and the version select ask through `DiscardChangesDialog` (*Seguir editando* first and
  focused, *Descartar cambios*). Project changes (which remount the editor) and the browser's own unload do not ask.
  A refused selection change bumps `selectionEpoch` so React Flow shows the kept selection again. Side fix:
  `NodeDataPanel`'s `dirty` had an operator-precedence slip (`canEdit && a || b`); it is now `canEdit && (a || b)`.
  **(4)** The always-visible help card is gone. A 40px «?» (`CanvasHelp`, outline button) sits in the right tool
  card after *Agregar nodo* (alone for who cannot edit, and on the map); its popover lists only what the person may
  do (`canvasHelpItems`, *solo lectura* footnote) and closes on Escape (focus back to «?») or a pointer-down outside,
  listened to in the **capture** phase because React Flow's pan handler stops the event. Alerts move left of the
  open popover. An empty diagram shows *Este diagrama todavía no tiene nodos.*, with *Agregar el primer nodo* only for
  who may edit (a different name from *Agregar nodo*, so tests and screen readers can tell them apart).
  **(5)** The minimap is folded by default behind a *Minimapa* button at the bottom right (`aria-expanded`), and
  stands 12px above it when open; the choice is kept per person in this browser (`valueChainMinimapOpen:<userId>`,
  `useLocalPreference`). The zoom controls lost the lock (`showInteractive={false}`); nothing depended on it (no
  `onInteractiveChange`, the editing permissions come from `editorGates`), and its label was removed from
  `flowAriaLabels`. **(6)** 1024×768 keeps the docked panel: the sidebar is a drawer there, so the canvas keeps 664px,
  about the same as 1280×720 (680px), and the tool row fits on one line at both (402px + 196px cards). Only where the
  editor body is under 1000px (`MIN_DOCKED_CANVAS` 640 + 360) does the panel float over the canvas, starting **under**
  the tool row so the row keeps its full width, at `z-20` (under the tool row and its popover, under the drawer's
  scrim); alerts, the minimap, its button and the empty message move left of it. The editor root is deliberately not
  `isolate`d: `Modal` has no portal, and isolating would put dialogs under the top bar. **(7)** Measured
  (`canvasLayout-browser.mjs`, palette open, share of the window free of the palette, panel closed → open):
  1440×800 66 % → 43 %, 1280×720 60 % → 35 %, 1024×768 76 % → 44 %; folded palette 74 % → 51 %, 71 % → 45 %,
  88 % → 56 %. The open panel costs 360px of canvas by design (it used to cover 336px of it).
- 2026-11-29 — **Frontend: Cadena de valor, paso 2d (diagram node card).** **(1)** The card went from 172×55 to
  **218px wide** and at least 78px tall (`NODE_SIZE` / `NODE_MIN_HEIGHT` in `canvasLayout.ts`, read by `EnerNode`;
  measured 78 or 95px): the name shows on up to two lines (`line-clamp-2`; **42 of 68** characters of a long name
  before the ellipsis, 15 before) with the whole name in `title` and in the node's `aria-label`; under it the type
  and the state as a compact 12px label (no 10px capitals), which wraps under a long type instead of cutting it.
  `NODE_SIZE.height` (96) is the tallest usual card, so estimates for a node not measured yet never fall short.
  The state colours moved unchanged from `EnerNode` to `NODE_STATE_STYLES` (`nodeCatalog.ts`) so their 4.5:1 is
  tested in both themes; the category colours only paint the icon tile and border (3:1, already tested). Removed
  nodes keep `opacity: 0.5` but are filtered out of the diagram (`visibleDiagram`). **(2)** Connection points: a
  32×32 transparent pointer area (`HANDLE_HIT_SIZE` = ⌈24 / 0.75⌉, so ≥ 24px on screen at the smallest first fit)
  around a 12px dot. The `in` point stays **under** the body handle (no z-index): its inner half still starts a
  connection *from* this node, as the rest of the body does, so pressing near the left edge never starts a reversed
  connection; the outer half, the drop and `connectionRadius` 45 are unchanged. Below zoom 0.75 (manual zoom) the
  areas shrink under 24px on screen. **(3)** First fit: `initialFitViewOptions` adds `minZoom` **0.75**
  (`INITIAL_FIT_MIN_ZOOM` = 9 / 12: the smallest node text, 12px, stays ≥ 9px and the name ≥ 10.5px). Only the fit on
  open uses it; *Ajustar la vista*, the zoom buttons and the wheel keep React Flow's 0.5–2, so a large network can
  still be seen whole (a 48-node network opens at 0.75 and the button fits it at 0.5). *Superseded 2026-12-03: the
  minimum zoom now follows the network's size (`canvasMinZoom`, see that day's entry).* The demo diagram fits at 0.93
  (1440×800), 0.77 (1280×720) and 0.75 (1024×768), so it still opens whole at the three sizes. **(4)** Sizes derived
  from the card: `NEW_NODE_GAP` 24 → **40** (two half handles + 8px, so the pointer areas of neighbours never
  touch); `FALLBACK_GRID` (nodes without a position) 220 × 140 → **266 × 138** (card + 48 / card + 42), moved from
  `DiagramCanvas` to `canvasLayout.ts` as `fallbackPosition`. **Saved and imported positions are never moved.**
  Example data with the new size (and the old one): seed `NEUQUINA_NODES` 0 overlapping pairs (min. horizontal gap
  32px: handle areas touch, do not overlap), `AUSTRAL_NODES` 0, the CSV templates carry no position (they use the
  fallback grid), the browser mocks 0; only the backend golden `version-get.json` has 4 nodes at (0, 0) — 6 pairs
  with any size; it is an API fixture, never drawn. Proposal, not implemented: if a saved diagram ever shows
  overlaps, offer an explicit «Ordenar diagrama» that lays out only what the person confirms, and space the seed's
  columns 260px apart (today 250). **(5)** The minimap needed no change (it draws the measured size). **(6)** The
  `valueChainEditor-browser` unsaved-changes step clicked the middle of «b», which the wider card puts under the
  docked panel, and asserted the kept selection as the question closed (a race): it now clicks near the corner and
  waits a settle.
- 2026-11-29 — **Frontend: Cadena de valor, paso 2e (the palette becomes the «Agregar nodo» menu; layout of option
  C).** **(1) The fixed palette and its drag are retired.** `NodePalette.tsx` is deleted, and with it the folded
  state (`useLocalPreference`, key `valueChainPaletteCollapsed:<userId>`: browsers that stored it keep a dead key,
  harmless and never read), the folded tooltips, the space it reserved (`PALETTE_WIDTH`, `paletteState`,
  `paletteRightEdge`, `ALERTS_LEFT`, `ZOOM_CONTROLS_CLASS`, the `palette` argument of `fitViewOptions`,
  `newNodeArea` and `revealArea`) and the drag from the palette to the canvas (`NODE_DRAG_TYPE`, `onDropNode`,
  the canvas's `onDragOver`/`onDrop`). No drag and drop handler is left; moving a node is React Flow's own drag.
  Kept: the grouping (`NODE_PALETTE_GROUPS` renamed `NODE_TYPE_GROUPS`), full names, icons and colours, and
  `placeNewNode`. **(2)** «Agregar nodo» (`NodeTypeMenu.tsx`) is a menu button at the bottom middle that opens the
  12 types upwards, grouped (`role="group"` named by its heading), 32px rows, scrolling inside past
  `addMenuMaxHeight` (never past the top tool row; at 1280×720 all 12 fit, 509px). Keyboard as the
  `ProjectSwitcher` menu: Enter/space/click open on the first type, ArrowUp/ArrowDown on the button open on the
  last/first, arrows wrap, Home/End, Escape closes with the focus back (and stops there, so the canvas does not also
  clear the selection), Tab and an outside click (capture phase, as in `CanvasHelp`) close. Choosing a type opens the
  create form on it; the position (`newNodeArea` → `areaCenter` → `placeNewNode`) is worked out when the type is
  chosen and used when the form is sent. The focus goes to the form's first field, which is *Tipo* (literal
  reading of "primer campo"; moving it to *Nombre* when the type comes from the menu is a one-line change in
  `NodeFormPanel` if preferred). While the form is open the button reads «Cancelar» (as before); it goes through
  `guardPanel` and returns the focus to «Agregar nodo». **(3) Double click:** the simplest option was kept — it
  opens the same form at the clicked point with the focus on *Tipo*, the type selector inside the panel (it starts
  on *Pozo*, the form's existing default; the form's fields were out of scope). No second menu at the pointer.
  **(4) Layout (option C):** version + «+» top left, *Diagrama/Mapa* top middle, «?» top right, zoom bottom left,
  «Agregar nodo» bottom middle, *Minimapa* bottom right (`CANVAS_CONTROL_SLOTS`, `data-slot` on each card). Both rows
  are `TOOL_ROW_GRID` (`minmax(max-content,1fr) auto minmax(max-content,1fr)`): the middle is centred when the sides
  leave room and pushed aside otherwise — measured: centred at the three sizes with the panel closed and at 1440×800
  with it open; pushed right (never overlapping) with the panel open at 1280×720 and 1024×768 (canvas 680/664px).
  A bottom clearance (`CANVAS_BOTTOM_CLEARANCE`, 72px) joins the top one in the first fit, the reveal area and the
  new-node area. The bottom row is centred left of an overlaying panel (`right: rightInset`). The projection switch
  moved to the bottom middle on the map (no «Agregar nodo» there), MapLibre's zoom to the bottom left, and its
  attribution is `compact` (expanded it met the projection at 1024×768 with the panel open). The «?» lost its card
  partner and has its own card. The empty-diagram card lost its *Agregar el primer nodo* button (the bottom
  «Agregar nodo» sits right under it); its hint names the button and the double click. **(5) Top bar title:** for
  `/editor`, `TopBar` shows «Cadena de valor» at the left, where the trail would go, as the h1
  (`topBarTitleFor`, `sr-only md:not-sr-only`, so it stays the h1 below `md` where the trail hides); the editor's
  hidden h1 is gone. The document title keeps the module title «Mapa de la Cadena de Valor». **(6) Tab order:**
  version → «+» → Diagrama → Mapa → «?» → «Agregar nodo» → canvas (nodes, zoom, minimap) → panel: the bottom row is
  before the canvas in the DOM so a long diagram does not stand between the keyboard and «Agregar nodo».
  **(7) Measured** (`canvasLayout-browser.mjs`, panel closed): canvas 77 % of the window at 1440×800, 74 % at
  1280×720, 92 % at 1024×768 — all of it free of a palette (before: 66 % open / 74 % folded at 1440×800, 60 % / 71 %
  at 1280×720); 73 %, 70 % and 87 % free of every floating card. Without the palette's left padding the demo
  diagram's first fit went up from 0.93 to 1.13 (1440×800) and 0.77 to 0.98 (1280×720).
- 2026-11-29 — **Nodos duplicados por importar CSV: avisos en el front, sin cambio de backend.** (1) El importador
  sigue agregando sin controlar nombres (sin `identity`, cada fila es un nodo nuevo), y las plantillas *nodos y
  conexiones* y *con economía* traen los mismos dos nodos: importar las dos, o el mismo archivo dos veces, duplica.
  Validar nombres repetidos en el backend queda **como decisión del equipo**; hoy solo avisa la pantalla, y un
  cliente de la API no ve nada. (2) Al pulsar *Importar*, la ventana relee el diagrama (`diagramApi.get`) y compara
  por nombre normalizado (`utils/nodeMatch.ts`: trim, espacios colapsados, sin mayúsculas) y `type.nodeType`; los
  `REMOVED` no cuentan. Con coincidencias, con `SCENARIO` sobre una versión con nodos, o si no pudo leer la versión,
  pide *Cancelar* / *Importar igual*. El texto de economía sigue al backend: `EconomicService.saveIn` reemplaza entera
  la configuración del «Escenario base» y `VersionNodeCsvImportService.withNodeProfiles` deja solo los perfiles de los
  nodos importados. (3) Tras un resultado incierto (cancelado, red, timeout, `5xx`) relee la versión y lo dice; el
  servidor puede terminar después del cancel, así que «todavía no aparecen» no es un visto bueno. (4) Grilla de
  respaldo del editor (`fallbackLayout`): empieza debajo de los nodos con posición; el orden es el del servidor
  porque **`DiagramNodeDTO` no trae fecha de alta** (ordenar por fecha pedía exponer `createdAt`, cambio de backend
  fuera de alcance), y cada repetición de nombre y tipo va a un bloque de filas posterior, así que dos lotes iguales
  quedan uno debajo del otro. Solo visual; no se guardan posiciones.
- 2026-11-29 — **Cambio de contrato del importador CSV de nodos: `409 DUPLICATE_NODES_IN_VERSION` y
  `allowDuplicates` (a validar con el equipo).** `POST /version/{id}/nodes/import` ahora rechaza todo el archivo,
  antes de guardar nada, si alguna fila `NODE` repite por nombre (sin mayúsculas ni espacios de más, incluido el
  espacio no separable) y `type.nodeType` un nodo que la versión muestra (`REMOVED` no cuenta). Responde `409` con
  `data = {code, duplicateCount, duplicateNames (≤ 5)}` y un mensaje en español; con `?allowDuplicates=true` importa
  como antes. **Es un cambio de comportamiento para cualquier cliente de la API** (antes las copias entraban sin
  aviso): el seed (`docs/examples/seed-local-demo.mjs`) no usa el importador y no necesitó nada. Decisiones:
  (1) la comparación corre después de validar el archivo, así los errores `400`/`403` se ven primero; (2) una fila
  con una `identity` que la versión ya tiene **sigue rechazándose con `400`** (no reemplaza ni cuenta como
  repetida); una `identity` nueva con nombre y tipo repetidos sí cuenta; (3) **el alta manual de nodos no cambia**:
  `POST /version/{id}/node` no compara nombres; (4) sin índice único ni migración: el snapshot es N:M. El front
  manda el parámetro solo tras *Importar igual* sobre un aviso de repetidos. Tests: `VersionNodeCsvImportDuplicatesTest`
  comparte a propósito la configuración de `VersionConnectionIdentityTest`; una configuración nueva sumaba un
  contexto de Spring y el desalojo de la caché tiraba las tablas de la H2 `enerscope` compartida (46 errores en
  `NodeCreateAccessHttpTest`): fragilidad previa de los contextos `create-drop` sobre la misma base.
- 2026-11-29 — **Formulario de nodos de Cadena de valor, paso 3a (solo front).** (1) Campos de 40 px con
  `density="compact"`; sin pedirlo, `TextField` genera el mismo marcado que antes. Los nombres de etiqueta no se
  acortaron: las que no entran en media columna llevan `wide` en `nodeCatalog.ts` (medido en Chrome con la fuente de
  macOS; con otra fuente conviene revisarlo, y «Riqueza del gas (0–1)» es la de menor margen: 142 de 147 px). (2)
  **«Cancelar» de abajo al centro, quitado:** con el pie fijo quedaban dos; ahora «Agregar nodo» sigue visible con el
  formulario abierto y elegir otro tipo arranca un formulario nuevo (pregunta si había datos). (3) **Cambio de tipo:
  se conserva todo lo escrito**, sin diálogo: `buildNodePayload` solo envía los campos del tipo elegido; los que
  comparten clave (p. ej. longitud, consumo de gas) pasan al nuevo tipo y el resto reaparece al volver. (4) El botón
  de enviar solo se deshabilita sin nombre (o guardando); con la curva inválida se puede pulsar y ahí se muestra el
  error. (5) El nodo creado se reconoce comparando el diagrama recargado con los ids anteriores (el contrato no
  cambió). (6) Un guardado que falla deja el formulario como estaba; el mensaje sigue saliendo sobre el lienzo.
  (7) **El scroll del alta de Pozo a 1280×720 no bajó** (603 → 625 px) aunque el contenido pasó de 1233 a 1109 px:
  encabezado y pie fijos dejan 484 px visibles. Lo reduce el plegado del paso 3b.
- 2026-11-29 — **Pendiente: «Residuos contaminantes» (planta de tratamiento) no se persiste.** El formulario lo pide
  y lo envía, pero la entidad no lo guarda y `VersionService.typeAttributes` devuelve siempre `0.0`
  (`not persisted on the entity`): al editar, el valor escrito no vuelve. Requiere backend (columna y migración) o
  quitar el campo; en el paso 3a no se tocó.
- 2026-11-29 — **Pendiente para el paso 3b:** validación por campo y errores del servidor en el panel (hoy
  Riqueza del gas fuera de 0–1 responde `500`), secciones plegables, y el enlace a Escenarios **junto con** la
  protección al navegar: el editor no avisa si se cambia de pantalla con el formulario a medias.

- 2026-11-29 — **Formulario de nodos de Cadena de valor, paso 3b (solo front).** (1) **Solo se valida lo ya
  definido:** nombre obligatorio, Riqueza del gas 0–1 (`@DecimalMin/@DecimalMax` en
  `backend/.../node/model/extraction/Well.java`; en el alta/edición salta recién al persistir y responde `500`), la
  curva y «es un número» (vacío sigue enviando `0`). (2) **Reglas del backend encontradas y NO aplicadas en el
  front, a decidir:** duración del mantenimiento ≥ 0 (`NodeService.applyMaintenanceDuration`, `400`); nombre de
  hasta 320 caracteres (`BaseNode.name`); y en `ScenarioOperations.prepare` (valores de operación de escenarios, no
  el alta/edición de nodos): números ≥ 0, enteros exactos en campos `int`, estado válido y nombre ≤ 320. Los DTO de
  nodo no tienen anotaciones de validación y las migraciones no tienen `CHECK` sobre nodos. (3) **Navegación:** el
  router ya es un data router, así que se usa `useBlocker`. No cubre cambiar de proyecto en `/editor` (no navega,
  remonta el editor): para eso la pantalla registra una guarda que `selectProject` consulta. Para que «Crear
  proyecto» desde la barra superior no desmonte el formulario, `EditorPage` ya no muestra «Cargando proyectos…» si
  ya hay un proyecto activo. La misma protección cubre el nombre/estado sin guardar del panel de datos. (4) **Cerrar
  sesión o perder la sesión no está protegido** (la ruta protegida desmonta el editor; no se probó). (5) La fecha de
  puesta en marcha escrita a medias no se marca (no es un campo numérico). (6) El botón de enviar solo se
  deshabilita guardando. (7) Alta de Pozo a 1280×720: contenido 815px y scroll 331px con «Operación y
  mantenimiento» plegada (1125 / 641px abierta; antes 1109 / 625px). (8) **«Residuos contaminantes» sigue
  pendiente:** la nota anterior vale; el campo sigue visible en Planta de tratamiento y no se tocó.

- 2026-11-29 — **La barra superior ya no crea proyectos (solo front).** Reemplaza lo dicho sobre *Crear proyecto* en
  la entrada del 2026-11-28 (paso 2a, punto 2) y en el paso 3b, punto 3. (1) El selector solo elige; una
  organización sin proyectos muestra el texto y, para quien puede crear, el enlace *Ir a Proyectos* (`/projects`).
  El enlace no preselecciona la organización en *Nuevo proyecto*, y un proyecto creado ya no queda activo solo: se
  elige en el selector (o con *Ver versiones* en la tabla). (2) La creación queda en **Proyectos**. **Inicio
  conserva su *Nuevo proyecto*** (tarjeta principal sin proyectos y *Accesos rápidos*), con el mismo
  `NewProjectModal`: no se tocó; queda a decidir si también se quita. (3) *Proyectos* muestra *Nuevo proyecto* a
  cualquiera, sin control en el front; el permiso lo aplica el backend (miembro de la organización o admin de
  plataforma). (4) **Sin permiso hoy no se llega a ver:** las organizaciones sin proyectos salen de
  `useMyOrganizations` (las propias, o todas para un admin), justo donde se puede crear. La condición
  `canCreateProject` se conserva y está testeada con grupos armados a mano. (5) **`EditorPage` mantiene
  `isLoading && !activeProject`:** no servía solo para el alta. `useGuardedProjectAccess` pide `reload()` ante un
  `403` de `/access`, y ese `403` queda en caché; desmontando el editor en cada recarga, se repite en bucle.

- 2026-11-29 — **Tanda A de pendientes cortos (front y configuración).** (1) **Reemplaza el punto (2) del paso 3b**
  para dos reglas, ya aplicadas en el formulario de nodos: duración del mantenimiento ≥ 0
  (`NodeService.applyMaintenanceDuration`) y nombre de hasta 320 caracteres (`BaseNode.name`,
  `V2__create_nodes.sql`). El nombre se cuenta en caracteres, como la columna (un emoji cuenta uno), y sin recortar
  espacios porque se envía tal cual. Las de `ScenarioOperations.prepare` siguen sin aplicar. El nombre editado
  desde el panel de datos del nodo (`NodeDataPanel`) no pasa por estas reglas. (2) La sección del formulario de
  escenario se llama *Inversión* en pantalla (`sectionLabels`); el identificador sigue siendo `Inversion`.
  (3) **Se quitaron los dos hooks `PreToolUse` de `.claude/settings.json`** (`graphify hook-guard search` y
  `read`): apuntaban a un ejecutable en la máquina de una persona y fallaban en las demás. Quien use graphify puede
  configurarlo en `.claude/settings.local.json`, sin versionarlo. Las reglas de graphify de `CLAUDE.md` no se
  tocaron.

- 2026-11-29 — **Tanda B: scripts de navegador reparados (front y docs).** (1) Cada script levanta su propio Vite y
  su Chrome con `tests/browserHarness.mjs`, en **5231** por defecto; 5173, 5432, 8080 y los puertos ocupados se
  rechazan, y `APP_URL` también (salvo en `routes-live`, que necesita un stack real). **El proxy `/api` de
  `vite.config.ts` apunta al backend local**, así que el helper lo desvía a un puerto muerto: un pedido sin simular
  ya no puede llegar a una base. Además usa su propia caché de dependencias, para no reescribir la de un Vite de
  desarrollo abierto. (2) `npm run test:browser` los corre todos; no forma parte de `npm test` ni de CI. Playwright
  sigue sin ser dependencia del proyecto. (3) Las API simuladas siguen en cada script: solo se comparten el
  arranque, `/access` y el resumen de un escenario. Unificar el resto exigía reescribir casos que ya pasaban. (4)
  **Bug de la app, sin arreglar (fuera de alcance):** en `CashFlowChart.tsx` y `OperationalResults.tsx` el tooltip
  se cierra ante cualquier `scroll`; al enfocar con teclado una barra fuera de pantalla, el scroll que provoca el
  propio foco lo cierra y no se ve ningún valor. En `OperationalResults` se infiere del mismo código; el caso
  marcado de `results-browser.mjs` ejercita el gráfico de flujo de caja, y va a fallar cuando se arregle. Una
  salida posible: reubicar el tooltip de foco al hacer scroll en vez de borrarlo. (5) `sidebarLayout-browser.mjs`
  ya se corrió y pasa; la nota que decía que nunca se había corrido quedó corregida. (6) **CI, a decidir:** no se
  tocó `.github/workflows/`. Recomendación: un job aparte y no obligatorio, primero con `formInputs` y
  `projectScoping`; sumar `valueChainEditor` (35 s locales, 50 s con la CPU 4 veces más lenta, 12 esperas por
  tiempo fijo) cuando el job lleve un tiempo estable.

- 2026-11-29 — **Tanda E: cortos del editor (solo front).** (1) **Nombre en el panel de datos:** usa `nameError` de
  `nodeFormRules.ts`, la misma regla y los mismos textos que el formulario; reemplaza lo dicho en la tanda A sobre
  que `NodeDataPanel` no pasaba por ellas. Como en el formulario, se cuenta lo escrito sin recortar (el panel sí
  recorta al enviar, así que 320 caracteres más un espacio final se rechazan). **Diferencia con el formulario:** el
  error se ve mientras se escribe, no al salir del campo, porque acá *Guardar* queda deshabilitado y sin el mensaje
  no se sabría por qué. (2) **Tooltip de gráficos:** reemplaza el bug anotado en la tanda B. La lógica quedó en
  `hooks/useChartTooltip.ts` y `utils/chartTooltip.ts`. Ante un scroll, el tooltip de teclado (`:focus-visible`)
  sigue a su barra y se oculta mientras esté fuera de la ventana; el del mouse se cierra como antes, también tras un
  clic que deja la barra enfocada. `resize` sigue cerrando ambos. (3) **Cerrar sesión con cambios sin guardar:**
  pregunta con `DiscardChangesDialog` en *Cadena de valor* y en la *Configuración de escenario*, con el registro de
  guardas de siempre (`guardLeave`, que avisa si lo que se cierra es la sesión). En la configuración, la guarda solo
  actúa al cerrar sesión: la navegación y el cambio de proyecto siguen con su aviso en pantalla. Los demás
  formularios de la app no tienen esta protección. `AuthProvider.logout` ahora cierra la sesión en pantalla aunque
  falle el pedido (los tokens ya se borraban). (4) **Sesión vencida: solo se agregó el aviso** *Tu sesión venció.
  Volvé a iniciar sesión.* en el login. **Lo escrito se sigue perdiendo.**
- 2026-11-29 — **Pendiente, a decidir: sesión vencida.** Hoy: token de acceso de 60 min y de renovación de 30 días,
  sin estado en el servidor; `api/client.ts` renueva una vez ante un `401` y, si falla, borra la sesión,
  `ProtectedRoute` lleva al login (sin recordar la pantalla) y el editor se desmonta sin preguntar. Solo ocurre al
  hacer un pedido. Opciones: **(a)** volver tras el login a la pantalla donde se estaba (chico, ½ día; no recupera lo
  escrito); **(b)** guardar un borrador local del formulario de nodos y ofrecer recuperarlo (medio, 2–3 días; hay que
  resolver a qué usuario, versión y nodo pertenece, cuándo caduca y qué pasa si el nodo cambió; la configuración de
  escenario aparte, 1–2 días); **(c)** iniciar sesión en un diálogo sobre la pantalla, sin desmontarla, y reintentar
  el pedido (grande, 3–5 días; toca interceptor, `AuthProvider` y rutas, y debe exigir el mismo usuario). **Además,
  detectado y sin cambiar:** (i) el interceptor y `AuthProvider.refresh` borran la sesión ante *cualquier* error al
  renovar, también uno de red o un `500`, y en el primer caso el aviso dirá que venció; (ii) si no hay token de
  renovación guardado (p. ej. se cerró sesión en otra pestaña), un `401` no avisa nada y la pantalla queda como si
  hubiera sesión, con errores; (iii) el aviso no sobrevive a recargar el login.

- 2026-11-29 — **Tanda F: validaciones de conexiones.** (1) **Se rechazan** (alta, edición e importador; `400` con
  `data.code`): autoconexión, arista repetida (mismo origen y destino) y extremos que no son nodos de la versión,
  incluidos los `REMOVED`. La regla vive en `VersionService.assertValidEndpoints` y corre antes de tocar el snapshot.
  **Los extremos se comparan por id de fila, no por `identityId`:** un id viejo (del padre en una rama, o anterior a
  un clone-on-write) se rechaza en vez de traducirse. El alta con un nodo inexistente pasó de `404` a este `400`.
  (2) **Pares de tipos y ciclos: decidido solo advertir.** La API sigue guardándolos y el simulador sigue
  rechazando lo que no puede procesar. El import devuelve `warnings` en el nivel superior de la respuesta (`data`
  es un número y no cambió de forma). El editor avisa cuando una conexión nueva cierra un ciclo. El alta manual por
  API no devuelve advertencias. (3) **La regla de pares tiene una copia en el backend** (`ConnectionRules`), atada a
  la del front (`ALLOWED_CONNECTIONS`) por `backend/src/test/resources/connection-rules.json`, que comparan un test
  de cada lado. Se prefirió a que el front pidiera la regla por API (el editor la necesita antes de dibujar) o a
  que un test leyera el código TypeScript. (4) **`;`:** se detecta en el encabezado antes de parsear, en cliente y
  servidor. `utils/csvImport.ts` (usuarios) no cambió. (5) `POST /nodes/connections` (solo admin de plataforma, sin
  versión) sigue sin validar nada.
- 2026-11-29 — **Datos ya guardados.** No hay migración ni script. Las aristas que hoy incumplen las reglas siguen
  guardadas y se copian al ramificar (salvo las que apuntan fuera del snapshot del padre, que la rama ya
  descartaba). No se pueden volver a crear ni editar hacia otro valor inválido; borrarlas sigue permitido. El
  simulador sigue rechazando las repetidas y las que apuntan fuera de la versión.
- 2026-11-29 — **Pendiente, anterior a la tanda F y sin arreglar: el merge deja aristas colgadas.** Una conexión
  creada o editada en una rama apunta a las filas de nodo **de la rama**; `mergeSubVersionIntoParent` copia al padre
  la conexión, pero no reasigna sus extremos a los nodos del padre (que solo cambian si la rama los editó).
  **Reproducido** en H2 con un test temporal: tras agregar `B → C` en la rama y mergear, el padre tiene `A>B` y una
  arista con los dos extremos fuera de su snapshot. El editor la oculta (`visibleDiagram`), así que no se puede
  borrar desde la pantalla; el simulador responde `Invalid or duplicate connection`. Con la regla nueva, además,
  agregar a mano `B → C` en el padre **no** la detecta como repetida (los ids son otros). Arreglarlo exige reasignar
  extremos por `identityId` en el merge (como ya hace `VersionConflictService.remapEndpoint`) y decidir qué pasa si
  el padre ya tiene esa arista o no tiene uno de los nodos.

- 2026-11-29 — **Resuelto (backlog del importador CSV): «A qué escenario escribe el CSV».** Decisión: al **escenario
  por defecto** de la versión, sin cambio de backend, y la ventana muestra su **nombre real** (antes decía siempre
  «Escenario base», que engaña si ese escenario se renombró o se eliminó y se promovió otro). Reemplaza lo que las
  entradas anteriores dicen sobre el «Escenario base» como destino del CSV. (1) El nombre sale de
  `scenariosApi.list` (`defaultScenario`): el diagrama que se relee al pulsar *Importar* no trae escenarios y la
  advertencia se ve antes de ese clic, así que es **un pedido nuevo, uno solo al abrir la ventana** (también con
  archivos sin economía, porque la introducción lo nombra). (2) Sin nombre (carga, error, lista vacía o sin
  `defaultScenario`) el texto es neutro y no se bloquea nada. (3) No se relee al enviar: un cambio hecho con la
  ventana abierta no se refleja en el texto. (4) **Siguen como decisiones del equipo:** la plantilla con economía y
  qué hacer con un borrador pendiente al importar (responder `409` o borrarlo).

- 2026-11-29 — **Top bar y encabezados: propuesta C, en 4 tandas.** Decidido: el `h1` va en la página (como en
  *Inicio*), la barra muestra solo los niveles superiores y el editor es la excepción (su `h1` queda en la barra).
  **Tanda 1 (hecha): fallas de uso y accesibilidad, sin cambiar el patrón.** (1) La barra no desborda a 320px ni con
  zoom 200 %: cede solo el selector de proyecto; a 320px quedan unos pocos caracteres del nombre, que sigue completo en
  el tooltip y para lectores de pantalla. (2) Los estados de carga y error de *Configuración de escenario*, *Resultado
  de comparación* y *Equipo del proyecto*, y la carga de *Versionado*, tienen `PageHeader`. **Excepción a la regla
  del nombre genérico:** en *Equipo del proyecto* la lista de proyectos suele estar cargada antes que los integrantes,
  así que el título es el nombre del proyecto desde el inicio. (3) «Volver» dice su destino; no cambió ningún destino.
  La lista de escenarios de una versión ya no repite el nombre de la versión en el «volver» (está en el `h1`).
  **Quedan:** **tanda 2**, el patrón (mover títulos y cambiar qué muestra la barra y el breadcrumb); **tanda 3**,
  `h2`/`h3` y ritmo vertical; **tanda 4**, el `h1` de 18px del editor y el orden de encabezados. Sin tanda asignada:
  unificar los nombres *Simulación* / *Comparaciones*. **Visto y sin cambiar:** mientras `ProjectRouteGuard` espera la
  lista de proyectos (carga en frío de una ruta de proyecto) la pantalla es solo el `PageLoader`, sin `h1`; y en
  *Inicio* a 320px, con nombres largos, el título de la tarjeta *Escenarios* queda debajo del botón *Comparar*.

- 2026-11-29 — **Top bar y encabezados, tanda 2 (hecha): qué muestra la barra y el «volver».** (1) Desde `md` la
  barra enlaza los **niveles superiores** (`upperLevelsFor`), nunca la página actual ni el proyecto; en pantallas de
  primer nivel el centro queda vacío; el editor conserva su `h1`. `breadcrumbsFor` queda solo para el título de la
  pestaña. (2) El «volver» de `PageHeader` pasa a `md:hidden`: **su destino tiene que ser el último nivel de la ruta**
  (lo exige `headingStates.test.mjs`). Un enlace de volver con otra función va fuera de `PageHeader`: *← Volver a
  elegir escenarios* (comparación con error o ya no disponible; esos dos estados no suman el de `PageHeader` para no
  repetirlo) y *Volver a las versiones* (error de la redirección económica vieja). Se agregó el «volver» donde faltaba:
  equipo de una organización y carga de configuración de escenario y de resultado de comparación. El paso (*Paso 1 de
  2*) se ve en todos los anchos. (3) *Equipo del proyecto*: ese es el `h1` en todos los estados y el nombre del
  proyecto es el subtítulo; desaparece *Integrantes del proyecto*. Reemplaza la excepción anotada en la tanda 1.
  (4) **Nombres: manda el sidebar** (su `label` visible). **Quedan distintos, a decidir por el equipo:**

  | Barra / sidebar | Otro nombre del mismo módulo |
  | --- | --- |
  | *Escenarios* | *Configuración de escenarios* (`h1`, pestaña y «volver») |
  | *Simulaciones* | *Simulación de Escenarios* (nombre accesible y tooltip del sidebar, pestaña, «volver»); el `h1` de la versión dice *Simulación de escenarios* |
  | *Comparaciones* | *Comparación de Escenarios* (nombre accesible, tooltip y pestaña); el `h1` dice *Comparar escenarios* y el «volver», *Comparar otros escenarios* |
  | *Proyectos* | con el grupo desplegado la fila de la lista dice *Todos los proyectos* |

  La barra usa el texto visible, no el `fullLabel`; para pasar a los largos se cambia `moduleLabel` en
  `navItems.tsx`. *Escenarios de la versión* no es un módulo del sidebar. (5) **No se hizo** el `h1` durante la carga
  en frío de una ruta de proyecto (`ProjectRouteGuard`): cada pantalla titula distinto, y ponerlo ahí pide otra tabla
  de títulos por ruta o un título que cambia al cargar. **Quedan:** **tanda 3**, `h2`/`h3`, ritmo vertical, pestañas
  de *Historial y Resultados* y estilos de los `h2` de la comparación; **tanda 4**, el `h1` de 18px del editor y el
  orden de encabezados. Sin tanda asignada: unificar nombres y el título de la tarjeta *Escenarios* de *Inicio*, que a
  320px queda debajo de *Comparar*.

- 2026-11-29 — **Top bar y encabezados, tanda 3 (hecha): jerarquía y ritmo.** (1) Los `h2` y `h3` de bloque usan
  `blockHeading` (18px) y `subHeading` (16px) de `ui/headingClasses.ts`; al agregar uno, usar la clase (lo exige
  `headingHierarchy.test.mjs`, con la lista exacta de excepciones). La conclusión de una comparación bajó de 24/30px
  a 18px. **Excepciones:** los tres encabezados del editor (T4); la pantalla de ingreso (escala propia); el nombre del
  proyecto en el destacado de *Inicio* (30px, diseño de referencia); el rótulo de las tarjetas de cifras
  (`SummaryCard` y `OperationalResults`, 14px); el sobretítulo en mayúsculas de `UserDetailModal`; y un `h2`
  `sr-only` de *Comparaciones*. (2) *VAN Positivo / Negativo / Nulo* y su par *TIR anual* pasaron de `h3` a `p`.
  (3) Entre bloques de página, 24px. **En pantallas de hasta 760px de alto**, el encabezado de cada versión del índice
  de *Escenarios* usa `py-1.5`: con `h2` de 18/28 y 24px entre bloques, el índice de prueba pasaba a tener 37px de
  scroll a 1280×720. (4) Las pestañas de ruta son `ui/RouteTabs.tsx` (`nav` con enlaces y `aria-current`);
  comparten el aspecto con `ui/Tabs.tsx` (paneles) en `ui/tabClasses.ts`. (5) En *Inicio*, si no entran, *Comparar*
  y *Ver todos* pasan debajo del título de la tarjeta *Escenarios*; resuelve lo anotado en la tanda 1.
  **Queda para la tanda 4:** el `h1` de 18px del editor; el orden de encabezados del editor (`h1` → `h3` en
  `NodeDataPanel` / `NodeFormPanel`) y sus estilos; y los nombres de módulos. **Criterio decidido para la T4**
  (reemplaza el «a decidir por el equipo» de la tanda 2): la barra, el «volver» y la pestaña usan el nombre del
  sidebar (*Escenarios*, *Simulaciones*, *Comparaciones*) y el `h1` el más descriptivo.

- 2026-11-29 — **Top bar y encabezados, tanda 4 (hecha): cierra las 4 tandas de la propuesta C.** Resultado de las
  cuatro: la barra no desborda y las cargas y errores tienen `h1` (T1); la barra muestra solo los niveles superiores y
  el «volver» es para pantallas angostas (T2); `h2`/`h3` comunes y ritmo de 24px (T3). En la T4: (1) el `h1` del editor
  es de 18px semibold; no se encoge ni se parte: cede el selector. (2) En el editor, los títulos de *Datos del nodo* y
  *Agregar / Editar nodo* son `h2` (18px) y las secciones del formulario `h3` (16px). **La ayuda del lienzo usa una
  tercera clase, `popoverHeading` (14px)**: `blockHeading` agrandaba de forma notable el título de un popover de 320px.
  (3) **Nombres, decisión:** la barra, el «volver», la pestaña y el nombre accesible del sidebar usan el nombre del
  sidebar; el `h1`, el más descriptivo, en estilo oración. Los `fullLabel` quedan solo como tooltip, así que
  *Equipo del proyecto* y *Versionado* ya no incluyen el proyecto en su nombre accesible (sigue en el tooltip). Las
  pestañas de administración pasan a *Usuarios* y *Organizaciones*, y la del equipo de una organización a *Mis
  organizaciones · <organización>*. **Quedan distintos a propósito o a revisar:** el tooltip *Mapa de la Cadena de
  Valor*; los tooltips *Gestión de usuarios* y *Todas las organizaciones*; la fila *Todas* (con el grupo desplegado,
  su nombre accesible es solo *Todas*); la fila *Todos los proyectos*; los `h1` *Gestión de usuarios* y *Gestión de
  organizaciones*; *Mi perfil*, que no está en el sidebar. (4) En el resultado de una comparación, *Modificar la
  selección* no se encoge con un nombre sin espacios.
  **Tema oscuro: fuera de alcance, pendiente conocido.** No se cambió cómo se aplica (preferencia en `localStorage`).
  El caso «dark» de la tanda 2 en `topBarHeadings-browser.mjs` se dibuja en claro y quedó comentado así. No se hizo
  una revisión visual del tema oscuro. **También pendiente:** la carga en frío de una ruta de proyecto
  (`ProjectRouteGuard`) sigue sin `h1`.


- 2026-11-29 — **Frontend: el editor de Cadena de valor tiene la estructura de Inicio (opción P3).** Reemplaza dos
  decisiones: «el lienzo ocupa todo lo que está bajo la barra» (paso 2a) y la excepción de la propuesta C por la que el
  `h1` del editor vivía en la barra. (1) La barra ya no lleva títulos en ninguna pantalla (`topBarTitleFor` se borró).
  El editor usa `PageHeader` en un encabezado de 72px **sobre la columna del lienzo**; el panel del nodo conserva todo
  el alto. El título queda a 24px del borde de la columna: coincide con Inicio hasta unos 1568px de ventana; más ancho,
  Inicio centra su contenido (`max-w-7xl`) y el editor no, para que el título no se mueva al abrir el panel.
  (2) `<main aria-labelledby>` envuelve encabezado y lienzo; el panel (`aside`) queda al lado, no adentro. (3) **Costo
  medido:** el lienzo pierde 72px de alto y el primer ajuste baja cuando la red está limitada por el alto (diagrama de
  11 nodos: 0,975 → 0,853 a 1280×720; sin cambio a 1440×900). Para recuperar algo, el ajuste deja 68px por fila en vez
  de 72 (`FIT_CLEARANCE_TRIM`); las tarjetas ocupan 66, así que no hay más margen sin tapar nodos. `minZoom` no
  cambió. *Corrige el diagnóstico previo, que decía que el zoom no cambiaba: lo midió con un diagrama limitado por el
  ancho.* (4) Con menos de 600px de lienzo la fila superior pasa a dos líneas y *Minimapa* queda en ícono; antes, a
  320 y 375px, «Mapa» y «?» quedaban fuera de pantalla y *Minimapa* se pisaba con *Agregar nodo*. De paso: el panel
  flotante no supera el ancho de la ventana (medía 360px a 320) y la ayuda no se sale por los costados ni llega a la
  fila inferior (a 1280×720 pasa de 512 a 440px de alto como máximo y se desplaza adentro). (5) Pulido: zoom con el
  aspecto de las tarjetas flotantes (botones de 32px, **menos que los 36px de la fila de herramientas**, a propósito);
  nodo con `shadow-raise` y nombre `ink-800`; panel de datos con controles de 40px, texto de 14px y *Datos* como `h3`.
  El título de la ayuda sigue en 14px (`popoverHeading`). **Sin cambiar:** los botones `secondary` del panel de datos
  (Inicio usa `outline` para las acciones secundarias). Con la ayuda abierta en un lienzo muy angosto, las alertas se
  quedan sin ancho (ya pasaba). Tema oscuro: no revisado.
- 2026-11-29 — **Operating values are checked before simulating** (`simulator.SimulationParameters`, called from the `Simulator` constructor, so `freeze`, readiness and the worker all see it). Losses are percentages of the gas that passes: `lossPerKm × length` (pipeline), `lossPerMeter × length` (gathering network), `processWaste + gasConsumption` (compressor) and liquefaction `gasConsumption` must be 0–100; capacities, storages, lengths, loss rates, `mtpaRatio`, carrier `shipCapacity` and consumptions must be ≥ 0; `gasRichness` 0–1 (useful fraction of the gas; the simulator discards `100 × (1 − gasRichness)` percent as contaminant — this entry said 0–100 before calculation version 2). Before, a value out of range made a node hand on negative gas and the **next** node failed the annual check with `Invalid simulator quantity for node <uuid>` — reproduced for each of those parameters; 80 random graphs with values in range never failed. The message is `Invalid parameter <field> = <value> for node '<name>' (must be …)`, translated by regex in `frontend/src/api/errors.ts` and treated as a diagram reason. The annual check message keeps its prefix and now adds the node name, metric and values. `null` values are left to the simulator, as before. Labels in the editor still do not say that losses are percentages (e.g. *Pérdidas por metro* with a length in metres): worth a UI hint.
- 2026-11-29 — **Scenario readiness rules; saving still drafts, only simulating answers 400** (complements the
  2026-10-01 entry "Guardar persists incomplete editor strings…"). One source of truth, `ScenarioReadinessRules`
  (backend, pure): blocking — at least one income rule, and every node a rule uses operates within the horizon
  (useful life > 0, start-up not after 31 Dec of `startYear + years`); warning only — no costs, no investment assets.
  - **Saving keeps the 2026-10-01 behaviour**: `PUT …/configuration` answers `200`; any `ERROR` stores the draft, now
    reporting **every** missing item in `missing` `{section, path, message, severity}` (Spanish messages; `errors`
    keeps the blocking strings). Warnings alone publish. It never answers `400` for missing data.
  - **Simulating** (`POST …/scenarios/{s}/simulations`, also the version-level `evaluation-jobs`) answers `400`
    `SCENARIO_INCOMPLETE` with `data.missing`, after the earlier draft/structure checks.
  - `ScenarioDTO` gains `ready`, `readinessErrors` (ERROR items) and `readinessWarnings` (WARNING items), apart from
    `status`: a scenario simulated before the rules can be «Al día»/«Desactualizado» **and** «Configuración
    incompleta»; its results are kept, re-simulating is blocked. Comparisons' `ready`/`readinessErrors` come from the
    same `readinessOf` (only the reasons grew; the comparison logic is untouched, H13).
  - Not checked by the rules (on purpose, for now): the CSV importer (a `SCENARIO` row still imports; the shipped
    `plantilla-nodos-con-economia.csv` has no rule, so its scenario imports **not ready**), the version-level
    `PUT …/economics`, the legacy deterministic `POST …/economics/evaluations` (no UI uses it) and job retries (they
    repeat a stored input).
  - Frontend mirrors the field checks and rules in `economicDraft.ts` (`draftIssues`, `sectionState`: «Vacío» /
    «Incompleto» / «Completo»); the node rule reads `lifespanInMonths`/`startupDate` from the configuration's `nodes`.
    Keep both sides' messages and paths equal (`ScenarioReadinessRulesTest` / `economicDraft.test.mjs`).
  - New volume rules default their commercial unit to **Mt** (annual quantity), with the hint «Mt = millones de
    toneladas (cantidad anual)». Saved values and the NPV are unchanged; the unit is still shared per node and volume.
- 2026-11-29 — **Readiness A2: node items publish; the economics template is ready; the routes without the rules.**
  - `ReadinessIssue` gains `fixIn` (`CONFIGURATION` | `NODE`). The two node rules (useful life 0, start-up after the
    horizon) are `NODE`: they **no longer keep a save as the draft** — the configuration is published, the items are
    still reported in `missing`/`errors` and `readinessErrors`, the scenario is not `ready` and its simulation answers
    `400 SCENARIO_INCOMPLETE`. Readiness is computed when reading or simulating, so correcting the node is enough (no new
    save). Any `ERROR` of the configuration itself (General, Ingresos without rules, fields…) still keeps the draft.
    Decision (conservative): the field is additive; items computed by the screen without `fixIn` count as
    `CONFIGURATION`.
  - The `plantilla-nodos-con-economia.csv` template's SCENARIO row now carries one example income: a contract
    (`contracts[0]`) delivered by `gasoducto-1`, `OUTPUT_VOLUME` priced per **Mt** (`conversions` with
    `SIMULATOR_UNIT → Mt`, factor 0.000001) and its `TAXABLE` treatment. The SCENARIO row has no node rules of its own;
    a contract is the only way the row carries a volume income without changing the format. The imported «Escenario
    base» is ready (only the two warnings). The other SCENARIO fixtures of the tests are for other purposes and were
    not changed; none would leave a ready scenario (see the A2 report).
  - Nobody in the frontend calls the version-level `PUT …/economics/configuration` (`economicsApi.save` is unused)
    nor the legacy `POST …/economics/evaluations` (`economicsApi.evaluate` is unused); only backend tests do
    (`EconomicServiceTest`, `EconomicControllerTest`, `BrokenGraphScenarioTest`, `ScenarioLifecycleTest`,
    `PostgreSqlEconomicIT`, `ScenarioComparisonHttpTest`) and the manual script `frontend/tests/routes-live-browser.mjs`
    reads `GET …/economics/evaluations`. Neither was changed. To retire the legacy POST: move those tests to
    `evaluation-jobs`/`scenarios/{s}/simulations`, remove `economicsApi.evaluate`/`save`, then the endpoint and
    `EconomicService.evaluate`.
- 2026-11-29 — **CSV importer: «Resultado incierto» after an import that did finish (tanda B).** Seen on enerscope.org:
  30 nodes + 29 connections + SCENARIO into an empty version answered a 5xx («El servidor no pudo completar…»), but
  the nodes were saved. Diagnosis:
  - **Front.** `classifyImportFailure` calls the result `uncertain` on a cancel, no HTTP status (network, or the axios
    timeout of `importVersionNodesCsv`, **180 s**) or any status ≥ 500 (a proxy's 502/504/524 included). Until now it
    read the version **once**, right away, and left the import button enabled.
  - **Deploy (read only, nothing changed).** browser → Cloudflare Pages Function `frontend/functions/api/[[path]].js`
    (plain `fetch` to Lightsail, no timeout of its own; a failed fetch becomes its own 502) → AWS Lightsail container
    service public endpoint → Spring Boot. No nginx, no Tomcat/Hikari query timeout in `application.properties`. The
    repo sets **no** request time limit; the effective one is the platforms' (Cloudflare's proxy limit, ~100 s, and
    the Lightsail endpoint's load balancer, believed to be ~60 s; neither is configurable from the repo nor verified
    here). Both are below the client's 180 s, so the client timeout is **not** raised.
  - **Backend.** `VersionNodeCsvImportQueryBudgetTest` (H2 and PostgreSQL IT) imports that reference file: **371
    statements before** (372 on PostgreSQL), all linear — ~12 inserts per node (`base_node`, subtype, type, graph,
    investment cost, `versionxnode`, `node_change` + an `update node_change` for the unidirectional `@OneToMany`), ~4
    per connection, ~25 selects in total, 2 flushes (`lockScenario` flushes and refreshes the version only the first
    time). No N+1 reads, no snapshot rewrites, no repeated validation. Local time ~280 ms (H2) / ~490 ms (PostgreSQL in
    Docker); in production each statement is a round trip to a database outside the container, so latency × ~370
    is what grows.
  - **Fix.** `hibernate.jdbc.batch_size=50` + `order_inserts` + `order_updates` (ids are Hibernate-generated UUIDs,
    so batching applies): **29 statements** (30 on PostgreSQL), ~345 ms on local PostgreSQL. App-wide setting; the
    full suites stay green. The budget test fails above 50. Not done: `reWriteBatchedInserts=true` on the PostgreSQL
    URL (deploy config, would cut batches to one multi-row insert); `@JoinColumn(nullable = false)` on
    `Version.nodeChanges`/`connectionChanges` to drop the 59 `update … set node_changes_id` (mapping change, review
    other writers first); running the import asynchronously with a job id (contract change).
  - **Front fix.** After an uncertain result the window reads the version right away and every 3 s for 60 s
    (`waitForImport`), compared with the read made right before sending (`baselineRef`). «Landed» = at least
    `nodeCount` more visible nodes **and** every NODE row matched by name and type (the import is one transaction).
    Found → the usual result plus «terminó después de la espera» (server warnings unknown). Not found → stage
    `uncertain`: only «Comprobar de nuevo» (one more read) and «Cerrar»; to import again the modal has to be closed
    and reopened. Without a baseline (the version could not be read before sending) it reads once and never claims
    success. Closing the window aborts the reads.
  - **Texts trimmed** (same tanda): intro in one sentence, `TEMPLATES_HELP` removed, «solo agrega» + «no hay
    deshacer» in one warning (`no-undo` id gone), «Importando… no cierres esta ventana.», the repeated-nodes
    confirmation keeps one paragraph (the SCENARIO one stays only when nothing repeats), the result drops «El archivo
    traía…» and shortens the economics note.

- **2026-11-29 — Simulaciones, pantallas 2 y 3 (tanda C, frontend only).**
  - The evaluation screen has **no state line**: it was read on mount and went stale. With it went its «La base cambió:
    revisá este escenario.» suffix; the simulation list of the version still shows that notice for *Desactualizado*.
  - `onJobSettled` refreshes the page through its own counter, **not** `refreshToken`: that one also restarts the runs'
    polling. It fires only for a transition seen by the mounted card, which lives on *Historial*; a run that ends while
    *Resultados* is open is not reported (switching tabs does not re-read the evaluations, as before).
  - Round counts are written with `roundsLabel`. The `rondas` unit column of the CSV exports is data and stays.
  - `ProbabilisticResults` still shows the whole seed (inside «Datos de la ejecución» and per round); only the run cards
    shorten it.

- **2026-11-29 — Simulaciones y Comparaciones (tanda D).**
  - **Choosing the simulation (decision 1).** A comparison item takes an optional `evaluationId`. It must be one of that
    scenario's (`404` otherwise, before any `400`); without it nothing changed: the latest one, which must be up to date.
  - **An explicit stale simulation is not refused (decision 2).** It is compared and reported per item as
    `STALE_EVALUATION`. Naming the latest one explicitly counts as explicit. **V29** (`stale_when_saved`) was needed: a saved
    comparison is recalculated on every read (the result screen reads it right after saving), so without storing it the
    warning would be lost, and recomputing it on read would turn old comparisons stale after later edits.
  - **`DIFFERENT_ROUND_COUNT` (decision 3).** Raised whenever the compared simulations' round counts differ; a deterministic
    one counts as 1 round, so it can appear together with `MIXED_EVALUATION_MODES`.
  - To let the selector warn before comparing, the evaluation **list** says `upToDate` per entry (the scenario is frozen
    once per request).
  - The selector is only on **selected** tiles: each history entry carries a whole saved result.
  - *Modificar la selección* does not carry the chosen simulations: it starts from *Última*.
  - The **Simulaciones index** reads `GET /comparisons/scenarios`, which now filters by per-version view access (no role
    loses anything today: whoever has `VIEW_PROJECT` can view every version) and adds `configured`/`draftPending` so
    *Simular* gives the same reason as the version's list. It does not poll.
  - **Its cost** (7 statements per scenario, 16 fixed) was kept: each scenario's readiness and freshness are the same work
    the per-version scenario list already does. It also loads every evaluation and job of each scenario, snapshots
    included. If long histories make it slow: read only the latest evaluation and job per scenario in two batch queries,
    batch configurations and drafts, and freeze each configuration once for both readiness and freshness. Not done here.
- **2026-11-29 — Cost of editing and deleting nodes (tanda E).** Measured with `VersionEditCostTest` (30 nodes, 29
  connections, 3 configured scenarios; statements are JDBC statements, a batch counts as one).
  - **Corrections to the earlier analysis (H8).** (1) `getDiagram` has **no N+1**: 3 statements, the eager `@OneToOne`
    come by join. No `@EntityGraph` or batch-fetch property was added. (2) The editor never made k `DELETE` of
    connections plus a `DELETE` of the node: that was `useDiagram.deleteNode`, which nothing called (removed now, with
    `diagramApi.deleteNode`). «Eliminar» is one soft-delete `PATCH`. So `?withConnections` was **not** added; the
    `DELETE` endpoint already accepts a node with connections and leaves them. (3) The reload after a write never
    covered the canvas: the canvas spinner shows only while there is no diagram.
  - **Statements, H2 / PostgreSQL, unchanged by this batch:** diagram 3 / 3; edit own node 8 / 9; edit inherited node
    29 / 89; soft delete 7 / 8; `DELETE` node 10 / 11.
  - **Front, requests before → after:** edit node 3 → 3 (the third reads the edited node, whose data did change;
    `PATCH` answers with the entity, not the detail shape); delete 5 nodes 10 → 6, or 15 → 6 with another node
    selected; delete a connection with a node selected 3 → 2.
  - **`remap`** no longer parses or rewrites a configuration or draft that does not contain the old id.
  - **Node and connection snapshots stay `List`.** An inherited edit deletes and reinserts both join tables (30 + 29
    rows, 4 batched statements) and takes about 45 ms in all on PostgreSQL without JIT. Moving to `Set` changes
    `VersionService`, `VersionConflictService`, `ScenarioReferenceService.remap` (which replaces by index), the order
    of the arrays in the JSON and their tests, for little gain. Reconsider with versions of hundreds of nodes.
  - **PostgreSQL JIT.** In a database without planner statistics every operation took about 920–1000 ms; with
    `jit=off`, `getDiagram` 924 → 8 ms, inherited edit 1002 → 47 ms, the rest about 10 ms. After `ANALYZE`, with JIT on,
    `getDiagram` took 9.6 ms (one sample). The node query joins every `JOINED` subclass. No configuration was changed;
    it is for the team to decide (`ALTER DATABASE … SET jit = off`, `ALTER ROLE …`, or the JDBC URL parameter
    `options=-c%20jit=off`).
  - **89 vs 29 statements** (inherited edit): `lockScenario` refreshes the version with `PESSIMISTIC_WRITE`; the
    refresh joins connection changes and their connections, and on the PostgreSQL dialect Hibernate uses follow-on
    locking (`HHH000444`): one `SELECT … FOR UPDATE` per loaded row (2 + 29 + 29). It grows with the history. Pending:
    lock only the version row. It touches concurrency, so it needs its own change and concurrency tests.
  - **Fixed: orphan `EDIT` after deleting an edited node.** The filter matched `changedNode`; the snapshot holds the
    `resultNode`. Now the history keeps one `DELETE` of the replaced row. The edited row is **not** deleted:
    connections have a foreign key to it and, after a merge, another version may hold it.
  - **Pending, seen by reading the code, not reproduced:** (a) the `ADD` filter of `deleteNodeFromVersion` also
    matches `changedNode`, which an `ADD` leaves null, so `ADD` + `DELETE` both stay; (b)
    `deleteConnectionFromVersion` has the same two filters; (c) the editor's soft delete (`updateNodeBasics`) records
    no change and edits the row in place, so a merge would not carry that delete, and a row shared after a merge
    changes for both versions.
- **2026-11-30 — Four fixes (tanda F): scenario date, empty version, node form, comparison selection.**
  - **Scenario `lastModified` includes the economic configuration** (contract change). The configuration and drafts are
    other tables, so `ScenarioDefaults.touch` runs a JPQL update of `last_modified` only: saving the managed `Scenario`
    would write every column and could undo a concurrent rename or logical delete, since the entity is loaded before the
    version lock. Checked first: `status` (`ScenarioStatusService` ignores `lastModified`), readiness and the
    concurrency token do not derive from it. Called on publish (`EconomicService.saveIn`), on both draft saves and on a
    discard that drops something. Not called by `ScenarioReferenceService.remap` (a node edit, not a configuration
    save). Any new writer of a scenario's configuration must call it.
  - **A root version in a project with versions** needs no new role: it requires `MANAGE_PROJECT`, and whoever has it
    passes every version check without a `VersionMember`. The other members get their project permissions on it; the
    version roles of other versions are not copied. The front offers *Sin versión padre* only with
    `canCreateRootVersions`. With several roots, home keeps showing the oldest one.
  - **Node form: required = what the node needs to hand gas on** (useful life, capacities, MTPA ratio). Lengths, losses,
    process consumption, load and travel times and gas richness stay optional, because 0 means something there; the
    DTO numbers end in primitive columns, so empty optional fields are still sent as 0, and the form says so. The rules
    are front only: the API and the CSV import accept the same as before. `wastePercentage` has no backend validation
    and the simulator does not read it, so it got no range. Integer fields other than the useful life are not checked
    for decimals (Jackson truncates them).
  - **Modificar la selección** carries the compared evaluations in the URL, not the person's «Última»/history choice,
    which a saved run does not store. The latest of an up-to-date scenario maps back to «Última».
  - **Noticed, not changed:** `ScenarioStatusService` compares numbers by their written form, so a configuration stored
    again with `1000.0` where the snapshot has `1000` reads `OUTDATED`. Seen with a Java test helper; a browser sends
    `1000`, so it was not reproduced from the screen.

- 2026-11-30 — **Frontend: la barra superior es un trayecto que empieza en el selector, y los módulos comparten el borde
  izquierdo.** (1) El selector de proyecto pasa de la derecha a la izquierda: *Organización / Proyecto ▾ › niveles
  superiores*. A la derecha queda solo el menú de usuario. La barra sigue sin repetir el título (el `h1` está en la
  página). **Deja sin efecto la regla anterior «el selector nombra el proyecto, la barra no»**: ahora el proyecto es el
  inicio del trayecto, y por eso se quita el nivel *Proyectos* de *Versionado* y *Equipo del proyecto* (*Todos los
  proyectos* está en el sidebar; en pantallas angostas queda el «volver» *← Proyectos*). (2) **Los nombres no se
  acortan.** Orden de ajuste: se oculta visualmente la organización (queda en el nombre accesible y en el menú),
  después el trayecto pasa a dos líneas y por último se corta dentro de la palabra. CSS no puede expresar ese orden:
  lo decide `useTrailFit` midiendo la línea. **La altura de la barra no cambia: 56px, 64px desde `lg`** (el pedido
  hablaba de 72px, que no es la altura actual y habría movido el `h1` de Inicio de y=96). Caso extremo: con nombres
  de unos 100 caracteres sin espacios en un teléfono no hay líneas que alcancen; la lista se desplaza en vertical en
  vez de recortar o agrandar la barra. A 320px el nombre de la demo ocupa tres líneas. (3) El nivel *Escenarios de la
  versión* agrega el nombre cuando el acceso del proyecto ya está en caché; no hay pedidos nuevos. (4) **Los títulos
  de los módulos comparten el borde izquierdo**: 24px a ambos lados, contenido alineado a la izquierda con tope de
  1600px y sin `mx-auto`. La causa era `PaddedMain` (`max-w-7xl` centrado), que afectaba a **todas** las páginas,
  Inicio incluida, no solo a *Escenarios* y *Versionado*; el editor iba a ancho completo. **Reemplaza** lo dicho el
  2026-11-29 («Inicio centra su contenido y el editor no»). En el editor, desde `md`, la tarjeta de la versión y los
  avisos bajo ella entran 12px más; el lienzo y su ajuste no cambian. Bajo `md` el padding ya era de 24px en todas.
  **Pendiente:** *Configuración de escenarios* se desplaza 23px a 375px (la acción de ancho fijo de cada fila; ya
  pasaba). Tema oscuro: no revisado.
- 2026-11-30 — **Frontend: el selector de proyecto es una pastilla y la barra suma tres íconos decorativos (tanda
  H5b).** (1) La pastilla usa los grises de navegación (`nav` en reposo, `nav-hover` al pasar el mouse y abierta, sin
  tokens nuevos ni borde): se lee como contexto y no como acción primaria. **Reemplaza** el «sin relleno ni borde
  propio» del selector. En la maqueta A el reposo no tenía relleno; se siguió el pedido escrito. El borde de la
  pastilla queda en x=264, así que el texto empieza más adentro que el título. La carpeta vuelve; solo se oculta por
  debajo de 400px y cuando los nombres no entran en una línea (con ella, a 375px el nombre de la demo ocupaba tres).
  A 320px sigue ocupando tres. En dos o más líneas la pastilla reduce su padding para no pasar la altura de la barra.
  (2) **Lupa, campana y ayuda son adorno, sin función** (pedido de diseño): `aria-hidden`, fuera del tabulado, solo
  desde 768px. Riesgo asumido: quien ve la pantalla puede intentar usarlos. **Para darles función** harían falta:
  *búsqueda*, diseño (qué se busca, dónde se muestran los resultados) y, para buscar más allá de las listas ya
  cargadas, un endpoint; *notificaciones*, diseño y backend (qué eventos, persistencia, leídas, y cómo se enteran los
  clientes); *ayuda*, diseño y contenido (puede ser solo frontend). Cada uno pasa entonces a ser un botón con
  `aria-label`, con objetivo de 44px, y hay que decidir qué se ve bajo 768px. Tema oscuro: no revisado.
- 2026-11-30 — **Frontend: sistema de botones, primera parte (tanda K1).** Sobre el catálogo de 58 estilos (IDs
  B01–B58) se aprobó dejar 30 y unificar 28. Solo cambia el frontend. (1) **Un solo secundario**, con borde
  `control-border` y sin relleno (B07): absorbe el relleno oscuro (B05, B06). La variante se llama `secondary` y
  `outline` deja de existir. `fill-neutral` queda para el avatar y los tooltips de los gráficos. B10 pasa a *ghost*
  compacto. (2) **Destructivo suave** como variante (`danger-soft`: texto `danger-700`, hover `danger-50`, 5,9:1), sin
  `!`: *Eliminar nodo*, *Eliminar* de las filas de escenarios de una versión y de *Comparaciones anteriores*; el ítem
  *Eliminar* del menú «⋯» usa el mismo tono. Las papeleras de fila siguen grises en reposo y se ponen rojas al pasar el
  mouse. (3) **Un solo botón de ícono** (`IconButton`, B13), 44×44 reales y no un `::after`: absorbe B14–B20 y B22.
  Costo asumido: las filas de acciones de las tablas son más anchas (44px por botón; la altura no cambia) y las listas
  de roles de *Roles por versión* tienen 40px por rol. En el árbol de *Versionado* cada botón ocupa 32px (las áreas de
  44px se tocan en la separación de 12px) y bajo 768px la fila puede pasar a dos líneas; el «⋯» ocupa los mismos
  32×40px que antes. Excepciones: el botón del menú lateral conserva radio `xl` y
  hover `nav-hover`; el «⋯» de una fila que se pinta de `ink-50` usa hover `ink-100`. **Pendiente:** B23 (zoom de React
  Flow, 32px) no se agrandó: la pila pasaría de 96 a 132px y habría que revisar el encuadre del lienzo. B21 no se toca.
  (4) Anillo de foco de la app en B28, B29, B30, B41, B53 y B54, sin cambiar su aspecto en reposo.
  `AdvancedEconomicEditor.tsx` queda afuera porque nada lo importa. (5) Token nuevo `danger-100`, el hover de la
  pastilla de conflictos (B40): sobre `danger-200` el texto quedaba en 4,43:1. (6) *Minimapa* abierto se ve relleno
  `ink-100` con borde `control-border`. (7) Los botones compactos miden 44px bajo 768px y 40px desde ahí.
  **Quedan como están:** B01–B04, B08, B11, B12 (como variante suave), B21, B23, B31, B42, B47, B50–B52 y B55–B58.
  **Para la tanda K2** (aprobado; hecho el mismo día, ver la entrada siguiente):

  | Queda | Absorbe | Qué es |
  |---|---|---|
  | B07 secundario con borde | B39 (B05 y B06 ya migrados) | accesos rápidos de Inicio |
  | B24 enlace-acción «texto ›» | B25, B27, B28 | |
  | B29 enlace en texto | B26, B30 | |
  | B32 pestañas subrayadas | B33 | |
  | B34 segmentado | B35, B36 | |
  | B38 navegación de secciones | B37 | |
  | B40 chip | B41 | |
  | B43 ítem de menú | B44, B45, B46, B48, B49 | |
  | B53 desplegable simple | B54 | |

  B09 (absorbe B10) y B13 (absorbe B14–B20 y B22) quedaron hechos en K1. Tema oscuro: no revisado; `danger-100` tiene
  su valor oscuro y se mide su contraste.
- 2026-11-30 — **Frontend: enlaces, pestañas, segmentos, menús, chips y desplegables (tanda K2).** Solo cambia el
  frontend. Cada estilo que queda vive en `components/ui/` y los componentes conservan su comportamiento. Hecho:
  B24 absorbe B27 y B28 (B25, la pista de la fila, ya se veía igual); B29 absorbe B26 y B30; B32 absorbe B33; B34
  absorbe B35 y B36; B38 absorbe B37; B40 absorbe B41; B43 absorbe B45, B46, B48 y B49; B53 absorbe B54; B39 usa el
  aspecto del secundario; las 16 acciones *Reintentar* son el secundario. **Sin hacer: B44**, el ítem del menú del
  selector de proyecto: se pidió no tocar `ProjectSwitcher`. Decisiones: (1) Un enlace **dentro de una frase** no tiene
  40/44px de alto: rompería el interlineado (WCAG 2.5.8 exceptúa los enlaces en línea). Los sueltos sí. (2) Los
  «volver», *Ver menos* y los títulos usan el enlace de acción sin «›»; en *Última comparación* solo el nombre es verde.
  (3) Los tipos de resultado pasan a pestañas subrayadas, a todo el ancho y a la izquierda; no usan `Tabs` para
  conservar *Home*/*End* y los paneles montados. (4) La navegación de secciones usa hover `ink-100`: sobre la página
  (`ink-50`) el `ink-50` de B38 no se veía. (5) El chip tiene relleno en reposo en todos sus tonos (`warn-100` con
  `warn-800`, `brand-100` con `brand-900`): sin él no se distingue dentro de su aviso. Mide 24px y su área 40/44px.
  (6) *Detalle completo* usa el ▸ del `summary` y deja de escribir *Mostrar* / *Ocultar*. (7) *Desplegables*: los
  `<summary>`; los `<select>` ya compartían `controlClasses` y solo suman 44px bajo 768px en el tamaño compacto.
  (8) *Reintentar* es compacto, salvo en el pie del diálogo de merge, que mide como su *Cerrar*. (9) Los ítems de
  *Agregar nodo* pasan de 32 a 40px (44 en móvil): el menú se desplaza antes. El selector de versión pierde las líneas
  entre filas. **Bug corregido:** con las sugerencias de cuentas abiertas dentro de un diálogo, *Escape* cerraba la
  lista y además el diálogo volvía atrás; ahora el evento se detiene en el campo. **Pendiente:** B23, B44 y el
  desplazamiento horizontal de *Configuración de escenarios* a 320/375px. Tema oscuro: no revisado; el contraste de
  los chips se mide en los dos temas.
- 2026-11-30 — **Frontend: índice *Configuración de escenarios*, fecha y móvil (tanda L).** Solo frontend, sin texto
  visible nuevo (pedido expreso). Cada tarjeta es una **versión**. (1) La fecha queda solo en cada fila; la cabecera
  conserva el conteo. La etiqueta sigue siendo *Actualizado* (no se cambió a «Última modificación», que sería texto
  nuevo). La tarjeta *Sin acceso a esta versión* tampoco muestra fecha. (2) `VersionCard`, `VersionHeader` y
  `ScenarioRow` son compartidos con *Simulaciones*: lo nuevo va en props (`dated`, `wrapName`, `label`, `describedBy`)
  apagadas por defecto, y *Simulaciones* no cambia (sigue con fecha en la cabecera y nombres cortados con tooltip).
  (3) En *Escenarios* los nombres se acomodan (`overflow-wrap: anywhere`) y no se cortan. Costo asumido: con nombres
  largos las tarjetas son más altas y a 1280×720 o 1024×768 puede aparecer scroll vertical; con nombres de una línea no.
  (4) Bajo `md` la cabecera pone el botón debajo del nombre y cada fila apila nombre, fecha y acción (a la derecha), con
  «⋯» al costado. **Resuelve** el pendiente del desplazamiento horizontal a 320/375px; `pageAlignment-browser` ya no
  tiene excepciones. (5) El enlace de la fila se llama *Configurar <escenario>* y la fecha es su descripción
  (`aria-describedby`). (6) *Nuevo escenario* suma el ícono «+». **Posible mejora (no hecha):** la lista de escenarios
  ya trae `status`, `configured`, `draftPending`, `ready`, `readinessErrors`, `readinessWarnings` y
  `latestEvaluatedAt`; mostrar un estado en la fila no requiere backend. Tema oscuro: sin cambios de color.
- 2026-11-30 — **Frontend: índice *Simulación de escenarios* igualado a *Configuración de escenarios* (tanda L2).**
  Solo frontend, sin texto visible nuevo. Reemplaza lo dicho en el punto (2) de la tanda L. (1) Los nombres de versión
  y de escenario se acomodan en varias líneas en los dos índices: es el único comportamiento, se quitó `wrapName` y se
  borraron `useTruncatedTitle` y `utils/truncation.ts`, que quedaron sin uso. (2) Bajo `md` la cabecera pone *Ver
  detalle de la versión* debajo del nombre y la fila apila nombre, última simulación y, debajo, *Simular* y *Ver
  resultados* (`asideBelow`; en *Escenarios* «⋯» sigue al costado). (3) **La cabecera de Simulaciones conserva la
  fecha** (`dated`): es la de la **versión**, y sus filas muestran solo la fecha de la última simulación
  (`ComparableScenario` no trae otra), así que quitarla sacaría un dato de la pantalla. Lo mismo en la tarjeta *Sin
  acceso a esta versión*. (4) Los nombres accesibles no cambian: *Simular*, *Ver resultados*, *Ver detalle de la
  versión* y el enlace de la fila ya incluyen el nombre; el de la fila sigue siendo todo su contenido, para que se
  lean los estados. Simulaciones no tiene «⋯» ni un botón equivalente a *Nuevo escenario*.
- 2026-11-30 — **Frontend: *Versionado* como árbol por familias (tanda M).** Solo frontend; sin cambios de backend, de
  contrato ni de comportamiento de crear, importar, *Mergear* y eliminar. (1) Una tarjeta por familia, hijas en listas
  anidadas con línea conectora, acento verde en la fila de la base. Se conservan las etiquetas *Base* y *Sin versión
  padre*, como en la maqueta aprobada. (2) Línea secundaria: *Creada {fecha}*, cantidad de nodos (`nodes` de
  `GET /projects/{id}/versions`, que ya excluye los `REMOVED`; si no viene, no se muestra) y cantidad de hijas
  directas (solo si hay). **Sin cantidad de escenarios** (decisión de producto: pediría un request por versión).
  (3) **`lastModified` no se muestra.** *Corregido por la tanda N (entrada siguiente):* esta entrada decía, deducido
  del código y sin test de backend, que el merge no actualizaba `lastModified`. Medido después con H2 y PostgreSQL 16,
  el merge **sí** actualizaba la versión padre; las operaciones de contenido (nodos, conexiones, nombre y estado de un
  nodo, importación de CSV y resolución de conflictos) no lo hacían.
  (4) Nombres accesibles: *Importar CSV a
  {versión}*, *Mergear {versión}* y *Eliminar {versión}*; con conflictos, el motivo del bloqueo queda en el `title`.
  (5) Bajo `md` la sangría baja con la profundidad (20px, 8px y 0 desde el sexto nivel anidado, ahí sin conectores)
  para que las acciones de 44px entren a 320px.
- 2026-11-30 — **Backend: `lastModified` de las versiones (H16) y merge bloqueado con conflictos pendientes (H17),
  tanda N.** Sin migración ni `@Version`.
  (1) **H16.** `Version.markModified()` se llama al agregar, editar y eliminar nodos y conexiones (la importación de CSV
  queda cubierta porque usa las altas), al cambiar de verdad el nombre o el estado de un nodo (`updateNodeBasics`,
  incluido el borrado lógico; un pedido que no cambia nada no cuenta), al mergear (**solo la padre**, también en un
  merge sin cambios) y al resolver un conflicto (la hermana). **No** cuenta mover un nodo (`updateNodePosition`). Si al
  resolver un conflicto ninguna de las dos versiones tiene ya el elemento, la hermana no se marca; en ese caso la
  resolución igual puede quitar del historial de la hermana las entradas de esa identidad. Hay que llamar a
  `markModified()` después de cualquier `refresh` de la versión.
  (2) **Las fechas ya guardadas no se corrigen** (decisión de producto): no hay migración. Una versión editada antes de
  este cambio conserva su fecha vieja, y su lugar en `GET /projects/{id}/versions` (orden `lastModified DESC`, que usan
  el Editor para elegir la versión por defecto y Simulaciones para *Actualizada {fecha}*), hasta que se modifique.
  (3) **Bloqueo de fila.** Una vez que la transacción escribió la fila de la versión, JPA informa su bloqueo como
  `PESSIMISTIC_FORCE_INCREMENT` y ya no como `PESSIMISTIC_WRITE`. `VersionRowLock.isHeld` acepta los dos y lo usan
  `VersionService.lockScenario` y `EconomicService.lock`. Sin eso, el CSV pasaba de 30 a 95 sentencias en H2: el bloqueo
  de la parte económica volvía a hacer `refresh` y recargaba el historial cambio por cambio. No volver a comparar solo
  contra `PESSIMISTIC_WRITE`.
  (4) **Costo.** Una sentencia más (el `UPDATE` de la versión) en cada operación que la marca, en H2 y PostgreSQL;
  mover un nodo cuesta lo mismo. El CSV de referencia pasa de 30 a 31 (H2) y de 31 a 32 (PostgreSQL).
  (5) **H17.** `PATCH /version/merge/{id}` responde `409` con `data.code = VERSION_HAS_PENDING_CONFLICTS`, sin cambiar
  nada, si la versión hija tiene conflictos sin resolver. Criterio único con la pantalla
  (`VersionConflictService.hasPendingConflicts`): los conflictos registrados contra otro proyecto no cuentan. Se
  comprueba después de los permisos y del proyecto. No usa un bloqueo: un conflicto creado por otro merge entre la
  comprobación y el commit no se detecta. El front ya bloqueaba en `MergeVersionDialog`; solo se sumó la traducción del
  error. Queda en el backlog que la lista de versiones descarta en silencio los pedidos de conflictos que fallan.
  (6) **Fuera de esta tanda, trabajo de diseño pendiente:** la **edición directa de la padre** (el merge la pisa sin
  detectar conflicto, porque los conflictos solo nacen entre hermanas al mergear) y las **filas compartidas entre
  versiones después de un merge (H18)**: la padre pasa a usar las filas de la hija mergeada, así que editarlas en el
  lugar desde la hija puede cambiar también la padre, y eso mueve el `lastModified` de la hija pero no el de la padre.
- 2026-11-30 — **Comparar escenarios, tanda O (solo front).** (1) **Sin etiquetas de paso:** se quitaron *Paso 1 de 2*
  y *Paso 2 de 2 · Resultado*; el `h1` queda en (264, 96) como el de Inicio. La prop `eyebrow` de `PageHeader` queda sin
  uso. (2) **Una sola grilla para el catálogo** (1, 2 o 3 columnas según el ancho de la lista, con container queries):
  cada versión ocupa tantas columnas como escenarios tiene. Una grilla por grupo no alcanzaba: con un escenario por
  versión quedaba una columna. No cambian el orden del DOM ni el del teclado. (3) **El chip de estado no usa
  `chipClasses`:** esa es la del chip **clicable** (K2: hover, área ampliada, sin tono gris). Conserva `TONE_CLASSES`,
  ícono y spinner, ahora en `font-semibold` como `ScenarioStatusChip`. Es un segundo `label` de la casilla para que el
  clic siga seleccionando, como cuando estaba dentro del primero. (4) El enlace del aviso mide 44 px solo bajo 768 px;
  desde ahí queda en la línea del texto. (5) **Pendiente:** *Comparaciones anteriores* sigue cortando con «…» la línea de
  escenarios; quitarlo pide reacomodar la fila en móvil (la columna de texto queda angosta junto a los botones).

- 2026-12-01 — Simulation calculation version 2 closes each hour after normal dispatch and before annual capture. Close terminals after loading, allocate plant surplus simultaneously against residual demand, then close plant inventories. Treatment overflow is clean gas. Liquefaction bypass is feed gas and overflow is LNG. Persisted version 1 evaluations retain their original measurements. New scenarios start with surplus routes and distributed-volume billing disabled.

- 2026-12-02 — **Escenarios, pestaña «Inversión»: selector de nodos.** El selector ya ofrecía solo los nodos de la versión del escenario: `ScenarioConfigurationService` arma `nodes` con `CurrentScenarioNodes.nodes(version)` (snapshot de la versión, propios y heredados, sin `REMOVED`), un solo pedido por escenario. Cualquier tipo de nodo puede llevar inversión (el backend solo exige que exista, `ScenarioReadinessRules`). Único cambio (frontend): una inversión guardada sobre un nodo que ya no está en la lista (`unlistedAssetNodeId`) conserva su nodo como opción del selector (muestra su id, sin texto nuevo) en lugar de aparecer como «General del escenario»; el aviso existente «Un activo referencia un nodo que ya no existe.» sigue marcándola. Sin cambio de contrato ni validación nueva en el backend (recomendado, no aplicado: rechazar nodos ajenos al guardar rompería configuraciones existentes). Tests: `tests/economicDraft.test.mjs`, `tests/economicsControls.test.mjs`.

- 2026-12-02 — **AJ-01 completado (Inversión).** La opción de un nodo guardado que ya no está en la versión dice «Nodo que ya no existe» (`MISSING_NODE_OPTION`), está deshabilitada y seleccionada; el `nodeId` guardado no se toca al guardar el borrador, y el aviso «Un activo referencia un nodo que ya no existe.» sigue bloqueando la simulación hasta elegir otro nodo. El filtro «Filtrar inversiones por nodo» vuelve a «Todos los nodos» si su nodo ya no está (`assetNodeFilterValue`, sin texto nuevo). Backend: `ScenarioConfigurationTest.scenarioNodesAreOnlyThoseOfTheScenarioVersion` fija que `snapshot.nodes` trae solo los nodos de la versión (heredados y propios una vez cada uno; sin REMOVED, sin lo agregado al padre después de ramificar, sin otras versiones ni proyectos); `ScenarioConfigurationPostgreSqlIT` lo hereda. Validar el nodo al guardar sigue siendo solo una recomendación.

- 2026-12-02 — **AJ-03 (la simulación solo toma los nodos de la versión): verificado, sin error.** `EconomicJobService.submitIn` → `EconomicInputCodec.freeze` congela `CurrentScenarioNodes.nodes(version)` y `connections(version)` (snapshot de la versión sin `REMOVED`, una fila por nodo; una conexión a un nodo `REMOVED` sale con él). El `Simulator` solo recibe lo congelado y rechaza (`Invalid or duplicate connection`) una conexión a un nodo que no esté en la versión, y un id repetido (`Unique node identifiers required`): no incluye nodos ajenos en silencio. Los nodos `PROPOSED` y `PENDING` se simulan igual que `RUNNING`; un nodo sin reglas en la configuración económica se simula igual (la configuración es por escenario, no por nodo; la completitud la avisa `ScenarioReadinessRules`). Tests: `EconomicInputCodecScopeTest`.

- 2026-12-02 — **AJ-02 (comparación: nodos de la cadena de cada escenario).** El backend ya era correcto: `ScenarioMetricsExtractor` lee los nodos del snapshot congelado de cada evaluación (los de su versión) y `ScenarioComparisonCalculator.compareNodes` los une por identidad en una fila por nodo con una celda por escenario (`present`). Lo que confundía era la tabla «Flujos por nodo» de «Detalle completo»: unión sin rótulo de a qué cadena pertenece cada columna. Cambio solo de frontend: el encabezado de esa tabla agrega «Versión: X · N nodos» (helper `chainNodeCounts`, cuenta las celdas `present`) (sin línea explicativa sobre la tabla, retirada en P2b). Descartado: filtrar filas por escenario (la unión es lo que permite comparar) y cambiar el contrato. Test: `comparison.test.mjs` y `ScenarioComparisonCalculatorTest.eachScenarioKeepsOnlyItsOwnChainAndSharedNodesAreListedOnce`.

- 2026-12-02 — **P2b.** Se retiró la línea explicativa sobre «Flujos por nodo»; queda el encabezado «Versión: X · N nodos». `ScenarioMigrationIT.v29…` ahora migra con `target("29")` en lugar de «todas las pendientes», así que no depende de cuál sea la última migración (V30 la rompía). `ScenarioConfigurationPostgreSqlIT` ya calcula las migraciones esperadas contando los `V*.sql`; ningún otro test supone una última migración fija.

- 2026-12-02 — **Tanda Q: colores de la cadena de valor (AJ-06) y de Comparaciones (AJ-07), solo front.** (1) **Cadena de valor:** el color sale del *grupo* de «Agregar nodo» (`GROUP_COLORS`: `#3c7c27`, `#3b86b8`, `#2f2a8c`, `#7a3a6a`, paleta B), no de la vertical; Licuefacción y Exportación comparten el suyo. `VERTICAL_COLORS` se eliminó; `verticalColor()` sigue siendo la única función con la que pintan `EnerNode`, `NodeTypeMenu`, `NodeDataPanel`, `NodeFormPanel`, el minimapa de `DiagramCanvas` y los pines de `MapView`. Los valores oscuros no cambian. (2) **Comparaciones:** los 8 `--color-series-n` son exclusivos de esta pantalla (solo los lee `utils/comparison.ts`), así que se cambiaron sus valores claros por la paleta A y se agregaron `--color-series-n-tint` (7 % sobre blanco, fondo de la tarjeta elegida). Cada escenario toma el primer puesto libre al elegirlo y lo conserva; la selección pasa el mapa al resultado en el `state` de la navegación (sin tocar el contrato ni migraciones). Sin ese estado (enlace, historial, «Modificar la selección») el mapa se deriva por el orden de la comparación. (3) **Puesto 7:** `#77223e` → `#523d5c` (ciruela apagada): ΔE 97 respecto del rojo de error (el `#77223e` original estaba a 69), contraste 9,63:1 y sigue a ΔE ≥ 21,5 de los demás para daltonismo. (4) **Señales sin color solo en gráficos y leyendas:** trazo, marcador y relleno de barra por puesto (`DASHES`, `PATTERNS`, `SeriesMarker`); encabezados, chip «Elegido» y «Tu comparación» llevan solo el color. (5) Umbrales: contraste 3:1 gráfico / 4,5:1 texto; ΔE CIE76 ≥ 25 (visión normal) y ≥ 15 (deuteranopia y protanopia). Fuera de alcance: tema oscuro.

- 2026-12-02 — **Tanda S1 (AJ-04): ingresos expandibles y comprimibles, solo front.** En `EconomicEditor` (sección «Ingresos») cada ingreso es un bloque con un único botón de disclosure (`aria-expanded`, `aria-controls`, Enter/Espacio; los cuerpos quedan en el DOM con `hidden`, así los valores y la validación no cambian). Estado inicial: comprimidos, salvo el recién agregado y los que tienen error o aviso (`initialExpandedRules`); el estado es local, no se persiste, y se reconstruye al terminar un guardado/descarte (`dirty` pasa a falso) o al cambiar de escenario (la página remonta por `scenarioId`). La fila comprimida reutiliza concepto, modalidad y «Monto anual/Tarifa por unidad (moneda): valor` ya existentes, y el primer error/aviso con `AlertIcon` y el color de error del formulario. Los costos no cambian. No hay «expandir/comprimir todo» (evita texto nuevo); si hay muchos ingresos, evaluarlo. Un ingreso que se comprime con error sigue contando en el resumen y bloqueando la simulación.

- 2026-12-02 — **Tanda S3 (solo front): el formulario económico tiene una sola barra de «Descartar cambios» y «Guardar».** Se quitó la barra inferior de `EconomicEditor.tsx`; queda la de arriba (grupo «Acciones del formulario»), sin cambios de aspecto ni de lógica, y el pie con los supuestos queda pegado al contenido. Ningún mensaje de estado o error vivía en la barra de abajo. `AdvancedEconomicEditor.tsx` (sin uso) conserva sus dos barras.

- 2026-12-02 — **Tanda S3b (solo front): se quitó el texto de pie de supuestos del formulario económico.** Se eliminó el `<p>` de `EconomicEditor.tsx`; la constante exportada `assumptions` no se usa en ningún otro lugar y quedó sin uso (no se borró, a la espera de confirmación). Los supuestos del modelo siguen documentados en `docs/economic-module/economic-module.md` y `economic-frontend.md`.

- 2026-12-02 — **Tanda S4 (solo front): encabezado de *Configuración de escenario* rediseñado.** El `h1` es solo «Configuración de escenario» (sin nombre ni subtítulo; reemplaza lo dicho en la entrada del 2026-11-28). Debajo, tres cajas `Card` en `ScenarioConfigurationPage.tsx`: versión («Versión (base física)» y «Escenario», único texto nuevo), estado («Sin cambios pendientes» sigue siendo `role="status"`, última simulación, configuración e «Historial y resultados») y «Operación» (sin cambios). Ancho (xl): versión, Operación, estado en una fila; mediano: versión y estado en una fila y Operación debajo a todo el ancho; móvil: apiladas. En el DOM el orden es versión, estado, Operación; el orden visual en ancho se logra con `order`. Los nombres largos hacen salto de línea (`overflow-wrap:anywhere`), nunca se truncan. Cada caja tiene `aria-label` o encabezado (`aria-label` «Estado» es texto no visible nuevo).

- 2026-12-02 — **Tanda S4b (solo front): las tres cajas del encabezado de *Configuración de escenario* son iguales y el formulario tiene título.** `ScenarioConfigurationPage.tsx`: cada caja es una `Card` en columna con `h2` (`blockHeading`), texto `text-sm text-ink-600` y un enlace de texto al pie (`textLinkClasses`): *Versión* (líneas de versión y escenario; «Versionado» → `/projects/:p/versions`), *Configuración de cadena de valor* (texto de operación; «Editar operación en la versión» → `/editor?versionId=…`) e *Historial y resultados* (estado, con «Sin cambios pendientes» como `role="status"`; «Ver detalle», con `aria-label` «Ver detalle de Historial y resultados» → `…/scenarios/:s/history`). Versionado no tiene tarjetas con título sino filas con `IconButton`; se eligió el enlace de texto, que es el que ya usaba esta pantalla. DOM, foco y orden visual coinciden; a ancho medio la tercera caja ocupa la segunda fila completa (`md:col-span-2`). `EconomicEditor.tsx` agrega el `h2` «Configuración económica del escenario» tras la barra de guardar, al mismo nivel que los `h2` de las cajas y de las secciones. Sustituye el orden por `order` de la tanda S4.

- 2026-12-02 — **Tanda S4c (solo front): cajas del encabezado con ícono y botones del sistema; «Descartar cambios» y «Guardar» suben al encabezado.** `ScenarioConfigurationPage.tsx`: cada caja es una `Card` con acento superior `border-t-2 border-t-brand-800`, ícono decorativo del menú lateral (`BranchIcon`, `ValueChainIcon`, `ReportIcon`) en un cuadrado `bg-brand-100`, `h2` (`blockHeading`), datos con rótulo `text-ink-500` y valor en negrita, y al pie, separado por una línea, un `ButtonLink` secundario compacto («Versionado», «Editar operación en la versión», «Ver detalle»; mismos destinos). La caja 1 dice «Versión: …» (sin «(base física)») y suma «Nodos» (`snapshot.nodes.length`) y «Última modificación» (la de la versión, de la lista de versiones que la página ya pedía): sin pedidos nuevos. El estado de la versión no se muestra porque la API de versiones usada aquí no lo trae. **Botones:** siguen en `EconomicEditor.tsx` (estado y handlers sin duplicar) pero se renderizan con un portal (`createPortal`) en el contenedor `actions` del `PageHeader` (`actionsSlot`, un estado con ref callback en la página); sin `actionsSlot` el editor los pinta en su lugar. `Guardar` pasa a `primary` (con `saveOnly`) y `Descartar cambios` sigue `ghost`; se quitó la barra blanca. Orden de foco: título, botones, caja 1, 2, 3, encabezado del formulario, pestañas.

- 2026-12-02 — **Tanda S5 (solo front): «Guardar» espera cambios, «Descartar» usa el diálogo de la app y el foco vuelve al título.** En `EconomicEditor.tsx`, «Guardar» se deshabilita con el mismo `dirty` que «Descartar» (y con `busy`); un borrador conservado cuenta como cambio, así que sigue guardable. «Descartar cambios» (y «Descartar y recargar» / «Descartar borrador») abren `DiscardChangesDialog` con el texto de la página («Los cambios de la configuración del escenario todavía no se guardaron…») en lugar de `window.confirm`; Escape y «Seguir editando» devuelven el foco al botón. Tras guardar con éxito o confirmar el descarte, el foco va al `h2` «Configuración económica del escenario» (`tabIndex={-1}`, `focus:outline-none`) mediante `focusSignal`, porque un botón deshabilitado no puede conservarlo. `beforeunload` y `useBlocker` no cambian. Consecuencia anotada: un escenario nuevo sin borrador y sin cambios ya no puede apretar «Guardar» para marcar los campos faltantes (`attemptedSave`); las marcas aparecen al editar y guardar, y el resumen sigue informando lo que falta.

- 2026-12-02 — **Tanda S1b (solo front): Inversión y Costos se expanden y comprimen como Ingresos.** El patrón salió de `EconomicEditor.tsx` a `components/economics/CollapsibleBlock.tsx` (botón con `aria-expanded`/`aria-controls`, 44 px, `focusRing`, fila resumen con el primer aviso o error, cuerpo con `hidden` en el DOM) y lo usan las tres secciones; Ingresos conserva su resumen y su comportamiento. Un solo mapa `expanded` por id (los ids de reglas y activos no chocan), reconstruido con `initialExpandedBlocks` (`economicDraft.ts`: `assetIssues`, `initialExpandedAssets`, que se suman a `ruleIssues` e `initialExpandedRules`) al terminar un guardado o descarte; un elemento recién agregado nace expandido. Resumen de una inversión: concepto · nodo (o «General del escenario», o «Nodo que ya no existe» si el nodo no existe) · «Importe (moneda): valor»; de un costo: concepto · modalidad · valor, como los ingresos. El filtro «Filtrar inversiones por nodo» no cambió. Quedaron sin colapsar General e Impuestos (campos fijos, no repetidos); no se tocaron.

- 2026-12-02 — **Tanda S6 (solo front, estilo): el formulario económico va dentro de una caja grande.** En `EconomicEditor.tsx`, el `h2` «Configuración económica del escenario» (con `tabIndex={-1}` y `focusSignal`), las pestañas, la sección y el resumen quedan en una sola `Card` con el mismo acento superior (`border-t-2 border-t-brand-800`), ícono (`LayersIcon`) y `blockHeading` que las tres cajas de arriba, a todo su ancho. Lo de adentro es plano: la sección, el resumen y el aviso de simulación pasan de `Card` a un panel con `border-ink-100` y sin sombra, y los bloques de ingresos, inversiones y costos (`CollapsibleBlock`) y los grupos de `DistributionEditor` bajan de `border-ink-200` a `border-ink-100`. Los botones siguen en el encabezado (portal).

- 2026-12-02 — **Tanda S7 (solo front): la caja «Configuración de cadena de valor» muestra los nodos por grupo.** Se quitó el párrafo explicativo; en su lugar una lista (`ul`, con el título de la caja como nombre accesible) con los cuatro grupos de `NODE_TYPE_GROUPS` (Extracción y tratamiento, Transporte, Licuefacción y exportación, Consumo), cada fila con un marcador del color del grupo (`groupColor`, paleta B, `aria-hidden`), su nombre y su cantidad (`tabular-nums`); un grupo en 0 se muestra atenuado. Los conteos salen de `snapshot.nodes` (el mismo origen que «Nodos:» de la caja Versión) con `groupNodeCounts` (`nodeCatalog.ts`), que además informa `unknown` (nodos de un tipo fuera de todo grupo: no tienen fila). El botón «Editar operación en la versión» no cambia.

- 2026-12-02 — **Tanda S8 (solo front, estilo): «Descartar cambios» y el resumen de la configuración.** «Descartar cambios» pasa de `ghost` a `secondary` (borde, mismo alto, radio y texto que «Guardar»; deshabilitado queda atenuado con el borde visible). Cada fila del «Resumen de la configuración» sigue siendo un `button` que cambia de sección (`setSection`) y conserva su nombre accesible («General: Completo», por `aria-label`), pero ya no es un enlace subrayado: nombre a la izquierda y un chip a la derecha (`chipClasses`, con `wrap` para que un texto largo salte de línea y no se corte) con `CheckIcon` para Completo (brand) y `AlertIcon` para el resto (peligro si bloquea, aviso si no); filas de 44 px con `divide-y`, hover suave y `focusRing`. `chipClasses(tone, wrap = false)` es retrocompatible.

- 2026-12-02 — **Ajuste de títulos y proporciones del formulario económico (solo front).** El `h2` de la caja principal pasa a «Configuración económica» (mismo `tabIndex={-1}` y foco). La columna del resumen del formulario pasa de `13rem` fija a `minmax(15rem,20%)` (y `p-5`) para que «Resumen de la configuración» no se parta y las filas no se aprieten en pantallas anchas. La caja «Historial y resultados» muestra «Sin cambios pendientes» / «Cambios sin guardar» como chip con ícono (sigue siendo el único `role="status"`), «Última simulación» con su fecha cuando existe (`latestEvaluatedAt`, sin pedidos nuevos) y «Configuración» como chip Completa/Incompleta.

- 2026-12-02 — **Tanda S9b (solo front): el chip «Configuración» de la caja «Historial y resultados» toma el tono del resumen.** `economicDraft.ts` expone `sectionTone` (brand/warn/danger por sección, antes `stateChipTone` del editor), `configurationTone` (el peor de las secciones) y `configurationChipView`: danger siempre dice «Incompleta», brand siempre «Completa» y con solo secciones opcionales vacías (warn) queda la palabra del estado guardado. La página calcula los estados con la misma `sectionState` que el resumen (en modo avanzado, que no tiene resumen, usa el estado guardado). «Última simulación» muestra la fecha con `formatDate` solo si es válida (nunca «Invalid Date»); el mock del test de navegador cubre sin fecha, con fecha y con fecha inválida. Nota: como el resumen, el chip no ve los faltantes que se corrigen en el nodo.

- 2026-12-02 — **Tanda S11 (solo front, estilo): campos del formulario económico más compactos.** Los campos compartidos (`TextField`/`SelectField`/`Field`) ganan la densidad `dense`: `controlDense` (`h-11` = 44 px, `px-3`, radio `rounded-lg` de 8 px en vez de los 12 px del control de 48 px) y la etiqueta a 4 px del campo (`Field tight`). `components/economics/denseFields.tsx` los envuelve en `dense` y solo lo importan `EconomicEditor` y `DistributionEditor`, así que ninguna otra pantalla cambia (un test de código fuente lo fija). Además: grillas con `gap-x-4 gap-y-3`, `space-y-4` entre campos de la sección, `space-y-3` en el cuerpo de los bloques comprimibles y el panel de la sección con `self-start p-5`, de modo que termina donde termina su contenido. Medido a 1280 px: campo 48 → 44 px y panel «General» 814 → 290 px; a 375 px 530 → 470 px. El radio de 8 px es el de los bloques internos, no el de 12 px de los botones.

- 2026-12-02 — **Tanda S13 (solo front, layout): más ancho para el resumen del formulario económico.** La grilla de la caja «Configuración económica» (desde `xl`, 1280 px) pasa de `9rem · 1fr · minmax(15rem,20%)` a `9rem · minmax(0,44rem) · clamp(18rem,28%,26rem)` con `justify-content:start`: el panel del formulario tiene tope de 44 rem y el resumen va de 18 a 26 rem; en pantallas muy anchas el sobrante queda como margen a la derecha. Medido (ancho del panel / del resumen): 1280 px 534/240 → 486/288; 1536 px 789/241 → 692/338; 1920 px 1070/312 → 704/416. Por debajo de `xl` sigue una sola columna. Los campos de las secciones usan `fieldGrid` (`repeat(auto-fit,minmax(max(13rem,calc(50% - .5rem)),1fr))`): dos columnas según el ancho del panel (nunca tres) y una cuando no entran. Se eligió 13 rem y no 14 porque a 1280 px el panel mide 486 px y con 14 rem «General» caería a una columna.

- 2026-12-02 — **Tanda S13b (solo front, layout): la caja «Configuración económica» usa todo su ancho en proporción.** Se quitaron los topes de S13: la grilla desde `xl` es `9rem · minmax(0,5fr) · minmax(18rem,3fr)` (pestañas fijas; formulario y resumen se reparten el resto), así que el borde derecho del resumen coincide con el borde interior derecho de la caja, como las tres cajas de arriba. Medido (panel / resumen): 1280 px 484/290 (antes 534/240, con hueco a la derecha desde S13: 486/288); 1536 px 644/386; 1920 px 864/518. Se eligió 5:3 y no 3:2 porque a 1280 px 3:2 deja el panel en 464 px y «General» caería a una columna. Los campos no se estiran: `fieldGrid` suma `max-w-[46rem]` (alineada a la izquierda dentro del panel), con lo que un campo mide a lo sumo ~360 px a 1920 px. Por debajo de `xl` no cambia (una columna).

- 2026-12-02 — **Frontend: logo de la barra lateral más grande y luego ajustado (tandas S12 y S12b).** El monograma pasó de 36 px de alto (~69 px de ancho) a 128 px de ancho (`Logo size="xl"`: `w-32 h-auto`, 66 px de alto, ~53 % de la barra de 240 px); el bloque pasó de `h-16` a `py-3` (mismo aire arriba y abajo) y ya no termina en la línea de la barra superior. Con 160 px (S12) el menú tenía 9 px de scroll nuevo a 1280×720; con 128 px cabe sin scroll. Solo la barra fija (≥ 1280 px) lleva el logo; login y barra superior no cambian. Tests: `sidebarLayout-browser.mjs` (45–60 %, proporción, aire, sin scroll a 1280×720) y `sidebarTheme.test.mjs`.

- 2026-12-02 — **Tanda S14 (solo front): nombre de la comparación (AJ-08).** El backend ya guardaba y devolvía `name` (120, `Comparison name must be at most 120 characters`, por defecto «A vs B»); el front no lo enviaba. `SelectionPanel` suma el `TextField` «Nombre de la comparación» (denso, 44 px, `maxLength` 120, placeholder con el nombre por defecto; solo si el usuario puede guardar) y `toRequest` envía el nombre recortado solo si no está vacío. El encabezado de resultados y «Comparaciones anteriores» ya mostraban `name`. Renombrar no existe en el backend (no hay PUT/PATCH).
- 2026-12-02 — **Tanda S15 (solo front): texto de «Comparar escenarios» en un ícono de información (AJ-09).** El párrafo bajo el título salió de la página. Nuevo `ui/InfoPopover` (botón «Más información» de 44 px con `InfoIcon`, `aria-expanded`/`aria-controls`, caja no modal `role="region"` de máx. 24 rem; clic, Enter o Espacio la abren; Escape, segundo clic o clic fuera la cierran y Escape devuelve el foco al botón) y `PageHeader` suma `titleAccessory` (junto al `h1`, sin cambiar su altura). Redacción nueva, en una constante de `ComparisonsPage`. Otras pantallas no migran.
- 2026-12-02 — **Tanda S17 (solo front): los párrafos explicativos largos pasan al ícono de información (AJ-09, parte 2).** `PageHeader` suma `helpText` (arma el `InfoPopover` junto al título; la región se nombra con el título o con `titleId`; `titleAccessory` gana si están los dos). Criterio: se migra lo que ocupa más de una línea a 1280 px, pasa de ~90 caracteres o explica la pantalla; la descripción corta que identifica la pantalla se queda. Migradas, con el texto exacto: Equipo de la organización, Gestión de usuarios, Simulación de escenarios (lista del proyecto y de la versión) y Escenarios de la versión; Comparar escenarios pasa a `helpText` sin cambiar su comportamiento. Se quedan: Proyectos, Versionado, Mis organizaciones, Organizaciones, Inicio, Resultado de comparación y las descripciones de los diálogos. Ninguna usaba `aria-describedby`. Test: `pageHelp-browser.mjs`.
- 2026-12-02 — **Tanda S18 (solo front): todas las descripciones de página pasan al ícono de información (AJ-09, parte 3).** Con `helpText` y el texto exacto: Inicio, Proyectos, Versionado (lista de proyectos), Mis organizaciones, Gestión de organizaciones y el párrafo de Equipo del proyecto. Se quedan visibles, sin ícono: el nombre del proyecto bajo el título (Versionado, Equipo del proyecto), la línea de contexto de la evaluación y «Comparación hecha el…» (datos de la página), el aviso de solo lectura del resultado de comparación y «Solo los propietarios pueden gestionar…» de Mis organizaciones (avisos), «Tu rol en el proyecto: …» (dato) y las descripciones de diálogos. Ninguna usaba `aria-describedby`. Regla: una explicación de pantalla va en `helpText`; un dato o un aviso, no.
- 2026-12-02 — **Tanda S19b (solo front): ícono de información en Versionado (con proyecto activo) y en Configuración de escenarios.** `VersionsPage` y `ConfigurationPage` no tenían texto explicativo; ahora pasan un `helpText` nuevo, aprobado, que se comprobó contra las acciones de cada pantalla (crear con versión padre, mergear, resolver conflictos, importar CSV; abrir un escenario, crear, duplicar, renombrar y eliminar). En Versionado el nombre del proyecto sigue visible bajo el título. Test: `pageHelp-browser.mjs`.
- 2026-12-02 — **Tanda S19c (solo front): ícono de información en Configuración de escenario.** `ScenarioConfigurationPage` pasa un `helpText` aprobado (las secciones General, Inversión, Ingresos, Costos e Impuestos; los valores de operación de los nodos pertenecen a la versión y se editan en el editor, con «Editar operación en la versión»). «Guardar» y «Descartar cambios» siguen entrando al encabezado por el portal, a la derecha del ícono. Test: `pageHelp-browser.mjs`.
- 2026-12-02 — **Tandas S16 y S16b (solo front): pantalla «Comparaciones de escenarios».** El `h1` pasa de «Comparar escenarios» a «Comparaciones de escenarios» (`ComparisonsPage`, `moduleNames`, `topBarHeadings`; el botón del panel, el acceso rápido de Inicio y el menú quedan igual). Sin títulos de grupo: grilla `repeat(auto-fill, minmax(18rem, 1fr))` con alturas iguales por fila, grupo accesible «Versión: …» solo para lector de pantalla; la caja muestra el escenario y debajo «Versión: <nombre>» sin «escenario por defecto» (solo en `ScenarioTile`; `scenarioContextLine` de otras pantallas no cambia). Nombre por defecto de la comparación: «Version_A · Escenario base vs …» (máx. 120, sin «…»), y se envía si el campo queda vacío. Test: `comparisonsLayout-browser.mjs`, `comparison.test.mjs`.
- 2026-12-02 — **Orden de «Tu comparación» (punto 6, solo front).** El panel mostraba los elegidos en orden de elección (se agregaban al final de `selection`); no había motivo funcional (el orden de los ítems no define un «base» ni los colores, que viven en `slots`). Ahora `inScreenOrder` (`utils/comparison.ts`) los lista en el orden de las cajas, y el nombre por defecto y el pedido usan ese orden. `assignSlot` y la paleta no se tocaron. Test: `comparison.test.mjs`, `comparisonsLayout-browser.mjs`.
- 2026-12-02 — **Tandas S21 y buscador (solo front): distribución de «Comparaciones de escenarios».** Grilla `repeat(auto-fill, minmax(max(14rem, (100% - 2.25rem)/4), 1fr))` con `gap-3` (tres cajas en una fila desde 1280px con el panel de 17rem y `xl:gap-x-5`; hasta cuatro columnas), panel `17rem` y sticky desde `xl` (antes `lg` y 22rem), `items-start` evita que el aside estire la fila (medido: 32px antes de «Comparaciones anteriores»). «Elegido» pasa a la primera línea junto a la casilla (antes achicaba el nombre y la caja cambiaba de alto al elegir) y la caja sin elegir reserva el alto del selector (`SimulationChoiceSpace`, `aria-hidden`). Buscador: `max-w-[24rem]`, ancho completo en pantallas angostas. Las aserciones «2 columnas a 1280 y 1536» de `comparisonsLayout-browser.mjs` pasaron a 3 (con 3 escenarios; 4 pistas a 1536 con muchos) porque ese reparto era justamente lo que se cambió; el mínimo de caja bajó de 288 a 224px por el mismo motivo. Nada más se debilitó.
- 2026-12-02 — **Cajas de «Comparaciones de escenarios» sin columnas vacías (solo front).** *Bug:* con 2 o 3 escenarios la grilla `auto-fill` dejaba pistas vacías (cajas de ~229px en 952px de grilla), y cada caja tenía un vacío entre «Versión: X» y el estado por el alto reservado del selector. *Cambio:* `auto-fit` con el mismo mínimo de 14rem y tope de 4 columnas, así las cajas reparten todo el ancho; con un solo escenario la grilla tiene `max-w-[28rem]` (con 2 y 3 no hay tope por caja: la prueba exige que sumen el ancho de la grilla, y 2 cajas a 1920px miden ~648px). **Selector: opción A** (mostrarlo siempre, deshabilitado hasta elegir) sobre B (reservar el alto y pegar el contenido de abajo): B solo mueve el vacío al pie de la caja; A lo ocupa con el control que ya existe, sin texto nuevo y sin tocar alturas. `SimulationChoicePreview` es el mismo `SelectField` deshabilitado con «Última» y **no** lee el historial (cada entrada trae un resultado completo; sigue leyéndose solo para las elegidas), y reemplaza a `SimulationChoiceSpace` (retirado). Test: `comparisonsLayout-browser.mjs` (suma de cajas + gaps = ancho de la grilla a 1000, 1280, 1536 y 1920px con 2 y 3 escenarios; el alto no cambia al elegir). Ver también la entrada anterior del mismo día sobre las tandas S21.
- 2026-12-02 — **Panel «Tu comparación» legible (solo front).** A 17rem las filas se leían «Version_A · Esce…» (truncadas, prohibido). Ahora cada fila es el nombre del escenario (semibold) y debajo «Versión: X», con `wrap-anywhere` y sin `truncate` (tampoco en «Simulando», «Falta simular» ni «Con una simulación del historial»); el botón «Quitar …» conserva su nombre accesible. Panel de 20rem (`lg:` y `xl:`), sticky desde 1280px, cajas con mínimo de 13rem: a 1280px la grilla mide 652px y caben 3 cajas de 209px (3×208 + 2×12 = 648). Medido con 3 escenarios (grilla / caja / panel): 1280 → 652/209/320; 1366 → 738/238/320; 1536 → 908/295/320; 1920 → 1260/412/320. **No resuelto:** el placeholder del nombre por defecto («A · Escenario base vs B · …») sigue cortándose dentro de un `<input>`; un campo de varias líneas obliga a cambiar `TextField`, el Enter que compara y la altura del campo, así que se dejó. Tests: `comparisonsLayout-browser.mjs` (filas con 3 y 8 elegidos a 1280, 1536, 1920 y 375px: sin ellipsis, sin scrollWidth de más, nombre y versión completos; ancho del panel 20–22rem en vez de 17–20rem; el orden de los elegidos ahora se lee de los botones «Quitar …», no del texto de las filas, que ya no lleva «Versión · Escenario» junto).
- 2026-12-02 — **Guía de uso: el «?» de la barra superior abre la guía (solo front).** Antes el «?» era un dibujo (`TopBarDecorations`, `aria-hidden`, sin acción). Ahora es un `<a href="/guia/index.html" target="_blank" rel="noopener noreferrer" aria-label="Guía de uso">` de 44 px con las clases de `iconButtonClasses('neutral','bar')` más un hover propio (un `<a>` nunca es `:enabled`); la lupa y la campana siguen siendo decoración. Es un `<a>` y no un `Link` para que el router no tome la ruta, y apunta al archivo (`index.html`) para no depender de un fallback. La guía vive en `frontend/public/guia/index.html` (un solo HTML autocontenido, sin recursos externos); para actualizarla se reemplaza ese archivo por la versión nueva, sin editarlo a mano, y se corre `npm run test:browser -- guide`. Sin cambios de despliegue: Cloudflare Pages sirve primero el archivo estático de `public/` y solo cae a `index.html` donde no hay archivo (no hay `_redirects`, ni `_headers`, ni `nginx.conf` en el repo); ninguna ruta del router empieza con `/guia`. Como el resto de los íconos, el enlace se dibuja desde 768 px (debajo está en el DOM pero oculto, para que la ruta conserve el lugar). La guía declara `<link rel="icon" href="/favicon.svg">` (lo único que se le agregó al archivo original) para que Chrome no pida `/favicon.ico` y no haya error de consola; si se reemplaza la guía por una versión nueva, hay que conservar esa línea. Tests: `topBarLevels.test.mjs` (dos tests cambiados: ya no son tres íconos decorativos y el ancho que dejan es 2×20+24+12+44+16) y `topBarHeadings-browser.mjs` (el Tab ahora pasa por el enlace desde 768 px), más `guide-browser.mjs` (sin tolerancia a errores de consola).
- 2026-12-02 — **Tipografía de la sidebar y de dos menús (solo front).** El título de grupo de la sidebar (`Sidebar.tsx`) pasa de `text-[11px] font-semibold tracking-[0.08em]` a `text-xs font-medium uppercase tracking-wide`, es decir `label-caps` (12 px / 500 / 0,3 px); ya no hay un tamaño arbitrario en la sidebar. El paso «micro» (`text-[11px]`) queda solo para insignias y una leyenda pequeña: se corrigió su descripción en `frontend/README.md` y se quitó la entrada de `Sidebar.tsx` de `PIXEL_SIZES` en `tests/uiLegibility.test.mjs` (la aserción sigue exacta para los dos archivos restantes). «Apariencia» (`UserMenu`) y el encabezado de organización del selector de proyectos (`ProjectSwitcher`) pasan de `font-semibold` a `font-medium`. En «Comparar escenarios» no se cambió nada: el `h2` «Escenarios de este proyecto» y la etiqueta «Buscar escenario» miden 16/400 pero son `sr-only` (caja de 1×1 px), así que no se ven; el desvío era un artefacto de la medición.
- 2026-12-02 — **Escenarios → Ingresos: «Volumen distribuido» ya no está en el desplegable «Modalidad» (solo front).** El desplegable de un ingreso ofrece solo «Monto anual fijo», «Por volumen producido» y «Por volumen exportado». La opción era un atajo que abría el bloque de distribución y reemplazaba la regla; se quitó junto con ese flujo (`replacingRule`/`onReplaced` de `EconomicEditor`/`DistributionEditor`, la etiqueta de modalidad y el aviso «Elegí un consumo…»). La facturación del volumen distribuido sigue disponible, y es la única vía, con el botón «Por volumen distribuido» del bloque de Ingresos (consumos, tarifas estacionales y excedentes). **El backend no se tocó**: `Driver.DISTRIBUTED_VOLUME`, `EconomicEngine`, `EconomicValidator`, `EconomicDraftDTO`, `ScenarioReadinessRules` y el adaptador de simulación siguen en uso por ese bloque, así que `CALCULATION_VERSION` no cambia. Tests: `economicsControls.test.mjs` (el desplegable no ofrece la opción) y `economic-browser.mjs` (opciones exactas del desplegable; el flujo de distribución entra por el botón). La guía de uso (`public/guia/index.html`) deja de listar la distribución como modalidad.
- 2026-12-02 — **Comparación, rediseño de la pantalla de resultados: regla de estilo (vale para todas las fases).** La maqueta (`maqueta-comparacion-ajustada.html`, propuesta A) define estructura, orden y contenido, **no estilo**. Tipografía, tamaños, pesos, colores, tokens (`ink-*`, `brand-*`, `warn-*`), colores por escenario (paleta A: `seriesColor`, `SeriesMarker`, `seriesShapePath`), colores por grupo de la cadena (paleta B: `GROUP_COLORS` vía `verticalColor`), bordes, radios, chips (`ScenarioStatusChip`), tarjetas, tablas e íconos salen de los componentes y tokens del repo, con la escala 11/12/14/16/18/24 px: títulos de sección `blockHeading` (18/600), escenarios `subHeading` (16/600, `h3`), etiquetas de grupo `label-caps` (`text-xs font-medium uppercase tracking-wide text-ink-500`), apoyo `text-sm text-ink-500`, valores `text-sm font-semibold`, texto de SVG `text-xs`. Nunca los 10/11/13/15/17 px de la maqueta. Controles de 44 px bajo 768 px; ningún título mayor que el `h1`.
- 2026-12-02 — **Comparación, fase 1a (`4629071`, solo front).** Encabezado: el `h1` es el nombre de la comparación guardada o «A vs B» sin guardar (`resultHeader`), con chips de atributos (fecha o «Sin guardar», escenarios, versiones, proyecto); sin frase y sin «Modificar la selección» (se fueron el botón y `reselectQuery`; el selector sigue leyendo `?simulaciones=` de un enlace). Una tarjeta por escenario (`ScenarioCards`) con versión, fecha, rondas y si su simulación estaba al día (al guardar, si está guardada); la simulación vieja sale de «Para leer con cuidado» y la dice su tarjeta. **Conclusión** (`ComparisonConclusion`): el escenario de mayor VAN con tres cajas iguales (VAN y margen sobre el segundo, TIR y recupero con su posición); un empate no nombra ganador; «No hay un ganador general». **Estados:** `NO_SIGN_CHANGE`, `NON_CONVENTIONAL`, `NUMERICAL_FAILURE` e `INSUFFICIENT_DATA` se leen «No se puede calcular» (el motivo técnico va al `title`/«i», nunca como texto principal); `NOT_RECOVERED_WITHIN_HORIZON` es un resultado y conserva «No se recupera en el horizonte». Los nombres de las comparaciones no se pueden cambiar todavía (no hay endpoint).
- 2026-12-02 — **Comparación, fase 1b (`cab0fe8` y `161c970`, solo front).** «Diferencias contra» (`useDifferenceBase`): estado de pantalla, nunca se guarda ni va en la URL; por defecto «El mejor de cada indicador»; el escenario elegido lleva el chip «Base». Una diferencia es relevante con la regla del backend (5 % del valor de referencia, 1 p.p. en tasas, 1 año en recuperos, cualquiera desde cero) y solo entonces se pinta verde o roja. **VAN** (`NpvRanking`): orden por VAN medio, «Mejor en N» (solo indicadores con diferencia relevante), rango P10–P90 con mediana y media en una escala común con el cero. **P10 del VAN calculada en el front** (`npvP10Row`, desde `distribution.p10`): es un monto, «el VAN que dejan las peores rondas», **nunca una probabilidad**; las deterministas no la tienen. «Líder por indicador» con nombres neutros y líder solo con diferencia relevante; «Ventajas y desventajas» por escenario; «Rango de cada indicador» (reemplazó a las barras de indicadores de la pantalla anterior, cuyo componente se borró); «Más indicadores económicos» en una tabla (ROI, ROE, recupero descontado, OPEX, ingresos, flujo neto).
- 2026-12-02 — **Comparación, fase 1c (solo front; cierra la fase 1).** (1) **«Dónde se limita la cadena de valor»** (`ValueChain`, `valueChain`): una fila por escenario y una columna por etapa. **Mapa fijo de etapas en el front** (`NODE_STAGES`): `WELL` → Producción; `GATHERING_NETWORK` → Recolección; `TREATMENT_PLANT` → Tratamiento; `PIPELINE` y `PIPELINE_CONECTION` → Transporte; `COMPRESSING_PLANT` → Compresión; `GROUND_LIQUEFACTION_PLANT` y `FLNG_UNIT` → Licuefacción; `SEAPORT_TERMINAL`, `INDUSTRIAL_CONSUMPTION` e `INTERNAL_CONSUMPTION` → Despacho; `LNG_CAMER` (el buque; no existe `LNG_CARRIER`) → Buques. Un tipo nuevo o vacío no se pierde: va en «Otros nodos» debajo de la fila; si se agrega un tipo al catálogo hay que sumarlo al mapa (lo vigila `comparison.test.mjs`). «Pérdida» = `losses / input` de `NodeFlowDTO` (cada uno ya es la media de las rondas, así que es el cociente de las medias); «No hay dato» si `input` es 0 o falta un flujo. «Mayor pérdida» en el nodo de mayor pérdida de cada escenario, **en todos si empatan** (decisión de esta fase) y en ninguno si nadie pierde. Un nodo de algunas cadenas (`present`, hallazgo `NODE_PARTIAL`) dice «Solo en la cadena de «A» y «B»» y no cuenta como cero. Identidad del nodo: color de su grupo (paleta B) **y** el ícono del editor **y** su tipo en palabras (`aria-label`/`title`) y la etapa. Desde 1280 px, 8 columnas alineadas entre escenarios con los nombres de etapa arriba y boxes de igual alto por fila; debajo, cada escenario apila sus etapas (dos por fila desde 768 px), sin scroll lateral. **Capacidad y «Saturado» no están**: el bloque de cifras del box reserva dos líneas para sumarlas sin cambiar el tamaño. (2) **«Evolución año por año»**: `ComparisonChart` con pestañas «Recupero de la inversión» (`cumulativeCashFlow`, suma corrida de las medias anuales `cashFlow` en `ScenarioMetricsExtractor.annual`), «Flujo de caja anual», «Volumen producido» y «Volumen exportado»; se dibuja a su ancho real (texto de 12 px de verdad, como `SummaryVisuals`) y desde 560 px de gráfico pone el nombre de cada escenario al final de su línea (`placeEndLabels`, sin solaparse; con 8 nombres el gráfico crece en alto); ya no comparte fila. (3) **«Reportes detallados»**: cuatro tarjetas con los textos de la maqueta y chip «Próximamente»; sin enlace mientras Reportes sea `availability: 'soon'` (`navItems.tsx`); al tener ruta, se completa `to` en `DETAILED_REPORTS`. (4) **Limpieza:** se borró «Lo más importante» (`KeyFindings`, `findingTone`): todo lo que decía lo dicen la conclusión, el VAN, «Líder por indicador», «Ventajas y desventajas» y la cadena; con él dejan de verse los textos del backend («flujo no convencional», «datos insuficientes»), que solo aparecían ahí (la alerta «Para leer con cuidado» muestra `warnings`, no hallazgos). «Detalle completo» se queda solo con lo que no está en otro lado: Impuestos y Horas de operación (sin el chip «X menos que el mejor») y «Flujos por nodo»; se borra cuando Reportes los tenga. Código muerto fuera: `barScale`, `seriesBarBackground`, `PATTERNS`, `gapText`, `standingTone`, `groupMetrics`, `CATEGORY_LABELS`. (5) **Signo menos:** toda cifra negativa de la pantalla usa `−` (U+2212, `MINUS`), con el signo antes de la moneda («−USD 500 M»), en `formatMetric`, `compactMetric` y `signedDifference`. (6) Orden final: tarjetas, base, avisos, conclusión, VAN, líderes, ventajas y desventajas, rangos, cadena, evolución, más indicadores económicos, detalle completo, reportes (el de la maqueta; «Más indicadores económicos» bajó detrás de la evolución). (7) **Guía de uso:** la sección «Comparaciones» de `public/guia/index.html` se editó a mano (a pedido, excepción a la regla de reemplazar el archivo entero) para describir esta pantalla; conserva su `<link rel="icon" href="/favicon.svg">`.
- 2026-12-02 — **Comparación, pendientes de la fase 2 (con backend).** (a) **Capacidad por nodo** y «Saturado» (desde el 95 % de uso) solo para gasoducto, tratamiento, compresión, recolección y licuefacción: dato nuevo en `NodeFlowDTO`, línea en el box de la cadena (ya reservada) y su «i». (b) **`positiveNpvProbability`** (probabilidad de VAN positivo) calculada en el backend; hasta entonces la pantalla muestra la P10 del VAN como monto y nunca como probabilidad. (c) **Renombrar comparaciones** (endpoint y acción en la pantalla). (d) **Textos de los hallazgos** (`ScenarioComparisonCalculator.status`): siguen diciendo «flujo no convencional», «datos insuficientes», etc.; la pantalla ya no los muestra, pero si vuelven a usarse hay que llevarlos a «No se puede calcular» / «No se recupera en el horizonte».

- 2026-12-02 — **Re-revisión de la simulación: ajustes.** (1) Esta entrada de 2026-11-29 decía que `gasRichness` iba de 0 a 100 como porcentaje de contaminante; desde la versión de cálculo 2 es la fracción útil (0–1) y el contaminante es `100 × (1 − gasRichness)` (`SimWell`), como en la entidad, el formulario y `domain-model.md`. **Pendiente (decidido ignorar por ahora):** `gasRichness = 0`, que es el valor del formulario y de un campo opcional vacío, descarta todo el gas en el tratamiento; la entrada de «Node form» sigue diciendo que la riqueza es opcional porque 0 significa algo. (2) `EconomicInputCodec.thaw` rechaza una entrada congelada con otra `calculationVersion` y ahora el mensaje que ve la persona (también al repetir un trabajo fallido o interrumpido) es «El cálculo de la simulación cambió desde que se encoló este trabajo. Volvé a simular el escenario.»; antes decía «Unsupported simulation version». Las evaluaciones ya terminadas no pasan por `thaw`. Test: `EconomicInputCodecScopeTest.thawingAnInputFrozenWithAnotherCalculationVersionExplainsToRunAgain`.

- 2026-12-02 — **Comparación, fase 2a: capacidad por nodo y «Saturado» (backend + front).** Cierra el punto (a) de los pendientes de la fase 2. (1) **Qué se mide:** `AnnualNodeMetrics.capacity` (nuevo, nullable, se omite del JSON cuando es null) = capacidad horaria del nodo sumada en las horas que opera, **solo** para recolección, tratamiento, compresión, gasoducto, **conexión de gasoducto** (agregada por decisión de la usuaria: tiene `transferCapacity` real y comparte la etapa «Transporte») y licuefacción en tierra / FLNG (`SimBaseNode.capacityBound`). Pozo (potencial de producción), buque (lo que cargó), terminal (almacenamiento) y consumo (lo pedido) no tienen capacidad en ese sentido: «No aplica». Se acumula en un `double` aparte (`measuredCapacity`, vía `addCapacity`) porque `maxPossibleProduced` es `float` acumulado en todo el horizonte y restarlo año a año perdería precisión; `maxPossibleProduced` sigue sumando exactamente lo mismo. (2) **Uso = entrada / capacidad**, no salida / capacidad (decisión de la usuaria): en licuefacción la salida es GNL (feed × rendimiento MTPA; con `mtpaRatio = 1` daría ~1 % con la planta llena) y en los demás la salida es neta de pérdidas; la entrada por hora nunca supera la capacidad (salvo el almacenamiento intermedio del tratamiento, despreciable en el año). En la comparación: media de la entrada sobre media de la capacidad entre rondas, como la pérdida; null si falta el dato o la capacidad es 0 («Sin capacidad»). (3) **Umbral de «Saturado»: 95 %** (`SATURATION_THRESHOLD` en `utils/comparison.ts`; decidido por la usuaria con la medición). Medición con los tres grafos de la demo (`seed-local-demo.mjs`, 5 años, 15 nodos con capacidad): todos entre 0 % y 45 % salvo «Licuefacción en tierra» (100 % en raíz y rama); con 90, 95 o 98 % quedan marcados los mismos 2 de 15 (13 %). Un cuello de botella real da 99,99–100 % (se pierde la primera hora, mientras el gas recorre el ducto), así que el umbral solo decide cuántos años no llenos tolera: con 95 %, uno lleno 19 de 20 años. Ojo: el reparto de un empalme entre sus salidas sigue el orden de los nodos, así que en grafos con ids distintos la licuefacción y la FLNG pueden repartirse distinto (en una corrida con ids aleatorios la planta en tierra dio 69–82 % el segundo año). (4) **No se subió `CALCULATION_VERSION`** (sigue en 2): ningún resultado económico ni flujo cambia; subirla haría aparecer `DIFFERENT_SIMULATION_VERSION` al mezclar simulaciones viejas y nuevas sin motivo. **Sin migración:** los snapshots de rondas y evaluaciones son JSON en texto y Jackson lee el campo faltante como null; las simulaciones anteriores muestran «Sin dato» y una línea bajo el escenario (««Sin dato» en capacidad: esta simulación es anterior a este dato. Volvé a simular para verlo.»). `EconomicStatisticsCalculator` (resumen probabilístico guardado) no incluye la capacidad, a propósito. (5) **Box de tamaño fijo:** los dos chips («Mayor pérdida», «Saturado», tono warn) siempre ocupan su lugar (`invisible` cuando no aplican: ni se ven ni se leen) y cada cifra va al lado o debajo de su etiqueta según el ancho del box (`@container`, `@min-[11rem]`), nunca según el texto; los valores no se cortan. Costo: a 1280 px cada box reserva el lugar de los dos chips aunque no tenga ninguno. Los textos de los hallazgos siguen pendientes (fase 2b).

- 2026-12-02 — **Comparación, tanda 1d + cadena (solo front).** Conclusión: en un empate se ven siempre las tres cajas, sin color de ningún escenario; TIR y recupero muestran el valor común de los empatados («Igual en los N escenarios») o, si difieren, el mejor de ellos con su nombre («B: el mejor de 3 escenarios»): no se elige ganador, solo se dice quién tiene ese valor. Sin valor dice «No se puede calcular» (antes «Sin datos» si faltaba la fila). Con ganador, chip «Mejor por VAN» (`ScenarioStatusChip` tono `good`, que ganó una prop `icon`) y el color del ganador solo en el borde de 1 px de la caja del VAN; la tarjeta ya no toma el tinte del ganador. Subtítulos: pasan a la «i» los que solo decían cómo leer (VAN, líder, ventajas, rango, cadena); quedan la nota de la banda del recupero, la línea «Sin dato» y la descripción de cada pestaña de la evolución (dice qué dibuja la línea y cómo leer el cero). Tarjetas: sin «Versión: …» si el título ya la trae (`nameShowsVersion`); `auto-rows-fr`. Cadena: celdas sin estirar (`items-start`), alto mínimo fijo por layout para box y etapa vacía (`min-h-45`, `xl:min-h-69`: medidos 178 y 274 px; si cambia el contenido del box, volver a medir), pérdida con un decimal (`percentOneDecimal`, NBSP propio porque el ICU de Node no lo pone) y barra de 4 px con escala común de toda la comparación, «No aplica» sin entrada solo para `NO_INPUT_NODE_TYPES` (hoy `WELL`, derivado del catálogo y comprobado en test), caption «En N de M escenarios» (en 8 columnas ocupa hasta 2 líneas: en una se cortaba), «Mayor pérdida» chip neutral + borde `ink-800`, «Saturado» chip warn + borde `warn-700` y tinte `warn-50` (con ambos manda el warn). La capacidad sigue con dos decimales (pendiente decidir si pasa a uno).

- 2026-12-02, Versionado: *Base* is not stored by the backend; it is derived from `parentVersionId === null`. Every
  version without a parent shows the *Base* chip and the green accent; the *Sin versión padre* chip is gone (the option
  of the new-version modal keeps that text, since there it is an action, not a state). The accent is a 4px `::before`
  bar inside the row's left padding, so all rows share box, padding and text x (no inset shadow).
- 2026-12-02, Comparar escenarios (tarjeta compacta, solo front): en cada tarjeta de la lista el checkbox (zona táctil de 44 px) va en la misma fila que el título (`scenarioName` tal cual, sin la versión) y «Versión: …» debajo; «Elegido» ya no ocupa una línea sino que va fuera del flujo sobre el borde superior, así que elegir no cambia el alto; menos padding y el estado junto a la fecha y rondas. Tarjeta de 246 a 196 px a 1280 px; el select de 44 px, la grilla y el nombre accesible del checkbox no cambian.
- 2026-12-02 — **El escenario por defecto de una versión nueva se llama «Escenario » + el nombre de la versión** (`Scenario.defaultNameFor`, usado por `ScenarioDefaults.forVersion`; recortado a `NAME_MAX` = 120; se fija al crear y no sigue renombres de la versión). Solo escenarios nuevos: sin migración, los existentes conservan «Escenario base» y `CALCULATION_VERSION` no cambia; «Nuevo escenario» pide el nombre, así que no se tocó. Ninguna lógica busca escenarios por ese texto.
- 2026-12-02 — **Comparación, tanda 1e (solo front): cambio de criterio de color, pedido por la usuaria.** Reemplaza lo de la tanda 1d («solo el borde de la caja del VAN»): ahora el color del escenario enmarca las tarjetas de escenario (borde de 1 px + tinte `series-N-tint`, como `ScenarioTile`) y la tarjeta de la conclusión con ganador (borde de 1 px + barra izquierda de 4 px `before:` dentro del padding, como la fila «Base» de Versionado); la caja del VAN conserva su borde, TIR y recupero quedan neutras y el empate deja la tarjeta neutra. El detalle del VAN usa `compactMetric` («USD 42,1 M más que el segundo…») con la diferencia en `font-semibold` (`ConclusionFigure.strong`). El marcador y el nombre siguen: el color nunca es la única señal.
- 2026-12-02 — **Comparación, cajas de la cadena de valor más compactas (solo front).** Altura mínima única por layout, medida en el navegador: 276 → 172 px desde 1280 px, 180 → 120 px de 768 a 1279 px y 180 → 140 px por debajo de 768 px (`NODE_MIN_HEIGHT`). «Mayor pérdida» y «Saturado» ya no reservan una banda: se dibujan fuera del flujo sobre el borde (como «Elegido»), solo si aplican; en la caja de 111 px de la columna de ocho «Saturado» va en el borde inferior (por eso las cajas apiladas de una etapa separan `gap-5`) y desde 14 rem de ancho los dos van arriba; un chip que no entra se corta con puntos suspensivos. Etiqueta (12 px) y valor (14 px) comparten línea cuando entran: en la columna de ocho entra «Pérdida» pero no «Capacidad», cuyo valor baja a la derecha (límite de ancho, no de diseño). El caption va pegado al último valor. Si ningún nodo de un escenario tiene capacidad y alguno es «Sin dato» (`ChainLane.capacityHidden`), se omite la línea «Capacidad» en ese escenario y queda la nota de arriba. Sin cambios de cálculo ni de backend.
- 2026-12-02 — **Comparación, cadena de valor: letra de 12 px y alto por escenario (solo front).** El nombre del nodo y los valores de Pérdida y Capacidad pasan de 14 a 12 px (`text-xs`, escala del repo; `uiLegibility` no lo impide); el caption sigue en 12 px porque 11 px solo existe como `text-[11px]` en los dos archivos que ese test lista. El alto mínimo ya no es uno para toda la pantalla: cada escenario tiene el suyo según lleve o no la línea «Capacidad» (`MIN_HEIGHT.withCapacity` / `withoutCapacity`; con: 124 / 112 / 156 px, sin: 104 / 92 / 120 px por debajo de 768 / de 768 / desde 1280 px), y dentro de un escenario cajas y celdas vacías miden lo mismo. Entre escenarios pueden diferir: es lo buscado. Si cambia el contenido de la caja, se vuelve a medir sin mínimo (`min-h-0`) y se sube al paso de 4 px siguiente.
- 2026-12-02 — **Estados de carga unificados (solo front).** Todo «Cargando…» sale de `LoadingState` (`what` en plural y minúscula → «Cargando <what>…», `Spinner` del sistema, 14 px `ink-500`, `role="status"` + `aria-live="polite"`, spinner `aria-hidden` para no anunciarlo dos veces) o de `loadingText(what)` donde no cabe un bloque (opciones de `<select>`, etiqueta del selector de proyectos, texto `sr-only` de los esqueletos del panel). `PageLoader` se eliminó (`LoadingState fullScreen`). Ningún otro archivo escribe «Cargando» (`loadingState.test.mjs`). Los textos de acciones en botones («Guardando…», «Simulando…») no son cargas y no se tocan.
- 2026-12-02 — **Comparación, «Potenciales cuellos de botella» y cadena contraída (solo front).** Bloque nuevo justo antes de «Dónde se limita la cadena de valor» (`Bottlenecks`, helper `bottlenecks()` sobre las líneas de `valueChain`): por escenario, «Al límite» (uso ≥ 100 %, sin tope) y «Cerca del límite» (de `SATURATION_THRESHOLD` a menos de 100 %, los 7 de mayor uso, `NEAR_LIMIT_MAX`), sin repetirse; el grupo se decide con el uso redondeado a un decimal, así que un «100,0 %» nunca queda en «Cerca del límite». «No aplica», «Sin capacidad» y «Sin dato» no entran; sin nodos en grupos: «Ningún nodo llega al 95 % de su capacidad»; simulación anterior: «Sin dato: …». No hizo falta backend: nodo, tipo y uso ya viajan (`NodeFlowDTO.capacityUse`) y la etapa sale de `NODE_STAGES`. La cadena arranca contraída (estado de pantalla, no se guarda): su título es un botón con `aria-expanded`/`aria-controls` dentro del `h2`, y el cuerpo queda en el DOM con `hidden`.
- 2026-12-02 — **Comparación, tanda de ajustes visuales del resultado (solo front).** (1) El chip de la cabecera dice «Creada el 2 de dic de 2026» (antes «Hecha el»; `resultHeader`; el listado de «Comparaciones anteriores» no lo usaba y no cambia). (2) Las tarjetas de una comparación guardada no muestran el chip «Al día al guardar» (`simulationStatusLabel` gana `visible`: solo ese estado es `false`); la tarjeta lo dice con `title` y un `sr-only`, y «Anterior a un cambio al guardar» se mantiene por ser una advertencia; la vista sin guardar y la lista de selección no cambian. Las tarjetas siguen de un mismo alto (`auto-rows-fr`): sin chip miden 138 px y con el chip de una 170 px a 1280 px. (3) «Líder por indicador»: grilla con subgrilla (`indicador 17 rem · líder hasta 18 rem · cifra 7 rem a la derecha · ventaja`) y `max-w-[56rem]`; desde 768 px comparten columnas, por debajo se apila como antes. Los indicadores sin diferencia relevante (`splitLeaderRows`) van en una línea al final del grupo; **la fila «VAN en rondas adversas (P10)» conserva su fila aunque no tenga diferencia** (se reemplaza en una tanda posterior). Padding de fila `py-3` → `py-2`. (4) «Rango de cada indicador»: sin `divide-y` entre escenarios, filas con `py-3` uniforme; el separador de `NpvRanking` (caja del VAN) es otro componente y no se tocó. (5) «Valor que genera (VAN)» (`NpvRanking`): también sin `divide-y` entre escenarios, filas con `py-3` (12 px) uniforme; se mantienen el borde de la caja, el eje y el cero de cada fila, los extremos del eje y la línea previa a la leyenda/tabla. No hay componente compartido de separador entre escenarios: `Bottlenecks`, `ValueChain`, `ScenarioProsCons` y `PreviousComparisons` tienen su propio `divide-y` y no se tocaron.
- 2026-12-02 — **Cadena de valor: versión mapa en 2D y 3D (solo front).** *Mapa* (`MapView.tsx`) ofrece las acciones del *Diagrama* sobre la posición geográfica: clic selecciona nodo o conexión; doble clic en un nodo lo edita; Suprimir pide eliminar el nodo o la conexión elegidos (con `DeletionRequest`, el mismo diálogo); doble clic en el mapa vacío abre el formulario de creación en ese punto, y «Agregar nodo» (ahora también en el mapa) crea en el centro de la vista. El nodo se guarda con esa `geographicalPosition` (`buildCreatePayload` acepta `geo`) y una posición de diagrama libre debajo de los demás (`diagramPositionForMapNode`). Arrastrar un marcador mueve el nodo y un nodo sin ubicación se elige en *Referencias* → *Sin ubicación* y se ubica con un clic. *Proyección* pasa a **2D** (plano, norte arriba, sin rotación) y **3D** (globo, inclinado 50°, rotable). **Elementos distinguibles a simple vista** (`mapModel.ts`): instalación = insignia redonda con el ícono del tipo; nodo de la red de gasoductos (`PIPELINE`, `PIPELINE_CONECTION`) = rombo; una conexión con al menos un extremo en esa red es un **gasoducto** (caño grueso con borde oscuro, color de Transporte y brillo) y cualquier otra un **enlace** fino punteado; ambos llevan flechas de flujo y siguen el círculo máximo. Se eligió la regla «al menos un extremo» porque la API no tipa las conexiones y el gasoducto es un nodo, no una arista. **Modelos 3D:** en el globo cada nodo es un modelo low-poly de su tipo (`nodeModels.ts`, mallas procedurales, sin archivos) en el color de su grupo, dibujado por una capa WebGL propia (`NodeModelsLayer.ts`, usa el preludio de proyección de MapLibre 5/6, así que sirve en globo y en plano) a tamaño de pantalla constante (24 px a zoom 3 → 42 px desde zoom 6) y oculto del lado lejano del globo; el marcador queda como anillo en la base y sigue siendo el que recibe clic, arrastre y foco. Si la capa falla, el mapa vuelve a las insignias 2D. Se descartó cargar glTF (peso, licencias, otra dependencia). **Bug previo arreglado:** con las dependencias pre-empaquetadas de Vite, el worker de MapLibre fallaba (`ERR_FAILED`) y ninguna capa GeoJSON se dibujaba (las conexiones nunca se veían en el mapa); ahora se importa con `?worker&url`, `setWorkerUrl` y `worker.format: 'es'` en `vite.config.ts`. **Otros:** el atenuado del mapa base pasó del filtro CSS del canvas a la pintura del raster (saturación y brillo; en oscuro el brillo se invierte), para no teñir líneas ni modelos; la atribución empieza plegada (el «i» desplegado chocaba con la fila inferior a 1280 px); con el lienzo angosto «Agregar nodo» y «Referencias» muestran solo su ícono (con nombre accesible). Tests: `mapModel.test.mjs`, `nodeModels.test.mjs`, `mapView-browser.mjs` (ver `docs/testing.md`).
- 2026-12-02 — **Read performance: lists and lookups that loaded whole graphs, missing indexes.** Found by reading the
  code, not by profiling production; nothing was measured on real data. (1) **`GET /projects/{id}/versions`**
  (`VersionQueryService.list`, used by five screens of the front, often only for a version's name) walked
  `project.getVersions()` and each `getNodeSnapshot()`: every node entity of every version, one version at a time, with
  the ~13 subtype tables of `BaseNode` (`JOINED`). It now runs two projection queries —
  `ProjectRepository.findActiveVersionRows` and `VersionRepository.findCurrentNodeRows` (all versions at once, `REMOVED`
  nodes left out in SQL) — and reads the caller's membership with `findByProjectIdAndUserId` instead of loading every
  member. The response is unchanged. `VersionQueryServiceDatabaseTest` pins that the number of statements does not grow
  with the number of versions. (2) **Looking up one version of a project** (`EconomicService.authorize`, so every
  economic/scenario endpoint behind it, `ScenarioAccess`, `ScenarioComparisonService`, `ProjectService.saveVersion`) no
  longer filters `project.getVersions()` in memory: `ProjectRepository.findActiveVersion(projectId, versionId)` /
  `EconomicService.activeVersionOf`. Same answers (inactive or foreign version: not found). Still loading every version,
  because they need them all: `ScenarioStatusService.list`, `ScenarioConfigurationService.readiness`,
  `VersionAccessService.resolveForProject`. (3) **Lazy where eager was wasteful:** the three `Version` references of `VersionConflict` (listing conflicts loaded
  three versions per row). **Tried and reverted, both caught by the tests:** (a) `Version.parentVersion` lazy. On
  PostgreSQL, `VersionService.lockScenario` / `EconomicService.lock` (`refresh(version, PESSIMISTIC_WRITE)`) then took
  follow-on locks row by row over the cascaded history (`select id … for update` per `connection_change` and
  `node_connection`): editing a node went from 10 to 67 statements (`VersionEditCostPostgreSqlIT`; H2 does not show it).
  Making it lazy needs the row lock redone first (e.g. `lock` the row, then a plain `refresh`), measured on PostgreSQL.
  Its cost today: loading one version loads its ancestors, one select per level; the hot lists no longer load `Version`
  entities (points 1 and 2). (b) `ConnectionChange.changedConnection/resultConnection` lazy. The proxies it creates are
  the same instances the version's `connectionSnapshot` then holds in that session, and `EconomicInputCodec.freeze`
  serializes the snapshot with its own `ObjectMapper`: simulations failed (`No serializer found for
  ByteBuddyInterceptor`, `BrokenGraphScenarioTest`), and even with the proxy fields ignored a frozen snapshot could stop
  matching a stored one. **Rule: an entity that ends up in a node or connection snapshot must not be reachable through a
  lazy to-one.** **Deliberately left eager:** `NodeChange.changedNode/resultNode` — `BaseNode` is an
  abstract `JOINED` hierarchy, so a lazy proxy is a `BaseNode` and not a `Well`: merges put those nodes into snapshots
  and the simulator, the investment-cost strategies and `VersionService` branch on the concrete class (`instanceof`), so a proxy there would be a
  silent wrong answer; and `BaseNode.type/investmentCost/graphData` and `Well.declineCurve`, which every reader of a node
  needs (diagram, simulation, economics) and which Hibernate joins in the same statement, so lazy would turn one query
  into N. (4) **`GET /version/{id}` returns `VersionResponseDTO`**, built inside the read transaction: same shape as
  before except that `parentVersion` (the whole parent, with its snapshots, history and own parent up to the root) is
  now `parentVersionId`. No screen of the front calls it (checked); `version-get.json` (golden) was regenerated.
  `PATCH /version/{id}`, `PATCH /version/merge/{id}` and `POST /version/createtest` still return the entity (the front
  ignores their bodies). (5) **`V31__add_missing_indexes.sql`** (written as V30; renumbered when master's `V30__plant_storage_and_well_maintenance` arrived): 25 indexes on foreign keys and lookup columns that had
  none — notably `version(versions_id)` (the project's versions), `version(parent_version_id)`, `node_change` /
  `connection_change` by version, the reverse side of `versionXNode` / `versionXConnection`,
  `investment_cost_component(components_id)`, `base_node(identity_id)`, the ends and identity of `node_connection`, and
  `economic_job(scenario_id, status)`. Only `CREATE INDEX IF NOT EXISTS`, inside Flyway's transaction (not
  `CONCURRENTLY`: it locks writes on each table while it builds; fine at the current sizes, plan a quiet moment on a big
  database). Checked on PostgreSQL 16 from V1 to V31 and re-run. **Not done here (biggest remaining cost):** the status
  of every scenario is recomputed on each listing, and the Escenarios and Comparar screens poll every 2.5 s while
  something simulates — per scenario it reads *every* evaluation and job (with their JSON) to keep the newest, and
  freezes and canonicalizes the version's nodes twice (`ScenarioService.dtos`, `ScenarioStatusService.list`).

## Comparación: se elimina el recuadro «Para leer con cuidado» — 2026-12-02
- 2026-12-02 — Por pedido, se eliminó del resultado de la comparación el recuadro amarillo «Para leer con cuidado» (`readingWarnings` y su `Alert` en `ComparisonResults`). **Dejaron de mostrarse** las advertencias de comparabilidad del backend: `DIFFERENT_CURRENCY` (monedas distintas), `DIFFERENT_START_YEAR` (años de inicio), `DIFFERENT_HORIZON` (horizontes), `DIFFERENT_WACC` (tasas de descuento), `MIXED_EVALUATION_MODES` (deterministas con probabilísticas), `DIFFERENT_ROUND_COUNT` (cantidad de rondas), `DIFFERENT_SIMULATION_VERSION` (versiones del simulador) y, si el backend la emite, `INCOMPLETE_RESULTS`. El backend las sigue calculando y devolviendo en `warnings`; la pantalla ya no las lee. `STALE_EVALUATION` no cambia: la leen las tarjetas (`staleEvaluationIds`) y sus chips de estado. Si se vuelve a necesitar avisar de monedas o WACC distintos, hay que mostrarlo en otro lugar; nada más dependía del recuadro.
- 2026-12-02 — **Cadena de valor: la caja muestra la capacidad (solo front).** La caja de cada nodo pasa de «Pérdida» a «Capacidad» como dato principal (un decimal, barra de 4 px de 0 a 100 %); la pérdida va en el `title` de la caja («Pérdida: 8,0 % de lo que le entra») y en su nombre accesible. «Mayor pérdida» pasa a «Mayor uso» (mayor uso de capacidad del escenario, comparado con un decimal, solo nodos medidos, sin destacar a ninguno en un empate); «Saturado» no cambia (umbral 95 %). Un escenario sin ningún nodo medido (simulación anterior al dato) conserva la caja anterior (Pérdida, su barra, «Mayor pérdida», «Pierde más en…»): en una pantalla pueden convivir ambos formatos, y la escala de las barras de pérdida es la de los escenarios que la muestran. Altos mínimos medidos: con capacidad 104 / 92 / 136 px (antes 124 / 112 / 156). A 1280 px «Capacidad» y su valor no caben en una línea en la columna de ocho: el valor baja bajo la etiqueta, a la derecha. Los cálculos, el backend y «Potenciales cuellos de botella» no cambian.
- V33 restores the configurable well maintenance loss at 0.2 percent for both existing and new wells. V32 removed the column. Recovering any earlier per-well overrides requires values recorded before V32 ran.
- 2026-12-02 — **Reportes (solo front).** Nuevo módulo del grupo Análisis, `/projects/:projectId/reports/:tab`, con tres
  pestañas que son rutas: *Flujo de fondos*, *Valores operativos* y *Comparaciones*. (1) **La elección vive en la
  dirección** (`?escenario=…&simulacion=…&vista=…`, `?comparacion=…` y el `#` de la sección), así que un reporte se
  comparte o recarga tal cual; las pestañas conservan la query y cambiar de proyecto la descarta. (2) **Permisos:** solo
  se ofrecen escenarios simulados de versiones cuyo resultado el usuario puede ver (`versionEconomics(...).canViewResults`);
  la entrada del menú usa `requires: 'scenarioReports'`, que se comporta como Comparaciones. (3) **Simulaciones con
  rondas:** el snapshot (schemaVersion ≥ 3) no guarda `result` ni `rawMetrics`, solo las estadísticas por año del flujo
  de caja y de los valores operativos. Por eso la vista «Media de N rondas» muestra media, P10/P50/P90, mínimo, máximo y
  media acumulada del flujo de caja (solo la media tiene total), con un aviso que invita a elegir una ronda; cada ronda
  (`scenariosApi.round`) trae el estado completo de 12 líneas. Los valores operativos de la media son la media de cada
  nodo, año y métrica. (4) **Nunca cero por falta de dato:** un año faltante deja vacío el total y corta los acumulados;
  las celdas dicen «—», «No disponible» o «No hay dato». (5) **Comparaciones:** «Reportes detallados» sigue la decisión
  del equipo (tarjetas informativas y un único link junto al título, no uno por tarjeta): las cuatro tarjetas (Todos los
  indicadores, Flujos por nodo, Rondas y semillas, Año por año) no se pueden clickear y el link «Ir a Reportes» abre esa
  comparación en la pestaña Comparaciones de Reportes, donde están esas cuatro secciones. Una comparación sin guardar viaja
  en el estado de navegación (`comparacion=sin-guardar`) y, si ese estado se pierde (recarga), el reporte lo dice. El
  desplegable «Detalle completo» de la pantalla de resultado se eliminó: su contenido está, completo, en Reportes. Las
  rondas de cada escenario se cargan a pedido. Como en el resultado, el reporte tampoco muestra «Para leer con cuidado»
  (se quitó a pedido; ver la entrada de ese día). (6) Todos los
  reportes se descargan en CSV con números crudos. (7) `RouteTabs` ahora se desplaza dentro de su `nav` cuando no entra
  (tres pestañas largas a 320 px) en vez de desbordar la página. (8) Para construir sobre lo último, la rama mergeó
  `origin/arreglos-simulacion-v1` (que trajo `DetailedReports` y las tandas 1c/1d de comparación) y después `master`.
- 2026-12-03 — **Mapa 3D: modelos estirados al acercarse y vista inicial (solo front).** Pasado el zoom ~12 MapLibre deja de dibujar el globo y pasa a la proyección plana, y las dos leen la **altura** de `projectTileFor3D` en unidades distintas: metros en el globo, unidades mercator (como x e y) en el plano. `NodeModelsLayer` siempre pasaba metros, así que al acercarse cada modelo se volvía una columna miles de veces más alta. `shaderHeight` (`mapModel.ts`) convierte según `projectionTransition` (1 globo, 0 plano; en la transición, la unidad cuya mezcla da la altura real). **Precisión float32:** con coordenadas mercator absolutas (~0,3) el paso es de ~1,2 m, y desde ~zoom 19 la forma de un modelo de pocos metros se deformaba; en la variante `mercator` cada modelo se guarda ahora relativo a su posición y se dibuja con su propia matriz (`translatedMatrix`, producto en doble precisión), un `drawArrays` por nodo. El globo sigue con coordenadas absolutas (su shader las necesita) y con ~1,6 km por modelo la precisión no importa ahí. **Vista inicial:** al pasar a 3D la cámara se inclina 60° (el máximo de MapLibre; antes 50°), apunta al norte, se centra en los nodos ubicados y se aleja 1,5 niveles del encuadre de 2D (`globeEntryZoom`, mínimo zoom 3) para que se vea la curvatura y toda la cadena. Siempre reencuadra al entrar, aunque en 2D se hubiera hecho zoom a un nodo; sin nodos ubicados la cámara solo se inclina. Tests: `mapModel.test.mjs` (ver `docs/testing.md`).
- 2026-12-03 — **Pestañas Escenarios, Simulaciones, Comparaciones y Reportes lentas: el estado de los escenarios se lee por lotes.** Cierra el punto «Not done here» de *Read performance* (2026-12-02). Las cuatro pantallas dependen de `GET /comparisons/scenarios` (`ScenarioStatusService.list`) y de `GET /versions/{v}/scenarios` (`ScenarioService.list` → `dtos`); por escenario ejecutaban 7 sentencias y **leían todo el historial** de evaluaciones y de trabajos (cada trabajo trae `input_json`, el grafo congelado entero), y congelaban y canonizaban los nodos de la versión dos veces (disponibilidad y estado). Ahora: (1) `ScenarioStatusService.Loaded` lee en lotes configuraciones, borradores, trabajos en curso, **la última evaluación** (`EconomicEvaluationRepository.findLatestByScenarioIdIn`) y **el último trabajo sin su input** (`EconomicJobRepository.findLatestByScenarioIdIn` → `LatestJob`), y parsea cada configuración una vez; `ScenarioService.dtos` usa lo mismo por `ScenarioStatusService.checkAll` (estado + disponibilidad). (2) `ScenarioConfigurationService.readinessOf(version, scenario, pending, configuration)` recibe lo ya leído; la de dos argumentos sigue igual. (3) `EconomicInputCodec.freeze` recuerda su resultado **solo dentro de una transacción de solo lectura** (clave: id de versión + configuración + rondas + semilla; los nodos y conexiones de cada versión se convierten a JSON una vez; un rechazo también se recuerda); una transacción de escritura nunca comparte nada, y una versión sin id tampoco. (4) El JSON canónico de nodos y conexiones se arma una vez por versión y llamada (`CanonicalGraph`), no por escenario. (5) `EconomicService.evaluationDto(EconomicEvaluation)` (con `noRollbackFor = RuntimeException`, como las otras lecturas por elemento) evita volver a consultar la evaluación por id. **Medido** con `ScenarioStatusQueryBudgetTest` en H2, una versión con 2 y con 8 escenarios simulados: 30 / 72 sentencias → 19 / 19 (0 por escenario); 167 → 41 ms con 8 escenarios en esa fixture chica (grafos reales y historiales largos ganan más). El presupuesto del test baja a 1 por escenario y 25 en total. **Semántica intacta:** `SIMULATING` sigue saliendo de «algún trabajo en cola o corriendo» en `checkAll` y del último trabajo en `list`, como antes; un resultado ilegible sigue siendo `OUTDATED` y una falla de base de datos sigue sin ocultarse. Sin migración (los índices `(scenario_id, created_at)` son de V26 y `(scenario_id, status)` de V31). **Lo que sigue costando, por escenario:** `economics.validateConfiguration` (cálculo del motor con métricas en cero), el `Simulator` que arma `freeze` para validar el grafo (con otra configuración no se comparte) y comparar el snapshot guardado contra el actual; `ScenarioStatusService.list` y `ScenarioConfigurationService.readiness` siguen cargando todas las versiones del proyecto. Los listados de simulaciones de un escenario (`GET …/evaluations`, usados por Simulaciones y Reportes) siguen devolviendo cada snapshot completo. Sin cambios en el front: las pantallas hacen las mismas llamadas, ahora baratas.


## Lienzo: el zoom mínimo sigue el tamaño de la red — 2026-12-03
- 2026-12-03 — **Cadena de valor: una red grande se puede alejar hasta verla entera (solo front).** El lienzo usaba
  el mínimo fijo de React Flow (zoom 0,5): la rueda, *Alejar* y *Ajustar la vista* no bajaban de ahí, así que una red
  más grande que el lienzo a 0,5 nunca se veía completa. Ahora `DiagramCanvas` pasa `minZoom={canvasMinZoom(...)}`
  (`canvasLayout.ts`): **0,5** mientras la red entra en el lienzo a zoom 1 o más (redes chicas y medianas, sin
  cambio); si es más grande, la **mitad** del zoom que la encaja entre las filas de herramientas
  (`MIN_ZOOM_FIT_SLACK`), redondeado hacia abajo a centésimas (un arrastre no lo cambia en cada cuadro), nunca menos
  de **0,02** (`CANVAS_FLOOR_MIN_ZOOM`). El tamaño de la red sale de las posiciones guardadas (o de la grilla de
  nodos sin posición) más `NODE_SIZE` (`diagramBounds`); el del lienzo, de un `ResizeObserver` (ahora también mide
  el alto). El primer ajuste no cambia: sigue sin bajar de 0,75 (`INITIAL_FIT_MIN_ZOOM`). El minimapa usa el mismo
  mínimo. **Costo:** debajo de 0,5 el texto de las tarjetas y los puntos de conexión se ven muy chicos; es solo para
  ubicarse en la red, para editar hay que acercarse. *Verificación:* `nodeCard.test.mjs` cubre el cálculo;
  `nodeCard-browser.mjs` (48 nodos bajan de 0,5; 600 nodos entran enteros con *Ajustar la vista* y la rueda aleja
  más) quedó escrito pero **no se corrió** (Playwright no está instalado en esta máquina).

## Tablas: encabezados alineados en Reportes y Comparación — 2026-12-03
- 2026-12-03 — **Encabezados de tabla en una misma línea (solo front).** En Reportes › Valores operativos, «Año por año
  de un nodo» ponía la unidad de cada columna en una segunda línea debajo del nombre, mientras «Año / período» quedaba
  centrado: los encabezados no compartían línea. Ahora la unidad va al lado del nombre, entre paréntesis («Entrada
  (u)», «Paradas (eventos)»), y todos los encabezados son de una línea (`whitespace-nowrap`; la tabla ya scrollea dentro
  de su región). En Comparación › «Más indicadores económicos», «Escenario» no tenía `align-bottom` y quedaba a media
  altura frente a los nombres partidos en dos líneas; ahora todos se alinean abajo. *Verificación:* `npm test` pasa (994); las
  aserciones nuevas de `reports-browser.mjs` y `comparisonResult-browser.mjs` quedaron escritas pero **no se corrieron**
  (Playwright no está instalado en esta máquina); el antes/después se miró con el CSS real de la app en el navegador.

## Comparación: barra de capacidad con color y sin «Solo en este escenario» — 2026-12-03
- 2026-12-03 — **Cadena de valor: la barra deja de ser gris (solo front).** El relleno de la barra de «Capacidad» (y
  de «Pérdida») era `ink-500`: al 100 % se leía como una barra vacía o deshabilitada, sobre todo en la caja ámbar de
  «Saturado». Ahora es `brand-600`, y `warn-700` cuando el nodo está «Saturado» (el mismo tono de «Al límite» en
  «Potenciales cuellos de botella»). El color no es la única señal: el porcentaje y el chip siguen escritos.
- 2026-12-03 — **Se quita «Solo en este escenario».** Un nodo que está en una sola de las cadenas comparadas ya no
  lleva esa línea bajo la caja (era ruido); quién lo tiene sigue en el texto al pasar el cursor. «En N de M
  escenarios» se mantiene.

## Easter egg: Messi enano con Ctrl + Alt + 6 + 9 — 2026-12-03
- 2026-12-03 — **Atajo secreto que muestra una foto de «Messi enano» (solo front).** Con Ctrl y Alt apretadas, tocar el
  6 y el 9 (en cualquier orden, con hasta 1,5 s entre uno y otro) abre un `Modal` con la foto chica. Funciona en toda la
  app, también en el login y con el foco dentro de un campo de texto: `MessiEnano` se monta una vez en `App.tsx` y
  escucha con `useSecretChord`. La lógica vive en `utils/secretChord.ts` (`createChordDetector`, sin DOM). Se compara
  `event.code` y no el carácter: en Windows Ctrl + Alt es AltGr y la fila de números puede escribir otros símbolos.
  También valen el 6 y el 9 del teclado numérico; cualquier otra tecla, o soltar Ctrl/Alt, corta el acorde. Se cierra con
  Esc, la X o un clic afuera. **Foto:** `src/assets/messi-enano.jpg`, de Hossein Zohrevand vía Wikimedia Commons
  (*Lionel-Messi-Argentina-2022-FIFA-World-Cup (cropped).jpg*, **CC BY 4.0**); la licencia exige atribución, por eso el
  pie de la ventana la nombra: no se quita. *Verificación:* `secretChord.test.mjs` (10 casos) y una prueba a mano en
  Chromium (el acorde abre la ventana, la imagen carga y Esc la cierra).

## Messi enano y íconos de la barra quitados — 2026-12-08
- 2026-12-08 — **Se elimina el easter egg «Messi enano» (solo front).** Se borraron `MessiEnano.tsx`, `useSecretChord.ts`,
  `utils/secretChord.ts`, `assets/messi-enano.jpg` (con su atribución CC BY 4.0) y `secretChord.test.mjs`; `App.tsx` ya no
  monta `<MessiEnano />`. La entrada del 2026-12-03 queda como historia: el atajo Ctrl + Alt + 6 + 9 ya no hace nada.
- 2026-12-08 — **Se quitan la lupa y la campana hardcodeadas de la barra superior (solo front).** Eran decoración
  (`aria-hidden`, sin acción). `TopBarDecorations` conserva solo el «?» de la guía de uso; `BellIcon` se borró de
  `icons.tsx` (`SearchIcon` sigue en `SearchField`). El espacio reservado al lado de la ruta baja de 96 px a 60 px (enlace
  de 44 px + 16 px hasta el menú de usuario), así que los nombres largos tardan más en pasar de `full` a `compact`/`wrap`.
  Cuando haya búsqueda o notificaciones reales, deben ser botones con `aria-label`. Tests: `topBarLevels.test.mjs`,
  `topBarHeadings-browser.mjs` (no corre en `npm test`; no se ejecutó).

## Public landing and read-only case — 2026-12-20

- Reserve `/` for the public site, including visitors who already have a session. Use `/app` for workspace redirects. 
  Navigation across the two entry points uses regular links.
- The example uses saved simulation results, illustrative positions and the editor node catalog. Keep the six locations 
  and capacities separate from customer data. Embedded map gestures and framing are opt-in so the editor keeps its 
  original behavior.
- Plan descriptions are indicative and do not enforce entitlements. Forms prepare a draft only. Analytics stays disabled 
  without a measurement ID.
- The public diagram reuses React Flow and EnerNode with fixed edges. Positions stay in component state across scenario 
  and view changes. Reset, a layout breakpoint change or reload restores the initial positions. The editable workspace 
  retains its own connection behavior.
- Landing motion is scoped to the public entry. Section entrances, smooth anchor navigation and disclosure transitions 
  respect reduced motion. Leave the embedded board’s global Space shortcut disabled so native summaries keep their 
  keyboard behavior.
- All four public audience panels share a single grid cell. The tallest panel sets the responsive height so switching 
  tabs keeps the FLNG photo and surrounding content in place. Keep inactive panels in layout and inert.
