#!/usr/bin/env bash
set -euo pipefail

required=(
  CRM_STRIPE_RESTRICTED_KEY
  CRM_STRIPE_WEBHOOK_SECRET
  CRM_STRIPE_API_VERSION
  CRM_STRIPE_PRODUCT_STARTER
  CRM_STRIPE_PRODUCT_PRO
  CRM_STRIPE_PRODUCT_AGENCY
  CRM_STRIPE_PRODUCT_ENTERPRISE
  CRM_STRIPE_PRICE_STARTER_MONTHLY
  CRM_STRIPE_PRICE_STARTER_ANNUAL
  CRM_STRIPE_PRICE_PRO_MONTHLY
  CRM_STRIPE_PRICE_PRO_ANNUAL
  CRM_STRIPE_PRICE_AGENCY_MONTHLY
  CRM_STRIPE_PRICE_AGENCY_ANNUAL
  CRM_STRIPE_CHECKOUT_SUCCESS_URL
  CRM_STRIPE_CHECKOUT_CANCEL_URL
  CRM_STRIPE_PORTAL_RETURN_URL
  CRM_STRIPE_ENTERPRISE_SALES_URL
)

failed=false
for name in "${required[@]}"; do
  value="${!name:-}"
  if [[ -z "$value" \
    || "$value" == *REPLACE* \
    || "$value" == *replace* \
    || "$value" == *CHANGE_ME* \
    || "$value" == *change_me* \
    || "$value" == *placeholder* \
    || "$value" == *example* ]]; then
    echo "Missing or placeholder value: $name" >&2
    failed=true
  fi
done

if [[ "$failed" == true ]]; then
  exit 1
fi

case "$CRM_STRIPE_RESTRICTED_KEY" in
  rk_test_*|rk_live_*) ;;
  sk_test_*|sk_live_*)
    echo "Warning: CRM_STRIPE_RESTRICTED_KEY is broad; replace it with a least-privilege rk_ key." >&2
    ;;
  *)
    echo "CRM_STRIPE_RESTRICTED_KEY has an unexpected mode/prefix." >&2
    exit 1
    ;;
esac

if [[ "$CRM_STRIPE_WEBHOOK_SECRET" != whsec_* ]]; then
  echo "CRM_STRIPE_WEBHOOK_SECRET must be the endpoint's whsec_ signing secret." >&2
  exit 1
fi

if [[ "$CRM_STRIPE_API_VERSION" != 2026-06-24.dahlia ]]; then
  echo "Unexpected Stripe API version: $CRM_STRIPE_API_VERSION" >&2
  echo "Review Stripe's changelog and tests before changing 2026-06-24.dahlia." >&2
  exit 1
fi

product_names=(
  CRM_STRIPE_PRODUCT_STARTER
  CRM_STRIPE_PRODUCT_PRO
  CRM_STRIPE_PRODUCT_AGENCY
  CRM_STRIPE_PRODUCT_ENTERPRISE
)
seen_product_values=()
seen_product_names=()
for name in "${product_names[@]}"; do
  value="${!name}"
  if [[ "$value" != prod_* ]]; then
    echo "$name must contain a Stripe prod_ ID." >&2
    exit 1
  fi
  for index in "${!seen_product_values[@]}"; do
    if [[ "$value" == "${seen_product_values[$index]}" ]]; then
      echo "$name duplicates ${seen_product_names[$index]}; every plan needs its own Product." >&2
      exit 1
    fi
  done
  seen_product_values+=("$value")
  seen_product_names+=("$name")
done

price_names=(
  CRM_STRIPE_PRICE_STARTER_MONTHLY
  CRM_STRIPE_PRICE_STARTER_ANNUAL
  CRM_STRIPE_PRICE_PRO_MONTHLY
  CRM_STRIPE_PRICE_PRO_ANNUAL
  CRM_STRIPE_PRICE_AGENCY_MONTHLY
  CRM_STRIPE_PRICE_AGENCY_ANNUAL
)
seen_price_values=()
seen_price_names=()
for name in "${price_names[@]}"; do
  value="${!name}"
  if [[ "$value" != price_* ]]; then
    echo "$name must contain a Stripe price_ ID." >&2
    exit 1
  fi
  for index in "${!seen_price_values[@]}"; do
    if [[ "$value" == "${seen_price_values[$index]}" ]]; then
      echo "$name duplicates ${seen_price_names[$index]}; every interval/plan needs its own Price." >&2
      exit 1
    fi
  done
  seen_price_values+=("$value")
  seen_price_names+=("$name")
done

for name in \
  CRM_STRIPE_CHECKOUT_SUCCESS_URL \
  CRM_STRIPE_CHECKOUT_CANCEL_URL \
  CRM_STRIPE_PORTAL_RETURN_URL \
  CRM_STRIPE_ENTERPRISE_SALES_URL; do
  value="${!name}"
  if [[ "$value" != http://* && "$value" != https://* ]]; then
    echo "$name must be an absolute HTTP(S) URL." >&2
    exit 1
  fi
  if [[ "${CRM_ENVIRONMENT:-development}" == production && "$value" != https://* ]]; then
    echo "$name must use HTTPS in production." >&2
    exit 1
  fi
done

if [[ "${CRM_ENVIRONMENT:-development}" == production && "$CRM_STRIPE_RESTRICTED_KEY" != rk_live_* ]]; then
  echo "Production requires a live restricted rk_live_ key." >&2
  exit 1
fi

if [[ "${CRM_ENVIRONMENT:-development}" != production && "$CRM_STRIPE_RESTRICTED_KEY" == *_live_* ]]; then
  echo "A live Stripe key is not allowed outside the production CRM environment." >&2
  exit 1
fi

echo "Stripe configuration shape and environment-mode checks passed."
echo "No network request was made and no Stripe object was changed."
