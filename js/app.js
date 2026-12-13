/* KYRO portfolio. Works come from data/works.json, fixed page assets from data/site.json.
   Libraries (vendored, loaded before this file): GSAP + ScrollTrigger + SplitText + Flip, Lenis. */
(() => {
  "use strict";

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const html = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const TYPE = { ai: "\u2066100% AI\u2069", motion: "עריכה", edit: "עריכה" };   // one line under each work
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = (n) => String(n).padStart(2, "0");
  const clock = (sec) => { const s = Math.round(sec); return `${Math.floor(s / 60)}:${pad(s % 60)}`; };
  const play = (v) => { const p = v.play(); if (p && p.catch) p.catch(() => {}); };
  const showWhenPlaying = (v) => v.addEventListener("playing", () => v.classList.add("is-playing"));
  const labelOf = (w) => TYPE[w.type] || "";
  const unload = (v) => { if (v.getAttribute("src")) { v.pause(); v.removeAttribute("src"); v.load(); v.classList.remove("is-playing"); } };

  let soundOK = false;
  ["pointerdown", "keydown", "touchend"].forEach((ev) => addEventListener(ev, () => { soundOK = true; }, { once: true, passive: true }));
  gsap.registerPlugin(ScrollTrigger, SplitText, Flip);
  ScrollTrigger.config({ ignoreMobileResize: true });

  /* ---------- smooth scroll: pointer devices only; phones keep native scrolling ---------- */
  let lenis = null;
  function initSmoothScroll() {
    if (reduced || !finePointer || !window.Lenis) return;
    lenis = new Lenis({ lerp: 0.1, autoRaf: false });
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  function scrollToEl(el) {
    if (lenis) lenis.scrollTo(el, { offset: -56 });
    else el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }

  /* ---------- a stack of shots that hard-cut as a section scrolls ---------- */
  function buildShots(host, shots) {
    return shots.map((s, i) => {
      const wrap = document.createElement("div");
      wrap.className = "shot" + (i === 0 ? " is-on" : "");
      const img = new Image();
      img.alt = ""; img.decoding = "async"; img.src = s.poster || s.image;
      if (s.fit === "contain") img.style.objectFit = "contain";
      wrap.appendChild(img);
      let video = null;
      if (s.video) {
        video = document.createElement("video");
        video.muted = true; video.loop = true; video.playsInline = true;
        video.setAttribute("muted", ""); video.setAttribute("playsinline", "");
        video.preload = i === 0 ? "auto" : "none";
        video.src = s.video;
        showWhenPlaying(video);
        wrap.appendChild(video);
      }
      host.appendChild(wrap);
      return { wrap, video };
    });
  }
  function buildSegments(host, n) {
    host.innerHTML = "<i></i>".repeat(n);
    const segs = $$("i", host);
    return (cur) => segs.forEach((el, i) => { el.className = i < cur ? "is-done" : i === cur ? "is-on" : ""; });
  }
  function cutSequence({ section, shots, onCut }) {
    let cur = 0, live = false;
    const go = (i) => {
      if (i === cur) return;
      const a = shots[cur], b = shots[i];
      a.wrap.classList.remove("is-on"); if (a.video) a.video.pause();
      b.wrap.classList.add("is-on");
      if (b.video && live) { try { b.video.currentTime = 0; } catch (e) {} play(b.video); }
      cur = i; onCut(cur);
    };
    const setLive = (on) => { live = on; const v = shots[cur].video; if (v) on ? play(v) : v.pause(); };
    onCut(0);
    if (reduced) return { setLive, st: null };
    const st = ScrollTrigger.create({
      trigger: section, start: "top top", end: "bottom bottom",
      onUpdate: (self) => go(Math.min(shots.length - 1, Math.floor(self.progress * shots.length))),
    });
    ScrollTrigger.create({ trigger: section, start: "top bottom", end: "bottom top",
      onToggle: (self) => setLive(self.isActive && section.dataset.ready === "1") });
    return { setLive, st };
  }

  /* ---------- hero: the shots cut by themselves, like a showreel ---------- */
  function initHero(shotsData) {
    const hero = $("#top");
    hero.style.setProperty("--shots", 0);
    const shots = buildShots($("#heroShots"), shotsData);
    const mark = buildSegments($("#heroSegs"), shotsData.length);
    let cur = 0, timer = 0, live = false, visible = true;
    mark(0);
    const go = (i) => {
      const a = shots[cur], b = shots[i];
      a.wrap.classList.remove("is-on"); if (a.video) a.video.pause();
      b.wrap.classList.add("is-on");
      if (b.video) { try { b.video.currentTime = 0; } catch (e) {} play(b.video); }
      cur = i; mark(cur);
    };
    const run = () => {
      clearInterval(timer);
      const v = shots[cur].video;
      if (!live || !visible || reduced) { if (v) v.pause(); return; }
      if (v) play(v);
      timer = setInterval(() => go((cur + 1) % shots.length), 2100);
    };
    new IntersectionObserver((e) => { visible = e[0].isIntersecting; run(); }, { threshold: 0.2 }).observe(hero);
    document.addEventListener("visibilitychange", () => { visible = !document.hidden; run(); });
    return { start() { live = true; shots.forEach((s) => { if (s.video) s.video.preload = "auto"; }); run(); } };
  }

  /* ---------- opening: logo, a flight through the work in 3D (or a burst of frames), then the title lands ---------- */
  // WebGL only where it will run well; everyone else gets the 2D burst
  const can3D = () => {
    if (reduced || (navigator.connection && navigator.connection.saveData)) return false;
    if ((navigator.deviceMemory || 8) < 4 || (navigator.hardwareConcurrency || 8) < 4) return false;
    try { const t = document.createElement("canvas"); return !!(t.getContext("webgl2") || t.getContext("webgl")); } catch (e) { return false; }
  };
  async function buildFlight(opener, urls) {
    const T = await import(new URL("vendor/three.kyro.min.js", document.baseURI).href);
    const canvas = document.createElement("canvas");
    canvas.className = "opener__gl";
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(innerWidth, innerHeight, false);
    renderer.setClearColor(0x101112, 1);
    const scene = new T.Scene();
    scene.fog = new T.Fog(0x101112, 5, 24);
    const camera = new T.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 80);
    const loader = new T.TextureLoader();
    const textures = await Promise.all(urls.map((u) => new Promise((res) => loader.load(u, (t) => { t.colorSpace = T.SRGBColorSpace; res(t); }, undefined, () => res(null)))));
    const geo = new T.PlaneGeometry(1.8, 3.2);
    const group = new T.Group();
    const STEP = 2.3, planes = [];
    textures.forEach((tex, i) => {
      if (!tex) return;
      const m = new T.Mesh(geo, new T.MeshBasicMaterial({ map: tex }));
      const ang = i * 1.05 + 0.4, r = 2.35;
      m.position.set(Math.cos(ang) * r, Math.sin(ang) * r * 0.8, -5 - i * STEP);
      m.rotation.set(Math.sin(ang) * 0.18, -Math.cos(ang) * 0.42, (i % 2 ? 1 : -1) * 0.05);
      group.add(m); planes.push(m);
    });
    scene.add(group);
    const end = -5 - textures.length * STEP + 1.5;
    const state = { z: 2, roll: 0.22, spin: 0 };
    const render = () => {
      camera.position.z = state.z; camera.rotation.z = state.roll;
      group.rotation.z = state.spin;
      renderer.render(scene, camera);
    };
    render();
    return {
      canvas, state, end, render,
      dispose() { planes.forEach((m) => { m.material.map.dispose(); m.material.dispose(); }); geo.dispose(); renderer.dispose(); canvas.remove(); },
    };
  }

  function opening(startHero, works) {
    const opener = $("#opener"), logo = $(".opener__logo", opener), reel = $("#openerReel");
    if (reduced) { html.classList.add("no-opener"); startHero(); return; }
    const urls = works.slice(0, 12).map((w) => w.poster_sm || w.poster);
    const split = SplitText.create("#heroTitle", { type: "lines,words", linesClass: "line", mask: "lines" });
    const rest = ["#heroSub", "#heroMeta", "#heroSegs"];
    gsap.set(split.words, { yPercent: 115 });
    gsap.set(rest, { opacity: 0, y: 14 });
    gsap.set("#heroShots", { clipPath: "inset(46% 12% 46% 12%)" });
    gsap.set(".hero__logo", { opacity: 0 });

    let landed = false, flight = null, decided = false;
    const land = () => {                                                       // cut to the hero, then the title
      if (landed) return; landed = true;
      opener.style.display = "none";
      if (flight) { gsap.ticker.remove(flight.render); flight.dispose(); }
      startHero();
      gsap.timeline()
        .to("#heroShots", { clipPath: "inset(0% 0% 0% 0%)", duration: 1.1, ease: "expo.out" }, 0.35)
        .to(".hero__logo", { opacity: 1, duration: 0.5, ease: "power1.out" }, 0.15)
        .to(split.words, { yPercent: 0, duration: 0.9, stagger: 0.07, ease: "power4.out" }, 0.25)
        .to(rest, { opacity: 1, y: 0, duration: 0.6, stagger: 0.08, ease: "power2.out" }, 0.75);
    };
    // the opening must never hold the page hostage (a throttled or background tab stalls animation frames)
    setTimeout(() => { if (!landed) { land(); gsap.globalTimeline.getChildren().forEach((t) => t.progress && t.progress(1)); } }, 7000);

    const burst = () => {                                                      // 2D: every frame gets a beat, and the beats get shorter
      const frames = urls.map((u) => { const i = new Image(); i.src = u; i.alt = ""; reel.appendChild(i); return i; });
      const tl = gsap.timeline({ onComplete: land });
      let t = 0;
      frames.forEach((img, i) => {
        const hold = Math.max(0.055, 0.17 - i * 0.012);
        tl.set(img, { visibility: "visible", scale: 1.06 }, t).to(img, { scale: 1, duration: hold, ease: "none" }, t).set(img, { visibility: "hidden" }, t + hold);
        t += hold;
      });
    };
    const fly = () => {                                                        // 3D: the camera flies through the work
      opener.insertBefore(flight.canvas, logo);
      gsap.ticker.add(flight.render);
      gsap.timeline({ onComplete: land })
        .fromTo(flight.canvas, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: "none" }, 0)
        .to(flight.state, { z: flight.end, duration: 2.5, ease: "power2.inOut" }, 0)
        .to(flight.state, { roll: 0, duration: 2.5, ease: "power2.out" }, 0)
        .to(flight.state, { spin: -0.55, duration: 2.5, ease: "power1.inOut" }, 0)
        .to(flight.canvas, { opacity: 0, duration: 0.18, ease: "none" }, 2.32);
    };

    const ready = can3D()
      ? Promise.race([buildFlight(opener, urls).then((f) => { if (decided) f.dispose(); else flight = f; }), new Promise((r) => setTimeout(r, 2200))]).catch(() => {})
      : Promise.resolve();
    gsap.timeline()
      .fromTo(logo, { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1, duration: 0.6, ease: "power3.out" })
      .to(logo, { opacity: 0, duration: 0.12 }, "+=0.35")
      .add(() => { ready.then(() => { decided = true; if (landed) return; flight ? fly() : burst(); }); });
  }

  /* ---------- top bar and page timecode ---------- */
  function initBar() {
    const bar = $("#bar");
    ScrollTrigger.create({ trigger: "#work", start: "top 85%", onEnter: () => bar.classList.add("is-on"), onLeaveBack: () => bar.classList.remove("is-on") });
    $$('a[href^="#"]').forEach((a) => a.addEventListener("click", (e) => {
      const el = $(a.getAttribute("href")); if (!el) return;
      e.preventDefault(); scrollToEl(el);
    }));
  }

  /* ---------- work, view 1: the 3D carousel ---------- */
  function initReel(works, openWork) {
    const root = $("#reel"), track = $("#reelTrack");
    const elTitle = $("#reelTitle"), elType = $("#reelType"), elDid = $("#reelDid"), elCount = $("#reelCount");
    const cards = works.map((w) => {
      const li = document.createElement("li");
      li.className = "card";
      li.innerHTML =
        `<button type="button" class="card__btn" aria-label="${esc(w.title)}${labelOf(w) ? ", " + esc(labelOf(w)) : ""}">` +
        `<span class="card__media"><img src="${esc(w.poster)}" alt="" loading="lazy" decoding="async" width="${w.w}" height="${w.h}">` +
        (w.full ? `<video muted playsinline loop preload="none" tabindex="-1" aria-hidden="true"></video>` : "") + `</span>` +
        `<span class="card__cap"><span class="card__title">${esc(w.title)}</span><span class="card__type">${esc(labelOf(w))}</span></span></button>`;
      track.appendChild(li);
      const c = { li, work: w, btn: $("button", li), video: $("video", li) };
      if (c.video) showWhenPlaying(c.video);
      c.btn.addEventListener("click", () => { if (dragged) return; c === cards[active] ? openActive() : center(c); });
      c.btn.addEventListener("focus", () => { if (c !== cards[active] && c.btn.matches(":focus-visible")) center(c); });
      return c;
    });
    let active = -1, raf = 0, settle = 0, paused = false, onScreen = false, dragged = false;
    const shown = () => cards.filter((c) => !c.li.hidden);
    const center = (c, instant) => c.li.scrollIntoView({ behavior: instant || reduced ? "auto" : "smooth", inline: "center", block: "nearest" });
    const openActive = () => { const c = cards[active]; if (c) openWork(c.work.id, c.btn, c.video && !c.video.paused ? c.video.currentTime : 0); };

    function layout() {
      raf = 0;
      const box = track.getBoundingClientRect(), mid = box.left + box.width / 2;
      let best = -1, bestD = 1e9;
      cards.forEach((c, i) => {
        if (c.li.hidden) return;
        const r = c.li.getBoundingClientRect();
        const d = (r.left + r.width / 2 - mid) / (r.width || 1);          // distance from centre, in card widths
        const a = Math.abs(d);
        if (a < bestD) { bestD = a; best = i; }
        if (a > 3.4) { c.btn.style.visibility = "hidden"; return; }
        c.btn.style.visibility = "";
        const turn = Math.max(-1, Math.min(1, d));
        // each card carries its own perspective, so the turn reads the same in every browser
        c.btn.style.transform = `perspective(900px) translate3d(${(-d * 30).toFixed(2)}%,0,${(-Math.min(a, 2.4) * 130).toFixed(1)}px) rotateY(${(turn * -48).toFixed(2)}deg)`;
        c.btn.style.filter = a < 0.04 ? "" : `brightness(${Math.max(0.28, 1 - a * 0.55).toFixed(3)})`;
        c.li.style.zIndex = String(100 - Math.round(a * 10));
      });
      if (best !== active) setActive(best);
    }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(layout); };

    function setActive(i) {
      if (active >= 0 && cards[active]) { cards[active].li.classList.remove("is-active"); if (cards[active].video) cards[active].video.pause(); }
      active = i;
      const c = cards[i];
      if (!c) { elTitle.textContent = ""; elType.textContent = ""; elDid.textContent = ""; elCount.textContent = ""; return; }
      c.li.classList.add("is-active");
      const list = shown();
      elTitle.textContent = c.work.title;
      elType.textContent = labelOf(c.work);
      elDid.textContent = c.work.did || "";
      elCount.textContent = `${list.indexOf(c) + 1} / ${list.length}`;
      clearTimeout(settle);
      settle = setTimeout(playActive, 220);                               // don't start films while flinging past
    }
    function playActive() {
      const c = cards[active];
      cards.forEach((x, i) => { if (x.video && Math.abs(i - active) > 1) unload(x.video); });
      if (!c || !c.video || paused || reduced || !onScreen) return;
      if (!c.video.getAttribute("src")) c.video.src = c.work.full;
      // sound is on by default; browsers only allow it after the visitor's first touch, so until then it plays silent
      c.video.muted = !soundOK;
      const p = c.video.play();
      if (p && p.catch) p.catch(() => { c.video.muted = true; play(c.video); });
    }

    track.addEventListener("scroll", schedule, { passive: true });
    track.addEventListener("pointerdown", () => { const h = $("#workHint"); if (h) h.classList.add("is-done"); }, { once: true });
    addEventListener("resize", schedule);
    new IntersectionObserver((e) => { onScreen = e[0].isIntersecting; onScreen ? playActive() : cards[active] && cards[active].video && cards[active].video.pause(); },
      { threshold: 0.25 }).observe(root);

    const step = (d) => { const list = shown(), i = list.indexOf(cards[active]); const c = list[Math.max(0, Math.min(list.length - 1, i + d))]; if (c) center(c); };
    $("#reelPrev").addEventListener("click", () => step(-1));
    $("#reelNext").addEventListener("click", () => step(1));
    $("#reelOpen").addEventListener("click", openActive);
    track.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); step(1); } else if (e.key === "ArrowRight") { e.preventDefault(); step(-1); }
    });

    // mouse: drag the row (touch and trackpads scroll it natively)
    if (finePointer) {
      let down = null;
      track.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse" && e.button === 0) { down = { x: e.clientX, left: track.scrollLeft, moved: 0 }; dragged = false; } });
      addEventListener("pointermove", (e) => {
        if (!down) return;
        const dx = e.clientX - down.x; down.moved = Math.max(down.moved, Math.abs(dx));
        if (down.moved > 6) { dragged = true; track.classList.add("is-dragging"); track.scrollLeft = down.left - dx; }
      });
      addEventListener("pointerup", () => {
        if (!down) return;
        const was = dragged; down = null;
        if (was) { track.classList.remove("is-dragging"); if (cards[active]) center(cards[active]); setTimeout(() => { dragged = false; }, 60); }
      });
    }

    return {
      refresh() { const first = shown()[0]; if (first) center(first, true); active = -1; schedule(); },
      mediaOf: (id) => { const c = cards.find((x) => x.work.id === id && !x.li.hidden); return c ? c.btn : null; },
      apply(type) { cards.forEach((c) => { c.li.hidden = !(type === "all" || c.work.type === type); }); },
      focusWork(id) { const c = cards.find((x) => x.work.id === id && !x.li.hidden); if (c) { center(c, true); schedule(); } },
      pause(on) { paused = on; if (on) { const c = cards[active]; if (c && c.video) c.video.pause(); } else playActive(); },
      root,
    };
  }

  /* ---------- work, view 2: the grid ---------- */
  function initGrid(works, openWork) {
    const grid = $("#grid");
    let hovered = null, raf = 0, paused = false;
    const tiles = works.map((w) => {
      const li = document.createElement("li");
      li.className = "tile" + (w.w > w.h ? " is-wide" : "");
      const label = labelOf(w);
      li.innerHTML =
        `<button type="button" class="tile__btn" aria-label="${esc(w.title)}${label ? ", " + esc(label) : ""}. פתיחה בנגן">` +
        `<span class="tile__media"><img src="${esc(w.poster_sm || w.poster)}" alt="" loading="lazy" decoding="async">` +
        (w.preview ? `<video muted playsinline loop preload="none" tabindex="-1" aria-hidden="true"></video>` : "") +
        (w.duration ? `<span class="tile__len num">${clock(w.duration)}</span>` : "") + `</span>` +
        `<span class="tile__cap"><span class="tile__title">${esc(w.title)}</span>${label ? `<span class="tile__type">${esc(label)}</span>` : ""}</span></button>`;
      grid.appendChild(li);
      const t = { li, work: w, btn: $("button", li), media: $(".tile__media", li), video: $("video", li), vis: 0 };
      if (t.video) showWhenPlaying(t.video);
      t.btn.addEventListener("click", () => openWork(w.id, t.media, 0));
      if (finePointer) t.btn.addEventListener("pointerenter", () => { hovered = t; schedule(); });
      return t;
    });
    const MAX = finePointer ? 4 : 2;                                      // silent previews nearest the middle of the screen
    const apply = () => {
      raf = 0;
      const mid = innerHeight / 2;
      const on = paused || reduced || grid.hidden ? [] : tiles
        .filter((t) => t.video && !t.li.hidden && t.vis >= 0.6)
        .map((t) => { const r = t.media.getBoundingClientRect(); return [t === hovered ? -1 : Math.abs((r.top + r.bottom) / 2 - mid), t]; })
        .sort((a, b) => a[0] - b[0]).slice(0, MAX).map((x) => x[1]);
      tiles.forEach((t) => {
        if (!t.video) return;
        if (on.includes(t)) { if (!t.video.getAttribute("src")) t.video.src = t.work.preview; play(t.video); }
        else if (!t.video.paused) t.video.pause();
      });
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(apply); };
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { const t = tiles.find((x) => x.media === e.target); if (t) t.vis = e.intersectionRatio; });
      schedule();
    }, { threshold: [0, 0.3, 0.6, 0.9] });
    tiles.forEach((t) => io.observe(t.media));
    addEventListener("scroll", schedule, { passive: true });
    return {
      root: grid, schedule,
      els: () => tiles.map((t) => t.li),
      apply(type) { tiles.forEach((t) => { t.li.hidden = !(type === "all" || t.work.type === type); }); },
      mediaOf: (id) => { const t = tiles.find((x) => x.work.id === id && !x.li.hidden); return t ? t.media : null; },
      pause(on) { paused = on; schedule(); },
    };
  }

  /* ---------- work: filter + view switch shared by both views ---------- */
  function initWork(works, openWork) {
    const reel = initReel(works, openWork), grid = initGrid(works, openWork), empty = $("#workEmpty");
    let type = "all", view = "grid";
    reel.pause(true);
    const count = (t) => works.filter((w) => t === "all" || w.type === t).length;
    $$("#filters .filter").forEach((b) => { if (b.dataset.type !== "all" && !count(b.dataset.type)) b.hidden = true; });

    function setFilter(t) {
      if (t === type) return;
      type = t;
      const state = !reduced && view === "grid" ? Flip.getState(grid.els()) : null;
      reel.apply(t); grid.apply(t);
      empty.hidden = count(t) > 0;
      $$("#filters .filter").forEach((b) => { const on = b.dataset.type === t; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); });
      reel.refresh();
      if (state) Flip.from(state, { duration: 0.6, ease: "power3.inOut", absolute: true,
        onEnter: (els) => gsap.fromTo(els, { opacity: 0 }, { opacity: 1, duration: 0.4, delay: 0.15 }),
        onComplete: () => { ScrollTrigger.refresh(); grid.schedule(); } });
      else { ScrollTrigger.refresh(); grid.schedule(); }
    }
    function setView(v) {
      if (v === view) return;
      view = v;
      reel.root.hidden = v !== "reel"; grid.root.hidden = v !== "grid";
      $$("#views .filter").forEach((b) => { const on = b.dataset.view === v; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); });
      reel.pause(v !== "reel");
      $("#workHint").hidden = v !== "reel";
      if (v === "reel") { gsap.set("#reelTrack", { clearProps: "all" }); reel.refresh(); }
      ScrollTrigger.refresh(); grid.schedule();
    }
    $$("#filters .filter").forEach((b) => b.addEventListener("click", () => setFilter(b.dataset.type)));
    $$("#views .filter").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
    requestAnimationFrame(() => reel.refresh());
    // the wall of work arrives in rows, with a beat between tiles
    if (!reduced) ScrollTrigger.batch("#grid .tile", { start: "top 94%", once: true,
      onEnter: (els) => gsap.fromTo(els, { y: 46, opacity: 0, scale: 0.94 }, { y: 0, opacity: 1, scale: 1, duration: 0.75, stagger: 0.07, ease: "power3.out", clearProps: "transform,opacity" }) });
    if (!reduced) {
      gsap.set("#reelTrack", { opacity: 0, scale: 0.9, rotateX: 8, transformPerspective: 900 });
      gsap.set("#workTitle", { yPercent: 60, opacity: 0 });
      ScrollTrigger.create({ trigger: "#work", start: "top 70%", once: true, onEnter: () => {
        gsap.to("#workTitle", { yPercent: 0, opacity: 1, duration: 0.8, ease: "power4.out" });
        gsap.to("#reelTrack", { opacity: 1, scale: 1, rotateX: 0, duration: 1.1, ease: "expo.out", delay: 0.1, clearProps: "transform",
          onComplete: () => { const t = $("#reelTrack"); if (Math.abs(t.scrollLeft) > 4) return;
            t.classList.add("is-dragging"); const o = { x: 0 };
            gsap.timeline({ onComplete: () => t.classList.remove("is-dragging") })
              .to(o, { x: -90, duration: 0.5, ease: "power2.out", onUpdate: () => { t.scrollLeft = o.x; } })
              .to(o, { x: 0, duration: 0.6, ease: "power2.inOut", onUpdate: () => { t.scrollLeft = o.x; } }, "+=0.15"); } });
      } });
    }

    return {
      setFilter,
      list: () => works.filter((w) => type === "all" || w.type === type),
      mediaOf: (id) => (view === "reel" ? reel.mediaOf(id) : grid.mediaOf(id)),
      focusWork: (id) => { if (view === "reel") reel.focusWork(id); },
      pause(on) { reel.pause(on || view !== "reel"); grid.pause(on); },
    };
  }

  /* ---------- player: one shared <video>, a snap-scrolling feed of slides ---------- */
  function initPlayer(work) {
    const player = $("#player"), track = $("#playerTrack"), count = $("#playerCount");
    const btnClose = $("#playerClose"), btnSound = $("#playerSound");
    const outside = [$("#main"), $("#bar"), $("#contact")];
    const video = document.createElement("video");
    video.loop = true; video.playsInline = true; video.preload = "auto"; video.setAttribute("playsinline", "");
    showWhenPlaying(video);
    const warm = document.createElement("video"); warm.muted = true; warm.preload = "auto";   // buffers the next film
    let list = [], slides = [], active = -1, open = false, muted = false, origin = null, raf = 0, io = null, startAt = 0, hintSeen = false;

    function setMuted(m) {
      muted = m; video.muted = m;
      btnSound.setAttribute("aria-pressed", String(!m));
      btnSound.setAttribute("aria-label", m ? "הפעלת סאונד" : "השתקת סאונד");
    }
    function build() {
      track.innerHTML = "";
      slides = list.map((w, i) => {
        const s = document.createElement("section");
        s.className = "slide" + (w.w > w.h ? " is-wide" : "") + (w.full ? "" : " is-still");
        s.setAttribute("aria-label", w.title);
        const label = labelOf(w);
        s.innerHTML =
          `<div class="slide__media"><img src="${esc(w.poster)}" alt="${w.full ? "" : esc(w.title)}" decoding="async"${i > 1 ? ' loading="lazy"' : ""}></div>` +
          `<div class="slide__pause" aria-hidden="true"><svg viewBox="0 0 64 64"><path d="M25 18l23 14-23 14z" fill="#F4F3EF"/></svg></div>` +
          `<div class="slide__info"><p class="slide__title">${esc(w.title)}</p>${label ? `<p class="slide__type">${esc(label)}</p>` : ""}` +
          `${w.did ? `<p class="slide__did">${esc(w.did)}</p>` : ""}${w.full ? `<div class="slide__bar"><i></i></div>` : ""}</div>`;
        s.addEventListener("click", (e) => { if (!e.target.closest("button, a")) togglePlay(); });
        track.appendChild(s);
        return s;
      });
      if (io) io.disconnect();
      io = new IntersectionObserver((entries) => entries.forEach((e) => {
        if (e.isIntersecting && e.intersectionRatio >= 0.6) activate(slides.indexOf(e.target));
      }), { root: track, threshold: [0.6] });
      slides.forEach((s) => io.observe(s));
    }
    function activate(i) {
      if (!open || i < 0 || i === active) return;
      if (active >= 0 && slides[active]) slides[active].classList.remove("is-paused");
      active = i;
      const w = list[i];
      video.pause(); video.classList.remove("is-playing");
      count.textContent = `${i + 1} / ${list.length}`;
      try { history.replaceState({ kyroPlayer: true }, "", `#w=${w.id}`); } catch (e) {}
      if (!w.full) { video.removeAttribute("src"); video.load(); return; }      // a still image
      $(".slide__media", slides[i]).appendChild(video);
      video.src = w.full; video.muted = muted;
      if (startAt > 0.3) { const t = startAt; video.addEventListener("loadedmetadata", () => { try { video.currentTime = t; } catch (e) {} }, { once: true }); }
      startAt = 0;
      const p = video.play();
      if (p && p.catch) p.catch(() => { if (!video.muted) { setMuted(true); play(video); } });   // sound needs a tap
      const next = list.slice(i + 1).find((x) => x.full);
      if (next) warm.src = next.full;
    }
    function togglePlay() {
      if (active < 0 || !list[active].full) return;
      if (video.paused) { play(video); slides[active].classList.remove("is-paused"); }
      else { video.pause(); slides[active].classList.add("is-paused"); }
    }
    function go(d) {
      const i = Math.max(0, Math.min(list.length - 1, active + d));
      track.scrollTo({ top: i * track.clientHeight, behavior: reduced ? "auto" : "smooth" });
    }
    function tick() {
      if (!open) return;
      const bar = active >= 0 ? $(".slide__bar i", slides[active]) : null;
      if (bar && video.duration) bar.style.transform = `scaleX(${video.currentTime / video.duration})`;
      raf = requestAnimationFrame(tick);
    }
    const rectInset = (el) => { const r = el.getBoundingClientRect(); return `inset(${Math.max(0, r.top)}px ${Math.max(0, innerWidth - r.right)}px ${Math.max(0, innerHeight - r.bottom)}px ${Math.max(0, r.left)}px)`; };

    function openAt(id, fromEl, at) {
      if (open) return;
      list = work.list();
      const i = list.findIndex((w) => w.id === id);
      if (i < 0) return;
      origin = fromEl ? fromEl.closest("button") || fromEl : null;
      open = true; active = -1; startAt = at || 0;
      build();
      player.hidden = false;
      html.classList.add("is-locked"); if (lenis) lenis.stop();
      outside.forEach((el) => { if (el) el.inert = true; });
      work.pause(true);
      try { history.pushState({ kyroPlayer: true }, "", `#w=${id}`); } catch (e) {}
      track.scrollTop = i * track.clientHeight;
      activate(i);                                            // inside the tap, so sound is allowed
      if (!reduced && fromEl) gsap.fromTo(player, { clipPath: rectInset(fromEl) },
        { clipPath: "inset(0px 0px 0px 0px)", duration: 0.55, ease: "power3.inOut", clearProps: "clipPath" });
      btnClose.focus({ preventScroll: true });
      const hint = $("#playerHint");
      if (hint && list.length > 1 && !hintSeen) { hint.classList.add("is-on"); setTimeout(() => hint.classList.remove("is-on"), 3600);
        track.addEventListener("scroll", () => { hintSeen = true; hint.classList.remove("is-on"); }, { once: true, passive: true }); }
      raf = requestAnimationFrame(tick);
    }
    function close(fromHistory) {
      if (!open) return;
      open = false; cancelAnimationFrame(raf); video.pause();
      const id = active >= 0 ? list[active].id : null;
      if (id) work.focusWork(id);                             // the carousel follows to the film you stopped on
      const target = id ? work.mediaOf(id) : null;
      const done = () => {
        player.hidden = true; gsap.set(player, { clearProps: "clipPath,opacity" });
        video.removeAttribute("src"); video.load(); warm.removeAttribute("src"); warm.load(); track.innerHTML = "";
        html.classList.remove("is-locked"); if (lenis) lenis.start();
        outside.forEach((el) => { if (el) el.inert = false; });
        work.pause(false);
        const back = target ? target.closest("button") || target : origin;
        if (back) back.focus({ preventScroll: true });
      };
      const r = target ? target.getBoundingClientRect() : null;
      const visible = r && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
      if (reduced) done();
      else if (visible) gsap.to(player, { clipPath: rectInset(target), duration: 0.45, ease: "power3.inOut", onComplete: done });
      else gsap.to(player, { opacity: 0, duration: 0.25, onComplete: done });
      if (!fromHistory) { try { history.back(); } catch (e) {} }
    }

    btnClose.addEventListener("click", () => close(false));
    btnSound.addEventListener("click", () => { setMuted(!muted); if (!muted && video.paused) togglePlay(); });
    $("#playerPrev").addEventListener("click", () => go(-1));
    $("#playerNext").addEventListener("click", () => go(1));
    addEventListener("popstate", () => { if (open) close(true); });
    addEventListener("resize", () => { if (open && active >= 0) track.scrollTop = active * track.clientHeight; });
    addEventListener("keydown", (e) => {
      if (!open) return;
      const k = e.key;
      if (k === "Escape") { e.preventDefault(); close(false); }
      else if (k === "ArrowDown" || k === "PageDown") { e.preventDefault(); go(1); }
      else if (k === "ArrowUp" || k === "PageUp") { e.preventDefault(); go(-1); }
      else if (k === " " && e.target.tagName !== "BUTTON") { e.preventDefault(); togglePlay(); }
      else if (k === "m" || k === "M" || k === "צ") setMuted(!muted);
      else if (k === "Tab") {                                  // keep focus inside the dialog
        const f = $$("button", player).filter((b) => b.offsetParent !== null);
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    setMuted(false);
    return { openAt };
  }

  /* ---------- services ---------- */
  function initServices(work) {
    $$(".service__name").forEach((b) => b.addEventListener("click", () => scrollToEl($("#work"))));
    if (reduced) { $$(".service").forEach((li) => li.classList.add("is-current")); return; }
    $$(".service").forEach((li) => ScrollTrigger.create({ trigger: li, start: "top 64%", end: "bottom 36%",
      toggleClass: { targets: li, className: "is-current" } }));
  }

  /* ---------- behind one film ---------- */
  function initMaking(steps) {
    const section = $("#making"), list = $("#makingSteps");
    if (!section) return;
    if (!steps || !steps.length) { section.hidden = true; return; }
    list.innerHTML = steps.map((s, i) => `<li${i === 0 ? ' class="is-on"' : ""}><b>${esc(s.title)}.</b> ${esc(s.text)}</li>`).join("");
    const items = $$("li", list);
    const shots = buildShots($("#makingFrame"), reduced ? steps.slice(-1) : steps);
    const mark = buildSegments($("#makingSegs"), steps.length);
    section.dataset.ready = "1";
    cutSequence({ section, shots, onCut: (cur) => { mark(cur); items.forEach((li, i) => li.classList.toggle("is-on", i === cur)); } });
  }

  function initContact(links) {
    const ul = $("#contactLinks");
    if (!links || !links.length) { ul.hidden = true; return; }
    ul.innerHTML = links.map((l) => `<li><span class="close__k">${esc(l.label)}</span> <a class="tlink num" href="${esc(l.href)}"${/^https?:/.test(l.href) ? ' target="_blank" rel="noopener"' : ""}>${esc(l.text || l.href)}</a></li>`).join("");
  }

  /* ---------- boot ---------- */
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  async function boot() {
    const getJson = (u) => fetch(u, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); });
    const [site, data] = await Promise.all([getJson("data/site.json"), getJson("data/works.json")]);
    const works = (data.works || []).filter((w) => !w.hidden);

    initSmoothScroll();
    const hero = initHero(site.hero || []);
    let player = null;
    const work = initWork(works, (id, el, at) => player.openAt(id, el, at));
    player = initPlayer(work);
    initServices(work);
    initMaking(site.making);
    initContact(site.contact);
    initBar();

    await Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), new Promise((r) => setTimeout(r, 900))]);
    await Promise.race([Promise.all(works.slice(0, 12).map((w) => new Promise((r) => { const i = new Image(); i.onload = i.onerror = r; i.src = w.poster_sm || w.poster; }))), new Promise((r) => setTimeout(r, 1500))]);
    if (!/^#w=/.test(location.hash)) scrollTo(0, 0);
    opening(hero.start, works);
    ScrollTrigger.refresh();

    const m = /^#w=(.+)$/.exec(location.hash);
    if (m) setTimeout(() => { const id = decodeURIComponent(m[1]); player.openAt(id, work.mediaOf(id), 0); }, reduced ? 0 : 1700);
  }

  boot().catch((err) => {
    console.error(err);
    html.classList.add("no-opener");
    const empty = $("#workEmpty");
    if (empty) { empty.hidden = false; empty.textContent = "העבודות לא נטענו. רעננו את העמוד."; }
  });
})();
