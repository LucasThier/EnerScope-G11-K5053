# Domain model

The domain covers **users** and their **authentication**, **organizations**,
**projects** with scoped membership, **physical versions**, **simulation** and
**economic evaluations**.

## User

Persistent entity mapped to the `app_user` table.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | UUID | Primary key (from `BaseEntity`) |
| `mail` | String | Unique, normalised to lower-case |
| `firstName` | String | 2–60 chars |
| `lastName` | String | 2–60 chars |
| `passwordHash` | String | BCrypt hash, never exposed by the API |
| `platformRole` | PlatformRole | `ADMIN` or `USER`; the user's app-wide role. Stored as a string (`platform_role`) |
| `jobTitle` | String | Optional, ≤120 chars (`job_title`). Free-form descriptive title (e.g. "Senior Investment Analyst") shown next to the user in the app |
| `active` | boolean | Soft-activation flag (from `BaseEntity`) |
| `createdAt` | Instant | Audit timestamp (from `BaseEntity`) |
| `lastModified` | Instant | Audit timestamp (from `BaseEntity`) |

`BaseEntity` is a `@MappedSuperclass` providing the id, the `active` flag and the
audit timestamps to every entity.

**Platform role vs. scoped roles.** `platformRole` is distinct from the
organization/project membership roles below: it governs app-wide capabilities
(only an `ADMIN` may create arbitrary accounts). `PlatformRole` is carried in the
access-token `role` claim and mapped to a Spring Security `ROLE_*` authority.

**`jobTitle` is not a role.** It is descriptive text with no bearing on
authorization, and it is not carried in the token claims: it reaches the client
through `UserSummaryDTO` on login and refresh, both of which read the user from
the database. Set it at registration (including the bulk CSV `jobTitle` column) and change it afterwards with `PATCH /users/me`, which only edits the caller's own profile.

### Authentication & registration

Registration is **not** self-service. Accounts are created by:

- a platform **`ADMIN`** via `POST /auth/register` (may set the new account's
  `platformRole`, defaulting to `USER`); or
- an organization **owner** (an `OrganizationMember` holding
  `MANAGE_ORGANIZATION`) — or any platform `ADMIN` — via
  `POST /organizations/{id}/users` (one user) or
  `POST /organizations/{id}/users/bulk` (a CSV batch), which create `USER`
  accounts and add them to the organization (as `MEMBER` by default; the bulk CSV
  may set `OWNER`/`MEMBER` per row and, with an optional `jobTitle` column
  — aliases `job_title`, `job title`, `puesto`, `cargo`; ≤120 characters — the
  user's job title). A bulk file may hold **at most 500 data rows** (the header
  does not count); a larger one is refused whole with `400 The CSV file has more
  than 500 rows`, after the caller is authorized. A row that fails validation is
  skipped and reported with its line; it does not abort the batch.

The seeded `admin@enerscope.org` starts with `platformRole = ADMIN` and is the
bootstrap administrator.

## Organization

Persistent entity mapped to the `organization` table.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | UUID | Primary key (from `BaseEntity`) |
| `name` | String | 2–120 chars |
| `members` | List\<OrganizationMember\> | `@OneToMany`, owned by `OrganizationMember.organization`, cascade `ALL` + orphan removal |
| `projects` | List\<Project\> | `@OneToMany`, owned by `Project.organization`, cascade `ALL` + orphan removal |

## OrganizationMember

Persistent entity mapped to the `organization_member` table. Join entity
between `Organization` and `User` — used instead of a direct `@ManyToMany`
because membership carries its own roles/permissions.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | UUID | Primary key (from `BaseEntity`) |
| `user` | User | `@ManyToOne`, required |
| `organization` | Organization | `@ManyToOne`, required |
| `roles` | Set\<OrganizationMemberRole\> | `@OneToMany`, owned by `OrganizationMemberRole.member`, cascade `ALL` + orphan removal |

A `(organization_id, user_id)` unique constraint prevents adding the same user
to the same organization twice.

## OrganizationMemberRole

Persistent entity mapped to the `organization_member_role` table. Belongs to
exactly one `OrganizationMember` — roles are not a shared catalog, each
membership owns its own role instance(s).

| Field | Type | Notes |
| --- | --- | --- |
| `id` | UUID | Primary key (from `BaseEntity`) |
| `name` | String | Defaults to the `memberType` name — no dedicated naming API yet |
| `memberType` | `OrganizationMemberType` (enum) | `OWNER` \| `MEMBER` |
| `permissions` | Set\<`OrganizationMemberPermission`\> (enum) | `@ElementCollection` in `organization_member_role_permission`; `MANAGE_ORGANIZATION` \| `VIEW_ORGANIZATION` |

`OrganizationService` assigns permissions from a fixed `memberType` →
`permissions` mapping when a member is added (`OWNER` gets both permissions,
`MEMBER` gets `VIEW_ORGANIZATION` only). There is no API yet to define custom
roles or permission sets.

## Project

