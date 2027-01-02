#!/usr/bin/env bash
# Prints the image tags for a release, separated by commas.
#
# usage: image-tags.sh <release tag> <commit> <pre-release: true|false>
#
# Reads the tags of every published full release on standard input, one per line.
#
# A release always gets its own version and its commit hash. It also gets vX.Y
# if it is the highest release of X.Y, and vX if it is the highest of X. So a
# fix for an old minor version never moves vX backwards, and a pre-release never
# moves either of them.
set -euo pipefail

tag=$1 commit=$2 prerelease=$3

number='(0|[1-9][0-9]*)'
identifier='(0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)'
stable="^v$number\.$number\.$number\$"

if [[ ! $tag =~ ^v$number\.$number\.$number(-$identifier(\.$identifier)*)?$ ]]; then
  # Build metadata is refused too, because image tags cannot contain a plus.
  echo "Release tag '$tag' is not a semantic version such as v1.2.3 or v1.2.3-rc.1" >&2
  exit 1
fi
major=v${BASH_REMATCH[1]}
minor=$major.${BASH_REMATCH[2]}
releases=$(grep -E "$stable" || true)

# highest <prefix>: whether no release that starts with the prefix is higher.
highest() {
  local top
  top=$(printf '%s\n' "$releases" "$tag" | awk -v p="$1." 'index($0, p) == 1' | sort -V | tail -n 1)
  [[ $top == "$tag" ]]
}

tags=$tag,$commit
if [[ $prerelease == false && $tag =~ $stable ]]; then
  if highest "$minor"; then tags+=,$minor; fi
  if highest "$major"; then tags+=,$major; fi
fi
echo "$tags"
