# Security Agent

AWS Security Agent (service `securityagent`, part of AWS Continuum) is account-level infrastructure in `us-east-2`. It is not created once per stage.

The resources live in `WorkloadRegionAccountSetupStack` (`apps/cdk-account-setup`). That stack is the account-setup stack in the workload region. The agent space, the target domain, and the pentest are long-lived and one per account. A stateful workload stack is one per stage, so the same resources there would be duplicated for `main`, `prod`, and every branch. `GlobalServicesStack` is `us-east-1`, and this agent space is regional to `us-east-2`.

```text
WorkloadRegionAccountSetupStack (us-east-2)
  AgentSpaces
    CfnApplication          IAM role, no Identity Center config
    CfnTargetDomain         tanstack-aws-examples.com, DNS_TXT
    DomainVerification      BatchGetTargetDomains, Route 53 TXT, verifyTargetDomain
    CfnAgentSpace           tanstack-aws-security
  SecurityAgentPentest
    service role
    CfnPentest              CI/CD mode on, endpoint https://tanstack-aws-examples.com
  GitHubActionsPentestGate
    GitHubActionsSecurityAgentPentestRole
```

A verified apex covers its subdomains. `admin.tanstack-aws-examples.com` is not its own target domain.

## Deploy order

1. Delete the console-created resources in account `412827817239`, region `us-east-2`, before the first deploy of this template. CloudFormation import is supported for these types, but the primary identifiers are generated ids (`as-…`, `td-…`, and the application id) that are not in this repository. Creating the same names again collides.
   - Agent space `tanstack-aws-security`
   - Both pending target domains
   - The account application, if the console wizard created one. The account allows one `AWS::SecurityAgent::Application`.
