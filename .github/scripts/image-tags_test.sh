#!/usr/bin/env bash
# Tests image-tags.sh. `task check` runs this.
set -euo pipefail
cd "$(dirname "$0")"

failed=0

# expect <wanted> <release tag> <pre-release> [other releases…]
expect() {
  local wanted=$1 tag=$2 prerelease=$3 got
  shift 3
  got=$(printf '%s\n' "$@" | ./image-tags.sh "$tag" abc123 "$prerelease" 2>/dev/null) || got=invalid
  if [[ $got != "$wanted" ]]; then
    echo "$tag (pre-release: $prerelease) after '$*': got $got, want $wanted" >&2
    failed=1
  fi
}

# The newest release moves everything, whether or not it is listed already.
expect v1.2.3,abc123,v1.2,v1 v1.2.3 false
expect v1.2.3,abc123,v1.2,v1 v1.2.3 false v1.2.2 v1.2.3 v1.1.9 v0.9.0
expect v1.10.0,abc123,v1.10,v1 v1.10.0 false v1.9.0 v1.2.0
expect v2.0.0,abc123,v2.0,v2 v2.0.0 false v1.2.3
# Similar numbers are different versions.
expect v1.2.0,abc123,v1.2,v1 v1.2.0 false v10.0.0 v11.2.5

# A backport moves only what it is the highest of.
expect v1.1.5,abc123,v1.1 v1.1.5 false v1.1.4 v1.2.3
expect v1.9.5,abc123,v1.9 v1.9.5 false v1.10.0
expect v1.4.1,abc123,v1.4,v1 v1.4.1 false v1.4.0 v2.0.0
expect v1.2.2,abc123 v1.2.2 false v1.2.3

# A pre-release moves nothing, and does not hold back a full release.
expect v1.3.0-rc.1,abc123 v1.3.0-rc.1 true v1.2.3
expect v1.3.0-rc.1,abc123 v1.3.0-rc.1 false v1.2.3
expect v1.3.0,abc123 v1.3.0 true v1.2.3
expect v1.2.4,abc123,v1.2,v1 v1.2.4 false v1.2.3 v1.3.0-rc.1

for tag in 1.2.3 v1.2 v1 v1.2.3.4 v01.2.3 v1.2.3-01 v1.2.3- v1.2.3+build 'v1.2.3,latest' $'v1.2.3\nv1' latest ''; do
  expect invalid "$tag" false
done

exit "$failed"
