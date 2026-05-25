/**
 * Finder Pattern Detector Service
 * Detects the three position markers (finder patterns) in QR codes
 * 
 * Finder Pattern Structure (7x7 modules):
 * █████████ 
 * █       █
 * █ █████ █
 * █ █   █ █
 * █ █████ █
 * █       █
 * █████████
 * 
 * The ratio of black:white:black modules should be 1:1:3:1:1 for each line
 */

import { Injectable } from '@angular/core';
import { FinderPattern, Point, BinaryImageData } from '../models/qr-types';

@Injectable({ providedIn: 'root' })
export class FinderPatternDetectorService {
  /**
   * Detect finder patterns in binary image
   * Returns three finder patterns typically found in QR codes
   */
  detectFinderPatterns(binaryImage: BinaryImageData): FinderPattern[] {
    const patterns = this.findAllFinderPatterns(binaryImage);
    return this.selectBestPatterns(patterns, 3);
  }

  /**
   * Find all candidate finder patterns
   * Scans image and detects potential position markers
   */
  private findAllFinderPatterns(binaryImage: BinaryImageData): FinderPattern[] {
    const patterns: FinderPattern[] = [];
    const w = binaryImage.width;
    const h = binaryImage.height;
    const data = binaryImage.data;

    // Scan for patterns
    for (let y = 6; y < h - 6; y++) {
      for (let x = 6; x < w - 6; x++) {
        // Quick check: center should be black, surrounding should be white
        if (data[y * w + x] === 0) continue;

        const pattern = this.detectFinderPatternAt(binaryImage, x, y);
        if (pattern && pattern.confidence > 0.8) {
          patterns.push(pattern);
        }
      }
    }

    // Remove duplicates/overlapping patterns
    return this.removeDuplicatePatterns(patterns);
  }

  /**
   * Detect finder pattern at specific coordinate
   * Checks if the 7x7 region matches finder pattern structure
   */
  private detectFinderPatternAt(
    binaryImage: BinaryImageData,
    centerX: number,
    centerY: number
  ): FinderPattern | null {
    const w = binaryImage.width;
    const data = binaryImage.data;

    // Check pattern in all directions (up to size variations)
    for (let size = 4; size <= 15; size++) {
      const pattern = this.checkPattern(binaryImage, centerX, centerY, size);
      if (pattern && pattern.confidence > 0.7) {
        return pattern;
      }
    }

    return null;
  }

  /**
   * Check if 7x7 pattern at position matches finder pattern structure
   * Pattern ratio should be 1:1:3:1:1 (black:white:black:white:black)
   */
  private checkPattern(
    binaryImage: BinaryImageData,
    centerX: number,
    centerY: number,
    moduleSize: number
  ): FinderPattern | null {
    const w = binaryImage.width;
    const h = binaryImage.height;
    const data = binaryImage.data;

    const patternSize = moduleSize * 7;
    const startX = centerX - Math.floor(patternSize / 2);
    const startY = centerY - Math.floor(patternSize / 2);

    // Boundary check
    if (
      startX < 0 ||
      startY < 0 ||
      startX + patternSize >= w ||
      startY + patternSize >= h
    ) {
      return null;
    }

    // Expected pattern (7x7 modules)
    // 1:1:3:1:1 ratio for both horizontal and vertical
    let matchCount = 0;
    let totalPixels = 0;

    // Check horizontal lines
    for (let line = 0; line < 7; line++) {
      const lineY = startY + line * moduleSize;
      const lineMatches = this.checkLine(binaryImage, startX, lineY, moduleSize, line);
      if (lineMatches > 0) {
        matchCount += lineMatches;
      }
      totalPixels += moduleSize * 7;
    }

    // Check vertical lines
    for (let line = 0; line < 7; line++) {
      const lineX = startX + line * moduleSize;
      const lineMatches = this.checkVerticalLine(binaryImage, lineX, startY, moduleSize, line);
      if (lineMatches > 0) {
        matchCount += lineMatches;
      }
      totalPixels += moduleSize * 7;
    }

    const confidence = matchCount / totalPixels;

    if (confidence > 0.7) {
      return {
        center: {
          x: centerX,
          y: centerY,
        },
        size: patternSize,
        confidence,
      };
    }

    return null;
  }

