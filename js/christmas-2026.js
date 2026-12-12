(() => {
  "use strict";
  const end = Date.parse("2026-12-27T00:00:00+07:00");
  const header = document.querySelector("#header header");
  const topBar = header?.querySelector(".top-bar");
  if (!topBar || Date.now() >= end) return;

  const style = document.createElement("link");
  style.rel = "stylesheet";
  style.href = "/CSS/christmas-2026.css?v=4";
  style.dataset.v29Christmas = "true";
  style.addEventListener("load", () => Date.now() < end && topBar.isConnected ? mount() : style.remove(), { once: true });
  style.addEventListener("error", () => style.remove(), { once: true });
  document.head.appendChild(style);

  function mount() {
    const body = document.body;
    const quietPage = /\/(?:gio-hang|bao-gia-du-an-boq)\.html\/?$/i.test(location.pathname);
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const mobile = matchMedia("(max-width: 640px)");
    const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
    const connection = navigator.connection;
    const limited = () => Boolean(connection?.saveData) || /^(?:slow-)?2g$/.test(connection?.effectiveType || "") ||
      (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 2) ||
      (navigator.deviceMemory > 0 && navigator.deviceMemory <= 2);
    const quietAudioPreference = "vt29-christmas-2026-music-muted";
    let muted = false;
    try { muted = localStorage.getItem(quietAudioPreference) === "yes"; } catch (_) { /* optional preference */ }

    const ribbon = document.createElement("div");
    ribbon.className = "vt29-christmas-ribbon";
    ribbon.innerHTML = `
      <div class="vt29-christmas-lights" aria-hidden="true"></div>
      <div class="vt29-christmas-copy">
        <span class="vt29-christmas-star" aria-hidden="true">✦</span>
        <div><strong>Giáng sinh an lành</strong><span>Viễn Thông Hai Tháng Chín chúc Quý khách một mùa lễ ấm áp.</span></div>
      </div>
      <div class="vt29-christmas-controls">
        <button type="button" class="vt29-christmas-toggle" data-music aria-pressed="false"><span aria-hidden="true">♪</span> Nhạc Noel</button>
        <p class="vt29-christmas-credit"><a href="https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100187" target="_blank" rel="noopener noreferrer">Jingle Bells — Kevin MacLeod</a> · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener noreferrer">CC BY 3.0</a></p>
      </div>
      <span class="sr-only" role="status" data-music-status></span>`;
    const music = ribbon.querySelector("[data-music]");
    const musicStatus = ribbon.querySelector("[data-music-status]");
    if (!quietPage) {
      topBar.before(ribbon);
      body.classList.add("vt29-christmas-active");
    }
    const snow = decoration("vt29-christmas-snow");
    body.appendChild(snow);

    const logo = topBar.querySelector(".logo > img");
    let logoWrap;
    if (logo && !quietPage) {
      logoWrap = document.createElement("span");
      logoWrap.className = "vt29-christmas-logo";
      logo.before(logoWrap);
      logoWrap.appendChild(logo);
    }

    const observer = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
      entries.forEach(({ target, isIntersecting }) => target.classList.toggle("vt29-christmas-in-view", isIntersecting));
    }) : null;
    const watch = (element) => observer ? observer.observe(element) : element.classList.add("vt29-christmas-in-view");
    if (!quietPage) watch(ribbon);
    let hero, art, trail, mobileCard, foot, footerLight;
    let snowCount = -1;
    let lastSpark = 0;
    let spark = 0;
    let cursorFrame = 0;
    const motionEnabled = () => !reducedMotion.matches && !limited();

    function syncEffects() {
      const active = motionEnabled();
      const chips = reducedMotion.matches ? 0 : limited() || quietPage ? 8 : mobile.matches ? 14 : 28;
      body.classList.toggle("vt29-christmas-motion", active);
      if (!active || !finePointer.matches || mobile.matches) clearCursor();
      snow.hidden = chips === 0;
      if (trail) trail.hidden = !active || !finePointer.matches || mobile.matches;
      if (snowCount === chips) return;
      snowCount = chips;
      const flakes = document.createDocumentFragment();
      for (let i = 0; i < chips; i++) {
        const flake = document.createElement("i");
        flake.textContent = i % 3 === 0 ? "❅" : "❄";
        flake.style.cssText = `--x:${(i * 37 + 3) % 97}%;--size:${(mobile.matches ? 12 : 15) + (i * 3) % 11}px;--time:${(limited() ? 17 : 11) + i * 7 % 9}s;--delay:-${(i * 3.7 % 17).toFixed(1)}s;--drift:${(i % 2 ? 1 : -1) * (12 + i % 5 * 9)}px;--alpha:${(0.54 + i % 5 * 0.08).toFixed(2)}`;
        flakes.appendChild(flake);
      }
      snow.replaceChildren(flakes);
    }

    function cursorMove(event) {
      if (document.hidden || !motionEnabled() || mobile.matches || !finePointer.matches || event.pointerType !== "mouse") return;
      const now = performance.now();
      if (now - lastSpark < 55) return;
      lastSpark = now;
      const rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      if (cursorFrame) cancelAnimationFrame(cursorFrame);
      cursorFrame = requestAnimationFrame(() => {
        cursorFrame = 0;
        art.style.setProperty("--move-x", `${((x / rect.width) - 0.5) * 12}px`);
        art.style.setProperty("--move-y", `${((y / rect.height) - 0.5) * 8}px`);
        const dot = trail.children[spark++ % trail.children.length];
        dot.style.left = `${x}px`;
        dot.style.top = `${y}px`;
        // Reuse a fixed pool: no new DOM nodes on mouse movements.
        if (typeof dot.animate === "function") {
          dot.getAnimations().forEach(animation => animation.cancel());
          dot.animate([
            { opacity: 0.9, transform: "translate(-50%, -50%) scale(.65)" },
            { opacity: 0, transform: `translate(${spark % 2 ? 10 : -10}px, 16px) rotate(35deg) scale(1.1)` },
          ], { duration: 470, easing: "ease-out" });
        }
      });
    }

    function clearCursor() {
      if (cursorFrame) cancelAnimationFrame(cursorFrame);
      cursorFrame = 0;
      art?.style.removeProperty("--move-x");
      art?.style.removeProperty("--move-y");
      trail?.querySelectorAll("i").forEach(dot => dot.getAnimations?.().forEach(animation => animation.cancel()));
    }

    function attachLayout() {
      if (quietPage) return;
      if (!hero) {
        hero = document.querySelector("#menu .banner");
        if (hero) {
          hero.classList.add("vt29-christmas-hero");
          if (/^\/(?:index\.html|trang-chu\.html)?$/i.test(location.pathname)) {
            hero.classList.add("vt29-christmas-home-hero");
            mobileCard = document.createElement("div");
            mobileCard.className = "vt29-christmas-mobile-hero";
            mobileCard.innerHTML = `<strong>Giáng sinh cùng<br>Viễn Thông Hai Tháng Chín</strong><a class="vt29-christmas-cta" href="/dich-vu-dien-nhe-mien-tay-tphcm.html">Xem giải pháp điện nhẹ</a>`;
            hero.appendChild(mobileCard);
          }
          art = decoration("vt29-christmas-hero-art");
          trail = decoration("vt29-christmas-trail");
          for (let i = 0; i < 10; i++) trail.appendChild(document.createElement("i"));
          hero.append(art, trail);
          hero.addEventListener("pointermove", cursorMove, { passive: true });
          hero.addEventListener("pointerleave", clearCursor);
          watch(hero);
          syncEffects();
        }
      }
      if (!foot) {
        foot = document.querySelector("#footer footer");
        if (foot) {
          footerLight = decoration("vt29-christmas-lights vt29-christmas-footer-lights");
          foot.prepend(footerLight);
          watch(footerLight);
        }
      }
    }

    function decoration(className) {
      const element = document.createElement("div");
      element.className = className;
      element.setAttribute("aria-hidden", "true");
      return element;
    }

    const track = "/img/seasonal/jingle-bells-kevin-macleod.mp3";
    let audio;
    let audioFailed = false;
    const gestureEvents = ["click", "pointerup", "keydown"];

    function buildAudio() {
      const element = document.createElement("audio");
      element.dataset.noelAudio = "true";
      element.hidden = true;
      element.preload = "none";
      element.loop = true;
      element.volume = 0.20;
      element.src = track;
      element.addEventListener("pause", () => music.setAttribute("aria-pressed", "false"));
      element.addEventListener("error", () => {
        audioFailed = true;
        stopMusic();
        listenForGesture(false);
        musicStatus.textContent = "Không tải được nhạc Noel.";
      });
      ribbon.appendChild(element);
      return element;
    }

    function stopMusic() {
      if (audio && !audio.paused) audio.pause();
      music.setAttribute("aria-pressed", "false");
    }

    async function startMusic() {
      if (quietPage || muted || audioFailed || document.hidden || Date.now() >= end || (audio && !audio.paused)) return;
      audio ??= buildAudio();
      try {
        await audio.play();
        if (muted || document.hidden || Date.now() >= end) { stopMusic(); return; }
        if (audio.paused) return;
        music.setAttribute("aria-pressed", "true");
        listenForGesture(false);
      } catch (_) {
        // If autoplay is blocked, wait for an ordinary user interaction.
      }
    }

    function wakeMusic(event) {
      if (!event.isTrusted || event.target?.closest?.("[data-music]")) return;
      if (event.type === "keydown" && (event.repeat || event.metaKey || event.ctrlKey || event.altKey || ["Escape", "Tab", "Shift"].includes(event.key))) return;
      startMusic();
    }
    function listenForGesture(on) {
      for (const event of gestureEvents) {
        if (on) document.addEventListener(event, wakeMusic, { capture: true, passive: true });
        else document.removeEventListener(event, wakeMusic, true);
      }
    }
    function toggleMusic() {
      muted = Boolean(audio && !audio.paused);
      try { localStorage.setItem(quietAudioPreference, muted ? "yes" : "no"); } catch (_) { /* optional preference */ }
      if (muted) {
        listenForGesture(false);
        stopMusic();
        musicStatus.textContent = "Đã tắt nhạc Noel.";
      } else {
        listenForGesture(true);
        startMusic();
        musicStatus.textContent = "Đang bật nhạc Noel.";
      }
    }
    music.addEventListener("click", toggleMusic);
    for (const query of [reducedMotion, mobile, finePointer, connection]) query?.addEventListener?.("change", syncEffects);
    document.addEventListener("vt29:seasonal-layout", attachLayout);
    syncEffects();
    attachLayout();

    let expiry;
    function tidy() {
      clearTimeout(expiry);
      listenForGesture(false);
      stopMusic();
      clearCursor();
      observer?.disconnect();
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pageshow", update);
      window.removeEventListener("pagehide", stopMusic);
      document.removeEventListener("vt29:seasonal-layout", attachLayout);
      for (const query of [reducedMotion, mobile, finePointer, connection]) query?.removeEventListener?.("change", syncEffects);
      hero?.removeEventListener("pointermove", cursorMove);
      hero?.removeEventListener("pointerleave", clearCursor);
      hero?.classList.remove("vt29-christmas-hero", "vt29-christmas-home-hero", "vt29-christmas-in-view");
      if (logoWrap) { logoWrap.before(logo); logoWrap.remove(); }
      for (const node of [ribbon, art, snow, trail, mobileCard, footerLight, style]) node?.remove();
      body.classList.remove("vt29-christmas-active", "vt29-christmas-motion", "vt29-christmas-paused");
      document.querySelector("script[data-v29-christmas]")?.remove();
    }

    function update() {
      clearTimeout(expiry);
      if (Date.now() >= end) { tidy(); return; }
      body.classList.toggle("vt29-christmas-paused", document.hidden);
      if (document.hidden) { listenForGesture(false); stopMusic(); clearCursor(); }
      else if (!quietPage && !muted && !audioFailed && (!audio || audio.paused)) { listenForGesture(true); startMusic(); }
      expiry = setTimeout(update, Math.min(end - Date.now(), 2147483647));
    }
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    window.addEventListener("pagehide", stopMusic);
    update();
  }
})();
