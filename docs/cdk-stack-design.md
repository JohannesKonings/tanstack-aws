# CDK stack design

This is the stack layout for a workload. It is written so it can move into a shared CDK toolbox and be taught as a skill. The last section is the only part that describes the current repository.

Stacks are the deployment model. Constructs are the code model. The application entry (the `bin`) creates the stacks, sets the account and region, and passes resources between them.

**Hard rule.** The entry always creates the same stacks for every stage. It does not branch on the stage to skip a stack. Stateful, stateless, and global-services stacks exist for `prod`, `main`, `test`, and every ephemeral branch stage. A construct inside a stack decides whether that stage needs its resources. The same rule applies when a workload moves from one stack to the stateful and stateless pair: both stacks are always declared, and the constructs decide what they contain.

## Two stacks per workload stage

Each workload stage has exactly two stacks:

1. **Stateful stack.** Databases, tables, and buckets that hold data. Anything with retention, deletion protection, or termination protection.
2. **Stateless stack.** Compute, APIs, CloudFront distributions, and Lambda functions.

Those two are the whole workload. A feature does not get its own stack.

[Application best practices](https://docs.aws.amazon.com/cdk/v2/guide/best-practices.html#best-practices-apps) say to keep resources in one stack until a deployment requirement separates them, and to keep stateful resources apart from stateless ones. The stateful stack can then carry termination protection. The stateless stack can be created and destroyed without taking the data with it. Stateful resources are also the ones that must not be renamed: a new logical ID replaces the resource. They belong in the stateful stack, not nested under a construct that is likely to move.

[Construct best practices](https://docs.aws.amazon.com/cdk/v2/guide/best-practices.html#best-practices-constructs) say to model with constructs and deploy with stacks. A website, an API, or a table group is a construct. The stack is where that construct is instantiated for a stage. Logical IDs of stateful resources stay stable. Unit tests should assert them. The logical ID comes from the construct id and its path in the tree.

## Global-services stack

Some resources have to live in a fixed region. CloudFront viewer certificates in AWS Certificate Manager, and CloudFront standard logging buckets, have to live in `us-east-1`. They go in a **global-services stack** in that region.

This stack is not a third workload stack. It holds only the resources that cannot live in the workload region.

The application entry constructs it for every stage, then passes whatever resources the constructs created into the workload stacks as typed constructor arguments. A construct does not create a stack, look up the stack, or decide the region. The viewer-certificate construct creates certificates only when the stage has a custom domain. Today that is `prod`. Other stages keep the CloudFront default certificate, and the global-services stack is still deployed. CloudFormation rejects a template with an empty Resources section, so the stack composes a `StackAnchor` construct that adds one `AWS::CloudFormation::WaitConditionHandle`. That handle is the stack's presence. It is not a stage decision.

**Hard rule.** A stack only composes constructs. The stack class does not define resources, and it does not branch on the stage. Each construct lives in its own file. `GlobalServicesStack` instantiates `ViewerCertificate` (`lib/constructs/ViewerCertificate.ts`) and `StackAnchor`. `ViewerCertificate` decides whether it creates the P-384 certificates.

That follows two rules from the CDK guide:

- [Configure with properties, and keep environment lookups at the top of the app](https://docs.aws.amazon.com/cdk/v2/guide/best-practices.html#best-practices-code). The account and region are set on the stack in the entry. Constructs receive a properties object.
- [Make decisions at synthesis time](https://docs.aws.amazon.com/cdk/v2/guide/best-practices.html#best-practices-apps), in ordinary code. A construct decides whether its resources exist for this stage. CloudFormation `Conditions` are the wrong place for that decision. The entry does not make that decision by omitting a stack.
- [Pass a construct reference when both stacks are in the same CDK app](https://docs.aws.amazon.com/cdk/v2/guide/best-practices.html#best-practices-apps). The consuming stack takes the resource as a prop. SSM parameters and `fromLookup` are for values that come from outside the app.

### Cross-region references

A CloudFront distribution in the workload region and a certificate in `us-east-1` are a cross-region reference.

**Hard rule.** Every cross-stack reference is weak. The app sets the CDK context flag `@aws-cdk/core:defaultCrossStackReferences` to `"weak"` (aws-cdk-lib reads it from the consuming stack; the unconfigured value is `"strong"`). The consumer reads the value with `Fn::GetStackOutput`. The producing template has an output and no `Export`. There is no `Fn::ImportValue` and no cross-region export custom resource (`crossRegionReferences`, ExportWriter, ExportReader). Do not set this per resource, and do not acknowledge `@aws-cdk/core:crossStackReferencesDefaultStrong`. The flag is the enforcement. Resources added later, including CloudFront log buckets, follow it without a further code change.

A CloudFormation export cannot be updated or deleted while another stack imports it. Replacing or changing the referenced resource changes that export. The producing stack cannot publish the new value until the consuming stack stops importing the old one, and the consuming stack cannot switch until the producing stack publishes the new value. The two stacks block each other. That is why the default is weak.

`Fn::GetStackOutput` is resolved by the CDK CLI at deploy time. The producing stack can change the output, including after the resource is replaced, without an export lock. A test of the synthesized templates fails if a global-services output carries an `Export`, if either template contains `Fn::ImportValue`, or if the workload stack reads the certificate by any mechanism other than `Fn::GetStackOutput`.

The producing stack still has to deploy before the consuming stack. Call `addStackDependency` from the consumer to the producer in the application entry so that order is visible. The reference records the same dependency. `cdk deploy` of the consumer follows it.

A weak reference does not make deletion safe on its own. After the producer removes a resource, the consumer still has the old value until its own deploy. Deploy the new resource first, point the consumer at it, and only then remove the old resource.

### Replacing a resource

Give the replacement a new construct id so both resources exist in one template. Deploy the producer, which creates the new resource and keeps the old one. Deploy the consumer, which starts using the new resource. A later change removes the old construct.

Changing a replacement-forcing property on the existing logical ID (ACM `KeyAlgorithm` is one) makes CloudFormation delete the resource the consumer is still using. [Do not change the logical ID of a stateful resource](https://docs.aws.amazon.com/cdk/v2/guide/best-practices.html#best-practices-constructs) to cause a replacement. A new id is a deliberate new resource.

## Naming and stages

One stage is one pair of workload stacks, named from the stage:

- `<Workload>Stateful-<stage>`
- `<Workload>Stateless-<stage>`
- `<Workload>GlobalServices-<stage>` for every stage

[Model every production stage in code](https://docs.aws.amazon.com/cdk/v2/guide/best-practices.html#best-practices-apps). The entry reads the stage, account, and region from the pipeline environment and passes them into the stacks. Constructs do not read those variables.

Permanent stages are the long-lived environments. They keep the CloudFormation default removal policy, Retain, and the stateful stack has termination protection. [Set removal policies and log retention on purpose](https://docs.aws.amazon.com/cdk/v2/guide/best-practices.html#best-practices-apps).

Ephemeral stages are one per branch. They are created with the branch and destroyed with it, including the global-services stack. The entry applies destroy removal policies for those stages only, including auto-delete on buckets. An ephemeral stage has no public hostname, so the viewer-certificate construct creates no certificates and CloudFront uses its default certificate.

**Hard rule.** Destroy is at app level, not stack level. Cleanup runs `cdk destroy --all` for that stage's app, so the CDK CLI destroys every stack in the assembly and follows dependencies (the workload stack before the global-services stack). Do not name stacks in the cleanup command. A stage whose stacks were never deployed is still a successful cleanup. Destroying the producer while the workload stack still depends on it fails, which is why the CLI order matters.

[Use generated physical names](https://docs.aws.amazon.com/cdk/v2/guide/best-practices.html#best-practices-apps). A hardcoded table or bucket name can exist once per account, and a replacement cannot take the same name while the old resource still has it. Pass the generated name to the function that needs it.

[Commit `cdk.context.json`](https://docs.aws.amazon.com/cdk/v2/guide/best-practices.html#best-practices-apps) when a lookup is unavoidable, so the next synthesis produces the same template.

## Current state and migration

This repository is not on that layout yet. The move is one step at a time. Logical IDs of tables, the database, and the distributions stay put until a step is planned around them.

Today each stage is a single workload stack, `TanstackAwsStack-<stage>`, in `us-east-2`. That stack holds both the data (DynamoDB, the Aurora stage database) and the stateless frontends (Lambda, API Gateway, CloudFront, asset buckets).

Every stage also has `TanstackAwsStack-<stage>-GlobalServices` in `us-east-1` (`GlobalServicesStack`). `apps/cdk-app/bin/app.ts` constructs that stack for every stage. The stack only instantiates `ViewerCertificate` and `StackAnchor`. `ViewerCertificate` creates the ECDSA P-384 certificates only for `prod`, and the entry passes them into `TanstackAwsStack`. Every reference from that stack into the workload stack is weak: `Fn::GetStackOutput`, no CloudFormation export. The stack is the home for other us-east-1-only resources, such as CloudFront log buckets, later. `destroy-feature-on-merge.yml` runs `cdk destroy --all` for the branch stage, so the CLI destroys the workload stack before GlobalServices. `cdk deploy` of the workload stack follows `addStackDependency`, so a feature deploy creates the us-east-1 stack too. The workload stack is still one combined stack; splitting it into stateful and stateless stacks is a later change, and that stack still contains its own outputs.

One prod deploy still keeps the old `DnsValidatedCertificate` constructs inside `WebappDistribution` (`Webapp/WebappDistributionApiGw/Cert` and `WebappAdmin/WebappDistributionApiGw/Cert`). That is a one-time migration exception to the rule that a stack only composes constructs and that retired resources are removed. The constructs are not referenced by the distributions. Their requestor custom resources use `DeletionPolicy: Retain`, so the follow-up that deletes the constructs does not run the requestor Lambda. That Lambda would otherwise delete the ACM DNS validation CNAMEs, which the new P-384 certificates share. Feature stages never had these certificates and still do not.

Splitting `TanstackAwsStack-<stage>` into a stateful stack and a stateless stack is later work. This document is the target. It is meant to move to `JohannesKonings/cdk-toolbox` and ship as a skill through Bingo blocks.
