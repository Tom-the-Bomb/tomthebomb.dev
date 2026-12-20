import { PLACES, PROJECTS, type Place, type Project } from "../../data/home";
import { pageCopy } from "./page";
import { glass, type Light, type Renderer, type Solid } from "./renderer";
import { clack } from "./sound";

const $ = <T extends Element = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
const $$ = <T extends Element = HTMLElement>(s: string) => [
  ...document.querySelectorAll<T>(s),
];
const root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const TURN = 2 * Math.PI;
const RAD = Math.PI / 180;
const INK = "#111316";
const SOFT = "#5b626b";
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const smooth = (t: number) => t * t * (3 - 2 * t);
const out = (t: number) => 1 - (1 - t) ** 4;

// anything heavy waits for the last block to be down, so it never costs a falling block a frame
const { promise: down, resolve: land } = Promise.withResolvers<void>();

interface Kind {
  aspect: number;
  depth: number;
  round: number[];
  gap: number;
  frost?: number;
}

interface Album extends Place {
  ready?: Promise<void>;
  tone?: string;
  front?: WebGLTexture;
  back?: WebGLTexture;
}

/** something the glass draws, with the box you grab it by */
interface Thing {
  kind: Kind;
  hit: HTMLElement;
  x: number;
  y: number;
  w: number;
}

interface Body extends Thing {
  vx: number;
  vy: number;
  lift: number;
  free: number;
  light: Light;
  cube?: WebGLTexture;
}

interface Block extends Body {
  p: Project;
  i: number;
  turn: number[];
  spin: number[];
  e: number;
  k?: number;
  tight?: number;
  placed?: boolean;
  rest: number[];
}

interface Mark extends Body {
  el: HTMLElement;
  logo: string;
  share?: number;
  plate: number;
  rise: number;
  at: number;
  hover: boolean;
  seat: Box;
  top: number;
  len: number;
  tip: number;
  turn: number;
  placed?: boolean;
}

interface Fin {
  el: HTMLElement;
  rise: number;
  at: number;
  light: Light;
  x: number;
  y: number;
  top: number;
  len: number;
  t: number;
  h: number;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  top: number;
  left: number;
}

type Pose = Solid & { who?: Thing | Fin; seen: boolean; unit: number };

const canvas = $<HTMLCanvasElement>(".glass");
const made = glass(canvas);
const main = $("main");
const tip = $(".tip");
const font = (name: string) => getComputedStyle(root).getPropertyValue(name);

const D = 2300;
const SUN = [-0.36, 0.56];
const SLAB: Kind = {
  aspect: 237 / 197,
  depth: 60 / 394,
  round: [14 / 394, 7 / 394],
  gap: 36 / 394,
};
// a small block frosts a little inside, or light bouncing round its corners scratches them
const CUBE: Kind = {
  aspect: 1,
  depth: 0.15,
  round: [0.2, 0.045],
  gap: 0.13,
  frost: 0.15,
};

let view: Renderer;
let W = 0;
let H = 0;
let PAD = 0;
let anchor: number | null = null;
let unit = 1;
let dpr = 1;
let doc = [0, 0, 0, 1];
let walls: number[][] = [];
const aim = { x: 0, y: 0, tx: 0, ty: 0 };
const cursor = { x: -1e5, y: -1e5, vx: 0, vy: 0, t: 0 };

/* pictures for the plates */

const picture = async (src: string) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
};
const sheet = (
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  options?: CanvasRenderingContext2DSettings,
) => {
  const c = Object.assign(document.createElement("canvas"), {
    width: w,
    height: h,
  });
  draw(c.getContext("2d", options)!, w, h);
  return c;
};
const fit = (img: HTMLImageElement, w: number, h: number, share: number) => {
  const s = (share * w) / Math.max(img.naturalWidth, img.naturalHeight);
  return [
    (w - img.naturalWidth * s) / 2,
    (h - img.naturalHeight * s) / 2,
    img.naturalWidth * s,
    img.naturalHeight * s,
  ] as const;
};
// the back of the slab: the album's name over its exposure
const back = ({ zh, name, rows }: Place) =>
  sheet(768, 960, (ctx) => {
    ctx.scale(0.75, 0.75);
    ctx.fillStyle = "#f4f3ef";
    ctx.fillRect(0, 0, 1024, 1280);
    ctx.fillStyle = INK;
    ctx.font = `600 58px ${font("--font-noto-serif-sc")}`;
    ctx.fillText(zh, 84, 144);
    const across = ctx.measureText(zh).width + 22;
    ctx.font = `600 54px ${font("--font-archivo")}`;
    ctx.fillText(name, 84 + across, 144);
    rows.forEach(([what, value], i) => {
      const y = 1196 - (rows.length - 1 - i) * 84;
      ctx.fillStyle = "rgb(17 19 22 / 0.16)";
      ctx.fillRect(84, y - 58, 856, 2);
      ctx.font = `500 46px ${font("--font-archivo")}`;
      ctx.fillStyle = SOFT;
      ctx.fillText(what, 84, y);
      ctx.font = `600 46px ${font("--font-archivo")}`;
      ctx.fillStyle = INK;
      ctx.textAlign = "right";
      ctx.fillText(value, 940, y);
      ctx.textAlign = "left";
    });
  });

