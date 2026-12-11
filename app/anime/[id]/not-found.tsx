import Link from "next/link";

export default function AnimeNotFound() {
  return (
    <main className="anime-page anime-state-page">
      <header className="anime-topbar"><Link href="/" className="anime-wordmark">NEXUS<span> / ANIME</span></Link><span>CATALOGUE ENTRY</span></header>
      <section className="anime-state"><p className="anime-kicker">NO MATCHING RECORD</p><h1>This entry<br /><em>doesn't exist.</em></h1><p>We could not find an anime with that AniList ID.</p><Link href="/" className="anime-back-link">Return to the beginning ↗</Link></section>
    </main>
  );
}
