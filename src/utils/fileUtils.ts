import { NoteAttachment, AttachmentCategory } from '../types';

export function getAttachmentCategory(file: File): AttachmentCategory {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();

  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (
    type.startsWith('audio/') ||
    name.endsWith('.mp3') ||
    name.endsWith('.wav') ||
    name.endsWith('.ogg') ||
    name.endsWith('.m4a') ||
    name.endsWith('.aac') ||
    name.endsWith('.flac')
  ) {
    return 'audio';
  }
  if (
    type.startsWith('text/') ||
    type.includes('json') ||
    type.includes('csv') ||
    name.endsWith('.txt') ||
    name.endsWith('.md') ||
    name.endsWith('.markdown') ||
    name.endsWith('.json') ||
    name.endsWith('.csv') ||
    name.endsWith('.log') ||
    name.endsWith('.xml') ||
    name.endsWith('.html') ||
    name.endsWith('.css') ||
    name.endsWith('.js') ||
    name.endsWith('.ts') ||
    name.endsWith('.py') ||
    name.endsWith('.sql')
  ) {
    return 'text';
  }
  if (type.includes('pdf') || name.endsWith('.pdf')) return 'pdf';
  if (
    type.includes('presentation') ||
    type.includes('powerpoint') ||
    name.endsWith('.ppt') ||
    name.endsWith('.pptx') ||
    name.endsWith('.key')
  ) {
    return 'ppt';
  }
  if (
    type.includes('word') ||
    type.includes('document') ||
    name.endsWith('.doc') ||
    name.endsWith('.docx') ||
    name.endsWith('.rtf') ||
    name.endsWith('.pages')
  ) {
    return 'doc';
  }

  return 'other';
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const num = parseFloat((bytes / Math.pow(k, i)).toFixed(1));
  return `${num} ${sizes[i]}`;
}

/**
 * Convert a base64 DataURL into a binary Blob
 */
export function dataUrlToBlob(dataUrl: string, fallbackMime = 'application/octet-stream'): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0]?.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : fallbackMime;

  const binaryString = atob(parts[1] || '');
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Open the file directly in a browser tab / viewer using a Blob Object URL.
 * This avoids triggering the browser's "Save File as..." download prompt.
 */
export function openAttachmentDirectly(attachment: NoteAttachment): boolean {
  try {
    const blob = dataUrlToBlob(attachment.dataUrl, attachment.mimeType);
    const blobUrl = URL.createObjectURL(blob);

    // Open in a new tab or window without download prompt
    const win = window.open(blobUrl, '_blank');
    if (win) {
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
      return true;
    }

    // Fallback if popup blocker intercepted window.open
    const link = document.createElement('a');
    link.href = blobUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    return true;
  } catch (err) {
    console.error('Failed to open attachment directly:', err);
    return false;
  }
}

/**
 * Extract plain text content from a text/code/markdown/json DataURL
 */
export function extractTextContent(dataUrl: string): string | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const base64 = parts[1];
    const binary = atob(base64);

    // Decode UTF-8 bytes properly
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const decoder = new TextDecoder('utf-8');
    return decoder.decode(bytes);
  } catch (err) {
    console.error('Failed to decode text from dataUrl:', err);
    return null;
  }
}

export async function processFileAttachment(file: File): Promise<NoteAttachment> {
  const MAX_BYTES = 12 * 1024 * 1024; // 12MB max for browser storage safety
  if (file.size > MAX_BYTES) {
    throw new Error(
      `File "${file.name}" is ${formatFileSize(file.size)}. Browser local storage limit is 12MB per file. Please choose a smaller file.`
    );
  }

  const category = getAttachmentCategory(file);

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const attachment: NoteAttachment = {
        id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
        name: file.name,
        type: category,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        dataUrl,
        createdAt: Date.now(),
      };
      resolve(attachment);
    };
    reader.onerror = () => {
      reject(new Error(`Failed to read file: ${file.name}`));
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Trigger local browser download for any attached file (export copy to local disk)
 */
export function downloadAttachment(attachment: NoteAttachment): void {
  try {
    const link = document.createElement('a');
    link.href = attachment.dataUrl;
    link.download = attachment.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch (err) {
    console.error('Failed to download attachment:', err);
  }
}

