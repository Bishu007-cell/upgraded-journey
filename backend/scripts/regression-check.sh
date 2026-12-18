#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:5000/api}"
EMAIL="${EMAIL:-}"
PASSWORD="${PASSWORD:-}"

if ! command -v jq >/dev/null 2>&1; then
  echo "ERROR: jq is required."
  exit 1
fi

if [[ -z "$EMAIL" || -z "$PASSWORD" ]]; then
  echo "Usage:"
  echo "  EMAIL='user@example.com' PASSWORD='secret' ./backend/scripts/regression-check.sh"
  echo "Optional:"
  echo "  BASE_URL='http://localhost:5000/api'"
  exit 1
fi

echo "== Regression checks =="
echo "BASE_URL: $BASE_URL"

api() {
  local method="$1"
  local url="$2"
  local token="${3:-}"
  local body="${4:-}"

  if [[ -n "$body" ]]; then
    curl -sS -X "$method" "$url" \
      -H "Content-Type: application/json" \
      ${token:+-H "Authorization: Bearer $token"} \
      -d "$body"
  else
    curl -sS -X "$method" "$url" \
      ${token:+-H "Authorization: Bearer $token"}
  fi
}

LOGIN_JSON="$(api POST "$BASE_URL/auth/login" "" "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}")"
TOKEN="$(echo "$LOGIN_JSON" | jq -r '.token // empty')"
if [[ -z "$TOKEN" ]]; then
  echo "ERROR: login failed"
  echo "$LOGIN_JSON" | jq .
  exit 1
fi
echo "PASS: Login succeeded"

TEMPLATE_JSON="$(api GET "$BASE_URL/form-templates/active" "$TOKEN")"
TEMPLATE_ID="$(echo "$TEMPLATE_JSON" | jq -r '.data[0].id // empty')"
if [[ -z "$TEMPLATE_ID" ]]; then
  echo "ERROR: no active template available for this user"
  echo "$TEMPLATE_JSON" | jq .
  exit 1
fi
echo "PASS: Active template resolved (initial id=$TEMPLATE_ID)"

resolve_first_active_field() {
  local fields_json="$1"
  echo "$fields_json" | jq -r '
    .data[]
    | select(
        (.is_active == true) or
        (.is_active == 1) or
        (.is_active == "1")
      )
    | .field_name
  ' | head -n1
}

FIELDS_JSON="$(api GET "$BASE_URL/form-templates/$TEMPLATE_ID/fields" "$TOKEN")"
FIRST_FIELD_NAME="$(resolve_first_active_field "$FIELDS_JSON")"

if [[ -z "$FIRST_FIELD_NAME" ]]; then
  # Fallback: find any active template that has at least one active field.
  CANDIDATE_TEMPLATE_ID="$(
    echo "$TEMPLATE_JSON" | jq -r '.data[].id' | while read -r tid; do
      [[ -z "$tid" ]] && continue
      fjson="$(api GET "$BASE_URL/form-templates/$tid/fields" "$TOKEN")"
      fname="$(resolve_first_active_field "$fjson")"
      if [[ -n "$fname" ]]; then
        echo "$tid|$fname"
        break
      fi
    done
  )"

  if [[ -n "$CANDIDATE_TEMPLATE_ID" ]]; then
    TEMPLATE_ID="${CANDIDATE_TEMPLATE_ID%%|*}"
    FIRST_FIELD_NAME="${CANDIDATE_TEMPLATE_ID##*|}"
    echo "PASS: Switched to template with active fields (id=$TEMPLATE_ID)"
  else
    echo "ERROR: no active fields found on any active template for this user"
    echo "$TEMPLATE_JSON" | jq .
    exit 1
  fi
fi
echo "PASS: Found active field for dynamic payload ($FIRST_FIELD_NAME)"

RUN_ID="$(date +%s)"
REG_EMAIL="regtest_${RUN_ID}@example.com"
REG_NAME="Regression Test ${RUN_ID}"

CREATE_BODY="$(jq -nc \
  --arg tid "$TEMPLATE_ID" \
  --arg fn "$REG_NAME" \
  --arg em "$REG_EMAIL" \
  --arg ph "0911000000" \
  --arg key "$FIRST_FIELD_NAME" \
  --arg val "regression-value-$RUN_ID" \
  '{templateId: ($tid|tonumber), full_name: $fn, email: $em, phone_number: $ph, ($key): $val }')"

CREATE_JSON="$(api POST "$BASE_URL/registrations" "$TOKEN" "$CREATE_BODY")"
REG_ID="$(echo "$CREATE_JSON" | jq -r '.data.id // .data.insertId // empty')"
if [[ -z "$REG_ID" ]]; then
  echo "ERROR: failed to create registration"
  echo "$CREATE_JSON" | jq .
  exit 1
fi
echo "PASS: Created registration id=$REG_ID"

# Check 1: invalid dynamic filter should fail with 400
INVALID_STATUS="$(curl -s -o /tmp/reg_invalid_filter.json -w "%{http_code}" \
  -H "Authorization: Bearer $TOKEN" \
  "$BASE_URL/registrations?templateId=$TEMPLATE_ID&unknownField=abc")"
if [[ "$INVALID_STATUS" != "400" ]]; then
  echo "ERROR: invalid dynamic filter did not return 400 (got $INVALID_STATUS)"
  cat /tmp/reg_invalid_filter.json | jq .
  exit 1
fi
echo "PASS: Invalid dynamic filter rejected with 400"

# Check 2: templateId=all pagination total parity with no-template query
ALL_JSON="$(api GET "$BASE_URL/registrations?templateId=all&page=1&limit=5" "$TOKEN")"
NONE_JSON="$(api GET "$BASE_URL/registrations?page=1&limit=5" "$TOKEN")"
ALL_TOTAL="$(echo "$ALL_JSON" | jq -r '.pagination.total // -1')"
NONE_TOTAL="$(echo "$NONE_JSON" | jq -r '.pagination.total // -2')"
if [[ "$ALL_TOTAL" != "$NONE_TOTAL" ]]; then
  echo "ERROR: pagination mismatch for templateId=all (all=$ALL_TOTAL none=$NONE_TOTAL)"
  exit 1
fi
echo "PASS: templateId=all pagination total matches unfiltered total"

# Delete created row
DEL_JSON="$(api DELETE "$BASE_URL/registrations/$REG_ID" "$TOKEN")"
DEL_SUCCESS="$(echo "$DEL_JSON" | jq -r '.success // false')"
if [[ "$DEL_SUCCESS" != "true" ]]; then
  echo "ERROR: failed to delete registration id=$REG_ID"
  echo "$DEL_JSON" | jq .
  exit 1
fi
echo "PASS: Deleted registration id=$REG_ID"

# Check 3: delete activity log captures resource name (not Unknown)
ACT_JSON="$(api GET "$BASE_URL/activity?page=1&limit=30&action=DELETE_REGISTRATION" "$TOKEN")"
LOG_NAME="$(echo "$ACT_JSON" | jq -r --arg rid "$REG_ID" '.data[] | select((.resource_id|tostring)==$rid) | .resource_name' | head -n1)"
if [[ -z "$LOG_NAME" ]]; then
  echo "ERROR: could not find delete activity log for registration id=$REG_ID"
  exit 1
fi
if [[ "$LOG_NAME" == "Unknown" ]]; then
  echo "ERROR: delete activity log has resource_name=Unknown"
  exit 1
fi
echo "PASS: Delete activity captured resource name: $LOG_NAME"

echo ""
echo "All regression checks passed."
