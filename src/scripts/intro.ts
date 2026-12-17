// the load-in: once the fonts and the glass are ready, .play runs it once; any scroll or key ends it at once
const root = document.documentElement;
const end = () => root.classList.remove("load", "play");
// the glass once it has its first picture, or nothing if it fails
const scene = import("./glass/scene")
  .then((m) => m.ready.then(() => m))
  .catch(() => undefined);

async function intro() {
  await document.fonts.ready;
  const glass = await Promise.race([
    scene,
    new Promise<undefined>((r) => setTimeout(r, 1500)),
  ]);
  if (scrollY > 0) return end();
  for (const type of ["scroll", "wheel", "touchmove", "keydown", "pointerdown"])
    addEventListener(type, end, { once: true, passive: true });
  root.classList.add("play");
  const animations = document
    .getAnimations()
    .filter((a) => a instanceof CSSAnimation);
  Promise.allSettled([glass?.down, ...animations.map((a) => a.finished)]).then(
    end,
  );
}

if (root.classList.contains("load")) intro();
