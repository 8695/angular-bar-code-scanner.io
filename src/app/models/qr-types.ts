/**
 * QR Code Type Definitions and Enumerations
 * Defines all types, enums, and interfaces used throughout the QR scanner
 */

export interface QRCodeResult {
  data: string;
  timestamp: number;
  version: number;
  errorCorrectionLevel: ECLevel;
  rawBytes: Uint8Array;
  format: QRFormat;
}

export interface PerformanceMetrics {
  fps: number;
  frameTime: number;
  cpuLoad: number;
  detectionTime: number;
  decodingTime: number;
  totalProcessingTime: number;
}

export interface ImageData {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  colorSpace?: PredefinedColorSpace;
}
export interface GrayscaleImageData {
  data: Uint8Array;
  width: number;
  height: number;
}

export interface BinaryImageData {
  data: Uint8Array;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FinderPattern {
  center: Point;
  size: number;
  confidence: number;
}

export interface PerspectiveTransform {
  topLeft: Point;
  topRight: Point;
  bottomRight: Point;
  bottomLeft: Point;
}

export interface QRMatrix {
  data: boolean[][];
  size: number;
  version: number;
}

export interface ScannerConfig {
  targetFPS: number;
  canvasWidth: number;
  canvasHeight: number;
  videoWidth: number;
  videoHeight: number;
  enableDebugOverlay: boolean;
  enablePerformanceMonitoring: boolean;
}

export interface ScannerState {
  isScanning: boolean;
  hasPermission: boolean | null;
  error: string | null;
  lastScanTime: number;
  frameCount: number;
  detectedQRCodes: QRCodeResult[];
}

export enum ECLevel {
  L = 0,  // 7% error correction
  M = 1,  // 15% error correction
  Q = 2,  // 25% error correction
  H = 3,  // 30% error correction
}

export enum QRFormat {
  NUMERIC = 0x1,        // 0001
  ALPHANUMERIC = 0x2,   // 0010
  BYTE = 0x4,           // 0100
  KANJI = 0x8,          // 1000
  ECI = 0x7,            // 0111
  STRUCTURED = 0x3,     // 0011
  FNC1_FIRST = 0x5,     // 0101
  FNC1_SECOND = 0xd,    // 1101
}

export interface QRCapacity {
  numericCapacity: number;
  alphanumericCapacity: number;
  byteCapacity: number;
  kanjiCapacity: number;
}

export interface ReaderState {
  position: number;
  data: Uint8Array;
}

export interface DecodedSegment {
  format: QRFormat;
  data: string;
}

export const QR_VERSION_INFO: Record<number, QRCapacity> = {
  1: { numericCapacity: 41, alphanumericCapacity: 25, byteCapacity: 17, kanjiCapacity: 10 },
  2: { numericCapacity: 77, alphanumericCapacity: 47, byteCapacity: 34, kanjiCapacity: 20 },
  3: { numericCapacity: 127, alphanumericCapacity: 77, byteCapacity: 58, kanjiCapacity: 35 },
  4: { numericCapacity: 187, alphanumericCapacity: 114, byteCapacity: 86, kanjiCapacity: 50 },
  5: { numericCapacity: 255, alphanumericCapacity: 154, byteCapacity: 122, kanjiCapacity: 71 },
};

export const ALPHANUMERIC_CHARSET =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