function album(it: Album) {
  return (it.ready ??= (async () => {
    const file = await (await fetch(it.photo)).blob();
    const img = await createImageBitmap(file, { imageOrientation: "flipY" });
    // read on the CPU: asking the GPU for pixels freezes the page until the glass has finished drawing
    const px = sheet(16, 20, (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h), {
      willReadFrequently: true,
    })
      .getContext("2d")!
      .getImageData(0, 0, 16, 20).data;
    const rgb = [0, 1, 2].map(
      (c) => px.filter((_, i) => i % 4 === c).reduce((a, v) => a + v) / 320,
    );
    // the light through the cover keeps its colour but not how dark it is, so a grey cover throws no tint
    it.tone = `rgb(${rgb.map((v) => Math.round(255 + 1.8 * (v - (rgb[0] + rgb[1] + rgb[2]) / 3))).join(" ")})`;
    it.back = view.sheet(back(it));
    it.front = view.sheet(img);
  })());
}

// a mark printed on a block's plate
async function mark(o: Body, src: string, share = 0.88) {
  const img = await picture(src);
  o.cube = view.sheet(
    sheet(512, 512, (ctx, w, h) =>
      ctx.drawImage(img, ...fit(img, w, h, share)),
    ),
  );
}

/* what the glass draws */

const places: Album[] = PLACES.map((p) => ({ ...p }));
const slab = {
  kind: SLAB,
  state: {
    yaw: calm ? 0 : -2.7,
    spin: 0,
    goal: 0,
    pull: 2.4,
    pitch: 0,
    tip: 0,
    turn: 0,
  },
  item: places[0],
  drawn: undefined as Album | undefined,
  held: null as null | {
    x: number;
    y: number;
    from: number;
    yaw: number;
    pitch: number;
    far: number;
  },
  x: 0,
  y: 0,
  w: 0,
  hit: Object.assign(document.createElement("button"), {
    className: "hit slab-hit",
    type: "button",
  }),
};

const blocks: Block[] = PROJECTS.map((p, i) => {
  // a block that opens its project is a link; the rest are only to pick up, as their projects are listed below
  const hit = p.href
    ? Object.assign(document.createElement("a"), {
        href: p.href,
        target: "_blank",
        rel: "noopener",
        ariaLabel: `${p.name}: ${p.line}`,
      })
    : document.createElement("span");
  hit.className = "hit";
  if (!p.href) hit.ariaHidden = "true";
  hit.draggable = false;
  return {
    p,
    i,
    hit,
    kind: CUBE,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    w: 0,
    turn: p.lean.map((d) => d * RAD),
    spin: [0, 0, 0],
    lift: 0,
    free: 9,
    e: 0,
    rest: [0, 0, 0],
    light: null!,
  };
});

/* the fins: each column line stands up out of the page once its part of the page comes into view; a rail is a fin lying across */
const fins: Fin[] = $$(".fin, .rail").map((el) => ({
  el,
  rise: calm ? 1 : 0,
  at: 0,
  light: null!,
  x: 0,
  y: 0,
  top: 0,
  len: 0,
  t: 0,
  h: 0,
}));

// each job's mark: a block in its bay, lowered straight down onto the page once it comes into view; the mark is a thin print, so fine lines stay clean
const logos: Mark[] = $$(".jobs .seat").map((el) => {
  const hit = Object.assign(document.createElement("span"), {
    className: "hit",
    ariaHidden: "true",
  });
  const l: Mark = {
    kind: CUBE,
    el,
    hit,
    logo: el.dataset.logo!,
    share: Number(el.dataset.share) || undefined,
    plate: el.closest(".lead") ? 0.31 : 0.35,
    rise: calm ? 1 : 0,
    at: 0,
    lift: 0,
    hover: false,
    light: null!,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    w: 0,
    free: 9,
    seat: null!,
    top: 0,
    len: 0,
    tip: 0,
    turn: 0,
  };
  hit.addEventListener("pointerenter", () => (l.hover = true));
  hit.addEventListener("pointerleave", () => (l.hover = false));
  return l;
});

let none: WebGLTexture;
let LIGHT_SLAB: Light;

/* the slab: a turn of the slab shows the next album */

function step(s: typeof slab.state, grip: typeof slab.held, dt: number) {
  if (grip) {
    s.spin += ((grip.yaw - s.yaw) * 170 - s.spin * 23) * dt;
    s.tip += ((grip.pitch - s.pitch) * 170 - s.tip * 23) * dt;
  } else {
    s.spin += (s.pull ** 2 * (s.goal - s.yaw) - 1.68 * s.pull * s.spin) * dt;
    s.tip += (-30 * s.pitch - s.tip * 6.2) * dt;
  }
  s.yaw += s.spin * dt;
  s.pitch += s.tip * dt;
}

function settle(goal: number, pull: number) {
  slab.state.goal = goal;
  slab.state.pull = pull;
  if (calm) Object.assign(slab.state, { yaw: goal, spin: 0 });
}
function next(way: number) {
  const s = slab.state;
  const goal =
    (way > 0
      ? Math.floor(s.goal / TURN + 0.01) + 1
      : Math.ceil(s.goal / TURN - 0.01) - 1) * TURN;
  if (!calm) s.spin += 1.7 * (goal - s.goal);
  settle(goal, 2.6);
}
function release() {
  const s = slab.state;
  const goal = Math.round((s.yaw + s.spin / 0.9) / TURN) * TURN;
  settle(goal, clamp(Math.abs(s.spin / (0.7 * (goal - s.yaw) || 1)), 1.7, 4));
}

function show(n: number) {
  const way = n - slab.state.turn;
  slab.state.turn = n;
  const it =
    places[
      (((places.indexOf(slab.item) + way) % places.length) + places.length) %
        places.length
    ];
  album(it);
  // a photo still loading would pop in while it faces you, so the slab shows the same album once more instead
  if (!it.front) return;
  slab.item = it;
  label();
}

