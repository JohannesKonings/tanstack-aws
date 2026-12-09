# Stage database lifecycle and migrations

Each workload stage has its own **stage database** on the shared Aurora cluster. Whether a delete drops that database follows the stage lifecycle, not the stage name. Permanent stages (`main`, `test`, and `prod`) keep theirs. Branch stages and the `dev` fallback are ephemeral and drop theirs. The database name comes from the stage: `main`, `prod`, or `feature_checkout`. The figure shows `main`, `prod`, and one feature stage; `test` follows the same keep-on-delete rule as `main` and `prod`.

Person tables live in schema `default` inside that database. The schema is never named after the stage, so the `main` stage database and schema `default` are different identifiers.

The cluster is Data API only. Account setup owns it and publishes the connection in SSM. See [Account setup](../apps/cdk-account-setup/README.md). The decision to use a database per stage is [ADR-0002](./adr/0002-stage-databases-on-shared-aurora.md).

```mermaid
flowchart TB
  cluster["Shared Aurora cluster"]
  maint["Maintenance database tanstackaws"]
  mainDb["Stage database main"]
  prodDb["Stage database prod"]
  featureDb["Stage database feature_checkout"]
  schemaMain["schema default"]
  schemaProd["schema default"]
  schemaFeature["schema default"]

  cluster --> maint
  cluster --> mainDb
  cluster --> prodDb
  cluster --> featureDb
  mainDb --> schemaMain
  prodDb --> schemaProd
  featureDb --> schemaFeature
  maint -->|"CREATE DATABASE"| mainDb
  maint -->|"CREATE DATABASE"| prodDb
  maint -->|"CREATE DATABASE"| featureDb
  maint -->|"DROP DATABASE ephemeral only"| featureDb
```

## Maintenance database

The **maintenance database** is `tanstackaws`. It does not hold person tables. Create and drop of a stage database run there as their own auto-commit Data API calls. SSM parameter `/tanstack-aws/shared/aurora/database-name` stores the name.

## Deploy

`SharedWorkloadData` in the workload stack registers a custom resource, `StageDatabaseLifecycle`. The handler is `src/lambda/stage-database-lifecycle.ts`. The bundle includes `packages/aurora/migrations`.

```mermaid
sequenceDiagram
  participant Stack as Workload stack
  participant Handler as Lifecycle handler
  participant Maint as Maintenance database
  participant Stage as Stage database

  Stack->>Handler: Create or Update
  Handler->>Maint: CREATE DATABASE
  Handler->>Stage: Apply pending migration.sql
  Stack->>Handler: Delete ephemeral stage
  Handler->>Maint: DROP DATABASE
  Stack->>Handler: Delete permanent stage
  Note over Handler, Stage: Stage database stays
```

| Custom resource event   | What the lifecycle does                                                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Create or Update        | `CREATE DATABASE` on the maintenance database, then apply pending migrations to the stage database. An existing stage database is left in place. |
| Delete, ephemeral stage | `DROP DATABASE` for that stage database.                                                                                                         |
| Delete, permanent stage | Leave the stage database in place. `main`, `test`, and `prod` are permanent.                                                                     |

`migrationsHash` is a hash of every `migration.sql` in `packages/aurora/migrations`. A new or edited migration changes the custom resource, so the next deploy runs the handler again. Snapshot-only edits do not.

The handler retries a call when Aurora reports `DatabaseResumingException` or `resuming after being auto-paused`: four retries, 30 seconds apart. The same function, `withAuroraResumeRetry`, covers the local create-and-migrate command below. Any other error fails immediately.

## Waking a paused cluster

