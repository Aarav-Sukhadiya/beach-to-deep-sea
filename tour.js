// Viewpoints: places where the scroll lingers, the camera turns to something worth seeing and a caption appears.
import * as THREE from 'three';
import { route } from './world.js';

// ---------- Settings ----------
const METRES_PER_SCREEN = 22;          // how far one screen of scrolling travels
const PAUSE = 1.2;                     // screens of scrolling spent at each viewpoint
const TURN = 15;                       // metres before and after a viewpoint over which the camera turns

// z: where the camera stops. look: a fixed point, or the name of something that moves (see main.js).
export const STOPS = [
  { z: 42, title: 'Beach to deep sea', text: 'Scroll to walk down to the water. The view slows wherever there is something to see.' },
  { z: 11, look: [-4.5, 2.5, -60], title: 'The shore', text: 'Islands on the horizon, gulls overhead, and the reef just showing under the waves.' },
  { z: -31, look: [5.5, -7.2, -44], title: 'The reef', text: 'Corals, sea fans and anemones crowd every rock the sunlight reaches.' },
  { z: -54, look: 'turtle', title: 'The kelp forest', text: 'A green turtle circles between stalks as tall as a house.' },
  { z: -111, look: 'whale', title: 'The drop-off', text: 'The sea floor falls away here, and whales pass through the blue.' },
  { z: -158, look: [1, -61, -178], title: 'Last light', text: 'Below this, the only light is your lamp and the animals themselves.' },
  { z: -209, look: [2, -74, -233], title: 'The wreck', text: 'Her cargo still lies where it spilled.' },
  { z: -264, look: [0.5, -78.6, -292], title: 'The whale fall', text: 'One whale’s skeleton can feed the sea floor for decades. Swim through the ribs.' },
  { z: -338, look: [0, -76, -372], title: 'The glowing garden', text: 'Sea pens as tall as trees, lit from within.' },
  { z: -458, look: [0, -93.5, -512], title: 'The drowned temple', text: 'No chart marks this place. Coral and vines have had it to themselves for centuries.' },
  { z: -504, look: [0, -98.6, -512], title: 'The pearl', text: 'It wakes when someone comes near. Stay as long as you like.' },
];

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const LENGTH = route.getLength();
function distanceAt(z) {               // the route only ever moves towards -z
  let low = 0, high = 1;
  for (let i = 0; i < 30; i++) { const mid = (low + high) / 2; route.getPointAt(mid).z > z ? low = mid : high = mid; }
  return low * LENGTH;
}
let end = 0;
STOPS.forEach((s, i) => {
  s.distance = distanceAt(s.z);
  s.from = i ? end + (s.distance - STOPS[i - 1].distance) / METRES_PER_SCREEN : 0;
  s.to = end = s.from + (i ? PAUSE : 0.4);
});
document.body.style.height = `${(end + 1) * 100}vh`;

// Where the camera is for a scroll amount of 0 to 1: metres along the route, the viewpoint it is at or
// nearest to, how much that viewpoint holds the camera (0 to 1), and how far through the pause it is.
export function tourAt(amount) {
  const at = amount * end;
  let i = STOPS.findIndex(s => at <= s.to);
  if (i < 0) i = STOPS.length - 1;
  const next = STOPS[i], before = STOPS[i - 1];
  if (at >= next.from) return { distance: next.distance, index: i, hold: 1, through: clamp((at - next.from) / (next.to - next.from), 0, 1) };
  const t = (at - before.to) / (next.from - before.to);
  const distance = lerp(before.distance, next.distance, lerp(t, smoothstep(t, 0, 1), 0.75));      // slows down near viewpoints
  const nearNext = next.distance - distance < distance - before.distance, stop = nearNext ? next : before;
  const reach = Math.min(TURN, (next.distance - before.distance) / 2);
  return { distance, index: nearNext ? i : i - 1, hold: 1 - smoothstep(Math.abs(stop.distance - distance), 0, reach), through: nearNext ? 0 : 1 };
}

// ---------- Captions, and the dots that jump between viewpoints ----------
export function makeGuide(still) {
  const caption = document.getElementById('caption'), dots = document.getElementById('stops');
  const title = caption.querySelector('h2'), text = caption.querySelector('p');
  const room = () => document.documentElement.scrollHeight - innerHeight;
  let current = -1, trip = 0, heading = -1;     // heading: the viewpoint a jump is on its way to
  function goTo(i) {
    i = clamp(i, 0, STOPS.length - 1);
    const s = STOPS[i];
    const target = (s === STOPS[0] ? 0 : lerp(s.from, s.to, 0.5)) / end * room(), start = scrollY, begun = performance.now();
    const time = clamp(Math.abs(target - start) / innerHeight * 900, 1500, 9000), mine = ++trip;
    if (still) return scrollTo(0, target);
    heading = i;
    (function move() {
      if (mine !== trip) return;
      const t = Math.min(1, (performance.now() - begun) / time);
      scrollTo(0, lerp(start, target, smoothstep(t, 0, 1)));
      if (t < 1) requestAnimationFrame(move); else heading = -1;
    })();
  }
  const stop = () => { trip++; heading = -1; };      // the visitor's own scrolling always wins
  addEventListener('wheel', stop, { passive: true });
  addEventListener('touchstart', stop, { passive: true });
  addEventListener('pointerdown', stop);
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); goTo((heading < 0 ? Math.max(current, 0) : heading) + (e.key === 'ArrowRight' ? 1 : -1)); }
    else if (e.key !== 'Tab' && e.key !== 'Enter') stop();
  });
  const buttons = STOPS.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', s.title);
    b.innerHTML = '<span></span>';
    b.firstChild.textContent = s.title;
    b.addEventListener('click', () => goTo(i));
    dots.append(b);
    return b;
  });
  return ({ index, hold }) => {
    if (index !== current) {
      buttons[current]?.removeAttribute('aria-current');
      buttons[index].setAttribute('aria-current', 'true');
      current = index;
    }
    const show = hold > 0.7;
    if (show && title.textContent !== STOPS[index].title) { title.textContent = STOPS[index].title; text.textContent = STOPS[index].text; }
    caption.classList.toggle('show', show);
  };
}
