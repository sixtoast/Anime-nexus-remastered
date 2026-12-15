import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { assertExactAniListIdSet, parseAniListPagePayload, type AniListPagePayload } from "../lib/anilist-benchmark-response.ts";
import {
  ANILIST_BENCHMARK_ENDPOINT,
  applyCanonicalAniListBenchmarkRecords,
  buildAniListBenchmarkRequest,
  createAniListBenchmarkSnapshot,
  type AniListBenchmarkMedia,
  type AniListBenchmarkSliceInput,
  type AniListBenchmarkSort,
} from "../lib/anilist-benchmark-snapshot.ts";

const PER_PAGE = 50;
const REQUEST_DELAY_MS = 2_100;
const MAX_ATTEMPTS = 5;
const SLICES: readonly { id: string; sort: AniListBenchmarkSort }[] = [
  { id: "popular", sort: "POPULARITY_DESC" },
  { id: "highly-rated", sort: "SCORE_DESC" },
  { id: "newer-catalogue-ids", sort: "ID_DESC" },
];

function retryDelay(response: Response | null, attempt: number): number {
  const retryAfter = response?.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1_000, 120_000);
    const date = Date.parse(retryAfter);
    if (Number.isFinite(date)) return Math.min(Math.max(0, date - Date.now()), 120_000);
  }
  const reset = Number(response?.headers.get("x-ratelimit-reset"));
  if (Number.isFinite(reset) && reset > 0) {
    return Math.min(Math.max(0, reset * 1_000 - Date.now()), 120_000);
  }
  return Math.min(5_000 * 2 ** attempt, 60_000);
}
const sleep = (ms: number) => new Promise<void>(resolvePromise => setTimeout(resolvePromise, ms));

