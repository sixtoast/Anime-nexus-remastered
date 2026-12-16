import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

type SnapshotItem = {
  malId: number | null;
  titles: { preferred: string | null; english: string | null; romaji: string | null };
  description: string | null;
  format: string | null;
  popularity: number | null;
  tags: readonly ({ name: string; rank: number | null; isAdult: boolean | null; isGeneralSpoiler: boolean | null; isMediaSpoiler: boolean | null } | null)[] | null;
};
type Snapshot = { snapshotId: string; capturedAt: string; items: readonly SnapshotItem[] };
type Json = Record<string, any>;

const FEATURES = {
  "fantasy-setting": ["fantasy", "high fantasy", "dark fantasy", "isekai", "magic", "mythology"],
  "adventure-structure": ["quest", "journey", "exploration", "travel", "dungeon", "expedition"],
  "skill-progression": ["training", "cultivation", "leveling", "level up", "martial arts", "progression fantasy"],
  "character-growth": ["coming of age", "character development", "character growth", "personal growth", "self discovery", "redemption"],
  "party-dynamics": ["adventuring party", "teamwork", "group dynamics", "party dynamics"],
  "humour-prominence": ["parody", "slapstick", "gag humor", "gag comedy", "surreal comedy", "satire", "comedic antics"],
  "grimness-indicators": ["gore", "body horror", "dark fantasy", "dystopian", "tragedy", "war", "psychological horror", "death game", "survival"],
} as const;

const sleep = (ms: number) => new Promise<void>(resolvePromise => setTimeout(resolvePromise, ms));
const normalise = (value: string) => value.toLocaleLowerCase("en").normalize("NFKD").replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();

async function getJson(url: string, provider: string, headers: Record<string, string>, maxAttempts = 2): Promise<Json> {
  let lastError = "unknown error";
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
      if (response.status === 404) return { __notFound: true };
      if (response.status === 429 || response.status >= 500) {
        const retryAfter = Number(response.headers.get("retry-after"));
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1_000, 60_000) : (attempt + 1) * 3_000);
        lastError = `${provider} HTTP ${response.status}`;
        continue;
      }
      if (!response.ok) throw new Error(`${provider} HTTP ${response.status}`);
      return await response.json() as Json;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      if (attempt < maxAttempts - 1) await sleep((attempt + 1) * 1_500);
    }
  }
  throw new Error(lastError);
}

function selectSample(items: readonly SnapshotItem[], sampleSize: number): SnapshotItem[] {
  const eligible = items.filter(item => Number.isSafeInteger(item.malId) && (item.malId ?? 0) > 0);
  // Deterministic systematic sample across AniList popularity order, not just the head of the catalogue.
  const ordered = [...eligible].sort((a, b) => (b.popularity ?? -1) - (a.popularity ?? -1) ||
    (a.malId ?? 0) - (b.malId ?? 0));
  if (sampleSize >= ordered.length) return ordered;
  const selected: SnapshotItem[] = [];
  const used = new Set<number>();
  for (let i = 0; i < sampleSize; i += 1) {
    const index = Math.min(ordered.length - 1, Math.floor((i + 0.5) * ordered.length / sampleSize));
    const item = ordered[index];
    if (item && item.malId !== null && !used.has(item.malId)) {
      selected.push(item);
      used.add(item.malId);
    }
  }
  return selected;
}

