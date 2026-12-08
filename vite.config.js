import { defineConfig } from 'vite';

const ANALYTICS = `<script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "2fe2456252164f0987bad2848ad4d3d2"}'></script>`;

// Only the production build counts page views, so local runs send nothing.
export default defineConfig({
  plugins: [
    {
      name: 'cloudflare-web-analytics',
      apply: 'build',
      transformIndexHtml: (html) => html.replace('</body>', `  ${ANALYTICS}\n  </body>`),
    },
  ],
});
