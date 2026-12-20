# Gather development and production

| Branch | Domain            | Deployment                                                            |
| ------ | ----------------- | --------------------------------------------------------------------- |
| dev    | dev.ilymmd.com    | Deploy Gather development after validation of the exact pushed commit |
| main   | gather.ilymmd.com | Existing owner-merged, guarded production deployment                  |

Branch from dev and target dev for feature and fix PRs. Protect both permanent branches, require a pull request and all five existing validation jobs, enforce checks for administrators, and block force pushes and deletion. Keep production merge authority with the owner. Preserve any outstanding PR work before retargeting it. Backmerge an authorized production hotfix into dev before the next promotion.

After previewing dev, the owner approves the dev-to-main PR. Validation checks that the proposed head is the current dev commit, has a successful development deploy, and contains the current production base. Keep the existing production deploy workflow, receipt checks, recovery checkpoints, secrets, Worker, and database bindings. Preserve the approved ancestry for promotion, including by using a merge commit.

## Development environment setup

The branch and deployment source can be prepared independently of provider onboarding. GitHub must permit branch protection changes. Cloudflare must expose an active, separately delegated dev.ilymmd.com zone. Keep the production zone and worker routing untouched. If delegation requires a paid plan, obtain owner approval before purchasing or enabling it.

Create the protected GitHub Actions environment named development, restricted to the dev branch. Set DEV_WORKER_ACCOUNT_ID, DEV_WORKERS_SUBDOMAIN, DEV_DNS_ACCOUNT_ID, and DEV_ZONE_ID as environment variables. Install separate DEV_WORKER_DEPLOY_TOKEN and DEV_DNS_DEPLOY_TOKEN secrets scoped to the corresponding development resources. The workflow verifies the exact live child zone before writes. It serializes deployments, checks the latest dev SHA, waits for that SHA's validation, and builds both Workers before deployment.

The development application uses the same Worker entry, Durable Object class, database schema, and public assets. Its script name creates a separate Durable Object namespace. The development gateway deploys as a distinct script. Each new household uses a hostname under dev.ilymmd.com and the existing claimed-host provisioning and signed forwarding flow. The development Worker sends a noindex header on application responses. The reserved name dev remains unavailable for production household registration.

Configure the development Worker and gateway privately. Use a fresh matching gateway signing secret, a child-zone-scoped household DNS token, a fresh one-time admin setup token, and separate provider credentials. Configure Google callback URLs for the development origin and use an independent test project and test identities. Use only verified test recipients and sandboxed email and notification accounts. Leave production provider flags and secrets in their current settings. If repository-wide production credentials are available to untrusted branch workflows, move them to a main-only protected environment only after the owner approves the credential migration.

For AnyList, configure a dedicated test list and credentials, DEV_ANYLIST_EMAIL, DEV_ANYLIST_PASSWORD, DEV_ANYLIST_LIST_NAME, and DEV_ANYLIST_IMPORT_SECRET in GitHub. Use the matching import secret and a scoped dispatch credential on the dev Worker. The branch selects the credential names and the callback origin. Never copy production contacts or dispatch a test against the live AnyList account.

## Verification

Before the first deployment verify both GitHub protections, child-zone delegation, Worker targets, and provider isolation. Seed synthetic data through the normal application or a reviewed test fixture. Verify guest navigation, sign-in callbacks, household routes, persistence across redeploys, and noindex. Confirm that a production session and production household hostnames have no development authority. Record the successful dev deployment SHA before opening the promotion PR. Any production hotfix, credential change, or live provider activation requires the owner's approval.
