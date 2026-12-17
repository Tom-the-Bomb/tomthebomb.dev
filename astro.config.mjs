import { defineConfig, fontProviders } from "astro/config";

import icon from "astro-icon";
import sitemap from "@astrojs/sitemap";

import tailwindcss from "@tailwindcss/vite";

// https://astro.build/config
export default defineConfig({
  site: "https://tomthebomb.dev",
  integrations: [icon(), sitemap()],
  prefetch: {
    defaultStrategy: "viewport",
  },
  fonts: [
    {
      name: "Archivo",
      cssVariable: "--font-archivo",
      provider: fontProviders.google(),
      weights: ["300 900"],
      styles: ["normal"],
      subsets: ["latin"],
      fallbacks: ["system-ui", "sans-serif"],
    },
    {
      name: "Noto Serif SC",
      cssVariable: "--font-noto-serif-sc",
      provider: fontProviders.local(),
      fallbacks: ["Songti SC", "serif"],
      options: {
        // only the characters of the album names; a new album name needs its characters added
        variants: [
          {
            src: ["./src/assets/fonts/noto-serif-sc-600.woff2"],
            weight: 600,
            style: "normal",
          },
        ],
      },
    },
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
