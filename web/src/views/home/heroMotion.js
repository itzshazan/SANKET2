import gsap from 'gsap';
import { drawReportFallback, makeReportScreens, reportDistrict } from './reportScreens.js';
import { districts, shadeRelief } from './terrain.js';

const range = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));
function smooth(x, a, b) {
  const t = range(x, a, b);
  return t * t * (3 - 2 * t);
}
const degrees = Math.PI / 180;
// 0–1 is the original hero. The reporting sequence continues on the same clock.
export const HERO_END = 1.8;

// All layers share one scroll coordinate. The two turns have a quiet interval
// between them so the reader can pause on the side view of the mountains.
function pose(p, w, h, small) {
  const rise = smooth(p, 0.065, 0.245),
    swing = smooth(p, 0.42, 0.605);
  const zoom = smooth(p, 0.22, 0.44);
  const side = rise - swing;
  const initial = small ? Math.min(w * 0.73, h * 0.375) : Math.min(w * 0.302, h * 0.46);
  const middle = small ? Math.min(0.71 * w, h * 0.5) : Math.min(w * 0.375, h * 0.65);
  const end = small ? Math.min(w * 0.874, h * 0.64) : Math.min(w * 0.47, h * 0.82);
  const low = h < 700;
  const mapCenter = low ? 0.547 : 0.565;
  const t = range(p, 1, HERO_END);
  const reveal = smooth(t, 0.029, 0.15);
  const focus = smooth(t, 0.252, 0.403);
  const review = smooth(t, 0.508, 0.612);
  const unfold = smooth(t, 0.735, 0.825);
  const relief = smooth(t, 0.805, 0.917);
  const travel = smooth(t, 0.728, 0.946);
  const pin = smooth(t, 0.867, 0.949);
  const report = {
    progress: t, opening: reveal, focus, review, unfold, travel, pin,
    expose: 0.82 * smooth(t, 0.484, 0.508) * (1 - smooth(t, 0.508, 0.551)),
    lock: smooth(t, 0.365, 0.457),
    shutter: smooth(t, 0.468, 0.505),
    confirmed: smooth(t, 0.931, 0.986),
    send: smooth(t, 0.68, 0.751),
  };
  const originalTilt = small ? 40 + 17 * rise - 37 * swing : 42 + 16 * rise - 32 * swing;
  return {
    report,
    x: w * (small ? 0.5 : 0.5 + 0.157 * rise + 0.054 * swing + 0.011 * zoom - 0.018 * reveal),
    y:
      h *
      (small
        ? 0.515 +
          ((low ? 0.66 : 0.625) - 0.515) * side +
          (mapCenter - 0.515) * swing +
          0.074 * smooth(p, 0.863, 0.929) - (low ? 0 : 0.052) * reveal +
          (low || w > h * 0.6 ? 0.078 : 0.022) * unfold
        : 0.752 - 0.138 * rise + 0.055 * swing - 0.11 * reveal),
    size: initial * (1 - rise) + middle * side + end * swing + end * (small ? -0.04 : 0.048) * reveal,
    tilt: originalTilt * (1 - reveal) + 24 * reveal - 13 * focus - 4 * review + 35 * relief,
    turn: 13 + 33 * rise + 4 * zoom - 54 * swing + 14 * reveal - 13 * focus + 5 * review + 11 * relief,
    foot: smooth(p, 0.1, 0.225) - smooth(p, 0.44, 0.551),
    relief: 1 - smooth(p, 0.42, 0.575) + relief,
    road: smooth(p, 0.87, 0.919) * (1 - smooth(t, 0.15, 0.18)),
    wipe: smooth(p, 0.913, 0.975),
  };
}

// Same camera, rotation order and 3-unit housing width as the WebGL model.
// Projecting instead of hard-coding screen pixels also keeps the focus rings
// and touch targets on the same coordinates in the CSS fallback.
function project({ u, v }, state) {
  const x = (u - 0.5) * 2.8,
    y = (0.5 - v) * 1.708;
  const a = state.turn * degrees,
    b = state.tilt * degrees;
  const horizontal = x * Math.cos(a) - y * Math.sin(a);
  const vertical = x * Math.sin(a) + y * Math.cos(a);
  const scale = ((state.size / 3) * 9) / (9 + vertical * Math.sin(b) - 0.012 * Math.cos(b));
  return {
    x: state.x + scale * horizontal,
    y: state.y - scale * (vertical * Math.cos(b) + 0.012 * Math.sin(b)),
  };
}

