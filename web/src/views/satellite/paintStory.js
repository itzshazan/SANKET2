import { CHAPTERS, clamp01, dayAt, moment, part, SCAN, textAt } from './film.js';
import { amount, date, metres } from './format.js';

const FAR = 9000;

/** Text, date, counter and progress for one scroll position. Runs on every scroll frame, so it writes to the DOM directly. */
export function paintStory(stage, p, { place, total }) {
  const m = moment(p);
  for (const el of stage.querySelectorAll('[data-say]')) {
    const v = textAt(el.dataset.say, p), leaving = p > (CHAPTERS.find((c) => c.id === el.dataset.say).jump || 0.01);
    el.style.opacity = v;
    el.style.visibility = v < 0.01 ? 'hidden' : 'visible';
    el.style.translate = `0 ${(1 - v) * (leaving ? -34 : 34)}px`;
  }
  const day = dayAt(place, m.scan), slid = day >= new Date(place.event_date || `${place.after.date.slice(0, 4)}-06-01`);
  for (const el of stage.querySelectorAll('[data-day]')) el.textContent = date(day);
  for (const el of stage.querySelectorAll('[data-slid]')) el.hidden = (el.dataset.slid === 'true') !== slid;
  for (const el of stage.querySelectorAll('[data-count]')) el.textContent = amount(total * m.flow);
  stage.style.setProperty('--name', m.rise * (1 - m.dive));
  stage.style.setProperty('--rise', m.rise);
  stage.querySelectorAll('[data-step]').forEach((el, i) => {
    el.style.setProperty('--done', part(p, CHAPTERS[i].from, CHAPTERS[i + 1]?.from ?? 1));
  });
}

/** What depends on the camera: the page cut in two along the scan line, and the marker on its way down. */
export function paintCamera(stage, p, { hill, fall }) {
  let cut = p < SCAN[0] ? [-FAR, -FAR] : [FAR, FAR];
  if (p > SCAN[0] && p < SCAN[1]) cut = hill?.cut() || cut;
  stage.style.setProperty('--cut-top', `${cut[0].toFixed(1)}px`);
  stage.style.setProperty('--cut-foot', `${cut[1].toFixed(1)}px`);
  const pin = stage.querySelector('[data-way]'), at = hill?.onWay();
  if (!pin) return;
  const on = at ? clamp01((at.near - 0.75) * 4) : 0;
  pin.style.opacity = on;
  if (!on) return;
  pin.style.transform = `translate(${at.x}px, ${at.y}px)`;
  pin.textContent = `${metres(at.fallen * fall)} down`;
}