let copy: ReturnType<typeof pageCopy>;
// the album's name changes as the slab turns, so its part of the page is copied again
const caption = () => copy.part($(".under"));

function label() {
  const it = slab.item;
  $(".held").innerHTML = `<span lang="zh">${it.zh}</span> ${it.name}`;
  slab.hit.ariaLabel = `${it.name}. Show the next album`;
  album(it).then(() => {
    if (it === slab.item) glow.style.setProperty("--glow", it.tone!);
  });
  down.then(caption);
}

/* where everything sits */

const box = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return {
    x: r.left + r.width / 2,
    y: r.top + scrollY + r.height / 2,
    w: r.width,
    h: r.height,
    top: r.top + scrollY,
    left: r.left,
  };
};
let seats = {
  slab: null! as Box,
  homes: [] as Box[],
  rows: [] as Box[],
  reach: 0,
};

function measure() {
  W = innerWidth;
  H = innerHeight;
  PAD = Math.round(H * 0.25);
  anchor = null;
  unit = parseFloat(getComputedStyle(root).fontSize) / 16;
  dpr = Math.min(2, devicePixelRatio);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round((H + 2 * PAD) * dpr);
  canvas.style.height = `${H + 2 * PAD}px`;
  view.resize();

  const a = $(".say .a").getBoundingClientRect();
  const t = $(".say .b").getBoundingClientRect();
  const seat = $(".slab");
  seat.style.left =
    innerWidth > 700
      ? `${(a.right + t.left) / 2 + seat.offsetWidth * 0.02}px`
      : "";
  $(".under").style.left = seat.style.left;
  seats = {
    slab: box(seat),
    homes: $$(".home").map(box),
    rows: $$(".bay .seat").map(box),
    reach:
      box($(".projects")).top -
      parseFloat(getComputedStyle(root).scrollPaddingTop),
  };
  walls = [".me", ".under", ".say .c", ".top nav"].map((s) => {
    const r = box($(s));
    return [r.left, r.top, r.left + r.w, r.top + r.h];
  });
  walls.push([
    seats.slab.x - seats.slab.w / 2,
    seats.slab.top,
    seats.slab.x + seats.slab.w / 2,
    seats.slab.top + seats.slab.h,
  ]);
  const seatEls = $$(".bay .seat");
  for (const b of blocks) {
    const h = seats.homes[b.i];
    if (b.e === 0 && !b.placed)
      Object.assign(b, { x: h.x, y: h.y, placed: true });
    const css = getComputedStyle(seatEls[b.i]);
    b.rest = ["--pitch", "--tip", "--turn"].map(
      (k) => +css.getPropertyValue(k) || 0,
    );
  }
  const rem = 16 * unit;
  for (const l of logos) {
    const m = box(l.el);
    const css = getComputedStyle(l.el);
    Object.assign(l, {
      seat: m,
      w: m.w,
      top: m.top,
      len: m.h,
      tip: +css.getPropertyValue("--tip") || 0,
      turn: +css.getPropertyValue("--turn") || 0,
    });
    if (!l.placed) Object.assign(l, { x: m.x, y: m.y, placed: true });
  }
  for (const f of fins) {
    const r = box(f.el);
    Object.assign(f, {
      x: r.x,
      y: r.y,
      top: r.top,
      len: r.h,
      t: r.w,
      h: parseFloat(getComputedStyle(f.el).getPropertyValue("--z")) * rem,
    });
  }
  // the copy of the page the glass looks through, as sharp as the screen, within what a texture holds
  const tall = document.documentElement.scrollHeight;
  const max = view.gl.getParameter(view.gl.MAX_TEXTURE_SIZE);
  doc = [
    W,
    tall,
    0,
    Math.min(dpr, max / W, max / tall, Math.sqrt(48e6 / (W * tall))),
  ];
  return copy.size(W, tall, doc[3]);
}

function lift(time: number, scroll: number) {
  let k = 0;
  for (const f of [...fins, ...logos]) {
    if (!f.at && f.top < scroll + H * 0.88 && f.top + f.len > scroll)
      f.at = time + 140 * k++ + ((f.x * 7) % 90);
    if (f.at && f.rise < 1)
      f.rise = 1 - 2 ** (-10 * clamp((time - f.at) / 1300, 0, 1));
    if (f.rise > 0.999) f.rise = 1;
  }
}

function fin(f: Fin): Pose {
  // it swells out of its line keeping its shape: grown only in height, a half-risen fin bends the light into a dark band
  const s = Math.max(f.rise, 0.5 / f.h);
  const h = f.h * s;
  const half =
    f.t < f.len
      ? [(f.t * s) / 2, f.len / 2, h / 2]
      : [f.t / 2, (f.len * s) / 2, h / 2];
  const sx = f.x - W / 2;
  const c = [sx, anchor! + H / 2 - f.y, h / 2];
  // the eye sits up and to the right as for the blocks, but never moves with the scroll
  const eye = [0.75 * sx + 0.4 * D, c[1] + 0.2 * D, D];
  const thin = 2 * Math.min(half[0], half[1]);
  // fitted to the fin, not square: light spread over a square this long misses most of a thin pane, and its shadow flashes as it grows
  const pad = 2.6 * h + 40 * unit;
  const map = [
    c[0] - SUN[0] * c[2],
    c[1] - SUN[1] * c[2],
    f.t + pad,
    f.len + pad,
  ];
  const round = Math.min(thin / 2, h / 2) * 0.96;
  return {
    ...project(turned([0, 0, 0]), half, c, eye, map),
    who: f,
    // ends cut square, not domed: a dome this small scatters light every way and shimmers as the fin grows
    round: [thin * 0.075, round],
    frost: 0.5,
    // a growing fin takes more samples: when a block moves, each frame starts over, and a thin fin from too few samples flickers
    taps: f.rise < 1 ? 8 : null,
    plate: [0, 0, 0, 0],
    shift: [0, 0],
    front: none,
    back: none,
    tint: 0,
    mirror: false,
    photo: false,
    light: f.light,
    blur: [0.073 * h, 0.34 * h],
    key: `${half.map((v) => v.toFixed(2))}`,
  };
}

