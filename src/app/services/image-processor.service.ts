/**
 * Image Processor Service
 * Handles image preprocessing: grayscale conversion, thresholding, normalization
 * These operations prepare the image for QR code detection
 */

import { Injectable } from '@angular/core';
import { GrayscaleImageData, BinaryImageData, ImageData, Point } from '../models/qr-types';

@Injectable({ providedIn: 'root' })
export class ImageProcessorService {
  /**
   * Extract image data from canvas
   * Converts canvas to ImageData format
   */
  extractImageFromCanvas(
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D
  ): ImageData {
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  }

  /**
   * Convert ImageData (RGBA) to Grayscale
   * Uses luminosity formula: Y = 0.299*R + 0.587*G + 0.114*B
   * This is the standard formula used in image processing for perceptual grayscale
   */
  convertToGrayscale(imageData: ImageData): GrayscaleImageData {
    const data = imageData.data;
    const grayscale = new Uint8Array(imageData.width * imageData.height);

    // Process each pixel
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];      // Red channel
      const g = data[i + 1];  // Green channel
      const b = data[i + 2];  // Blue channel

      // Apply luminosity formula for better contrast
      const gray = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      grayscale[i >> 2] = gray; // i >> 2 is equivalent to i / 4
    }

    return {
      data: grayscale,
      width: imageData.width,
      height: imageData.height,
    };
  }

  /**
   * Apply binary thresholding to grayscale image
   * Converts grayscale to pure black and white using Otsu's method
   * Otsu's method automatically finds optimal threshold value
   */
  binaryThreshold(grayscaleData: GrayscaleImageData): BinaryImageData {
    const threshold = this.calculateOtsuThreshold(grayscaleData.data);
    return this.thresholdWithValue(grayscaleData, threshold);
  }

  /**
   * Apply Otsu's Thresholding Method
   * Automatically finds optimal threshold by minimizing within-class variance
   * This is more robust than fixed threshold values
   */
  private calculateOtsuThreshold(data: Uint8Array): number {
    const histogram = new Uint32Array(256);

    // Build histogram
    for (let i = 0; i < data.length; i++) {
      histogram[data[i]]++;
    }

    const total = data.length;
    let sum = 0;

    for (let i = 0; i < 256; i++) {
      sum += i * histogram[i];
    }

    let sumB = 0;
    let wB = 0;
    let wF: number;
    let mB: number;
    let mF: number;
    let between: number;
    let maxBetween = 0;
    let threshold = 0;

    // Find optimal threshold
    for (let i = 0; i < 256; i++) {
      wB += histogram[i];
      if (wB === 0) continue;

      wF = total - wB;
      if (wF === 0) break;

      sumB += i * histogram[i];

      mB = sumB / wB;
      mF = (sum - sumB) / wF;

      // Between-class variance
      between = wB * wF * (mB - mF) * (mB - mF);

      if (between > maxBetween) {
        maxBetween = between;
        threshold = i;
      }
    }

    return threshold;
  }

  /**
   * Apply thresholding with specific threshold value
   * Converts each pixel: grayscale > threshold ? white : black
   */
  private thresholdWithValue(
    grayscaleData: GrayscaleImageData,
    threshold: number
  ): BinaryImageData {
    const binary = new Uint8Array(grayscaleData.data.length);

    for (let i = 0; i < grayscaleData.data.length; i++) {
      // Store 1 (white) or 0 (black) for each pixel
      binary[i] = grayscaleData.data[i] > threshold ? 1 : 0;
    }

    return {
      data: binary,
      width: grayscaleData.width,
      height: grayscaleData.height,
    };
  }

  /**
   * Apply morphological erosion to reduce noise
   * Erosion shrinks white regions, useful for removing small noise
   */
  erode(binaryData: BinaryImageData, kernelSize: number = 3): BinaryImageData {
    const result = new Uint8Array(binaryData.data);
    const w = binaryData.width;
    const h = binaryData.height;
    const radius = Math.floor(kernelSize / 2);

    for (let y = radius; y < h - radius; y++) {
      for (let x = radius; x < w - radius; x++) {
        let isWhite = true;

        // Check all neighbors
        for (let dy = -radius; dy <= radius && isWhite; dy++) {
          for (let dx = -radius; dx <= radius && isWhite; dx++) {
            const idx = (y + dy) * w + (x + dx);
            if (binaryData.data[idx] === 0) {
              isWhite = false;
            }
          }
        }

        result[y * w + x] = isWhite ? 1 : 0;
      }
    }

    return {
      data: result,
      width: w,
      height: h,
    };
  }

  /**
   * Apply morphological dilation to fill gaps
   * Dilation expands white regions, useful for filling small black holes
   */
  dilate(binaryData: BinaryImageData, kernelSize: number = 3): BinaryImageData {
    const result = new Uint8Array(binaryData.data);
    const w = binaryData.width;
    const h = binaryData.height;
    const radius = Math.floor(kernelSize / 2);

    for (let y = radius; y < h - radius; y++) {
      for (let x = radius; x < w - radius; x++) {
        let isBlack = true;

        // Check all neighbors
        for (let dy = -radius; dy <= radius && isBlack; dy++) {
          for (let dx = -radius; dx <= radius && isBlack; dx++) {
            const idx = (y + dy) * w + (x + dx);
            if (binaryData.data[idx] === 1) {
              isBlack = false;
            }
          }
        }

        result[y * w + x] = isBlack ? 0 : 1;
      }
    }

    return {
      data: result,
      width: w,
      height: h,
    };
  }

  /**
   * Apply Gaussian blur to reduce noise
   * Helps with detection in low-light conditions
   */
  gaussianBlur(grayscaleData: GrayscaleImageData, sigma: number = 1.0): GrayscaleImageData {
    const kernel = this.generateGaussianKernel(sigma);
    const result = new Uint8Array(grayscaleData.data.length);
    const w = grayscaleData.width;
    const h = grayscaleData.height;
    const radius = Math.floor(kernel.length / 2);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        let weight = 0;

        for (let ky = 0; ky < kernel.length; ky++) {
          const py = y - radius + ky;
          if (py < 0 || py >= h) continue;

          for (let kx = 0; kx < kernel[0].length; kx++) {
            const px = x - radius + kx;
            if (px < 0 || px >= w) continue;

            const pixelIdx = py * w + px;
            sum += grayscaleData.data[pixelIdx] * kernel[ky][kx];
            weight += kernel[ky][kx];
          }
        }

        result[y * w + x] = Math.round(sum / weight);
      }
    }

    return {
      data: result,
      width: w,
      height: h,
    };
  }

  /**
   * Generate Gaussian kernel for blur operation
   */
  private generateGaussianKernel(sigma: number, size: number = 5): number[][] {
    const kernel: number[][] = [];
    const radius = Math.floor(size / 2);
    let sum = 0;

    for (let y = -radius; y <= radius; y++) {
      const row: number[] = [];
      for (let x = -radius; x <= radius; x++) {
        const value = Math.exp(-(x * x + y * y) / (2 * sigma * sigma));
        row.push(value);
        sum += value;
      }
      kernel.push(row);
    }

    // Normalize
    for (let y = 0; y < kernel.length; y++) {
      for (let x = 0; x < kernel[y].length; x++) {
        kernel[y][x] /= sum;
      }
    }

    return kernel;
  }

  /**
   * Calculate image gradient using Sobel operator
   * Helps identify edges in the image
   */
  sobelEdgeDetection(grayscaleData: GrayscaleImageData): GrayscaleImageData {
    const result = new Uint8Array(grayscaleData.data.length);
    const w = grayscaleData.width;
    const h = grayscaleData.height;

    const sobelX = [[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]];
    const sobelY = [[-1, -2, -1], [0, 0, 0], [1, 2, 1]];

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        let gx = 0;
        let gy = 0;

        for (let ky = 0; ky < 3; ky++) {
          for (let kx = 0; kx < 3; kx++) {
            const idx = (y - 1 + ky) * w + (x - 1 + kx);
            const pixel = grayscaleData.data[idx];
            gx += pixel * sobelX[ky][kx];
            gy += pixel * sobelY[ky][kx];
          }
        }

        const magnitude = Math.sqrt(gx * gx + gy * gy);
        result[y * w + x] = Math.min(255, magnitude);
      }
    }

    return {
      data: result,
      width: w,
      height: h,
    };
  }

  /**
   * Extract region of interest (crop image)
   */
  cropImage(
    imageData: BinaryImageData | GrayscaleImageData,
    startX: number,
    startY: number,
    width: number,
    height: number
  ): BinaryImageData | GrayscaleImageData {
    const cropped = new Uint8Array(width * height);
    const sourceW = imageData.width;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const srcIdx = (startY + y) * sourceW + (startX + x);
        const dstIdx = y * width + x;
        if (srcIdx < imageData.data.length) {
          cropped[dstIdx] = imageData.data[srcIdx];
        }
      }
    }

    return {
      data: cropped,
      width,
      height,
    };
  }

  /**
   * Calculate image histogram
   */
  calculateHistogram(grayscaleData: GrayscaleImageData): Uint32Array {
    const histogram = new Uint32Array(256);

    for (let i = 0; i < grayscaleData.data.length; i++) {
      histogram[grayscaleData.data[i]]++;
    }

    return histogram;
  }

  /**
   * Calculate local contrast normalization
   * Improves detection in varying lighting conditions
   */
  normalizeContrast(grayscaleData: GrayscaleImageData, windowSize: number = 31): GrayscaleImageData {
    const result = new Uint8Array(grayscaleData.data.length);
    const w = grayscaleData.width;
    const h = grayscaleData.height;
    const radius = Math.floor(windowSize / 2);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const centerPixel = grayscaleData.data[idx];

        // Calculate mean and std in window
        let sum = 0;
        let sumSq = 0;
        let count = 0;

        for (let dy = -radius; dy <= radius; dy++) {
          const py = y + dy;
          if (py < 0 || py >= h) continue;

          for (let dx = -radius; dx <= radius; dx++) {
            const px = x + dx;
            if (px < 0 || px >= w) continue;

            const pixel = grayscaleData.data[py * w + px];
            sum += pixel;
            sumSq += pixel * pixel;
            count++;
          }
        }

        const mean = sum / count;
        const variance = sumSq / count - mean * mean;
        const stdDev = Math.sqrt(Math.max(0, variance));

        // Normalize
        const normalized = stdDev > 0
          ? ((centerPixel - mean) / stdDev) * 128 + 128
          : 128;

        result[idx] = Math.max(0, Math.min(255, Math.round(normalized)));
      }
    }

    return {
      data: result,
      width: w,
      height: h,
    };
  }
}