2. Deploy account setup in the usual order: `AccountSetupStack` (`us-east-1`), `AccountFoundationStack` (`us-east-2`), then `WorkloadRegionAccountSetupStack`. The [Account Setup workflow](https://github.com/JohannesKonings/tanstack-aws/blob/main/.github/workflows/account-setup.yml) deploys all three.
3. Read the stack outputs. The first deploy is what confirms the DNS token shape and the verification status.
4. Connect the GitHub repository in the Security Agent console (see the manual steps below). Set the two environment variables and deploy the workload-region stack again so the pentest lists the repository.
5. Dispatch [Security Agent pentest](https://github.com/JohannesKonings/tanstack-aws/blob/main/.github/workflows/security-agent-pentest.yml) with `dry_run` first.

`cdk synth` of account setup looks up the public hosted zone `tanstack-aws-examples.com`. The lookup needs credentials, the same way the production viewer certificate does.

## What the template does

| Resource      | Behavior                                                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Application   | IAM-only. `RoleArn` is the application role. `IdCConfiguration` is unset.                                                                |
| Target domain | Apex only. `VerificationMethod` is `DNS_TXT`.                                                                                            |
| TXT record    | In the existing hosted zone. The name and token come from `BatchGetTargetDomains`, not from a nested `GetAtt`.                           |
| Verification  | `verifyTargetDomain` on create and update, three times, with a 20 second pause between calls.                                            |
| Agent space   | Name `tanstack-aws-security`. `TargetDomainIds` is the apex id.                                                                          |
| Pentest       | Title `tanstack-aws production`. Endpoint `https://tanstack-aws-examples.com`. `CiCdConfiguration.Enabled` is true.                      |
| Pentest role  | Assumed by `securityagent.amazonaws.com` with `aws:SourceAccount` and `aws:SourceArn` `agent-space/*`. No `sts:ExternalId`.              |
| GitHub role   | `GitHubActionsSecurityAgentPentestRole`. Trust matches the deploy role: `repo:JohannesKonings/tanstack-aws:*`. Session limit is 2 hours. |

The installed CloudFormation schema lists `VerificationDetails` as a return value and does not list `VerificationDetails.DnsTxt.Token`. A nested `GetAtt` fails that schema check, so the template reads the token with `BatchGetTargetDomains` (`targetDomains.0.verificationDetails.dnsTxt.token` and `dnsRecordName`). The record name is made relative to the apex zone. The record publishes two TXT values: the token as returned, and `aws-securityagent-domain-verification=` plus that token. One of those matches whether or not the service already included the prefix. A deploy that shows the token must confirm which value the resolver should have kept. The doubled value is harmless if the check accepts any matching TXT string.

`verifyTargetDomain` returns immediately. `PENDING` does not fail the custom resource. The output `SecurityAgentTargetDomainVerificationStatus` is the status from the last call. Update the stack to call verify again when that output is still `PENDING`. There is no waiter and no console one-click API.

## What is still manual

**Delete the console resources** listed above before the first deploy.

**GitHub repository connection.** `CfnIntegration` for GitHub needs the OAuth `code` and `state` from a browser consent. Those values are not stable template inputs. In the Security Agent console, connect `JohannesKonings/tanstack-aws`. Then set both of these for the account-setup synth and deploy again:

| Variable                                     | Value                                    |
| -------------------------------------------- | ---------------------------------------- |
| `SECURITY_AGENT_GITHUB_INTEGRATION_ID`       | Integration id from the console          |
| `SECURITY_AGENT_GITHUB_PROVIDER_RESOURCE_ID` | Provider resource id for this repository |

Setting only one of them fails synthesis. Until both are set, the pentest is still created with CI/CD mode on and the production endpoint, and it has no `IntegratedRepositories` entry. The CDK property text says CI/CD mode requires that entry. If CloudFormation rejects the pentest for that reason, connect the repository, set the variables, and deploy again.

The workflow action also resolves the repository with `ListIntegratedResources`. A dry run fails with `No connected code-repository integration found` until the console connection exists.

**Identity Center, if you want SSO.** The application is IAM-only and does not need a console click to exist. Assigning users or groups, or attaching an Identity Center instance, is still a console step. The template does not set `IdCConfiguration`.

**Continuous-testing task-hour cap.** The per-run cap of 2 hours or more is a console field on the pentest. It is not `MaxTaskHours` on the CloudFormation resource. Leave it empty for no cap, or set it in the console.

**Optional role ARN variable.** The workflow builds `arn:aws:iam::<account>:role/GitHubActionsSecurityAgentPentestRole` from the account id in `secrets.AWS_ROLE_TO_ASSUME`. Set the repository variable `AWS_SECURITY_AGENT_PENTEST_ROLE_ARN` to the output `GitHubActionsPentestRoleArn` only when that name is wrong.

**Confirm the token after the first deploy.** Compare output `SecurityAgentDnsTxtToken` with the TXT record in the hosted zone and with the Security Agent console. Note whether the token already contains `aws-securityagent-domain-verification=`.

## Run the pentest workflow

The workflow trigger is `workflow_dispatch` only. Dispatch it from `main`. The job uses the `prod` GitHub environment. The stage input is `prod` because the registered target is the production apex, not a branch stage.

1. Deploy account setup so the outputs exist.
2. Connect the repository, or the dry run fails on the integration lookup.
3. Actions → Security Agent pentest → Run workflow. Set `dry_run` to true for the first run.
4. A real run sets `dry_run` to false. `severity_threshold` defaults to `HIGH`. `fail-on-error` is true, so an infrastructure error fails the job. `on-scope-conflict` is `block`. The wait is 60 minutes. The role session is 7200 seconds, which covers that wait plus cleanup.
5. The action stores the last cleared commit on a git ref. The job has `contents: write` for that ref. Checkout does not persist credentials.

The agent space id and the pentest id are read from `WorkloadRegionAccountSetupStack` outputs `SecurityAgentAgentSpaceId` and `SecurityAgentPentestId`. They are not written into the workflow file.

## Open points

- **Token prefix.** The API says `Token` is the value to put in the TXT record and does not mention `aws-securityagent-domain-verification=`. The console has shown the prefix on the value. The template publishes both shapes. The first deploy's outputs are the confirmation.
- **Response path.** `BatchGetTargetDomains` field path `targetDomains.0.verificationDetails.dnsTxt.token` follows the API's camel case. A different casing fails the custom resource on the first deploy.
- **Verification timing.** Three calls and two 20 second pauses are not a full public-DNS wait. `PENDING` still succeeds the resource. The status output and a later stack update are the retry.
- **CI/CD without a repository entry.** The pentest enables CI/CD before the GitHub integration exists. The service may reject that combination until the two environment variables are set.
- **Immutable GitHub `sub`.** Repositories created or renamed on or after 15 July 2026 emit a `sub` that includes numeric ids. This repository's deploy role already trusts `repo:JohannesKonings/tanstack-aws:*`. The pentest role uses the same condition. If that trust starts failing, match the `sub` the workflow token actually sends.