function featureSignals(labels: readonly string[]): string[] {
  const normalised = labels.map(normalise).filter(Boolean);
  return Object.entries(FEATURES).filter(([, terms]) =>
    normalised.some(label => terms.some(term => label === normalise(term) || label.includes(normalise(term))))
  ).map(([feature]) => feature);
}
function labelsOf(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return values.flatMap(value => value && typeof value.name === "string" ? [value.name] :
    value && typeof value.title === "string" ? [value.title] : []);
}
function synopsisPresent(value: unknown): boolean {
  return typeof value === "string" && value.replace(/<[^>]*>/g, " ").trim().length > 0;
}
function emptyStats() {
  return { attempted: 0, matched: 0, notFound: 0, errors: 0, skippedAfterCircuitOpen: 0, synopsisPresent: 0, backgroundPresent: 0, genreOrThemePresent: 0,
    featureCandidateCounts: Object.fromEntries(Object.keys(FEATURES).map(key => [key, 0])) as Record<string, number> };
}
function addSignals(stats: ReturnType<typeof emptyStats>, labels: string[]) {
  for (const feature of featureSignals(labels)) stats.featureCandidateCounts[feature] += 1;
}

async function run(): Promise<void> {
  const argv = process.argv.slice(2);
  const snapshotArg = argv.find(value => value.startsWith("--snapshot="))?.slice("--snapshot=".length);
  const sampleArg = Number(argv.find(value => value.startsWith("--sample-size="))?.split("=")[1] ?? 100);
  const outputArg = argv.find(value => value.startsWith("--output="))?.slice("--output=".length);
  if (!snapshotArg) throw new Error("--snapshot=<frozen AniList snapshot path> is required");
  if (!Number.isInteger(sampleArg) || sampleArg < 10 || sampleArg > 500) throw new RangeError("--sample-size must be an integer from 10 to 500");
  const snapshotPath = resolve(process.cwd(), snapshotArg);
  const snapshot = JSON.parse(await readFile(snapshotPath, "utf8")) as Snapshot;
  if (!Array.isArray(snapshot.items) || !snapshot.snapshotId) throw new TypeError("Invalid AniList benchmark snapshot");
  const sample = selectSample(snapshot.items, sampleArg);
  if (sample.length < 10) throw new Error("Fewer than 10 sampled titles have MAL IDs; provider comparison is not meaningful");

  const baseline = emptyStats();
  const tenrai = emptyStats();
  const kitsu = emptyStats();
  const aniMap = Object.assign(emptyStats(), {
    anidbAttempted: 0, anidbMatched: 0, anidbErrors: 0, anidbSynopsisPresent: 0, anidbTagPresent: 0, anidbTagObservationCount: 0,
    annAttempted: 0, annMatched: 0, annErrors: 0, annSynopsisPresent: 0, annGenreThemePresent: 0,
    annAbsent: 0, annPresentUpstream: 0, annUpstreamStatusUnknown: 0,
    annSynopsisPresentUpstream: 0, annGenreThemePresentUpstream: 0,
  });
  const records: Json[] = [];
  let tenraiConsecutiveErrors = 0;
  let kitsuConsecutiveErrors = 0;
  let tenraiCircuitOpen = false;
  let kitsuCircuitOpen = false;
  let aniMapConsecutiveErrors = 0;
  let aniMapCircuitOpen = false;
  for (const item of sample) {
    const malId = item.malId as number;
    const anilistLabels = (item.tags ?? []).filter(tag => tag && tag.isAdult === false && tag.isGeneralSpoiler === false && tag.isMediaSpoiler === false)
      .map(tag => tag!.name);
    baseline.attempted += 1;
    baseline.matched += 1;
    if (synopsisPresent(item.description)) baseline.synopsisPresent += 1;
    if (anilistLabels.length) baseline.genreOrThemePresent += 1;
    addSignals(baseline, anilistLabels);

    const row: Json = { malId, title: item.titles.preferred ?? item.titles.english ?? item.titles.romaji ?? `MAL ${malId}`,
      anilist: { synopsis: synopsisPresent(item.description), safeTagCount: anilistLabels.length, featureSignals: featureSignals(anilistLabels) } };

    if (tenraiCircuitOpen) {
      tenrai.skippedAfterCircuitOpen += 1;
      row.tenrai = { matched: false, skipped: true, reason: "provider-circuit-open" };
    } else {
      await sleep(1_100); // Tenrai public limit: 120 requests/minute and 4 requests/second.
      try {
        tenrai.attempted += 1;
        const payload = await getJson(`https://api.tenrai.org/v1/anime/${malId}/full`, "Tenrai", { accept: "application/json", "user-agent": "AnimeNexusMetadataCoverageBenchmark/1.0" });
        tenraiConsecutiveErrors = 0;
        if (payload.__notFound || !payload.data) {
          tenrai.notFound += 1; row.tenrai = { matched: false };
        } else {
          const data = payload.data as Json;
          const genres = labelsOf(data.genres);
          const themes = labelsOf(data.themes);
          const demographics = labelsOf(data.demographics);
          const labels = [...genres, ...themes, ...demographics];
          tenrai.matched += 1;
          if (synopsisPresent(data.synopsis)) tenrai.synopsisPresent += 1;
          if (synopsisPresent(data.background)) tenrai.backgroundPresent += 1;
          if (labels.length) tenrai.genreOrThemePresent += 1;
          addSignals(tenrai, [...themes, ...demographics]);
          row.tenrai = { matched: true, synopsis: synopsisPresent(data.synopsis), background: synopsisPresent(data.background),
            genres, themes, demographics, featureSignals: featureSignals([...themes, ...demographics]) };
        }
      } catch (error) {
        tenrai.errors += 1;
        tenraiConsecutiveErrors += 1;
        if (tenraiConsecutiveErrors >= 3) tenraiCircuitOpen = true;
        row.tenrai = { matched: false, error: error instanceof Error ? error.message : String(error),
          circuitOpened: tenraiCircuitOpen };
      }
    }

    if (kitsuCircuitOpen) {
      kitsu.skippedAfterCircuitOpen += 1;
      row.kitsu = { matched: false, skipped: true, reason: "provider-circuit-open" };
    } else {
      await sleep(1_050); // Kitsu publishes no numeric limit; keep the crosswalk at one request/second.
      try {
        kitsu.attempted += 1;
        const params = new URLSearchParams();
        params.set("filter[externalSite]", "myanimelist/anime");
        params.set("filter[externalId]", String(malId));
        params.set("include", "item");
        const payload = await getJson(`https://kitsu.io/api/edge/mappings?${params.toString()}`, "Kitsu", {
          accept: "application/vnd.api+json", "content-type": "application/vnd.api+json", "user-agent": "AnimeNexusMetadataCoverageBenchmark/1.0"
        });
        const mapping = Array.isArray(payload.data) ? payload.data[0] : undefined;
        const itemData = mapping?.relationships?.item?.data;
        const itemId = itemData?.id;
        if (payload.__notFound || !itemId || itemData?.type !== "anime") {
          kitsuConsecutiveErrors = 0;
          kitsu.notFound += 1; row.kitsu = { matched: false };
        } else {
          await sleep(250);
          const animePayload = await getJson(`https://kitsu.io/api/edge/anime/${encodeURIComponent(String(itemId))}?include=categories`, "Kitsu anime", {
            accept: "application/vnd.api+json", "content-type": "application/vnd.api+json", "user-agent": "AnimeNexusMetadataCoverageBenchmark/1.0"
          });
          const anime = animePayload.data;
          if (!anime) throw new Error("Kitsu mapping resolved but anime detail was missing");
          kitsuConsecutiveErrors = 0;
          const attributes = anime.attributes ?? {};
          const categoryIds = new Set((anime.relationships?.categories?.data ?? []).map((entry: Json) => entry.id));
          const categories = (animePayload.included ?? []).filter((entry: Json) => entry.type === "categories" && categoryIds.has(entry.id))
            .map((entry: Json) => entry.attributes?.title ?? entry.attributes?.slug).filter((value: unknown): value is string => typeof value === "string");
          const labels = categories;
          kitsu.matched += 1;
          if (synopsisPresent(attributes.synopsis) || synopsisPresent(attributes.description)) kitsu.synopsisPresent += 1;
          if (labels.length) kitsu.genreOrThemePresent += 1;
          addSignals(kitsu, labels);
          row.kitsu = { matched: true, synopsis: synopsisPresent(attributes.synopsis) || synopsisPresent(attributes.description),
            categoryCount: categories.length, categories, subtype: attributes.subtype ?? null, status: attributes.status ?? null };
          row.kitsu.featureSignals = featureSignals(labels);
        }
      } catch (error) {
        kitsu.errors += 1;
        kitsuConsecutiveErrors += 1;
        if (kitsuConsecutiveErrors >= 3) kitsuCircuitOpen = true;
        row.kitsu = { matched: false, error: error instanceof Error ? error.message : String(error),
          circuitOpened: kitsuCircuitOpen };
      }
    }
    if (aniMapCircuitOpen) {
      aniMap.skippedAfterCircuitOpen += 1;
      row.animap = { matched: false, skipped: true, reason: "provider-circuit-open" };
    } else {
      try {
        await sleep(250);
        aniMap.attempted += 1;
        const mapPayload = await getJson(`https://animap.id/api/v1/map/mal/${malId}`, "AniMap", {
          accept: "application/json", "user-agent": "AnimeNexusMetadataCoverageBenchmark/1.0"
        });
        const mapping = Array.isArray(mapPayload) ? mapPayload[0] : mapPayload;
        if (mapPayload.__notFound || !mapping || !Array.isArray(mapping.sources)) {
          aniMap.notFound += 1;
          row.animap = { matched: false };
          aniMapConsecutiveErrors = 0;
        } else {
          aniMap.matched += 1;
          aniMapConsecutiveErrors = 0;
          const sources = mapping.sources as string[];
          const idFrom = (pattern: RegExp) => {
            for (const source of sources) {
              const match = source.match(pattern);
              if (match?.[1]) return Number(match[1]);
            }
            return null;
          };
          const anidbId = idFrom(/anidb\.net\/anime\/(\d+)/i);
          const annId = idFrom(/animenewsnetwork\.com\/encyclopedia\/anime\.php\?id=(\d+)/i);
          const sourceIds = { anidbId, annId };
          let anidb: Json | null = null;
          let ann: Json | null = null;
          if (anidbId) {
            await sleep(250);
            aniMap.anidbAttempted += 1;
            try {
              const result = await getJson(`https://animap.id/api/anidb/${anidbId}`, "AniMap/AniDB", {
                accept: "application/json", "user-agent": "AnimeNexusMetadataCoverageBenchmark/1.0"
              });
              if (!result.__notFound) { anidb = result; aniMap.anidbMatched += 1; }
            } catch (error) {
              aniMap.anidbErrors += 1;
              row.animapAnidbError = error instanceof Error ? error.message : String(error);
            }
          }
          if (annId) {
            await sleep(250);
            aniMap.annAttempted += 1;
            try {
              const result = await getJson(`https://animap.id/api/ann/${annId}`, "AniMap/ANN", {
                accept: "application/json", "user-agent": "AnimeNexusMetadataCoverageBenchmark/1.0"
              });
              if (!result.__notFound) {
                ann = result;
                aniMap.annMatched += 1;
                if (result.absent === true) aniMap.annAbsent += 1;
                else if (result.absent === false) aniMap.annPresentUpstream += 1;
                else aniMap.annUpstreamStatusUnknown += 1;
              }
            } catch (error) {
              aniMap.annErrors += 1;
              row.animapAnnError = error instanceof Error ? error.message : String(error);
            }
          }
          const anidbTagsRaw: unknown = anidb?.tags;
          const anidbTags = Array.isArray(anidbTagsRaw) ? anidbTagsRaw
            .filter((tag: Json) => typeof tag?.name === "string")
            .map((tag: Json) => ({ name: tag.name, weight: Number.isFinite(tag.weight) ? tag.weight : null })) : [];
          const annGenresRaw: unknown = ann?.genres;
          const annThemesRaw: unknown = ann?.themes;
          const annGenres = Array.isArray(annGenresRaw) ? annGenresRaw.filter((label: unknown) => typeof label === "string") : [];
          const annThemes = Array.isArray(annThemesRaw) ? annThemesRaw.filter((label: unknown) => typeof label === "string") : [];
          const anidbLabels = anidbTags.map((tag: Json) => tag.name as string);
          const annLabels = [...annGenres, ...annThemes] as string[];
          const allLabels = [...anidbLabels, ...annLabels];
          const anidbHasSynopsis = synopsisPresent(anidb?.description);
          const annHasSynopsis = synopsisPresent(ann?.plot_summary);
          if (anidbHasSynopsis || annHasSynopsis) aniMap.synopsisPresent += 1;
          if (anidbHasSynopsis) aniMap.anidbSynopsisPresent += 1;
          if (annHasSynopsis) aniMap.annSynopsisPresent += 1;
          if (anidbTags.length) aniMap.anidbTagPresent += 1;
          aniMap.anidbTagObservationCount += anidbTags.length;
          if (annLabels.length) aniMap.annGenreThemePresent += 1;
          const annIsPresentUpstream = ann?.absent === false;
          if (annIsPresentUpstream && annHasSynopsis) aniMap.annSynopsisPresentUpstream += 1;
          if (annIsPresentUpstream && annLabels.length) aniMap.annGenreThemePresentUpstream += 1;
          if (allLabels.length) aniMap.genreOrThemePresent += 1;
          addSignals(aniMap, allLabels);
          row.animap = {
            matched: true,
            sourceIds,
            anidb: anidb ? { synopsis: anidbHasSynopsis, restricted: anidb.restricted === true, tags: anidbTags,
              featureSignals: featureSignals(anidbLabels) } : null,
            ann: ann ? { synopsis: annHasSynopsis, genres: annGenres, themes: annThemes,
              upstreamStatus: ann.absent === true ? "absent" : ann.absent === false ? "present" : "unknown",
              upstreamAbsentAt: typeof ann.absent_at === "string" ? ann.absent_at : null,
              featureSignals: featureSignals(annLabels) } : null,
            combinedFeatureSignals: featureSignals(allLabels),
          };
        }
      } catch (error) {
        aniMap.errors += 1;
        aniMapConsecutiveErrors += 1;
        if (aniMapConsecutiveErrors >= 3) aniMapCircuitOpen = true;
        row.animap = { matched: false, error: error instanceof Error ? error.message : String(error),
          circuitOpened: aniMapCircuitOpen };
      }
    }
    records.push(row);
    process.stdout.write(`Compared ${records.length}/${sample.length} (MAL ${malId})\n`);
  }

  const rate = (value: number, denominator: number) => denominator ? Number((value / denominator).toFixed(4)) : 0;
  const summarise = (stats: ReturnType<typeof emptyStats>) => ({
    ...stats,
    matchRate: rate(stats.matched, stats.attempted),
    synopsisRateOfMatched: rate(stats.synopsisPresent, stats.matched),
    backgroundRateOfMatched: rate(stats.backgroundPresent, stats.matched),
    structuredLabelRateOfMatched: rate(stats.genreOrThemePresent, stats.matched),
    featureRatesOfMatched: Object.fromEntries(Object.entries(stats.featureCandidateCounts).map(([key, value]) => [key, rate(value, stats.matched)])),
  });
  const report = {
    schemaVersion: 1,
    reportType: "anime-metadata-provider-coverage-benchmark",
    createdAt: new Date().toISOString(),
    snapshot: { id: snapshot.snapshotId, capturedAt: snapshot.capturedAt, catalogueCount: snapshot.items.length },
    sample: { requested: sampleArg, matchedToMAL: sample.length, selection: "deterministic systematic sample across AniList popularity order", malIdCoverageOfCatalogue: rate(snapshot.items.filter(item => Number.isSafeInteger(item.malId) && (item.malId ?? 0) > 0).length, snapshot.items.length) },
    providers: {
      anilist: { role: "baseline", stats: summarise(baseline) },
      tenrai: { role: "MAL-derived unofficial read API", documentation: "https://api.tenrai.org/documentation", stats: summarise(tenrai) },
      kitsu: { role: "independent catalogue and cross-source mapping", documentation: "https://hummingbird-me.github.io/api-docs/", stats: summarise(kitsu) },
      animap: { role: "cross-catalogue mapping with AniDB weighted tags and ANN themes/plot summaries",
        documentation: "https://animap.id/", stats: {
          ...summarise(aniMap),
          anidbSynopsisRateOfMatched: rate(aniMap.anidbSynopsisPresent, aniMap.anidbMatched),
          anidbTagRateOfMatched: rate(aniMap.anidbTagPresent, aniMap.anidbMatched),
          annSynopsisRateOfMatched: rate(aniMap.annSynopsisPresent, aniMap.annMatched),
          annGenreThemeRateOfMatched: rate(aniMap.annGenreThemePresent, aniMap.annMatched),
          annPresentUpstreamRateOfRetrieved: rate(aniMap.annPresentUpstream, aniMap.annMatched),
          annSynopsisRateOfPresentUpstream: rate(aniMap.annSynopsisPresentUpstream, aniMap.annPresentUpstream),
          annGenreThemeRateOfPresentUpstream: rate(aniMap.annGenreThemePresentUpstream, aniMap.annPresentUpstream),
        } },
    },
    methodology: {
      features: Object.keys(FEATURES),
      note: "Feature signals are exact/substring matches against provider taxonomy labels, not validated semantic judgements. Counts indicate metadata availability only, not recommendation truth.",
      privacy: "Synopsis and background text are inspected in memory but never written to this report. Only presence flags, taxonomy labels, counts and match status are retained.",
      caveats: ["Tenrai is an unofficial MAL-compatible API; its data remains owned by the respective data owners.", "Kitsu coverage is conditional on its MAL crosswalk.", "AniDB data is surfaced through AniMap's cached read API; AniDB's CC BY-NC-SA 4.0 licence requires a separate production licensing review.", "AniMap is actively developed and serves stored snapshots; endpoint availability and freshness must be monitored.", "ANN detail responses can represent archived records; annMatched counts retrievable cached records, while annPresentUpstream excludes records with absent=true and unknown absence status.", "This is a pilot sample, not a full-catalogue coverage claim."]
    },
    providerAvailability: { tenraiCircuitOpen, kitsuCircuitOpen, aniMapCircuitOpen, circuitBreakerThreshold: 3, requestTimeoutMs: 10_000, maxAttemptsPerRequest: 2 },
    records,
  };
  const outputPath = resolve(process.cwd(), outputArg ?? "data/benchmarks/metadata-provider-results/metadata-provider-coverage-report.json");
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(report, null, 2) + "\n", { encoding: "utf8", flag: "wx" });
  process.stdout.write(`\nMetadata coverage report: ${outputPath}\nSample: ${sample.length}\nTenrai matches: ${tenrai.matched}/${tenrai.attempted}; Kitsu matches: ${kitsu.matched}/${kitsu.attempted}; AniMap matches: ${aniMap.matched}/${aniMap.attempted} (AniDB ${aniMap.anidbMatched}/${aniMap.anidbAttempted}, ANN ${aniMap.annMatched}/${aniMap.annAttempted})\n`);
}
run().catch(error => { process.stderr.write(`Metadata coverage benchmark failed: ${error instanceof Error ? error.message : String(error)}\n`); process.exitCode = 1; });
