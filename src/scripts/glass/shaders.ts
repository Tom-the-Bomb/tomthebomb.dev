// One light, one room, one plastic. Each block is a rounded box with a thin plate cast inside it:
// a photo (the slab) or a mark cut out by its alpha (the small blocks).

const BLOCK = `#version 300 es
precision highp float;
precision highp int;
uniform vec3 uAt;
uniform mat3 uTurn;
uniform vec3 uHalf;
uniform vec2 uRound;
uniform vec4 uPlate;
uniform vec2 uShift;
uniform sampler2D uFront;
uniform sampler2D uBack;
uniform float uMirror;

const float IOR = 1.49;
const vec3 SUN = normalize(vec3(-0.36, 0.56, 1.0));

float rect(vec2 p) {
  vec2 q = abs(p) - uHalf.xy + uRound.x;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRound.x;
}

float solid(vec3 p) {
  vec2 w = vec2(rect(p.xy) + uRound.y, abs(p.z) - uHalf.z + uRound.y);
  return length(max(w, 0.0)) + min(max(w.x, w.y), 0.0) - uRound.y;
}

vec3 slope(vec3 p) {
  vec2 q = abs(p.xy) - uHalf.xy + uRound.x;
  vec2 g = q.x > 0.0 && q.y > 0.0 ? normalize(q) : q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec2 w = vec2(rect(p.xy) + uRound.y, abs(p.z) - uHalf.z + uRound.y);
  vec2 n = w.x > 0.0 && w.y > 0.0 ? normalize(w) : w.x > w.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  return vec3(g * sign(p.xy) * n.x, sign(p.z) * n.y);
}

float curve(vec3 p) {
  vec2 q = abs(p.xy) - uHalf.xy + uRound.x;
  vec2 w = vec2(rect(p.xy) + uRound.y, abs(p.z) - uHalf.z + uRound.y);
  if (w.x > 0.001 && w.y > 0.001) return 1.0 / uRound.y;
  // the corners are round only on the sides; the faces stay flat right into them
  return q.x > 0.001 && q.y > 0.001 && w.y < 0.001 ? 1.0 / uRound.x : 0.0;
}

float enter(vec3 o, vec3 d) {
  vec3 m = 1.0 / d;
  vec3 k = abs(m) * uHalf;
  vec3 a = -m * o - k;
  vec3 b = -m * o + k;
  float t = max(a.x, max(a.y, a.z));
  float end = min(b.x, min(b.y, b.z));
  if (t > end) return -1.0;
  for (int i = 0; i < 16; i++) {
    vec3 p = o + d * t;
    float s = solid(p);
    if (s < 0.001) return t;
    float g = dot(slope(p), d);
    if (g > -1e-5) return -1.0;
    t -= s / g;
    if (t > end) return -1.0;
  }
  return t;
}

float leave(vec3 o, vec3 d) {
  vec3 edge = (uHalf - o * sign(d)) / max(abs(d), 1e-6);
  float t = min(edge.x, min(edge.y, edge.z));
  for (int i = 0; i < 12; i++) {
    vec3 p = o + d * t;
    float s = solid(p);
    if (s < 0.001) break;
    t -= s / max(dot(slope(p), d), 1e-3);
  }
  return max(t, 0.0);
}

vec2 spot(vec2 h, bool back) {
  vec2 uv = (h - uShift) / (2.0 * uPlate.xy) + 0.5;
  if (back) uv.x = mix(1.0 - uv.x, uv.x, uMirror);
  return uv;
}

vec4 ink(vec2 uv, bool back, float lod) {
  if (uv != clamp(uv, 0.0, 1.0)) return vec4(0.0);
  return back ? textureLod(uBack, uv, lod) : textureLod(uFront, uv, lod);
}

// the plate: walk the ray through its thin layer and stop where the picture is solid
float plate(vec3 o, vec3 d, float far, float lod, out vec2 uv, out float side, out float cover) {
  float za = (uPlate.w - uPlate.z - o.z) / d.z;
  float zb = (uPlate.w + uPlate.z - o.z) / d.z;
  float t0 = max(min(za, zb), 0.0);
  float t1 = min(max(za, zb), far);
  cover = 0.0;
  if (t0 >= t1) return -1.0;
  bool back = d.z > 0.0;
  float pace = (t1 - t0) / 6.0;
  for (int i = 0; i <= 6; i++) {
    float t = t0 + pace * float(i);
    vec2 at = spot(o.xy + d.xy * t, back);
    float a = ink(at, back, i == 0 ? lod : lod + 1.0).a;
    if (a < (i == 0 ? 0.02 : 0.5)) continue;
    uv = at;
    side = i == 0 ? 0.0 : 1.0;
    cover = i == 0 ? a : 1.0;
    return t;
  }
  return -1.0;
}

float fresnel(float c, float eta) {
  float s = eta * eta * (1.0 - c * c);
  if (s >= 1.0) return 1.0;
  float k = sqrt(1.0 - s);
  float a = (eta * c - k) / (eta * c + k);
  float b = (c - eta * k) / (c + eta * k);
  return 0.5 * (a * a + b * b);
}
`;

