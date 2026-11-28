import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Phase 0 & Phase 5 Security Rules Verification Suite (Dirty Dozen + Eight Pillars)
 * Verifies static security invariants and schema synchronization between
 * firebase-blueprint.json and firestore.rules / DRAFT_firestore.rules.
 */
const ROOT = process.cwd();
const blueprint = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase-blueprint.json'), 'utf-8'));
const rulesPath = fs.existsSync(path.join(ROOT, 'firestore.rules'))
  ? path.join(ROOT, 'firestore.rules')
  : path.join(ROOT, 'DRAFT_firestore.rules');
const rulesText = fs.readFileSync(rulesPath, 'utf-8');

test('Global safety net default-deny catch-all exists at the top of rules', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2';/);
  assert.match(rulesText, /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;/);
});

test('Every collection in firebase-blueprint.json has an explicit match block', () => {
  assert.ok(blueprint.firestore['/users/{userId}']);
  assert.ok(blueprint.firestore['/users/{userId}/quizzes/{quizId}']);
  assert.ok(blueprint.firestore['/sharedQuizzes/{fingerprintId}']);
  assert.ok(blueprint.firestore['/admins/{adminId}']);

  assert.match(rulesText, /match\s+\/users\/\{userId\}/);
  assert.match(rulesText, /match\s+\/quizzes\/\{quizId\}/);
  assert.match(rulesText, /match\s+\/sharedQuizzes\/\{fingerprintId\}/);
  assert.match(rulesText, /match\s+\/admins\/\{adminId\}/);
});

test('Dirty Dozen #1, #2, #12: Strict schema keys, identity checks, and non-writable admins', () => {
  assert.match(rulesText, /isValidUserProfile\(incoming\(\),\s*userId\)/);
  assert.match(rulesText, /isValidUserQuiz\(incoming\(\),\s*userId,\s*quizId\)/);
  assert.match(rulesText, /isValidSharedQuiz\(incoming\(\),\s*fingerprintId\)/);
  assert.match(rulesText, /match\s+\/admins\/\{adminId\}[\s\S]*?allow\s+create,\s*update,\s*delete:\s*if\s+false;/);
});

test('Dirty Dozen #3 & #4: Temporal integrity (request.time) and immutable ownership/timestamps', () => {
  assert.match(rulesText, /incoming\(\)\.createdAt\s*==\s*request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  assert.match(rulesText, /incoming\(\)\.createdAt\s*==\s*existing\(\)\.createdAt/);
  assert.match(rulesText, /incoming\(\)\.ownerId\s*==\s*existing\(\)\.ownerId/);
  assert.match(rulesText, /incoming\(\)\.authorId\s*==\s*existing\(\)\.authorId/);
  assert.match(rulesText, /incoming\(\)\.contentFingerprint\s*==\s*existing\(\)\.contentFingerprint/);
});

test('Dirty Dozen #5, #6, #7: Master Gate exists(), isValidId(), and verified email enforcement', () => {
  assert.match(rulesText, /exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\)/);
  assert.match(rulesText, /function\s+isValidId\(id\)[\s\S]*?id\.size\(\)\s*<=\s*128[\s\S]*?\^\[a-zA-Z0-9_\\\\-\]\+\$/);
  assert.match(rulesText, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rulesText, /ashishkumar29032011@gmail\.com/);
});

test('Dirty Dozen #8, #9, #10, #11: PII isolation, action-based updates, array & string bounds', () => {
  // No blanket reads on users or sharedQuizzes list without resource.data checks
  assert.match(rulesText, /match\s+\/users\/\{userId\}[\s\S]*?allow\s+list:\s*if\s+false;/);
  assert.match(rulesText, /allow\s+list:\s*if\s+isSignedIn\(\)\s*&&\s*isOwner\(userId\)\s*&&\s*resource\.data\.ownerId\s*==\s*request\.auth\.uid;/);
  assert.match(rulesText, /allow\s+list:\s*if\s+isSignedIn\(\)\s*&&\s*resource\.data\.visibility\s*==\s*'public';/);
  // Action-based affectedKeys().hasOnly()
  assert.match(rulesText, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(/);
  // Bounded arrays with first-element map type check
  assert.match(rulesText, /data\.questions\.size\(\)\s*<=\s*220/);
  assert.match(rulesText, /data\.questions\[0\]\s+is\s+map/);
  assert.match(rulesText, /data\.attemptHistory\.size\(\)\s*<=\s*50/);
});