`DatabaseResumingException` means the Data API cancelled the request because the instance was paused. The statement did not run. [ExecuteStatement](https://docs.aws.amazon.com/rdsdataservice/latest/APIReference/API_ExecuteStatement.html) says the call automatically starts the resume and the caller should try again. Retrying that same command does not repeat a committed write. `createStageDatabaseClient` wraps `RDSDataClient.send`, so `ExecuteStatement`, `BatchExecuteStatement`, `BeginTransaction`, `CommitTransaction`, and `RollbackTransaction` share one retry: 1s, 2s, 4s, then 8s, for about 30 seconds. Drizzle uses that client for every read and write.

The Aurora persons list, the person detail page, and admin `/db-aurora` render their shell without waiting for Aurora. The browser loads the rows after paint. Opening either site also runs one `SELECT 1` per tab, after mount, and returns as soon as the Data API accepts it or answers `DatabaseResumingException`. That flag, or any Aurora call still in flight after 2 seconds, shows "Waking up the database, please wait" and disables save and submit buttons with "Waking up the database…" beside them. A warm call that finishes sooner does not. The person list and detail queries still retry inside `createStageDatabaseClient` until the rows arrive, so the form is not submitted again.

```mermaid
sequenceDiagram
  participant Browser
  participant Ping as probeStageDatabase
  participant Client as createStageDatabaseClient
  participant DataApi as RDS Data API

  Note over Browser: render shell without waiting
  Browser->>Ping: SELECT 1 after mount
  Ping->>DataApi: ExecuteStatement
  DataApi-->>Browser: resumed
  Note over Browser: Waking up the database, please wait
  Browser->>Client: load persons
  Client->>DataApi: ExecuteStatement again
  DataApi-->>Browser: ready
  Note over Browser: save buttons enable
```

## Migrations

`packages/aurora/src/person-schema.ts` is the person schema source (PostgreSQL schema `default`). Admin sign-in tables come from `packages/auth/src/schema.ts` (PostgreSQL schema `auth`). How the person tables become page schemas, query columns, and screen types is [Aurora person types and schemas](./aurora-person-types.md). Drizzle Kit writes one folder per migration under `packages/aurora/migrations/`, each with `migration.sql` and `snapshot.json`. There is no `meta/_journal.json`.

Deploy applies those files with the Drizzle RDS Data API migrator (`migrateStageDatabaseSchema`) after the stage database exists.

```mermaid
flowchart LR
  person["person-schema.ts"]
  auth["auth schema"]
  generate["drizzle-kit generate"]
  folder["migrations folder"]
  kit["drizzle-kit migrate"]
  deploy["Workload deploy"]
  local["migrate-stage-database.ts"]
  maint["Maintenance database"]
  stage["Stage database"]

  person --> generate
  auth --> generate
  generate --> folder
  folder --> kit --> stage
  folder --> deploy
  folder --> local
  deploy --> maint
  local --> maint
  maint -->|"CREATE DATABASE"| stage
  deploy -->|"migrateStageDatabaseSchema"| stage
  local -->|"migrateStageDatabaseSchema"| stage
```

These tasks read the deployed workload stack. Set `APP_STAGE` to select a stack other than the one for the current git branch. `APP_STAGE=prod` selects the prod stage database. A branch named `prod` does not. Branch `main` selects the `main` stage database.

| Task     | Command                       | Effect                                                                                                                   |
| -------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Generate | `vp run drizzle-kit:generate` | Write a new migration folder from the person schema and the auth schema.                                                 |
| Migrate  | `vp run drizzle-kit:migrate`  | Apply pending SQL with Drizzle Kit. The stage database must already exist.                                               |
| Studio   | `vp run drizzle-kit:studio`   | Open Drizzle Studio against the stage database.                                                                          |
| Seed     | `vp run db-aurora:seed`       | Insert 100 persons with addresses, contacts, bank accounts, and employments. Existing rows with those ids stay in place. |

`vpx packages/aurora/src/cli/migrate-stage-database.ts` follows the deploy path for a Create: it creates the stage database when it is missing, then applies migrations with `migrateStageDatabaseSchema`. It never drops a database. The workload stack must already be deployed, because the command reads that stack's Aurora outputs.

## Where the rules live

| Rule                                                                                | Module                                                  |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Stage database name and schema `default`                                            | `packages/aurora/src/stage-database-name.ts`            |
| Create, drop, and the refusal to treat the maintenance database as a stage database | `packages/aurora/src/stage-database-lifecycle.ts`       |
| Apply migration SQL                                                                 | `packages/aurora/src/stage-database-drizzle-migrate.ts` |
| Deploy custom resource and migration hash                                           | `apps/cdk-app/lib/constructs/StageDatabaseLifecycle.ts` |
| Deploy and seed auto-pause retry                                                    | `packages/aurora/src/aurora-resume.ts`                  |
| Data API resume retry, shell-first page load, resume flag, and write gate           | `packages/aurora/src/aurora-wake.ts`                    |
