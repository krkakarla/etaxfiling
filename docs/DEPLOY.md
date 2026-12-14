# Deploying the site to S3

The workflow `.github/workflows/deploy-s3.yml` uploads the site to an S3 bucket
every time something is pushed (or a pull request is merged) into `Dev`. You can
also run it by hand: **Actions > Deploy site to S3 > Run workflow**.

GitHub signs in to AWS with OpenID Connect (OIDC), so no AWS access keys are
stored anywhere. You do the AWS part once, in the AWS console.

Do not paste AWS keys or secrets into chats, issues or commits.

## 1. S3 bucket

If you already host the site in a bucket, use that one and skip to step 2.

1. AWS console > S3 > **Create bucket**. Region **ap-south-1 (Mumbai)**.
   If you serve the site straight from S3 (no CloudFront) with your domain,
   the bucket name must equal the domain, e.g. `etaxfiling.co.in`.
2. Static website hosting, if not using CloudFront: bucket > Properties >
   Static website hosting > Enable, index document `index.html`. Then
   Permissions > uncheck "Block all public access" and add a bucket policy that
   allows `s3:GetObject` on `arn:aws:s3:::YOUR-BUCKET/*` for everyone.
   With CloudFront, keep the bucket private and use Origin Access Control.

## 2. Let GitHub sign in to AWS (OIDC provider)

IAM > Identity providers > **Add provider**:

- Provider type: OpenID Connect
- Provider URL: `https://token.actions.githubusercontent.com`
- Audience: `sts.amazonaws.com`

(Skip if this provider already exists in the account.)

## 3. IAM role for the workflow

IAM > Roles > **Create role** > Web identity:

- Identity provider: `token.actions.githubusercontent.com`, audience `sts.amazonaws.com`
- GitHub organization: `krkakarla`, repository: `etaxfiling`, branch: `Dev`

That produces a trust policy like this:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Federated": "arn:aws:iam::ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com" },
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": {
      "StringEquals": { "token.actions.githubusercontent.com:aud": "sts.amazonaws.com" },
      "StringLike":   { "token.actions.githubusercontent.com:sub": "repo:krkakarla/etaxfiling:ref:refs/heads/Dev" }
    }
  }]
}
```

Skip the managed policies, name the role e.g. `etaxfiling-github-deploy`, then
add this inline permission policy (replace `YOUR-BUCKET`; drop the CloudFront
statement if you don't use it):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:ListBucket"], "Resource": "arn:aws:s3:::YOUR-BUCKET" },
    { "Effect": "Allow", "Action": ["s3:PutObject", "s3:DeleteObject", "s3:GetObject"], "Resource": "arn:aws:s3:::YOUR-BUCKET/*" },
    { "Effect": "Allow", "Action": ["cloudfront:CreateInvalidation"], "Resource": "*" }
  ]
}
```

Copy the role's **ARN** (looks like `arn:aws:iam::123456789012:role/etaxfiling-github-deploy`).

## 4. GitHub settings

Repo > Settings > Secrets and variables > Actions.

| Kind | Name | Value |
|---|---|---|
| Secret | `AWS_ROLE_ARN` | the role ARN from step 3 |
| Variable | `S3_BUCKET` | the bucket name, e.g. `etaxfiling.co.in` |
| Variable (optional) | `AWS_REGION` | defaults to `ap-south-1` |
| Variable (optional) | `CLOUDFRONT_DISTRIBUTION_ID` | e.g. `E1ABCDEF2GHIJK`, clears the CDN cache after each deploy |
| Variable (optional) | `S3_SYNC_DELETE` | `true` to delete files from the bucket that were removed from the repo |

## 5. Run it

Actions > Deploy site to S3 > Run workflow (branch `Dev`). After that it runs on
every push to `Dev`.

Not uploaded: `.git`, `.github`, `docs`, `tests`, Markdown files, editor files
and backups.

To deploy from a different branch, change `branches: [Dev]` in the workflow
and the `ref:refs/heads/Dev` part of the trust policy.
