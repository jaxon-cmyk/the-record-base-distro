#!/usr/bin/env bash
set -euo pipefail

APPLY=false
LIVE=false
API_VERSION="${CRM_STRIPE_API_VERSION:-2026-06-24.dahlia}"

usage() {
  cat <<'EOF'
Usage: ops/crm/provision-stripe-catalog.sh [--apply] [--live]

Dry-run is the default. Set CRM_STRIPE_RESTRICTED_KEY to a dedicated CRM
rk_test_ or sk_test_ key. --apply creates missing test catalog objects.
Live keys are refused unless --apply and --live are both present.

The script never writes an environment file and never prints the API key.
EOF
}

while (($#)); do
  case "$1" in
    --apply)
      APPLY=true
      ;;
    --live)
      LIVE=true
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
  shift
done

if [[ -z "${CRM_STRIPE_RESTRICTED_KEY:-}" ]]; then
  echo "Set CRM_STRIPE_RESTRICTED_KEY to a dedicated CRM Stripe key." >&2
  exit 1
fi

case "$CRM_STRIPE_RESTRICTED_KEY" in
  rk_test_*|sk_test_*)
    KEY_MODE=test
    ;;
  rk_live_*|sk_live_*)
    KEY_MODE=live
    ;;
  *)
    echo "CRM_STRIPE_RESTRICTED_KEY must be an rk_test_, sk_test_, rk_live_, or sk_live_ key." >&2
    exit 1
    ;;
esac

if [[ "$KEY_MODE" == live && ("$APPLY" != true || "$LIVE" != true) ]]; then
  echo "Refusing a live key. Live writes require both --apply and --live." >&2
  exit 1
fi

if [[ "$KEY_MODE" == test && "$LIVE" == true ]]; then
  echo "--live requires a live key; the supplied key is test-mode." >&2
  exit 1
fi

if [[ "$KEY_MODE" == live ]]; then
  echo "Live provisioning must be run by an authorized adult/legal business representative after Stripe verification." >&2
fi

if [[ "$CRM_STRIPE_RESTRICTED_KEY" == sk_* ]]; then
  echo "Warning: prefer a temporary least-privilege rk_ key for catalog provisioning." >&2
fi

cat >&2 <<EOF
Stripe CRM catalog plan ($KEY_MODE mode, API $API_VERSION):
  Starter: 79.00 USD/month and 790.00 USD/year
  Pro: 249.00 USD/month and 2490.00 USD/year
  Agency: 449.00 USD/month and 4490.00 USD/year
  Enterprise: sales-led Product only; no public fixed Price
  Additional staff: 10.00 USD/month (future-only)
  Additional 10k active contacts: 10.00 USD/month (future-only)
EOF

if [[ "$APPLY" != true ]]; then
  echo "Dry-run only. Re-run with --apply to find or create test objects." >&2
  exit 0
fi

for command in stripe jq; do
  if ! command -v "$command" >/dev/null 2>&1; then
    echo "$command is required for --apply." >&2
    exit 1
  fi
done

# Stripe CLI reads this environment variable. Keeping the key out of argv avoids
# exposing it through process listings. Do not enable shell tracing in this file.
export STRIPE_API_KEY="$CRM_STRIPE_RESTRICTED_KEY"

stripe_request() {
  stripe "$@" --stripe-version "$API_VERSION"
}

find_or_create_product() {
  local catalog_key="$1"
  local display_name="$2"
  local description="$3"
  local response has_more count product_id

  response="$(stripe_request products list --active=true --limit=100)"
  has_more="$(jq -r '.has_more // false' <<<"$response")"
  if [[ "$has_more" == true ]]; then
    echo "More than 100 active Products exist; refusing an incomplete metadata scan." >&2
    echo "Archive unused Products or provision the CRM catalog in a dedicated Stripe account." >&2
    exit 1
  fi

  count="$(jq -r --arg key "$catalog_key" '[.data[] | select(.metadata.crm_catalog_key == $key)] | length' <<<"$response")"
  if [[ "$count" -gt 1 ]]; then
    echo "Multiple active Products use crm_catalog_key=$catalog_key; resolve the duplicate in Stripe." >&2
    exit 1
  fi
  if [[ "$count" -eq 1 ]]; then
    jq -r --arg key "$catalog_key" '.data[] | select(.metadata.crm_catalog_key == $key) | .id' <<<"$response"
    return
  fi

  echo "Creating Product: $display_name" >&2
  response="$(stripe_request products create \
    -d "name=$display_name" \
    -d "description=$description" \
    -d "metadata[crm_product]=standalone_crm" \
    -d "metadata[crm_catalog_key]=$catalog_key" \
    -d "metadata[crm_catalog_version]=v1")"
  product_id="$(jq -r '.id // empty' <<<"$response")"
  if [[ "$product_id" != prod_* ]]; then
    echo "Stripe did not return a Product ID for $catalog_key." >&2
    exit 1
  fi
  printf '%s\n' "$product_id"
}