Persistent entity mapped to the `project` table.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | UUID | Primary key (from `BaseEntity`) |
| `name` | String | 2–120 chars |
| `description` | String | Up to 500 chars |
| `organization` | Organization | `@ManyToOne`, required |
| `members` | List\<ProjectMember\> | `@OneToMany`, owned by `ProjectMember.project`, cascade `ALL` + orphan removal |
| `versions` | List\<Version\> | `@OneToMany`, owned by `Version.project`, cascade `ALL` + orphan removal |

Project export is a separate module/ticket, not modeled yet.

## ProjectMember

Persistent entity mapped to the `project_member` table. Join entity between
`Project` and `User` — used instead of a direct `@ManyToMany` because
membership carries its own roles/permissions.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | UUID | Primary key (from `BaseEntity`) |
| `user` | User | `@ManyToOne`, required |
| `project` | Project | `@ManyToOne`, required |
| `roles` | Set\<ProjectMemberRole\> | `@OneToMany`, owned by `ProjectMemberRole.member`, cascade `ALL` + orphan removal |

A `(project_id, user_id)` unique constraint prevents adding the same user to
the same project twice.

## ProjectMemberRole

Persistent entity mapped to the `project_member_role` table. Belongs to
exactly one `ProjectMember` — roles are not a shared catalog, each membership
owns its own role instance(s).

| Field | Type | Notes |
| --- | --- | --- |
| `id` | UUID | Primary key (from `BaseEntity`) |
| `name` | String | Defaults to the `memberType` name — no dedicated naming API yet |
| `memberType` | `ProjectMemberType` (enum) | `ADMIN` \| `EDITOR` \| `EXECUTIVE` |
| `permissions` | Set\<`ProjectMemberPermission`\> (enum) | `@ElementCollection` in `project_member_role_permission`; `MANAGE_PROJECT` \| `EDIT_PROJECT` \| `VIEW_PROJECT` |

`ProjectService` assigns permissions from a fixed `memberType` →
`permissions` mapping (`ProjectMember.defaultPermissionsFor`) when a member is
added or changes type (`ADMIN` gets all three permissions, `EDITOR` gets
`EDIT_PROJECT` + `VIEW_PROJECT`, `EXECUTIVE` gets `VIEW_PROJECT` only). There is
no API yet to define custom roles or permission sets. The column is a plain
`VARCHAR(30)` without a `CHECK`, so adding `EXECUTIVE` needed no migration.

## Membership rules (platform, organization, project)

Four role scopes exist and they are independent of each other:

| Scope | Where it lives | Values | What it governs |
| --- | --- | --- | --- |
| Platform | `User.platformRole` | `ADMIN` \| `USER` | App-wide administration (user ABM, organization ABM, detached versions). |
| Organization | `OrganizationMemberRole.memberType` | `OWNER` \| `MEMBER` | Who may manage an organization's people (`MANAGE_ORGANIZATION`). |
| Project | `ProjectMemberRole.memberType` | `ADMIN` \| `EDITOR` \| `EXECUTIVE` | Who may manage a project, who may only edit its content and who may only read it (`EXECUTIVE`). |
| Version | `VersionMemberRole.memberType` | `ADMIN` \| `EDITOR` (per vertical) \| `SIMULATOR` | What each project member may do on one version; overrides the project role there. Never held by an `EXECUTIVE`. |

- **A project `EXECUTIVE` is read-only everywhere and holds no version roles.**
  Its only permission is `VIEW_PROJECT`, so it sees every version of the
  project (`source` `PROJECT_FALLBACK`, `effectiveRole` `EXECUTIVE`, `canView`
  only) and can do nothing on any. Granting or changing a version role for one
  is `400`; turning an existing member into an `EXECUTIVE` deletes their
  version memberships in that project in the same transaction
  (`ProjectService.changeMemberRole`). The project summaries' `myRole` has an
  `EXECUTIVE` branch next to `ADMIN` and `EDITOR`, in that order of precedence.

- **A project member must belong to the project's organization.** `ProjectService.addMember`
  looks the candidate up in `organization_member` first and rejects the request
  with `User is not a member of the project's organization` otherwise — *also*
  for a platform `ADMIN`, who gets no exemption here. An inactive organization
  membership counts as not belonging.
- **Removing someone from an organization removes them from its projects.**
  `OrganizationService.removeMember` deletes every `ProjectMember` row of that
  user inside the organization (`findByUserInOrganization`) before deleting the
  organization membership, in one transaction.
- **The reverse does not hold:** removing someone from a project leaves their
  organization membership untouched.
- **A version role overrides the project role, on that version only — except
  for the project administrator.** With a version role, `VersionAccessGuard`
  and `VersionAccess` decide from it alone; without one they fall back to the
  project role (`VersionCapability` names the project permission each
  capability falls back to); a platform `ADMIN` can do everything. A version
  `EDITOR` edits its own vertical plus `INTERNAL_CONSUMPTION` and may simulate
  through a **stored** `SIMULATE_VERSION` permission (migration `V24`; the rule
  in code was removed). **A project `ADMIN` (an active
  member holding `MANAGE_PROJECT`) administers every version of the project
  whatever version roles they hold**; their explicit roles are kept and shown
  but never narrow them. `GET /projects/{id}/access` returns the result per
  version: `source` is `PLATFORM_ADMIN`, `PROJECT_ADMIN`, `VERSION_ROLES` or
  `PROJECT_FALLBACK`, and `canManageRoles` says whether the caller may assign
  roles on that version.
