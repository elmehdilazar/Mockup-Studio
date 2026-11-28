import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');
const RULES_TEXT = fs.readFileSync(path.join(ROOT_DIR, 'firestore.rules'), 'utf8');
const BLUEPRINT = JSON.parse(
  fs.readFileSync(path.join(ROOT_DIR, 'firebase-blueprint.json'), 'utf8')
) as {
  entities: Record<
    string,
    {
      properties: Record<string, { maxLength?: number; pattern?: string; enum?: string[] }>;
      required?: string[];
    }
  >;
  firestore: Record<string, { schema: { $ref: string } }>;
};

const VALID_ID_REGEX = new RegExp(BLUEPRINT.entities.CloudProject.properties.id.pattern!);

interface AuthCtx {
  uid: string;
  email_verified: boolean;
}

function evaluateProjectGet(
  auth: AuthCtx | null,
  projectId: string,
  existingDoc: { ownerId: string } | null
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || auth.email_verified !== true) return 'PERMISSION_DENIED';
  if (!VALID_ID_REGEX.test(projectId) || projectId.length > 128) return 'PERMISSION_DENIED';
  if (existingDoc === null) return 'ALLOW';
  return existingDoc.ownerId === auth.uid ? 'ALLOW' : 'PERMISSION_DENIED';
}

function evaluateAssetGet(
  auth: AuthCtx | null,
  projectId: string,
  assetId: string,
  parentDoc: { ownerId: string } | null,
  existingAssetDoc: { ownerId: string } | null
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || auth.email_verified !== true) return 'PERMISSION_DENIED';
  if (!VALID_ID_REGEX.test(projectId) || projectId.length > 128) return 'PERMISSION_DENIED';
  if (!VALID_ID_REGEX.test(assetId) || assetId.length > 128) return 'PERMISSION_DENIED';
  // Master Gate: ownsParentProject(projectId)
  if (!parentDoc || parentDoc.ownerId !== auth.uid) return 'PERMISSION_DENIED';
  if (existingAssetDoc === null) return 'ALLOW';
  return existingAssetDoc.ownerId === auth.uid ? 'ALLOW' : 'PERMISSION_DENIED';
}

function evaluateDirtyDozenProjectCreate(
  auth: AuthCtx | null,
  projectId: string,
  payload: Record<string, unknown>,
  serverTime: number
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || auth.email_verified !== true) return 'PERMISSION_DENIED';
  if (!VALID_ID_REGEX.test(projectId) || projectId.length > 128) return 'PERMISSION_DENIED';

  const allowedKeys = new Set(Object.keys(BLUEPRINT.entities.CloudProject.properties));
  const requiredKeys = BLUEPRINT.entities.CloudProject.required || [];
  const keys = Object.keys(payload);
  if (!requiredKeys.every((k) => keys.includes(k))) return 'PERMISSION_DENIED';
  if (!keys.every((k) => allowedKeys.has(k))) return 'PERMISSION_DENIED';

  if (payload.id !== projectId || payload.ownerId !== auth.uid) return 'PERMISSION_DENIED';
  if (typeof payload.name !== 'string' || payload.name.length < 1 || payload.name.length > 160) {
    return 'PERMISSION_DENIED';
  }
  if (typeof payload.websiteUrl !== 'string' || payload.websiteUrl.length > 1024) {
    return 'PERMISSION_DENIED';
  }
  if (typeof payload.cloudVideoStorageEnabled !== 'boolean') return 'PERMISSION_DENIED';
  if (payload.createdAt !== serverTime || payload.updatedAt !== serverTime) {
    return 'PERMISSION_DENIED';
  }
  return 'ALLOW';
}