async function fetchPage(page: number, sort: AniListBenchmarkSort, ids?: readonly number[]): Promise<AniListPagePayload> {
  let lastError: unknown;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    let response: Response | null = null;
    try {
      response = await fetch(ANILIST_BENCHMARK_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", "user-agent": "Anime-Nexus-Remastered-Benchmark/1.0" },
        body: JSON.stringify(buildAniListBenchmarkRequest({
          page,
          perPage: PER_PAGE,
          sort,
          ...(ids === undefined ? {} : { ids }),
        })),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        const detail = (await response.text()).replace(/\s+/g, " ").slice(0, 500);
        const suffix = detail ? `: ${detail}` : "";
        if (response.status === 408 || response.status === 425 || response.status === 429 || response.status >= 500) {
          throw new Error(`AniList transient HTTP status ${response.status}${suffix}`);
        }
        throw new Error(`AniList request failed with HTTP status ${response.status}${suffix}`);
      }
      const payload: unknown = await response.json();
      return parseAniListPagePayload(payload, page, PER_PAGE);
    } catch (error) {
      lastError = error;
      const retryable = response === null || response.status === 408 || response.status === 425 ||
        response.status === 429 || response.status >= 500 ||
        (error instanceof DOMException && error.name === "TimeoutError");
      if (!retryable || attempt === MAX_ATTEMPTS - 1) break;
      const wait = retryDelay(response, attempt);
      process.stderr.write(`Transient AniList failure; retrying in ${Math.ceil(wait / 1_000)}s (attempt ${attempt + 2}/${MAX_ATTEMPTS}).\n`);
      await sleep(wait);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("AniList request failed");
}
function parsePagesPerSlice(argv: readonly string[]): number {
  const arg = argv.find(value => value.startsWith("--pages-per-slice="));
  const value = arg ? Number(arg.split("=")[1]) : 10;
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new RangeError("--pages-per-slice must be an integer from 1 to 100 (maximum 5,000 page-depth records per slice)");
  }
  return value;
}
function parseIncludeIds(argv: readonly string[]): number[] {
  const arg = argv.find(value => value.startsWith("--include-ids="));
  if (!arg) return [];
  const raw = arg.slice("--include-ids=".length);
  if (!raw.trim()) throw new TypeError("--include-ids requires a comma-separated list of AniList IDs");
  const ids = raw.split(",").map(value => Number(value.trim()));
  if (ids.some(id => !Number.isSafeInteger(id) || id < 1)) {
    throw new TypeError("--include-ids must contain positive safe integer AniList IDs");
  }
  if (new Set(ids).size !== ids.length) throw new TypeError("--include-ids must not contain duplicates");
  if (ids.length > PER_PAGE) throw new RangeError(`--include-ids accepts at most ${PER_PAGE} IDs`);
  return ids;
}
function parseOutputPath(argv: readonly string[], date: string): string {
  const arg = argv.find(value => value.startsWith("--output="));
  const requested = arg?.slice("--output=".length);
  if (requested !== undefined && !requested.trim()) throw new TypeError("--output requires a path");
  return resolve(process.cwd(), requested ?? `data/benchmarks/catalogue-snapshots/anilist-${date}.json`);
}
async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const pagesPerSliceLimit = parsePagesPerSlice(argv);
  const includeIds = parseIncludeIds(argv);
  const collected: AniListBenchmarkSliceInput[] = [];
  let lastRequestAt = 0;
  for (const slice of SLICES) {
    const records: AniListBenchmarkMedia[] = [];
    let hasNextPage = true;
    let pagesFetched = 0;
    for (let page = 1; page <= pagesPerSliceLimit && hasNextPage; page += 1) {
      const elapsed = Date.now() - lastRequestAt;
      if (lastRequestAt && elapsed < REQUEST_DELAY_MS) await sleep(REQUEST_DELAY_MS - elapsed);
      const result = await fetchPage(page, slice.sort);
      lastRequestAt = Date.now();
      pagesFetched += 1;
      hasNextPage = result.pageInfo.hasNextPage;
      records.push(...result.media);
      process.stdout.write(`[${slice.id}] page ${page}: ${result.media.length} records; hasNextPage=${hasNextPage}\n`);
    }
    collected.push({ id: slice.id, sort: slice.sort, perPage: PER_PAGE, pagesRequested: pagesFetched, pagesFetched, hasNextPage, records });
  }
  if (includeIds.length) {
    const elapsed = Date.now() - lastRequestAt;
    if (lastRequestAt && elapsed < REQUEST_DELAY_MS) await sleep(REQUEST_DELAY_MS - elapsed);
    const result = await fetchPage(1, "ID_DESC", includeIds);
    lastRequestAt = Date.now();
    assertExactAniListIdSet(result.media, includeIds, result.pageInfo.hasNextPage);
    collected.push({
      id: "required-ids",
      sort: "ID_DESC",
      perPage: PER_PAGE,
      pagesRequested: 1,
      pagesFetched: 1,
      hasNextPage: false,
      records: result.media,
    });
    process.stdout.write(`[required-ids] fetched ${result.media.length} explicitly requested records\\n`);
  }
  // Discovery slices intentionally overlap and may observe mutable AniList fields at different
  // times. Re-fetch every discovered ID once in bounded exact-ID batches, then use only these
  // canonical responses in all overlapping slices before constructing the frozen snapshot.
  const discoveredIds = [...new Set(collected.flatMap(slice => slice.records.map(record => record.id)))].sort((a, b) => a - b);
  const canonicalRecords: AniListBenchmarkMedia[] = [];
  const batchCount = Math.ceil(discoveredIds.length / PER_PAGE);
  for (let offset = 0; offset < discoveredIds.length; offset += PER_PAGE) {
    const ids = discoveredIds.slice(offset, offset + PER_PAGE);
    const elapsed = Date.now() - lastRequestAt;
    if (lastRequestAt && elapsed < REQUEST_DELAY_MS) await sleep(REQUEST_DELAY_MS - elapsed);
    const result = await fetchPage(1, "ID_DESC", ids);
    lastRequestAt = Date.now();
    assertExactAniListIdSet(result.media, ids, result.pageInfo.hasNextPage);
    canonicalRecords.push(...result.media);
    process.stdout.write(`[canonical-records] batch ${Math.floor(offset / PER_PAGE) + 1}/${batchCount}: ${result.media.length} records\\n`);
  }
  const canonicalSlices = applyCanonicalAniListBenchmarkRecords(collected, canonicalRecords);
  const capturedAt = new Date().toISOString();
  const snapshot = createAniListBenchmarkSnapshot({ capturedAt, pagesPerSliceLimit, slices: canonicalSlices });
  const outputPath = parseOutputPath(argv, capturedAt.slice(0, 10));
  await mkdir(dirname(outputPath), { recursive: true });
  // Immutable snapshots: never silently overwrite an earlier capture.
  await writeFile(outputPath, `${JSON.stringify(snapshot, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
  process.stdout.write(`\nSnapshot written: ${outputPath}\nSnapshot ID: ${snapshot.snapshotId}\nItems: ${snapshot.items.length}\n`);
}
main().catch((error: unknown) => {
  process.stderr.write(`Catalogue snapshot export failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
