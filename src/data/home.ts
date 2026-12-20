import type { ImageMetadata } from "astro";

import shanghai from "../assets/home/photos/shanghai.webp";
import beijing from "../assets/home/photos/beijing.webp";
import guangzhou from "../assets/home/photos/guangzhou.webp";
import hangzhou from "../assets/home/photos/hangzhou.webp";
import yunnan from "../assets/home/photos/yunnan.webp";
import yunnan2 from "../assets/home/photos/yunnan-2.webp";
import hongKong from "../assets/home/photos/hong-kong.webp";
import qingdao from "../assets/home/photos/qingdao.webp";
import vancouver from "../assets/home/photos/vancouver.webp";
import huzhou from "../assets/home/photos/huzhou.webp";
import nanjing from "../assets/home/photos/nanjing.webp";
import butterflyfish from "../assets/home/photos/butterflyfish.webp";
import mushroomCoral from "../assets/home/photos/mushroom-coral.webp";
import zoanthidCoral from "../assets/home/photos/zoanthid-coral.webp";
import canoe from "../assets/home/logos/canoe.png";
import frc from "../assets/home/logos/frc.png";
import viggle from "../assets/home/logos/viggle.svg?url";
import fishAudio from "../assets/home/logos/fish-audio.svg?url";
import graft from "../assets/home/marks/graft.svg?url";
import glayr from "../assets/home/marks/glayr.svg?url";
import systemSense from "../assets/home/marks/system-sense.svg?url";
import linktrace from "../assets/home/marks/linktrace.svg?url";
import lineage from "../assets/home/marks/lineage.svg?url";

export const EMAIL = "me@tomthebomb.dev";

export const LINKS = {
  github: "https://github.com/Tom-the-Bomb",
  instagram: "https://www.instagram.com/tom_the_bomb_111/",
  linkedin: "https://www.linkedin.com/in/tommyshen/",
};

const icons = import.meta.glob<string>("../assets/home/stack/*.svg", {
  query: "?url",
  import: "default",
  eager: true,
});

export interface Tool {
  name: string;
  icon: string;
  /** width over height of its ink, so every icon gets the same ink area */
  aspect: number;
  /** enlarges a light one */
  scale?: number;
}

const tool = (
  name: string,
  file: string,
  aspect = 1,
  scale?: number,
): Tool => ({
  name,
  icon: icons[`../assets/home/stack/${file}.svg`],
  aspect,
  scale,
});

const STACK = {
  rust: tool("Rust", "rust"),
  wasm: tool("WebAssembly", "webassembly"),
  react: tool("React", "react", 1.12),
  ts: tool("TypeScript", "typescript"),
  python: tool("Python", "python"),
  pytorch: tool("PyTorch", "pytorch", 0.83),
  svelte: tool("Svelte", "svelte", 0.83),
  astro: tool("Astro", "astro", 0.8),
  go: tool("Go", "go", 2.59),
  mysql: tool("MySQL", "mysql", 1.47, 1.45),
  redis: tool("Redis", "redis", 1.08),
  rabbitmq: tool("RabbitMQ", "rabbitmq"),
  d3: tool("D3", "d3"),
  swift: tool("Swift", "swift"),
  kotlin: tool("Kotlin", "kotlin"),
  postgres: tool("PostgreSQL", "postgresql", 0.97, 1.1),
  next: tool("Next.js", "nextjs"),
  fastapi: tool("FastAPI", "fastapi"),
  tailwind: tool("Tailwind", "tailwind", 1.65),
  mongo: tool("MongoDB", "mongo", 0.46),
  numpy: tool("NumPy", "numpy", 0.94),
  matplotlib: tool("Matplotlib", "matplotlib"),
  java: tool("Java", "java", 0.73),
  wpilib: tool("WPILib", "wpilib", 1.55),
  gradle: tool("Gradle", "gradle", 1.35),
};

/** how a bay sets its block against its text */
export type Layout = "flip" | "stack" | "side";

export interface Project {
  name: string;
  line: string;
  what: string;
  tools: Tool[];
  mark: string;
  href?: string;
  layout: Layout;
  /** a fin on the bay's left edge, and on its right */
  fins: [boolean, boolean];
  /** how its block floats in the hero, tipped its own way, in degrees */
  lean: [number, number, number];
  id?: string;
}

const s = STACK;

