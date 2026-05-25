/**
 * QR Scanner Service
 * Main orchestration service for QR code scanning
 * Coordinates all services: image processing, pattern detection, decoding, etc.
 */

import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import {
  QRCodeResult,
  ScannerConfig,
  ScannerState,
  ImageData,
} from '../models/qr-types';
import { ImageProcessorService } from './image-processor.service';
import { FinderPatternDetectorService } from './finder-pattern-detector.service';
import { QRMatrixExtractorService } from './qr-matrix-extractor.service';
import { QRDecoderService } from './qr-decoder.service';
import { PerformanceMonitor, FrameThrottler, Timer } from '../utils/performance-utils';

@Injectable({ providedIn: 'root' })
export class QRScannerService {
  private scanner: HTMLVideoElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private mediaStream: MediaStream | null = null;
  private rafId: number | null = null;
  private config: ScannerConfig = {
    targetFPS: 30,
    canvasWidth: 640,
    canvasHeight: 480,
    videoWidth: 640,
    videoHeight: 480,
    enableDebugOverlay: false,
    enablePerformanceMonitoring: true,
  };

  private stateSubject = new BehaviorSubject<ScannerState>({
    isScanning: false,
    hasPermission: null,
    error: null,
    lastScanTime: 0,
    frameCount: 0,
    detectedQRCodes: [],
  });

  private frameThrottler: FrameThrottler;
  private performanceMonitor: PerformanceMonitor;
  private lastDetectedCode: string = '';
  private detectionCooldown: number = 500; // ms
  private lastDetectionTime: number = 0;

  state$: Observable<ScannerState> = this.stateSubject.asObservable();

  constructor(
    private imageProcessor: ImageProcessorService,
    private finderPatternDetector: FinderPatternDetectorService,
    private qrMatrixExtractor: QRMatrixExtractorService,
    private qrDecoder: QRDecoderService
  ) {
    this.frameThrottler = new FrameThrottler(this.config.targetFPS);
    this.performanceMonitor = new PerformanceMonitor();
  }

  /**
   * Initialize scanner with configuration
   */
  initialize(videoElement: HTMLVideoElement, canvasElement: HTMLCanvasElement, config?: Partial<ScannerConfig>): void {
    this.scanner = videoElement;
    this.canvas = canvasElement;

    if (config) {
      this.config = { ...this.config, ...config };
    }

    // Setup canvas
    this.canvas.width = this.config.canvasWidth;
    this.canvas.height = this.config.canvasHeight;

    // Setup video element
    this.scanner.width = this.config.videoWidth;
    this.scanner.height = this.config.videoHeight;
  }

