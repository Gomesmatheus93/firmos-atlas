import { defineConfig } from 'tsup';
export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  noExternal: [/^@atlas\//],
  clean: true,
  sourcemap: true,
});
