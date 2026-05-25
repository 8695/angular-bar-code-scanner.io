/**
 * QR Decoder Service
 * Decodes QR matrix data into readable text
 * 
 * Process:
 * 1. Extract format and version information
 * 2. Separate data codewords from error correction codewords
 * 3. Correct errors using Reed-Solomon
 * 4. Parse data format and decode segments
 * 5. Convert to final string output
 */

import { Injectable } from '@angular/core';
import {
  QRCodeResult,
  ECLevel,
  QRFormat,
  QRMatrix,
  ALPHANUMERIC_CHARSET,
  ReaderState,
  DecodedSegment,
} from '../models/qr-types';
import { ReedSolomonDecoderService } from './reed-solomon-decoder.service';

@Injectable({ providedIn: 'root' })
export class QRDecoderService {
  // Error correction codeword counts for each version
  private readonly EC_CODEWORDS_PER_BLOCK: Record<ECLevel, number[]> = {
    [ECLevel.L]: [7, 10, 15, 20, 26, 36, 40, 48, 60, 72],
    [ECLevel.M]: [10, 16, 26, 36, 48, 64, 72, 88, 110, 130],
    [ECLevel.Q]: [13, 22, 36, 52, 72, 96, 108, 132, 160, 192],
    [ECLevel.H]: [17, 28, 44, 56, 80, 108, 130, 156, 192, 224],
  };

  // Total codewords for each version
  private readonly TOTAL_CODEWORDS: number[] = [
    26, 44, 70, 100, 150, 200, 241, 331, 426, 520,
  ];

  // Number of blocks for each version (group 1, group 2)
  private readonly BLOCK_INFO: Record<ECLevel, Array<{ g1: number; g2: number }>> = {
    [ECLevel.L]: [
      { g1: 1, g2: 0 }, { g1: 2, g2: 0 }, { g1: 2, g2: 0 }, { g1: 4, g2: 0 },
      { g1: 2, g2: 2 }, { g1: 4, g2: 1 }, { g1: 4, g2: 2 }, { g1: 4, g2: 2 },
      { g1: 8, g2: 1 }, { g1: 8, g2: 1 },
    ],
    [ECLevel.M]: [
      { g1: 1, g2: 0 }, { g1: 2, g2: 0 }, { g1: 2, g2: 0 }, { g1: 1, g2: 1 },
      { g1: 2, g2: 2 }, { g1: 2, g2: 4 }, { g1: 4, g2: 1 }, { g1: 2, g2: 4 },
      { g1: 3, g2: 5 }, { g1: 4, g2: 4 },
    ],
    [ECLevel.Q]: [
      { g1: 1, g2: 0 }, { g1: 2, g2: 0 }, { g1: 4, g2: 0 }, { g1: 1, g2: 3 },
      { g1: 2, g2: 1 }, { g1: 1, g2: 5 }, { g1: 2, g2: 7 }, { g1: 4, g2: 1 },
      { g1: 4, g2: 4 }, { g1: 1, g2: 11 },
    ],
    [ECLevel.H]: [
      { g1: 1, g2: 0 }, { g1: 2, g2: 0 }, { g1: 2, g2: 2 }, { g1: 4, g2: 0 },
      { g1: 2, g2: 2 }, { g1: 4, g2: 2 }, { g1: 4, g2: 4 }, { g1: 2, g2: 2 },
      { g1: 4, g2: 1 }, { g1: 2, g2: 8 },
    ],
  };

  constructor(private reedSolomon: ReedSolomonDecoderService) {}

  /**
   * Decode QR matrix to readable text
   */
  decode(matrix: QRMatrix): QRCodeResult | null {
    try {
      // Extract format information
      const formatInfo = this.extractFormatInformation(matrix);
      if (!formatInfo) {
        return null;
      }

      const ecLevel = formatInfo.ecLevel;

      // Extract data from matrix
      const rawData = this.extractData(matrix);
      if (rawData.length === 0) {
        return null;
      }

      // Get error correction information
      const totalCodewords = this.TOTAL_CODEWORDS[matrix.version - 1];
      const ecCodewords = this.EC_CODEWORDS_PER_BLOCK[ecLevel][matrix.version - 1];

      // Correct errors
      const correctionResult = this.reedSolomon.decode(
        rawData,
        ecCodewords
      );

      if (!correctionResult.success) {
        console.warn('Failed to correct QR code errors');
        // Try to decode anyway with uncorrected data
      }

      // Parse data segments
      const decodedData = correctionResult.data;
      const segments = this.decodeSegments(decodedData);

      if (segments.length === 0) {
        return null;
      }

      // Convert segments to final string
      const finalData = this.segmentsToString(segments);

      return {
        data: finalData,
        timestamp: Date.now(),
        version: matrix.version,
        errorCorrectionLevel: ecLevel,
        rawBytes: decodedData,
        format: segments[0]?.format ?? QRFormat.BYTE,
      };
    } catch (error) {
      console.error('Decoding error:', error);
      return null;
    }
  }

