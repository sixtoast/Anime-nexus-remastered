import type { CSSProperties } from "react";
import {
  selectArtworkLayout,
  type VisualProfile,
} from "@/lib/visual-layout";
import styles from "./adaptive-artwork.module.css";

interface AdaptiveArtworkProps {
  src: string;
  alt: string;
  title: string;
  eyebrow?: string;
  profile: VisualProfile;
  className?: string;
}

/**
 * Artwork-led title frame. Layout is selected from a precomputed local
 * VisualProfile; this component performs no image analysis or AI inference.
 */
export function AdaptiveArtwork({
  src,
  alt,
  title,
  eyebrow,
  profile,
  className,
}: AdaptiveArtworkProps) {
  const decision = selectArtworkLayout(profile);
  const regionClass = decision.textRegion === "external"
    ? styles.external
    : styles[`region-${decision.textRegion}`];

  return (
    <figure
      className={[`adaptive-artwork`, styles.frame, className].filter(Boolean).join(" ")}
      data-layout={decision.layout}
      data-composition={profile.composition}
      style={{ "--artwork-confidence": decision.confidence } as CSSProperties}
    >
      <div className={styles.imageField}>
        <img className={styles.image} src={src} alt={alt} />
        <span className={styles.image-wash} aria-hidden="true" />
        {decision.textRegion !== "external" && (
          <figcaption className={[`adaptive-artwork-caption`, styles.caption, regionClass].join(" ")}>
            {eyebrow && <span className={styles.eyebrow}>{eyebrow}</span>}
            <span className={styles.title}>{title}</span>
          </figcaption>
        )}
      </div>
      {decision.textRegion === "external" && (
        <figcaption className={[`adaptive-artwork-caption`, styles.sidecar].join(" ")}>
          {eyebrow && <span className={styles.eyebrow}>{eyebrow}</span>}
          <span className={styles.title}>{title}</span>
        </figcaption>
      )}
      <span className={styles.decision} aria-hidden="true">
        {decision.layout.replaceAll("-", " ")}
      </span>
    </figure>
  );
}
