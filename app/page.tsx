import { ArrowRight, Compass, LibraryBig, Search, Sparkles } from "lucide-react";

const destinations = [
  { label: "Discover", href: "#discover", icon: Compass },
  { label: "My Library", href: "#library", icon: LibraryBig },
  { label: "Recommendations", href: "#recommendations", icon: Sparkles },
];

export default function HomePage() {
  return (
    <main className="site-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Anime Nexus Remastered home">
          <span className="brand-mark">N</span>
          <span>ANIME NEXUS <b>REMASTERED</b></span>
        </a>
        <nav className="desktop-nav" aria-label="Main navigation">
          {destinations.map(({ label, href }) => <a href={href} key={label}>{label}</a>)}
        </nav>
        <div className="top-actions">
          <button className="icon-button" aria-label="Search"><Search size={18} /></button>
          <a className="sign-in" href="#account">Sign in <ArrowRight size={15} /></a>
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow"><span className="eyebrow-dot" /> THE NEXT CHAPTER</span>
          <h1>Find the anime<br />that <em>stays with you.</em></h1>
          <p>A more thoughtful way to discover, track and explore anime. Built around what you love, not just what is popular.</p>
          <div className="hero-actions">
            <a className="primary-button" href="#discover">Explore anime <ArrowRight size={17} /></a>
            <a className="text-link" href="#recommendations">How recommendations work</a>
          </div>
        </div>
        <div className="hero-art" aria-label="Abstract layered artwork">
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
          <div className="art-core"><span>N</span></div>
          <div className="art-caption"><span>01 / DISCOVERY</span><span>Curiosity, refined.</span></div>
        </div>
      </section>

      <section className="intro-row" id="discover">
        <div><span className="section-kicker">A CLEANER WAY FORWARD</span><h2>Your anime life,<br />all in one place.</h2></div>
        <p>From the first episode to the final credits, keep your library organised and find your next favourite without fighting the interface.</p>
      </section>

      <section className="feature-grid">
        <article className="feature-card" id="library"><span className="feature-number">01</span><LibraryBig size={21} /><h3>Your library</h3><p>Keep your watchlist, progress and completed series together.</p></article>
        <article className="feature-card" id="recommendations"><span className="feature-number">02</span><Sparkles size={21} /><h3>Recommendations with reasons</h3><p>Discover titles through a system that can explain what fits and where its confidence ends.</p></article>
        <article className="feature-card"><span className="feature-number">03</span><Compass size={21} /><h3>Explore with intention</h3><p>Browse by mood, format, season and the kind of experience you want next.</p></article>
      </section>

      <footer><span>ANIME NEXUS REMASTERED</span><span>Built for better discoveries.</span></footer>
    </main>
  );
}
