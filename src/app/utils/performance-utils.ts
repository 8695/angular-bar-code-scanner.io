/**
 * Performance Utilities
 * Handles FPS monitoring, frame throttling, and performance metrics
 */

export interface PerformanceMetrics {
  fps: number;
  frameTime: number;
  cpuLoad: number;
  detectionTime: number;
  decodingTime: number;
  totalProcessingTime: number;
}

export class PerformanceMonitor {
  private frameCount = 0;
  private lastTime = performance.now();
  private frameTimestamps: number[] = [];
  private metrics: PerformanceMetrics;

  constructor(private maxHistorySize = 60) {
    this.metrics = {
      fps: 0,
      frameTime: 0,
      cpuLoad: 0,
      detectionTime: 0,
      decodingTime: 0,
      totalProcessingTime: 0,
    };
  }

  /**
   * Mark start of frame processing
   */
  startFrame(): number {
    return performance.now();
  }

  /**
   * Mark end of frame processing and update metrics
   */
  endFrame(frameStartTime: number): void {
    const now = performance.now();
    this.frameCount++;

    // Track frame timestamp
    this.frameTimestamps.push(now);
    if (this.frameTimestamps.length > this.maxHistorySize) {
      this.frameTimestamps.shift();
    }

    // Calculate FPS
    if (this.frameTimestamps.length > 1) {
      const timeDiff = this.frameTimestamps[this.frameTimestamps.length - 1] -
        this.frameTimestamps[0];
      this.metrics.fps = Math.round(
        (this.frameTimestamps.length / timeDiff) * 1000
      );
    }

    // Calculate frame time
    this.metrics.frameTime = now - frameStartTime;
    this.metrics.cpuLoad = Math.min(
      100,
      (this.metrics.frameTime / (1000 / 60)) * 100 // Assuming 60 FPS as baseline
    );
  }

  /**
   * Record detection time
   */
  recordDetectionTime(duration: number): void {
    this.metrics.detectionTime = duration;
  }

  /**
   * Record decoding time
   */
  recordDecodingTime(duration: number): void {
    this.metrics.decodingTime = duration;
  }

  /**
   * Record total processing time
   */
  recordTotalProcessingTime(duration: number): void {
    this.metrics.totalProcessingTime = duration;
  }

  /**
   * Get current metrics
   */
  getMetrics(): PerformanceMetrics {
    return { ...this.metrics };
  }

  /**
   * Reset metrics
   */
  reset(): void {
    this.frameCount = 0;
    this.frameTimestamps = [];
    this.metrics = {
      fps: 0,
      frameTime: 0,
      cpuLoad: 0,
      detectionTime: 0,
      decodingTime: 0,
      totalProcessingTime: 0,
    };
  }
}

export class FrameThrottler {
  private lastFrameTime = 0;
  private frameInterval: number;

  constructor(targetFPS: number) {
    this.frameInterval = 1000 / targetFPS;
  }

  /**
   * Determine if frame should be processed based on target FPS
   */
  shouldProcessFrame(): boolean {
    const now = performance.now();
    if (now - this.lastFrameTime >= this.frameInterval) {
      this.lastFrameTime = now;
      return true;
    }
    return false;
  }

  /**
   * Get time until next frame should be processed
   */
  getTimeUntilNextFrame(): number {
    const now = performance.now();
    const elapsed = now - this.lastFrameTime;
    return Math.max(0, this.frameInterval - elapsed);
  }

  /**
   * Update target FPS
   */
  setTargetFPS(fps: number): void {
    this.frameInterval = 1000 / fps;
  }
}

/**
 * Utility to measure performance of code blocks
 */
export class Timer {
  private startTime: number = 0;

  start(): void {
    this.startTime = performance.now();
  }

  end(): number {
    return performance.now() - this.startTime;
  }

  /**
   * Measure execution of a function
   */
  static measure<T>(fn: () => T): { result: T; time: number } {
    const start = performance.now();
    const result = fn();
    const time = performance.now() - start;
    return { result, time };
  }

  /**
   * Measure async function execution
   */
  static async measureAsync<T>(fn: () => Promise<T>): Promise<{ result: T; time: number }> {
    const start = performance.now();
    const result = await fn();
    const time = performance.now() - start;
    return { result, time };
  }
}
