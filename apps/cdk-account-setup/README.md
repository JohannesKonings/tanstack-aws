# Account Setup

This CDK app contains account-scoped bootstrap resources that future stacks in
this repository can rely on.

## Scope

- GitHub Actions OIDC provider for AWS
- A deploy role that only workflows from `JohannesKonings/tanstack-aws` can
  assume
- Cursor OIDC provider and `GrokBotOpsReadOnlyRole` for the Grok Bot ops
  assistant
- `DevOpsAgentRole-SecondaryAccount`, the role Ops Agent spaces in the ops
  account assume in this source account
- EventBridge forwarding of CloudWatch `ALARM` events in `us-east-2` to the
  Grok Bot ops webhook
- Shared Aurora PostgreSQL Serverless v2 cluster (workload-region stack in
  `us-east-2`)
- Account KMS key (`alias/account`) and Secrets Manager secret `envs` in
  `us-east-2` (`AccountFoundationStack`), read by Varlock
- Mandatory account-wide resource tagging (`ResourceScope=account-wide`)
- Security Agent target domains for `tanstack-aws-examples.com` and
  `admin.tanstack-aws-examples.com` on the space `tanstack-aws-security`

This package intentionally does not contain application resources.

### Grok Bot ops role

`AccountSetupStack` (`us-east-1`) creates an IAM OIDC provider for issuer
`https://api.cursor.com` and the role `GrokBotOpsReadOnlyRole`. Discovery is
`https://api.cursor.com/.well-known/openid-configuration`. JWKS is
`https://api.cursor.com/keys`.

