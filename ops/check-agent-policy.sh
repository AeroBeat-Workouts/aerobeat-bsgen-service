#!/usr/bin/env bash
# Simulate ops/aerobeat-agent-policy.json rule by rule with IAM's policy simulator.
# No real resources are touched. Usage: AWS_PROFILE=aerobeat ops/check-agent-policy.sh
set -euo pipefail
cd "$(dirname "$0")"
A="${AWS:-aws}"; ACCT="$($A sts get-caller-identity --query Account --output text)"; W="$(mktemp -d)"
python3 - "$W" << 'PY'
import json,sys
w=sys.argv[1]; d=json.load(open('aerobeat-agent-policy.json')); st={s['Sid']:s for s in d['Statement']}
allow=[st['AdminInUsEast1'],st['GlobalServicesTheProjectNeeds']]
for sid,s in st.items():
    if s['Effect']=='Deny': open(f'{w}/{sid}.json','w').write(json.dumps({"Version":"2012-10-17","Statement":allow+[s]},separators=(',',':')))
PY
sim() { python3 - "$W" "$@" > "$W/req.json" << 'PY'
import json,sys
w,sid,action,res=sys.argv[1:5]; ctx=[{"ContextKeyName":"aws:RequestedRegion","ContextKeyValues":["us-east-1"],"ContextKeyType":"string"}]
for e in sys.argv[5:]:
    k,v=e.split("=",1); ctx.append({"ContextKeyName":k,"ContextKeyValues":[v],"ContextKeyType":"string"})
print(json.dumps({"PolicyInputList":[open(f"{w}/{sid}.json").read()],"ActionNames":[action],"ResourceArns":[res],"ContextEntries":ctx}))
PY
$A iam simulate-custom-policy --cli-input-json "file://$W/req.json" --query 'EvaluationResults[0].EvalDecision' --output text; }
fail=0
t() { got="$(sim "${@:3}")"; [ "$got" = "$2" ] && s=ok || { s=FAIL; fail=1; }; printf "%-4s %-34s want %-12s got %s\n" "$s" "$1" "$2" "$got"; }
T=aws:ResourceTag/project=aerobeat; RT=aws:RequestTag/project=aerobeat; B=iam:PermissionsBoundary=arn:aws:iam::$ACCT:policy/aerobeat-agent-admin
t "s3 delete other bucket" explicitDeny S3WritesOnlyOnAerobeatBuckets s3:DeleteObject arn:aws:s3:::other-bucket/x
t "s3 put aerobeat bucket" allowed S3WritesOnlyOnAerobeatBuckets s3:PutObject arn:aws:s3:::aerobeat-charts/x
t "cloudfront update untagged" explicitDeny ChangeOrDeleteOnlyAerobeatTaggedResources cloudfront:UpdateDistribution arn:aws:cloudfront::$ACCT:distribution/X
t "cloudfront update tagged" allowed ChangeOrDeleteOnlyAerobeatTaggedResources cloudfront:UpdateDistribution arn:aws:cloudfront::$ACCT:distribution/X $T
t "ec2 terminate untagged" explicitDeny ChangeOrDeleteOnlyAerobeatTaggedResources ec2:TerminateInstances arn:aws:ec2:us-east-1:$ACCT:instance/i-1
t "iam create user" explicitDeny NoIamUsersOrGroups iam:CreateUser arn:aws:iam::$ACCT:user/x
t "edit own policy" explicitDeny NoEditingOwnPolicy iam:CreatePolicyVersion arn:aws:iam::$ACCT:policy/aerobeat-agent-admin
t "create role, no boundary" explicitDeny RolesMustBeCappedByThisPolicy iam:CreateRole arn:aws:iam::$ACCT:role/aerobeat-w
t "create role, with boundary" allowed RolesMustBeCappedByThisPolicy iam:CreateRole arn:aws:iam::$ACCT:role/aerobeat-w $B
Z=arn:aws:route53:::hostedzone/Z07303922KHTETSJJ538U
t "dns change in another zone" explicitDeny DnsOnlyInAerobeatZone route53:ChangeResourceRecordSets arn:aws:route53:::hostedzone/ZOTHER
t "dns change api record" allowed DnsOnlyUnderApiHostname route53:ChangeResourceRecordSets $Z route53:ChangeResourceRecordSetsNormalizedRecordNames=api.aerobeat-workouts.com
t "dns change cert validation record" allowed DnsOnlyUnderApiHostname route53:ChangeResourceRecordSets $Z route53:ChangeResourceRecordSetsNormalizedRecordNames=_abc123.api.aerobeat-workouts.com
t "dns change apex (game site)" explicitDeny DnsOnlyUnderApiHostname route53:ChangeResourceRecordSets $Z route53:ChangeResourceRecordSetsNormalizedRecordNames=aerobeat-workouts.com
t "dns change www" explicitDeny DnsOnlyUnderApiHostname route53:ChangeResourceRecordSets $Z route53:ChangeResourceRecordSetsNormalizedRecordNames=www.aerobeat-workouts.com
t "delete the zone" explicitDeny NoZoneLevelChanges route53:DeleteHostedZone $Z
t "lambda create, untagged" explicitDeny NewResourcesMustBeTagged lambda:CreateFunction arn:aws:lambda:us-east-1:$ACCT:function:aerobeat-x
t "lambda create, tagged" allowed NewResourcesMustBeTagged lambda:CreateFunction arn:aws:lambda:us-east-1:$ACCT:function:aerobeat-x $RT
t "ec2 run, untagged" explicitDeny NewResourcesMustBeTaggedEc2 ec2:RunInstances arn:aws:ec2:us-east-1:$ACCT:instance/*
t "ec2 run, tagged" allowed NewResourcesMustBeTaggedEc2 ec2:RunInstances arn:aws:ec2:us-east-1:$ACCT:instance/* $RT
rm -rf "$W"; exit $fail
