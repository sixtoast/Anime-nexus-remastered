import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAnimeDetail } from "@/lib/anime-catalogue";
import { getAnimeArtwork } from "@/lib/anime-artwork-loader";
import { ApprovedArtwork } from "@/components/anime/approved-artwork";

interface PageProps {
  params: Promise<{ id: string }>;
}

function display(value: string | number | null | undefined, fallback = "Not listed"): string {
  return value === null || value === undefined || value === "" ? fallback : String(value);
}

function formatLabel(value: string | null): string {
  if (!value) return "Not listed";
  return value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const result = await getAnimeDetail(Number(id));
  if (result.status !== "ok") return { title: "Anime unavailable — Anime Nexus" };
  const title = result.record.titles.preferred.value ?? "Anime";
  return {
    title: `${title} — Anime Nexus`,
    description: result.record.synopsis.value?.replace(/<[^>]*>/g, "").slice(0, 155) ?? `Explore ${title} on Anime Nexus.`,
  };
}

export default async function AnimeDetailPage({ params }: PageProps) {
  const { id } = await params;
  const result = await getAnimeDetail(Number(id));

  if (result.status === "not-found") notFound();

  if (result.status === "unavailable") {
    const message = result.reason === "rate-limited"
      ? "The catalogue is receiving too many requests. Give it a moment and try again."
      : "The catalogue is temporarily unavailable. Your place is still here; try again shortly.";
    return (
      <main className="anime-page anime-state-page">
        <header className="anime-topbar"><Link href="/" className="anime-wordmark">NEXUS<span> / ANIME</span></Link><span>CATALOGUE CONNECTION</span></header>
        <section className="anime-state"><p className="anime-kicker">A MOMENTARY INTERRUPTION</p><h1>The archive is<br /><em>out of reach.</em></h1><p>{message}</p><Link href="/" className="anime-back-link">Return to the beginning ↗</Link></section>
      </main>
    );
  }

  const anime = result.record;
  const title = anime.titles.preferred.value ?? anime.titles.romaji.value ?? "Untitled anime";
  const accent = /^#[0-9a-f]{6}$/i.test(anime.providerCoverAccent.value ?? "")
    ? anime.providerCoverAccent.value!
    : "#a9a88b";
  const visibleTags = (anime.tags.value ?? []).filter((tag) => !tag.isAdult && !tag.isGeneralSpoiler && !tag.isMediaSpoiler).slice(0, 8);
  const safeGenres = anime.genres.value ?? [];
  const studioNames = anime.studios.value ?? [];
  const score = anime.averageScore.value;
  const approvedArtwork = await getAnimeArtwork(anime.identity.anilistId);

  return (
    <main className="anime-page" style={{ "--anime-accent": accent } as React.CSSProperties}>
      <header className="anime-topbar">
        <Link href="/" className="anime-wordmark">NEXUS<span> / ANIME</span></Link>
        <nav aria-label="Anime navigation"><a href="#overview">Overview</a><a href="#details">Details</a><a href="#connections">Connections</a></nav>
        <span className="anime-id">ANILIST / {anime.identity.anilistId}</span>
      </header>

      <section className="anime-entry" id="overview">
        <div className="anime-entry-grid">
          <div className="anime-entry-copy">
            <p className="anime-kicker"><span /> CATALOGUE ENTRY <b>/{String(anime.identity.anilistId).padStart(5, "0")}</b></p>
            <h1>{title}</h1>
            {anime.titles.native.value && <p className="anime-native-title" lang="ja">{anime.titles.native.value}</p>}
            <div className="anime-entry-meta">
              <span>{formatLabel(anime.format.value)}</span><i />
              <span>{formatLabel(anime.status.value)}</span><i />
              <span>{display(anime.seasonYear.value)}</span>
            </div>
            <div className="anime-entry-actions"><a href="#details">Explore this story <span>↓</span></a><a href={anime.sourceUrl} target="_blank" rel="noreferrer">AniList source ↗</a></div>
          </div>
          {approvedArtwork ? (
            <ApprovedArtwork artwork={approvedArtwork} title={title} />
          ) : (
            <div className="anime-entry-art" aria-label="Artwork unavailable until a local asset passes rights and spoiler review">
              <div className="anime-art-orbit orbit-one" /><div className="anime-art-orbit orbit-two" />
              <div className="anime-art-index">N / {String(anime.identity.anilistId).padStart(5, "0")}</div>
              <div className="anime-art-glyph">{title.slice(0, 1).toUpperCase()}</div>
              <div className="anime-art-caption"><span>WORLD ENTRY</span><span>ARTWORK PENDING REVIEW</span></div>
            </div>
          )}
        </div>
        <div className="anime-entry-edge"><span>ANIME NEXUS REMASTERED</span><span>01 — THE ENTRY POINT</span></div>
      </section>

      <section className="anime-overview" id="details">
        <div className="anime-section-index"><span>01 / THE STORY</span><span>CATALOGUE SYNOPSIS</span></div>
        <div className="anime-overview-grid">
          <div><p className="anime-kicker">A PLACE TO BEGIN</p><h2>What this story<br /><em>is about.</em></h2></div>
          <div className="anime-synopsis">{anime.synopsis.value
            ? <p>{anime.synopsis.value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()}</p>
            : <p className="anime-missing">No synopsis has been supplied by the catalogue.</p>}
            <span className="anime-provenance">SYNOPSIS · ANILIST CATALOGUE</span>
          </div>
        </div>
      </section>

      <section className="anime-facts">
        <div className="anime-section-index"><span>02 / THE RECORD</span><span>KNOWN DETAILS, NOT ASSUMPTIONS</span></div>
        <div className="anime-facts-grid">
          <div className="anime-fact"><span>FORMAT</span><strong>{formatLabel(anime.format.value)}</strong></div>
          <div className="anime-fact"><span>EPISODES</span><strong>{display(anime.episodes.value)}</strong></div>
          <div className="anime-fact"><span>RUNTIME</span><strong>{anime.episodeDurationMinutes.value ? `${anime.episodeDurationMinutes.value} min` : "Not listed"}</strong></div>
          <div className="anime-fact"><span>RELEASE STATUS</span><strong>{formatLabel(anime.status.value)}</strong></div>
          <div className="anime-fact"><span>FIRST AIRED</span><strong>{display(anime.startDate.value)}</strong></div>
          <div className="anime-fact"><span>AVERAGE SCORE</span><strong>{score === null ? "Not listed" : `${(score / 10).toFixed(1)} / 10`}</strong></div>
          <div className="anime-fact"><span>MAIN STUDIOS</span><strong>{studioNames.length ? studioNames.join(", ") : "Not listed"}</strong></div>
          <div className="anime-fact"><span>SEASON</span><strong>{[formatLabel(anime.season.value), anime.seasonYear.value].filter((part) => part !== "Not listed").join(" ") || "Not listed"}</strong></div>
        </div>
        <p className="anime-data-note">Catalogue fields are provider facts. Missing values are left unknown rather than inferred.</p>
      </section>

      <section className="anime-signals">
        <div className="anime-section-index"><span>03 / THEMES & GENRES</span><span>PROVIDER LABELS</span></div>
        <div className="anime-signals-grid">
          <div><p className="anime-kicker">GENRES</p><h2>Catalogue<br /><em>categories.</em></h2></div>
          <div className="anime-chip-groups">
            <div className="anime-chip-row"><span>GENRES</span><div>{safeGenres.length ? safeGenres.map((genre) => <span className="anime-chip" key={genre}>{genre}</span>) : <span className="anime-missing">No genre data</span>}</div></div>
            <div className="anime-chip-row"><span>SELECTED TAGS</span><div>{visibleTags.length ? visibleTags.map((tag) => <span className="anime-chip" key={tag.id}>{tag.name}</span>) : <span className="anime-missing">No non-spoiler tags available</span>}</div></div>
            <p className="anime-data-note">These are AniList catalogue labels, not a verified emotional or psychological profile.</p>
          </div>
        </div>
      </section>

      <section className="anime-connections" id="connections">
        <div className="anime-section-index"><span>04 / THE WIDER STORY</span><span>FRANCHISE CONNECTIONS</span></div>
        <div className="anime-connections-heading"><h2>Stories rarely<br /><em>stand alone.</em></h2><p>Related entries from the catalogue. Relationship labels are preserved as supplied by AniList.</p></div>
        {anime.relations.value?.length ? <div className="anime-relations">{anime.relations.value.map((relation) => <Link href={`/anime/${relation.id}`} key={`${relation.id}-${relation.relationType}`}><span>{formatLabel(relation.relationType)}</span><strong>{relation.title}</strong><small>{formatLabel(relation.format)}</small><b>↗</b></Link>)}</div> : <p className="anime-missing">No related entries are listed for this title.</p>}
      </section>

      <footer className="anime-footer"><Link href="/">ANIME NEXUS<span> / REMASTERED</span></Link><span>THE STORY CONTINUES BEYOND THE CREDITS.</span><a href="#overview">BACK TO ENTRY ↑</a></footer>
    </main>
  );
}
