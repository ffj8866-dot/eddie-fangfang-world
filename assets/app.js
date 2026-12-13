/* Eddie的方方世界 — small progressive enhancements (works without JS too) */
(function () {
  document.documentElement.classList.add("js");
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };

  /* ---- seen markers on cards ---- */
  document.querySelectorAll(".card[data-ep]").forEach(function (c) {
    if (store.get("ff-seen-" + c.getAttribute("data-ep"))) c.classList.add("is-seen");
  });

  /* ---- archive search ---- */
  var q = document.getElementById("ep-search");
  if (q) {
    q.addEventListener("input", function () {
      var v = q.value.trim().toLowerCase();
      var shown = 0;
      document.querySelectorAll("#all-episodes .card").forEach(function (c) {
        var ok = !v || c.getAttribute("data-search").indexOf(v) !== -1;
        c.style.display = ok ? "" : "none";
        if (ok) shown++;
      });
      var n = document.getElementById("ep-count");
      if (n) n.textContent = shown;
    });
  }

  var epRoot = document.querySelector("[data-episode]");
  if (epRoot) initEpisode(epRoot);
  var form = document.getElementById("friends-form");
  if (form) initForm(form);

  function initEpisode(root) {
    var ep = root.getAttribute("data-episode");
    store.set("ff-seen-" + ep, "1");

    /* language switch for the script */
    var langBtns = document.querySelectorAll("[data-lang-btn]");
    function setLang(l) {
      document.body.classList.remove("show-en", "show-zh", "show-both");
      document.body.classList.add("show-" + l);
      langBtns.forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-lang-btn") === l)); });
      store.set("ff-lang", l);
    }
    langBtns.forEach(function (b) { b.addEventListener("click", function () { setLang(b.getAttribute("data-lang-btn")); }); });
    setLang(store.get("ff-lang") || "en");

    /* audio: English/中文 switch (only when this episode has an English version) + speed + resume */
    var audio = document.getElementById("ep-audio");
    if (audio) {
      var srcs = { en: audio.getAttribute("data-src-en"), zh: audio.getAttribute("data-src-zh") };
      var bilingual = !!(srcs.en && srcs.zh);
      var langBtnsA = document.querySelectorAll("[data-audio-lang]");
      var durSpan = document.getElementById("audio-dur");
      var lang = "zh";                       // episodes without English audio stay Chinese-only
      if (bilingual) {
        var pref = store.get("ff-audio-lang");   // visitor's choice, shared by all episodes
        lang = (pref === "zh" || pref === "en") ? pref : (audio.getAttribute("data-default-lang") || "en");
      }
      var key = "ff-pos-" + ep;              // Chinese keeps the old key, so saved positions survive
      function posKey(l) { return l === "en" ? key + "-en" : key; }
      var saved = 0, pendingSeek = false, playAfterSeek = false, rate = 1, last = 0;
      function fmt(t) { t = Math.round(t || 0); return Math.floor(t / 60) + ":" + (t % 60 < 10 ? "0" : "") + (t % 60); }
      function showLang(l) {
        langBtnsA.forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-audio-lang") === l)); });
        audio.setAttribute("data-lang", l);
      }
      function loadLang(l, resumeAt, autoplay) {
        lang = l;
        saved = resumeAt || 0; pendingSeek = true; last = saved;
        playAfterSeek = !!autoplay;            // start playing only once the position is restored
        audio.src = srcs[l];
        audio.load();
        showLang(l);
      }
      if (bilingual) {
        if (audio.getAttribute("src") !== srcs[lang]) {
          // remembered choice is Chinese: swap before playback starts (no download of the English file yet)
          audio.src = srcs[lang];
        }
        showLang(lang);
        langBtnsA.forEach(function (b) {
          b.addEventListener("click", function () {
            var l = b.getAttribute("data-audio-lang");
            if (l === lang || !srcs[l]) return;
            store.set("ff-audio-lang", l);     // remember only real choices
            if (audio.currentTime > 0) store.set(posKey(lang), String(audio.ended ? 0 : audio.currentTime));
            var wasPlaying = !audio.paused && !audio.ended;
            var t = audio.currentTime || 0;
            loadLang(l, t, wasPlaying);        // continue at the same moment in the other language
          });
        });
      }
      saved = parseFloat(store.get(posKey(lang)) || "0"); pendingSeek = true;
      function restorePosition() {
        // called on loadedmetadata and canplay: some browsers ignore a seek made while the new
        // source is still loading (readyState < HAVE_CURRENT_DATA), so retry until it sticks
        if (!pendingSeek) return;
        var target = (saved > 5 && saved < audio.duration - 5) ? saved : 0;
        if (target > 0 && audio.readyState < 2) return;          // not seekable yet → wait for canplay
        pendingSeek = false;
        if (Math.abs(audio.currentTime - target) > 0.5) audio.currentTime = target;
        if (playAfterSeek) { playAfterSeek = false; var p = audio.play(); if (p && p.catch) p.catch(function () {}); }
      }
      audio.addEventListener("loadedmetadata", function () {
        restorePosition();
        audio.playbackRate = rate;
        if (durSpan && isFinite(audio.duration)) durSpan.textContent = "· " + fmt(audio.duration);
      });
      audio.addEventListener("canplay", restorePosition);
      audio.addEventListener("ratechange", function () { if (audio.playbackRate !== rate && audio.readyState > 0) audio.playbackRate = rate; });
      audio.addEventListener("timeupdate", function () {
        if (Math.abs(audio.currentTime - last) > 4) { last = audio.currentTime; store.set(posKey(lang), String(audio.currentTime)); }
      });
      audio.addEventListener("pause", function () { if (!audio.ended && audio.currentTime > 0) store.set(posKey(lang), String(audio.currentTime)); });
      audio.addEventListener("ended", function () { store.set(posKey(lang), "0"); });
      document.querySelectorAll("[data-speed]").forEach(function (b) {
        b.addEventListener("click", function () {
          rate = parseFloat(b.getAttribute("data-speed"));
          audio.playbackRate = rate;
          document.querySelectorAll("[data-speed]").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        });
      });
    }

    /* comic reader */
    var wrap = document.getElementById("comic");
    if (!wrap) return;
    var figs = Array.prototype.slice.call(wrap.querySelectorAll(".pages-list figure"));
    if (!figs.length) return;
    var pages = figs.map(function (f) {
      var img = f.querySelector("img");
      return { src: img.getAttribute("data-full") || img.getAttribute("src"), thumb: img.getAttribute("data-thumb") || img.getAttribute("src"), alt: img.getAttribute("alt"),
               w: img.getAttribute("width"), h: img.getAttribute("height"),
               text: (f.querySelector("figcaption") || {}).textContent || "", mini: f.hasAttribute("data-mini") };
    });
    wrap.classList.add("reader-on");
    var reader = document.createElement("div");
    reader.className = "reader";
    reader.innerHTML =
      '<div class="reader-stage"><img alt=""><button class="reader-nav prev" type="button" aria-label="Previous page">Prev</button><button class="reader-nav next" type="button" aria-label="Next page">Next</button></div>' +
      '<div class="reader-bar"><button class="btn btn-small btn-stone" data-act="prev" type="button">&#9664; Prev</button>' +
      '<span class="reader-count" aria-live="polite"></span>' +
      '<button class="btn btn-small" data-act="next" type="button">Next &#9654;</button></div>' +
      '<div class="reader-text"></div><div class="thumbs" role="tablist" aria-label="Comic pages"></div>';
    wrap.insertBefore(reader, wrap.querySelector(".pages-list"));
    var img = reader.querySelector(".reader-stage img");
    var count = reader.querySelector(".reader-count");
    var text = reader.querySelector(".reader-text");
    var thumbs = reader.querySelector(".thumbs");
    pages.forEach(function (p, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-label", "Page " + (i + 1));
      b.innerHTML = '<img loading="lazy" alt="" src="' + p.thumb + '"><span>' + (i + 1) + "</span>";
      b.addEventListener("click", function () { go(i); });
      thumbs.appendChild(b);
    });
    var cur = 0;
    var pkey = "ff-page-" + ep;
    function go(i) {
      cur = Math.max(0, Math.min(pages.length - 1, i));
      var p = pages[cur];
      img.src = p.src; img.alt = p.alt || ("Page " + (cur + 1));
      if (p.w) { img.width = p.w; img.height = p.h; }
      count.innerHTML = "Page " + (cur + 1) + " / " + pages.length + (p.mini ? '<span class="mini-flag">MINI CLASS</span>' : "");
      text.textContent = p.text;
      reader.querySelector('[data-act="prev"]').disabled = cur === 0;
      reader.querySelector('[data-act="next"]').disabled = cur === pages.length - 1;
      thumbs.querySelectorAll("button").forEach(function (b, j) { b.setAttribute("aria-current", String(j === cur)); });
      var tb = thumbs.children[cur];
      if (tb && tb.scrollIntoView) thumbs.scrollLeft = tb.offsetLeft - thumbs.clientWidth / 2 + 27;
      if (pages[cur + 1]) { var pre = new Image(); pre.src = pages[cur + 1].src; }
      store.set(pkey, String(cur));
    }
    reader.querySelector(".prev").addEventListener("click", function () { go(cur - 1); });
    reader.querySelector(".next").addEventListener("click", function () { go(cur + 1); });
    reader.querySelector('[data-act="prev"]').addEventListener("click", function () { go(cur - 1); });
    reader.querySelector('[data-act="next"]').addEventListener("click", function () { go(cur + 1); });
    document.addEventListener("keydown", function (e) {
      if (wrap.classList.contains("scroll-mode")) return;
      if (/input|textarea|select/i.test((e.target || {}).tagName || "")) return;
      if (e.key === "ArrowLeft") go(cur - 1);
      if (e.key === "ArrowRight") go(cur + 1);
    });
    var sx = null;
    var stage = reader.querySelector(".reader-stage");
    stage.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; }, { passive: true });
    stage.addEventListener("touchend", function (e) {
      if (sx === null) return;
      var dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) > 45) go(cur + (dx < 0 ? 1 : -1));
    });
    var tbtn = document.getElementById("toggle-text");
    if (tbtn) tbtn.addEventListener("click", function () {
      var on = reader.classList.toggle("show-text");
      tbtn.setAttribute("aria-pressed", String(on));
    });
    var mbtn = document.getElementById("toggle-mode");
    if (mbtn) mbtn.addEventListener("click", function () {
      var on = wrap.classList.toggle("scroll-mode");
      mbtn.setAttribute("aria-pressed", String(on));
    });
    go(parseInt(store.get(pkey) || "0", 10) || 0);
  }

  function initForm(form) {
    if (form.getAttribute("data-mode") !== "google") return;
    var status = document.getElementById("form-status");
    var btn = form.querySelector("button[type=submit]");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var hp = document.getElementById("f-hp");
      if (hp && hp.value) return;
      var body = new URLSearchParams(new FormData(form));
      btn.disabled = true;
      status.className = "status"; status.textContent = "Sending… 发送中…";
      status.style.display = "block";
      fetch(form.getAttribute("data-action"), { method: "POST", mode: "no-cors", body: body })
        .then(function () {
          form.reset();
          status.className = "status ok";
          status.textContent = "Thank you! Your message was sent to Eddie's family. 谢谢你！留言已经送到啦。";
        })
        .catch(function () {
          status.className = "status err";
          status.textContent = "Oops, it didn't send. Please check your internet and try again. 发送失败，请检查网络后再试。";
        })
        .then(function () { btn.disabled = false; });
    });
  }
})();
