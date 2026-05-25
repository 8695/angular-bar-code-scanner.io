/**
 * Reed-Solomon Error Correction Service
 * 
 * Reed-Solomon is a block error correction code that can correct multiple
 * random errors in the data. QR codes use Reed-Solomon for reliability.
 * 
 * Algorithm:
 * 1. Generate GF(256) field polynomials
 * 2. Divide received polynomial by error locator polynomial
 * 3. Calculate syndrome polynomial
 * 4. Find error locations using Chien search
 * 5. Calculate error magnitudes
 * 6. Correct the errors
 */

import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ReedSolomonDecoderService {
  private expTable: Uint8Array;
  private logTable: Uint8Array;

  constructor() {
    // Initialize Galois Field (GF(256)) lookup tables
    const exp = new Uint8Array(512);
    const log = new Uint8Array(256);

    let value = 1;

    // Build exponential and logarithm tables
    for (let i = 0; i < 256; i++) {
      exp[i] = value;
      exp[i + 256] = value; // For easier modular arithmetic

      if (value & 0x80) {
        value = (value << 1) ^ 0x11d; // XOR with primitive polynomial
      } else {
        value <<= 1;
      }

      value &= 0xff;
    }

    // Build logarithm table
    log[0] = 0;
    for (let i = 0; i < 255; i++) {
      log[exp[i]] = i;
    }

    this.expTable = exp;
    this.logTable = log;
  }

  /**
   * Decode data with error correction
   * Attempts to correct up to numErrorCorrectionCodewords errors
   */
  decode(
    data: Uint8Array,
    numErrorCorrectionCodewords: number
  ): { success: boolean; data: Uint8Array; errors: number } {
    const numDataCodewords = data.length - numErrorCorrectionCodewords;

    try {
      // Calculate syndrome
      const syndromeCoefficients = new Uint8Array(numErrorCorrectionCodewords);

      for (let i = 0; i < numErrorCorrectionCodewords; i++) {
        let value = 0;

        for (let j = 0; j < data.length; j++) {
          value ^= this.multiply(data[j], this.expTable[(i + 1) * (data.length - 1 - j) % 255]);
        }

        syndromeCoefficients[numErrorCorrectionCodewords - 1 - i] = value;
      }

      // Check if all syndrome coefficients are zero (no errors)
      if (syndromeCoefficients.every((x) => x === 0)) {
        return {
          success: true,
          data: data.slice(0, numDataCodewords),
          errors: 0,
        };
      }

      // Calculate error locator polynomial using Berlekamp-Massey algorithm
      const errorLocator = this.calculateErrorLocator(syndromeCoefficients);
      if (!errorLocator) {
        return { success: false, data: new Uint8Array(0), errors: -1 };
      }

      // Find error positions using Chien search
      const errorPositions = this.chienSearch(errorLocator, data.length);
      if (errorPositions.length === 0) {
        return { success: false, data: new Uint8Array(0), errors: -1 };
      }

      // Calculate error values
      const errorMagnitudes = this.calculateErrorMagnitudes(
        errorLocator,
        syndromeCoefficients,
        errorPositions
      );

      if (!errorMagnitudes) {
        return { success: false, data: new Uint8Array(0), errors: -1 };
      }

      // Correct errors in data
      const correctedData = new Uint8Array(data);

      for (let i = 0; i < errorPositions.length; i++) {
        correctedData[errorPositions[i]] ^= errorMagnitudes[i];
      }

      return {
        success: true,
        data: correctedData.slice(0, numDataCodewords),
        errors: errorPositions.length,
      };
    } catch (e) {
      return { success: false, data: new Uint8Array(0), errors: -1 };
    }
  }

  /**
   * Multiply two elements in GF(256)
   */
  private multiply(a: number, b: number): number {
    if (a === 0 || b === 0) return 0;

    return this.expTable[
      (this.logTable[a] + this.logTable[b]) % 255
    ];
  }

  /**
   * Calculate error locator polynomial using Berlekamp-Massey algorithm
   */
  private calculateErrorLocator(syndrome: Uint8Array): Uint8Array | null {
    const errorLocator = new Uint8Array(syndrome.length + 1);
    const oldLocator = new Uint8Array(syndrome.length + 1);

    errorLocator[0] = 1;
    oldLocator[0] = 1;

    let syndromePointer = 0;

    for (let i = 0; i < syndrome.length; i++) {
      let discrepancy = syndrome[syndromePointer];

      for (let j = 1; j < errorLocator.length && errorLocator[j] !== 0; j++) {
        discrepancy ^= this.multiply(errorLocator[j], syndrome[syndromePointer - j]);
      }

      if (discrepancy === 0) {
        syndromePointer++;
      } else {
        const oldLength = oldLocator.length;
        const locatorLength = errorLocator.length;

        if (locatorLength > oldLength) {
          for (let j = oldLength; j < locatorLength; j++) {
            oldLocator[j] = 0;
          }
        }

        const scale = this.multiply(discrepancy, this.inverse(oldLocator[0]));

        for (let j = 0; j < oldLocator.length; j++) {
          errorLocator[j] ^= this.multiply(scale, oldLocator[j]);
        }

        for (let j = 0; j < locatorLength; j++) {
          oldLocator[j] = errorLocator[j];
        }

        syndromePointer++;
      }
    }

    // Return trimmed locator
    for (let i = errorLocator.length - 1; i >= 0; i--) {
      if (errorLocator[i] !== 0) {
        return errorLocator.slice(0, i + 1);
      }
    }

    return null;
  }

  /**
   * Find error positions using Chien search
   */
  private chienSearch(errorLocator: Uint8Array, maxErrors: number): number[] {
    const errorPositions: number[] = [];

    for (let i = 1; i < maxErrors; i++) {
      let value = 1;

      for (let j = 0; j < errorLocator.length; j++) {
        value ^= this.multiply(errorLocator[j], this.expTable[(i * j) % 255]);
      }

      if (value === 0) {
        errorPositions.push(maxErrors - 1 - i);
      }
    }

    return errorPositions;
  }

  /**
   * Calculate error magnitudes using Forney algorithm
   */
  private calculateErrorMagnitudes(
    errorLocator: Uint8Array,
    syndrome: Uint8Array,
    errorPositions: number[]
  ): Uint8Array | null {
    const numerator = new Uint8Array(errorLocator.length);
    numerator[0] = 1;

    for (let i = 0; i < errorPositions.length; i++) {
      const xiInverse = this.expTable[255 - errorPositions[i]];

      let product = 1;
      for (let j = 0; j < errorLocator.length; j++) {
        product = this.multiply(product, 1 ^ this.multiply(xiInverse, this.expTable[j]));
      }

      if (product === 0) return null;

      const scale = this.multiply(xiInverse, this.inverse(product));

      const newNumerator = new Uint8Array(numerator.length);
      for (let j = 0; j < numerator.length; j++) {
        newNumerator[j] = numerator[j];
      }

      for (let j = 0; j < errorLocator.length; j++) {
        newNumerator[j] ^= this.multiply(scale, errorLocator[j]);
      }

      numerator.set(newNumerator);
    }

    // Calculate error magnitudes
    const errorMagnitudes = new Uint8Array(errorPositions.length);

    for (let i = 0; i < errorPositions.length; i++) {
      let numeratorValue = 0;

      for (let j = 0; j < numerator.length; j++) {
        numeratorValue ^= this.multiply(numerator[j], this.expTable[(errorPositions[i] * j) % 255]);
      }

      let denominator = 1;

      for (let j = 0; j < errorPositions.length; j++) {
        if (i !== j) {
          const xiXj = this.expTable[
            (errorPositions[i] + (255 - errorPositions[j])) % 255
          ];
          denominator = this.multiply(denominator, xiXj ^ 1);
        }
      }

      errorMagnitudes[i] = this.multiply(numeratorValue, this.inverse(denominator));
    }

    return errorMagnitudes;
  }

  /**
   * Calculate multiplicative inverse in GF(256)
   */
  private inverse(value: number): number {
    if (value === 0) return 0;
    return this.expTable[255 - this.logTable[value]];
  }

  /**
   * Generate error correction code polynomial
   * Used during encoding (not needed for decoding, but included for completeness)
   */
  generateErrorCorrectionPolynomial(numErrorCorrectionCodewords: number): Uint8Array {
    const polynomial = new Uint8Array(numErrorCorrectionCodewords + 1);
    polynomial[0] = 1;

    for (let i = 0; i < numErrorCorrectionCodewords; i++) {
      const newPolynomial = new Uint8Array(polynomial.length);

      for (let j = 0; j <= i; j++) {
        newPolynomial[j] ^= this.multiply(polynomial[j], this.expTable[i + 1]);

        if (j > 0) {
          newPolynomial[j] ^= polynomial[j - 1];
        }
      }

      polynomial.set(newPolynomial);
    }

    return polynomial;
  }
}
