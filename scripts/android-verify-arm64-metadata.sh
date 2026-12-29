#!/usr/bin/env bash
# Verify the actual ARM64 APK, not its filename or the Gradle declaration alone.
set -euo pipefail
apk=${1:?APK path required}
mode=${2:?debug or unsigned-release required}
report=${3:?report path required}
[[ "$mode" == debug || "$mode" == unsigned-release ]]
[[ -s "$apk" ]]
sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:?Android SDK path required}}
mapfile -t tool_dirs < <(find "$sdk/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V)
tools=''
for ((i=${#tool_dirs[@]}-1; i>=0; i--)); do
  if [[ -x "${tool_dirs[i]}/aapt" && -x "${tool_dirs[i]}/apksigner" ]]; then
    tools=${tool_dirs[i]}
    break
  fi
done
[[ -n "$tools" ]]
badging=$("$tools/aapt" dump badging "$apk")
package_line=$(grep '^package: ' <<< "$badging")
# Use precise field names; versionName and package must not be inferred from filenames.
package=$(sed -n "s/^package: name='\([^']*\)'.*/\1/p" <<< "$package_line")
code=$(sed -n "s/.*versionCode='\([^']*\)'.*/\1/p" <<< "$package_line")
name=$(sed -n "s/.*versionName='\([^']*\)'.*/\1/p" <<< "$package_line")
abi=$(grep '^native-code:' <<< "$badging" | sed -E 's/[[:space:]]+$//')
declared_code=$(sed -nE 's/^[[:space:]]*versionCode ([0-9]+)[[:space:]]*$/\1/p' android/app/build.gradle)
declared_name=$(sed -nE 's/^[[:space:]]*versionName "([^"]+)"[[:space:]]*$/\1/p' android/app/build.gradle)
printf 'Actual APK metadata: package=%s versionCode=%s versionName=%s %s\n' "$package" "$code" "$name" "$abi"
fail() { printf 'ARM64 APK verification failed: %s\n' "$*" >&2; exit 1; }
[[ "$package" == rd.sheepskin.sandboxmusic ]] || fail "unexpected package: $package"
[[ "$code" =~ ^[0-9]+$ && "$code" == "$declared_code" && "$code" -gt 533 ]] || fail "versionCode $code does not match declared code $declared_code above 533"
[[ -n "$name" && "$name" == "$declared_name" ]] || fail "versionName $name does not match declared name $declared_name"
[[ "$abi" == "native-code: 'arm64-v8a'" ]] || fail "unexpected native ABI: $abi"
# Debug APKs must verify; the unsigned F-Droid parity build is not an installable signed release.
set +e
cert_output=$("$tools/apksigner" verify --print-certs "$apk" 2>&1)
cert_rc=$?
set -e
printf 'apksigner exit code: %s\napksigner output:\n%s\n' "$cert_rc" "$cert_output"
# apksigner prints either legacy numbered signers or scheme-labelled signers.
# Collect every digest line so unknown/malformed labels cannot be silently skipped.
fingerprints=$(grep -F 'certificate SHA-256 digest:' <<< "$cert_output" || true)
fingerprint_pattern='^(Signer #[1-9][0-9]* |V[123] Signer: )certificate SHA-256 digest: [[:xdigit:]]{64}$'
if [[ "$mode" == debug ]]; then
  [[ "$cert_rc" -eq 0 ]] || fail "debug APK signature verification returned $cert_rc"
  [[ -n "$fingerprints" ]] || fail "verified debug APK has no SHA-256 certificate digest line"
  while IFS= read -r fingerprint; do
    [[ "$fingerprint" =~ $fingerprint_pattern ]] || fail "malformed or unsupported SHA-256 certificate digest line: $fingerprint"
  done <<< "$fingerprints"
  signing_result=verified_debug_certificate
else
  [[ "$cert_rc" -ne 0 ]] || fail "unsigned parity APK unexpectedly verified a signature"
  [[ -z "$fingerprints" ]] || fail "unsigned parity APK unexpectedly reported a certificate digest"
  signing_result=not_verified_expected_unsigned_parity
  fingerprints='No verified signing certificate (unsigned parity output is not installable)'
fi
# Measure the actual staged APK in bytes, not the compressed Actions archive size.
apk_bytes=$(wc -c < "$apk" | tr -d '[:space:]')
[[ "$apk_bytes" =~ ^[1-9][0-9]*$ ]] || fail "invalid APK byte count: $apk_bytes"
mkdir -p "$(dirname "$report")"
{
  printf 'APK=%s\npackage=%s\nversionCode=%s\nversionName=%s\nABI=arm64-v8a\n' "$apk" "$package" "$code" "$name"
  printf 'APK_BYTES=%s\n' "$apk_bytes"
  printf 'SHA256=%s\nsigning=%s\napksigner_exit_code=%s\n%s\n' "$(sha256sum "$apk" | cut -d' ' -f1)" "$signing_result" "$cert_rc" "$fingerprints"
  printf 'apksigner output:\n%s\n' "$cert_output"
} | tee "$report"