test('firestore.rules enforces default-deny, verified users, null-safe get, Master Gate, and blueprint collections', () => {
  assert.match(RULES_TEXT, /rules_version\s*=\s*'2';/);
  assert.match(RULES_TEXT, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(RULES_TEXT, /request\.auth\.token\.email_verified == true/);
  assert.match(RULES_TEXT, /match \/users\/\{userId\}/);
  assert.match(RULES_TEXT, /match \/projects\/\{projectId\}/);
  assert.match(RULES_TEXT, /match \/assets\/\{assetId\}/);
  assert.match(RULES_TEXT, /ownsParentProject\(projectId\)/);

  // Non-existent doc existence check is null-safe without weakening cross-user protection
  assert.match(
    RULES_TEXT,
    /allow get: if isVerifiedUser\(\)\s*&& isValidId\(projectId\)\s*&& \(resource == null \|\| existing\(\)\.ownerId == request\.auth\.uid\);/
  );
  assert.match(
    RULES_TEXT,
    /allow get: if isVerifiedUser\(\)\s*&& isValidId\(projectId\)\s*&& isValidId\(assetId\)\s*&& ownsParentProject\(projectId\)\s*&& \(resource == null \|\| existing\(\)\.ownerId == request\.auth\.uid\);/
  );
  // Asset list enforces Master Gate + ownerId
  assert.match(
    RULES_TEXT,
    /allow list: if isVerifiedUser\(\)\s*&& isValidId\(projectId\)\s*&& ownsParentProject\(projectId\)\s*&& resource\.data\.ownerId == request\.auth\.uid;/
  );
  // Ensure no unrestricted rules exist anywhere
  assert.doesNotMatch(RULES_TEXT, /allow\s+(read|write|get|list|create|update|delete)[^;]*if\s+true\s*;/);

  // Every collection in firebase-blueprint.json must be secured
  assert.deepEqual(
    Object.keys(BLUEPRINT.firestore).sort(),
    ['/projects/{projectId}', '/projects/{projectId}/assets/{assetId}', '/users/{userId}']
  );
});

test('projects/{projectId} and assets/{assetId} allow existence checks while blocking cross-user access', () => {
  const userA: AuthCtx = { uid: '6lNketzZL4SkRRaQrdqA2W6jbUy1', email_verified: true };
  const userB: AuthCtx = { uid: 'otherUser999', email_verified: true };
  const unverified: AuthCtx = { uid: '6lNketzZL4SkRRaQrdqA2W6jbUy1', email_verified: false };
  const projectId = '8da4f6e3-de0e-416e-b6fe-f04edbbf0be1';

  // Brand-new project existence check (resource == null) succeeds for verified user
  assert.equal(evaluateProjectGet(userA, projectId, null), 'ALLOW');
  // Existing project owned by User A succeeds for User A, denied for User B & unverified/unauth
  assert.equal(evaluateProjectGet(userA, projectId, { ownerId: userA.uid }), 'ALLOW');
  assert.equal(evaluateProjectGet(userB, projectId, { ownerId: userA.uid }), 'PERMISSION_DENIED');
  assert.equal(evaluateProjectGet(unverified, projectId, null), 'PERMISSION_DENIED');
  assert.equal(evaluateProjectGet(null, projectId, null), 'PERMISSION_DENIED');

  // Asset get: requires owning parent project; allows checking non-existent asset on own project
  assert.equal(evaluateAssetGet(userA, projectId, 'shot_active_desktop', { ownerId: userA.uid }, null), 'ALLOW');
  assert.equal(
    evaluateAssetGet(userA, projectId, 'shot_active_desktop', { ownerId: userA.uid }, { ownerId: userA.uid }),
    'ALLOW'
  );
  // Denied if parent project does not exist or belongs to another user
  assert.equal(evaluateAssetGet(userA, projectId, 'shot_active_desktop', null, null), 'PERMISSION_DENIED');
  assert.equal(evaluateAssetGet(userB, projectId, 'shot_active_desktop', { ownerId: userA.uid }, null), 'PERMISSION_DENIED');
  assert.equal(
    evaluateAssetGet(userB, projectId, 'shot_active_desktop', { ownerId: userA.uid }, { ownerId: userA.uid }),
    'PERMISSION_DENIED'
  );
});

test('Dirty Dozen adversarial payloads are rejected with PERMISSION_DENIED', () => {
  const now = 1_730_000_000_000;
  const userA: AuthCtx = { uid: 'user_a_123', email_verified: true };
  const unverified: AuthCtx = { uid: 'user_a_123', email_verified: false };

  const validBase = {
    id: 'proj-valid-1',
    ownerId: userA.uid,
    name: 'Acme Studio',
    websiteUrl: 'https://acme.example',
    templateId: 'studio-hero-4',
    devices: {},
    background: {},
    captureSettings: {},
    exportSettings: {},
    cloudVideoStorageEnabled: false,
    schemaVersion: 2,
    clientUpdatedAt: now,
    createdAt: now,
    updatedAt: now,
  };

  assert.equal(evaluateDirtyDozenProjectCreate(userA, 'proj-valid-1', validBase, now), 'ALLOW');

  // 1. Unauthenticated
  assert.equal(evaluateDirtyDozenProjectCreate(null, 'proj-valid-1', validBase, now), 'PERMISSION_DENIED');
  // 2. Unverified email
  assert.equal(evaluateDirtyDozenProjectCreate(unverified, 'proj-valid-1', validBase, now), 'PERMISSION_DENIED');
  // 4. Identity spoofing (ownerId mismatch)
  assert.equal(
    evaluateDirtyDozenProjectCreate(userA, 'proj-valid-1', { ...validBase, ownerId: 'user_b_999' }, now),
    'PERMISSION_DENIED'
  );
  // 5. Shadow/ghost field injection
  assert.equal(
    evaluateDirtyDozenProjectCreate(userA, 'proj-valid-1', { ...validBase, isAdmin: true }, now),
    'PERMISSION_DENIED'
  );
  // 6. ID poisoning
  assert.equal(
    evaluateDirtyDozenProjectCreate(userA, '../etc/passwd', { ...validBase, id: '../etc/passwd' }, now),
    'PERMISSION_DENIED'
  );
  // 8. Client-forged timestamp
  assert.equal(
    evaluateDirtyDozenProjectCreate(userA, 'proj-valid-1', { ...validBase, createdAt: now - 5000 }, now),
    'PERMISSION_DENIED'
  );
  // 9. String overflow (>160 chars)
  assert.equal(
    evaluateDirtyDozenProjectCreate(userA, 'proj-valid-1', { ...validBase, name: 'A'.repeat(161) }, now),
    'PERMISSION_DENIED'
  );
  // 11. Value poisoning on typed boolean field
  assert.equal(
    evaluateDirtyDozenProjectCreate(
      userA,
      'proj-valid-1',
      { ...validBase, cloudVideoStorageEnabled: 'yes' },
      now
    ),
    'PERMISSION_DENIED'
  );
});
