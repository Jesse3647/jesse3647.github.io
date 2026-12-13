const nav = document.querySelector("nav");
function updateNav() {
  nav.classList.toggle("at-top", window.scrollY <= 8);
}
updateNav();
window.addEventListener("scroll", updateNav, { passive: true });

function animateAbout(section) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const traits = section.querySelectorAll(".traits span");
  const front = section.querySelector(".near-side");
  const back = section.querySelector(".far-side");
  const moons = [
    { dot: section.querySelector("#amber-moon"), rx: 114, ry: 29, phase: 2.51, period: 17 },
    { dot: section.querySelector("#blue-moon"), rx: 143, ry: 38, phase: -.785, period: 24 },
  ];
  const stars = [...section.querySelectorAll(".sparkles use")].map((star, i) => {
    const glint = new KeyframeEffect(star, {
      opacity: [.55, .82, .63, .7, .46, 1, .6, .74, .55],
      easing: "ease-in-out",
    }, { duration: 3800 + i * 610, delay: -i * 1370, iterations: Infinity });
    return new Animation(glint, document.timeline);
  });
  let visible = false, frame, previous, elapsed = 0, current = 0;

  function draw(seconds) {
    const next = Math.floor(seconds / 3.8) % traits.length;
    if (next !== current) {
      traits[current].classList.remove("current");
      traits[next].classList.add("current");
      current = next;
    }
    for (const { dot, rx, ry, phase, period } of moons) {
      const angle = phase - seconds * 2 * Math.PI / period;
      const depth = Math.sin(angle);
      // Project a circular orbit onto the tilted ellipse. Only the near arc crosses the globe.
      dot.setAttribute("cx", 150 + rx * Math.cos(angle));
      dot.setAttribute("cy", 102 + ry * depth);
      const layer = depth > 0 ? front : back;
      if (dot.parentNode !== layer) layer.append(dot);
    }
  }

  function tick(now) {
    if (previous !== undefined) elapsed += (now - previous) / 1000;
    previous = now;
    draw(elapsed);
    frame = requestAnimationFrame(tick);
  }

  function update() {
    cancelAnimationFrame(frame);
    previous = undefined;
    const running = visible && !document.hidden && !reduced.matches;
    for (const star of stars) {
      if (running) star.play();
      else if (reduced.matches) star.cancel();
      else if (star.playState === "running") star.pause();
    }
    if (reduced.matches) {
      elapsed = 0;
      draw(0);
    }
    if (running) frame = requestAnimationFrame(tick);
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio >= .15;
    update();
  }, { threshold: .15 }).observe(section);
  document.addEventListener("visibilitychange", update);
  reduced.addEventListener("change", update);
}
animateAbout(document.querySelector("#about"));

// Start with posters only. The HTML player still works without JavaScript.
const demos = document.querySelectorAll("video");
const offscreen = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) entry.target.pause();
  }
});

for (const demo of demos) {
  offscreen.observe(demo);
  const project = demo.closest("article");
  const title = project.querySelector("h3").textContent;
  const overlay = document.createElement("button");
  const label = document.createElement("span");
  overlay.className = "play";
  overlay.append(label);
  demo.after(overlay);
  const fallback = project.querySelector(".watch");
  const watch = fallback && document.createElement("button");
  if (watch) {
    watch.className = "watch";
    fallback.replaceWith(watch);
  }

  function syncPlayer() {
    const started = !demo.paused || (demo.currentTime > 0 && !demo.ended);
    const action = demo.ended ? "Replay" : !demo.paused ? "Pause" : started ? "Resume" : "Watch";
    label.textContent = demo.ended ? "Replay" : "Play demo";
    overlay.setAttribute("aria-label", label.textContent + " — " + title);
    if (watch) {
      watch.textContent = action + " demo";
      watch.dataset.state = demo.paused ? "paused" : "playing";
    }
    // Use native controls for keyboard playback, scrubbing and fullscreen.
    const transferFocus = document.activeElement === (started ? overlay : demo);
    demo.controls = started;
    overlay.hidden = started;
    if (transferFocus) (started ? demo : overlay).focus({ preventScroll: true });
  }

  async function toggle(event) {
    event.preventDefault();
    if (!demo.paused) {
      demo.pause();
      return;
    }
    if (demo.getBoundingClientRect().top < nav.getBoundingClientRect().bottom) {
      demo.scrollIntoView({ block: "center" });
    }
    try {
      await demo.play();
    } catch (error) {
      if (error.name === "AbortError") return;
      overlay.remove();
      demo.controls = true;
      watch?.replaceWith(fallback);
    }
  }

  overlay.addEventListener("click", toggle);
  watch?.addEventListener("click", toggle);
  demo.addEventListener("play", () => {
    for (const other of demos) {
      if (other !== demo) other.pause();
    }
  });
  for (const event of ["play", "pause", "ended"]) demo.addEventListener(event, syncPlayer);
  syncPlayer();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) demos.forEach(demo => demo.pause());
});
