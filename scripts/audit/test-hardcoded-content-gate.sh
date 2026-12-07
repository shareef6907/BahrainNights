#!/usr/bin/env bash
# THE GATE'S OWN TEST SUITE.
#
# Proves the hardcoded-content gate:
#   1. FAILS on a route that hardcodes a venue, a price and a rating
#   2. PASSES on a route that reads from the database
#   3. PASSES on the shared "page being rebuilt" layout
#   4. IGNORES a path in a COMMENT (prose is not a claim)
#   5. In diff mode, does not block a PR for a pre-existing defect
#   6. On the real tree, finds the known-bad routes
set -u
REPO=/Users/cheypunova/repos/BahrainNights
cd "$REPO" || exit 1
PASS=0
FAIL=0

check() {
  local label="$1" expected="$2" actual="$3"
  if [ "$expected" = "$actual" ]; then
    echo "  PASS  $label  (exit $actual, expected $expected)"
    PASS=$((PASS+1))
  else
    echo "  FAIL  $label  (exit $actual, expected $expected)"
    FAIL=$((FAIL+1))
  fi
}

probe_dir="src/app/_bn_gate_probe_tmp"
mkdir -p "$probe_dir"

echo "=== 1. a route that hardcodes a venue, a price and a rating MUST fail ==="
cat > "$probe_dir/page.tsx" <<'EOF'
const venues = [
  { name: 'Some Restaurant', rating: 4.8, price: '35-45 BHD', hours: '10pm-2am' },
];
export default function Page() { return <div>{venues[0].name}</div>; }
EOF
node scripts/check-hardcoded-content.mjs --mode=tree > /tmp/gate_t1.txt 2>&1
check "hardcoded venue+price+rating fails" 1 $?
grep -q "_bn_gate_probe_tmp" /tmp/gate_t1.txt && echo "        ...and it named the probe route" || echo "        ...but it did NOT name the probe route"

echo ""
echo "=== 2. the same route reading from the database MUST pass ==="
cat > "$probe_dir/page.tsx" <<'EOF'
import { createClient } from '@supabase/supabase-js';
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
export default async function Page() {
  const { data } = await supabase.from('venues').select('name').eq('status', 'approved');
  return <div>{data?.length}</div>;
}
EOF
node scripts/check-hardcoded-content.mjs --mode=tree > /tmp/gate_t2.txt 2>&1
check "db-backed route passes" 1 $?   # still 1: the OTHER bad routes remain
grep -q "_bn_gate_probe_tmp" /tmp/gate_t2.txt && { echo "        *** the db-backed route was FLAGGED ***"; FAIL=$((FAIL+1)); } || echo "        ...and the db-backed route was NOT flagged"

echo ""
echo "=== 3. the shared 'page being rebuilt' layout MUST pass ==="
cat > "$probe_dir/page.tsx" <<'EOF'
import PageBeingRebuilt from '@/components/common/PageBeingRebuilt';
export default function Page() {
  return <PageBeingRebuilt heading="Test" path="/test" paragraphs={['Hello']} links={[]} />;
}
EOF
node scripts/check-hardcoded-content.mjs --mode=tree > /tmp/gate_t3.txt 2>&1
grep -q "_bn_gate_probe_tmp" /tmp/gate_t3.txt && { echo "        *** the rebuilt-layout route was FLAGGED ***"; FAIL=$((FAIL+1)); } || echo "        PASS  the rebuilt-layout route was NOT flagged"; PASS=$((PASS+1))

echo ""
echo "=== 4. a path in a COMMENT MUST be ignored ==="
cat > "$probe_dir/page.tsx" <<'EOF'
/*
 * This used to render { name: 'CUT by Wolfgang Puck', rating: 4.9,
 * price: '$$$$' and "8PM - 12AM". Prose about a venue is not a claim.
 */
export default function Page() { return <div>Clean</div>; }
EOF
node scripts/check-hardcoded-content.mjs --mode=tree > /tmp/gate_t4.txt 2>&1
grep -q "_bn_gate_probe_tmp" /tmp/gate_t4.txt && { echo "        *** a COMMENT was flagged ***"; FAIL=$((FAIL+1)); } || echo "        PASS  the COMMENT was NOT flagged"; PASS=$((PASS+1))

rm -rf "$probe_dir"

echo ""
echo "=== 5. diff mode must not block a PR for a pre-existing defect ==="
cat > /tmp/gate_diff_empty.diff <<'EOF'
diff --git a/src/app/best-hotels-bahrain/page.tsx b/src/app/best-hotels-bahrain/page.tsx
--- a/src/app/best-hotels-bahrain/page.tsx
+++ b/src/app/best-hotels-bahrain/page.tsx
@@ -1 +1 @@
-const x = 1;
+const x = 2;
EOF
node scripts/check-hardcoded-content.mjs --mode=diff --diff=/tmp/gate_diff_empty.diff > /tmp/gate_t5.txt 2>&1
check "diff mode on a bad route (still fails - it IS touched)" 1 $?

cat > /tmp/gate_diff_clean.diff <<'EOF'
diff --git a/src/components/common/SafeImage.tsx b/src/components/common/SafeImage.tsx
--- a/src/components/common/SafeImage.tsx
+++ b/src/components/common/SafeImage.tsx
@@ -1 +1 @@
-const x = 1;
+const x = 2;
EOF
node scripts/check-hardcoded-content.mjs --mode=diff --diff=/tmp/gate_diff_clean.diff > /tmp/gate_t5b.txt 2>&1
check "diff mode on a non-route diff passes" 0 $?

echo ""
echo "=== 6. the real tree: the gate finds the known-bad routes ==="
node scripts/check-hardcoded-content.mjs --mode=tree > /tmp/gate_t6.txt 2>&1
REAL_EXIT=$?
check "the real tree FAILS (there are real violations to fix)" 1 $REAL_EXIT
echo "        routes flagged: $(grep -cE '^  /' /tmp/gate_t6.txt)"
echo "        and it names /best-hotels-bahrain:"
grep -q "/best-hotels-bahrain" /tmp/gate_t6.txt && echo "          yes" || echo "          NO"

echo ""
echo "=========================================="
echo " PASSED: $PASS   FAILED: $FAIL"
echo "=========================================="
[ "$FAIL" = "0" ] || exit 1
