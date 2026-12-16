declare module 'essentia.js/dist/essentia.js-core.es.js' {
  export interface EssentiaVector {
    size(): number;
    get(index: number): number;
    delete(): void;
  }

  export default class Essentia {
    constructor(wasm: unknown, isDebug?: boolean);
    arrayToVector(input: Float32Array): EssentiaVector;
    vectorToArray(input: EssentiaVector): Float32Array;
    Windowing(
      frame: EssentiaVector,
      normalized?: boolean,
      size?: number,
      type?: string,
      zeroPadding?: number,
      zeroPhase?: boolean,
    ): { frame: EssentiaVector };
    Spectrum(
      frame: EssentiaVector,
      size?: number,
    ): { spectrum: EssentiaVector };
    RMS(array: EssentiaVector): { rms: number };
    PitchYinFFT(
      spectrum: EssentiaVector,
      frameSize?: number,
      interpolate?: boolean,
      maxFrequency?: number,
      minFrequency?: number,
      sampleRate?: number,
      tolerance?: number,
    ): { pitch: number; pitchConfidence: number };
    SpectralPeaks(
      spectrum: EssentiaVector,
      magnitudeThreshold?: number,
      maxFrequency?: number,
      maxPeaks?: number,
      minFrequency?: number,
      orderBy?: string,
      sampleRate?: number,
    ): { frequencies: EssentiaVector; magnitudes: EssentiaVector };
    Centroid(spectrum: EssentiaVector): { centroid: number };
    RollOff(
      spectrum: EssentiaVector,
      cutoff?: number,
      sampleRate?: number,
    ): { rollOff: number };
    Flatness(spectrum: EssentiaVector): { flatness: number };
    delete(): void;
  }
}

declare module 'essentia.js/dist/essentia-wasm.es.js' {
  export const EssentiaWASM: unknown;
}
