// the dahlia is the email's o: it rolls in along the tops of the letters from just off the right edge, slows, drops into the o and rocks to a stop
const img = document.querySelector<HTMLImageElement>(".mail .o img")!;
const SETTLE = 480;

function roll() {
  const em = parseFloat(getComputedStyle(img).fontSize);
  const far = innerWidth - img.getBoundingClientRect().left;
  const ride = -0.74 * em;
  const turns = Math.max(1, Math.round(far / (2 * Math.PI * 0.3 * em)));
  const time = 800 + far / 2.2;
  const tip = 1 - Math.sqrt((0.45 * em) / far);
  const total = time + SETTLE;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= 90; i++) {
    const t = (i / 90) * total;
    const u = Math.min(1, t / time);
    const s = Math.max(0, t - time) / SETTLE;
    const rock = Math.sin(2 * Math.PI * s) * Math.exp(-5 * s);
    const x = far * (1 - u) ** 2;
    const y =
      u < tip
        ? ride
        : ride * (1 - ((u - tip) / (1 - tip)) ** 2) + 0.045 * em * rock;
    const a = -2 * Math.PI * turns * (1 - (1 - u) ** 2) - 0.14 * rock;
    const sx = 0.03 * Math.cos(a) + 0.05 * Math.sin(a);
    const sy = 0.05 * Math.cos(a) - 0.03 * Math.sin(a);
    frames.push({
      offset: t / total,
      transform: `translate(${x}px, ${y}px) rotate(${a}rad)`,
      filter: `drop-shadow(${sx}em ${sy}em 0.04em rgb(17 19 22 / 0.3))`,
    });
  }
  img.animate(frames, total);
}

// it waits in a hollow until the footer is first in view
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  img.style.visibility = "hidden";
  const watch = new IntersectionObserver(
    ([e]) => {
      if (e.intersectionRatio < 0.6) return;
      watch.disconnect();
      img.style.visibility = "";
      roll();
    },
    { threshold: 0.6 },
  );
  watch.observe(document.querySelector(".end")!);
}