- **Only the project `ADMIN` and the platform `ADMIN` assign, revoke and list
  version roles** (`assertCanManageVersionRoles`; also the member-candidates
  listing). A version `ADMIN` who is not a project admin cannot. `MANAGE_VERSION`
  still covers deleting the version, being the destination of a merge,
  resolving conflicts and re-parenting. A version member holds any number of
  roles at once; roles are granted and revoked one by one, and `PUT
  /version/{id}/members/{memberId}/roles/{roleId}` changes one in place (same id,
  membership kept, permissions replaced by the new type's defaults).
  `GET /projects/{id}/version-members` lists every active version with its
  members and roles in one call.
- **A version role needs an active project membership, project and version.**
  Granting one requires being an active project member, and the guard only
  counts a role while the `project_member` row exists **and is active**, the
  project is active and the version is active (`findEffectiveByVersionIdAndUserId`):
  deactivating the version or the project cuts off its role holders, while a
  platform `ADMIN` still reads it. The rows stay in the table. `ProjectService`
  still copies every row of the parent, including those of deactivated users
  (tested) or of people outside the project (by reading the code), when a child
  is created; they are inert (never effective) but are not cleaned up.
- **Creating a child version.** The child receives a copy of the parent's
  version roles (vertical and permissions included; later changes do not
  propagate), and **its creator becomes `ADMIN` of the child** unless they are a
  project or platform admin (who already administer it). Root versions (no
  parent) can be created only by a project `ADMIN` or a platform `ADMIN`;
  `GET /projects/{id}/access` reports it as `canCreateRootVersions` (true for
  `MANAGE_PROJECT` and the platform admin, false for a project `EDITOR`; it was
  `canCreateVersions` and followed `EDIT_PROJECT`).
- **Deleting a version deletes its subtree**, in one transaction, and needs
  permission to administer every version in it; a descendant of another
  project, or of none, can only be deleted by a platform `ADMIN`. Nothing is
  deleted when any descendant is refused.
- **Leaving a project or an organization removes the version roles.**
  `ProjectService.removeMember` and `OrganizationService.removeMember` delete
  the person's `version_member` rows in the affected projects, in the same
  transaction and only after the last-admin guards pass. `addMember` deletes
  any leftover rows, so a re-added member starts from the project role.
- **Role endpoints check the permission before the version exists.**
  `assertCanManageVersionRoles` runs before the lookup, so for anyone but a
  platform `ADMIN` an unknown version id answers `403`; only a platform `ADMIN`
  gets `404`. (A non-existent *project* still answers `404` before `403` on
  `GET /projects/{id}/access` and the economic endpoints — known debt in
  `considerations.md`.)

### The last owner and the last administrator are protected

Both guards count only memberships that are **active and belong to an active
user**; a membership or account that is already deactivated does not keep a
seat warm, and a guard that does not apply is not even queried.

| Rule | Where | Message (HTTP `400`) |
| --- | --- | --- |
| An organization must keep one owner | `OrganizationService.assertNotLastOwner`, via `OrganizationMemberRepository.countOwnersByOrganization` | `The organization would be left without an owner` |
| A project must keep one administrator | `ProjectService.assertNotLastAdmin`, via `ProjectMemberRepository.countAdminsByProject` | `The project would be left without an administrator` |
| Leaving an organization must not orphan a project | `OrganizationService.assertNoProjectLeftWithoutAdmin`, via `ProjectMemberRepository.countProjectsLeftWithoutAdmin` | `A project in this organization would be left without an administrator` |

- The first two guards fire on **both** paths that could empty the role:
  removing the member and demoting them. A *promotion* never consults the count,
  and asking for the role the member already has is a no-op that never reaches
  the guard. The third guard runs on the organization **removal** only —
  changing an organization role cannot touch a project role, so there is nothing
  for it to orphan.
- **A platform `ADMIN` does not skip them.** The checks run after
  `assertCanManageUsers` / `assertCanManageProject`, so being a platform admin
  decides only *whether the caller may act*, never *whether the organization or
  project may be left headless*. The way out of a one-owner organization is to
  promote somebody else first.
- **The third rule rejects the cascade rather than trimming it.** When the
  person being removed from the organization is the only administrator of one of
  its active projects, the whole removal is refused — nothing is deleted, not
  the organization membership and not the project memberships — instead of
  removing them from the organization and quietly leaving that project without
  an administrator. The frontend surfaces it as "algún proyecto de la
  organización quedaría sin administrador".

`frontend/src/utils/membershipGuards.ts` mirrors the first two rules in the UI
(the action is disabled with a reason before it is attempted), and
`src/api/errors.ts` translates all three backend messages. The backend remains
the authority: the UI mirror only sees the members of the screen it is on.

## Version and Scenario (glossary)

- **Versión = base física.** The network model of a project (nodes, connections, branches
  through `parentVersion`). Entity `Version`, table `version`.
- **Escenario = configuración económica y de simulación.** The economic rules and simulation
  settings that rest on a version, with the simulations and results produced from them.
- **Current state:** `Scenario` is its own entity (table `scenario`) and a version holds **several** of them (up
  to 20; `1 version → N scenarios`, a scenario never belongs to two versions). The economic configuration, drafts,
  jobs and evaluations (`economic_configuration`, `economic_draft`, `scenario_draft`, `economic_job`,
  `economic_evaluation`) and the items of saved comparisons (`scenario_comparison_item`) hang from `scenario_id`;
  they still also carry `version_id` (double write) until the final "contract" migration (E7, **not done**).
  The screens say "Versión" for the physical base and "Escenario" for its economic configuration. The steps E3 to
  E6c below tell how it got here, in order.
- **E3 (migration `V26`, expand only):** table `scenario` (`Scenario`: `version`, `name` ≤ 120,
  `defaultScenario`). Each version has one **default scenario, "Escenario <version name>"** (new versions; those from V26 keep "Escenario base") (created by V26
  for every existing version, active or not, and, for new versions, when the version is created — see E6b below).
  A name is unique inside its version ignoring case among the *active* scenarios (a deleted one
  frees it); at most one active default per version (both are partial/expression unique indexes).
  The limit of scenarios per version (20, `enerscope.scenarios.max-per-version`) is enforced by the
  service, not the database. The six tables that hang from a version's economics
  (`economic_configuration`, `economic_draft`, `scenario_draft`, `economic_evaluation`,
  `economic_job`, `scenario_comparison_item`) gain a **nullable `scenario_id`**, backfilled to the
  version's default scenario and written together with `version_id` on every new write ("double
  write").
- **E4a (migration `V27`):** the `UNIQUE (version_id)` of `economic_configuration`, `economic_draft` and
  `scenario_draft` are dropped and replaced by unique indexes on `scenario_id` (one configuration, one draft
  and one scenario draft **per scenario**; a version may now hold several scenarios). **Every read of those
  tables and of `economic_evaluation` / `economic_job` now goes by `scenario_id`**, resolving the version's
  default scenario inside the services (`ScenarioDefaults.existing` for reads, which never creates one;
  `forVersion` for writes). The endpoints and service signatures are unchanged (still addressed by version)
  (creating a second scenario arrived in E4b, below). `version_id` keeps being written everywhere; dropping it, with
  the `NOT NULL` on `scenario_id`, is the last "contract" migration (E7), **not done**: those columns are still debt.
- **Every active version has its default scenario from creation (E6b):** `VersionService.saveVersion` creates "Escenario base" (empty) in the same
  transaction, for a root version, a branch and a detached version. A branch does **not** inherit its parent's scenarios or economics (branching
  copies only nodes, connections and version roles); it is born with its own empty base scenario. Deleting a version row (physical today) deletes its
  scenarios (`ON DELETE CASCADE`). **A version that has simulation jobs, saved evaluations or saved comparison items — or has a version below it that does — cannot
  be deleted: `DELETE /version/{id}` answers `409` and deletes nothing (E6c).** Logical deletion of versions is a pending product decision.
