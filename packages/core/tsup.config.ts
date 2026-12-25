import { defineConfig } from 'tsup';

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/baseline.ts',
    'src/curriculum.ts',
    'src/femininity.ts',
    'src/harmonics.ts',
    'src/pitch.ts',
    'src/selectors.ts',
  ],
  format: ['esm'],
  dts: true,
  clean: true,
  splitting: true,
  tsconfig: 'tsconfig.build.json',
});