/* motion */

// each block waits until About's text is leaving the top, drops in from above, and has settled by the time Projects reaches the top, so the nav link never lands mid-flight
const PATHS = [
  { x: [0, 0.45], y: [0.05, 1], from: 0.7, to: 0.92 },
  { x: [0, 0.5], y: [0.05, 1], from: 0.75, to: 0.96 },
  { x: [0.15, 0.85], y: [0, 0.9], from: 0.72, to: 0.93 },
  { x: [0.55, 1], y: [0, 0.8], from: 0.77, to: 0.98 },
  { x: [0.62, 1], y: [0, 0.76], from: 0.78, to: 0.98 },
];
// the intro: the slab rises with the words, then each block is set down from above, one after another, turning into its own lean
const ENTER = [0.8, 1.02, 0.88, 1.12, 0.95];
const SWING = [
  [-22, 34, -38],
  [20, -30, 28],
  [-16, 38, 32],
  [24, 24, -30],
  [-28, -32, 36],
];
let born = root.classList.contains("load") ? null : -1e9;
let pace = 1;
let since = 0;
// how high each block floats over the paper in the first screen, as a share of its width: the bigger ones are nearer
const HEIGHT = [0.42, 0.1, 0.24, 0.16, 0.33];
const FALL = 1.2;
const landed = () => since > Math.max(...ENTER) + FALL;

function at(b: Block, scroll: number) {
  const home = seats.homes[b.i];
  const seat = seats.rows[b.i];
  const { x, y, from, to } = PATHS[b.i];
  const t = scroll / seats.reach;
  const want = calm
    ? t > (from + to) / 2
      ? 1
      : 0
    : clamp((t - from) / (to - from), 0, 1);
  // the scroll only sets where a block is headed; it gets there a moment later, so a jump in the scroll never jumps the block
  b.k =
    b.k == null || calm || Math.abs(want - b.k) < 0.0005
      ? want
      : b.k + (want - b.k) * 7 * STEP;
  const e = b.k;
  const part = ([a, z]: number[]) => smooth(clamp((e - a) / (z - a), 0, 1));
  return {
    e,
    x: mix(home.x, seat.x, part(x)),
    y: mix(home.y, seat.y, part(y)),
    w: mix(home.w, seat.w, ease(e)),
  };
}

const STEP = 1 / 240;
const touching = new Set<number>();
const knock = (speed: number, x: number, ...pieces: Thing[]) =>
  clack(
    clamp((speed / unit - 40) / 1200, 0, 1),
    (x / W) * 2 - 1,
    pieces.map((p) => [p, p.w / unit]),
  );