export const COVER = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0);
}`;

export const QUAD = `#version 300 es
uniform vec4 uBox;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = vec4(mix(uBox.xy, uBox.zw, c), 0.0, 1.0);
}`;

export const PHOTON = `${BLOCK}
uniform vec4 uMap;
uniform int uGrid;
uniform float uGive;
uniform float uTint;
out vec3 power;
void main() {
  vec2 id = vec2(gl_VertexID % uGrid, gl_VertexID / uGrid);
  // each row and column is shifted a little differently, so an edge crosses the rays one by one and not a whole row at once
  vec2 cell = (id + fract((id.yx + 0.5) * 0.618034)) / float(uGrid) - 0.5;
  vec2 from = uMap.xy + cell * uMap.zw;
  gl_PointSize = 1.0;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  power = vec3(0.0);
  vec3 o = (vec3(from, 0.0) + SUN * 3.0 * uAt.z - uAt) * uTurn;
  vec3 d = -SUN * uTurn;
  float t = enter(o, d);
  if (t < 0.0) return;
  vec2 land = from;
  power = vec3(-1.0);
  if (uGive > 0.5) {
    power = vec3(1.0);
    vec3 p = o + d * t;
    vec3 n = slope(p);
    power *= 1.0 - fresnel(max(dot(-d, n), 0.0), 1.0 / IOR);
    d = refract(d, n, 1.0 / IOR);
    bool freed = false;
    bool tinted = false;
    for (int i = 0; i < 3; i++) {
      float s = leave(p, d);
      vec2 uv;
      float side, cover;
      if (plate(p, d, s, 2.0, uv, side, cover) >= 0.0 && cover > 0.5) {
        if (uTint <= 0.0) return;
        if (!tinted) {
          vec4 c = ink(uv, d.z > 0.0, 3.0);
          power *= uTint * c.rgb / max(c.a, 1e-3);
          tinted = true;
        }
      }
      p += d * s;
      n = slope(p);
      vec3 w = refract(d, -n, IOR);
      if (dot(w, w) > 0.0) {
        power *= 1.0 - fresnel(dot(d, n), IOR);
        d = w;
        freed = true;
        break;
      }
      d = reflect(d, -n);
      p -= n * 0.01;
    }
    p = uTurn * p + uAt;
    d = uTurn * d;
    if (!freed || d.z > -0.05) return;
    // light leaving a side almost flat lands far off in a thin smear, so it carries little
    power *= smoothstep(0.12, 0.45, -d.z);
    land = p.xy - d.xy * p.z / d.z;
  }
  gl_Position = vec4((land - uMap.xy) / uMap.zw * 2.0, 0.0, 1.0);
}`;

export const DEPOSIT = `#version 300 es
precision highp float;
in vec3 power;
out vec4 col;
void main() {
  col = vec4(power, 1.0);
}`;

export const BLUR = `#version 300 es
precision highp float;
uniform sampler2D uFrom;
uniform vec2 uStep;
uniform float uWide;
out vec4 col;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(uFrom, 0) - 1;
  vec3 sum = vec3(0.0);
  float total = 0.0;
  int reach = int(ceil(uWide * 3.0));
  for (int i = -reach; i <= reach; i++) {
    float w = exp(-0.5 * float(i * i) / (uWide * uWide));
    ivec2 p = at + ivec2(uStep) * i;
    if (all(equal(p, clamp(p, ivec2(0), size)))) sum += w * texelFetch(uFrom, p, 0).rgb;
    total += w;
  }
  col = vec4(sum / total, 1.0);
}`;

// how much light one block lets reach the page at q: below 1 in its shadow, above it where it gathers light
const LIGHT = `
uniform vec4 uMap;
uniform sampler2D uLight;
uniform sampler2D uWash;
uniform float uHue;
vec3 light(vec2 q) {
  vec2 uv = (q - uMap.xy) / uMap.zw + 0.5;
  if (uv != clamp(uv, 0.0, 1.0)) return vec3(1.0);
  float edge = smoothstep(0.0, 0.12, min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)));
  vec3 sharp = edge * texture(uLight, uv).rgb;
  vec3 broad = edge * texture(uWash, uv).rgb;
  vec3 up = max(sharp, 0.0);
  vec3 l = 1.0 + 0.4 * up / (1.0 + 0.6 * up) + 0.19 * min(sharp, 0.0) + 0.19 * broad;
  return mix(vec3(dot(l, vec3(0.2126, 0.7152, 0.0722))), l, uHue);
}
`;

// every block's light on the page, multiplied together, so a block sees the shadows of all the others through it
export const GATHER = `#version 300 es
precision highp float;
${LIGHT}
uniform vec2 uWin;
uniform float uDpr;
out vec4 col;
void main() {
  col = vec4(light(gl_FragCoord.xy / uDpr - 0.5 * uWin), 1.0);
}`;

export const SCENE = `${BLOCK}
uniform vec2 uWin;
uniform float uDpr;
uniform vec3 uEye;
uniform vec4 uDoc;
uniform float uUnit;
uniform float uPhoto;
uniform vec2 uJit;
uniform int uTaps;
uniform float uFrost;
uniform sampler2D uPage;
uniform sampler2D uGround;
uniform sampler2D uSeen;
out vec4 col;