async function loadReportScreens(section, signal) {
  const photos = Array.from(section.querySelectorAll('.sn-field-act img'));
  await Promise.all(photos.map(img => {
    img.loading = 'eager';
    return img.decode();
  }));
  await document.fonts.ready;
  if (!signal.aborted) return makeReportScreens(...photos);
}

// The existing short landscape layout presents the story as static steps.
// Use the same camera, attachment and pin as the animated tablet.
export function showStaticReport(section) {
  const controller = new AbortController();
  const { signal } = controller;
  const frames = section.querySelectorAll('.sn-field-still');
  async function paint() {
    const screens = await loadReportScreens(section, signal);
    if (!screens) return;
    const map = section.querySelector('.sn-basemap');
    for (const [i, frame] of frames.entries()) {
      if (i === 2) {
        const response = await fetch(map.dataset.source, { signal });
        if (!response.ok) return;
        const data = new Uint8Array(await response.arrayBuffer());
        if (signal.aborted) return;
        shadeRelief(map, data);
      }
      drawReportFallback(frame, screens, i + 1, map);
      frame.classList.add('ready');
    }
  }
  paint().catch(error => {
    if (!signal.aborted) console.warn('Field report preview is unavailable.', error);
  });
  return () => {
    controller.abort();
    frames.forEach(frame => {
      frame.classList.remove('ready');
      frame.width = frame.height = 0;
    });
  };
}