  /**
   * Check horizontal line for 1:1:3:1:1 ratio
   * Returns count of matching pixels
   */
  private checkLine(
    binaryImage: BinaryImageData,
    startX: number,
    y: number,
    moduleSize: number,
    lineIndex: number
  ): number {
    const w = binaryImage.width;
    const data = binaryImage.data;

    // Expected pattern per line:
    // Line 0: black (1 module)
    // Line 1: white (1 module)
    // Line 2: black (1 module)
    // Line 3: white (1 module)
    // Line 4: black (3 modules) <- center
    // Line 5: white (1 module)
    // Line 6: black (1 module)

    const expected = this.getExpectedLinePattern(lineIndex);
    let matches = 0;

    for (let i = 0; i < 7; i++) {
      const pixelX = startX + i * moduleSize;
      let pixelCount = 0;
      let expectedColor = expected[i];

      for (let px = 0; px < moduleSize && pixelX + px < w; px++) {
        const idx = y * w + pixelX + px;
        if (data[idx] === expectedColor) {
          pixelCount++;
        }
      }

      if (pixelCount >= moduleSize * 0.6) {
        matches++;
      }
    }

    return matches;
  }

  /**
   * Check vertical line for 1:1:3:1:1 ratio
   */
  private checkVerticalLine(
    binaryImage: BinaryImageData,
    x: number,
    startY: number,
    moduleSize: number,
    lineIndex: number
  ): number {
    const w = binaryImage.width;
    const h = binaryImage.height;
    const data = binaryImage.data;

    const expected = this.getExpectedLinePattern(lineIndex);
    let matches = 0;

    for (let i = 0; i < 7; i++) {
      const pixelY = startY + i * moduleSize;
      let pixelCount = 0;
      let expectedColor = expected[i];

      for (let py = 0; py < moduleSize && pixelY + py < h; py++) {
        const idx = (pixelY + py) * w + x;
        if (data[idx] === expectedColor) {
          pixelCount++;
        }
      }

      if (pixelCount >= moduleSize * 0.6) {
        matches++;
      }
    }

    return matches;
  }

  /**
   * Get expected color pattern for a line (1:1:3:1:1 ratio)
   * 0 = black, 1 = white
   */
  private getExpectedLinePattern(lineIndex: number): number[] {
    // Finder pattern ratio: 1:1:3:1:1 (black:white:black:white:black)
    const patterns: Record<number, number[]> = {
      0: [0, 0, 0, 0, 0, 0, 0], // Line 0: all black
      1: [1, 1, 1, 1, 1, 1, 1], // Line 1: all white
      2: [0, 0, 0, 0, 0, 0, 0], // Line 2: all black
      3: [1, 1, 1, 1, 1, 1, 1], // Line 3: all white
      4: [0, 0, 0, 0, 0, 0, 0], // Line 4: all black (3 modules in center)
      5: [1, 1, 1, 1, 1, 1, 1], // Line 5: all white
      6: [0, 0, 0, 0, 0, 0, 0], // Line 6: all black
    };

    return patterns[lineIndex] || [];
  }

  /**
   * Remove duplicate/overlapping patterns
   * Keeps patterns that are sufficiently far apart
   */
  private removeDuplicatePatterns(patterns: FinderPattern[], minDistance: number = 50): FinderPattern[] {
    if (patterns.length === 0) return [];

    // Sort by confidence descending
    patterns.sort((a, b) => b.confidence - a.confidence);

    const unique: FinderPattern[] = [];

    for (const pattern of patterns) {
      let isDuplicate = false;

      for (const existing of unique) {
        const dx = pattern.center.x - existing.center.x;
        const dy = pattern.center.y - existing.center.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance < minDistance) {
          isDuplicate = true;
          break;
        }
      }

      if (!isDuplicate) {
        unique.push(pattern);
      }
    }

    return unique;
  }

  /**
   * Validate finder patterns form valid QR code triangle
   * The three patterns should form an approximate right triangle
   */
  validateFinderPatternTriangle(patterns: FinderPattern[]): boolean {
    if (patterns.length !== 3) return false;

    const p0 = patterns[0];
    const p1 = patterns[1];
    const p2 = patterns[2];

    // Calculate distances
    const d01 = this.distance(p0.center, p1.center);
    const d12 = this.distance(p1.center, p2.center);
    const d20 = this.distance(p2.center, p0.center);

    // Distances should be relatively similar (allow 50% variation)
    const maxDist = Math.max(d01, d12, d20);
    const minDist = Math.min(d01, d12, d20);

    return maxDist / minDist < 1.5;
  }

  /**
   * Calculate Euclidean distance between two points
   */
  private distance(p1: Point, p2: Point): number {
    const dx = p1.x - p2.x;
    const dy = p1.y - p2.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /**
   * Select best N patterns from list
   */
  private selectBestPatterns(patterns: FinderPattern[], n: number): FinderPattern[] {
    return patterns.sort((a, b) => b.confidence - a.confidence).slice(0, n);
  }

  /**
   * Estimate QR module size from finder patterns
   */
  estimateModuleSize(patterns: FinderPattern[]): number {
    if (patterns.length === 0) return 1;

    // Module size is approximately 1/7 of finder pattern size
    const avgSize = patterns.reduce((sum, p) => sum + p.size, 0) / patterns.length;
    return Math.round(avgSize / 7);
  }
}
