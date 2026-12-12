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

- https://johanneskonings.dev/blog/2026-11-30-tanstack-start-with-aws-lambda-web-functions/
- https://johanneskonings.dev/blog/2025-11-30-tanstack-start-aws-serverless/
- https://johanneskonings.dev/blog/2025-12-20-tanstack-start-aws-db-simple/
- https://johanneskonings.dev/blog/2025-12-27-tanstack-start-aws-db-multiple-entities/
- https://johanneskonings.dev/blog/2026-01-08-tanstack-start-aws-db-multiple-entities-sse/
- https://johanneskonings.dev/blog/2026-02-02-tanstack-ai-bedrock-simple/
- [Stage database lifecycle and migrations](./docs/stage-database.md)
- [Aurora person types and schemas](./docs/aurora-person-types.md)
- [CDK stack design](./docs/cdk-stack-design.md)
- [Security Agent](./docs/security-agent.md)

# Examples

## TanStack Start

Two TanStack Start apps share one workload stack (`TanstackAwsStack-<stage>`). Each app has its own CloudFront distribution and private S3 bucket for `/assets/*`. On `prod`, DNS is `tanstack-aws-examples.com` and `admin.tanstack-aws-examples.com`.

**Webapp.** CloudFront’s default behavior is an API Gateway REST API with response streaming, in front of a Lambda event function (Node.js 26.x, 2048 MB, `index.handler`). On `main` and `prod` that distribution keeps the console-managed WAF WebACL. The function serves SSR, TanStack DB sync (`/api/persons-stream`), and TanChat.

![Webapp runtime architecture](./docs/posters/tanstack-webapp-architecture.png)

**Webapp admin.** CloudFront’s default behavior is the Lambda Web Function endpoint (Node.js 26.x, IAM auth). CloudFront signs with origin access control (SigV4 `always-amz-auth`). This distribution has no WebACL, because a pricing-plan WebACL can attach to only one distribution. The admin UI reads Aurora stage-database counts and signs in with GitHub or Microsoft Entra ID. Its role is limited to the Aurora Data API, the database secret, and the account key. The endpoint caps concurrent environments and request rate by stage. Operator setup is [Admin auth](./docs/admin-auth.md).

![Webapp admin runtime architecture](./docs/posters/tanstack-webapp-admin-architecture.png)

Shared data (DynamoDB Todos, Persons, and Events, the Persons stream processor, and the stage database on one Aurora PostgreSQL Serverless v2 cluster, min 0 ACU with auto-pause) is created once in the stack. See [Stage database lifecycle and migrations](./docs/stage-database.md).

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

![TanStack DB and DynamoDB](./docs/posters/tanstack-db-architecture.png)

## TanStack AI

Chat UI powered by TanStack AI with Amazon Bedrock (streaming, tools, optional daily budget).

**Stack:**

- **TanStack AI** - `useChat`, `fetchServerSentEvents` for streaming chat
- **TanStack Start** - Server route `/demo/api/tanchat` with `chat()` and SSE response
- **Bedrock adapter** - Custom ConverseStream adapter for AWS Bedrock
- **Tools** - Server-side tools (e.g. getGuitars, recommendGuitar) with agent loop
- **Budget** - Optional daily spend check via Bedrock Budget API

The public webapp’s Lambda and API Gateway serve SSR, DB sync (SSE), and AI chat.
