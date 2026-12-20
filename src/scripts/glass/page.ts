import { domToCanvas } from "modern-screenshot";

import type { Renderer } from "./renderer";

/** what the glass draws itself, so it never sees its own stand-ins */
const OWN = ".glass, .tip, .hit, .glow, .slab, .home, .seat, .fin, .rail";
const PAPER = "#ecebe7";

const $ = (s: string) => document.querySelector<HTMLElement>(s)!;

/**
 * The page under the glass. WebGL cannot read what the browser paints, so the browser itself copies
 * each part of the page into an image (an SVG foreignObject, through modern-screenshot) to lay into one texture.
 */
export function pageCopy(
  view: Renderer,
  patched: (top: number, height: number) => void,
) {
  let size = "";
  let k = 1;
  let round = 0;
  // the newest copy of each part, so a slow one never lands over a newer one
  let ticket = 0;
  const latest = new Map<HTMLElement, number>();
  // the header lies on the page only at the very top, so it is copied there, as it looks there
  let header = false;

  const shoot = (el: HTMLElement) =>
    domToCanvas(el, {
      scale: k,
      // hidden rather than left out, so the words around a block keep their places
      onCloneEachNode: (n) => {
        if (!(n instanceof HTMLElement)) return;
        if (n.matches(OWN))
          n.style.setProperty("visibility", "hidden", "important");
        // Safari paints a shadow in this copy as a hard grey box that ignores rounded corners, so the copy goes without
        n.style.setProperty("box-shadow", "none", "important");
      },
      // the load-in holds the page back while it is first copied, and a part may be set off its place
      style: { opacity: "1", translate: "none" },
    });

  async function part(el: HTMLElement) {
    const mine = ++ticket;
    latest.set(el, mine);
    const r = el.getBoundingClientRect();
    const top = r.top + scrollY;
    const shot = await shoot(el);
    const ctx = shot.getContext("2d")!;
    if (el.matches(".hero")) {
      header = !document.documentElement.classList.contains("scrolled");
      if (header) ctx.drawImage(await shoot($(".top")), 0, 0);
    }
    if (latest.get(el) !== mine) return;
    // the column lines run behind everything, on bare paper
    ctx.globalCompositeOperation = "destination-over";
    for (const line of document.querySelectorAll("body > .cols i")) {
      const l = line.getBoundingClientRect();
      if (!l.width) continue;
      ctx.fillStyle = getComputedStyle(line).backgroundColor;
      ctx.fillRect(
        Math.round((l.left - r.left) * k),
        0,
        Math.ceil(l.width * k),
        shot.height,
      );
    }
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, shot.width, shot.height);
    view.patch(Math.round(r.left * k), Math.round(top * k), shot);
    patched(top, r.height);
  }

  addEventListener(
    "scroll",
    () => {
      if (header || scrollY > 8 || !size) return;
      header = true;
      part($(".hero"));
    },
    { passive: true },
  );

  return {
    /** a fresh, bare page when its size changes, scale texture pixels to each css pixel; false if it did not */
    size(width: number, height: number, scale: number) {
      const next = `${width} ${height} ${scale}`;
      if (next === size) return false;
      size = next;
      round++;
      latest.clear();
      k = scale;
      view.page(Math.round(width * k), Math.round(height * k));
      return true;
    },
    /** the first screen, before the glass is first drawn */
    first: () => part($(".hero")),
    /** everything else, nearest the view first, one part a frame so none waits long */
    async rest() {
      const now = round;
      const away = (el: HTMLElement) =>
        Math.abs(el.getBoundingClientRect().top);
      const parts = [
        ...document.querySelectorAll<HTMLElement>(
          "main > section:not(.hero), body > footer",
        ),
      ];
      for (const el of parts.sort((a, b) => away(a) - away(b))) {
        await new Promise(requestAnimationFrame);
        if (now !== round) return;
        await part(el);
      }
    },
    part,
  };
}