function physics(scroll: number) {
  cursor.vx *= 0.98;
  cursor.vy *= 0.98;
  step(slab.state, slab.held, STEP);
  for (const l of logos) {
    const grip = held === l;
    const pull = clamp(((l.free += STEP) - 0.15) / 0.95, 0, 1);
    const [gx, gy, k, damp] = grip
      ? [cursor.x + grab!.ox, cursor.y + grab!.oy, 420, 34]
      : [l.seat.x, l.seat.y, 5.4 * pull, mix(0.9, 4, pull)];
    l.vx += ((gx - l.x) * k - l.vx * damp) * STEP;
    l.vy += ((gy - l.y) * k - l.vy * damp) * STEP;
    l.x += l.vx * STEP;
    l.y += l.vy * STEP;
    l.lift += ((grip ? 1 : l.hover ? 0.35 : 0) - l.lift) * 9 * STEP;
  }
  for (const b of blocks) {
    const goal = at(b, scroll);
    b.e = goal.e;
    b.w = goal.w;
    const grip = held === b;
    const reach = b.w * 0.56;
    if (grip) {
      b.vx += ((cursor.x + grab!.ox - b.x) * 420 - b.vx * 34) * STEP;
      b.vy += ((cursor.y + grab!.oy - b.y) * 420 - b.vy * 34) * STEP;
    } else {
      b.free += STEP;
      const pull = clamp((b.free - 0.15) / 0.95, 0, 1);
      b.tight =
        b.e > 0 && b.e < 1 ? 1 : Math.max(0, (b.tight ?? 0) - STEP * 0.7);
      const kk = mix(5.4 * pull, 70, b.tight);
      const damp = mix(mix(0.9, 4, pull), 2 * Math.sqrt(70), b.tight);
      b.vx += ((goal.x - b.x) * kk - b.vx * damp) * STEP;
      b.vy += ((goal.y - b.y) * kk - b.vy * damp) * STEP;
      const far = Math.hypot(cursor.x - b.x, cursor.y - b.y);
      if (
        !held &&
        !calm &&
        far < reach * 1.5 &&
        Math.hypot(cursor.vx, cursor.vy) > 260 * unit
      ) {
        const gust = (1 - far / (reach * 1.5)) * 2.2 * STEP;
        b.vx += clamp(cursor.vx, -1800 * unit, 1800 * unit) * gust;
        b.vy += clamp(cursor.vy, -1800 * unit, 1800 * unit) * gust;
      }
      if (b.e < 0.02)
        for (const [l, t, r, d] of walls) {
          const nx = clamp(b.x, l, r);
          const ny = clamp(b.y, t, d);
          const gap = Math.hypot(b.x - nx, b.y - ny);
          const [ax, ay] = [(b.x - nx) / gap, (b.y - ny) / gap];
          // words push a thrown block off them, but never hold it away from its spot, or it floats stuck on their far side
          if (
            gap >= reach ||
            gap === 0 ||
            ax * (goal.x - b.x) + ay * (goal.y - b.y) < 0
          )
            continue;
          b.vx += ax * (reach - gap) * 60 * STEP;
          b.vy += ay * (reach - gap) * 60 * STEP;
        }
    }
    b.x += b.vx * STEP;
    b.y += b.vy * STEP;
    const eased = grip ? 0 : (hover === b ? 0.4 : 1) * (1 - b.e);
    const sat = ease(b.e);
    // a block only leans into its own motion when thrown, never while the scroll carries it
    const sway = (v: number) =>
      clamp((v * 0.0006) / unit, -0.6, 0.6) * (1 - (b.tight ?? 0));
    const want = [
      lean(b, 0) * eased + rest(b, 0) * sat + sway(b.vy),
      lean(b, 1) * eased + rest(b, 1) * sat + sway(b.vx),
      lean(b, 2) * eased + rest(b, 2) * sat,
    ];
    for (let k = 0; k < 3; k++) {
      b.spin[k] += ((want[k] - b.turn[k]) * 26 - b.spin[k] * 10.2) * STEP;
      b.turn[k] += b.spin[k] * STEP;
    }
    b.lift += ((grip ? 1 : hover === b ? 0.35 : 0) - b.lift) * 9 * STEP;
  }
  // every small acrylic, project or job, pushes the others aside
  const small = [...blocks, ...logos];
  small.forEach((a, i) => {
    small.slice(i + 1).forEach((b, j) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const gap = Math.hypot(dx, dy) || 1;
      const over = (a.w + b.w) * 0.56 - gap;
      const pair = i * small.length + j;
      // pushed apart every step, a pair only parts for good once a little gap opens, so one knock sounds once
      if (over < -2 * unit) touching.delete(pair);
      if (over <= 0) return;
      const [nx, ny] = [dx / gap, dy / gap];
      if (!touching.has(pair)) {
        touching.add(pair);
        knock((a.vx - b.vx) * nx + (a.vy - b.vy) * ny, (a.x + b.x) / 2, a, b);
      }
      const [wa, wb] = held === a ? [0, 1] : held === b ? [1, 0] : [0.5, 0.5];
      a.x -= nx * over * wa;
      a.y -= ny * over * wa;
      b.x += nx * over * wb;
      b.y += ny * over * wb;
    });
  });
}
const lean = (b: Block, k: number) => b.p.lean[k] * RAD;
const rest = (b: Block, k: number) => b.rest[k] * RAD;

function turned([p, y, r]: number[]) {
  const [cp, sp, cy, sy, cr, sr] = [
    Math.cos(p),
    Math.sin(p),
    Math.cos(y),
    Math.sin(y),
    Math.cos(r),
    Math.sin(r),
  ];
  return [
    cr * cy,
    sr * cy,
    -sy,
    cr * sy * sp - sr * cp,
    sr * sy * sp + cr * cp,
    cy * sp,
    cr * sy * cp + sr * sp,
    sr * sy * cp - cr * sp,
    cy * cp,
  ];
}

interface Placing {
  x: number;
  y: number;
  w: number;
  rot: number[];
  lean: number;
  gap: number;
  front: WebGLTexture;
  back: WebGLTexture;
  mirror: boolean;
  photo: boolean;
  light: Light;
  plate: number[];
  shift?: number[];
  tint: number;
  /** 1 once a block sits in its bay, so it no longer turns with the pointer or the scroll */
  still?: number;
}

// shader inputs for one block, from where it sits on the page
function pose(
  o: Thing,
  scroll: number,
  {
    x,
    y,
    w,
    rot,
    lean,
    gap,
    front,
    back,
    mirror,
    photo,
    light,
    plate,
    shift,
    tint,
    still = 0,
  }: Placing,
): Pose {
  const { aspect, depth, round, frost = 0 } = o.kind;
  const turn = turned(rot);
  const rest = gap + w * depth;
  const k = 1 - rest / D;
  const half = [(w / 2) * k, ((w * aspect) / 2) * k, w * depth * k];
  const z =
    rest -
    half[2] +
    Math.abs(turn[2]) * half[0] +
    Math.abs(turn[5]) * half[1] +
    Math.abs(turn[8]) * half[2];
  const sx = x - W / 2;
  const sy = anchor! + H / 2 - y;
  const loose = 1 - still;
  const eye = [
    sx + D * lean * (0.4 + 0.08 * aim.x * loose) - 0.25 * sx,
    sy +
      D * lean * (0.2 + 0.05 * aim.y * loose) -
      0.25 * (sy + scroll - anchor!) * loose,
    D,
  ];
  const c = [mix(sx, eye[0], z / D), mix(sy, eye[1], z / D), z];
  const map = [c[0] - SUN[0] * z, c[1] - SUN[1] * z, 2.4 * w];
  return {
    ...project(turn, half, c, eye, map),
    round: round.map((v) => v * w * k),
    frost,
    plate: plate.map((v) => v * w * k),
    shift: (shift ?? [0, 0]).map((v) => v * w * k),
    front,
    back,
    tint,
    mirror,
    photo,
    light,
    blur: [0.073 * rest, 0.34 * rest],
    key: [turn, half, z, front]
      .flat()
      .map((v) => (typeof v === "number" ? v.toFixed(4) : v))
      .join(),
  };
}