find_or_create_price() {
  local product_id="$1"
  local lookup_key="$2"
  local unit_amount="$3"
  local interval="$4"
  local response count matches price_id

  response="$(stripe_request prices list -d "lookup_keys[]=$lookup_key" --active=true --limit=10)"
  count="$(jq -r '.data | length' <<<"$response")"
  if [[ "$count" -gt 1 ]]; then
    echo "Multiple active Prices use lookup_key=$lookup_key; resolve the duplicate in Stripe." >&2
    exit 1
  fi
  if [[ "$count" -eq 1 ]]; then
    matches="$(jq -r \
      --arg product "$product_id" \
      --argjson amount "$unit_amount" \
      --arg interval "$interval" \
      '.data[0] | (.product == $product and .currency == "usd" and .unit_amount == $amount and .recurring.interval == $interval and (.recurring.interval_count // 1) == 1)' \
      <<<"$response")"
    if [[ "$matches" != true ]]; then
      echo "Existing Price $lookup_key does not match Product, amount, currency, or interval." >&2
      echo "Create a new versioned lookup key instead of mutating the catalog contract." >&2
      exit 1
    fi
    jq -r '.data[0].id' <<<"$response"
    return
  fi

  echo "Creating Price: $lookup_key" >&2
  response="$(stripe_request prices create \
    -d "product=$product_id" \
    -d "currency=usd" \
    -d "unit_amount=$unit_amount" \
    -d "recurring[interval]=$interval" \
    -d "lookup_key=$lookup_key" \
    -d "metadata[crm_product]=standalone_crm" \
    -d "metadata[crm_catalog_version]=v1")"
  price_id="$(jq -r '.id // empty' <<<"$response")"
  if [[ "$price_id" != price_* ]]; then
    echo "Stripe did not return a Price ID for $lookup_key." >&2
    exit 1
  fi
  printf '%s\n' "$price_id"
}

STARTER_PRODUCT="$(find_or_create_product crm_starter "CRM Starter" "Standalone CRM Starter subscription")"
PRO_PRODUCT="$(find_or_create_product crm_pro "CRM Pro" "Standalone CRM Pro subscription")"
AGENCY_PRODUCT="$(find_or_create_product crm_agency "CRM Agency" "Standalone CRM Agency subscription")"
ENTERPRISE_PRODUCT="$(find_or_create_product crm_enterprise "CRM Enterprise" "Sales-led standalone CRM Enterprise subscription")"
STAFF_PRODUCT="$(find_or_create_product crm_additional_staff "CRM additional staff" "One additional CRM staff seat")"
CONTACT_PRODUCT="$(find_or_create_product crm_contact_pack_10k "CRM additional 10k active contacts" "One additional 10,000-active-contact pack")"

STARTER_MONTHLY="$(find_or_create_price "$STARTER_PRODUCT" crm_starter_monthly_v1 7900 month)"
STARTER_ANNUAL="$(find_or_create_price "$STARTER_PRODUCT" crm_starter_annual_v1 79000 year)"
PRO_MONTHLY="$(find_or_create_price "$PRO_PRODUCT" crm_pro_monthly_v1 24900 month)"
PRO_ANNUAL="$(find_or_create_price "$PRO_PRODUCT" crm_pro_annual_v1 249000 year)"
AGENCY_MONTHLY="$(find_or_create_price "$AGENCY_PRODUCT" crm_agency_monthly_v1 44900 month)"
AGENCY_ANNUAL="$(find_or_create_price "$AGENCY_PRODUCT" crm_agency_annual_v1 449000 year)"
ADDITIONAL_STAFF_MONTHLY="$(find_or_create_price "$STAFF_PRODUCT" crm_additional_staff_monthly_v1 1000 month)"
CONTACT_PACK_MONTHLY="$(find_or_create_price "$CONTACT_PRODUCT" crm_contact_pack_10k_monthly_v1 1000 month)"

cat <<EOF
CRM_STRIPE_PRODUCT_STARTER=$STARTER_PRODUCT
CRM_STRIPE_PRODUCT_PRO=$PRO_PRODUCT
CRM_STRIPE_PRODUCT_AGENCY=$AGENCY_PRODUCT
CRM_STRIPE_PRODUCT_ENTERPRISE=$ENTERPRISE_PRODUCT
CRM_STRIPE_PRICE_STARTER_MONTHLY=$STARTER_MONTHLY
CRM_STRIPE_PRICE_STARTER_ANNUAL=$STARTER_ANNUAL
CRM_STRIPE_PRICE_PRO_MONTHLY=$PRO_MONTHLY
CRM_STRIPE_PRICE_PRO_ANNUAL=$PRO_ANNUAL
CRM_STRIPE_PRICE_AGENCY_MONTHLY=$AGENCY_MONTHLY
CRM_STRIPE_PRICE_AGENCY_ANNUAL=$AGENCY_ANNUAL
# Future-only; the current billing service does not attach these add-ons.
CRM_STRIPE_PRICE_ADDITIONAL_STAFF_MONTHLY=$ADDITIONAL_STAFF_MONTHLY
CRM_STRIPE_PRICE_CONTACT_PACK_10K_MONTHLY=$CONTACT_PACK_MONTHLY
EOF

unset STRIPE_API_KEY CRM_STRIPE_RESTRICTED_KEY
echo "Catalog check/apply complete. Copy the required mappings into the CRM secret file." >&2
