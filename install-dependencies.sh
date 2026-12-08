#!/usr/bin/env bash
# Downloads and installs everything Campus Event Finder needs (macOS / Linux).
#
# Reads dependencies.yml, then:
#   1. checks Node.js and npm meet the minimum versions
#   2. downloads the exact package versions from the lockfiles (npm ci)
#   3. confirms every package listed in dependencies.yml is installed
#
# Usage:  ./install-dependencies.sh      (or: bash install-dependencies.sh)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MANIFEST="$ROOT/dependencies.yml"

step() { printf '\n\033[36m==> %s\033[0m\n' "$1"; }
ok()   { printf '  \033[32m[ok]\033[0m %s\n' "$1"; }
bad()  { printf '  \033[31m[!!]\033[0m %s\n' "$1"; }

[ -f "$MANIFEST" ] || { bad "dependencies.yml not found in $ROOT"; exit 1; }

# ---------------------------------------------------------------- read the manifest
minimum() {  # minimum version for "node" or "npm"
  awk -v tool="$1" '
    $0 ~ "^  " tool ":[[:space:]]*$" { inside = 1; next }
    inside && /^    minimum:/ { gsub(/[^0-9.]/, "", $2); print $2; exit }
    inside && /^ {0,2}[^ ]/ { inside = 0 }
  ' "$MANIFEST"
}
# "folder name" pairs for every package under "packages:"
PACKAGES="$(awk '
  /^packages:/ { inside = 1; next }
  inside && /^[^ ]/ { inside = 0 }
  inside && /^  [a-z]+:/ { folder = $1; sub(":", "", folder); next }
  inside && /^[[:space:]]+- name:/ { name = $0; sub(/.*name:[[:space:]]*/, "", name); gsub(/"/, "", name); print folder, name }
' "$MANIFEST")"
FOLDERS="$(printf '%s\n' "$PACKAGES" | awk '{print $1}' | uniq)"

NODE_MIN="$(minimum node)"
NPM_MIN="$(minimum npm)"
echo "Campus Event Finder - installing dependencies"
echo "Requires Node.js $NODE_MIN+, npm $NPM_MIN+; $(printf '%s\n' "$PACKAGES" | wc -l | tr -d ' ') packages in: $(echo $FOLDERS)"

# version_ge A B  -> true if A >= B
version_ge() { [ "$(printf '%s\n%s\n' "$2" "$1" | sort -V | head -n1)" = "$2" ]; }

# ---------------------------------------------------------------- 1. Node.js + npm
step "Checking Node.js and npm"
if ! command -v node >/dev/null 2>&1; then
  bad "Node.js is not installed."
  echo "  Install Node.js LTS ($NODE_MIN or newer), then run this script again:"
  echo "    macOS:  brew install node        (or download from https://nodejs.org)"
  echo "    Linux:  https://nodejs.org/en/download  (or use nvm: nvm install --lts)"
  exit 1
fi
NODE_V="$(node -v | tr -d 'v')"
if ! version_ge "$NODE_V" "$NODE_MIN"; then
  bad "Node.js $NODE_V is too old (need $NODE_MIN+). Install the LTS from https://nodejs.org (or: nvm install --lts)."
  exit 1
fi
ok "Node.js $NODE_V"

NPM_V="$(npm -v)"
if ! version_ge "$NPM_V" "$NPM_MIN"; then
  bad "npm $NPM_V is too old (need $NPM_MIN+). Reinstall Node.js LTS, which includes npm."
  exit 1
fi
ok "npm $NPM_V"

# ---------------------------------------------------------------- 2. download packages
for f in $FOLDERS; do
  step "Downloading $f packages"
  if [ -f "$ROOT/$f/package-lock.json" ]; then
    (cd "$ROOT/$f" && npm ci --no-audit --no-fund)       # exact versions from the lockfile
  else
    (cd "$ROOT/$f" && npm install --no-audit --no-fund)
  fi
done

# ---------------------------------------------------------------- 3. verify
step "Checking every package from dependencies.yml"
missing=0
while read -r folder name; do
  pj="$ROOT/$folder/node_modules/$name/package.json"
  if [ -f "$pj" ]; then
    ok "$folder: $name $(node -p "require(process.argv[1]).version" "$pj")"
  else
    bad "$folder: $name is missing"; missing=$((missing + 1))
  fi
done <<< "$PACKAGES"
[ "$missing" -eq 0 ] || { bad "$missing package(s) missing. Run the script again."; exit 1; }

printf '\n\033[32mAll dependencies are installed.\033[0m\n'
echo "Start the app:   npm start      then open http://localhost:4000"
echo "Run the tests:   npm test"
