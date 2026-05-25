/**
 * QR Matrix Extractor Service
 * Extracts the QR data matrix from detected finder patterns
 * 
 * Process:
 * 1. Determine QR code version from finder pattern size
 * 2. Extract timing patterns
 * 3. Apply perspective correction if needed
 * 4. Build QR matrix (2D array of modules)
 * 5. Extract and arrange data
 */

import { Injectable } from '@angular/core';
import {
  FinderPattern,
  Point,
  QRMatrix,
  BinaryImageData,
  PerspectiveTransform,
} from '../models/qr-types';

@Injectable({ providedIn: 'root' })
export class QRMatrixExtractorService {
  // QR Version to module count mapping
  private readonly VERSION_MODULE_COUNT: Record<number, number> = {
    1: 21, 2: 25, 3: 29, 4: 33, 5: 37, 6: 41, 7: 45, 8: 49, 9: 53, 10: 57,
  };

  /**
   * Extract QR matrix from binary image using finder patterns
   */
  extractMatrix(
    binaryImage: BinaryImageData,
    patterns: FinderPattern[]
  ): QRMatrix | null {
    if (patterns.length < 3) {
      return null;
    }

    // Estimate QR version from pattern sizes
    const moduleSize = this.estimateModuleSize(patterns);
    const version = this.estimateQRVersion(patterns, binaryImage);

    if (version < 1 || version > 10) {
      return null;
    }

    const matrixSize = this.VERSION_MODULE_COUNT[version];

    // Extract matrix data
    const matrix = this.buildMatrix(binaryImage, patterns, moduleSize, matrixSize);

    if (!matrix) {
      return null;
    }

    return {
      data: matrix,
      size: matrixSize,
      version,
    };
  }

  /**
   * Estimate QR version based on finder pattern and image size
   */
  private estimateQRVersion(
    patterns: FinderPattern[],
    binaryImage: BinaryImageData
  ): number {
    // Use largest finder pattern size
    const maxSize = Math.max(...patterns.map((p) => p.size));
    const moduleSize = maxSize / 7; // Finder pattern is 7 modules

    // Estimate QR size
    const distanceBetweenPatterns = this.calculateAverageDistance(patterns);
    const estimatedMatrixSize = distanceBetweenPatterns / moduleSize;

    // Find closest version
    for (let v = 1; v <= 10; v++) {
      const expectedSize = this.VERSION_MODULE_COUNT[v];
      if (Math.abs(estimatedMatrixSize - expectedSize) < expectedSize * 0.2) {
        return v;
      }
    }

    return 1;
  }

  /**
   * Calculate average distance between finder patterns
   */
  private calculateAverageDistance(patterns: FinderPattern[]): number {
    let sumDistance = 0;
    let count = 0;

    for (let i = 0; i < patterns.length; i++) {
      for (let j = i + 1; j < patterns.length; j++) {
        const dx = patterns[i].center.x - patterns[j].center.x;
        const dy = patterns[i].center.y - patterns[j].center.y;
        sumDistance += Math.sqrt(dx * dx + dy * dy);
        count++;
      }
    }

    return sumDistance / count;
  }

  /**
   * Estimate module size from finder patterns
   */
  private estimateModuleSize(patterns: FinderPattern[]): number {
    const avgSize = patterns.reduce((sum, p) => sum + p.size, 0) / patterns.length;
    return avgSize / 7; // Finder pattern is 7x7 modules
  }

  /**
   * Build 2D matrix from binary image
   * Maps image pixels to QR modules
   */
  private buildMatrix(
    binaryImage: BinaryImageData,
    patterns: FinderPattern[],
    moduleSize: number,
    matrixSize: number
  ): boolean[][] | null {
    // Sort patterns to identify positions
    // Typically: top-left, top-right, bottom-left
    const sortedPatterns = this.sortPatterns(patterns);

    // Extract transformation parameters
    const topLeftPattern = sortedPatterns[0];
    const topRightPattern = sortedPatterns[1];
    const bottomLeftPattern = sortedPatterns[2];

    // Build matrix by sampling at module positions
    const matrix: boolean[][] = Array(matrixSize)
      .fill(null)
      .map(() => Array(matrixSize).fill(false));

    const w = binaryImage.width;
    const h = binaryImage.height;
    const data = binaryImage.data;

    // Calculate sampling grid
    for (let y = 0; y < matrixSize; y++) {
      for (let x = 0; x < matrixSize; x++) {
        const samplePoint = this.calculateSamplePoint(
          { x, y },
          topLeftPattern,
          topRightPattern,
          bottomLeftPattern,
          moduleSize,
          matrixSize
        );

        if (samplePoint.x >= 0 && samplePoint.x < w && samplePoint.y >= 0 && samplePoint.y < h) {
          const pixelX = Math.floor(samplePoint.x);
          const pixelY = Math.floor(samplePoint.y);
          const idx = pixelY * w + pixelX;

          if (idx >= 0 && idx < data.length) {
            matrix[y][x] = data[idx] === 0; // 0 = black (true in QR)
          }
        }
      }
    }

    return matrix;
  }

