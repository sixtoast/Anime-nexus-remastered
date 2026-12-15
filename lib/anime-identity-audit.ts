import { createHash } from "node:crypto";
import { mapAniListIdentityObservation } from "./domain/anilist-identity.ts";
import {
  validateAniListBenchmarkSnapshot,
  type AniListBenchmarkSnapshot,
} from "./anilist-benchmark-snapshot.ts";
import type { IdentityMappingEvidence, ProviderIdentifier } from "./domain/anime-identity.ts";

export type AnimeIdentityAuditDecision =
  | "candidate-cross-provider"
  | "provider-only"
  | "conflict";

export interface AnimeIdentityAuditRecord {
  readonly anilistId: number;
  readonly malId: number | null;
  readonly title: string | null;
  readonly decision: AnimeIdentityAuditDecision;
  readonly reason?: "duplicate-mal-id" | "invalid-mal-id";
}

export type AnimeIdentityAuditConflict =
  | {
      readonly reason: "duplicate-mal-id";
      readonly identifier: ProviderIdentifier;
      readonly anilistIds: readonly number[];
      readonly titles: readonly string[];
    }
  | {
      readonly reason: "invalid-mal-id";
      readonly anilistId: number;
      readonly rawMalId: number;
      readonly title: string | null;
    };

export interface AnimeIdentityAuditProposal {
  readonly anilistId: number;
  readonly malId: number;
  readonly identifiers: readonly ProviderIdentifier[];
  readonly evidence: readonly IdentityMappingEvidence[];
}

export interface AnimeIdentityAudit {
  readonly schemaVersion: 1;
  readonly auditId: string;
  readonly generatedAt: string;
  readonly source: {
    readonly provider: "anilist";
    readonly snapshotId: string;
    readonly capturedAt: string;
  };
  readonly mode: "dry-run";
  readonly safety: {
    readonly databaseWrites: 0;
    readonly canonicalIdsMinted: 0;
    readonly benchmarkEntityIdsUsed: false;
  };
  readonly summary: {
    readonly totalRecords: number;
    readonly crossProviderCandidates: number;
    readonly providerOnlyRecords: number;
    readonly conflictedRecords: number;
    readonly duplicateMalIds: number;
    readonly invalidMalIds: number;
  };
  readonly records: readonly AnimeIdentityAuditRecord[];
  readonly proposals: readonly AnimeIdentityAuditProposal[];
  readonly conflicts: readonly AnimeIdentityAuditConflict[];
}

function assertCanonicalTimestamp(value: string): void {
  if (!Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) {
    throw new TypeError("generatedAt must be a canonical ISO timestamp");
  }
}

/**
 * Audit provider cross-references in a frozen AniList snapshot without creating
 * production canonical IDs or writing to the identity repository.
 *
 * Duplicate MAL IDs are treated as conflicts for every AniList record in the
 * group. No mapping from a conflicted group is proposed.
 */
export function createAnimeIdentityAudit(input: {
  readonly snapshot: AniListBenchmarkSnapshot;
  readonly generatedAt: string;
}): AnimeIdentityAudit {
  validateAniListBenchmarkSnapshot(input.snapshot);
  assertCanonicalTimestamp(input.generatedAt);

  const malGroups = new Map<number, typeof input.snapshot.items[number][]>();
  const invalidMalItems = new Set<number>();

  for (const item of input.snapshot.items) {
    if (item.malId === null) continue;
    if (!Number.isSafeInteger(item.malId) || item.malId <= 0) {
      invalidMalItems.add(item.providerIdentifier.id as unknown as number);
      continue;
    }
    const group = malGroups.get(item.malId) ?? [];
    group.push(item);
    malGroups.set(item.malId, group);
  }

  const duplicateMalIds = new Set(
    [...malGroups.entries()].filter(([, items]) => items.length > 1).map(([id]) => id),
  );
  const conflicts: AnimeIdentityAuditConflict[] = [];

  for (const malId of [...duplicateMalIds].sort((a, b) => a - b)) {
    const items = malGroups.get(malId) ?? [];
    conflicts.push({
      reason: "duplicate-mal-id",
      identifier: { provider: "mal", id: String(malId) },
      anilistIds: items.map(item => Number(item.providerIdentifier.id)).sort((a, b) => a - b),
      titles: items.map(item => item.titles.preferred ?? "").sort(),
    });
  }

  for (const item of input.snapshot.items) {
    if (item.malId !== null && (!Number.isSafeInteger(item.malId) || item.malId <= 0)) {
      conflicts.push({
        reason: "invalid-mal-id",
        anilistId: Number(item.providerIdentifier.id),
        rawMalId: item.malId,
        title: item.titles.preferred,
      });
    }
  }

  const records: AnimeIdentityAuditRecord[] = [];
  const proposals: AnimeIdentityAuditProposal[] = [];

  for (const item of input.snapshot.items) {
    const anilistId = Number(item.providerIdentifier.id);
    const malId = item.malId;
    const title = item.titles.preferred;

    if (malId !== null && (!Number.isSafeInteger(malId) || malId <= 0)) {
      records.push({ anilistId, malId, title, decision: "conflict", reason: "invalid-mal-id" });
      continue;
    }
    if (malId === null) {
      records.push({ anilistId, malId: null, title, decision: "provider-only" });
      continue;
    }
    if (duplicateMalIds.has(malId)) {
      records.push({ anilistId, malId, title, decision: "conflict", reason: "duplicate-mal-id" });
      continue;
    }

    const observation = mapAniListIdentityObservation({
      anilistId,
      malId,
      observedAt: input.snapshot.capturedAt,
    });
    records.push({ anilistId, malId, title, decision: "candidate-cross-provider" });
    proposals.push({
      anilistId,
      malId,
      identifiers: observation.identifiers,
      evidence: observation.evidence,
    });
  }

  const auditHash = createHash("sha256")
    .update(`anime-identity-audit-v1:${input.snapshot.snapshotId}`)
    .digest("hex")
    .slice(0, 16);

  return {
    schemaVersion: 1,
    auditId: `anilist-identity-audit-${auditHash}`,
    generatedAt: input.generatedAt,
    source: {
      provider: "anilist",
      snapshotId: input.snapshot.snapshotId,
      capturedAt: input.snapshot.capturedAt,
    },
    mode: "dry-run",
    safety: {
      databaseWrites: 0,
      canonicalIdsMinted: 0,
      benchmarkEntityIdsUsed: false,
    },
    summary: {
      totalRecords: records.length,
      crossProviderCandidates: proposals.length,
      providerOnlyRecords: records.filter(record => record.decision === "provider-only").length,
      conflictedRecords: records.filter(record => record.decision === "conflict").length,
      duplicateMalIds: duplicateMalIds.size,
      invalidMalIds: conflicts.filter(conflict => conflict.reason === "invalid-mal-id").length,
    },
    records,
    proposals,
    conflicts,
  };
}
