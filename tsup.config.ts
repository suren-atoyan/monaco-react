import { defineConfig } from 'tsup';

export default defineConfig((opts) => ({
  clean: true,
  dts: true,
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  minify: !opts.watch,
  sourcemap: true,
  // the syntax floor of the published bundle; raise it deliberately, not by accident
  target: 'es2020',
  outDir: 'dist',
  // every export here is a client component or a client hook. A bundler drops a
  // directive written in the source files, so it is put back on the built entries;
  // without it the package cannot be imported from a React Server Component.
  banner: { js: "'use client';" },
}));