export const PROJECTS: Project[] = [
  {
    name: "Graft",
    line: "One photo’s look, as Lightroom settings",
    what: "Give it your photo and a reference. It returns a preset and a colour table you can keep editing. Runs on your device, so photos are never uploaded.",
    tools: [s.rust, s.wasm, s.react, s.ts, s.python, s.pytorch],
    mark: graft,
    layout: "flip",
    fins: [false, false],
    lean: [-9, 16, -8],
  },
  {
    name: "Glayr",
    line: "A typed language for color grades",
    what: "A compiler written in Rust, with a standard library for blends, masks, HSL and effects.",
    tools: [s.rust, s.wasm, s.svelte, s.astro, s.ts],
    mark: glayr,
    layout: "stack",
    fins: [true, false],
    lean: [7, -12, 4],
  },
  {
    name: "System Sense",
    line: "Free system design course",
    what: "Interactive lessons that ask for a prediction before they explain. Most modules end with a broken system to fix.",
    tools: [s.astro, s.react, s.ts],
    mark: systemSense,
    layout: "side",
    fins: [true, true],
    lean: [-4, 22, 9],
  },
  {
    name: "Lineage",
    line: "Metro history, replayed",
    what: "The history of 14 metro networks, drawn day by day. Play or scrub through every opening, closure and rename.",
    tools: [s.d3, s.react, s.ts],
    mark: lineage,
    href: "https://lineage.tomthebomb.dev",
    layout: "stack",
    fins: [true, false],
    lean: [11, 6, -5],
    id: "lineage",
  },
  {
    name: "Linktrace",
    line: "Recursive site auditor",
    what: "Crawls a whole site from its homepage and finds every broken link and SEO problem, and why it happened.",
    tools: [s.go, s.react, s.ts, s.mysql, s.redis, s.rabbitmq],
    mark: linktrace,
    href: "https://linktrace.tomthebomb.dev",
    layout: "flip",
    fins: [true, true],
    lean: [-13, -9, 6],
  },
];

export interface Job {
  period: string;
  name: string;
  role: string;
  what: string;
  tools: Tool[];
  logo: string;
  /** how much of its block the mark fills */
  share?: number;
  layout: "lead" | "side" | "flip";
  /** a fin on the bay's left edge */
  fin?: boolean;
}

export const JOBS: Job[] = [
  {
    period: "Sep–Dec 2026",
    name: "Viggle AI",
    role: "iOS, Android and backend",
    what: "Building features for the iOS and Android apps and the backend behind them.",
    tools: [s.swift, s.kotlin, s.ts, s.react, s.go, s.postgres],
    logo: viggle,
    layout: "lead",
  },
  {
    period: "Jan–Apr 2026",
    name: "Fish Audio",
    role: "Software developer",
    what: "Shipped AI voice features end to end, redesigned the site and worked on its SEO.",
    tools: [s.python, s.ts, s.next, s.fastapi, s.tailwind, s.mongo],
    logo: fishAudio,
    share: 1,
    layout: "side",
  },
  {
    period: "Sep–Dec 2025",
    name: "UW Concrete Canoe",
    role: "Structural analyst and programmer",
    what: "Ran structural analysis on the hull in Python and built a dashboard to see the results live.",
    tools: [s.python, s.numpy, s.matplotlib],
    logo: canoe.src,
    share: 1,
    layout: "flip",
  },
  {
    period: "Sep 2022–Jun 2025",
    name: "FRC Team 8884",
    role: "Lead programmer",
    what: "Led a small team through a new robot every year. Wrote its vision, path planning and auto scoring.",
    tools: [s.java, s.wpilib, s.gradle],
    logo: frc.src,
    share: 0.96,
    layout: "side",
    fin: true,
  },
];

export interface Album {
  zh: string;
  name: string;
  photo: ImageMetadata;
}

export const ALBUMS: Album[] = [
  { zh: "云南", name: "Yunnan", photo: yunnan },
  { zh: "北京", name: "Beijing", photo: beijing },
  { zh: "青岛", name: "Qingdao", photo: qingdao },
  { zh: "杭州", name: "Hangzhou", photo: hangzhou },
  { zh: "南京", name: "Nanjing", photo: nanjing },
];

/** the lead album's exposure */
export const EXIF = ["96 mm", "f/6.3", "1/250 s", "ISO 360"];

export const TANK = [
  { name: "Butterflyfish", photo: butterflyfish },
  { name: "Mushroom coral", photo: mushroomCoral },
  { name: "Zoanthid coral", photo: zoanthidCoral },
];

export interface Place {
  zh: string;
  name: string;
  photo: string;
  rows: [string, string][];
}

const place = (
  zh: string,
  name: string,
  photo: ImageMetadata,
  mm: number,
  f: number,
  shutter: string,
  iso: number,
): Place => ({
  zh,
  name,
  photo: photo.src,
  rows: [
    ["Focal length", `${mm} mm`],
    ["Aperture", `f/${f}`],
    ["Shutter", `${shutter} s`],
    ["ISO", `${iso}`],
  ],
});

/** the albums the slab turns through, in order */
export const PLACES: Place[] = [
  place("上海", "Shanghai", shanghai, 45, 4, "1/30", 3200),
  place("北京", "Beijing", beijing, 86, 4, "1/1000", 100),
  place("广州", "Guangzhou", guangzhou, 135, 8, "1/6", 3200),
  place("杭州", "Hangzhou", hangzhou, 120, 8, "1/320", 1600),
  place("云南", "Yunnan", yunnan2, 95, 20, "1/80", 640),
  place("香港", "Hong Kong", hongKong, 95, 6.3, "1/60", 11400),
  place("青岛", "Qingdao", qingdao, 85, 8, "1/250", 100),
  place("温哥华", "Vancouver", vancouver, 120, 8, "1/125", 100),
  place("湖州", "Huzhou", huzhou, 65, 6, "1/40", 2000),
];
