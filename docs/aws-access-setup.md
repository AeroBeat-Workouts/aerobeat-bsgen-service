# AWS access for the AeroBeat agent

These are one-time steps for Derrick, in the AWS console, signed in as root or an existing
admin. They create an IAM user for the agent (Pico) with admin-level rights for this
project. That user cannot touch billing, cannot create or edit other IAM users, and is
pinned to us-east-1. It takes about ten minutes.

## 1. Budget alarm first

Billing and Cost Management → Budgets → Create budget → "Monthly cost budget".
Set an amount you would not want exceeded by surprise (suggest $100). Add your email as
the alert recipient at 80% and 100%.

## 2. Create the policy

IAM → Policies → Create policy → JSON tab. Paste:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AdminInUsEast1",
      "Effect": "Allow",
      "Action": "*",
      "Resource": "*",
      "Condition": {
        "StringEquals": { "aws:RequestedRegion": ["us-east-1"] }
      }
    },
    {
      "Sid": "GlobalServicesTheProjectNeeds",
      "Effect": "Allow",
      "Action": [
        "iam:GetRole", "iam:CreateRole", "iam:DeleteRole", "iam:PassRole",
        "iam:AttachRolePolicy", "iam:DetachRolePolicy", "iam:PutRolePolicy",
        "iam:DeleteRolePolicy", "iam:GetRolePolicy", "iam:ListRolePolicies",
        "iam:ListAttachedRolePolicies", "iam:TagRole", "iam:CreateServiceLinkedRole",
        "iam:CreateInstanceProfile", "iam:DeleteInstanceProfile", "iam:GetInstanceProfile",
        "iam:AddRoleToInstanceProfile", "iam:RemoveRoleFromInstanceProfile",
        "iam:CreatePolicy", "iam:DeletePolicy", "iam:GetPolicy", "iam:GetPolicyVersion",
        "iam:CreatePolicyVersion", "iam:DeletePolicyVersion", "iam:ListPolicyVersions",
        "cloudfront:*", "route53:*", "acm:*", "sts:GetCallerIdentity",
        "servicequotas:*", "support:*", "budgets:ViewBudget"
      ],
      "Resource": "*"
    },
    {
      "Sid": "NoUserManagementNoBilling",
      "Effect": "Deny",
      "Action": [
        "iam:CreateUser", "iam:DeleteUser", "iam:UpdateUser",
        "iam:CreateAccessKey", "iam:DeleteAccessKey", "iam:UpdateAccessKey",
        "iam:CreateLoginProfile", "iam:UpdateLoginProfile",
        "iam:AttachUserPolicy", "iam:DetachUserPolicy", "iam:PutUserPolicy",
        "iam:AddUserToGroup", "iam:CreateGroup", "iam:AttachGroupPolicy",
        "organizations:*", "account:*", "aws-portal:*", "billing:*", "payments:*"
      ],
      "Resource": "*"
    }
  ]
}
```

Name it `aerobeat-agent-admin`.

What it does: full rights in us-east-1. Outside that region, only the global services
this project uses: CloudFront for the CDN, Route 53 and ACM for the domain and
certificate, roles for its own services, and quota and support requests. It denies
creating or changing IAM users, access keys, groups, the organization, the account, and
billing. That means the agent cannot grant itself more access or create a second
identity. It can create service roles, which Lambda and EC2 need, so be aware that a
role it creates could hold broad rights. The region pin and the budget alarm are the
backstop for that.

## 3. Create the user

IAM → Users → Create user. Name `aerobeat-agent`. Do **not** give it console access.
Permissions → "Attach policies directly" → select `aerobeat-agent-admin`. Create.

Open the user → Security credentials → Create access key → "Command Line Interface"
→ acknowledge → Create. Copy the access key ID and secret.

## 4. Hand the key over

Don't paste the secret into chat; it must not land in a session log.

**From Windows (PowerShell), e.g. on glitch.** This prompts for both values without
echoing the secret, and sends them to pico over SSH stdin. They never appear on a
command line or in PowerShell history:

```powershell
$id  = Read-Host "Access key ID"
$sec = Read-Host "Secret access key" -AsSecureString
$plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR(
  [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
"[aerobeat]`naws_access_key_id = $id`naws_secret_access_key = $plain`n" |
  ssh derrick@pico "umask 077; mkdir -p ~/.aws; cat > ~/.aws/credentials; printf '[profile aerobeat]\nregion = us-east-1\noutput = json\n' > ~/.aws/config"
Remove-Variable plain, sec
```

If `pico` doesn't resolve, use `derrick@pico.tail613fcb.ts.net`.

**Or directly on pico (Linux shell):**

```sh
mkdir -p ~/.aws && chmod 700 ~/.aws
cat > ~/.aws/credentials << 'EOF'
[aerobeat]
aws_access_key_id = PASTE_ID
aws_secret_access_key = PASTE_SECRET
EOF
chmod 600 ~/.aws/credentials
printf '[profile aerobeat]\nregion = us-east-1\noutput = json\n' > ~/.aws/config
```

Then tell Pico "AWS key is in place". Pico installs the AWS CLI, runs
`aws sts get-caller-identity --profile aerobeat` to confirm, and files the GPU quota
request ("Running On-Demand G and VT instances", quota code L-DB2E81BA, 8 vCPUs) itself.

## Revoking

IAM → Users → `aerobeat-agent` → Security credentials → deactivate or delete the key.
Instant. Everything the agent creates carries the tag `project=aerobeat`, so Resource
Groups → tag `project=aerobeat` lists it all.

## Status

2026-11-29: key installed on pico (profile `aerobeat`, user `aerobeat-agent`, account 843645575621). Verified: us-east-1 works; other regions and `iam:CreateUser` are denied. GPU quota request filed (L-DB2E81BA, 0 -> 8 vCPUs), pending.