  /**
   * Start scanning for QR codes
   */
  async start(): Promise<void> {
    if (this.stateSubject.value.isScanning) {
      return;
    }

    try {
      // Request camera access
      const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
        navigator.userAgent
      );

      const constraints: MediaStreamConstraints = {
        video: {
          width: { ideal: this.config.videoWidth },
          height: { ideal: this.config.videoHeight },
          facingMode: isMobile ? 'environment' : 'user',
        },
        audio: false,
      };

      this.mediaStream = await navigator.mediaDevices.getUserMedia(constraints);

      // Attach stream to video element
      if (this.scanner) {
        this.scanner.srcObject = this.mediaStream;

        await new Promise<void>((resolve) => {
          if (this.scanner) {
            this.scanner.onloadedmetadata = () => {
              this.scanner!.play().catch(() => {});
              resolve();
            };

            setTimeout(resolve, 5000);
          }
        });
      }

      // Update state
      this.updateState({
        isScanning: true,
        hasPermission: true,
        error: null,
      });

      // Start scanning loop
      this.startScanningLoop();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      this.updateState({
        hasPermission: false,
        error: errorMessage,
      });

      throw error;
    }
  }

  /**
   * Stop scanning
   */
  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }

    this.updateState({
      isScanning: false,
    });
  }

  /**
   * Main scanning loop
   * Processes video frames and detects QR codes
   */
  private startScanningLoop(): void {
    if (!this.scanner || !this.canvas) return;

    const processFrame = () => {
      // Check FPS throttle
      if (!this.frameThrottler.shouldProcessFrame()) {
        this.rafId = requestAnimationFrame(processFrame);
        return;
      }

      const frameStartTime = this.performanceMonitor.startFrame();

      try {
        // Draw video to canvas
        const ctx = this.canvas!.getContext('2d');
        if (ctx) {
          ctx.drawImage(this.scanner!, 0, 0, this.canvas!.width, this.canvas!.height);

          // Process frame
          const result = this.processFrame(ctx);

          if (result) {
            this.handleDetection(result);
          }
        }
      } catch (error) {
        console.error('Frame processing error:', error);
      }

      // Update performance metrics
      this.performanceMonitor.endFrame(frameStartTime);

      // Continue loop
      this.rafId = requestAnimationFrame(processFrame);
    };

    this.rafId = requestAnimationFrame(processFrame);
  }

  /**
   * Process single video frame for QR detection
   */
  private processFrame(ctx: CanvasRenderingContext2D): QRCodeResult | null {
    const totalStartTime = Timer.measure(() => {
      // 1. Extract image data from canvas
      const imageData = this.imageProcessor.extractImageFromCanvas(this.canvas!, ctx);

      // 2. Convert to grayscale
      const detectionStart = performance.now();
      const grayscale = this.imageProcessor.convertToGrayscale(imageData);

      // 3. Apply preprocessing for better detection
      const blurred = this.imageProcessor.gaussianBlur(grayscale, 1.0);
      const normalized = this.imageProcessor.normalizeContrast(blurred, 31);

      // 4. Binary thresholding
      const binary = this.imageProcessor.binaryThreshold(normalized);

      // 5. Detect finder patterns
      const patterns = this.finderPatternDetector.detectFinderPatterns(binary);
      const detectionTime = performance.now() - detectionStart;
      this.performanceMonitor.recordDetectionTime(detectionTime);

      if (patterns.length < 3) {
        return null;
      }

      // 6. Validate pattern triangle
      if (!this.finderPatternDetector.validateFinderPatternTriangle(patterns)) {
        return null;
      }

      // 7. Extract QR matrix
      const decodingStart = performance.now();
      const matrix = this.qrMatrixExtractor.extractMatrix(binary, patterns);

      if (!matrix) {
        return null;
      }

      // 8. Decode QR code
      const result = this.qrDecoder.decode(matrix);
      const decodingTime = performance.now() - decodingStart;
      this.performanceMonitor.recordDecodingTime(decodingTime);

      return result;
    });

    if (totalStartTime.result) {
      this.performanceMonitor.recordTotalProcessingTime(totalStartTime.time);
      return totalStartTime.result;
    }

    return null;
  }

  /**
   * Handle successful QR code detection
   */
  private handleDetection(result: QRCodeResult): void {
    const now = Date.now();

    // Avoid duplicate detections within cooldown period
    if (result.data === this.lastDetectedCode && now - this.lastDetectionTime < this.detectionCooldown) {
      return;
    }

    this.lastDetectedCode = result.data;
    this.lastDetectionTime = now;

    // Update state with detection
    const currentState = this.stateSubject.value;
    this.updateState({
      lastScanTime: now,
      detectedQRCodes: [...currentState.detectedQRCodes, result].slice(-10), // Keep last 10
    });

    console.log('QR Code detected:', result.data);
  }

  /**
   * Update scanner state
   */
  private updateState(partial: Partial<ScannerState>): void {
    const current = this.stateSubject.value;
    this.stateSubject.next({
      ...current,
      ...partial,
      frameCount: current.frameCount + 1,
    });
  }

  /**
   * Get current state
   */
  getState(): ScannerState {
    return this.stateSubject.value;
  }

  /**
   * Get performance metrics
   */
  getPerformanceMetrics() {
    return this.performanceMonitor.getMetrics();
  }

  /**
   * Set FPS target
   */
  setTargetFPS(fps: number): void {
    this.config.targetFPS = fps;
    this.frameThrottler.setTargetFPS(fps);
  }

  /**
   * Enable/disable debug overlay
   */
  setDebugMode(enabled: boolean): void {
    this.config.enableDebugOverlay = enabled;
  }

  /**
   * Cleanup
   */
  destroy(): void {
    this.stop();
    this.stateSubject.complete();
  }
}
