/**
 * Camera Utilities
 * Handles camera access, stream management, and device-specific configurations
 */

export interface CameraConstraints {
  width?: number | { min: number; ideal: number; max: number };
  height?: number | { min: number; ideal: number; max: number };
  facingMode?: string;
}

export class CameraUtils {
  /**
   * Request camera access with fallback strategy
   * For mobile devices, prefers rear camera
   * For desktop, uses default camera
   */
  static async requestCameraAccess(options: {
    preferRearCamera: boolean;
    width?: number;
    height?: number;
  }): Promise<MediaStream> {
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    );

    const constraints: MediaStreamConstraints = {
      video: {
        width: options.width ? { ideal: options.width } : { ideal: 640 },
        height: options.height ? { ideal: options.height } : { ideal: 480 },
        facingMode: isMobile && options.preferRearCamera ? 'environment' : 'user',
      },
      audio: false,
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      return stream;
    } catch (error) {
      console.error('Camera access denied or unavailable:', error);
      throw new Error('Unable to access camera. Please check permissions.');
    }
  }

  /**
   * Stop all tracks in a media stream
   */
  static stopStream(stream: MediaStream): void {
    stream.getTracks().forEach((track) => track.stop());
  }

  /**
   * Get video track from stream and set to available video element
   */
  static async attachStreamToVideo(
    stream: MediaStream,
    videoElement: HTMLVideoElement
  ): Promise<void> {
    videoElement.srcObject = stream;

    return new Promise((resolve, reject) => {
      videoElement.onloadedmetadata = () => {
        videoElement.play().catch(reject);
        resolve();
      };

      setTimeout(() => {
        reject(new Error('Video stream timeout'));
      }, 5000);
    });
  }

  /**
   * Check if browser supports required APIs
   */
  static isSupported(): boolean {
    return (
      !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) &&
      !!HTMLCanvasElement &&
      !!CanvasRenderingContext2D
    );
  }

  /**
   * Get optimal video dimensions based on device
   */
  static getOptimalDimensions(): { width: number; height: number } {
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    );

    if (isMobile) {
      return { width: 720, height: 1280 };
    }

    return { width: 1280, height: 720 };
  }
}
