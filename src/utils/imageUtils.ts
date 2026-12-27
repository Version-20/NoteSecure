import { NoteImage } from '../types';

/**
 * Client-side local image compression and data URL processing.
 * 100% on-device using HTML5 Canvas and FileReader.
 * Zero network requests, zero cloud dependencies.
 */

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export async function processImageFile(
  file: File | Blob,
  fileName?: string,
  maxWidth = 1400,
  maxHeight = 1400,
  quality = 0.82
): Promise<NoteImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onerror = () => {
      reject(new Error('Failed to read image file locally.'));
    };

    reader.onload = () => {
      const img = new Image();

      img.onerror = () => {
        reject(new Error('Failed to load image for client processing.'));
      };

      img.onload = () => {
        try {
          let { width, height } = img;

          // Calculate aspect ratio preserving dimensions
          if (width > maxWidth || height > maxHeight) {
            if (width / height > maxWidth / maxHeight) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            } else {
              width = Math.round((width * maxHeight) / height);
              height = maxHeight;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            throw new Error('Canvas 2D context unavailable.');
          }

          // Render image to canvas with smooth bicubic scaling
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);

          // Export as compressed JPEG data URL
          const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
          // Estimate byte size from base64 data URL
          const approxBytes = Math.round((compressedDataUrl.length * 3) / 4);

          const noteImage: NoteImage = {
            id: 'img-' + Date.now() + '-' + Math.random().toString(36).substring(2, 8),
            dataUrl: compressedDataUrl,
            name: fileName || (file instanceof File ? file.name : 'image.jpg'),
            size: approxBytes,
            createdAt: Date.now(),
          };

          resolve(noteImage);
        } catch (err) {
          reject(err);
        }
      };

      if (typeof reader.result === 'string') {
        img.src = reader.result;
      } else {
        reject(new Error('Unexpected file reader result type.'));
      }
    };

    reader.readAsDataURL(file);
  });
}
