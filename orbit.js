(() => {
  const hero = document.querySelector(".hero");
  const canvas = hero.querySelector(".planet");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const sky = hero.querySelector(".sky");
  const logo = document.querySelector(".brand");
  const animations = [];
  let visible = false;
  let frame, lastTime, elapsed = 0;
  let draw, loading = false;

  // Match the starting longitude to the still shown while WebGL loads.
  // Only the selected frame is requested, even with motion turned off.
  const openings = [
    "assets/orbit-00.webp", "assets/orbit-01.webp", "assets/orbit-02.webp",
    "assets/orbit-03.webp", "assets/orbit-04.webp", "assets/orbit-05.webp",
    "assets/orbit-06.webp", "assets/orbit-07.webp", "assets/orbit-08.webp",
    "assets/orbit-09.webp", "assets/orbit-10.webp", "assets/orbit-11.webp",
  ];
  let opening = Math.floor(Math.random() * openings.length);
  try {
    // Storage can be unavailable in private browsing or local file previews.
    const previous = sessionStorage.getItem("jm.clouds");
    if (previous === String(opening)) {
      const step = 1 + Math.floor(Math.random() * (openings.length - 1));
      opening = (opening + step) % openings.length;
    }
    sessionStorage.setItem("jm.clouds", String(opening));
  } catch { /* The random choice still works without storage. */ }
  const startLongitude = opening * 72 / openings.length;
  const still = new Image();
  still.className = "landscape";
  still.alt = "";
  still.fetchPriority = "high";
  still.src = openings[opening];
  canvas.after(still);

  // Each diagonal starts exactly on the previous stroke, 46 SVG units to its left.
  const copies = [...logo.querySelectorAll(".stripe")].map((stripe, i) => {
    const animation = stripe.animate([
      { transform: "translateX(-46px)", opacity: i ? 0 : 1 },
      { transform: "translateX(-46px)", opacity: 1, offset: 0.001 },
      { transform: "translateX(0)", opacity: 1 },
    ], { delay: 220 + i * 560, duration: 560, easing: "cubic-bezier(.33,0,.16,1)", fill: "both" });
    if (reduced.matches) animation.cancel();
    return animation;
  });
  logo.addEventListener("click", () => {
    if (!reduced.matches) copies.forEach(a => { a.currentTime = 0; a.play(); });
  });

  function addStars() {
    // Different intensities and phases avoid synchronized pulsing.
    const rand = Math.random;
    for (let i = 0; i < Math.min(145, Math.round(hero.clientWidth / 9)); i++) {
      const star = document.createElement("i");
      star.style.left = rand() * 100 + "%";
      star.style.top = rand() * 66 + "%";
      star.style.setProperty("--size", 1 + rand() ** 3 * 1.55 + "px");
      star.style.color = rand() < .26 ? "#ffda9f" : "#cfe7ff";
      sky.append(star);
    }
    for (const star of sky.children) {
      const bright = star.tagName === "svg";
      const min = bright ? .42 : .07;
      const intensity = bright ? 1 : .3 + rand() * .7;
      const values = Array.from({length: 22}, () => min + (intensity - min) * rand() ** 2);
      values.push(values[0]);
      animations.push(star.animate(values.map(opacity => ({opacity})), {
        duration: (bright ? 8800 : 4400) + rand() * 6100,
        delay: -rand() * 5000, iterations: Infinity,
      }));
    }
  }

  function tick(now) {
    // Limit fill rate on high-DPI screens and never catch up after tab suspension.
    if (lastTime === undefined || now - lastTime >= 32) {
      if (lastTime !== undefined) elapsed += Math.min(100, now - lastTime) / 1000;
      lastTime = now;
      draw(elapsed);
    }
    frame = requestAnimationFrame(tick);
  }

  function update() {
    const active = !reduced.matches && !document.hidden;
    const running = active && visible;
    if (running && !animations.length) addStars();
    for (const a of animations) running ? a.play() : a.pause();
    // The fixed logo stays visible even when the Earth scrolls off screen.
    for (const a of copies) {
      if (a.playState !== "finished" && a.playState !== "idle") active ? a.play() : a.pause();
    }
    cancelAnimationFrame(frame);
    lastTime = undefined;
    if (!running) return;
    if (draw) frame = requestAnimationFrame(tick);
    else if (!loading) {
      loading = true;
      createGlobe().then(render => {
        draw = render;
        update();
      }).catch(() => {
        // Keep the first frame visible if the renderer or textures are unavailable.
        canvas.classList.remove("ready");
      });
    }
  }

  reduced.addEventListener("change", () => {
    if (reduced.matches) copies.forEach(a => a.cancel());
    update();
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio >= .001;
    update();
  }, { threshold: .001 }).observe(hero);
  document.addEventListener("visibilitychange", update);
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    draw = null;
    elapsed = 0;
    cancelAnimationFrame(frame);
    canvas.classList.remove("ready");
  });
  canvas.addEventListener("webglcontextrestored", () => { loading = false; update(); });
  update();

  async function createGlobe() {
    const gl = canvas.getContext("webgl2", {
      alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "low-power",
    });
    if (!gl) return null;

    // The lower half of the 1983 × 793 sky holds the complete Earth and flare.
    // Share its projection between the surface, atmosphere, and cloud passes.
    const skyWidth = 1983, sceneHeight = 793 / 2;
    const scene = `
      const float radius = 3740.;
      const float centerX = 995.;
      const float bottom = radius - 247.;
      const float height = ${sceneHeight};
    `;
    const revolutionSeconds = 5200;
    const cloudDrift = 1.16;
    const program = gl.createProgram();
    function shader(program, type, source) {
      const s = gl.createShader(type);
      gl.shaderSource(s, "#version 300 es\n" + source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program, s);
      gl.deleteShader(s);
    }
    shader(program, gl.VERTEX_SHADER, `
      out vec2 uv;
      void main() {
        uv = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
        gl_Position = vec4(uv * 2. - 1., 0., 1.);
      }`);
    shader(program, gl.FRAGMENT_SHADER, `
      precision highp float;
      in vec2 uv;
      out vec4 fragment;
      uniform sampler2D night, clouds;
      uniform float seconds, cloudOffset;
      uniform vec2 crop;

      const float PI = 3.14159265;
      ${scene}
      const float camera = 2.;
      vec2 surface(vec3 ray, float r) {
        float b = -ray.z * camera;
        float t = b - sqrt(max(0., b*b - camera*camera + r*r));
        vec3 n = (vec3(0.,0.,camera) + t * ray) / r;
        // Tilt the spin axis away from the camera.
        n.yz = mat2(.984808,.173648,-.173648,.984808) * n.yz;
        return vec2(atan(n.x,n.z), -2. * asin(n.y)) / (2.*PI) + .5;
      }

      float vapor(vec2 p) {
        // Smaller turbulent bands break up the edges of the satellite cloud cover.
        float mass = texture(clouds, p).r;
        float detail = texture(clouds, p * 5. + vec2(.28,.38)).r;
        float wisps = texture(clouds, p * 15.).r;
        float mist = texture(clouds, p * 29.).r;
        return smoothstep(.135, .66, mass*.48 + detail*.31 + wisps*.18 + mist*.12);
      }

      // Scatter tiny amber lights across the rotating night side. Keep each
      // light inside its cell, with a wider halo on the brightest cities.
      float cityLights(vec2 p, float chance, float size) {
        vec3 seed = fract(floor(p).xyx * vec3(.1031,.1030,.0973));
        seed += dot(seed,seed.yzx + 33.33);
        vec3 h = fract((seed.xxy + seed.yzz) * seed.zyx);
        vec2 q = (fract(p)-.5 + (h.xy-.5)*.56) * vec2(1.,.49);
        float r2 = dot(q,q) / (size*size);
        return smoothstep(1.-chance,1.,h.z) * (exp(-r2*1.4) + .21*exp(-r2*.23));
      }

      // Atmospheric scattering and the sun use the same limb as the surface.
      vec3 sunrise(vec2 p, float depth) {
        float t = seconds;
        float sunX = -630. + 3.5*sin(.31*t) + .75*sin(.88*t);
        vec2 sun = vec2(sunX, sqrt(radius*radius - sunX*sunX));
        vec2 normal = sun/radius;
        vec2 q = vec2(dot(p-sun,vec2(normal.y,-normal.x)), -depth);
        q.y -= 2.5 + 1.12*sin(.94*t) + .45*sin(2.14*t);
        float r = length(q);
        if (r > 235. || depth > 56.) return vec3(0.);
        float pulse = 1. + .086*sin(2.21*t) + .073*sin(3.73*t) + .055*sin(1.13*t);
        float angle = atan(q.y,q.x);
        // Long diffraction spikes and a finer, independently shifting fan.
        float a = angle + .035*sin(.83*t) + .012*sin(2.11*t);
        float longRay = pow(abs(cos(6.*a-.25)), 105.);
        float fineRay = pow(abs(sin(17.*angle+.65*sin(.76*t))), 36.);
        float shimmer = .56 + .26*sin(9.*angle + 2.3*t) + .18*sin(31.*angle - t*3.1);
        float rays = (longRay + fineRay*.58) * shimmer * exp(-r*.024);
        float glow = exp(-r*.026/pulse);
        float core = exp(-r*.104);
        float streak = exp(-abs(q.y)*.52 - abs(q.x)*.013);
        vec3 light = vec3(1.,.46,.063)*(glow*1.22 + rays*.78);
        light += vec3(1.,.71,.3) * (.37*streak + .79*core) * pulse;
        light += vec3(1.,.91,.72) * exp(-r*r*.012);
        return light * (1.-smoothstep(176.,234.,r)) * (1.-smoothstep(0.,55.,depth));
      }

      vec3 atmosphere(float depth, float distanceToSun) {
        float d = abs(depth);
        float warmth = exp(-distanceToSun*distanceToSun*.000033);
        float rim = exp(-d*d*.166);
        vec3 blue = vec3(.003,.8,1.) * exp(-d*.103)
                  + vec3(0.,.092,.37) * exp(-d*.047);
        vec3 amber = vec3(1.,.68,.22) * exp(-d*.090);
        return mix(blue,amber,warmth) + rim*mix(vec3(.69,.31,.19),vec3(.61,.51,.49),warmth);
      }

      void main() {
        vec2 p = vec2(crop.x + uv.x * crop.y - centerX, bottom + uv.y * height);
        float depth = radius - length(p);
        if (depth < -145.) { fragment = vec4(0.); return; }
        float falloff = 1. - .32*smoothstep(630.,1120.,abs(p.x));
        vec3 air = atmosphere(depth, abs(p.x+630.)) * falloff + sunrise(p,depth);
        if (depth < 0.) {
          // Premultiplied light over the starfield, fading into empty space.
          float opacity = max(air.r, max(air.g,air.b));
          fragment = vec4(air, opacity);
          return;
        }
        vec3 ray = normalize(vec3(p, -radius*sqrt(camera*camera-1.)));
        vec2 land = surface(ray, 1.);
        vec2 weather = surface(ray, 1.002);
        float spin = seconds / ${revolutionSeconds.toFixed(2)};
        land.x += .041 - spin;
        weather.x += -.226 - cloudOffset - spin * 1.1;
        weather.x += .0015 * sin(weather.y * 100. + seconds * .014);

        float map = texture(night, land).r;
        float lights = smoothstep(.12, .90, map);
        // Wrap evenly at the longitude seam.
        vec2 grid = fract(land) * vec2(2112.,1056.);
        float towns = cityLights(grid, .072 + .32*map, .093);
        float cities = cityLights(grid*.25, .097 + map*.32, .052);
        float bloom = textureLod(night, land, 2.3).r;
        float coast = smoothstep(.027,.12,map);
        float sun = exp(-abs(p.x+630.)*.0028);
        float haze = exp(-depth*.022);

        vec3 base = mix(vec3(.006,.056,.145), vec3(.038,.14,.30), coast);
        base += vec3(1.,.42,.047) * (lights * .46 + max(0.,bloom-.1)*.26);
        base += vec3(1., .467,.078) * (towns * 1.9 + cities * 3.67);
        base = mix(vec3(.018,.079,.18), base, smoothstep(9.,52.,depth));
        float density = vapor(weather);
        float edge = density - vapor(weather - vec2(.00020,.00047));
        float backlight = density - vapor(weather - vec2(.0015,.0024));
        float lit = clamp(.26 + edge*1.17 + backlight*.40 + density*.24, 0., 1.);
        vec3 shade = mix(vec3(.018,.070,.15),vec3(.24,.48,.82), lit);
        shade = mix(shade, vec3(1.,.68,.32), smoothstep(.52,.89,lit) * min(1.,.53 + sun + haze));
        vec3 color = mix(base,shade,density*.31);
        color += haze * mix(vec3(.04,.214,.43), vec3(.79,.40,.1), sun);
        fragment = vec4(color*smoothstep(0.,13.,depth) + air, 1.);
      }`);
    function link(program) {
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    }
    link(program);
    // Each instance is a volume-rendered cumulus cluster. The atlas stores
    // skylight, direct sun, scattered light and opacity. Place the clusters
    // on the globe so their depth and orientation follow the rotating sphere.
    const banks = gl.createProgram();
    shader(banks, gl.VERTEX_SHADER, `
      layout(location=0) in vec4 bank;
      uniform float turn;
      uniform vec2 crop;
      out vec2 tile, local;
      out vec4 lighting;
      ${scene}

      void main() {
        const float focal = radius * 1.7320508;
        // The repeating 72° sector wraps well outside the field of view.
        float angle = radians(mod(bank.x + turn + 36., 72.) - 36.);
        float latitude = radians(bank.y);
        vec3 n = vec3(sin(angle)*cos(latitude), sin(latitude), cos(angle)*cos(latitude));
        n.yz = mat2(.984808,-.173648,.173648,.984808) * n.yz;
        float scale = focal / (2. - n.z);
        vec2 center = scale * n.xy;
        vec2 up = normalize(center);
        vec2 right = vec2(up.y, -up.x);
        local = vec2(gl_VertexID % 2, gl_VertexID / 2);
        tile = vec2(mod(abs(bank.w),4.),floor(abs(bank.w)/4.));
        // The cloud base sits near the bottom of the tile, tangent to the surface.
        float depth = radius - length(center);
        float width = bank.z * scale / 4200. * (.56 + .51 * smoothstep(25.,120.,depth));
        vec2 pos = center + width * (right*(local.x-.5) + up*((.80-local.y)*.43 + (local.x-.5)*.12));
        lighting = vec4(exp(-abs(pos.x+630.)*.0015), depth, bank.w < 0. ? .064 : 1., radius-length(pos));
        gl_Position = vec4(2.*(pos.x+centerX-crop.x)/crop.y-1.,
          2.*(pos.y-bottom)/height-1.,0.,1.);
      }`);
    shader(banks, gl.FRAGMENT_SHADER, `
      precision highp float;
      in vec2 tile, local;
      in vec4 lighting;
      uniform sampler2D volumes;
      out vec4 fragment;

      void main() {
        vec4 v = texture(volumes, (tile + local) / vec2(4.,3.));
        float haze = exp(-lighting.y*.015);
        float sun = lighting.x;
        float rim = clamp(v.g*1.27 + v.b*.38,0.,1.);
        float light = lighting.z;
        vec3 color = mix(vec3(.009,.060,.15), vec3(.23,.44,.70), v.r * (.53+.47*light));
        color += vec3(.20,.17,.11) * v.b * light;
        color = mix(color, vec3(1.24,.81,.38), rim * min(1.,.55+sun) * light);
        vec3 air = mix(vec3(.16,.40,.83),vec3(1.19,.66,.25),sun*sun);
        color = mix(color, air, haze*.58);
        color += vec3(.25,.11,.031)*sun*sun*(v.r + haze);
        float alpha = v.a * (1.-smoothstep(.64,.94,local.y));
        vec2 q = (local - vec2(.53,.81)) * vec2(2.15,9.);
        float shadow = .56 * exp(-dot(q,q)*1.3);
        float combined = alpha + shadow*(1.-alpha);
        color = mix(vec3(.005,.027,.073), color, alpha/max(.001,combined));
        fragment = vec4(color,combined * smoothstep(4.,25.,lighting.w));
      }`);
    link(banks);

    // Longitude, latitude, width, and atlas cell (negative for shaded billows).
    const field = [];
    let seed = 13058;
    function next() {
      seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    function band(lon1, lat1, lon2, lat2, count, width, scatter) {
      for (let i = 0; i < count; i++) {
        const t = (i + next()*.7) / count;
        const lon = lon1 + (lon2-lon1)*t;
        const lat = lat1 + (lat2-lat1)*t + scatter*(.5-next());
        const size = width * (.55 + next()*.53) * (.51+.5*Math.sin(t*Math.PI));
        field.push([lon, lat, size, Math.floor(next()*12)]);
        // Smaller, shaded billows line the near side of each cloud bank.
        field.push([lon+size*.0006, lat-size*.0043, size*.74, -1-Math.floor(next()*11)]);
      }
    }
    band(-36, 43.5, 36, 43, 106, 91, 1.5);
    band(-21.4, 32.7, -3.5, 44.8, 51, 138, 0.9);
    band(-15.8, 35.4, -6.9, 41.5, 34, 167, 1.2);
    band(-8.3, 31.4, 1.6, 42.0, 35, 150, 1.6);
    band(-4.5, 33.5, 3.8, 40.8, 29, 183, 1.55);
    band(-3.0, 34.6, 2.8, 40.4, 19, 178, 1.0);
    band(3.4, 38.1, 9.8, 41.0, 18, 128, 1.0);
    band(4.8, 33.3, 11.5, 36.4, 16, 183, 1.35);
    band(10.3, 37.9, 18.7, 29.5, 28, 153, 1.5);
    band(10.5, 42.3, 26.1, 35.1, 40, 157, 1.45);
    band(18.5, 32.6, 32.3, 41.9, 39, 182, 1.7);
    band(24.2, 33.7, 33.4, 41.5, 33, 139, 2.1);
    band(-39.2, 33.4, -27, 43.5, 34, 170, 2.2);
    band(-30.4, 32.8, -22.0, 37.6, 24, 161, 1.8);
    band(-28.2, 39.7, -14.9, 43.7, 30, 115, 1.2);
    field.sort((a,b) => b[1] - a[1]);
    const instances = gl.createVertexArray();
    gl.bindVertexArray(instances);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(field.flat()), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);
    gl.vertexAttribDivisor(0,1);
    gl.bindVertexArray(null);

    async function texture(name, url, unit, targetProgram = program) {
      const image = new Image();
      image.src = url;
      await image.decode();
      const width = Math.min(image.width, gl.getParameter(gl.MAX_TEXTURE_SIZE), hero.clientWidth < 760 ? 4096 : 8192);
      const bitmap = await createImageBitmap(image, {resizeWidth: width, resizeHeight: Math.round(width * image.height / image.width)});
      const target = gl.TEXTURE_2D;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(target, gl.createTexture());
      if (targetProgram === banks) gl.texImage2D(target, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      else gl.texImage2D(target, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, bitmap);
      bitmap.close();
      gl.generateMipmap(target);
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(target, gl.TEXTURE_WRAP_T, unit === 0 ? gl.CLAMP_TO_EDGE : gl.REPEAT);
      gl.useProgram(targetProgram);
      gl.uniform1i(gl.getUniformLocation(targetProgram, name), unit);
    }
    await Promise.all([
      texture("night", "assets/earth.webp", 0),
      texture("clouds", "assets/clouds.webp", 1),
      texture("volumes", "assets/banks.webp", 2, banks),
    ]);
    const wind = gl.getUniformLocation(banks, "turn");
    const skyCrop = gl.getUniformLocation(banks, "crop");
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const crop = gl.getUniformLocation(program, "crop");
    const clock = gl.getUniformLocation(program, "seconds");
    gl.useProgram(program);
    gl.uniform1f(gl.getUniformLocation(program, "cloudOffset"), startLongitude / 360);
    let resize = true;
    new ResizeObserver(() => {
      resize = true;
      if (reduced.matches && draw && canvas.classList.contains("ready")) draw(elapsed);
    }).observe(hero);
    return seconds => {
      gl.useProgram(program);
      if (resize) {
        const scale = Math.min(devicePixelRatio, 1.5, 2080/canvas.clientWidth);
        canvas.width = Math.round(canvas.clientWidth * scale);
        canvas.height = Math.round(canvas.clientHeight * scale);
        gl.viewport(0,0,canvas.width,canvas.height);
        const bounds = canvas.getBoundingClientRect();
        const width = Math.min(skyWidth, sceneHeight * bounds.width / bounds.height);
        const position = parseFloat(getComputedStyle(still).objectPosition)/100;
        const left = (skyWidth - width) * position;
        gl.uniform2f(crop, left, width);
        gl.useProgram(banks);
        gl.uniform2f(skyCrop, left, width);
        gl.useProgram(program);
        resize = false;
      }
      gl.uniform1f(clock, seconds);
      gl.drawArrays(gl.TRIANGLES,0,3);
      gl.useProgram(banks);
      gl.uniform1f(wind, startLongitude + seconds * 360 * cloudDrift / revolutionSeconds);
      gl.enable(gl.BLEND);
      gl.bindVertexArray(instances);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,field.length);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
      canvas.classList.add("ready");
    };
  }
})();