// where a box lands in the canvas, seen from eye, and the square its shadow is cast into
function project(
  turn: number[],
  half: number[],
  c: number[],
  eye: number[],
  map: number[],
) {
  const wc = [W, H + 2 * PAD];
  let [x0, y0, x1, y1] = [1e9, 1e9, -1e9, -1e9];
  for (const cx of [-1, 1])
    for (const cy of [-1, 1])
      for (const cz of [-1, 1]) {
        const P = [0, 1, 2].map(
          (i) =>
            c[i] +
            turn[i] * cx * half[0] +
            turn[3 + i] * cy * half[1] +
            turn[6 + i] * cz * half[2],
        );
        const f = eye[2] / (eye[2] - P[2]);
        const qx = eye[0] + (P[0] - eye[0]) * f;
        const qy = eye[1] + (P[1] - eye[1]) * f;
        [x0, y0, x1, y1] = [
          Math.min(x0, qx),
          Math.min(y0, qy),
          Math.max(x1, qx),
          Math.max(y1, qy),
        ];
      }
  const px = (v: number, i: number) => (v + wc[i] / 2) * dpr;
  const soft = 3;
  return {
    turn,
    half,
    at: c,
    eye,
    map,
    unit,
    box: [
      px(x0 - soft, 0),
      px(y0 - soft, 1),
      px(x1 + soft, 0),
      px(y1 + soft, 1),
    ],
    shadow: [
      px(map[0] - map[2] / 2, 0),
      px(map[1] - (map[3] ?? map[2]) / 2, 1),
      px(map[0] + map[2] / 2, 0),
      px(map[1] + (map[3] ?? map[2]) / 2, 1),
    ],
    seen:
      x1 > -wc[0] / 2 && x0 < wc[0] / 2 && y1 > -wc[1] / 2 && y0 < wc[1] / 2,
  };
}

function poses(scroll: number) {
  const list: Pose[] = [];
  const s = seats.slab;
  const st = slab.state;
  slab.x = s.x;
  slab.y = s.y;
  slab.w = s.w;
  const it = slab.item.front ? slab.item : slab.drawn;
  if (it) {
    slab.drawn = it;
    const cy = Math.cos(st.yaw);
    const one = pose(slab, scroll, {
      x: s.x,
      w: s.w,
      rot: [st.pitch, st.yaw, 0],
      y: s.y + (1 - out(clamp((since - 0.6) / 0.85, 0, 1))) * 0.6 * H,
      lean: mix(0.4, 1, cy * cy),
      gap: s.w * SLAB.gap,
      front: it.front!,
      back: it.back!,
      tint: 0.6,
      mirror: false,
      photo: true,
      light: LIGHT_SLAB,
      plate: [157 / 394, 196.5 / 394, 1 / 394, -50 / 394],
      shift: [(-12 / 394) * Math.abs(cy), (-8 / 394) * Math.max(0, cy)],
    });
    one.who = slab;
    list.push(one);
    const [a, b, c] = one.eye.map((v, i) => v - one.at[i]);
    if (
      a * one.turn[6] + b * one.turn[7] + c * one.turn[8] >
      -0.04 * Math.hypot(a, b, c)
    ) {
      const n = Math.round((st.yaw - Math.atan2(a, c)) / TURN);
      if (n !== st.turn) show(n);
    }
  }
  for (const b of blocks) {
    if (!b.cube) continue;
    const away = 1 - out(clamp((since - ENTER[b.i]) / FALL, 0, 1));
    const one = pose(b, scroll, {
      x: b.x,
      y: mix(b.y, scroll - 1.5 * b.w, away),
      w: b.w * (1 + 0.05 * b.lift),
      rot: b.turn.map((v, k) => v + away * SWING[b.i][k] * RAD),
      lean: 1,
      gap:
        b.w *
        (CUBE.gap * (1 - 0.85 * ease(b.e)) +
          HEIGHT[b.i] * (1 - ease(b.e)) +
          0.8 * away) *
        (1 + 1.6 * b.lift),
      tint: 0.85,
      still: ease(b.e),
      front: b.cube,
      back: b.cube,
      mirror: true,
      photo: false,
      light: b.light,
      plate: [0.31, 0.31, 0.022, 0],
    });
    one.who = b;
    list.push(one);
  }
  for (const l of logos) {
    if (!l.cube) continue;
    const s = l.seat;
    const up = 1 - l.rise;
    const one = pose(l, scroll, {
      x: l.x,
      y: l.y,
      w: s.w * (1 + 0.05 * l.lift),
      rot: [
        clamp((l.vy * 0.0006) / unit, -0.6, 0.6),
        l.tip * RAD + clamp((l.vx * 0.0006) / unit, -0.6, 0.6),
        l.turn * RAD,
      ],
      lean: 1,
      gap: s.w * (0.15 * CUBE.gap + 0.6 * up) * (1 + 1.6 * l.lift),
      tint: 0.85,
      still: 1,
      front: l.cube,
      back: l.cube,
      mirror: true,
      photo: false,
      light: l.light,
      plate: [l.plate, l.plate, 0.006, 0],
    });
    one.who = l;
    list.push(one);
  }
  // the slab first, as nothing goes under it, then lowest first: a block lifted over another is drawn after it, and sees it through itself
  return list.sort(
    (a, b) => +(b.who === slab) - +(a.who === slab) || a.at[2] - b.at[2],
  );
}

/* input */

let held: Block | Mark | null = null;
let hover: Block | null = null;
let tipHalf = 0;
let grab: {
  ox: number;
  oy: number;
  sx: number;
  sy: number;
  moved: boolean;
} | null = null;
let dragged = false;

