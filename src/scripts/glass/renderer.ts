import {
  ADD,
  BLUR,
  COVER,
  DEPOSIT,
  GATHER,
  PHOTON,
  QUAD,
  SCENE,
  SHADE,
  SHOW,
} from "./shaders";

interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  width: number;
  height: number;
}

/** the light one block throws on the page: sharp, and blurred wide */
export interface Light {
  n: number;
  sharp: Target;
  wash: Target;
  key?: string;
}

/** one block as the shaders take it */
export interface Solid {
  turn: number[];
  half: number[];
  at: number[];
  eye: number[];
  /** the patch of page its shadow is cast into: middle, width and height, or one size for a square */
  map: number[];
  round: number[];
  frost: number;
  plate: number[];
  shift: number[];
  front: WebGLTexture;
  back: WebGLTexture;
  tint: number;
  mirror: boolean;
  photo: boolean;
  light: Light;
  blur: number[];
  /** where it lands in the canvas, and its shadow, in canvas pixels */
  box: number[];
  shadow: number[];
  key: string;
  taps?: number | null;
}

export interface Frame {
  win: number[];
  dpr: number;
  /** the page's width and height, the canvas's top on it, and texture pixels per css pixel */
  doc: number[];
  unit: number;
  growing: boolean;
}

export type Renderer = NonNullable<ReturnType<typeof glass>>;

/** linear, as the shaders work */
const PAPER = [0.8353, 0.8277, 0.7988];

