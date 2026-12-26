#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_EVENT_NAME:-}" == "push" && "${GITHUB_REF:-}" == "refs/heads/main" &&
   "${GITHUB_REPOSITORY:-}" == "OsmanJimenez/FusaTour_2.0" ]] || {
  echo "Only the explicit main marker push may publish FusaTour debug previews" >&2
  exit 1
}
[[ "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ && "${CI_APK_SHA256:-}" =~ ^[0-9a-f]{64}$ ]]
[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]
[[ "${CI_ANDROID_RUNTIME_STATUS:-}" == "passed" || "${CI_ANDROID_RUNTIME_STATUS:-}" == "unavailable" ]]
[[ "$(gh api "repos/$GITHUB_REPOSITORY" --jq '.private')" == "false" ]]
export GH_PROMPT_DISABLED=1 GH_NO_UPDATE_NOTIFIER=1

plan=$(node scripts/android-debug-release.mjs plan)
tag=$(jq -er '.tag' <<< "$plan")
asset=$(jq -er '.asset' <<< "$plan")
version=$(jq -er '.versionName' <<< "$plan")
preview=$(jq -er '.preview' <<< "$plan")
dir="$RUNNER_TEMP/fusatour-release-assets"
metadata="$RUNNER_TEMP/fusatour-releases.json"
refs="$RUNNER_TEMP/fusatour-release-refs.txt"

# Revalidate the exact build-job artifact with the official Android tools.
node scripts/android-debug-release.mjs prepare \
  "$RUNNER_TEMP/fusatour-apk/app-debug.apk" "$dir" "$CI_APK_SHA256" "$GITHUB_SHA"

fetch_releases() {
  gh api --paginate "repos/$GITHUB_REPOSITORY/releases?per_page=100" | jq -s . > "$metadata"
}

# Fail closed on an existing tag OR draft/release. Network/auth errors also fail.
# GitHub API POST below is atomic, so a racing tag creation cannot be overwritten.
git ls-remote --refs --tags origin "refs/tags/$tag" > "$refs"
fetch_releases
node scripts/android-debug-release.mjs require-unused "$refs" "$metadata"
gh api --method POST "repos/$GITHUB_REPOSITORY/git/refs" \
  -f "ref=refs/tags/$tag" -f "sha=$GITHUB_SHA" > "$RUNNER_TEMP/fusatour-tag.json"
[[ "$(jq -er '.object.sha' "$RUNNER_TEMP/fusatour-tag.json")" == "$GITHUB_SHA" ]]

# Keep the release private as a draft until both uploaded assets match the
# verified local files and the tag still points to the exact build.
gh release create "$tag" "$dir/$asset" "$dir/SHA256.txt" \
  --repo "$GITHUB_REPOSITORY" --verify-tag --target "$GITHUB_SHA" \
  --draft --prerelease --latest=false \
  --title "FusaTour $version · APK debug de prueba $preview" \
  --notes-file "$dir/release-notes.md"

verified=false
for attempt in {1..10}; do
  fetch_releases
  if node scripts/android-debug-release.mjs verify-draft "$metadata" "$dir" "$CI_APK_SHA256"; then
    verified=true
    break
  fi
  sleep 3
done
[[ "$verified" == true ]]
[[ "$(gh api "repos/$GITHUB_REPOSITORY/git/ref/tags/$tag" --jq '.object.sha')" == "$GITHUB_SHA" ]]

gh release edit "$tag" --repo "$GITHUB_REPOSITORY" --draft=false --prerelease --latest=false
published=false
for attempt in {1..10}; do
  fetch_releases
  if node scripts/android-debug-release.mjs verify-public "$metadata" "$dir" "$CI_APK_SHA256"; then
    published=true
    break
  fi
  sleep 3
done
[[ "$published" == true ]]
[[ "$(gh api "repos/$GITHUB_REPOSITORY/git/ref/tags/$tag" --jq '.object.sha')" == "$GITHUB_SHA" ]]
echo "Public debug prerelease verified: https://github.com/$GITHUB_REPOSITORY/releases/tag/$tag"
