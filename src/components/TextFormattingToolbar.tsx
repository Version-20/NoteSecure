import React from 'react';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  CheckSquare,
  Palette,
  Eye,
  Edit3,
  Columns,
} from 'lucide-react';
import { ActiveFormats } from '../utils/textFormatting';

export type ViewMode = 'edit' | 'split' | 'preview';
export type FontFamily = 'sans' | 'serif' | 'mono';
export type FontSize = 'sm' | 'base' | 'lg';

interface TextFormattingToolbarProps {
  onFormat: (format: string, extra?: { color?: string; highlightClass?: string; url?: string }) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  fontFamily: FontFamily;
  onFontFamilyChange: (font: FontFamily) => void;
  fontSize: FontSize;
  onFontSizeChange: (size: FontSize) => void;
  activeFormats?: ActiveFormats;
}

export const TEXT_COLOR_SWATCHES = [
  { name: 'Default', hex: 'default', bgClass: 'bg-stone-500 border border-stone-400/40', title: 'Reset text color' },
  { name: 'Red', hex: '#ef4444', bgClass: 'bg-red-500', title: 'Red text' },
  { name: 'Orange', hex: '#f97316', bgClass: 'bg-orange-500', title: 'Orange text' },
  { name: 'Yellow', hex: '#f59e0b', bgClass: 'bg-amber-400', title: 'Yellow text' },
  { name: 'Green', hex: '#10b981', bgClass: 'bg-emerald-500', title: 'Green text' },
  { name: 'Cyan', hex: '#06b6d4', bgClass: 'bg-cyan-400', title: 'Cyan text' },
  { name: 'Blue', hex: '#3b82f6', bgClass: 'bg-blue-500', title: 'Blue text' },
  { name: 'Purple', hex: '#8b5cf6', bgClass: 'bg-purple-500', title: 'Purple text' },
  { name: 'Pink', hex: '#ec4899', bgClass: 'bg-pink-500', title: 'Pink text' },
];

