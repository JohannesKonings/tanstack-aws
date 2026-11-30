# TanStack AWS Examples

This repository contains examples demonstrating how to use [TanStack libraries](https://tanstack.com/) (Start, Router, DB, AI) in combination with AWS services for building serverless web applications.
Provisioning of AWS resources is handled using [AWS CDK](https://aws.amazon.com/cdk/).

# Stages and lifecycles

A **stage** is which environment a deploy targets. A **lifecycle** is whether that stage is permanent or ephemeral. The two are set separately. `STAGE_CONFIG` in `lib/stage-name.ts` is the only place a known stage declares its lifecycle:

```ts
{
  prod: { lifecycle: 'permanent' },
  main: { lifecycle: 'permanent' },
  test: { lifecycle: 'permanent' },
}
```

Branch-derived stages are not in that config. They default to ephemeral. One feature branch is one stage (`feature-checkout`), and that stage names the stack (`TanstackAwsStack-feature-checkout`), the domain prefix, and the stage database.

`dev` is the fallback stage name when no branch and no `APP_STAGE` is set. It is not a long-lived environment: no workflow deploys a permanent `dev` stack, and local synth treats it like a feature branch. It stays out of `STAGE_CONFIG`, so its lifecycle is ephemeral.

`test` is a permanent stage in the model. Nothing deploys it yet. A deploy workflow for `test` is a follow-up.

The stage name still decides environment-specific behavior: the prod sitemap and apex domain, and the CloudFront Free plan plus its console-managed WebACL. That plan is `main` and `prod` only. `test` is permanent and is not on it.

Lifecycle decides the settings that used to be inferred from the stage name:

| Lifecycle | Reserved concurrency                                            | Removal policy                                          | Stage database on stack delete |
| --------- | --------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------ |
| ephemeral | 5 on each reserved Lambda                                       | `RemovalPolicies.destroy` and `BucketAutoDeleteObjects` | `DROP DATABASE`                |
| permanent | webapp server 100, webapp-admin server 100, stream processor 10 | CloudFormation default Retain                           | database stays                 |

Removal policy is the deletion protection for workload resources. Permanent stages keep Retain. Ephemeral stages destroy every resource, with no exceptions. There is no separate per-stage `deletionProtection` flag; adding one would change the `main` and `prod` templates.

```mermaid
flowchart TB
  subgraph ephemeral [ephemeral]
    branchStage["branch-*"]
    devStage["dev"]
    ephemeralControls["reserved concurrency 5 · removal policy Delete · drop stage database"]
  end
  subgraph permanent [permanent]
    testStage["test"]
    mainStage["main"]
    prodStage["prod"]
    permanentControls["reserved concurrency 100 and 10 · removal policy Retain · keep stage database"]
  end
```

The poster is [Stages and lifecycles](./docs/diagrams/stages-and-lifecycles.html).

# Further Reading

- https://johanneskonings.dev/blog/2025-11-30-tanstack-start-aws-serverless/
- https://johanneskonings.dev/blog/2025-12-20-tanstack-start-aws-db-simple/
- https://johanneskonings.dev/blog/2025-12-27-tanstack-start-aws-db-multiple-entities/
- https://johanneskonings.dev/blog/2026-01-08-tanstack-start-aws-db-multiple-entities-sse/
- https://johanneskonings.dev/blog/2026-02-02-tanstack-ai-bedrock-simple/
- [Stage database lifecycle and migrations](./docs/stage-database.md)
- [Aurora person types and schemas](./docs/aurora-person-types.md)

# Examples

## TanStack Start

Deploys a TanStack Start application on AWS using a serverless architecture with streaming support.

**Architecture:**

- **Lambda** (Node.js 24.x) - Runs server-side rendering via Nitro
- **API Gateway** (REST API) - HTTP endpoint with response streaming
- **CloudFront** - CDN for global distribution
- **S3** - Static assets (JS, CSS, images)

![architecture](./docs/architecture.drawio.svg)

## TanStack DB

Demonstrates TanStack DB as a client-first database synced to DynamoDB on AWS.

**Stack:**

- **TanStack DB** - Client-side database with collections and live queries
- **DynamoDB** - Single-table design with GSI for access patterns
- **ElectroDB** - Type-safe DynamoDB client for entity management
- **TanStack Start Server Functions** - Bridge between collections and DynamoDB

**Data Model (Multi-Entity Example):**

- Person with related entities: Address, BankAccount, ContactInfo, Employment
- Single-table design with composite keys (`pk`/`sk`)
- GSI for listing all persons

![architecture tanstack db](./docs/tanstack-db-architecture.drawio.svg)

## TanStack AI

Chat UI powered by TanStack AI with Amazon Bedrock (streaming, tools, optional daily budget).

**Stack:**

- **TanStack AI** - `useChat`, `fetchServerSentEvents` for streaming chat
- **TanStack Start** - Server route `/demo/api/tanchat` with `chat()` and SSE response
- **Bedrock adapter** - Custom ConverseStream adapter for AWS Bedrock
- **Tools** - Server-side tools (e.g. getGuitars, recommendGuitar) with agent loop
- **Budget** - Optional daily spend check via Bedrock Budget API

The same Lambda and API Gateway serve SSR, DB sync (SSE), and AI chat.
