#!/usr/bin/env bash
# Compile the ordinary CLI output with the dependencies of the Hono workspace.
set -euo pipefail
cd "$(dirname "$0")/../../.."
dir=tests/conformance/.generated/fapi2
mkdir -p "$dir"
flags=()
case "${1:-sp}" in
  sp|cc) ;;
  jar) flags=(--enable request-object) ;;
  jarm) flags=(--enable jarm) ;;
  both) flags=(--enable request-object,jarm) ;;
  *) exit 1 ;;
esac
src="$(mktemp -d "$dir.XXXXXXXX")"
trap 'node -e "require(\"node:fs\").rmSync(process.argv[1], { recursive: true, force: true })" "$src"' EXIT
node packages/cli/dist/index.js generate hono --fapi2 --scope accounts "${flags[@]}" --output "$src"
ln -s "$PWD/apps/hono/node_modules" "$src/node_modules"
echo '{"type":"module"}' > "$src/package.json"
echo '{"compilerOptions":{"target":"ES2022","module":"NodeNext","jsx":"react-jsx","jsxImportSource":"hono/jsx","skipLibCheck":true,"strict":true}}' > "$src/tsconfig.json"
apps/hono/node_modules/.bin/tsc -p "$src" --outDir "$src/out"
# Replace the entire output so disabled features cannot survive a second run.
if [[ -d "$dir/provider" ]]; then mv "$dir/provider" "$src/previous"; fi
mv "$src/out" "$dir/provider"
echo '{"type":"module"}' > "$dir/provider/package.json"
