export interface RecommendationStorageEstimate {
  readonly usage?: number;
  readonly quota?: number;
}

export interface RecommendationStorageManager {
  estimate?: () => Promise<RecommendationStorageEstimate>;
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
}

export interface RecommendationStorageDiagnostics {
  readonly estimateSupported: boolean;
  readonly persistenceStatusSupported: boolean;
  readonly persistenceRequestSupported: boolean;
  /** Approximate bytes used by this origin across its browser storage systems. */
  readonly usageBytes: number | null;
  /** Approximate origin quota; not a guaranteed writable capacity. */
  readonly quotaBytes: number | null;
  readonly usageRatio: number | null;
  /** Null means the browser does not expose persisted(). */
  readonly persisted: boolean | null;
}

export interface RecommendationPersistenceRequestResult {
  readonly supported: boolean;
  readonly requested: boolean;
  readonly granted: boolean | null;
  readonly persisted: boolean | null;
}

function finiteNonNegative(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

/**
 * Read optional browser storage capabilities without accessing navigator or
 * other browser globals. Storage estimates are approximate and origin-wide.
 */
export async function inspectRecommendationStorage(
  storage: RecommendationStorageManager,
): Promise<RecommendationStorageDiagnostics> {
  const [estimate, persisted] = await Promise.all([
    storage.estimate
      ? storage.estimate().catch(() => null)
      : Promise.resolve(null),
    storage.persisted
      ? storage.persisted().catch(() => null)
      : Promise.resolve(null),
  ]);

  const usageBytes = finiteNonNegative(estimate?.usage);
  const quotaBytes = finiteNonNegative(estimate?.quota);
  return {
    estimateSupported: typeof storage.estimate === "function",
    persistenceStatusSupported: typeof storage.persisted === "function",
    persistenceRequestSupported: typeof storage.persist === "function",
    usageBytes,
    quotaBytes,
    usageRatio: usageBytes !== null && quotaBytes !== null && quotaBytes > 0
      ? usageBytes / quotaBytes
      : null,
    persisted: typeof persisted === "boolean" ? persisted : null,
  };
}

/**
 * Explicitly request persistent origin storage. This function is deliberately
 * separate from diagnostics so callers can invoke it only after a clear user
 * action; browser policy may still deny the request.
 */
export async function requestRecommendationStoragePersistence(
  storage: RecommendationStorageManager,
): Promise<RecommendationPersistenceRequestResult> {
  const existing = storage.persisted
    ? await storage.persisted().catch(() => null)
    : null;
  if (existing === true) {
    return {
      supported: typeof storage.persist === "function",
      requested: false,
      granted: true,
      persisted: true,
    };
  }
  if (!storage.persist) {
    return {
      supported: false,
      requested: false,
      granted: null,
      persisted: typeof existing === "boolean" ? existing : null,
    };
  }

  const granted = await storage.persist();
  const persisted = storage.persisted
    ? await storage.persisted().catch(() => null)
    : granted;
  return {
    supported: true,
    requested: true,
    granted,
    persisted: typeof persisted === "boolean" ? persisted : null,
  };
}