export function animateHero(section, small, select) {
  const get = (s) => section.querySelector(s);
  const stage = get('.sn-stage'),
    viewport = get('.sn-hardware'),
    canvas = get('.sn-model');
  const pins = Array.from(section.querySelectorAll('.sn-location'));
  const map = get('.sn-basemap'),
    photo = get('.device-road'),
    analysis = get('.device-mask');
  const fallback = get('.sn-standin'),
    hand = get('.sn-hand'),
    shadow = get('.sn-ground');
  const fieldFallback = get('.sn-report-fallback');
  const fieldHit = get('.sn-field-hit');
  // Taps advance the same scroll animation as a wheel or swipe.
  const actions = [
    { u: 0.672, v: 0.665, width: 0.15, height: 0.085, next: 1.365, label: 'Open the camera in the demo' },
    { u: 0.9, v: 0.5, width: 0.104, height: 0.104, next: 1.495, label: 'Take the sample photo' },
    { u: 0.755, v: 0.856, width: 0.37, height: 0.08, next: 1.795, label: 'Send the sample report in the demo' },
  ];
  let screens, loadingScreens = false, fallbackFrame = -1, currentAction;
  function positionFieldControl(state) {
    const { opening, focus, review, progress } = state.report;
    let action;
    if (screens && opening === 1) {
      if (focus === 0) action = actions[0];
      else if (focus === 1 && progress < 0.508) action = actions[1];
      else if (review === 1 && progress < 0.728) action = actions[2];
    }
    if (currentAction !== action) {
      currentAction = action;
      fieldHit.hidden = !action;
      if (action) fieldHit.setAttribute('aria-label', action.label);
    }
    if (!action) return;
    const { x, y } = project(action, state);
    fieldHit.style.width = Math.max(44, state.size * action.width) + 'px';
    fieldHit.style.height = Math.max(44, state.size * action.height) + 'px';
    fieldHit.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%, -50%) rotate(' + -state.turn + 'deg)';
  }
  async function prepareReport() {
    loadingScreens = true;
    try {
      screens = await loadReportScreens(section, abort.signal);
      if (!screens) return;
      tablet?.setReportScreens(screens);
      schedule();
    } catch (error) {
      if (!disposed) console.warn('Field report media is unavailable.', error);
    }
  }
  const prints = [get('.print-left'), get('.print-right')];
  const abort = new AbortController();
  const progress = { value: 0 },
    pointer = { x: 0, y: 0 },
    entrance = { value: 0 }; // 0: below the stage and turned away, 1: in place
  const stepAt = (p) => (p < 0.693 ? 0 : p < 0.783 ? 1 : 2);
  let w,
    h,
    base,
    tablet,
    disposed = false,
    last = -1,
    manual = null,
    frame = 0;
  function render() {
    frame = 0;
    if (disposed || !base) return;
    const p = progress.value;
    const state = pose(p, w, h, small);
    if (p > 0.48 && !loadingScreens) prepareReport();
    const drift = 1 - smooth(p, 0.03, 0.15);
    state.turn += pointer.x * drift * 3;
    state.tilt += pointer.y * drift * 3;
    const away = (1 - entrance.value) * drift;
    state.y += away * h * (small ? 0.85 : 0.6);
    state.turn += away * 75;
    state.size *= 1 - away * 0.3;
    if (!small)
      prints.forEach((print, i) => {
        const distance = (i ? 12 : 16) * drift;
        print.style.translate = pointer.x * distance + 'px ' + pointer.y * distance + 'px';
      });
    const { x, y, size, turn, tilt, road, wipe } = state;
    viewport.style.transform =
      'translate3d(' +
      (x - base / 2) +
      'px,' +
      (y - base / 2) +
      'px,0) scale(' +
      (1.5 * size) / base +
      ')';
    shadow.style.transform =
      'translate3d(' +
      (x - size * 0.46) +
      'px,' +
      (y + size * 0.275) +
      'px,0) scale(' +
      size / 500 +
      ')';
    if (tablet) {
      tablet.render(state);
    } else {
      fallback.style.transform =
        'perspective(' + base * 2 + 'px) rotateX(' + tilt + 'deg) rotateZ(' + -turn + 'deg)';
      photo.style.opacity = analysis.style.opacity = road;
      analysis.style.clipPath = 'inset(0 ' + (100 - wipe * 100) + '% 0 0)';
      get('.sn-relief').style.opacity = 1 - smooth(p, 0.055, 0.14);
      fallback.style.opacity = smooth(p, 0.055, 0.14);
      const { opening, focus, review, unfold } = state.report;
      const index = unfold > 0.5 ? 3 : review > 0 ? 2 : focus > 0.5 ? 1 : 0;
      const detail = index === 1 ? state.report.lock : index === 3 ? state.report.confirmed : 0;
      const frameId = index * 100 + Math.round(detail * 40);
      if (screens && frameId !== fallbackFrame) {
        drawReportFallback(fieldFallback, screens, index, map, state.report);
        fallbackFrame = frameId;
      }
      fieldFallback.style.opacity = screens ? opening : 0;
    }
    const targets = districts.map((d) => project(d, state));
    const opacity = smooth(p, 0.535, 0.587) * (1 - smooth(p, 0.857, 0.895));
    const choice = stepAt(p);
    if (manual && (choice !== manual.step || opacity === 0)) manual = null;
    const active = manual?.index ?? choice;
    if (active !== last) {
      last = active;
      select(active);
    }
    for (let i = 0; i < pins.length; i++) {
      const pin = pins[i],
        location = targets[i];
      pin.style.transform =
        'translate3d(' + location.x + 'px,' + location.y + 'px,0) translate(-50%,-50%)';
      pin.style.opacity = opacity;
      pin.style.visibility = opacity > 0.01 ? 'visible' : 'hidden';
      pin.style.pointerEvents = opacity > 0.65 && p >= 0.598 ? 'auto' : 'none';
      pin.tabIndex = opacity > 0.65 && p >= 0.598 ? 0 : -1;
    }
    positionFieldControl(state);
    if (p > 1) {
      const t = state.report.progress;
      const send = t > 0.581;
      // Use the very same projection as the district taps, including on narrow screens.
      const point = project(send ? { u: 0.91, v: 0.856 } : { u: 0.9, v: 0.5 }, state);
      const reach = send
        ? smooth(t, 0.621, 0.692) * (1 - smooth(t, 0.708, 0.77))
        : smooth(t, 0.458, 0.485) * (1 - smooth(t, 0.508, 0.574));
      const x = point.x + size * 0.34 * (1 - reach);
      const y = point.y - size * 0.15 * (1 - reach);
      hand.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) translate(-20.7%, -83.75%)';
      hand.style.opacity = Math.min(1, reach * 2);
      hand.style.visibility = reach > 0 ? 'visible' : 'hidden';
      return;
    }
    const first = smooth(p, 0.654, 0.705),
      second = smooth(p, 0.747, 0.795);
    const lift = 4 * first * (1 - first) + 4 * second * (1 - second);
    const arrive = smooth(p, 0.553, 0.633),
      leave = smooth(p, 0.831, 0.905);
    const fingertip = (key) =>
      targets[0][key] * (1 - first) + targets[1][key] * (first - second) + targets[2][key] * second;
    const hx = fingertip('x') + w * ((1 - arrive) * 0.28 + leave * 0.18);
    const hy =
      fingertip('y') -
      size * ((small ? 0.1 : 0.48) * (1 - arrive) + (small ? 0.078 : 0.114) * lift + 0.35 * leave);
    hand.style.transform =
      'translate3d(' +
      hx +
      'px,' +
      hy +
      'px,0) translate(-20.7%,-85.6%) rotate(' +
      ((small ? 23 : -3) + lift * 4 + 5 * leave) +
      'deg)';
    hand.style.opacity = manual ? 0 : smooth(p, 0.55, 0.603) * (1 - smooth(p, 0.853, 0.904));
    hand.style.visibility = p > 0.55 && p < 0.905 ? 'visible' : 'hidden';
    const contact = manual ? 1 : arrive * (1 - leave) * (1 - lift);
    pins[active].style.setProperty('--contact', contact);
  }
  function resize() {
    w = stage.clientWidth;
    h = stage.clientHeight;
    base = 1.5 * pose(1, w, h, small).size;
    viewport.style.width = base + 'px';
    hand.style.width = Math.max(base * 0.86, small ? w * 1.08 : w * 0.58) + 'px';
    tablet?.resize(base);
    render();
  }
  const on = (node, type, listener) =>
    node.addEventListener(type, listener, { signal: abort.signal });
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(render);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  resize();

  pins.forEach((pin, index) => {
    const choose = () => {
      manual = { index, step: stepAt(progress.value) };
      render();
    };
    on(pin, 'click', choose);
    on(pin, 'focus', () => {
      if (pin.matches(':focus-visible')) choose();
    });
  });
  if (!small && window.matchMedia('(pointer: fine)').matches) {
    const updateX = gsap.quickTo(pointer, 'x', {
      duration: 0.65,
      ease: 'power2.out',
      onUpdate: schedule,
    });
    const updateY = gsap.quickTo(pointer, 'y', {
      duration: 0.65,
      ease: 'power2.out',
      onUpdate: schedule,
    });
    on(stage, 'pointermove', (e) => {
      if (progress.value > 0.15) return;
      const { left, top, width, height } = stage.getBoundingClientRect();
      updateX(((e.clientX - left) / width) * 2 - 1);
      updateY(((e.clientY - top) / height) * 2 - 1);
    });
    on(stage, 'pointerleave', () => {
      updateX(0);
      updateY(0);
    });
  }
  const loseContext = () => {
    viewport.classList.remove('has-webgl');
    tablet?.dispose();
    tablet = null;
    render();
  };
  on(canvas, 'webglcontextlost', loseContext);
  on(photo, 'load', schedule);
  on(analysis, 'load', schedule);

  async function init() {
    const response = await fetch(map.dataset.source, { signal: abort.signal });
    if (!response.ok) throw new Error('Terrain is unavailable');
    const heights = new Uint8Array(await response.arrayBuffer());
    if (disposed) return;
    shadeRelief(map, heights);
    viewport.classList.add('has-relief');
    if (
      !window.WebGL2RenderingContext ||
      !canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
    )
      return;
    const { makeTablet } = await import('./fieldTablet.js');
    if (disposed) return;
    tablet = makeTablet({ canvas, map, heights, photo, analysis, compact: small });
    if (screens) tablet.setReportScreens(screens);
    resize();
    viewport.classList.add('has-webgl');
  }
  const modelReady = init().catch((error) => {
    if (disposed) return;
    loseContext();
    console.warn('SANKET is using the accessible tablet fallback.', error.message);
  });

  // The opening. It animates x/y/scale and inner elements only, because the scroll timeline below owns
  // xPercent, yPercent, rotation and the opacity of the same layers; scrolling early is therefore safe.
  const header = section.parentElement.querySelector('.sn-nav');
  const opening = gsap.timeline({ paused: true, defaults: { ease: 'power3.out', immediateRender: true } });
  opening
    .from(header.children, { y: -22, opacity: 0, duration: 0.6, stagger: 0.06, clearProps: 'transform,opacity' }, 0)
    .from(section.querySelectorAll('.sn-loops path'), { strokeDashoffset: 1, duration: 1.7, stagger: 0.12, ease: 'power2.inOut' }, 0)
    .from(section.querySelectorAll('.sn-poster span span'), { yPercent: 104, duration: 1, stagger: 0.14, ease: 'expo.out', clearProps: 'transform' }, 0.1)
    .to(entrance, { value: 1, duration: 1.5, onUpdate: schedule }, 0.35)
    .from(shadow, { opacity: 0, duration: 0.9 }, 0.8)
    .from(prints[0], { x: () => -prints[0].offsetLeft - prints[0].offsetWidth * 1.6 - window.innerWidth * 0.1, scale: 0.8, duration: 1.15, ease: 'back.out(1.15)' }, 0.55)
    .from(prints[1], { x: () => prints[1].offsetWidth * 1.6 + window.innerWidth * 0.1, scale: 0.8, duration: 1.15, ease: 'back.out(1.15)' }, 0.7)
    .from(section.querySelectorAll('.sn-intro p, .sn-hero-actions > *'), { y: 26, opacity: 0, duration: 0.7, stagger: 0.1, clearProps: 'transform,opacity' }, 1.05);
  render();
  if (window.scrollY > h * 0.15) {
    opening.progress(1); // restored further down the page: nothing to introduce
  } else {
    // Start once the headline font and the terrain are ready, so loading work does not swallow the motion.
    Promise.race([
      Promise.all([modelReady, document.fonts?.load('900 100px "SN Archivo"')]),
      new Promise((resolve) => setTimeout(resolve, 700)),
    ]).catch(() => {}).then(() => requestAnimationFrame(() => {
      if (!disposed) opening.play();
    }));
  }

  const timeline = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: section,
      start: 'top top',
      end: 'bottom bottom',
      scrub: 0.44,
      invalidateOnRefresh: true,
    },
  });
  timeline
    .to(progress, { value: HERO_END, duration: HERO_END, onUpdate: render }, 0)
    .to(
      get('.sn-poster'),
      { yPercent: -33, autoAlpha: 0, duration: 0.096, ease: 'power1.inOut' },
      0.036,
    )
    .to(
      get('.print-left'),
      {
        xPercent: -132,
        yPercent: -27,
        rotation: -22,
        autoAlpha: 0,
        duration: 0.104,
        ease: 'power1.in',
      },
      0.037,
    )
    .to(
      get('.print-right'),
      {
        xPercent: 111,
        yPercent: -25,
        rotation: 19,
        autoAlpha: 0,
        duration: 0.104,
        ease: 'power1.in',
      },
      0.037,
    )
    .to(
      section.querySelectorAll('.sn-intro,.sn-hero-actions,.sn-loops'),
      { autoAlpha: 0, duration: 0.07 },
      0.027,
    )
    .to(get('.act-map'), { autoAlpha: 1, y: 0, duration: 0.068 }, 0.168)
    .to(get('.act-map'), { autoAlpha: 0, y: -18, duration: 0.062 }, 0.407)
    .to(get('.sn-wash'), { opacity: 1, duration: 0.092 }, 0.414)
    .to(get('.act-touch'), { autoAlpha: 1, y: 0, duration: 0.068 }, 0.484)
    .to(get('.sn-reading'), { autoAlpha: 1, y: 0, duration: 0.04 }, 0.597)
    .to(get('.act-touch'), { autoAlpha: 0, y: -18, duration: 0.046 }, 0.852)
    .to(get('.act-road'), { autoAlpha: 1, y: 0, duration: 0.053 }, 0.895)
    .to(get('.sn-result'), { autoAlpha: 1, duration: 0.038 }, 0.958)
    .to(get('.act-road'), { autoAlpha: 0, y: -18, duration: 0.052 }, 1.038);
  on(fieldHit, 'click', () => {
    if (!currentAction) return;
    const { start, end } = timeline.scrollTrigger;
    window.scrollTo({ top: start + (end - start) * currentAction.next / HERO_END, behavior: 'smooth' });
  });
  const acts = section.querySelectorAll('.sn-field-act');
  const times = [1.094, 1.269, 1.433, 1.633];
  acts.forEach((act, i) => {
    timeline.to(act, { autoAlpha: 1, y: 0, duration: 0.048, ease: 'power2.out' }, times[i]);
    if (i + 1 < acts.length) {
      timeline.to(act, { autoAlpha: 0, y: -16, duration: 0.04 }, times[i + 1] - 0.04);
    }
  });
  function pinPosition() {
    const state = pose(HERO_END, w, h, small);
    const pin = tablet?.projectPin();
    if (!pin) {
      const point = project(reportDistrict, state);
      return { ...point, diameter: state.size * 0.032 };
    }
    // NDC runs from -1 to +1 over the square WebGL canvas.
    const half = state.size * 0.75;
    return { x: state.x + half * pin.x, y: state.y - half * pin.y, diameter: 2 * half * pin.radius };
  }
  function dispose() {
    disposed = true;
    observer.disconnect();
    abort.abort();
    prints.forEach((print) => print.style.removeProperty('translate'));
    cancelAnimationFrame(frame);
    tablet?.dispose();
    fieldHit.hidden = true;
    viewport.classList.remove('has-webgl', 'has-relief');
  }
  return { dispose, pinPosition };
}
