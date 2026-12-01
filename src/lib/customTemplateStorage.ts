import type {
  AiGenerationMetadata,
  CustomTemplateCustomizationState,
  DeveloperApprovalRecord,
  ParsedMstpPackage,
  StoredCustomTemplate,
  TemplateBinaryAsset,
  TemplateCompatibilityReport,
  TemplateManifest,
  TemplateVersionEntry,
} from '../types/customTemplate';

const CUSTOM_TEMPLATE_DB_NAME = 'mockup-studio-custom-templates-v1';
const CUSTOM_TEMPLATE_DB_VERSION = 1;
const STORE_TEMPLATES = 'templates';
const STORE_ASSETS = 'templateAssets';

interface StoredTemplateAssetRecord {
  key: string; // `${templateId}::${path}`
  templateId: string;
  path: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  sanitized?: boolean;
  updatedAt: number;
}

// In-memory fallback store used automatically when IndexedDB is unavailable (e.g. Node.js unit tests)
const memoryTemplates = new Map<string, StoredCustomTemplate>();
const memoryAssets = new Map<string, StoredTemplateAssetRecord>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openCustomTemplateDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(CUSTOM_TEMPLATE_DB_NAME, CUSTOM_TEMPLATE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_TEMPLATES)) {
        const store = db.createObjectStore(STORE_TEMPLATES, { keyPath: 'templateId' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_ASSETS)) {
        const assetStore = db.createObjectStore(STORE_ASSETS, { keyPath: 'key' });
        assetStore.createIndex('templateId', 'templateId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Unable to open Custom Templates IndexedDB.'));
  });
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openCustomTemplateDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result || []) as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openCustomTemplateDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve((req.result as T) || null);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut<T>(storeName: string, value: T): Promise<void> {
  const db = await openCustomTemplateDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openCustomTemplateDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGetAssetsForTemplate(templateId: string): Promise<StoredTemplateAssetRecord[]> {
  const db = await openCustomTemplateDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ASSETS, 'readonly');
    const idx = tx.objectStore(STORE_ASSETS).index('templateId');
    const req = idx.getAll(IDBKeyRange.only(templateId));
    req.onsuccess = () => resolve((req.result || []) as StoredTemplateAssetRecord[]);
    req.onerror = () => reject(req.error);
  });
}