const vec3 PAPER = vec3(0.8353, 0.8277, 0.7988);
const vec3 TINT = vec3(0.00042, 0.00017, 0.00013);

float panel(vec3 d, vec3 c, vec2 size, float soft) {
  float k = dot(d, c);
  if (k <= 0.0) return 0.0;
  vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), c));
  vec3 u = cross(c, r);
  vec2 q = abs(vec2(dot(d, r), dot(d, u)) / k) - size;
  return (1.0 - smoothstep(-soft, soft, q.x)) * (1.0 - smoothstep(-soft, soft, q.y));
}

vec3 room(vec3 d, float spread) {
  float soft = 0.02 + 0.7 * min(spread, 1.0);
  float up = smoothstep(-0.5 - 1.5 * min(spread, 1.0), 0.95 + 1.5 * min(spread, 1.0), d.y);
  vec3 c = mix(vec3(0.085, 0.088, 0.095), vec3(0.62, 0.625, 0.64), up * up);
  c += vec3(6.0, 5.95, 5.8) * panel(d, normalize(vec3(-0.66, 0.60, 0.46)), vec2(0.42, 0.30), soft);
  c += vec3(2.6, 2.65, 2.75) * panel(d, normalize(vec3(0.90, 0.16, 0.40)), vec2(0.13, 0.75), soft) * 0.13 / (0.13 + 0.5 * spread);
  c += vec3(1.2) * panel(d, normalize(vec3(-0.95, -0.12, 0.28)), vec2(0.10, 0.60), soft) * 0.10 / (0.10 + 0.5 * spread);
  return c;
}

// the page at q as the eye would see it with no glass in the way: its copy, the shadows on it, and the glass drawn before this block
vec3 page(vec2 q, float wide) {
  float px = max(wide, 1.0 / uDpr);
  vec2 at = vec2(q.x + 0.5 * uWin.x, uDoc.z + 0.5 * uWin.y - q.y) / uDoc.xy;
  vec3 c = textureLod(uPage, at, log2(max(px * uDoc.w, 1.0))).rgb;
  vec2 s = 0.5 + q / uWin;
  if (s == clamp(s, 0.0, 1.0)) {
    c *= texture(uGround, s).rgb;
    vec4 o = texture(uSeen, s);
    c = c * (1.0 - o.a) + o.rgb;
  }
  return c;
}

vec3 beyond(vec3 p, vec3 d, vec2 straight, float spread, float wide) {
  vec3 w = room(d, spread);
  if (d.z > -0.04) return w;
  float s = p.z / -d.z;
  vec2 q = p.xy + d.xy * s;
  vec2 gap = (q - straight) * 0.010;
  float px = wide + spread * s;
  vec3 c = vec3(page(q - gap, px).r, page(q, px).g, page(q + gap, px).b);
  return mix(w, c, smoothstep(0.04, 0.16, -d.z));
}

vec3 art(vec2 uv, vec3 d, float side, float lod) {
  bool back = d.z > 0.0;
  vec3 n = side > 0.5 ? vec3(normalize(uv - 0.5), 0.0) : vec3(0.0, 0.0, back ? -1.0 : 1.0);
  float lit = 0.5 + 0.5 * clamp(dot(uTurn * n, SUN) / SUN.z, 0.0, 1.1);
  vec4 c = ink(uv, back, lod);
  vec3 rgb = c.rgb / max(c.a, 1e-3);
  if (!back) rgb *= mix(vec3(1.0), vec3(1.08, 1.05, 1.045), uPhoto);
  return rgb * lit * mix(1.0, 0.55, side);
}