Johannes's ops assistant, a Grok Bot on Cursor-managed infrastructure, assumes
this role with `AssumeRoleWithWebIdentity` and a Cursor OIDC token. There is no
long-lived access key. The bot mints a token with audience `sts.amazonaws.com`
([Cursor OIDC docs](https://cursor.com/docs/cloud-agent/identity)) and exchanges
it with STS. The maximum session is 1 hour.

Trust is an exact match. There is no wildcard:

- `api.cursor.com:aud` = `sts.amazonaws.com`
- `api.cursor.com:sub` = `API_CURSOR_SUB`

`API_CURSOR_SUB` has no default. Synth fails when it is missing, and when the
value contains `*`, `?`, or whitespace. Varlock loads it from the `envs` secret
in `us-east-2`. It is not stored in this repository. Outputs are
`GrokBotOpsReadOnlyRoleArn` and `GrokBotOpsOidcProviderArn`.

```sh
aws sts assume-role-with-web-identity \
  --role-arn "$GROK_BOT_OPS_READ_ONLY_ROLE_ARN" \
  --role-session-name grok-bot-ops \
  --web-identity-token "$CURSOR_OIDC_TOKEN" \
  --duration-seconds 3600
```

Permissions are AWS managed `ReadOnlyAccess`, plus Cost Explorer reads
(`ce:Get*`, `ce:Describe*`, `ce:List*`). Cost Explorer does not support
resource-level permissions, so those actions use `Resource: *`.

An explicit deny blocks secret and data-plane reads that `ReadOnlyAccess`
includes. Describe and list calls stay allowed. That includes Secrets Manager
`DescribeSecret` and `ListSecrets`, SSM parameter names, S3 bucket listings,
CloudWatch logs, metrics, and alarms, CloudFormation describe and drift-status
reads, RDS describe, and X-Ray reads.

The deny also covers the obvious bypasses of those reads: `BatchGetSecretValue`,
`ssm:GetParameter*` (values and history), `kms:Decrypt`, `ec2:GetPasswordData`,
`ecr:GetAuthorizationToken`, S3 object bytes (`GetObject` plus version,
attributes, torrent, and `SelectObjectContent`), DynamoDB item reads (`GetItem`,
`BatchGetItem`, `Query`, `Scan`, PartiQL, and `Execute*`) and stream records,
RDS Data API statements, Redshift Data API statements and results, and Lambda code or environment
(`GetFunction`, `GetFunctionConfiguration`, `GetLayerVersion`).

`cloudformation:DetectStackDrift` and `DetectStackResourceDrift` are allowed on
every stack in the account. Those calls start a drift check. They leave stack
resources unchanged. `ReadOnlyAccess` already includes the describe calls that
read drift status.

Log groups in this repository use default CloudWatch Logs encryption, so the
role can read them without `kms:Decrypt`. A log group that uses a
customer-managed key would require `kms:Decrypt`, which this role denies.

The role deploys with `AccountSetupStack` through the Account Setup workflow
(`cdk deploy --all` on merge to `main`). For this repository that workflow
targets the examples-tanstack account `412827817239`. Deploy loads
`API_CURSOR_SUB` from the `envs` secret through Varlock. Local deploys use the
commands in Usage below.

### Grok Bot alarm forwarding

`WorkloadRegionAccountSetupStack` forwards alarms in `us-east-2`, the workload
region. Workload stacks (`TanstackAwsStack-*`) are in that region. This
repository does not define CloudWatch alarms yet. The rule matches every
CloudWatch alarm in `us-east-2` that enters `ALARM`.

CloudWatch publishes alarm state changes on the event bus in the alarm's
region. An alarm in `us-east-1` (for example a billing alarm) is not forwarded
by this rule.

```text
CloudWatch alarm in us-east-2 enters ALARM
  EventBridge rule GrokBotAlarmStateChange
    retry up to 185 times within 24 hours
    then GrokBotAlarmForwardingDlq
  API destination POST, 1 request/second
    body = the full event
    Authorization: Bearer <token>
```

The webhook URL and the bearer token are not in this repository. Both are keys
in the `envs` secret in `us-east-2`. Varlock does not load either key.
CloudFormation resolves both when `WorkloadRegionAccountSetupStack` deploys, in
`us-east-2`, the same region as the secret and the rule:

| Key                            | How it is used                                                                         |
| ------------------------------ | -------------------------------------------------------------------------------------- |
| `GROK_BOT_ALARM_WEBHOOK_URL`   | Dynamic reference on the EventBridge API destination endpoint.                         |
| `GROK_BOT_ALARM_WEBHOOK_TOKEN` | Dynamic reference on the EventBridge connection. The header value is `Bearer <token>`. |

Create both keys on the foundation stack's `envs` secret before deploying the
workload-region account setup stack. That stack depends on
`AccountFoundationStack` and deploys with the other account setup stacks.

### Ops Agent secondary account role

`WorkloadRegionAccountSetupStack` creates IAM role
`DevOpsAgentRole-SecondaryAccount`. Any Ops Agent space in the ops account can
assume it. The associations in that account already use this role name. The
IAM role name, the service principal `aidevops.amazonaws.com`, and the managed
policy `AIDevOpsAgentAccessPolicy` keep the AWS service names.

The role is created once, from this account-level stack. It is not created
from a per-branch workload stack, and it is not the assumable role of the
local agent space (`tanstack-aws-devops`). Turning that local space off leaves
this role in place.

Trust:

- Principal `aidevops.amazonaws.com`, action `sts:AssumeRole`
- `aws:SourceAccount` equals the ops account id, so another account cannot
  assume the role
- `aws:SourceArn` equals
  `arn:aws:aidevops:us-east-2:<ops-account-id>:agentspace/*` (`ArnLike`), so
  every agent space in that ops account can assume the role

The region in that ARN is `OPS_AGENT_SPACE_REGION` (`us-east-2`). It is the
ops-account agent space region. It is not this stack's region.

Permissions are AWS managed `AIDevOpsAgentAccessPolicy`, plus inline policy
`AllowCreateServiceLinkedRoles` (`iam:CreateServiceLinkedRole` on this
account's Resource Explorer service-linked role).

The ops account id is not in this repository. It is one key in the `envs`
secret in `us-east-2`. Varlock loads it at synth. CloudFormation resolves the
same key when this stack deploys. `aws:SourceAccount` is that dynamic
reference. `aws:SourceArn` embeds it:

`arn:aws:aidevops:us-east-2:{{resolve:secretsmanager:envs:SecretString:OPS_AGENT_MONITORING_ACCOUNT_ID::}}:agentspace/*`

The synthesized template does not contain the account id.

| Key                               | Format                   |
| --------------------------------- | ------------------------ |
| `OPS_AGENT_MONITORING_ACCOUNT_ID` | 12-digit ops account id. |

Synth fails when the key is missing or is not 12 digits. Create the key
before the next account setup deploy. Output is
`OpsAgentSecondaryAccountRoleArn`.

### Security Agent target domains

`WorkloadRegionAccountSetupStack` registers two target domains on the Security
Agent space `tanstack-aws-security` when `securityAgent` is on (the default):

| Domain                            | Verification |
| --------------------------------- | ------------ |
| `tanstack-aws-examples.com`       | `DNS_TXT`    |
| `admin.tanstack-aws-examples.com` | `DNS_TXT`    |

Each domain is an `AWS::SecurityAgent::TargetDomain`. The space lists both
ids in `TargetDomainIds`. The list lives in one constant in
`lib/constructs/AgentSpaces.ts`. Turning `securityAgent` off removes the space,
the web application, and both target domains.

AWS creates the TXT token when the target domain is created. CloudFormation
returns it on `VerificationDetails` (`DnsTxt.DnsRecordName`, `DnsTxt.Token`).
This stack does not write that record. The hosted zone
`tanstack-aws-examples.com` is not a resource here. The workload app looks the
zone up by name for the production viewer certificate and alias records
(`ViewerCertificate`, `WebappDistribution`).

After this stack deploys, verify ownership in the Security Agent console for
the space `tanstack-aws-security`:

1. For each target domain whose status is `PENDING`, choose **One-click
   verification**. The zone is in this account, so Security Agent creates the
   TXT record and completes verification.
2. DNS TXT verification of an apex covers its subdomains for penetration
   tests. `admin.tanstack-aws-examples.com` is still its own target domain. If
   it stays `PENDING` after the apex verifies, one-click that domain too.

If one-click is unavailable, copy `VerificationDetails.DnsTxt` from the target
domain, add that TXT record in the hosted zone, then choose **Verify**.

References:

- [AWS::SecurityAgent::TargetDomain](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-securityagent-targetdomain.html)
- [AWS::SecurityAgent::AgentSpace `TargetDomainIds`](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-securityagent-agentspace.html)
- [DnsVerification](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-properties-securityagent-targetdomain-dnsverification.html)
- [Enable an application domain](https://docs.aws.amazon.com/securityagent/latest/userguide/enable-test-domain.html)

### Shared Aurora SSM Parameters

The workload-region account setup stack publishes connection metadata for
workload stacks under the prefix `/tanstack-aws/shared/aurora/`:

| Parameter           | Description                         |
| ------------------- | ----------------------------------- |
| `.../cluster-arn`   | Aurora cluster ARN                  |
| `.../secret-arn`    | Secrets Manager ARN for credentials |
| `.../database-name` | Default database name               |

Workload stacks resolve these at deploy time and pass them into server Lambda
environments for Data API access.

## Deployment Contract

Account setup stacks deploy through the dedicated
[Account Setup workflow](https://github.com/JohannesKonings/tanstack-aws/blob/main/.github/workflows/account-setup.yml).
`AccountSetupStack`, `AccountFoundationStack`, and
`WorkloadRegionAccountSetupStack` always deploy together. Do not deploy this
split until the key and the `envs` secret have been moved with a CloudFormation
stack refactor. A normal deploy creates a second key and a second secret.

| Event                                 | CI (check + test) | CDK diff comment | Deploy                            |
| ------------------------------------- | ----------------- | ---------------- | --------------------------------- |
| PR push (account-setup paths)         | Every commit      | Yes (same-repo)  | Manual only (`workflow_dispatch`) |
| Merge to `main` (account-setup paths) | Yes               | No               | Automatic (`deploy --all`)        |
| `workflow_dispatch`                   | No                | No               | Deploy all stacks from any branch |

Fork PRs skip the CDK diff job (no AWS credentials); check and test still run. The diff
comment compares the PR branch against currently deployed account-setup stacks in AWS and
is updated on each push via `cdk-notifier` (`--tag-id account-setup`).

Required deployment order across the repository:

1. Global account setup stack (`AccountSetupStack`, `us-east-1`)
2. Account foundation stack (`AccountFoundationStack`, `us-east-2`), which
   creates `alias/account` and the `envs` secret
3. Workload region account setup stack (`WorkloadRegionAccountSetupStack`,
   `us-east-2`), which encrypts Aurora storage and the credentials secret with
   that key, creates `DevOpsAgentRole-SecondaryAccount`, and forwards
   CloudWatch alarms using the webhook URL and token from that secret
4. Application workload stacks (`TanstackAwsStack-*`, automated through main
   application deploy workflows)

### Bootstrap for net-new accounts

Account setup creates the GitHub OIDC deploy role that subsequent workflows
assume. Net-new AWS accounts require a one-time manual bootstrap before the
automated pipeline can deploy account setup.

## Prerequisites

- CDK bootstrap must already exist in the target account and region

## Required Environment Variables

Varlock loads these from the `envs` secret in `us-east-2` when CDK commands run.
AWS credentials are a prerequisite; the command fails when they are missing.

- `AWS_ACCOUNT_ID`
- `CLOUDWATCH_OMNI_ADMIN_ROLE`
- `API_CURSOR_SUB`
- `DB_FROM_SNAPSHOT_ARN`
- `OPS_AGENT_MONITORING_ACCOUNT_ID`

`AWS_REGION` is optional and ignored for stack region placement. Regions are
centrally defined in `lib/workload-region.ts`.

The secret value is a JSON object:

```json
{
  "AWS_ACCOUNT_ID": "123456789012",
  "CLOUDWATCH_OMNI_ADMIN_ROLE": "AWSReservedSSO_AdministratorAccess_example",
  "API_CURSOR_SUB": "user:000000000",
  "DB_FROM_SNAPSHOT_ARN": "arn:aws:rds:us-east-2:123456789012:cluster-snapshot:tanstackaws-account-key",
  "OPS_AGENT_MONITORING_ACCOUNT_ID": "111111111111",
  "GROK_BOT_ALARM_WEBHOOK_URL": "https://example.com/grok-bot-alarms",
  "GROK_BOT_ALARM_WEBHOOK_TOKEN": "replace-me"
}
```

Varlock reads `AWS_ACCOUNT_ID`, `CLOUDWATCH_OMNI_ADMIN_ROLE`, `API_CURSOR_SUB`,
`DB_FROM_SNAPSHOT_ARN`, and `OPS_AGENT_MONITORING_ACCOUNT_ID`. It does not
read `GROK_BOT_ALARM_WEBHOOK_URL` or
`GROK_BOT_ALARM_WEBHOOK_TOKEN`. CloudFormation resolves the webhook keys, and
the Ops Agent account id, when the workload-region account setup stack
deploys. `DB_FROM_SNAPSHOT_ARN` is the
Aurora cluster snapshot the workload-region cluster is created from. Set
`CLOUDWATCH_OMNI_ADMIN_ROLE` to an
IAM role ARN, or to an `AWSReservedSSO_` role name, to grant that role Space
Admin on the Omni space in addition to the CloudFormation execution role that
creates the space.

CDK does not write secret values. `resolveAccountSetupEnv` throws when a
required value is missing. Set them in the `envs` secret. A repository `.env`
value is used only when that variable is not already set. The subject, snapshot
ARN, Ops Agent account id, and webhook values in the example are placeholders.

## Usage

From the repository root:

```sh
vp run cdk:account -- synth
```

Synth fails when `API_CURSOR_SUB`, `DB_FROM_SNAPSHOT_ARN`,
or `OPS_AGENT_MONITORING_ACCOUNT_ID` is missing
from the environment Varlock loads. The webhook URL and token are not part of
that check. The Ops Agent account id is checked for shape and is not copied
into the template.

Deploy the account setup stacks locally:

```sh
vp run cdk:account -- deploy --all
```

Run package-scoped validation:

```sh
vp check apps/cdk-account-setup
vp -C apps/cdk-account-setup run test
```
