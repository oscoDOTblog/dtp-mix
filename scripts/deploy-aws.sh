#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

stage=${1:-}
if [[ "$stage" != dev && "$stage" != prod ]]; then
  echo "Usage: npm run deploy:aws -- dev|prod" >&2
  exit 2
fi

export AWS_REGION=${AWS_REGION:-us-east-2}
export AWS_PAGER=''
password_parameter=${DTP_MIX_PASSWORD_PARAMETER:-/dtp-mix/$stage/admin-password-hash}
domain=${DTP_MIX_SITE_DOMAIN:-}
certificate=${DTP_MIX_CERTIFICATE_ARN:-}
budget_email=${DTP_MIX_BUDGET_EMAIL:-}

if [[ -n "$domain" || -n "$certificate" ]]; then
  if [[ ! "$domain" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ || ! "$certificate" =~ ^arn:aws:acm:us-east-1:[0-9]{12}:certificate/[a-f0-9-]+$ ]]; then
    echo "Set a lowercase DTP_MIX_SITE_DOMAIN and a matching us-east-1 ACM DTP_MIX_CERTIFICATE_ARN together." >&2
    exit 2
  fi
fi
if [[ ! "$password_parameter" =~ ^/[a-zA-Z0-9_./-]+$ ]]; then
  echo "DTP_MIX_PASSWORD_PARAMETER must be an absolute SSM parameter path." >&2
  exit 2
fi

account=$(aws sts get-caller-identity --query Account --output text)
parameter_type=$(aws ssm get-parameter --name "$password_parameter" --query Parameter.Type --output text)
if [[ "$parameter_type" != SecureString ]]; then
  echo "SSM parameter $password_parameter must be a SecureString." >&2
  exit 2
fi

echo "Deploying dtp-mix-$stage to AWS account $account in $AWS_REGION."
VITE_API_BASE=/api npm run build

deploy_args=(deploy --stage "$stage" --param "passwordParameter=$password_parameter")
if [[ -n "$domain" ]]; then
  deploy_args+=(--param "siteDomain=$domain" --param "certificateArn=$certificate")
fi
if [[ -n "$budget_email" ]]; then
  deploy_args+=(--param "budgetEmail=$budget_email")
fi
npm exec -w api -- serverless "${deploy_args[@]}"

stack_output() {
  aws cloudformation describe-stacks --stack-name "dtp-mix-$stage" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue | [0]" --output text
}
web_bucket=$(stack_output WebBucketName)
media_bucket=$(stack_output MediaBucketName)
site_url=$(stack_output SiteUrl)
distribution_domain=$(stack_output DistributionDomain)
for value in "$web_bucket" "$media_bucket" "$site_url" "$distribution_domain"; do
  if [[ -z "$value" || "$value" == None ]]; then
    echo "The dtp-mix-$stage stack is missing a required deployment output." >&2
    exit 1
  fi
done

# Old hashed assets may still be needed by open tabs. Publish HTML last.
aws s3 sync web/dist/assets "s3://$web_bucket/assets/" --cache-control 'public,max-age=31536000,immutable'
aws s3 sync web/dist/demo "s3://$media_bucket/public/demo/" --cache-control 'public,max-age=300'
aws s3 sync web/dist "s3://$web_bucket/" --exclude 'assets/*' --exclude 'demo/*' --exclude index.html --cache-control 'no-cache'
aws s3 cp web/dist/index.html "s3://$web_bucket/index.html" --content-type 'text/html; charset=utf-8' --cache-control 'no-cache'

bash scripts/smoke-aws.sh "$site_url" "$distribution_domain"
echo "DTP Mix $stage: $site_url"
