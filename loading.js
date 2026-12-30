// The loading screen: water rises over the page as files arrive and the scene is built, then drains away.
// Its markup, styles and error message are in index.html, so it shows before any module has loaded.
const screen = document.getElementById('loading'), water = screen.querySelector('.water');
const bar = screen.querySelector('[role=progressbar]'), percent = screen.querySelector('.percent'), doing = screen.querySelector('.doing');
const FILES = 0.75;                                // share of the progress that is downloading; the rest is building
const files = [];                                  // how much of each file has arrived, 0 to 1
let shown = 0;

function show(amount) {
  shown = Math.max(shown, Math.min(amount, 1));    // never goes backwards
  const n = Math.round(shown * 100);
  water.style.setProperty('--level', n + '%');
  bar.setAttribute('aria-valuenow', n);
  percent.textContent = n + '%';
}
function count() {
  const done = files.filter(f => f === 1).length;
  doing.textContent = `Loading files, ${done} of ${files.length}`;
  show(files.reduce((a, b) => a + b, 0) / files.length * FILES);
}

// Loads a file with a three.js loader and counts it. Start every file before awaiting any, so the total is right from the start.
export async function load(loader, name) {
  const i = files.push(0) - 1;
  const result = await loader.loadAsync(name, e => {
    if (e.lengthComputable) { files[i] = Math.min(e.loaded / e.total, 0.99); count(); }
  });
  files[i] = 1;
  count();
  return result;
}
// Names the next piece of building work and gives the browser a chance to draw that before the work blocks the page.
// A background tab draws nothing, so don't wait for it for long.
export async function stage(text, amount) {
  doing.textContent = text;
  show(amount);
  await Promise.race([new Promise(r => requestAnimationFrame(() => setTimeout(r))), new Promise(r => setTimeout(r, 150))]);
}
export function finish() {
  show(1);
  screen.classList.add('done');
  setTimeout(() => { screen.hidden = true; }, 2500);
}
