import React, { useState, useEffect } from 'react';
import { NoteAttachment } from '../types';
import {
  formatFileSize,
  downloadAttachment,
  openAttachmentDirectly,
  extractTextContent,
} from '../utils/fileUtils';
import {
  X,
  Download,
  Trash2,
  FileText,
  Video as VideoIcon,
  Presentation,
  File as GenericFileIcon,
  ExternalLink,
  Music,
  FileCode,
  Copy,
  Check,
  Eye,
  Info,
} from 'lucide-react';
import { triggerHaptic } from '../utils/crypto';

interface AttachmentViewerModalProps {
  attachment: NoteAttachment | null;
  onClose: () => void;
  onDelete?: (id: string) => void;
  readOnly?: boolean;
}

export const AttachmentViewerModal: React.FC<AttachmentViewerModalProps> = ({
  attachment,
  onClose,
  onDelete,
  readOnly = false,
}) => {
  const [textContent, setTextContent] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState(false);

  useEffect(() => {
    if (!attachment) {
      setTextContent(null);
      return;
    }

    if (attachment.type === 'text') {
      const text = extractTextContent(attachment.dataUrl);
      setTextContent(text);
    } else {
      setTextContent(null);
    }
  }, [attachment]);

  if (!attachment) return null;

  const handleOpenDirectly = () => {
    triggerHaptic('light');
    openAttachmentDirectly(attachment);
  };

  const handleDownload = () => {
    triggerHaptic('light');
    downloadAttachment(attachment);
  };

  const handleDelete = () => {
    if (!onDelete) return;
    triggerHaptic('medium');
    onDelete(attachment.id);
    onClose();
  };

  const handleCopyText = async () => {
    if (!textContent) return;
    try {
      await navigator.clipboard.writeText(textContent);
      setCopiedText(true);
      triggerHaptic('success');
      setTimeout(() => setCopiedText(false), 2000);
    } catch (e) {
      console.error('Failed to copy text', e);
    }
  };

  const getCategoryIcon = () => {
    switch (attachment.type) {
      case 'video':
        return <VideoIcon className="w-6 h-6 text-purple-400" />;
      case 'audio':
        return <Music className="w-6 h-6 text-emerald-400" />;
      case 'text':
        return <FileCode className="w-6 h-6 text-cyan-400" />;
      case 'pdf':
        return <FileText className="w-6 h-6 text-rose-400" />;
      case 'ppt':
        return <Presentation className="w-6 h-6 text-orange-400" />;
      case 'doc':
        return <FileText className="w-6 h-6 text-blue-400" />;
      default:
        return <GenericFileIcon className="w-6 h-6 text-stone-400" />;
    }
  };

  return (
    <div
      id="attachment-viewer-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        id="attachment-viewer-card"
        className="relative w-full max-w-3xl bg-stone-900 border border-stone-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-stone-800 bg-stone-950/70">
          <div className="flex items-center gap-3 min-w-0 pr-2">
            <div className="p-2 rounded-xl bg-stone-800/80 shrink-0">
              {getCategoryIcon()}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-stone-100 truncate">
                {attachment.name}
              </h3>
              <p className="text-[11px] text-stone-400 flex items-center gap-2">
                <span>{formatFileSize(attachment.size)}</span>
                <span>•</span>
                <span className="uppercase font-medium text-amber-400">
                  {attachment.type}
                </span>
                <span>•</span>
                <span className="text-stone-500">Stored locally</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Direct Open Button (No Download) */}
            <button
              type="button"
              id="attachment-viewer-open-direct-btn"
              onClick={handleOpenDirectly}
              className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 hover:text-amber-200 transition-colors flex items-center gap-1 text-xs font-medium"
              title="Open file in app / browser viewer (does not download)"
            >
              <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Open Directly</span>
            </button>

            {/* Optional Download / Save Copy */}
            <button
              type="button"
              id="attachment-viewer-download-btn"
              onClick={handleDownload}
              className="p-2 rounded-lg bg-stone-800 hover:bg-stone-750 text-stone-300 hover:text-white transition-colors flex items-center gap-1 text-xs"
              title="Save an export copy to computer / device disk"
            >
              <Download className="w-4 h-4 text-stone-400" />
              <span className="hidden sm:inline text-[11px]">Save Copy</span>
            </button>

            {!readOnly && onDelete && (
              <button
                type="button"
                id="attachment-viewer-delete-btn"
                onClick={handleDelete}
                className="p-2 rounded-lg bg-stone-800 hover:bg-rose-950/50 text-stone-400 hover:text-rose-400 transition-colors"
                title="Remove attachment"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              id="attachment-viewer-close-btn"
              onClick={onClose}
              className="p-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content Viewer Body */}
        <div className="flex-1 overflow-auto bg-stone-950 flex flex-col items-center justify-center p-4 min-h-[340px]">
          {/* 1. Video Player */}
          {attachment.type === 'video' ? (
            <div className="w-full max-h-[65vh] flex items-center justify-center">
              <video
                src={attachment.dataUrl}
                controls
                playsInline
                autoPlay={false}
                className="max-w-full max-h-[65vh] rounded-lg border border-stone-800 bg-black"
              >
                Your browser does not support in-app video playback.
              </video>
            </div>
          ) : /* 2. Audio Player */
          attachment.type === 'audio' ? (
            <div className="w-full max-w-md p-6 rounded-2xl bg-stone-900 border border-stone-800 flex flex-col items-center text-center space-y-4 shadow-xl">
              <div className="w-16 h-16 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center">
                <Music className="w-8 h-8 text-emerald-400" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-stone-200 break-all">
                  {attachment.name}
                </h4>
                <p className="text-xs text-stone-400 mt-0.5">
                  {formatFileSize(attachment.size)} • Playing from local device
                </p>
              </div>
              <audio
                src={attachment.dataUrl}
                controls
                className="w-full mt-2 rounded-lg"
              />
            </div>
          ) : /* 3. PDF In-App Viewer */
          attachment.type === 'pdf' ? (
            <div className="w-full h-[65vh] flex flex-col rounded-lg border border-stone-800 overflow-hidden bg-white">
              <iframe
                src={attachment.dataUrl}
                title={attachment.name}
                className="w-full h-full border-none"
              />
            </div>
          ) : /* 4. In-App Text / Code Reader */
          attachment.type === 'text' && textContent !== null ? (
            <div className="w-full h-[65vh] flex flex-col rounded-xl border border-stone-800 bg-stone-900 overflow-hidden">
              {/* Document bar */}
              <div className="px-3 py-2 bg-stone-950 border-b border-stone-800 flex items-center justify-between text-xs text-stone-400">
                <div className="flex items-center gap-2">
                  <FileCode className="w-4 h-4 text-cyan-400" />
                  <span className="font-mono text-stone-300 truncate max-w-[200px]">
                    {attachment.name}
                  </span>
                  <span>•</span>
                  <span>{textContent.split('\n').length} lines</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyText}
                  className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white flex items-center gap-1.5 transition-colors text-[11px]"
                >
                  {copiedText ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Text</span>
                    </>
                  )}
                </button>
              </div>
              {/* Scrollable text area */}
              <pre className="flex-1 p-4 overflow-auto text-xs font-mono text-stone-200 whitespace-pre-wrap leading-relaxed select-text bg-stone-950/40">
                {textContent}
              </pre>
            </div>
          ) : /* 5. Image Viewer */
          attachment.type === 'image' ? (
            <div className="max-w-full max-h-[65vh] flex items-center justify-center">
              <img
                src={attachment.dataUrl}
                alt={attachment.name}
                className="max-w-full max-h-[65vh] object-contain rounded-lg border border-stone-800"
              />
            </div>
          ) : (
            /* 6. Document / Presentation (DOC, PPTX, XLS, Binary) */
            <div className="flex flex-col items-center text-center p-6 max-w-lg space-y-4">
              <div className="w-20 h-20 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-center shadow-xl">
                {getCategoryIcon()}
              </div>

              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/10 border border-amber-400/20 text-amber-400 text-[11px] font-medium mb-1.5">
                  <Eye className="w-3 h-3" />
                  <span>Offline Local Storage</span>
                </div>
                <h4 className="text-base font-semibold text-stone-200 break-all">
                  {attachment.name}
                </h4>
                <p className="text-xs text-stone-400 mt-1">
                  {formatFileSize(attachment.size)} • {attachment.mimeType}
                </p>
              </div>

              {/* Action Buttons: Open directly without downloading */}
              <div className="pt-2 flex flex-col sm:flex-row items-center gap-2.5 w-full justify-center">
                <button
                  type="button"
                  onClick={handleOpenDirectly}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Open in System / Browser Viewer</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownload}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-medium text-xs flex items-center justify-center gap-2 transition-all active:scale-95"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export File Copy</span>
                </button>
              </div>

              {/* Offline Sandbox explanation callout */}
              <div className="w-full mt-4 p-3 rounded-xl bg-stone-900/80 border border-stone-800/80 text-left text-[11px] text-stone-400 space-y-1.5">
                <div className="flex items-center gap-1.5 text-stone-300 font-medium">
                  <Info className="w-3.5 h-3.5 text-amber-400" />
                  <span>Why binary files open via your system viewer:</span>
                </div>
                <p className="leading-relaxed text-stone-400">
                  This file is already stored 100% on your device. Web browsers run in a strict security sandbox that prevents web pages from silently launching external desktop programs (.exe) directly on your machine.
                </p>
                <p className="leading-relaxed text-stone-400">
                  Clicking <strong className="text-amber-300">Open in System / Browser Viewer</strong> launches the file using your device's registered handler or browser tab with zero internet usage.
                </p>
                <p className="leading-relaxed text-stone-500 border-t border-stone-800 pt-1.5">
                  <strong className="text-stone-400">In native Android APK:</strong> Capacitor uses native Android <code className="text-amber-400/90 font-mono">ACTION_VIEW</code> intents to open files directly in Microsoft 365, PowerPoint, or WPS Office.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-stone-950 border-t border-stone-800 text-[11px] text-stone-500 flex items-center justify-between">
          <span>Attached {new Date(attachment.createdAt).toLocaleDateString()}</span>
          <span className="flex items-center gap-1 text-stone-400">
            <span>On-Device Storage</span>
          </span>
        </div>
      </div>
    </div>
  );
};
