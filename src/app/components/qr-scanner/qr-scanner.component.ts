/**
 * QR Scanner Component
 * Production-ready standalone Angular component for QR code scanning
 * 
 * Features:
 * - Real-time camera feed processing
 * - Instant QR code detection
 * - Error handling and permission management
 * - Performance monitoring
 * - Debug overlay support
 * - Mobile and desktop support
 */

import {
  Component,
  OnInit,
  OnDestroy,
  AfterViewInit,
  ViewChild,
  ElementRef,
  Output,
  EventEmitter,
  Input,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { QRScannerService } from '../../services/qr-scanner.service';
import { QRCodeResult, ScannerConfig, PerformanceMetrics } from '../../models/qr-types';
import { DebugOverlay } from '../../utils/debug-overlay';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

@Component({
  selector: 'app-qr-scanner',
  standalone: true,
  templateUrl: './qr-scanner.component.html',
  styleUrls: ['./qr-scanner.component.scss'],
  imports: [CommonModule],
})
export class QRScannerComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('videoElement') videoElement!: ElementRef<HTMLVideoElement>;
  @ViewChild('canvasElement') canvasElement!: ElementRef<HTMLCanvasElement>;

  // Output events
  @Output() codeDetected = new EventEmitter<QRCodeResult>();
  @Output() permissionDenied = new EventEmitter<string>();
  @Output() error = new EventEmitter<string>();

  // Input configuration
  @Input() config: Partial<ScannerConfig> = {};
  @Input() debugMode: boolean = false;
  @Input() targetFPS: number = 30;

  // Component state
  isScanning: boolean = false;
  hasPermission: boolean | null = null;
  errorMessage: string | null = null;
  lastDetectionTime: number = 0;
  performanceMetrics: PerformanceMetrics | null = null;
  detectedCodes: QRCodeResult[] = [];

  private destroy$ = new Subject<void>();
  private debugOverlay: DebugOverlay | null = null;
  private detectionAnimationFrame: number | null = null;

  constructor(private qrScanner: QRScannerService) {}

  /**
   * Component initialization
   */
  ngOnInit(): void {
    // Subscribe to scanner state changes
    this.qrScanner.state$
      .pipe(takeUntil(this.destroy$))
      .subscribe((state) => {
        this.isScanning = state.isScanning;
        this.hasPermission = state.hasPermission;
        this.errorMessage = state.error;
        this.detectedCodes = state.detectedQRCodes;

        if (state.error && state.hasPermission === false) {
          this.permissionDenied.emit(state.error);
        }
      });
  }

  /**
   * After view initialization, setup scanner
   */
  ngAfterViewInit(): void {
    try {
      // Initialize scanner with canvas and video elements
      this.qrScanner.initialize(
        this.videoElement.nativeElement,
        this.canvasElement.nativeElement,
        {
          ...this.config,
          enableDebugOverlay: this.debugMode,
        }
      );

      // Setup debug overlay if enabled
      if (this.debugMode) {
        this.debugOverlay = new DebugOverlay(this.canvasElement.nativeElement);
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Initialization error';
      this.error.emit(errorMsg);
    }
  }

  /**
   * Start scanning for QR codes
   * Requests camera permissions on first call
   */
  async startScanning(): Promise<void> {
    try {
      // Check browser support
      if (!this.isBrowserSupported()) {
        throw new Error(
          'Your browser does not support the required APIs (WebRTC, Canvas)'
        );
      }

      await this.qrScanner.start();
      this.isScanning = true;

      // Start monitoring for detections
      this.monitorDetections();
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Failed to start scanner';
      this.errorMessage = errorMsg;
      this.error.emit(errorMsg);
    }
  }

  /**
   * Stop scanning
   */
  stopScanning(): void {
    this.qrScanner.stop();
    this.isScanning = false;

    if (this.detectionAnimationFrame !== null) {
      cancelAnimationFrame(this.detectionAnimationFrame);
      this.detectionAnimationFrame = null;
    }
  }

  /**
   * Monitor for QR code detections
   */
  private monitorDetections(): void {
    const checkDetections = () => {
      const state = this.qrScanner.getState();

      if (state.detectedQRCodes.length > this.detectedCodes.length) {
        const newCode = state.detectedQRCodes[state.detectedQRCodes.length - 1];
        this.codeDetected.emit(newCode);
        this.lastDetectionTime = Date.now();

        // Trigger success animation
        this.showSuccessAnimation();
      }

      // Update performance metrics if enabled
      if (this.config.enablePerformanceMonitoring) {
        this.performanceMetrics = this.qrScanner.getPerformanceMetrics();
        this.updateDebugOverlay();
      }

      if (this.isScanning) {
        this.detectionAnimationFrame = requestAnimationFrame(checkDetections);
      }
    };

    this.detectionAnimationFrame = requestAnimationFrame(checkDetections);
  }

  /**
   * Show success animation on detection
   */
  private showSuccessAnimation(): void {
    const videoElement = this.videoElement.nativeElement;
    const canvas = this.canvasElement.nativeElement;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      // Flash green overlay
      ctx.fillStyle = 'rgba(0, 255, 0, 0.3)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Draw success border
      ctx.strokeStyle = '#00FF00';
      ctx.lineWidth = 4;
      ctx.strokeRect(0, 0, canvas.width, canvas.height);
    }

    // Add visual feedback class
    videoElement.classList.add('scan-success');
    setTimeout(() => {
      videoElement.classList.remove('scan-success');
    }, 500);
  }

  /**
   * Update debug overlay with detection information
   */
  private updateDebugOverlay(): void {
    if (!this.debugOverlay || !this.canvasElement) return;

    const ctx = this.canvasElement.nativeElement.getContext('2d');
    if (!ctx) return;

    // Clear previous overlay
    this.debugOverlay.clear();

    // Draw grid
    this.debugOverlay.drawGridOverlay(50);

    // Draw performance metrics
    if (this.performanceMetrics) {
      this.debugOverlay.drawPerformanceMetrics(this.performanceMetrics);
    }

    // Draw last detection
    if (this.detectedCodes.length > 0) {
      const lastCode = this.detectedCodes[this.detectedCodes.length - 1];
      this.debugOverlay.drawQRResult(lastCode.data);
    }
  }

  /**
   * Clear all detections
   */
  clearDetections(): void {
    this.detectedCodes = [];
  }

  /**
   * Get last detected QR code
   */
  getLastDetection(): QRCodeResult | null {
    return this.detectedCodes.length > 0 ? this.detectedCodes[this.detectedCodes.length - 1] : null;
  }

  /**
   * Set target FPS for scanning
   */
  setFPS(fps: number): void {
    this.targetFPS = fps;
    this.qrScanner.setTargetFPS(fps);
  }

  /**
   * Toggle debug mode
   */
  toggleDebugMode(): void {
    this.debugMode = !this.debugMode;
    this.qrScanner.setDebugMode(this.debugMode);

    if (this.debugMode && this.canvasElement) {
      this.debugOverlay = new DebugOverlay(this.canvasElement.nativeElement);
    }
  }

  /**
   * Request camera permission explicitly
   */
  async requestPermission(): Promise<boolean> {
    try {
      await this.startScanning();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Check if browser is supported
   */
  private isBrowserSupported(): boolean {
    return (
      !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) &&
      !!HTMLCanvasElement &&
      !!CanvasRenderingContext2D
    );
  }

  /**
   * Format timestamp for display
   */
  formatTime(timestamp: number): string {
    const date = new Date(timestamp);
    return date.toLocaleTimeString();
  }

  /**
   * Get human-readable EC level label
   */
  getECLabel(level: number): string {
    const labels: Record<number, string> = {
      0: 'L (7%)',
      1: 'M (15%)',
      2: 'Q (25%)',
      3: 'H (30%)',
    };
    return labels[level] || 'Unknown';
  }

  /**
   * Copy text to clipboard
   */
  async copyToClipboard(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      // Optional: Show toast notification
      this.showToastNotification('Copied to clipboard');
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  }

  /**
   * Show toast notification
   */
  private showToastNotification(message: string): void {
    // Create a simple toast element
    const toast = document.createElement('div');
    toast.className = 'toast-notification';
    toast.textContent = message;
    toast.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      background: rgba(0, 255, 0, 0.9);
      color: #000;
      padding: 12px 20px;
      border-radius: 6px;
      font-weight: 500;
      z-index: 1000;
      animation: slideIn 0.3s ease-out;
    `;

    document.body.appendChild(toast);

    setTimeout(() => {
      toast.style.animation = 'slideOut 0.3s ease-out';
      setTimeout(() => toast.remove(), 300);
    }, 2000);
  }

  /**
   * Component cleanup
   */
  ngOnDestroy(): void {
    this.stopScanning();
    this.qrScanner.destroy();
    this.destroy$.next();
    this.destroy$.complete();
  }
}
