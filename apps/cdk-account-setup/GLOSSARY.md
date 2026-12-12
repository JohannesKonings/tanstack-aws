# Account Setup

Account-wide bootstrap CDK package: OIDC, deploy role, shared Aurora, log retention, CloudWatch Omni, agent spaces, and the Ops Agent secondary account role for all workload stacks in this repository.

## Infrastructure

**Account setup**:
Account-wide bootstrap infrastructure deployed once per AWS account: GitHub Actions OIDC provider, deploy role, Cursor OIDC provider, Grok Bot ops role, shared Aurora PostgreSQL cluster, account-level log retention, CloudWatch Omni, agent spaces, and the Ops Agent secondary account role.
_Avoid_: Bootstrap stack, foundation stack, platform stack

**Account setup stack**:
The global account setup stack (`AccountSetupStack`) deployed in `us-east-1` for the GitHub Actions OIDC provider and deploy role, the Cursor OIDC provider, the Grok Bot ops role, and the account-level log retention policy in that region.
_Avoid_: Global stack, OIDC stack

**Grok Bot ops role**:
The read-only IAM role the Cursor Grok Bot ops assistant assumes with a Cursor OIDC token.
_Avoid_: Ops bot role, assistant role, Grok deploy role

**Ops Agent secondary account role**:
The IAM role in this account that Ops Agent spaces in the ops account assume.
_Avoid_: DevOps Agent secondary account role, source role, monitor role, secondary source

**Grok Bot alarm forwarding**:
The EventBridge rule in the workload region that posts CloudWatch ALARM events to the ops assistant webhook.
_Avoid_: Alarm webhook, notification lambda

**Account foundation stack**:
The workload-region stack (`AccountFoundationStack`) that owns the account KMS key (`alias/account`) and the `envs` secret. It deploys on its own, before the workload-region account setup stack.
_Avoid_: Secrets stack, key stack

**Workload region account setup stack**:
The workload-region account setup stack (`WorkloadRegionAccountSetupStack`) deployed in `us-east-2` for shared Aurora, SSM connection metadata, the account-level log retention policy in that region, CloudWatch Omni, agent spaces, the Ops Agent secondary account role, and Grok Bot alarm forwarding. Aurora storage and credentials use the account foundation stack's key.
_Avoid_: Regional stack, Aurora stack

## Observability

**Account-level log retention policy**:
A CloudWatch Logs retention rule for every log group in a region where an account setup stack is deployed, including log groups that already exist.
_Avoid_: Account-wide log retention, log group retention

**CloudWatch Omni setup**:
The Omni domain and space for this account in the workload region, with IAM as the only sign-in method.
_Avoid_: Omni activation, Omni toggle

**Agent spaces**:
The Security Agent space and the DevOps Agent space in the workload region. Each space can be present or absent on its own.
_Avoid_: Security and devops agent, the agent

**Security Agent target domain**:
A hostname registered on the Security Agent space so penetration tests can include it. Ownership is checked with a DNS TXT record. The registered name is the apex `tanstack-aws-examples.com`. That proof covers subdomains, including `admin.tanstack-aws-examples.com`.
_Avoid_: test domain, pentest host, verified domain
