# Shubhit Sardana — Academic Portfolio

Source repository for my personal academic website: **[shubhitsardana.github.io](https://shubhitsardana.github.io/)**.

Styled as an archival physics preprint, the site presents my research in nanohertz gravitational-wave astrophysics, pulsar timing arrays (PTAs), continuous gravitational waves, and standard-siren cosmology, alongside interactive canvas figures, my academic record, CV, research code repositories, and a publication archive synced with INSPIRE-HEP.

## Structure

- `index.html`, `supplementary.html` — Main manuscript and supplementary CV & code archive pages
- `css/` — Archival paper & dark observatory themes (`paper.css`, `animations.css`)
- `js/` — Interactive canvas simulations (`physics-canvas.js`), navigation/theming (`chrome.js`), and page controllers (`site.js`, `supplementary.js`)
- `data/` — Profile, research topics, timeline, code repositories, and publication metadata (`*.json`)
- `scripts/fetch-inspire.mjs` — Automated INSPIRE-HEP publication & citation sync (via `.github/workflows/deploy.yml`)

## License

See [LICENSE.txt](LICENSE.txt).