addEventListener("pointermove", (e) => {
  aim.tx = (e.clientX / innerWidth) * 2 - 1;
  aim.ty = 1 - (e.clientY / innerHeight) * 2;
  const [x, y] = [e.clientX, e.clientY + scrollY];
  const dt = Math.max(1, e.timeStamp - cursor.t) / 1000;
  cursor.vx = mix(cursor.vx, (x - cursor.x) / dt, 0.5);
  cursor.vy = mix(cursor.vy, (y - cursor.y) / dt, 0.5);
  Object.assign(cursor, { x, y, t: e.timeStamp });
  if (grab && Math.hypot(e.clientX - grab.sx, e.clientY - grab.sy) > 6)
    grab.moved = true;
  const sh = slab.held;
  if (!sh) return;
  const [dx, dy] = [e.clientX - sh.x, e.clientY - sh.y];
  sh.far = Math.max(sh.far, Math.hypot(dx, dy));
  if (sh.far < 5) return;
  sh.yaw = sh.from + dx / (150 * unit);
  sh.pitch = 1.1 * Math.tanh(dy / (260 * unit));
});

slab.hit.addEventListener("pointerdown", (e) => {
  if (e.button) return;
  e.preventDefault();
  const s = slab.state;
  slab.held = {
    x: e.clientX,
    y: e.clientY,
    from: s.yaw,
    yaw: s.yaw,
    pitch: s.pitch,
    far: 0,
  };
  slab.hit.setPointerCapture(e.pointerId);
  slab.hit.classList.add("held");
});
for (const type of ["pointerup", "pointercancel"] as const)
  slab.hit.addEventListener(type, () => {
    const sh = slab.held;
    if (!sh) return;
    slab.held = null;
    slab.hit.classList.remove("held");
    if (sh.far >= 5) release();
    else if (type === "pointerup") next(1);
  });
slab.hit.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  e.preventDefault();
  if (!e.repeat) next(1);
});
addEventListener("keydown", (e) => {
  const way = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[
    e.key
  ];
  if (!way || e.repeat || (e.target as Element).closest?.("input, textarea"))
    return;
  const r = slab.hit.getBoundingClientRect();
  if (r.bottom > 0 && r.top < innerHeight) next(way);
});

// project blocks and job marks alike: pick one up, throw it, and it floats back to where it belongs
for (const o of [...blocks, ...logos]) {
  o.hit.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    e.preventDefault();
    held = o;
    dragged = false;
    grab = {
      ox: o.x - e.clientX,
      oy: o.y - e.clientY - scrollY,
      sx: e.clientX,
      sy: e.clientY,
      moved: false,
    };
    Object.assign(cursor, {
      x: e.clientX,
      y: e.clientY + scrollY,
      vx: 0,
      vy: 0,
    });
    o.hit.setPointerCapture(e.pointerId);
    o.hit.classList.add("held");
  });
  const drop = () => {
    if (held !== o) return;
    dragged = grab!.moved;
    o.free = 0;
    if ("spin" in o)
      o.spin[2] += clamp(
        ((grab!.ox * o.vy - grab!.oy * o.vx) * -0.00004) / unit,
        -4,
        4,
      );
    o.hit.classList.remove("held");
    held = null;
  };
  o.hit.addEventListener("pointerup", drop);
  o.hit.addEventListener("pointercancel", drop);
  o.hit.addEventListener("dragstart", (e) => e.preventDefault());
}

for (const b of blocks) {
  b.hit.addEventListener("click", (e) => {
    const wasDrag = dragged;
    dragged = false;
    if (wasDrag || !b.p.href) e.preventDefault();
  });
  const on = () => {
    hover = b;
    if (b.e > 0.5) return;
    tip.innerHTML = `<b>${b.p.name}</b><span>${b.p.line}</span>`;
    tip.classList.add("on");
    tipHalf = tip.offsetWidth / 2;
  };
  const off = () => {
    if (hover === b) hover = null;
    tip.classList.remove("on");
  };
  b.hit.addEventListener("pointerenter", on);
  b.hit.addEventListener("focus", on);
  b.hit.addEventListener("pointerleave", off);
  b.hit.addEventListener("blur", off);
}

/* frames */

const glow = main.appendChild(
  Object.assign(document.createElement("i"), { className: "glow" }),
);
const STILL = 48;
let count = 0;
let last = "";
let grown = "";
let was = 0;
let before = 0;
let empty = false;