vec4 seen(vec2 px, vec2 plain) {
  vec3 ray = normalize(vec3(px, 0.0) - uEye);
  vec3 o = (uEye - uAt) * uTurn;
  vec3 d = ray * uTurn;
  float t = enter(o, d);
  if (t < 0.0) return vec4(0.0);

  float wide = 1.0 / uDpr;
  vec3 p = o + d * t;
  vec3 n = slope(p);
  float bend = curve(p);
  float f = fresnel(max(dot(-d, n), 0.0), 1.0 / IOR);
  vec3 sum = f * beyond(uTurn * p + uAt, uTurn * reflect(d, n), plain, 2.0 * bend * wide, wide);
  vec3 w = vec3(1.0 - f);
  d = refract(d, n, 1.0 / IOR);
  float spread = 0.5 * bend * wide;
  for (int b = 0; b < 10; b++) {
    float s = leave(p, d);
    vec2 uv;
    float side, cover;
    float lod = log2(max((wide + spread * s) * float(textureSize(uFront, 0).x) / (2.0 * uPlate.x) / sqrt(max(abs(d.z), 0.05)), 1e-3)) - 0.6;
    float hit = plate(p, d, s, lod, uv, side, cover);
    if (hit >= 0.0) {
      sum += w * cover * exp(-TINT * hit / uUnit) * art(uv, d, side, lod);
      w *= 1.0 - cover;
      if (cover > 0.99) return vec4(sum, 1.0);
    }
    p += d * s;
    wide += spread * s;
    w *= exp(-TINT * s / uUnit);
    n = slope(p);
    bend = curve(p);
    vec3 free = refract(d, -n, IOR);
    f = 1.0;
    if (dot(free, free) > 0.0) {
      f = fresnel(max(dot(d, n), 0.0), IOR);
      sum += w * (1.0 - f) * beyond(uTurn * p + uAt, uTurn * free, plain, spread + bend * wide, wide);
    }
    w *= f;
    if (w.g < 0.008) return vec4(sum, 1.0);
    if (wide > 24.0 * uUnit) return vec4(sum + w * 0.85 * PAPER, 1.0);
    d = reflect(d, -n);
    p -= n * 0.01;
    // thin glass frosts a little at each bounce inside, so its many paths blur together instead of striping its sides
    spread += 2.0 * bend * wide + uFrost;
  }
  return vec4(sum + w * room(uTurn * d, spread), 1.0);
}

void main() {
  vec2 plain = gl_FragCoord.xy / uDpr - 0.5 * uWin;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < uTaps; i++) {
    vec2 j = fract(uJit + float(i) * vec2(0.7548777, 0.5698403)) * 2.0 - 1.0;
    j = sign(j) * (1.0 - sqrt(1.0 - abs(j)));
    vec4 s = seen(plain + j / uDpr, plain);
    sum += vec4(min(s.rgb, vec3(1.2)), s.a);
  }
  col = sum / float(uTaps);
}`;

// a block's shadow on the page itself, drawn over it on the canvas
export const SHADE = `#version 300 es
precision highp float;
${LIGHT}
uniform vec2 uWin;
uniform float uDpr;
out vec4 col;
const vec3 PAPER = vec3(236.0, 235.0, 231.0) / 255.0;
void main() {
  vec2 q = gl_FragCoord.xy / uDpr - 0.5 * uWin;
  vec3 f = pow(max(light(q), 0.0), vec3(1.0 / 2.2));
  float m = min(min(min(f.r, f.g), f.b), 1.0);
  col = vec4(PAPER * (min(f, 1.0) - m) + max(f - 1.0, 0.0) * 0.93, 1.0 - m);
}`;

export const ADD = `#version 300 es
precision highp float;
uniform sampler2D uFrom;
out vec4 col;
void main() {
  col = texelFetch(uFrom, ivec2(gl_FragCoord.xy), 0);
}`;

export const SHOW = `#version 300 es
precision highp float;
uniform sampler2D uFrom;
out vec4 col;
float hash(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
void main() {
  vec4 s = texelFetch(uFrom, ivec2(gl_FragCoord.xy), 0);
  if (s.a < 0.002) discard;
  vec3 c = min(s.rgb / s.a, 1.0);
  c = mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  col = vec4((c + (hash(gl_FragCoord.xy) - 0.5) / 255.0) * s.a, s.a);
}`;
