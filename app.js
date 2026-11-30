/* PDF → JPG / PNG converter — 100% client side.
   pdf.js renders each page to a canvas; the canvas blob is what the user downloads.
   No network request carries the file: the document never leaves this page. */
(function () {
  'use strict';

  var MAX_DIM = 12000;          // per-side canvas limit kept well inside browser limits
  var MAX_PIXELS = 40000000;    // ~40 MP: keeps memory sane while allowing 600 DPI A4

  pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    files: [],
    results: [],
    dpi: 150,
    fmt: 'jpeg',
    quality: 92,
    busy: false,
    cancel: false,
    seq: 0
  };

  var DPI_HINTS = {
    72: '72 DPI — smallest files, screen preview only.',
    150: '150 DPI — good for screens, email and chat.',
    300: '300 DPI — the usual requirement for printing and document upload portals.',
    600: '600 DPI — photo specifications and high-quality print; large files and slower.'
  };

  /* ---------- helpers ---------- */
  function fmtBytes(n) {
    if (!n && n !== 0) return '';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }

  function setStatus(msg, kind) {
    var el = $('status');
    if (!msg) { el.className = 'status hidden'; el.textContent = ''; return; }
    el.className = 'status' + (kind ? ' ' + kind : '');
    el.textContent = msg;
  }

  function baseName(name) {
    return String(name).replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'document';
  }

  /* Page range: "1-3,5", "2-", "all". Returns null for all pages, or a Set. */
  function parseRange(text, pageCount) {
    var s = String(text || '').trim().toLowerCase();
    if (!s || s === 'all') return null;
    var out = new Set();
    s.split(',').forEach(function (part) {
      part = part.trim();
      if (!part) return;
      var m = part.match(/^(\d+)\s*(?:-\s*(\d*))?$/);
      if (!m) return;
      var a = parseInt(m[1], 10);
      var b = m[2] === undefined ? a : (m[2] === '' ? pageCount : parseInt(m[2], 10));
      if (!isFinite(a) || !isFinite(b)) return;
      if (a > b) { var t = a; a = b; b = t; }
      for (var i = Math.max(1, a); i <= Math.min(pageCount, b); i++) out.add(i);
    });
    return out.size ? out : null;
  }

  function selectedPages(file) {
    var set = parseRange($('pages').value, file.pages || 0);
    if (!set) {
      var all = [];
      for (var i = 1; i <= (file.pages || 0); i++) all.push(i);
      return all;
    }
    return Array.from(set).sort(function (a, b) { return a - b; });
  }

  function openDoc(bytes, password) {
    /* pdf.js transfers the buffer to its worker, so hand over a copy each time. */
    var params = { data: bytes.slice(0), isEvalSupported: false };
    if (password) params.password = password;
    return pdfjsLib.getDocument(params).promise;
  }

  /* ---------- file intake ---------- */
  function addFiles(list) {
    var files = Array.prototype.slice.call(list || []);
    var pending = 0;
    setStatus('');

    files.forEach(function (f) {
      if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
        setStatus('“' + f.name + '” is not a PDF and was skipped.', 'warn');
        return;
      }
      pending++;
      var item = { id: ++state.seq, name: f.name, size: f.size, bytes: null, pages: 0, password: '', error: '', source: f };
      state.files.push(item);
      var reader = new FileReader();
      reader.onload = function () {
        item.bytes = new Uint8Array(reader.result);
        openDoc(item.bytes).then(function (doc) {
          item.pages = doc.numPages;
          item.docReady = true;
          doc.destroy();
          renderFileList();
          updateEstimate();
        }).catch(function (err) {
          if (err && err.name === 'PasswordException') {
            item.needsPassword = true;
            item.error = 'Password needed';
          } else {
            item.error = (err && err.message) ? err.message : 'Could not read this PDF';
          }
          renderFileList();
          updateEstimate();
          done();
        });
        done();
      };
      reader.onerror = function () {
        item.error = 'Could not read the file';
        renderFileList();
        done();
      };
      reader.readAsArrayBuffer(item.source);
      function done() { pending--; if (pending <= 0) updateEstimate(); }
    });

    if (files.length) {
      renderFileList();
      updateEstimate();
    }
  }

  function renderFileList() {
    var wrap = $('filelist');
    if (!state.files.length) { wrap.classList.add('hidden'); wrap.innerHTML = ''; return; }
    wrap.classList.remove('hidden');
    wrap.innerHTML = '';
    state.files.forEach(function (f) {
      var row = document.createElement('div');
      row.className = 'frow';

      var nm = document.createElement('span');
      nm.className = 'nm';
      nm.textContent = f.name;
      row.appendChild(nm);

      var meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = f.error
        ? f.error
        : (f.pages ? f.pages + (f.pages === 1 ? ' page' : ' pages') + ' · ' + fmtBytes(f.size) : 'reading…');
      row.appendChild(meta);

      if (f.needsPassword) {
        var inp = document.createElement('input');
        inp.type = 'password';
        inp.className = 'pass';
        inp.placeholder = 'PDF password';
        inp.setAttribute('aria-label', 'Password for ' + f.name);
        inp.value = f.password;
        inp.addEventListener('input', function () { f.password = inp.value; });
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') convert(); });
        row.appendChild(inp);
      }

      var x = document.createElement('button');
      x.className = 'x';
      x.type = 'button';
      x.title = 'Remove';
      x.setAttribute('aria-label', 'Remove ' + f.name);
      x.textContent = '×';
      x.addEventListener('click', function () {
        state.files = state.files.filter(function (o) { return o.id !== f.id; });
        renderFileList();
        updateEstimate();
      });
      row.appendChild(x);

      wrap.appendChild(row);
    });
    $('convert').disabled = state.busy || !state.files.length;
  }

  function updateEstimate() {
    var total = 0;
    state.files.forEach(function (f) { if (f.pages) total += selectedPages(f).length; });
    var el = $('estimate');
    if (!total) { el.textContent = ''; return; }
    var files = state.files.length;
    el.textContent = files + (files === 1 ? ' file · ' : ' files · ') + total +
      (total === 1 ? ' page to convert' : ' pages to convert') + ' at ' + state.dpi + ' DPI';
  }

  /* ---------- encoding ---------- */
  function canvasToBlob(canvas, type, quality) {
    return new Promise(function (resolve) { canvas.toBlob(resolve, type, quality); });
  }

  /* Lower the JPEG quality until the image fits maxKB (or give up at 40). */
  function encodeWithLimit(canvas, type, quality, maxKB) {
    return canvasToBlob(canvas, type, quality).then(function (blob) {
      if (!blob || !maxKB || type !== 'image/jpeg' || blob.size <= maxKB * 1024) {
        return { blob: blob, quality: quality, capped: false };
      }
      var lo = 0.40, hi = quality, best = null, tries = 0;
      function step() {
        if (tries++ > 8) return Promise.resolve({ blob: best || blob, quality: quality, capped: !best });
        var mid = (lo + hi) / 2;
        return canvasToBlob(canvas, type, mid).then(function (b) {
          if (!b) return { blob: blob, quality: quality, capped: true };
          if (b.size <= maxKB * 1024) { best = b; hi = mid; } else { lo = mid; }
          return step();
        });
      }
      return step().then(function (r) {
        if (!best) {
          /* try the floor once, then report honestly */
          return canvasToBlob(canvas, type, 0.4).then(function (b) {
            if (b && b.size <= maxKB * 1024) return { blob: b, quality: 0.4, capped: false };
            return { blob: best || blob, quality: quality, capped: true };
          });
        }
        return r;
      });
    });
  }

  /* Canvas JPEGs carry no meaningful resolution, so a 300 DPI page would print at
     screen size. Write the chosen DPI into the JFIF header (units = inches). */
  function stampJpegDpi(blob, dpi) {
    return blob.arrayBuffer().then(function (buf) {
      var b = new Uint8Array(buf);
      if (b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return blob;
      var d = Math.min(65535, Math.max(1, Math.round(dpi)));
      /* find an existing JFIF APP0 within the first 64 KB */
      for (var i = 2; i < Math.min(b.length - 18, 65536); i++) {
        if (b[i] === 0xFF && b[i + 1] === 0xE0 && b[i + 4] === 0x4A && b[i + 5] === 0x46 && b[i + 6] === 0x49 && b[i + 7] === 0x46 && b[i + 8] === 0x00) {
          b[i + 11] = 1;
          b[i + 12] = d >> 8; b[i + 13] = d & 0xFF;
          b[i + 14] = d >> 8; b[i + 15] = d & 0xFF;
          return new Blob([b], { type: 'image/jpeg' });
        }
        if (b[i + 1] !== 0xFF) continue;
      }
      /* no JFIF segment: insert one right after SOI */
      var app0 = new Uint8Array([0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, d >> 8, d & 0xFF, d >> 8, d & 0xFF, 0x00, 0x00]);
      var out = new Uint8Array(b.length + app0.length);
      out.set(b.subarray(0, 2), 0);
      out.set(app0, 2);
      out.set(b.subarray(2), 2 + app0.length);
      return new Blob([out], { type: 'image/jpeg' });
    }).catch(function () { return blob; });
  }

  /* ---------- conversion ---------- */
  function convert() {
    if (state.busy || !state.files.length) return;

    var maxKB = parseInt(String($('maxkb').value).replace(/[^0-9]/g, ''), 10);
    if (!isFinite(maxKB) || maxKB <= 0) maxKB = 0;
    if (maxKB && state.fmt !== 'jpeg') {
      setStatus('A maximum file size needs JPG — PNG is lossless and cannot be squeezed. Convert as JPG to use the limit.', 'warn');
      maxKB = 0;
    }

    state.results.forEach(function (r) { if (r.url) URL.revokeObjectURL(r.url); });
    state.results = [];
    $('grid').innerHTML = '';
    $('result').classList.add('hidden');
    state.busy = true;
    state.cancel = false;
    $('convert').disabled = true;
    $('cancel').classList.remove('hidden');
    $('progwrap').classList.remove('hidden');
    $('progbar').style.width = '0%';
    setStatus('Converting…');
    $('zip').disabled = true;

    var dpi = state.dpi;
    var type = state.fmt === 'png' ? 'image/png' : 'image/jpeg';
    var quality = state.quality / 100;
    var ext = state.fmt === 'png' ? 'png' : 'jpg';
    var usedNames = {};

    /* Build the work queue: every page of every file, in order. */
    var queue = [];
    state.files.forEach(function (f) {
      if (!f.pages) return;
      selectedPages(f).forEach(function (p) { queue.push({ file: f, page: p }); });
    });

    if (!queue.length) {
      state.busy = false;
      $('convert').disabled = false;
      $('cancel').classList.add('hidden');
      $('progwrap').classList.add('hidden');
      setStatus('There is no page to convert. Check the Pages field.', 'warn');
      return;
    }

    var doneCount = 0;
    var failures = [];
    var cappedPages = [];
    var sizeCapped = [];
    var reducedPages = [];
    var docs = {};

    /* Draw one page, then — if a size limit was asked for — retry at lower
       resolutions until the JPEG fits, because lowering quality alone often
       cannot reach a small portal limit on a text-heavy page. */
    function convertPage(page, job, dpi, type, quality, maxKB) {
      var baseScale = dpi / 72;
      var vp0 = page.getViewport({ scale: baseScale });
      if (vp0.width > MAX_DIM || vp0.height > MAX_DIM || vp0.width * vp0.height > MAX_PIXELS) {
        var byDim = Math.min(MAX_DIM / vp0.width, MAX_DIM / vp0.height);
        var byPixels = Math.sqrt(MAX_PIXELS / (vp0.width * vp0.height));
        baseScale = baseScale * Math.min(byDim, byPixels);
        cappedPages.push(job.page);
      }
      var factors = (maxKB && type === 'image/jpeg') ? [1, 0.8, 0.65, 0.5, 0.35] : [1];
      var reduced = false;
      var i = 0;

      function attempt() {
        var scale = baseScale * factors[i];
        var vp = page.getViewport({ scale: scale });
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(vp.width));
        canvas.height = Math.max(1, Math.round(vp.height));
        var ctx = canvas.getContext('2d', { alpha: false });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        var w = canvas.width, h = canvas.height;

        return page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () {
          return encodeWithLimit(canvas, type, quality, maxKB);
        }).then(function (enc) {
          var fits = !maxKB || type !== 'image/jpeg' || !enc.blob || enc.blob.size <= maxKB * 1024;
          canvas.width = canvas.height = 0;
          if (!fits && i < factors.length - 1) {
            i++;
            reduced = true;
            return attempt();
          }
          var out = {
            blob: enc.blob,
            w: w,
            h: h,
            dpi: Math.round(72 * scale),
            quality: enc.quality,
            sizeCapped: !fits,
            reduced: reduced && fits
          };
          if (out.blob && type === 'image/jpeg') {
            return stampJpegDpi(out.blob, out.dpi).then(function (b) { out.blob = b; return out; });
          }
          return out;
        });
      }
      return attempt();
    }

    function progress() {
      doneCount++;
      $('progbar').style.width = Math.round((doneCount / queue.length) * 100) + '%';
      setStatus('Converting page ' + doneCount + ' of ' + queue.length + '…');
    }

    function next() {
      if (state.cancel || !queue.length) return finish();
      var job = queue.shift();
      var f = job.file;

      var docPromise = docs[f.id] ? Promise.resolve(docs[f.id]) : openDoc(f.bytes, f.password).then(function (doc) {
        if (docs[f.id]) doc.destroy(); else docs[f.id] = doc;
        return doc;
      });

      return docPromise.then(function (doc) {
        return doc.getPage(job.page);
      }).then(function (page) {
        return convertPage(page, job, dpi, type, quality, maxKB).then(function (res) {
          var name = baseName(f.name) + '-p' + String(job.page).padStart(3, '0') + '.' + ext;
          if (usedNames[name]) { usedNames[name]++; name = name.replace(/\.(\w+)$/, '-' + usedNames[name] + '.$1'); }
          else usedNames[name] = 1;

          if (!res || !res.blob) {
            failures.push(name + ' (the browser could not encode this page)');
          } else {
            state.results.push({
              name: name,
              blob: res.blob,
              w: res.w,
              h: res.h,
              dpi: res.dpi,
              quality: res.quality,
              sizeCapped: res.sizeCapped,
              url: URL.createObjectURL(res.blob)
            });
            if (res.sizeCapped) sizeCapped.push(name);
            if (res.reduced) reducedPages.push(name);
          }
          progress();
          return next();
        });
      }).catch(function (err) {
        if (err && err.name === 'PasswordException') {
          f.needsPassword = true;
          f.error = 'Password needed — type it, then press Convert again';
          renderFileList();
          failures.push(f.name + ' (password)');
        } else {
          failures.push(f.name + ' (' + ((err && err.message) || 'could not open') + ')');
        }
        /* one broken file should not stop the batch: drop its remaining pages */
        queue = queue.filter(function (j) { return j.file !== f; });
        progress();
        return next();
      });
    }

    function finish() {
      Object.keys(docs).forEach(function (k) { try { docs[k].destroy(); } catch (e) {} });
      docs = {};
      state.busy = false;
      $('convert').disabled = false;
      $('cancel').classList.add('hidden');
      $('progwrap').classList.add('hidden');
      renderResults();

      var bits = [];
      if (state.cancel) bits.push('Stopped after ' + state.results.length + ' image' + (state.results.length === 1 ? '' : 's') + '.');
      else if (state.results.length) bits.push('Done — ' + state.results.length + ' image' + (state.results.length === 1 ? '' : 's') + ' ready.');
      if (cappedPages.length) bits.push('A very large page was reduced to fit the browser canvas (real resolution is shown on the image).');
      if (reducedPages.length) bits.push(reducedPages.length + ' page' + (reducedPages.length === 1 ? ' was' : 's were') + ' re-rendered at a lower resolution to meet the size limit — the real DPI is shown on the image.');
      if (sizeCapped.length) bits.push(sizeCapped.length + ' page' + (sizeCapped.length === 1 ? '' : 's') + ' could not reach the size limit even at the lowest quality — those images are larger than asked.');
      if (failures.length) bits.push('Failed: ' + failures.join(', '));
      if (!state.results.length && !failures.length) bits.push('Nothing was converted.');
      setStatus(bits.join(' '), failures.length ? 'err' : (sizeCapped.length || cappedPages.length ? 'warn' : ''));
    }

    next();
  }

  function renderResults() {
    var grid = $('grid');
    grid.innerHTML = '';
    $('result').classList.toggle('hidden', !state.results.length && !$('grid').children.length);
    if (!state.results.length) return;
    $('result').classList.remove('hidden');
    $('zip').disabled = false;

    state.results.forEach(function (r) {
      var card = document.createElement('div');
      card.className = 'shot';

      var thumb = document.createElement('div');
      thumb.className = 'thumb';
      var img = document.createElement('img');
      img.src = r.url;
      img.alt = r.name;
      img.loading = 'lazy';
      thumb.appendChild(img);
      card.appendChild(thumb);

      var cap = document.createElement('div');
      cap.className = 'cap';
      var b = document.createElement('b');
      b.textContent = r.name;
      b.title = r.name;
      cap.appendChild(b);
      var d = document.createElement('span');
      d.textContent = r.w + '×' + r.h + ' px · ' + r.dpi + ' DPI · ' + fmtBytes(r.blob.size);
      cap.appendChild(d);
      var a = document.createElement('a');
      a.href = r.url;
      a.download = r.name;
      a.textContent = 'Download';
      cap.appendChild(a);
      card.appendChild(cap);
      grid.appendChild(card);
    });

    var total = state.results.reduce(function (s, r) { return s + r.blob.size; }, 0);
    $('resultmeta').textContent = state.results.length + ' images · ' + fmtBytes(total) + ' in total';
    $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- ZIP ---------- */
  function downloadZip() {
    if (!state.results.length) return;
    var btn = $('zip');
    btn.disabled = true;
    setStatus('Packing the ZIP…');
    var zip = new JSZip();
    var folder = zip.folder('pdf-to-jpg');
    state.results.forEach(function (r) { folder.file(r.name, r.blob); });
    var stamp = new Date().toISOString().slice(0, 10);
    zip.generateAsync({ type: 'blob', compression: 'STORE' }, function (meta) {
      $('progwrap').classList.remove('hidden');
      $('progbar').style.width = Math.round(meta.percent) + '%';
    }).then(function (blob) {
      $('progwrap').classList.add('hidden');
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'pdf-to-jpg-' + stamp + '.zip';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      btn.disabled = false;
      setStatus('ZIP ready — ' + state.results.length + ' images, ' + fmtBytes(blob.size) + '.');
    }).catch(function () {
      $('progwrap').classList.add('hidden');
      btn.disabled = false;
      setStatus('The ZIP could not be built — download the images one by one instead.', 'err');
    });
  }

  /* ---------- wiring ---------- */
  function init() {
    var drop = $('drop');
    var input = $('file');

    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); });
    });
    drop.addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files);
    });
    $('pick').addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      addFiles(input.files);
      input.value = '';
    });

    $('sample').addEventListener('click', function () {
      setStatus('Loading the sample PDF…');
      fetch('sample-2page.pdf').then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.blob();
      }).then(function (blob) {
        var file = new File([blob], 'sample-2page.pdf', { type: 'application/pdf' });
        setStatus('');
        addFiles([file]);
      }).catch(function () {
        setStatus('The sample file could not be loaded.', 'err');
      });
    });

    $('dpi').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-dpi]');
      if (!b) return;
      state.dpi = parseInt(b.dataset.dpi, 10);
      Array.prototype.forEach.call($('dpi').children, function (c) {
        c.setAttribute('aria-pressed', String(c === b));
      });
      $('dpi-hint').textContent = DPI_HINTS[state.dpi];
      updateEstimate();
    });

    $('fmt').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-fmt]');
      if (!b) return;
      state.fmt = b.dataset.fmt;
      Array.prototype.forEach.call($('fmt').children, function (c) {
        c.setAttribute('aria-pressed', String(c === b));
      });
      $('quality-opt').classList.toggle('hidden', state.fmt !== 'jpeg');
      $('convert').textContent = state.fmt === 'png' ? 'Convert to PNG' : 'Convert to JPG';
    });

    $('quality').addEventListener('input', function () {
      state.quality = parseInt(this.value, 10);
      $('qval').textContent = state.quality;
    });

    $('pages').addEventListener('input', updateEstimate);
    $('convert').addEventListener('click', convert);
    $('cancel').addEventListener('click', function () {
      state.cancel = true;
      setStatus('Stopping after the current page…', 'warn');
    });
    $('zip').addEventListener('click', downloadZip);
    $('reset').addEventListener('click', function () {
      state.results.forEach(function (r) { if (r.url) URL.revokeObjectURL(r.url); });
      state.results = [];
      state.files = [];
      $('grid').innerHTML = '';
      $('result').classList.add('hidden');
      $('pages').value = '';
      $('maxkb').value = '';
      renderFileList();
      updateEstimate();
      setStatus('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    window.addEventListener('beforeunload', function (e) {
      if (state.busy) { e.preventDefault(); e.returnValue = ''; }
    });

    $('dpi-hint').textContent = DPI_HINTS[state.dpi];
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