  /**
   * Extract format information from QR code
   * Format info is stored in specific locations
   */
  private extractFormatInformation(matrix: QRMatrix): { ecLevel: ECLevel } | null {
    // Format information is in first 9 bits of row 8 and column 8
    // Bits 0-1: EC level (00=M, 01=L, 10=H, 11=Q)
    // Bits 2-4: Mask pattern
    // Bits 5-7: Format information repeated
    // Bits 8: Format information parity

    let formatBits = 0;

    // Read from top-left finder pattern area (row 8, columns 0-8)
    for (let i = 0; i < 9; i++) {
      if (matrix.data[8]?.[i]) {
        formatBits |= 1 << (8 - i);
      }
    }

    // Extract EC level from bits 3-4
    const ecLevelCode = (formatBits >> 3) & 0x3;

    // Map code to ECLevel
    const ecLevelMap: Record<number, ECLevel> = {
      0: ECLevel.M, // 01
      1: ECLevel.L, // 00
      2: ECLevel.H, // 10
      3: ECLevel.Q, // 11
    };

    const ecLevel = ecLevelMap[ecLevelCode] ?? ECLevel.M;

    return { ecLevel };
  }

  /**
   * Extract raw data from QR matrix
   * Reads data modules in specified order
   */
  private extractData(matrix: QRMatrix): Uint8Array {
    const size = matrix.size;
    const bits: boolean[] = [];

    // Read data from bottom-right, moving upward in 2-module-wide columns
    let right = size - 1;
    let direction = -1; // -1 = up, 1 = down

    while (right > 6) {
      if (right === 6) right--;

      for (let vert = 0; vert < size; vert++) {
        for (let c = 0; c < 2; c++) {
          const col = right - c;
          const row = direction === -1 ? size - 1 - vert : vert;

          if (!this.isFunctionPattern(matrix.version, col, row)) {
            bits.push(matrix.data[row]?.[col] ?? false);
          }
        }
      }

      right -= 2;
      direction *= -1;
    }

    // Convert bit array to byte array
    const bytes = new Uint8Array(Math.ceil(bits.length / 8));
    for (let i = 0; i < bits.length; i++) {
      if (bits[i]) {
        bytes[Math.floor(i / 8)] |= 0x80 >> (i % 8);
      }
    }

    return bytes;
  }

  /**
   * Check if position is part of function pattern
   */
  private isFunctionPattern(version: number, x: number, y: number): boolean {
    const size = 21 + (version - 1) * 4;

    // Finder patterns
    if ((x < 9 && y < 9) || (x >= size - 8 && y < 9) || (x < 9 && y >= size - 8)) {
      return true;
    }

    // Timing patterns
    if (x === 6 || y === 6) {
      return true;
    }

    // Separators and format info
    if ((x === 8 && y < 9) || (y === 8 && x < 9) || (x === 8 && y >= size - 8) ||
        (y === 8 && x >= size - 8)) {
      return true;
    }

    return false;
  }

  /**
   * Decode data segments
   * QR data can contain multiple segments with different encoding
   */
  private decodeSegments(data: Uint8Array): DecodedSegment[] {
    const reader: ReaderState = { position: 0, data };
    const segments: DecodedSegment[] = [];

    while (this.hasMoreData(reader)) {
      const modeIndicator = this.readBits(reader, 4);

      if (modeIndicator === 0) {
        // End of data
        break;
      }

      const format = this.getQRFormat(modeIndicator);
      const charCountIndicatorLength = this.getCharCountIndicatorLength(format, reader.data.length);
      const charCount = this.readBits(reader, charCountIndicatorLength);

      const segmentData = this.decodeSegmentData(reader, format, charCount);

      segments.push({
        format,
        data: segmentData,
      });
    }

    return segments;
  }

  /**
   * Check if more data is available to read
   */
  private hasMoreData(reader: ReaderState): boolean {
    return reader.position + 4 <= reader.data.length * 8;
  }