async function idbDeleteAssetsForTemplate(templateId: string): Promise<void> {
  const existing = await idbGetAssetsForTemplate(templateId);
  if (existing.length === 0) return;
  const db = await openCustomTemplateDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ASSETS, 'readwrite');
    const store = tx.objectStore(STORE_ASSETS);
    for (const rec of existing) {
      store.delete(rec.key);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Resets in-memory storage (for deterministic unit testing in Node.js).
 */
export function __resetInMemoryCustomTemplatesForTests(): void {
  memoryTemplates.clear();
  memoryAssets.clear();
}

export async function listCustomTemplates(): Promise<StoredCustomTemplate[]> {
  const items = hasIndexedDb()
    ? await idbGetAll<StoredCustomTemplate>(STORE_TEMPLATES)
    : Array.from(memoryTemplates.values());
  return items.sort((a, b) => {
    if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
}

export async function getCustomTemplate(templateId: string): Promise<StoredCustomTemplate | null> {
  if (!templateId) return null;
  if (hasIndexedDb()) {
    return idbGet<StoredCustomTemplate>(STORE_TEMPLATES, templateId);
  }
  return memoryTemplates.get(templateId) || null;
}

export async function getCustomTemplateAssets(templateId: string): Promise<TemplateBinaryAsset[]> {
  const rows = hasIndexedDb()
    ? await idbGetAssetsForTemplate(templateId)
    : Array.from(memoryAssets.values()).filter((a) => a.templateId === templateId);
  return rows.map((r) => ({
    path: r.path,
    mimeType: r.mimeType,
    sizeBytes: r.sizeBytes,
    dataUrl: r.dataUrl,
    sanitized: r.sanitized,
  }));
}

async function saveTemplateAssets(templateId: string, assets: TemplateBinaryAsset[]): Promise<void> {
  const now = Date.now();
  if (hasIndexedDb()) {
    await idbDeleteAssetsForTemplate(templateId);
    for (const asset of assets) {
      await idbPut<StoredTemplateAssetRecord>(STORE_ASSETS, {
        key: `${templateId}::${asset.path}`,
        templateId,
        path: asset.path,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
        dataUrl: asset.dataUrl,
        sanitized: asset.sanitized,
        updatedAt: now,
      });
    }
    return;
  }

  for (const key of Array.from(memoryAssets.keys())) {
    if (key.startsWith(`${templateId}::`)) {
      memoryAssets.delete(key);
    }
  }
  for (const asset of assets) {
    const key = `${templateId}::${asset.path}`;
    memoryAssets.set(key, {
      key,
      templateId,
      path: asset.path,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      dataUrl: asset.dataUrl,
      sanitized: asset.sanitized,
      updatedAt: now,
    });
  }
}

async function persistTemplateRecord(record: StoredCustomTemplate): Promise<StoredCustomTemplate> {
  if (hasIndexedDb()) {
    await idbPut(STORE_TEMPLATES, record);
  } else {
    memoryTemplates.set(record.templateId, structuredClone(record));
  }
  return record;
}

function makeVersionSnapshot(
  template: Pick<
    StoredCustomTemplate,
    'manifest' | 'templateConfig' | 'storyboard' | 'animationConfig' | 'sourceDigest'
  >,
  note: string
): TemplateVersionEntry {
  return {
    version: template.manifest.version,
    savedAt: Date.now(),
    note,
    manifest: structuredClone(template.manifest),
    templateConfig: structuredClone(template.templateConfig),
    storyboard: structuredClone(template.storyboard),
    animationConfig: structuredClone(template.animationConfig),
    sourceDigest: template.sourceDigest,
  };
}

export interface InstallTemplateOptions {
  duplicateStrategy?: 'update' | 'clone';
  developerApproval?: DeveloperApprovalRecord;
  versionNote?: string;
  aiGeneration?: AiGenerationMetadata;
}

/**
 * Installs a validated MSTP package into IndexedDB.
 * When updating an existing templateId, preserves prior state in versionHistory.
 */
export async function installCustomTemplatePackage(
  parsed: ParsedMstpPackage,
  compatibility: TemplateCompatibilityReport,
  options?: InstallTemplateOptions
): Promise<StoredCustomTemplate> {
  const now = Date.now();
  let targetTemplateId = parsed.manifest.templateId;
  let manifest: TemplateManifest = structuredClone(parsed.manifest);
  let templateConfig = structuredClone(parsed.templateConfig);
  let storyboard = structuredClone(parsed.storyboard);
  let animationConfig = structuredClone(parsed.animationConfig);

  const existing = await getCustomTemplate(targetTemplateId);

  if (existing && options?.duplicateStrategy === 'clone') {
    const suffix = now.toString(36).slice(-4);
    targetTemplateId = `${targetTemplateId.slice(0, 56)}-${suffix}`;
    manifest = { ...manifest, templateId: targetTemplateId, name: `${manifest.name} (Copy)` };
    templateConfig = { ...templateConfig, templateId: targetTemplateId };
    storyboard = { ...storyboard, templateId: targetTemplateId };
    animationConfig = { ...animationConfig, templateId: targetTemplateId };
  }

  const targetExisting = existing && options?.duplicateStrategy !== 'clone' ? existing : null;
  const previousHistory = targetExisting?.versionHistory ? [...targetExisting.versionHistory] : [];

  if (targetExisting) {
    previousHistory.unshift(
      makeVersionSnapshot(
        targetExisting,
        options?.versionNote || `Previous version v${targetExisting.manifest.version} before update`
      )
    );
  }

  const record: StoredCustomTemplate = {
    id: targetTemplateId,
    templateId: targetTemplateId,
    manifest,
    templateConfig,
    storyboard,
    animationConfig,
    readmeMarkdown: parsed.readmeMarkdown,
    previewImageDataUrl: parsed.previewImageDataUrl,
    assetPaths: parsed.assets.map((a) => a.path),
    sourceFiles: parsed.sourceFiles.length > 0 ? parsed.sourceFiles : undefined,
    sourceDigest: parsed.sourceDigest,
    developerApproval: options?.developerApproval || targetExisting?.developerApproval,
    compatibility,
    customization: targetExisting?.customization || {},
    versionHistory: previousHistory.slice(0, 15),
    isFavorite: targetExisting?.isFavorite || false,
    installedAt: targetExisting?.installedAt || now,
    updatedAt: now,
    aiGeneration: options?.aiGeneration
      ? structuredClone(options.aiGeneration)
      : targetExisting?.aiGeneration,
    cloudSync: targetExisting?.cloudSync,
  };

  await saveTemplateAssets(targetTemplateId, parsed.assets);
  return persistTemplateRecord(record);
}

/**
 * Updates an existing custom template (e.g. from Custom Template Editor) while pushing a snapshot into versionHistory.
 */
export async function updateCustomTemplate(
  templateId: string,
  updater: (prev: StoredCustomTemplate) => StoredCustomTemplate,
  versionNote?: string
): Promise<StoredCustomTemplate | null> {
  const prev = await getCustomTemplate(templateId);
  if (!prev) return null;
  const nextRaw = updater(structuredClone(prev));
  const shouldSnapshot =
    Boolean(versionNote) ||
    nextRaw.manifest.version !== prev.manifest.version ||
    JSON.stringify(nextRaw.storyboard) !== JSON.stringify(prev.storyboard) ||
    JSON.stringify(nextRaw.templateConfig) !== JSON.stringify(prev.templateConfig);

  const nextHistory = shouldSnapshot
    ? [
        makeVersionSnapshot(prev, versionNote || `Saved before editing v${prev.manifest.version}`),
        ...(prev.versionHistory || []),
      ].slice(0, 15)
    : prev.versionHistory || [];

  const updated: StoredCustomTemplate = {
    ...nextRaw,
    id: prev.templateId,
    templateId: prev.templateId,
    versionHistory: nextHistory,
    updatedAt: Date.now(),
  };

  return persistTemplateRecord(updated);
}

export async function saveCustomTemplateCustomization(
  templateId: string,
  customization: CustomTemplateCustomizationState
): Promise<StoredCustomTemplate | null> {
  const prev = await getCustomTemplate(templateId);
  if (!prev) return null;
  return persistTemplateRecord({
    ...prev,
    customization: structuredClone(customization),
    updatedAt: Date.now(),
  });
}

export async function toggleFavoriteCustomTemplate(
  templateId: string
): Promise<StoredCustomTemplate | null> {
  const prev = await getCustomTemplate(templateId);
  if (!prev) return null;
  return persistTemplateRecord({
    ...prev,
    isFavorite: !prev.isFavorite,
    updatedAt: Date.now(),
  });
}

export async function renameCustomTemplate(
  templateId: string,
  newName: string
): Promise<StoredCustomTemplate | null> {
  const clean = newName.trim().slice(0, 80);
  if (clean.length < 2) return null;
  const prev = await getCustomTemplate(templateId);
  if (!prev) return null;
  return persistTemplateRecord({
    ...prev,
    manifest: { ...prev.manifest, name: clean },
    updatedAt: Date.now(),
  });
}

export async function duplicateCustomTemplate(
  templateId: string
): Promise<StoredCustomTemplate | null> {
  const prev = await getCustomTemplate(templateId);
  if (!prev) return null;
  const assets = await getCustomTemplateAssets(templateId);
  const now = Date.now();
  const suffix = now.toString(36).slice(-5);
  const nextId = `${prev.templateId.slice(0, 54)}-copy-${suffix}`;

  const clone: StoredCustomTemplate = {
    ...structuredClone(prev),
    id: nextId,
    templateId: nextId,
    manifest: {
      ...structuredClone(prev.manifest),
      templateId: nextId,
      name: `${prev.manifest.name} (Copy)`,
      version: '1.0.0',
    },
    templateConfig: {
      ...structuredClone(prev.templateConfig),
      templateId: nextId,
    },
    storyboard: {
      ...structuredClone(prev.storyboard),
      templateId: nextId,
    },
    animationConfig: {
      ...structuredClone(prev.animationConfig),
      templateId: nextId,
    },
    versionHistory: [],
    isFavorite: false,
    installedAt: now,
    updatedAt: now,
    cloudSync: undefined,
  };

  await saveTemplateAssets(nextId, assets);
  return persistTemplateRecord(clone);
}

export async function restoreCustomTemplateVersion(
  templateId: string,
  versionIndex: number
): Promise<StoredCustomTemplate | null> {
  const prev = await getCustomTemplate(templateId);
  if (!prev) return null;
  const target = prev.versionHistory?.[versionIndex];
  if (!target) return null;

  const currentSnapshot = makeVersionSnapshot(
    prev,
    `Snapshot before restoring v${target.version}`
  );
  const remaining = prev.versionHistory.filter((_, idx) => idx !== versionIndex);

  return persistTemplateRecord({
    ...prev,
    manifest: structuredClone(target.manifest),
    templateConfig: structuredClone(target.templateConfig),
    storyboard: structuredClone(target.storyboard),
    animationConfig: structuredClone(target.animationConfig),
    sourceDigest: target.sourceDigest ?? prev.sourceDigest,
    versionHistory: [currentSnapshot, ...remaining].slice(0, 15),
    updatedAt: Date.now(),
  });
}

export async function deleteCustomTemplate(templateId: string): Promise<void> {
  if (hasIndexedDb()) {
    await idbDelete(STORE_TEMPLATES, templateId);
    await idbDeleteAssetsForTemplate(templateId);
    return;
  }
  memoryTemplates.delete(templateId);
  for (const key of Array.from(memoryAssets.keys())) {
    if (key.startsWith(`${templateId}::`)) {
      memoryAssets.delete(key);
    }
  }
}

export async function updateCustomTemplateCloudSyncMeta(
  templateId: string,
  cloudSync: NonNullable<StoredCustomTemplate['cloudSync']>
): Promise<StoredCustomTemplate | null> {
  const prev = await getCustomTemplate(templateId);
  if (!prev) return null;
  return persistTemplateRecord({
    ...prev,
    cloudSync: { ...(prev.cloudSync || {}), ...cloudSync },
    updatedAt: Date.now(),
  });
}