export function glass(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
  });
  if (!gl?.getExtension("EXT_color_buffer_float")) return null;

  const program = (vert: string, frag: string) => {
    const made = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vert],
      [gl.FRAGMENT_SHADER, frag],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(shader) ?? "");
      gl.attachShader(made, shader);
    }
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(made) ?? "");
    const at: Record<string, WebGLUniformLocation | null> = {};
    for (let i = 0; i < gl.getProgramParameter(made, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(made, i)!;
      at[name] = gl.getUniformLocation(made, name);
    }
    return { made, at };
  };
  const target = (
    format: GLenum,
    width: number,
    height: number,
    filter: GLenum,
  ): Target => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, k, filter);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      tex,
      0,
    );
    return { tex, fbo, width, height };
  };
  const drop = (t: Target | null) => {
    if (!t) return;
    gl.deleteTexture(t.tex);
    gl.deleteFramebuffer(t.fbo);
  };
  const into = (t: Target | null) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t?.fbo ?? null);
    gl.viewport(0, 0, t?.width ?? canvas.width, t?.height ?? canvas.height);
  };
  const bind = (unit: number, tex: WebGLTexture | null) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  };
  const smooth = () => {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };

  const photon = program(PHOTON, DEPOSIT);
  const blur = program(COVER, BLUR);
  const gather = program(QUAD, GATHER);
  const scene = program(QUAD, SCENE);
  const shade = program(QUAD, SHADE);
  const add = program(COVER, ADD);
  const show = program(COVER, SHOW);
  gl.bindVertexArray(gl.createVertexArray());

  const scratch: Record<number, [Target, Target]> = {};
  const work = (n: number) =>
    (scratch[n] ??= [
      target(gl.RGBA16F, n, n, gl.NEAREST),
      target(gl.RGBA16F, n, n, gl.NEAREST),
    ]);
  let page: WebGLTexture | null = null;
  let pageSize = [0, 0];
  let now: Target | null = null;
  let mean: Target | null = null;
  let seen: Target | null = null;
  let ground: Target | null = null;
  let count = 0;
  let tick = 0;

  const area = ([x, y, w, h = w]: number[]) => [x, y, w, h];
  type At = Record<string, WebGLUniformLocation | null>;
  const solid = (at: At, s: Solid) => {
    gl.uniform3fv(at.uAt, s.at);
    gl.uniformMatrix3fv(at.uTurn, false, s.turn);
    gl.uniform3fv(at.uHalf, s.half);
    gl.uniform2fv(at.uRound, s.round);
    gl.uniform4fv(at.uPlate, s.plate);
    gl.uniform2fv(at.uShift, s.shift);
    gl.uniform4fv(at.uMap, area(s.map));
    gl.uniform1f(at.uMirror, s.mirror ? 1 : 0);
    gl.uniform1f(at.uTint ?? null, s.tint ?? 0);
    gl.uniform1f(at.uFrost ?? null, s.frost ?? 0);
    bind(3, s.front);
    bind(4, s.back);
    gl.uniform1i(at.uFront, 3);
    gl.uniform1i(at.uBack, 4);
  };
  const lit = (at: At, s: Solid) => {
    gl.uniform4fv(at.uMap, area(s.map));
    gl.uniform1f(at.uHue, s.tint ? 3.2 : 1);
    bind(1, s.light.sharp.tex);
    bind(2, s.light.wash.tex);
    gl.uniform1i(at.uLight, 1);
    gl.uniform1i(at.uWash, 2);
  };
  const box = (at: At, [x0, y0, x1, y1]: number[]) => {
    const [w, h] = [canvas.width, canvas.height];
    gl.uniform4f(
      at.uBox,
      (x0 / w) * 2 - 1,
      (y0 / h) * 2 - 1,
      (x1 / w) * 2 - 1,
      (y1 / h) * 2 - 1,
    );
  };
  const soften = (
    from: Target,
    half: Target,
    to: Target,
    wide: number,
    [, , w, h]: number[],
  ) => {
    gl.useProgram(blur.made);
    gl.uniform1i(blur.at.uFrom, 0);
    for (const [a, b, x, y, size] of [
      [from, half, 1, 0, w],
      [half, to, 0, 1, h],
    ] as const) {
      into(b);
      bind(0, a.tex);
      gl.uniform2f(blur.at.uStep, x, y);
      gl.uniform1f(blur.at.uWide, (wide * a.width) / size);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  };

  return {
    gl,
    sheet(source: TexImageSource) {
      const tex = gl.createTexture();
      bind(0, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.SRGB8_ALPHA8,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        source,
      );
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      smooth();
      return tex;
    },
    light(n: number): Light {
      return {
        n,
        sharp: target(gl.RGBA16F, n, n, gl.LINEAR),
        wash: target(gl.RGBA16F, n, n, gl.LINEAR),
      };
    },
    /** a fresh copy of the page: the last one stretched to fit, or bare paper, until its parts are laid in */
    page(width: number, height: number) {
      const last = page;
      page = gl.createTexture();
      bind(0, page);
      gl.texStorage2D(
        gl.TEXTURE_2D,
        Math.floor(Math.log2(Math.max(width, height))) + 1,
        gl.SRGB8_ALPHA8,
        width,
        height,
      );
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        page,
        0,
      );
      if (last) {
        const from = gl.createFramebuffer();
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
        gl.framebufferTexture2D(
          gl.READ_FRAMEBUFFER,
          gl.COLOR_ATTACHMENT0,
          gl.TEXTURE_2D,
          last,
          0,
        );
        gl.blitFramebuffer(
          0,
          0,
          pageSize[0],
          pageSize[1],
          0,
          0,
          width,
          height,
          gl.COLOR_BUFFER_BIT,
          gl.LINEAR,
        );
        gl.deleteFramebuffer(from);
        gl.deleteTexture(last);
      } else {
        gl.clearColor(PAPER[0], PAPER[1], PAPER[2], 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.deleteFramebuffer(fbo);
      pageSize = [width, height];
      bind(0, page);
      smooth();
    },
    /** lay one part of the page into its copy */
    patch(x: number, y: number, source: TexImageSource) {
      if (!page) return;
      bind(0, page);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        x,
        y,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        source,
      );
      smooth();
    },
    resize() {
      for (const t of [now, mean, seen, ground]) drop(t);
      seen = target(gl.RGBA16F, canvas.width, canvas.height, gl.LINEAR);
      now = target(gl.RGBA16F, canvas.width, canvas.height, gl.NEAREST);
      mean = target(gl.RGBA16F, canvas.width, canvas.height, gl.NEAREST);
      // shadows are soft, so half the canvas's pixels are plenty
      ground = target(
        gl.RGBA16F,
        Math.ceil(canvas.width / 2),
        Math.ceil(canvas.height / 2),
        gl.LINEAR,
      );
      count = 0;
    },
    cast(s: Solid) {
      const { n } = s.light;
      const [raw, half] = work(n);
      into(raw);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(photon.made);
      solid(photon.at, s);
      gl.uniform1i(photon.at.uGrid, n);
      for (const give of [0, 1]) {
        gl.uniform1f(photon.at.uGive, give);
        gl.drawArrays(gl.POINTS, 0, n * n);
      }
      gl.disable(gl.BLEND);
      soften(raw, half, s.light.sharp, s.blur[0], area(s.map));
      soften(s.light.sharp, half, s.light.wash, s.blur[1], area(s.map));
    },
    reset(keep: number) {
      if (!keep) tick = 0;
      return (count = Math.min(count, keep));
    },
    /** list: lowest first, as each block sees through it everything drawn before it */
    draw(list: Solid[], frame: Frame, taps: number) {
      if (!now || !mean || !seen || !ground) return count;
      gl.enable(gl.BLEND);

      into(ground);
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendFunc(gl.DST_COLOR, gl.ZERO);
      gl.useProgram(gather.made);
      gl.uniform2fv(gather.at.uWin, frame.win);
      gl.uniform1f(gather.at.uDpr, (frame.dpr * ground.width) / canvas.width);
      for (const s of list) {
        lit(gather.at, s);
        box(gather.at, s.shadow);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      into(seen);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      into(now);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(scene.made);
      const { at } = scene;
      gl.uniform2fv(at.uWin, frame.win);
      gl.uniform1f(at.uDpr, frame.dpr);
      gl.uniform4fv(at.uDoc, frame.doc);
      gl.uniform1f(at.uUnit, frame.unit);
      gl.uniform2f(
        at.uJit,
        (0.5 + tick * 0.8191725) % 1,
        (0.5 + tick * 0.6710436) % 1,
      );
      // while a fin grows every frame takes the same samples, or all the glass on screen shimmers
      if (!frame.growing) tick++;
      bind(0, page);
      gl.uniform1i(at.uPage, 0);
      bind(6, ground.tex);
      gl.uniform1i(at.uGround, 6);
      bind(7, seen.tex);
      gl.uniform1i(at.uSeen, 7);
      for (const s of list) {
        solid(at, s);
        gl.uniform3fv(at.uEye, s.eye);
        gl.uniform1f(at.uPhoto, s.photo ? 1 : 0);
        gl.uniform1i(at.uTaps, s.taps ?? taps);
        box(at, s.box);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        // what is drawn so far, where this block stands, is what the next ones see through them
        const [x0, y0, x1, y1] = [
          Math.max(0, Math.floor(s.box[0])),
          Math.max(0, Math.floor(s.box[1])),
          Math.min(canvas.width, Math.ceil(s.box[2])),
          Math.min(canvas.height, Math.ceil(s.box[3])),
        ];
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, seen.fbo);
        gl.blitFramebuffer(
          x0,
          y0,
          x1,
          y1,
          x0,
          y0,
          x1,
          y1,
          gl.COLOR_BUFFER_BIT,
          gl.NEAREST,
        );
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, now.fbo);
      }

      into(mean);
      gl.blendColor(0, 0, 0, 1 / (count + 1));
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
      gl.useProgram(add.made);
      bind(0, now.tex);
      gl.uniform1i(add.at.uFrom, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      count++;

      into(null);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(shade.made);
      gl.uniform2fv(shade.at.uWin, frame.win);
      gl.uniform1f(shade.at.uDpr, frame.dpr);
      for (const s of list) {
        lit(shade.at, s);
        box(shade.at, s.shadow);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.useProgram(show.made);
      bind(0, mean.tex);
      gl.uniform1i(show.at.uFrom, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
      return count;
    },
    clear() {
      into(null);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
  };
}
