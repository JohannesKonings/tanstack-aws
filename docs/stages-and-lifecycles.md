# Stages and lifecycles

A **stage** is which environment a deploy targets. A **lifecycle** is whether that stage is permanent or ephemeral. `STAGE_CONFIG` in `lib/stage-name.ts` sets the lifecycle of each known stage. Branch-derived stages and the `dev` fallback are absent from that config, so they are ephemeral. `test`, `main`, and `prod` are permanent.

`dev` is the name used when no branch and no `APP_STAGE` is set. No workflow deploys a permanent `dev` stack.

The stage name drives the stack name, the domain prefix, and the account data. It also decides the prod sitemap and the CloudFront Free plan (`main` and `prod` only). Lifecycle drives reserved concurrency, removal policy, and whether deleting the stack drops the stage database.

`test` is permanent in the model. A deploy workflow for it is a follow-up.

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