- **Scenario fields and status:** `Scenario` has `name` (≤ 120, trimmed), `defaultScenario`, `active` (a deleted
  scenario is only deactivated) and its `version`. The API adds `configured`, `draftPending` and a `status`
  (`UP_TO_DATE`, `OUTDATED`, `NEVER_SIMULATED`, `SIMULATING`); `OUTDATED` does not say whether the scenario's own
  configuration or its version's nodes changed. The limit comes from `ScenarioLimits`
  (`enerscope.scenarios.max-per-version`, default 20, at least 1).
- **E4b (scenario API):** scenarios can now be created, renamed, duplicated and deleted (logically,
  `active = false`) through `/projects/{p}/versions/{v}/scenarios` and `/projects/{p}/scenarios/{s}`; the economic
  configuration, drafts, simulations and results of a scenario are served under `/scenarios/{s}/...`
  (see [`backend/README.md`](../backend/README.md#scenario-api)). `EconomicConfigurationEntity`,
  `EconomicDraftEntity` and `ScenarioDraft` map `version` as `@ManyToOne` (no longer unique) and `scenario` as unique.
  **The scenario holds only the economic and simulation part**: node values ("Operación") belong to the version and
  are edited on the node, so saving a scenario never clones or changes nodes. A scenario is *up to date* only while
  its configuration **and** its version's nodes and connections equal what its last simulation froze: editing a node
  makes every scenario of that version outdated; editing one scenario's economics outdates only that one.

## Version

Persistent entity mapped to the `version` table. **Minimal slice** — only
`name`, the owning `project` and an optional `parentVersion` self-reference.
No creation timestamp field of its own; it reuses `createdAt` from
`BaseEntity` instead of duplicating it.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | UUID | Primary key (from `BaseEntity`) |
| `name` | String | 2–120 chars |
| `project` | Project | `@ManyToOne`, required |
| `parentVersion` | Version | `@ManyToOne`, self-reference, optional (the first version of a project has none) |
| `lastModified` | Instant | From `BaseEntity`. Last change of the version or of its content (see below); orders `GET /projects/{id}/versions` |

`lastModified` moves when the version is created, renamed or re-parented, and — through `Version.markModified()`,
because those changes only touch collections and other tables — when nodes or connections are added (CSV import
included), edited or deleted, when a node's name or state changes (soft delete included), when the version receives a
merge (the parent only) and when one of its conflicts is resolved (unless neither version has the element anymore).
Moving a node on the canvas or the map does not move it. Dates stored before this rule were not backfilled.

`ProjectService.saveVersion` rejects a `parentVersion` that belongs to a
different `project` than the one the new version is being created under, and a
version without a parent (a root) can only be created by a project `ADMIN` or a
platform `ADMIN`. `VersionLineage` applies the same-project rule when merging,
resolving conflicts and re-parenting.

A `Version` now **owns the diagram**: its `nodeSnapshot` (`List<BaseNode>` via
the `versionXNode` join table) and `connectionSnapshot` (`List<NodeConnection>`
via `versionXConnection`) are the nodes and edges the editor renders, and the
diff log (`nodeChanges`/`connectionChanges` via `NodeChange`/`ConnectionChange`)
records the per-version changes. `VersionService` exposes the full in-version
node/connection ABM (`addNodeToVersion`, `editNodeInVersion`,
`deleteNodeFromVersion`, and the connection equivalents), a read model
(`getDiagram` → `DiagramDTO`) and a presentation-only `updateNodePosition`. See
[`Node model`](#node-model) below.

> The earlier blockers noted here (non-persistable `NodeChange`/`ConnectionChange`
> and a Flyway `V2` collision) are **resolved**: those classes are entities and
> only `V2__create_nodes.sql` remains.

## Node model

The LNG value chain is modelled as a graph of typed nodes joined by connections,
both scoped to a `Version`.

### BaseNode

Abstract `@Entity` (JOINED inheritance) mapped to `base_node`, extended by every
concrete node type (`Well`, `GatheringNetwork`, `TreatmentPlant`, `Pipeline`,
`PipelineConnection`, `CompressingPlant`, `GroundBasedLiquefactionPlant`,
`FLNGUnit`, `SeaportTerminal`, `LNGCarrier`, `InternalConsumption` and
`IndustrialConsumption`).

| Field | Type | Notes |
| --- | --- | --- |
| `id` | UUID | Table primary key (from `BaseEntity`). **Connections reference nodes by this `id` within a version.** |
| `identityId` | UUID | Cross-version identity: the same real node keeps this id across versions (used by the diff/merge logic). |
| `name` | String | |
| `state` | NodeStateEnum | `RUNNING` \| `PROPOSED` \| `PENDING` \| `REMOVED` |
| `type` | NodeTypeData | `@OneToOne` — `vertical` / `role` / `nodeType` enums; `vertical` and `role` are derived from `nodeType` (`NodeTypeEnum`) and rejected with `400` if they disagree |
| `graphData` | NodeGraphData | `@OneToOne` — see below |
| `investmentCost` | InvestmentCost | `@OneToOne` |
| plus per-type fields | | capacities, costs, etc. |

`FLNGUnit` keeps two separate numbers: `shipCapacity` (the vessel) and
`gasConsumption` (its own gas use). They are independent; the node detail
returns both. Earlier edits copied one into the other — see
[`considerations.md`](considerations.md) (*`FLNG_UNIT` edit no longer copies…*).
`TreatmentPlant.contaminantWaste` is accepted by the DTO but **not persisted**
(it reads back as `0`).

`startupDate` and `maintenanceDuration` (hours) are optional base values: an edit that **omits** them keeps the
stored value (`NodeService.keepOptionalBaseValues`), a present one updates it, a negative duration is refused (`400`).
**A start-up date cannot be cleared by sending `null`**; that needs an explicit mechanism that does not exist yet
(see *Deuda de escenarios* in [`considerations.md`](considerations.md)).

### NodeGraphData

Presentation data of a node, holding **two independent, nullable positions**:

| Field | Type | Notes |
| --- | --- | --- |
| `graphPosition` | GraphPosition (`@Embeddable`) | `x` / `y` — abstract position on the diagram canvas |
| `geographicalPosition` | GeographicalPosition (`@Embeddable`) | `longitude` / `latitude` — real-world position for the map/globe view (MapLibre `[lng, lat]` order) |

The two are independent: a node can have a diagram position without a
geographical one, and vice versa.

### NodeConnection

Edge between two nodes (`node_connection` table): `identityId`, `fromNodeId`,
`toNodeId` (both referencing endpoint node `id`s within the version).

## Economic And Configuration

The economic configuration of a **scenario** (see [Version and Scenario](#version-and-scenario-glossary)).

`EconomicConfigurationEntity` has a required Version reference, a **unique Scenario reference** (one
configuration per scenario, V27), a typed configuration serialized as JSON text and an optimistic-lock revision.
`EconomicEvaluation` has a required Version reference, a Scenario reference and immutable input/output
snapshot JSON. Both inherit `BaseEntity`. The configuration records below are
owned values, not separate shared JPA entities:

- `EconomicConfiguration`: investment year, operating horizon, currency, WACC,
  selected boundary and all rule collections.
- `TaxEntity`: hypothetical jurisdiction label, rate, loss carry-forward policy,
  opening losses, expiry, compensation limit and payment lag.
- `NodeEconomicProfile` / `Ownership`: version-specific node rules and shares.
- `EconomicRule` / `Occurrence`: concept, income/expense direction, cash/non-cash,
  driver, tariff, units, dates and optional internal counterparty.
- `CommercialContract`: delivery node and revenue rule, separate from physical assets.
- `CapitalAsset`: purchase/payment, cost, residual, service month and useful life;
  generates capitalizable cash outflow and monthly depreciation/amortization.
- `TaxTreatment`: classification/deductible fraction for concept, taxpayer and validity.
- `MetricConversion`: explicit simulator-unit conversion or static driver quantity.

`AnnualNodeMetrics` records raw annual operational counters. `OperationalMetric`
contains the converted node/year/driver quantity consumed by `EconomicEngine`.
`EconomicEntry` preserves originating rule, node, contract, entity, counterparty,
classification, dates and allocated amount. `EconomicResult` contains entries,
metrics, `PeriodEconomicResult`, `EntityTaxResult`, `PendingBalance` and NPV.
`EvaluationDTO.Snapshot` also stores physical inputs and a snapshot schema version.

## Node/connection identity and clone-on-write

A version's `nodeSnapshot`/`connectionSnapshot` (`Version.java`) start as a
*shallow* copy of the parent's list when the version is created — same row
objects, same `id`s. Editing a node/connection a version inherited this way
must never mutate that row in place: it's still referenced by the parent's
(and any sibling's) own snapshot, so an in-place edit would silently change
what they see too.

`VersionService.editNodeInVersion`/`editConnectionInVersion` guard against
this: they check whether the version already has its *own* row for the
entity's `identityId` (from an earlier `addNodeToVersion`/edit in that same
version — checked by `identityId`, not by comparing objects or the raw id
the caller passed, since a `NodeChange`'s `changedNode`/`resultNode` may be a
different Java instance than what was just fetched). If it does, editing in
place is safe. If it doesn't (the row is still the parent's shared one),
`NodeCloner` (`org.enerscope.node.service`) clones it first — same
`identityId`, new `id` — and the edit is applied to the clone, which replaces
the original in this version's snapshot. The resulting `NodeChange`/
`ConnectionChange` records `changedNode`/`changedConnection` as the
*untouched* original and `resultNode`/`resultConnection` as the clone.
`NodeCloner` is a stateless static utility (not a Spring bean) specifically
so both `VersionService` and `VersionConflictService` can reuse it without
adding a mockable dependency.

`identityId` must stay stable for all of this to work — nothing in the merge
or conflict machinery re-derives it. `NodeService`'s `editWell`/`editTreatmentPlant`/
etc. (and `editPipelineConnection`) never write to `identityId` from the
incoming DTO, even though `BaseNodeDTO`/`PipelineConnectionDTO` carry an
`identity` field: that field exists for the ADD path (`saveWell` etc., where
a caller can supply an explicit identity, e.g. to set up a conflict for
testing) and must be ignored on edit, or a client sending back whatever
`identity` value its edit form happened to hold (a stale one, a copy-pasted
placeholder, anything other than the node's actual current one) would
silently reassign the node to a different conceptual identity mid-edit.

## Merging is differential, not a wholesale snapshot replace

`VersionService.mergeSubVersionIntoParent` used to replace the parent's
entire `nodeSnapshot`/`connectionSnapshot` with the merged subversion's. That
silently discarded anything the parent already had that the subversion never
touched — including, critically, whatever an *earlier, already-merged*
sibling had added: merging a second, untouched sibling would revert the
first sibling's contribution with no warning.

It now applies each of the subversion's own `nodeChanges`/`connectionChanges`
onto the parent's *current* snapshot as an upsert-or-remove keyed by
`identityId` (`VersionService.applyNodeChangesToSnapshot`/
`applyConnectionChangesToSnapshot`): a change with a `resultNode`/
`resultConnection` (ADD or EDIT) replaces whatever the parent currently holds
for that identity; a change with none (DELETE) removes it. Identities the
subversion never touched are left exactly as they were.

The change lists (the audit trail) are still combined, via
`mergeNodeChanges`/`mergeConnectionChanges`, but also keyed by `identityId`
now rather than raw row id — grouping by raw id never matched anything
across separate merges, since clone-on-write gives every edit a fresh id,
so a node changed across three merges used to accumulate three stale
entries (e.g. `ADD`, `EDIT`, `ADD`) instead of collapsing to one.
`mergeNodeChangesForNode`/`mergeConnectionChangesForConnection` fold the
*entire* chronological chain for one identity (the parent's already-stored
history, then this merge's new changes) down to a single net change: the
state right before that whole history began versus what it nets out to now
— ADD+DELETE across any number of intervening edits still cancels out to
nothing, EDIT+EDIT still collapses to one EDIT, and it stays correct no
matter how many merges have touched the identity by now.

`NodeChange.changedNode`/`resultNode` (and the `ConnectionChange`
equivalents) are `@ManyToOne`, not `@OneToOne`: several change rows can
legitimately reference the same node/connection (its `resultNode` from an
ADD can later be some other change's `changedNode`), and `@OneToOne` makes
Hibernate infer a DB-level uniqueness the real schema was never given.

A merge is **refused** (`409`, `VERSION_HAS_PENDING_CONFLICTS`, nothing changed) while the subversion has unresolved
conflicts, counting the same ones its conflict list shows (conflicts recorded against another project are left out).
It does not cover direct edits of the parent, which a later merge still overwrites without detecting anything.

## VersionConflict

Persistent entity (`version_conflict`). Created **automatically** by
`VersionService.mergeSubVersionIntoParent` (through
`VersionConflictService.recordMergeConflicts`) — there is no detection
endpoint. `Version` itself keeps no merge metadata; everything lives here.

Entities are matched across versions by `identityId` (on `BaseNode`/
`NodeConnection`), not by primary key `id` — two versions can hold
independent rows for the same conceptual node/connection, but `identityId`
stays stable across edits. For every identity the merged subversion touched,
and every other child of the merge target, `recordMergeConflicts` compares
that sibling's *current* node/connection for the identity against what the
merge just left in the parent — **regardless of whether the sibling has any
`NodeChange`/`ConnectionChange` of its own for it**. A sibling's snapshot is
a static copy taken when it branched off; it can simply be stale relative to
what its parent now holds, with no explicit edit on the sibling's part (e.g.
the merge added a brand-new node the sibling was never going to see
otherwise). Any mismatch — different row, or one side missing it entirely —
is a conflict. One record per conflicting entity (not a bundle — a sibling
with three conflicting nodes gets three rows, so each can be resolved
independently):

| Field | Type | Notes |
| --- | --- | --- |
| `mergedVersion` | Version | Parent that received the merge |
| `sourceVersion` | Version | Subversion that was merged |
| `conflictingVersion` | Version | Sibling that changed the same entity |
| `entityType` | NODE / CONNECTION | |
| `identityId` | UUID | The shared `identityId` of the conflicting node/connection |
| `resolved` / `resolvedAt` | boolean / Instant | Set by resolving |
| `createdAt` | Instant | From `BaseEntity`; the moment of the merge |

The entity itself only stores `identityId` — everything else about the
conflict is resolved on demand in `VersionConflictDTO.from`, since snapshots
can keep changing between when the conflict was recorded and when it's
viewed. The DTO adds, so a client never has to make a second call just to
explain a conflict to a user:

| Field | From | Notes |
| --- | --- | --- |
| `mergedDescription` | current snapshot | e.g. `WELL "nodito5"`, or the connection's endpoint names; null if the parent has nothing for this identity |
| `conflictingDescription` | current snapshot | same, for the sibling; null if it has nothing |
| `sourceChangeType` | the merged subversion's own `nodeChanges`/`connectionChanges` | ADD / EDIT / DELETE — what the merged branch itself did |
| `conflictingChangeType` | the sibling's own `nodeChanges`/`connectionChanges` | ADD / EDIT / DELETE, or **null** if the sibling never explicitly touched this identity (the "just stale" case) |

Conflicts of a version are listed with `GET /version/{versionId}/conflicts`
and resolved with
`PATCH /version/conflicts/{conflictId}/resolve/{decision}` (`ACCEPT` or
`REJECT`), which does real reconciliation, not just a flag flip
(`VersionConflictService.resolveConflict`):

- **ACCEPT** — the sibling's node/connection for that identity becomes
  identical to the merged parent's. If the sibling already has one, its data
  is overwritten *in place* (its own `id` is kept, so any connection already
  referencing it stays valid); if only the parent has it, a clone (new `id`,
  same `identityId`) is added to the sibling's snapshot; if only the sibling
  has it, it's removed from the sibling's snapshot (the row itself isn't
  hard-deleted, in case another version still references it). Any
  `NodeChange`/`ConnectionChange` the sibling had for that identity is
  deleted — the sibling now matches the parent, so there's no diff to record.
- **REJECT** — the sibling keeps its own version of the entity, but since the
  parent's content changed at merge time, the divergence is re-recorded as a
  single compensating change: `EDIT` if both still have it, `DELETE` if only
  the parent has it (e.g. the merge added a node the sibling doesn't want),
  `ADD` if only the sibling has it.

Connection endpoints (`fromNodeId`/`toNodeId`) are remapped through node
identity on accept, since the parent's and the sibling's copies of an
endpoint node can have different raw ids; if the endpoint's own conflict
hasn't been resolved yet, the sibling has no matching node and the parent's
raw id is used as a fallback — resolve node conflicts before their
connections' for fully correct rewiring.

## Session (non-persistent)

A `Session` is an in-memory object built on every request from a valid access
token. It is **not** stored in the database (authentication is stateless). It
holds:

- the raw access `token`,
- the `User` **loaded from the database** by the token's `sub`
  (`SessionService.validate`), so its `active` flag and `platformRole` are the
  current ones,
- the `expiresAt` instant.

When the user no longer exists or is deactivated, no session is built and the
request is answered `401`. A token issued before a deactivation works again if
the account is reactivated within that token's lifetime; preventing it would
need a per-user session version stored in `app_user`.

## Tokens

| Token | Claim `typ` | Default lifetime | Purpose |
| --- | --- | --- | --- |
| Access | `access` | 60 minutes | Sent on every request to authenticate |
| Refresh | `refresh` | 30 days | Exchanged for a new access token |

Access tokens carry `sub` (user id), `mail`, `firstName`, `lastName` and
`role` (the platform role at issue time). `role` is informational only:
authorization uses the role stored in the database (see *Session*). Refresh
tokens carry `sub` and a random `jti`; `POST /auth/refresh` reloads the user
and refuses a deactivated account with `401`.

## MoneyAmount (value object)

`MoneyAmount` is an `@Embeddable` value type for monetary values: fixed scale of
2, `HALF_UP` rounding, and safe arithmetic (`add`, `subtract`, `multiply`,
`divide`). It is included as reusable infrastructure for future domain features.

## Seed data

On startup `AdminSeeder` ensures a default administrator exists
(`admin@enerscope.org` by default). It is idempotent: it only creates the user
if the email is not already present.

## EconomicDraftEntity

Scenario-owned editor draft (`version_id` kept, unique `scenario_id`), schema-versioned draft_json text 
and optimistic-lock revision. Raw strings preserve partial amounts and dates. 
V13 adds the table independently of economic_configuration and economic_evaluation.

## Probabilistic economic jobs and rounds

A Scenario (and, through it, its Version) has many EconomicJob records. Each holds immutable inputJson, rounds, seed, state, 
completedRounds, lifecycle timestamps/error and an optional unique evaluationId. Each job owns
up to rounds EconomicRound records, unique by (job, round number), with full snapshotJson and 
small summaryJson. A completed job links one EconomicEvaluation; failed/interrupted jobs publish 
none. FrozenEconomicInput and ProbabilisticSummary are value records, not shared physical JPA state.

## ScenarioComparison

A saved comparison run of two to eight **scenarios** of **one Project** (the one it is saved in; the same or different versions;
a scenario of any other project is rejected with a generic `404`) (`scenario_comparison`, V25). It holds a `name`, an optional `description` and
two relevance thresholds (`relevanceThreshold`, relative; `rateThreshold`,
absolute in fraction points). It owns 2–8 ordered `ScenarioComparisonItem`s
(`scenario_comparison_item`), each pointing at a `Version`, a `Scenario` and the
`EconomicEvaluation` of that scenario it was made with, plus the **names of the version and the scenario as they were when it was saved**
(`version_name`, `scenario_name`, V28) so it still opens, flagged `deleted`, after either is deleted, unique by (comparison, position) and (comparison,
evaluation). Positions keep the order the scenarios were picked in (it only decides their colour); scenarios are compared with each other. Only the definition is stored: the
result is recalculated from the immutable evaluations on every read. Deleting is
a soft delete. See [`scenario-comparison.md`](scenario-comparison.md).

## Gas delivery and consumption

A well's gas richness is the recoverable fraction in the range 0–1. Gas streams carry their volume-weighted composition until cleaning. Gathering charges its transport loss on each new receipt. A well multiplies its naturally declining production by the remaining-capacity factor after each completed maintenance interval. V30 defaults the loss to 0.2 percent per service and the treated-gas tank capacity to zero.

Treatment keeps raw and clean gas separately. Normal deliveries use opening clean stock and the current hour's production. Remaining product fills the treated-gas tank. Overflow can supply directly connected consumers, up to their residual hourly demand. Each enabled treatment route has its own normal hourly quota. Existing treatment connections continue serving normal demand by default.

Land and floating liquefaction plants deliver LNG to the terminal or ship as it can receive it. Same-hour loading also works with zero storage. A liquefaction route to a consumer carries only surplus feed gas. Its amount is calculated with the hour's fuel consumption, contaminant fraction and LNG conversion ratio. Fuel use and quality loss apply to the feed actually liquefied. The plant detail gives overflow in product units and closing inventories at the end of each year. The liquefaction headline loss uses gas-equivalent units.

Internal and industrial consumption are sinks. An economic scenario can enable surplus routes independently of billing. Distributed-volume income uses the quantities received by each consumer through normal and surplus deliveries. The commercial factor converts each quantity once. Internal tariffs follow the four 2,190-hour demand seasons (summer, autumn, winter, spring). Industrial tariffs apply throughout the year. An omitted surplus rate inherits the normal rate, and an explicit zero prices that delivery at zero. Results retain the physical breakdown and the annual ledger by delivery type and season.