function frame(time: number) {
  requestAnimationFrame(frame);
  if (born == null && root.classList.contains("play"))
    [born, pace] = [
      time,
      parseFloat(getComputedStyle(root).getPropertyValue("--k")) || 1,
    ];
  if (born == null && !root.classList.contains("load")) born = -1e9;
  since = born == null ? 0 : (time - born) / 1000 / pace;
  if (landed()) land();
  let dt = Math.min(0.05, (time - before) / 1000);
  before = time;
  const scroll = scrollY;
  for (; dt > 0; dt -= STEP) {
    physics(scroll);
    aim.x += (aim.tx - aim.x) * 2.6 * STEP;
    aim.y += (aim.ty - aim.y) * 2.6 * STEP;
  }
  const s = slab.state;
  if (
    !slab.held &&
    Math.abs(s.spin) < 0.002 &&
    Math.abs(s.yaw - s.goal) < 0.0004
  )
    Object.assign(s, { yaw: s.goal, spin: 0 });
  if (!slab.held && Math.abs(s.tip) < 0.002 && Math.abs(s.pitch) < 0.0004)
    s.pitch = s.tip = 0;
  if (Math.hypot(aim.tx - aim.x, aim.ty - aim.y) < 0.001)
    [aim.x, aim.y] = [aim.tx, aim.ty];
  for (const b of blocks)
    if (
      held !== b &&
      Math.hypot(b.vx, b.vy) < 0.05 &&
      b.spin.every((v) => Math.abs(v) < 0.0005)
    ) {
      b.vx = b.vy = 0;
      b.spin = [0, 0, 0];
    }
  for (const l of logos)
    if (
      held !== l &&
      Math.hypot(l.vx, l.vy) < 0.05 &&
      Math.hypot(l.seat.x - l.x, l.seat.y - l.y) < 0.3
    )
      Object.assign(l, { x: l.seat.x, y: l.seat.y, vx: 0, vy: 0 });

  const moving = scroll !== was;
  was = scroll;
  // the canvas stays put on the page and is only redrawn when something on it moves, or the view nears its edge
  if (anchor == null || Math.abs(scroll - anchor) > PAD - H * 0.12) {
    anchor = Math.round(scroll);
    canvas.style.transform = `translateY(${anchor - PAD}px)`;
    doc[2] = anchor - PAD;
  }
  lift(time, scroll);
  const panes = fins
    .filter((f) => f.t)
    .map(fin)
    .filter((o) => o.seen);
  const rest = poses(scroll).filter((o) => o.seen);
  // the fins stand in the page, so they go first and every block sees them
  const list = [...panes, ...rest];
  for (const o of [slab, ...blocks, ...logos]) {
    const w = o.w;
    const h = w * o.kind.aspect;
    Object.assign(o.hit.style, {
      width: `${w}px`,
      height: `${h}px`,
      transform: `translate(${o.x - w / 2}px, ${o.y - h / 2}px)`,
    });
  }
  // centred under the block, but kept inside the window, so a long line by the edge is not cut off
  if (hover && hover.e <= 0.5)
    tip.style.transform = `translate(${clamp(hover.x, tipHalf + 16 * unit, W - tipHalf - 16 * unit) - tipHalf}px, ${hover.y + hover.w * 0.62}px)`;

  const keys = (l: Pose[]) =>
    l.map((o) => o.key + o.at.join() + o.eye.join()).join("|");
  const key = `${anchor}|${keys(rest)}`;
  const grow = keys(panes);
  const hard = key !== last;
  const going = hard || grow !== grown;
  if (going) {
    // while only the panes grow, each frame blends into the last few, so their edges don't flicker
    count = view.reset(hard ? 0 : 2);
    last = key;
    grown = grow;
    for (const o of list)
      if (o.light.key !== o.key) {
        o.light.key = o.key;
        view.cast(o);
      }
    const lit = list.find((o) => o.who === slab);
    if (lit) {
      // a little past where the slab's shadow lands, along the light
      const [w, h] = [slab.w * 1.9, slab.w * SLAB.aspect * 1.5];
      const [x, y] = [
        lit.map[0] + W / 2 - SUN[0] * 0.45 * slab.w,
        anchor + H / 2 - lit.map[1] + SUN[1] * 0.45 * slab.w,
      ];
      Object.assign(glow.style, {
        width: `${w}px`,
        height: `${h}px`,
        transform: `translate(${x - w / 2}px, ${y - h / 2}px)`,
      });
    }
  }
  if (!list.length) {
    if (!empty) view.clear();
    empty = true;
    return;
  }
  empty = false;
  // while the page scrolls, standing glass keeps its last picture and is only refined once the scroll stops
  if (count < STILL && (going || !moving))
    count = view.draw(
      list,
      { win: [W, H + 2 * PAD], dpr, doc, unit, growing: going && !hard },
      !hard ? 4 : dpr > 1 ? 2 : 3,
    );
}

async function start(made: Renderer) {
  view = made;
  // a part laid in where the glass can see it starts the glass over from a first, rough picture
  copy = pageCopy(view, (top, height) => {
    if (top < doc[2] + 2 * H + 2 * PAD && top + height > doc[2] - H) last = "";
  });
  none = view.sheet(sheet(1, 1, () => {}));
  LIGHT_SLAB = view.light(440);
  for (const f of fins) f.light = view.light(256);
  for (const o of [...blocks, ...logos]) o.light = view.light(220);
  main.append(
    slab.hit,
    ...blocks.map((b) => b.hit),
    ...logos.map((l) => l.hit),
  );

  const archivo = font("--font-archivo");
  await Promise.all([
    document.fonts.load(`600 100px ${archivo}`),
    document.fonts.load(`450 16px ${archivo}`),
    document.fonts.load(
      `600 58px ${font("--font-noto-serif-sc")}`,
      PLACES.map((p) => p.zh).join(""),
    ),
  ]);
  await document.fonts.ready;
  measure();
  await Promise.all([
    album(slab.item),
    ...blocks.map((b) => mark(b, b.p.mark)),
    ...logos.map((l) => mark(l, l.logo, l.share)),
    copy.first(),
  ]);
  label();
  root.classList.add("glassy");
  let again = 0;
  addEventListener("resize", () => {
    if (!measure()) return;
    clearTimeout(again);
    again = window.setTimeout(() => copy.first().then(copy.rest), 200);
  });
  before = performance.now();
  requestAnimationFrame(frame);
  down.then(afterwards);
}

async function afterwards() {
  await copy.rest();
  // every album, nearest first, one at a time, so a fast spin finds its next photo ready
  for (const k of places.keys())
    await album(places.at(k % 2 ? (k + 1) / 2 : -k / 2)!);
}

/** settles once the glass is up and its first picture is ready, or at once if there is no glass */
export const ready = made ? start(made) : Promise.resolve(land());

export { down };
