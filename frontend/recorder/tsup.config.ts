import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: { recorder: 'src/index.ts' },
    format: ['esm', 'cjs'],
    outExtension({ format }) {
      return {
        js: format === 'esm' ? '.esm.js' : '.cjs.js',
      };
    },
    external: ['rrweb'],
    sourcemap: true,
    clean: true,
    target: 'es2022',
  },
  {
    entry: { index: 'src/index.ts' },
    format: ['esm'],
    dts: { only: true },
    external: ['rrweb'],
    clean: false,
  },
  {
    entry: { 'recorder.global': 'src/iife_entry.ts' },
    format: ['iife'],
    globalName: 'TraceRecorder',
    outExtension() {
      return { js: '.js' };
    },
    noExternal: [/.*/],
    platform: 'browser',
    sourcemap: true,
    clean: false,
    target: 'es2022',
  },
]);