export const TextFormattingToolbar: React.FC<TextFormattingToolbarProps> = ({
  onFormat,
  viewMode,
  onViewModeChange,
  fontFamily,
  onFontFamilyChange,
  fontSize,
  onFontSizeChange,
  activeFormats,
}) => {
  return (
    <div
      id="text-formatting-toolbar"
      className="w-full border-b border-stone-800 bg-stone-950/95 px-3 py-2 flex flex-wrap items-center justify-between gap-y-2 gap-x-3 z-10"
    >
      {/* Primary Actions: Headings, Text Edit, Color, Checkbox */}
      <div className="flex flex-wrap items-center gap-2">
        {/* 1. Header Group */}
        <div className="flex items-center bg-stone-900/90 rounded-lg p-0.5 border border-stone-800">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onFormat('h1')}
            className={`px-2.5 py-1 rounded text-xs font-bold transition-colors ${
              activeFormats?.h1
                ? 'bg-amber-500 text-stone-950 font-bold shadow-xs'
                : 'text-stone-300 hover:text-stone-100 hover:bg-stone-800'
            }`}
            title="Heading 1"
          >
            H1
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onFormat('h2')}
            className={`px-2.5 py-1 rounded text-xs font-bold transition-colors ${
              activeFormats?.h2
                ? 'bg-amber-500 text-stone-950 font-bold shadow-xs'
                : 'text-stone-300 hover:text-stone-100 hover:bg-stone-800'
            }`}
            title="Heading 2"
          >
            H2
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onFormat('h3')}
            className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
              activeFormats?.h3
                ? 'bg-amber-500 text-stone-950 font-bold shadow-xs'
                : 'text-stone-300 hover:text-stone-100 hover:bg-stone-800'
            }`}
            title="Heading 3"
          >
            H3
          </button>
        </div>

        <div className="w-px h-4 bg-stone-800" />

        {/* 2. Text Edit Group: Bold, Italic, Underline, Strikethrough */}
        <div className="flex items-center bg-stone-900/90 rounded-lg p-0.5 border border-stone-800">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onFormat('bold')}
            className={`p-1.5 rounded transition-colors ${
              activeFormats?.bold
                ? 'bg-amber-500 text-stone-950 font-bold shadow-xs ring-1 ring-amber-400/50'
                : 'text-stone-300 hover:text-stone-100 hover:bg-stone-800'
            }`}
            title={activeFormats?.bold ? 'Exit bold / Un-bold (Ctrl+B)' : 'Bold (Ctrl+B)'}
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onFormat('italic')}
            className={`p-1.5 rounded transition-colors ${
              activeFormats?.italic
                ? 'bg-amber-500 text-stone-950 font-bold shadow-xs ring-1 ring-amber-400/50'
                : 'text-stone-300 hover:text-stone-100 hover:bg-stone-800'
            }`}
            title={activeFormats?.italic ? 'Exit italic / Un-italic (Ctrl+I)' : 'Italic (Ctrl+I)'}
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onFormat('underline')}
            className={`p-1.5 rounded transition-colors ${
              activeFormats?.underline
                ? 'bg-amber-500 text-stone-950 font-bold shadow-xs ring-1 ring-amber-400/50'
                : 'text-stone-300 hover:text-stone-100 hover:bg-stone-800'
            }`}
            title="Underline (Ctrl+U)"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onFormat('strikethrough')}
            className={`p-1.5 rounded transition-colors ${
              activeFormats?.strikethrough
                ? 'bg-amber-500 text-stone-950 font-bold shadow-xs ring-1 ring-amber-400/50'
                : 'text-stone-300 hover:text-stone-100 hover:bg-stone-800'
            }`}
            title="Strikethrough"
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="w-px h-4 bg-stone-800" />

        {/* 3. Colored Text Font Group */}
        <div className="flex items-center gap-1 bg-stone-900/90 rounded-lg px-2 py-1 border border-stone-800">
          <div className="flex items-center gap-1 text-xs text-stone-400 mr-1">
            <Palette className="w-3.5 h-3.5 text-stone-400" />
            <span className="text-[11px] font-medium hidden sm:inline">Color</span>
          </div>
          <div className="flex items-center gap-1.5">
            {TEXT_COLOR_SWATCHES.map((swatch) => {
              const isActive =
                swatch.hex === 'default'
                  ? !activeFormats?.color
                  : activeFormats?.color?.toLowerCase() === swatch.hex.toLowerCase();

              return (
                <button
                  key={swatch.name}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onFormat('color', { color: swatch.hex })}
                  className={`w-4 h-4 rounded-full ${swatch.bgClass} transition-all cursor-pointer ${
                    isActive
                      ? 'ring-2 ring-white scale-110 shadow-xs'
                      : 'opacity-70 hover:opacity-100 hover:scale-115'
                  }`}
                  title={swatch.title}
                />
              );
            })}
          </div>
        </div>

        <div className="w-px h-4 bg-stone-800" />

        {/* 4. Check Box Feature */}
        <div className="flex items-center bg-stone-900/90 rounded-lg p-0.5 border border-stone-800">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onFormat('checklist')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs transition-colors ${
              activeFormats?.checklist
                ? 'bg-amber-500 text-stone-950 font-bold shadow-xs'
                : 'text-stone-300 hover:text-amber-400 hover:bg-stone-800'
            }`}
            title="Interactive Checklist / Checkbox (- [ ])"
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span className="font-medium text-xs">Checkbox</span>
          </button>
        </div>
      </div>

      {/* Secondary Controls: Text Fonts, Size, and View Mode */}
      <div className="flex flex-wrap items-center gap-2">
        {/* 5. Text Fonts (Family) */}
        <div className="flex items-center bg-stone-900/90 rounded-lg p-0.5 border border-stone-800">
          {(['sans', 'serif', 'mono'] as FontFamily[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => onFontFamilyChange(f)}
              className={`px-2.5 py-1 rounded text-xs capitalize transition-colors ${
                fontFamily === f
                  ? 'bg-stone-800 text-amber-300 font-semibold shadow-xs'
                  : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/50'
              } ${f === 'serif' ? 'font-serif' : f === 'mono' ? 'font-mono' : 'font-sans'}`}
              title={`${f} font`}
            >
              {f === 'sans' ? 'Sans' : f === 'serif' ? 'Serif' : 'Mono'}
            </button>
          ))}
        </div>

        {/* Font Size */}
        <div className="flex items-center bg-stone-900/90 rounded-lg p-0.5 border border-stone-800">
          {[
            { label: 'Sm', val: 'sm' as FontSize },
            { label: 'Md', val: 'base' as FontSize },
            { label: 'Lg', val: 'lg' as FontSize },
          ].map((s) => (
            <button
              key={s.val}
              type="button"
              onClick={() => onFontSizeChange(s.val)}
              className={`px-2 py-1 rounded text-xs transition-colors ${
                fontSize === s.val
                  ? 'bg-stone-800 text-stone-100 font-semibold shadow-xs'
                  : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/50'
              }`}
              title={`${s.label} text size`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* View Mode: Edit / Split / Preview */}
        <div className="flex items-center bg-stone-900/90 rounded-lg p-0.5 border border-stone-800">
          <button
            type="button"
            onClick={() => onViewModeChange('edit')}
            className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 transition-colors ${
              viewMode === 'edit'
                ? 'bg-stone-800 text-stone-100 shadow-xs font-semibold'
                : 'text-stone-400 hover:text-stone-200'
            }`}
            title="Edit mode"
          >
            <Edit3 className="w-3 h-3" />
            <span>Edit</span>
          </button>

          <button
            type="button"
            onClick={() => onViewModeChange('split')}
            className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 transition-colors ${
              viewMode === 'split'
                ? 'bg-amber-500 text-stone-950 font-bold shadow-xs'
                : 'text-stone-400 hover:text-stone-200'
            }`}
            title="Split view (Side by side)"
          >
            <Columns className="w-3 h-3" />
            <span>Split</span>
          </button>

          <button
            type="button"
            onClick={() => onViewModeChange('preview')}
            className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 transition-colors ${
              viewMode === 'preview'
                ? 'bg-amber-500 text-stone-950 font-bold shadow-xs'
                : 'text-stone-400 hover:text-stone-200'
            }`}
            title="Preview rendered note"
          >
            <Eye className="w-3 h-3" />
            <span>Preview</span>
          </button>
        </div>
      </div>
    </div>
  );
};