  /**
   * Calculate where to sample in image for given matrix position
   * Applies perspective transformation
   */
  private calculateSamplePoint(
    matrixPos: Point,
    topLeft: FinderPattern,
    topRight: FinderPattern,
    bottomLeft: FinderPattern,
    moduleSize: number,
    matrixSize: number
  ): Point {
    // Normalize matrix position to 0-1 range
    const u = matrixPos.x / matrixSize;
    const v = matrixPos.y / matrixSize;

    // Calculate offset from finder pattern centers
    const offsetX = (matrixSize / 2 - 3.5) * moduleSize; // Finder pattern is 7 modules
    const offsetY = (matrixSize / 2 - 3.5) * moduleSize;

    // Bilinear interpolation
    const x =
      topLeft.center.x +
      (topRight.center.x - topLeft.center.x) * u +
      (bottomLeft.center.x - topLeft.center.x) * v;

    const y =
      topLeft.center.y +
      (topRight.center.y - topLeft.center.y) * u +
      (bottomLeft.center.y - topLeft.center.y) * v;

    return { x, y };
  }

  /**
   * Sort patterns into standard positions
   * Returns [top-left, top-right, bottom-left]
   */
  private sortPatterns(patterns: FinderPattern[]): FinderPattern[] {
    if (patterns.length < 3) {
      return patterns;
    }

    // Find leftmost pattern (top-left)
    let topLeftIdx = 0;
    let minX = patterns[0].center.x;

    for (let i = 1; i < patterns.length; i++) {
      if (patterns[i].center.x < minX) {
        minX = patterns[i].center.x;
        topLeftIdx = i;
      }
    }

    const topLeft = patterns[topLeftIdx];

    // Remaining patterns
    const remaining = patterns.filter((_, i) => i !== topLeftIdx);

    // Find which is topRight and which is bottomLeft
    // TopRight has smaller Y, BottomLeft has larger Y
    const topRight = remaining[0].center.y < remaining[1].center.y ? remaining[0] : remaining[1];
    const bottomLeft = remaining[0].center.y < remaining[1].center.y ? remaining[1] : remaining[0];

    return [topLeft, topRight, bottomLeft];
  }

  /**
   * Extract data from QR matrix
   * QR data is arranged in specific patterns
   */
  extractDataFromMatrix(matrix: QRMatrix): boolean[] {
    const data: boolean[] = [];
    const { size } = matrix;

    // Skip format information and version information areas
    // Data starts from bottom-right and goes upward in 2-module-wide columns

    let right = size - 1;
    let direction = -1; // -1 = up, 1 = down

    while (right > 6) {
      // Column 6 is timing column, skip it
      if (right === 6) {
        right--;
      }

      for (let vert = 0; vert < size; vert++) {
        for (let c = 0; c < 2; c++) {
          const col = right - c;
          const row = direction === -1 ? size - 1 - vert : vert;

          // Skip function patterns
          if (!this.isFunctionPattern(matrix.version, col, row)) {
            data.push(matrix.data[row]?.[col] ?? false);
          }
        }
      }

      right -= 2;
      direction *= -1;
    }

    return data;
  }

  /**
   * Check if position is part of function pattern (not data area)
   */
  private isFunctionPattern(version: number, x: number, y: number): boolean {
    const size = this.VERSION_MODULE_COUNT[version];

    // Finder patterns (top-left, top-right, bottom-left)
    if ((x < 9 && y < 9) || (x >= size - 8 && y < 9) || (x < 9 && y >= size - 8)) {
      return true;
    }

    // Timing patterns (row 6, column 6)
    if (x === 6 || y === 6) {
      return true;
    }

    // Format information
    if ((x < 9 && y === 8) || (x === 8 && y < 9)) {
      return true;
    }

    // Version information (for version >= 7)
    if (version >= 7) {
      if ((x < 6 && y >= size - 11) || (x >= size - 11 && y < 6)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Get QR version information
   */
  getVersionInfo(version: number): { modules: number; dataCapacity: number } | null {
    if (!this.VERSION_MODULE_COUNT[version]) {
      return null;
    }

    return {
      modules: this.VERSION_MODULE_COUNT[version],
      dataCapacity: this.calculateDataCapacity(version),
    };
  }

  /**
   * Calculate data capacity for version
   */
  private calculateDataCapacity(version: number): number {
    // Simplified calculation (actual values depend on error correction level)
    const modules = this.VERSION_MODULE_COUNT[version];
    const totalModules = modules * modules;
    // Approximately 36% of modules are data (simplified)
    return Math.floor((totalModules * 0.36) / 8);
  }
}
