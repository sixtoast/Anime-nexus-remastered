import styles from "./adaptive-artwork.module.css";
import { selectArtworkLayout } from "@/lib/visual-layout";
import type { ArtworkResolution } from "@/lib/catalogue-artwork";

interface ApprovedArtworkProps {
  artwork: Extract<ArtworkResolution, { status: "approved" }>;
  title: string;
  eyebrow?: string;
}

const REGION_CLASS: Record<string, string> = {
  left: styles["region-left"],
  right: styles["region-right"],
  top: styles["region-top"],
  bottom: styles["region-bottom"],
  centre: styles["region-centre"],
};

export function ApprovedArtwork({ artwork, title, eyebrow = "ANIME NEXUS / WORLD ENTRY" }: ApprovedArtworkProps) {
  const decision = selectArtworkLayout(artwork.profile);
  const copyInsideArtwork = decision.textRegion !== "external";

  return (
    <figure className={styles.frame} data-layout={decision.layout} data-artwork-role={artwork.role}>
      <div className={styles.imageField}>
        <img className={styles.image} src={artwork.src} alt={artwork.alt} loading="eager" />
        {copyInsideArtwork && (
          <>
            <div className={styles["image-wash"]} aria-hidden="true" />
            <figcaption className={`${styles.caption} ${REGION_CLASS[decision.textRegion] ?? ""}`}>
              <span className={styles.eyebrow}>{eyebrow}</span>
              <strong className={styles.title}>{title}</strong>
            </figcaption>
          </>
        )}
        <span className={styles.decision} aria-hidden="true">{decision.layout}</span>
      </div>
      {!copyInsideArtwork && (
        <figcaption className={styles.sidecar}>
          <span className={styles.eyebrow}>{eyebrow}</span>
          <strong className={styles.title}>{title}</strong>
        </figcaption>
      )}
    </figure>
  );
}
