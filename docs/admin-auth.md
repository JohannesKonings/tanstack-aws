# Admin auth

Webapp admin signs in with GitHub or Microsoft Entra ID. There is no email and password and no magic link. `@tanstack-aws/auth` builds the Better Auth instance. The admin app passes its existing Aurora Data API Drizzle client. Session tables live in PostgreSQL schema `auth` and ship with the stage-database migrations.

## What you set by hand

Each stage has a Secrets Manager secret named `tanstack-aws/<stage>/webapp-admin/auth`. CloudFormation creates it with placeholder JSON and does not overwrite it on later deploys. Replace the whole JSON. Drop the `unused` key that CloudFormation adds so it can generate the first version. The admin function's environment receives the secret ARN in `ADMIN_AUTH_SECRET_ARN`. The JSON values are not environment variables.

```json
{
  "BETTER_AUTH_SECRET": "at least 32 random characters",
  "GITHUB_CLIENT_ID": "from the GitHub OAuth app",
  "GITHUB_CLIENT_SECRET": "from the GitHub OAuth app",
  "MICROSOFT_CLIENT_ID": "Application (client) ID",
  "MICROSOFT_CLIENT_SECRET": "client secret value",
  "MICROSOFT_TENANT_ID": "Directory (tenant) ID"
}
```

`BETTER_AUTH_SECRET` must be at least 32 characters. Generate a new value per stage. Ephemeral stages delete this secret when the stack is deleted, so a recreated branch stage needs the JSON filled in again.

`MICROSOFT_TENANT_ID` is the directory tenant id of the Entra app registration. Use that tenant, not `common`, so only accounts in that directory can sign in.

Local `vp -C apps/webapp-admin dev` reads the same names from the environment, plus `BETTER_AUTH_URL=http://localhost:3001`. Leave `ADMIN_AUTH_SECRET_ARN` unset. The dev server then reads these names from the environment and does not call Secrets Manager. It does not copy this secret from stack outputs.

## Callback URLs

Better Auth's base path is `/api/auth`. Register both providers with these redirect URIs.

| Stage             | GitHub callback                                                    | Entra redirect URI                                                    |
| ----------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------- |
| prod              | `https://admin.tanstack-aws-examples.com/api/auth/callback/github` | `https://admin.tanstack-aws-examples.com/api/auth/callback/microsoft` |
| local             | `http://localhost:3001/api/auth/callback/github`                   | `http://localhost:3001/api/auth/callback/microsoft`                   |
| every other stage | `https://<distribution-domain>/api/auth/callback/github`           | `https://<distribution-domain>/api/auth/callback/microsoft`           |

`<distribution-domain>` is the stack output `WebappAdminDistributionUrl` after deploy. Those stages use the CloudFront default domain (`*.cloudfront.net`). Prod is the only stage with the custom hostname `admin.tanstack-aws-examples.com`. A viewer-request function copies that public host into `x-forwarded-host`, and the admin function builds the callback URL from it. Prod also sets `BETTER_AUTH_URL` to the custom hostname.

One GitHub OAuth app and one Entra app registration can list every redirect URI. Each stage still has its own secret.

## GitHub OAuth app

1. Open GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.
2. Set the homepage URL to `https://admin.tanstack-aws-examples.com`.
3. Add every callback URL from the table. GitHub allows multiple callback URLs on one app.
4. Copy the client id and generate a client secret into the stage secret.

## Microsoft Entra app registration

1. In the Entra admin center, open App registrations → New registration.
2. Supported account types: this directory only.
3. Add a Web redirect URI for every Entra URL in the table.
4. Under Certificates & secrets, create a client secret. Copy the value, not the secret id.
5. Copy the Application (client) ID and the Directory (tenant) ID into the stage secret.

## After the secret changes

The admin Lambda reads the secret when it handles a request. AWS Lambda Powertools (`getSecret`, JSON transform) keeps that JSON in memory for five minutes, then calls Secrets Manager again. The function builds the Better Auth instance from the JSON and keeps that instance until the JSON changes. A secret change is not a deploy. After the five minutes, the next read uses the new JSON and the auth instance is rebuilt. Then open `/sign-in` and use either provider. The next page is `/`.