  /**
   * Read specified number of bits from data
   */
  private readBits(reader: ReaderState, numBits: number): number {
    let value = 0;

    for (let i = 0; i < numBits; i++) {
      const byteIndex = Math.floor(reader.position / 8);
      const bitIndex = 7 - (reader.position % 8);

      if (byteIndex < reader.data.length) {
        const bit = (reader.data[byteIndex] >> bitIndex) & 1;
        value = (value << 1) | bit;
      }

      reader.position++;
    }

    return value;
  }

  /**
   * Get QR format type from mode indicator
   */
  private getQRFormat(modeIndicator: number): QRFormat {
    const formatMap: Record<number, QRFormat> = {
      0x1: QRFormat.NUMERIC,
      0x2: QRFormat.ALPHANUMERIC,
      0x4: QRFormat.BYTE,
      0x8: QRFormat.KANJI,
    };

    return formatMap[modeIndicator] ?? QRFormat.BYTE;
  }

  /**
   * Get character count indicator length for format
   */
  private getCharCountIndicatorLength(format: QRFormat, dataSize: number): number {
    if (format === QRFormat.NUMERIC) return 10;
    if (format === QRFormat.ALPHANUMERIC) return 9;
    if (format === QRFormat.BYTE) return 8;
    if (format === QRFormat.KANJI) return 8;
    return 8;
  }

  /**
   * Decode segment data based on format
   */
  private decodeSegmentData(
    reader: ReaderState,
    format: QRFormat,
    charCount: number
  ): string {
    switch (format) {
      case QRFormat.NUMERIC:
        return this.decodeNumeric(reader, charCount);
      case QRFormat.ALPHANUMERIC:
        return this.decodeAlphanumeric(reader, charCount);
      case QRFormat.BYTE:
        return this.decodeByte(reader, charCount);
      case QRFormat.KANJI:
        return this.decodeKanji(reader, charCount);
      default:
        return '';
    }
  }

  /**
   * Decode numeric data (0-9)
   */
  private decodeNumeric(reader: ReaderState, charCount: number): string {
    let result = '';

    for (let i = 0; i < charCount; i++) {
      if (i % 3 === 0) {
        let remaining = charCount - i;
        if (remaining >= 3) {
          result += String(this.readBits(reader, 10)).padStart(3, '0');
          i += 2;
        } else if (remaining === 2) {
          result += String(this.readBits(reader, 7)).padStart(2, '0');
          i += 1;
        } else {
          result += String(this.readBits(reader, 4));
        }
      }
    }

    return result;
  }

  /**
   * Decode alphanumeric data (0-9, A-Z, space, $, %, *, +, -, ., /, :)
   */
  private decodeAlphanumeric(reader: ReaderState, charCount: number): string {
    let result = '';

    for (let i = 0; i < charCount; i += 2) {
      if (i + 1 < charCount) {
        const code = this.readBits(reader, 11);
        result += ALPHANUMERIC_CHARSET.charAt(Math.floor(code / 45));
        result += ALPHANUMERIC_CHARSET.charAt(code % 45);
      } else {
        const code = this.readBits(reader, 6);
        result += ALPHANUMERIC_CHARSET.charAt(code);
      }
    }

    return result;
  }

  /**
   * Decode byte data (any character)
   */
  private decodeByte(reader: ReaderState, charCount: number): string {
    const bytes = new Uint8Array(charCount);

    for (let i = 0; i < charCount; i++) {
      bytes[i] = this.readBits(reader, 8);
    }

    // Try UTF-8 decoding
    try {
      return new TextDecoder('utf-8').decode(bytes);
    } catch {
      // Fallback to Latin-1
      return String.fromCharCode(...bytes);
    }
  }

  /**
   * Decode Kanji data (Japanese characters)
   */
  private decodeKanji(reader: ReaderState, charCount: number): string {
    let result = '';

    for (let i = 0; i < charCount; i++) {
      const code = this.readBits(reader, 13);
      let byte1: number;
      let byte2: number;

      if (code < 0x0c00) {
        byte1 = 0x8140 + (code >> 6);
        byte2 = 0x9f + (code & 0x3f);
      } else {
        byte1 = 0xc140 + ((code - 0x0c00) >> 6);
        byte2 = 0x9f + ((code - 0x0c00) & 0x3f);
      }

      // Convert to character (simplified Shift-JIS)
      result += String.fromCharCode(byte1, byte2);
    }

    return result;
  }

  /**
   * Convert segments to final string
   */
  private segmentsToString(segments: DecodedSegment[]): string {
    return segments.map((seg) => seg.data).join('');
  }
}
