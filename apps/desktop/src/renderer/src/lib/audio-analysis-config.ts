/** 离线分析帧长：约 85 ms @ 48 kHz，低频（60 Hz）也能把 H1/H2 的主瓣分开 */
export const ANALYSIS_FRAME_SIZE = 4096;
/** 帧移 20 ms：30 秒录音约 1500 帧，统计量足够、耗时也可接受 */
export const ANALYSIS_HOP_SEC = 0.02;
/** 实时帧与离线共用 4096 点，保证低音区的 YIN 置信度与监听口径一致 */
export const REALTIME_FRAME_SIZE = 4096;
export const MIN_F0_HZ = 60;
export const MAX_F0_HZ = 500;
export const MIN_PITCH_CONFIDENCE = 0.5;
export const MIN_VOICED_RMS = 0.003;
export const MAX_SPECTRUM_HZ = 8000;
export const BALANCE_SPLIT_HZ = 1000;
export const PEAK_MAGNITUDE_FLOOR = 1e-6;
export const MAX_PEAKS = 100;
export const HARMONIC_TOLERANCE = 0.2;
