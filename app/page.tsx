import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Compass,
  Layers3,
  Search,
  Sparkles,
} from "lucide-react";

const paths = [
  { number: "01", title: "By feeling", detail: "Find a story that meets the mood you're in.", icon: Sparkles },
  { number: "02", title: "By world", detail: "Move from familiar favourites into somewhere new.", icon: Compass },
  { number: "03", title: "By connection", detail: "Follow the characters, themes and ideas that stay with you.", icon: Layers3 },
];

export default function HomePage() {
  return (
    <main className="page-shell">
      <header className="masthead">
        <a className="wordmark" href="/" aria-label="Anime Nexus home">
          <span className="wordmark-symbol">N<span>·</span></span>
          <span className="wordmark-type">ANIME NEXUS<small>REMASTERED</small></span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <a href="#discover">Discover</a>
          <a href="#approach">The approach</a>
          <a href="#library">Your library</a>
        </nav>
        <a className="masthead-action" href="#discover"><span>Start exploring</span><ArrowUpRight size={15} /></a>
      </header>

      <section className="opening" aria-labelledby="opening-title">
        <div className="opening-copy">
          <p className="overline"><span className="overline-rule" /> A different way into anime <span className="overline-index">/ 001</span></p>
          <h1 id="opening-title">Stories don't<br />end at the <i>credits.</i></h1>
          <p className="opening-description">Find the worlds you want to stay in. Discover stories through what moves you, keep track of what matters, and make every next watch feel intentional.</p>
          <div className="opening-links">
            <a className="button-light" href="#discover">Enter the catalogue <ArrowUpRight size={17} /></a>
            <a className="quiet-link" href="#approach">What makes Nexus different <ArrowDownRight size={15} /></a>
          </div>
          <div className="opening-footnote"><span>DISCOVERY, WITHOUT THE NOISE</span><span>BUILT AROUND YOUR TASTE</span></div>
        </div>

        <div className="opening-scene" role="img" aria-label="An abstract, layered twilight landscape representing the worlds waiting to be discovered">
          <div className="scene-grain" />
          <div className="scene-sun" />
          <div className="scene-ring scene-ring-one" />
          <div className="scene-ring scene-ring-two" />
          <div className="scene-mountain mountain-back" />
          <div className="scene-mountain mountain-mid" />
          <div className="scene-mountain mountain-front" />
          <div className="scene-path" />
          <div className="scene-coordinate">35° 41' 22.2&quot; N<br />139° 41' 30.1&quot; E</div>
          <div className="scene-label"><span>THE FIRST FRAME</span><span>01 — 04</span></div>
          <div className="scene-stamp">N<span>/</span>X</div>
        </div>
        <div className="opening-side-note">A catalogue is a map. A good discovery is a door.</div>
      </section>

      <section className="manifesto" id="approach">
        <div className="manifesto-index"><span>THE NEXUS IDEA</span><span>02 / 04</span></div>
        <div className="manifesto-main">
          <p className="section-label">MORE THAN A LIST</p>
          <h2>Less scrolling.<br /><em>More feeling.</em></h2>
        </div>
        <div className="manifesto-aside">
          <p>Anime discovery has become a wall of scores, genres and endless rows. Nexus takes a different route: start with the experience you're looking for, then give you the context to choose well.</p>
          <a className="underlined-link" href="#discover">Explore the thinking <ArrowUpRight size={14} /></a>
        </div>
      </section>

      <section className="discovery" id="discover">
        <div className="discovery-heading">
          <div><p className="section-label">A BETTER WAY TO FIND YOUR NEXT</p><h2>Where do you<br /><em>want to go?</em></h2></div>
          <p className="discovery-intro">Not every day calls for the same story. Start with what you're drawn to, not just what's trending.</p>
        </div>
        <div className="discovery-paths">
          {paths.map(({ number, title, detail, icon: Icon }) => (
            <a className="path-item" href="#library" key={number}>
              <span className="path-number">{number}</span>
              <span className="path-icon"><Icon size={19} strokeWidth={1.5} /></span>
              <span className="path-copy"><strong>{title}</strong><small>{detail}</small></span>
              <ArrowUpRight className="path-arrow" size={18} />
            </a>
          ))}
        </div>
        <div className="discovery-bottom"><span>THREE WAYS IN. NO WRONG TURN.</span><span>SCROLL TO CONTINUE <ArrowDownRight size={13} /></span></div>
      </section>

      <section className="library-note" id="library">
        <div className="library-graphic" aria-hidden="true">
          <div className="library-orbit orbit-a" /><div className="library-orbit orbit-b" />
          <div className="library-ticket"><Bookmark size={18} /><span>YOUR STORY<br />IS STILL HERE</span><b>AN / 001</b></div>
        </div>
        <div className="library-copy">
          <p className="section-label">PICK UP WHERE YOU LEFT OFF</p>
          <h2>Your watchlist<br />should feel like <em>yours.</em></h2>
          <p>A considered home for the series you're watching, the ones you want to remember, and the next story waiting in the wings.</p>
          <span className="coming-note"><span /> PERSONAL LIBRARY — IN DEVELOPMENT</span>
        </div>
      </section>

      <footer className="site-footer">
        <a className="footer-mark" href="/">ANIME NEXUS<span>®</span></a>
        <span>Find the worlds you want to stay in.</span>
        <a href="#top" onClick={(event) => { event.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }}>BACK TO THE BEGINNING ↑</a>
      </footer>
    </main>
  );
}
