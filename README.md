# pdf-to-jpg — free local PDF → JPG/PNG converter

Live: https://yougkxm.github.io/pdf-to-jpg/

A single static page (GitHub Pages, no build step) that converts PDF pages to JPG or PNG in the
browser. Written as a free search-intent tool that feeds the paid tools (`passport-photo-check`,
`$49 All-in-One Bundle`) through a UTM-tagged banner.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page markup, styles, copy, JSON-LD (WebApplication + FAQPage + BreadcrumbList) |
| `app.js` | All logic: file intake, pdf.js rendering, DPI/format/quality/page-range/size-limit options, ZIP |
| `pdf.min.js` | pdf.js 3.11.174 legacy build (Apache-2.0), self-hosted so no CDN request is needed |
| `pdf.worker.min.js` | pdf.js worker (same version) |
| `jszip.min.js` | JSZip 3.10.1 (MIT), used for "Download all as ZIP" |
| `sample-2page.pdf` | Two-page letter-size sample, generated with `make_sample.py` (pure stdlib) |
| `make_sample.py` | Generator for the sample PDF |
| `sitemap.xml`, `robots.txt`, `llms.txt` | SEO / AI-search entries for this repo's own path |

Files sit at the repository root because the repository is uploaded through the GitHub web
interface, which cannot keep sub-folders when several files are uploaded by hand.

## How the conversion works

1. `FileReader` reads the chosen PDF into an `ArrayBuffer`; a copy is handed to `pdf.js`
   (`getDocument`) because pdf.js transfers the buffer to its worker.
2. For each selected page: `viewport = page.getViewport({scale: dpi / 72})`, a canvas of that
   pixel size is filled white and `page.render()` paints into it.
3. Canvas guard: if a page would exceed 12,000 px on a side or 40 MP in total, the scale is
   reduced and the real DPI is displayed on the exported image.
4. `canvas.toBlob('image/jpeg', quality)` (or PNG). With "Max size per image" set, JPEG quality is
   lowered (binary search, floor 0.40) until the blob fits; if it never fits, the page is reported
   as still over the limit instead of silently passing.
5. Images are offered one by one and packed into a ZIP with JSZip (`STORE` — photos do not
   re-compress, and deflating them just costs time).

Nothing is sent anywhere: the page makes no request that carries the document, and it keeps
working after the visitor disconnects (all scripts are served from this repo).

## Verified on 2026-11-30 (live site, real browser, real PDF)

| Check | Result |
|---|---|
| Sample PDF load | `sample-2page.pdf · 2 pages · 3 KB`, Convert enabled |
| 150 DPI JPG | 2 images · 1275×1650 px · 118 KB / 39 KB (letter 8.5×11 in at 150 DPI) |
| 300 DPI JPG | 2 images · 2550×3300 px · 306 KB / 111 KB |
| Downloaded file (PIL) | 2550×3300, JFIF density **(300, 300)**, 169,543 bytes |
| 300 DPI + 240 KB cap | both images under the cap, no downscale needed |
| 300 DPI + 60 KB cap | p001 893×1155 → 105 DPI · 37 KB, p002 2040×2640 → 240 DPI · 47 KB, with the downscale stated in the status line |
| Page range `2` + PNG | one image `sample-2page-p002.png` · 2550×3300 · 183 KB |
| ZIP | `pdf-to-jpg-2026-11-30.zip`, 283,715 bytes, `pdf-to-jpg/` with both JPGs |
| Network | every request the page made was `yougkxm.github.io/pdf-to-jpg/*` — no CDN, no third party, no upload |

Full run notes (Korean): `work/evidence-2026-11-30/pdf-to-jpg-record.md`; screenshots in
`work/evidence-2026-11-30/pdf-to-jpg-*.png`.

## Maintenance notes

- Bump `?v=N` in the three `<script>` tags in `index.html` whenever `app.js` changes, otherwise
  returning visitors keep the cached script for up to 10 minutes (GitHub Pages sends
  `cache-control: max-age=600`).
- Deploys here were made through the GitHub web upload page because the GitHub CLI connection was
  not available; files sit at the repository root for that reason.
