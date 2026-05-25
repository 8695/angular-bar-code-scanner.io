/**
 * Debug Overlay Utilities
 * Provides visual debugging information for QR detection and scanning
 */

import { Point, FinderPattern, QRMatrix, PerformanceMetrics } from '../models/qr-types';

export class DebugOverlay {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  /**
   * Clear the canvas
   */
  clear(): void {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /**
   * Draw finder patterns on canvas
   */
  drawFinderPatterns(patterns: FinderPattern[]): void {
    this.ctx.strokeStyle = '#00FF00';
    this.ctx.lineWidth = 2;
    this.ctx.font = '12px Arial';
    this.ctx.fillStyle = '#00FF00';

    patterns.forEach((pattern, index) => {
      const radius = pattern.size / 2;

      // Draw circle around finder pattern
      this.ctx.beginPath();
      this.ctx.arc(pattern.center.x, pattern.center.y, radius, 0, Math.PI * 2);
      this.ctx.stroke();

      // Draw center point
      this.ctx.fillRect(pattern.center.x - 2, pattern.center.y - 2, 4, 4);

      // Draw label
      this.ctx.fillText(
        `FP${index}: ${pattern.confidence.toFixed(2)}`,
        pattern.center.x + radius + 5,
        pattern.center.y - radius
      );
    });
  }

  /**
   * Draw QR code boundary
   */
  drawQRBoundary(topLeft: Point, topRight: Point, bottomRight: Point, bottomLeft: Point): void {
    this.ctx.strokeStyle = '#FF0000';
    this.ctx.lineWidth = 3;

    this.ctx.beginPath();
    this.ctx.moveTo(topLeft.x, topLeft.y);
    this.ctx.lineTo(topRight.x, topRight.y);
    this.ctx.lineTo(bottomRight.x, bottomRight.y);
    this.ctx.lineTo(bottomLeft.x, bottomLeft.y);
    this.ctx.closePath();
    this.ctx.stroke();
  }

  /**
   * Draw detected QR matrix
   */
  drawQRMatrix(matrix: QRMatrix, offsetX: number = 0, offsetY: number = 0): void {
    const scale = Math.min(
      (this.canvas.width - offsetX * 2) / matrix.size,
      (this.canvas.height - offsetY * 2) / matrix.size
    );

    this.ctx.fillStyle = '#000000';

    for (let y = 0; y < matrix.size; y++) {
      for (let x = 0; x < matrix.size; x++) {
        if (matrix.data[y]?.[x]) {
          this.ctx.fillRect(
            offsetX + x * scale,
            offsetY + y * scale,
            scale,
            scale
          );
        }
      }
    }

    // Draw grid
    this.ctx.strokeStyle = '#CCCCCC';
    this.ctx.lineWidth = 0.5;
    for (let i = 0; i <= matrix.size; i++) {
      // Horizontal lines
      this.ctx.beginPath();
      this.ctx.moveTo(offsetX, offsetY + i * scale);
      this.ctx.lineTo(offsetX + matrix.size * scale, offsetY + i * scale);
      this.ctx.stroke();

      // Vertical lines
      this.ctx.beginPath();
      this.ctx.moveTo(offsetX + i * scale, offsetY);
      this.ctx.lineTo(offsetX + i * scale, offsetY + matrix.size * scale);
      this.ctx.stroke();
    }
  }

  /**
   * Draw performance metrics
   */
  drawPerformanceMetrics(metrics: PerformanceMetrics): void {
    this.ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    this.ctx.fillRect(10, 10, 250, 140);

    this.ctx.fillStyle = '#00FF00';
    this.ctx.font = 'bold 14px Arial';
    this.ctx.fillText('Performance', 20, 30);

    this.ctx.font = '12px Arial';
    const metrics_display = [
      `FPS: ${metrics.fps.toFixed(1)}`,
      `Frame Time: ${metrics.frameTime.toFixed(2)}ms`,
      `CPU Load: ${metrics.cpuLoad.toFixed(1)}%`,
      `Detection: ${metrics.detectionTime.toFixed(2)}ms`,
      `Decoding: ${metrics.decodingTime.toFixed(2)}ms`,
      `Total: ${metrics.totalProcessingTime.toFixed(2)}ms`,
    ];

    metrics_display.forEach((text, index) => {
      this.ctx.fillText(text, 20, 50 + index * 15);
    });
  }

  /**
   * Draw text at position
   */
  drawText(text: string, x: number, y: number, color: string = '#FFFFFF'): void {
    this.ctx.fillStyle = color;
    this.ctx.font = '14px Arial';
    this.ctx.fillText(text, x, y);
  }

  /**
   * Draw detected QR code result
   */
  drawQRResult(data: string, x: number = 10, y: number = this.canvas.height - 30): void {
    // Background
    this.ctx.fillStyle = 'rgba(0, 128, 0, 0.7)';
    this.ctx.fillRect(x, y, 300, 25);

    // Text
    this.ctx.fillStyle = '#FFFFFF';
    this.ctx.font = 'bold 12px Arial';
    this.ctx.fillText(`✓ QR Detected: ${data.substring(0, 40)}...`, x + 10, y + 17);
  }

  /**
   * Draw scan line animation
   */
  drawScanLine(progress: number): void {
    this.ctx.strokeStyle = 'rgba(0, 255, 0, 0.5)';
    this.ctx.lineWidth = 2;

    const y = (this.canvas.height * progress) % this.canvas.height;

    this.ctx.beginPath();
    this.ctx.moveTo(0, y);
    this.ctx.lineTo(this.canvas.width, y);
    this.ctx.stroke();
  }

  /**
   * Draw grid overlay
   */
  drawGridOverlay(gridSize: number = 50): void {
    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    this.ctx.lineWidth = 1;

    for (let x = 0; x < this.canvas.width; x += gridSize) {
      this.ctx.beginPath();
      this.ctx.moveTo(x, 0);
      this.ctx.lineTo(x, this.canvas.height);
      this.ctx.stroke();
    }

    for (let y = 0; y < this.canvas.height; y += gridSize) {
      this.ctx.beginPath();
      this.ctx.moveTo(0, y);
      this.ctx.lineTo(this.canvas.width, y);
      this.ctx.stroke();
    }
  }

  /**
   * Draw region of interest (ROI) box
   */
  drawROI(roiBoundary: DOMRect): void {
    const margin = 20;
    const x = Math.max(0, roiBoundary.left - margin);
    const y = Math.max(0, roiBoundary.top - margin);
    const width = roiBoundary.width + margin * 2;
    const height = roiBoundary.height + margin * 2;

    this.ctx.strokeStyle = '#FFFF00';
    this.ctx.lineWidth = 2;
    this.ctx.setLineDash([5, 5]);
    this.ctx.strokeRect(x, y, width, height);
    this.ctx.setLineDash([]);
  }
}
