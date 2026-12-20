type Mode = [freq: number, decay: number, amp: number];

let ctx: AudioContext | undefined;
let out: AudioNode;
let noise: AudioBuffer;
let last = 0;
const voices = new WeakMap<object, Mode[]>();
const rand = (a: number, b: number) => a + Math.random() * (b - a);

// a small slab's first bending modes, as ratios of its lowest
const PLATE = [1, 1.52, 2.08, 2.31, 2.83, 3.44, 4.1, 4.9];

// browsers only let a page make sound once the visitor has touched it
for (const type of ["pointerdown", "pointerup"])
  addEventListener(
    type,
    () => {
      if (!ctx) {
        ctx = new AudioContext();
        out = new DynamicsCompressorNode(ctx, { threshold: -12, ratio: 4 });
        out.connect(ctx.destination);
        noise = new AudioBuffer({
          length: ctx.sampleRate / 50,
          sampleRate: ctx.sampleRate,
        });
        noise
          .getChannelData(0)
          .forEach((_, i, d) => (d[i] = Math.random() * 2 - 1));
      }
      if (ctx.state === "running") return;
      // Safari only lets sound start once something plays inside a touch
      const wake = new AudioBufferSourceNode(ctx, {
        buffer: new AudioBuffer({ length: 1, sampleRate: ctx.sampleRate }),
      });
      wake.connect(ctx.destination);
      wake.start();
      void ctx.resume();
    },
    { passive: true },
  );

/** each piece keeps its own set of modes, a little off from every other's, so no two sound alike */
function voice(piece: object, size: number) {
  let modes = voices.get(piece);
  if (!modes) {
    const low = 1500 * (96 / size) ** 0.8 * rand(0.92, 1.08);
    modes = PLATE.map((r, k): Mode => {
      const f = low * r * rand(0.97, 1.03);
      return [f, 0.05 * (low / f) ** 0.9, rand(0.6, 1) / (1 + 0.35 * k)];
    });
    voices.set(piece, modes);
  }
  return modes;
}

function envelope(at: number, peak: number, length: number) {
  const g = new GainNode(ctx!, { gain: 0 });
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + 0.0006);
  g.gain.exponentialRampToValueAtTime(1e-4, at + length);
  return g;
}

function strike(
  at: number,
  hit: number,
  pan: number,
  pieces: [object, number][],
) {
  const to = new StereoPannerNode(ctx!, { pan: pan * 0.6 });
  to.connect(out);
  const loud = (0.6 * hit ** 0.9) / pieces.length;
  for (const [piece, size] of pieces) {
    const modes = voice(piece, size);
    // a harder knock is a shorter contact, which rings the higher modes more
    const cut = modes[0][0] * (1.5 + 4 * hit);
    const small = Math.min(1.4, 96 / size);
    for (const [f, decay, amp] of modes) {
      const peak = (loud * small * amp * rand(0.3, 1)) / (1 + (f / cut) ** 2);
      const s = at + rand(0, 0.0004);
      const tone = new OscillatorNode(ctx!, { frequency: f });
      tone.connect(envelope(s, peak, decay * 6.9)).connect(to);
      tone.start(s);
      tone.stop(s + decay * 6.9);
    }
  }
  const tick = new AudioBufferSourceNode(ctx!, {
    buffer: noise,
    playbackRate: rand(0.8, 1.2),
  });
  tick
    .connect(new BiquadFilterNode(ctx!, { type: "highpass", frequency: 1500 }))
    .connect(
      new BiquadFilterNode(ctx!, {
        type: "lowpass",
        frequency: 2500 + 9000 * hit,
      }),
    )
    .connect(envelope(at, loud * 0.6, 0.004 + 0.004 * (1 - hit)))
    .connect(to);
  tick.start(at);
}

/** pieces of acrylic knocking: hit from 0 to 1, pan from -1 to 1, each piece with its size in px at a 16px root */
export function clack(hit: number, pan: number, pieces: [object, number][]) {
  if (!ctx || ctx.state !== "running" || hit <= 0) return;
  const t = ctx.currentTime;
  if (t - last < 0.03) return;
  last = t;
  strike(t, hit, pan, pieces);
  // a hard knock rattles: the pieces part and touch again, softer and sooner each time
  let at = t;
  let gap = rand(0.008, 0.016);
  while ((hit *= rand(0.25, 0.4)) > 0.12) {
    at += gap;
    gap *= 0.6;
    strike(at, hit, pan, pieces);
  }
}
