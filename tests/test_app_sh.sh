#!/usr/bin/env bash
# app.sh test suite: the dashboard bundle step.
#
# --build regenerates the bundles (internal/web/static/app.js and menubar.js)
# first. When that fails (for example offline with an empty module cache) the
# build falls back to the committed bundles with a warning; an explicit
# --generate still fails.
#
# A fake `go` on PATH stands in for the toolchain, so nothing is compiled or
# downloaded. Usage: bash tests/test_app_sh.sh
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_SH="${SCRIPT_DIR}/../app.sh"
PASS=0
FAIL=0

pass() { PASS=$((PASS + 1)); echo "  ok   $1"; }
fail() { FAIL=$((FAIL + 1)); echo "  FAIL $1"; }

BUNDLE='// committed bundle'
MENUBAR_BUNDLE='// committed menubar bundle'

# setup makes a throwaway project with app.sh, VERSION, the committed bundles and
# a fake go. FAKE_GO_GENERATE decides what `go generate` does: ok, fail, or
# partial (truncates both bundles, then fails).
setup() {
    WORK=$(mktemp -d)
    mkdir -p "$WORK/internal/web/static" "$WORK/bin"
    cp "$APP_SH" "$WORK/app.sh"
    echo "0.0.0-test" > "$WORK/VERSION"
    printf '%s\n' "$BUNDLE" > "$WORK/internal/web/static/app.js"
    printf '%s\n' "$MENUBAR_BUNDLE" > "$WORK/internal/web/static/menubar.js"
    cat > "$WORK/bin/go" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  generate)
    case "${FAKE_GO_GENERATE:-ok}" in
      ok) printf '// regenerated\n' > internal/web/static/app.js
          printf '// regenerated menubar\n' > internal/web/static/menubar.js; exit 0 ;;
      partial) printf '// half' > internal/web/static/app.js
               printf '// half' > internal/web/static/menubar.js
               echo "go: downloading github.com/evanw/esbuild: dial tcp: no such host" >&2; exit 1 ;;
      *) echo "go: downloading github.com/evanw/esbuild: dial tcp: no such host" >&2; exit 1 ;;
    esac ;;
  build)
    out=""
    while [ $# -gt 0 ]; do
      if [ "$1" = "-o" ]; then out=$2; fi
      shift
    done
    printf 'binary' > "$out"; exit 0 ;;
esac
exit 0
EOF
    chmod +x "$WORK/bin/go"
    # codesign is a no-op here, so a host without it behaves the same.
    printf '#!/bin/sh\nexit 0\n' > "$WORK/bin/codesign"
    chmod +x "$WORK/bin/codesign"
    mkdir -p "$WORK/internal/web/frontend"
    printf '// source\n' > "$WORK/internal/web/frontend/main.js"
    git -C "$WORK" init -q
    git -C "$WORK" add app.sh VERSION internal/web
    git -C "$WORK" -c user.name=Test -c user.email=test@example.invalid commit -qm fixture
}

teardown() { rm -rf "$WORK"; }

# bundles_are prints nothing and succeeds when app.js and menubar.js hold the
# given contents.
bundles_are() {
    [ "$(cat "$WORK/internal/web/static/app.js")" = "$1" ] &&
        [ "$(cat "$WORK/internal/web/static/menubar.js")" = "$2" ]
}

run_app() {
    (cd "$WORK" && PATH="$WORK/bin:$PATH" bash ./app.sh "$@") >"$WORK/out.log" 2>&1
}

echo "app.sh bundle step"

# --build with a working generator uses the fresh bundle.
setup
if FAKE_GO_GENERATE=ok run_app --build && bundles_are "// regenerated" "// regenerated menubar" && [ -f "$WORK/onwatch" ]; then
    pass "--build regenerates both bundles"
else
    fail "--build regenerates both bundles"; cat "$WORK/out.log"
fi
teardown

# --build with a failing generator falls back to the committed bundle.
setup
if FAKE_GO_GENERATE=fail run_app --build; then
    if [ -f "$WORK/onwatch" ] && bundles_are "$BUNDLE" "$MENUBAR_BUNDLE" &&
       grep -q "committed internal/web/static/app.js and menubar.js" "$WORK/out.log"; then
        pass "--build falls back to the committed bundles with a warning"
    else
        fail "--build fallback: no binary or no warning"; cat "$WORK/out.log"
    fi
else
    fail "--build failed when go generate failed"; cat "$WORK/out.log"
fi
teardown

# A generator that dies halfway leaves the committed bundles intact.
setup
if FAKE_GO_GENERATE=partial run_app --build && bundles_are "$BUNDLE" "$MENUBAR_BUNDLE"; then
    pass "half-written bundles are restored before the build"
else
    fail "half-written bundles are restored before the build"; cat "$WORK/out.log"
    echo "    app.js now: $(cat "$WORK/internal/web/static/app.js")"
    echo "    menubar.js now: $(cat "$WORK/internal/web/static/menubar.js")"
fi
teardown

# An explicit --generate still fails, so a broken frontend is not hidden.
setup
if FAKE_GO_GENERATE=fail run_app --generate; then
    fail "--generate succeeded although go generate failed"; cat "$WORK/out.log"
else
    pass "--generate fails when go generate fails"
fi
teardown

# Never hide tracked, staged, deleted, or untracked frontend changes.
for change in modified staged deleted untracked no_git; do
    setup
    case "$change" in
        modified) printf '// changed\n' >> "$WORK/internal/web/frontend/main.js" ;;
        staged) printf '// staged\n' >> "$WORK/internal/web/frontend/main.js"
                git -C "$WORK" add internal/web/frontend/main.js ;;
        deleted) rm "$WORK/internal/web/frontend/main.js" ;;
        untracked) printf '// new\n' > "$WORK/internal/web/frontend/new.js" ;;
        no_git) rm -rf "$WORK/.git" ;;
    esac
    if FAKE_GO_GENERATE=partial run_app --build; then
        fail "--build accepted $change frontend changes"
    elif bundles_are "$BUNDLE" "$MENUBAR_BUNDLE" && [ ! -f "$WORK/onwatch" ] &&
         grep -q "frontend sources differ from HEAD, or not a git checkout" "$WORK/out.log"; then
        pass "--build rejects $change frontend changes and restores both bundles"
    else
        fail "--build failed unsafely with $change frontend changes"
    fi
    teardown
done

echo ""
echo "passed: $PASS  failed: $FAIL"
[ "$FAIL" -eq 0 ]
