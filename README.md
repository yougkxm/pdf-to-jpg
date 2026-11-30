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

## Verified on 2026-11-30 (live site)

See `../evidence-2026-11-30/pdf-to-jpg-live.png` and `work/evidence-2026-11-30/pdf-to-jpg-record.md`
for the run: two-page sample converted, images downloaded, ZIP opened, and the network log checked
for third-party requests.
