import React, { useMemo, useState, useEffect } from 'react';
import { marked } from 'marked';
import {
  X,
  ImagePlus,
  Trash2,
  Eye,
  Edit3,
  MapPin,
  Sparkles,
  Save,
} from 'lucide-react';

interface NoteModalProps {
  kind: 'poi' | 'sticky';
  title: string;
  subtitle: string;
  noteMd: string;
  images: string[];
  imageUrls: string[];
  accentColor?: string;
  onSave: (title: string, noteMd: string) => Promise<void>;
  onAttachImages: () => Promise<void>;
  onRemoveImage: (filename: string) => Promise<void>;
  onDelete: () => Promise<void>;
  onClose: () => void;
}

export const NoteModal: React.FC<NoteModalProps> = ({
  kind,
  title: initialTitle,
  subtitle,
  noteMd: initialMd,
  images,
  imageUrls,
  onSave,
  onAttachImages,
  onRemoveImage,
  onDelete,
  onClose,
}) => {
  const [title, setTitle] = useState(initialTitle);
  const [noteMd, setNoteMd] = useState(initialMd);
  const [mode, setMode] = useState<'preview' | 'edit'>(
    initialMd.trim() ? 'preview' : 'edit',
  );
  const [saving, setSaving] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  useEffect(() => {
    setTitle(initialTitle);
    setNoteMd(initialMd);
  }, [initialTitle, initialMd]);

  const renderedHtml = useMemo(() => {
    if (!noteMd.trim()) {
      return '<p class="text-zinc-500 italic">Empty</p>';
    }
    return marked.parse(noteMd, { async: false }) as string;
  }, [noteMd]);

  const dirty = title !== initialTitle || noteMd !== initialMd;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(title.trim() || 'Untitled', noteMd);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[85vh] bg-zinc-900 border border-zinc-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center gap-3">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              kind === 'sticky'
                ? 'bg-sky-400/20 text-sky-300 border border-sky-400/40'
                : 'bg-emerald-400/15 text-emerald-300 border border-emerald-400/30'
            }`}
          >
            {kind === 'sticky' ? (
              <Sparkles className="w-4 h-4" />
            ) : (
              <MapPin className="w-4 h-4" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-transparent text-base font-semibold text-white focus:outline-none border-b border-transparent focus:border-sky-500 pb-0.5"
              placeholder={kind === 'sticky' ? 'Sticky note title…' : 'POI title…'}
            />
            <div className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">
              {subtitle}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex bg-zinc-950 p-0.5 rounded-lg border border-zinc-800">
              <button
                type="button"
                onClick={() => setMode('preview')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  mode === 'preview'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Read
              </button>
              <button
                type="button"
                onClick={() => setMode('edit')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  mode === 'edit'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit MD
              </button>
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={!dirty || saving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-zinc-950 font-semibold text-xs cursor-pointer transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              Save
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Reference Images */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Reference Images ({images.length})
              </span>
              <button
                type="button"
                onClick={onAttachImages}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium cursor-pointer transition-colors"
              >
                <ImagePlus className="w-3.5 h-3.5 text-sky-400" />
                Attach Image
              </button>
            </div>

            {images.length === 0 ? (
              <div className="border border-dashed border-zinc-800 rounded-xl p-4 text-center text-xs text-zinc-500">
                No images
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {images.map((fname, idx) => (
                  <div
                    key={fname}
                    className="group relative rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950 aspect-video"
                  >
                    <img
                      src={imageUrls[idx]}
                      alt={fname}
                      onClick={() => setLightboxUrl(imageUrls[idx])}
                      className="w-full h-full object-cover cursor-zoom-in"
                    />
                    <button
                      type="button"
                      title="Remove image"
                      onClick={() => onRemoveImage(fname)}
                      className="absolute top-1.5 right-1.5 p-1 rounded-md bg-black/70 text-zinc-300 hover:text-rose-400 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <div className="absolute bottom-0 inset-x-0 px-2 py-1 bg-gradient-to-t from-black/80 to-transparent text-[10px] font-mono text-zinc-300 truncate">
                      {fname}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Markdown Note */}
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2">
              Markdown Specification (<code className="text-zinc-500">note.md</code>)
            </div>
            {mode === 'edit' ? (
              <textarea
                value={noteMd}
                onChange={(e) => setNoteMd(e.target.value)}
                rows={10}
                placeholder="# What goes here?&#10;&#10;Describe materials, mood, scale, interactions, or references for a coding agent…"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-sky-500 resize-y"
              />
            ) : (
              <div
                className="plannle-md bg-zinc-950/70 border border-zinc-800/80 rounded-xl p-4 min-h-[140px]"
                dangerouslySetInnerHTML={{ __html: renderedHtml }}
              />
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-zinc-800 bg-zinc-950/40 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              if (window.confirm(`Delete "${title}"?`)) {
                onDelete();
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/10 cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete {kind === 'sticky' ? 'Sticky Note' : 'POI'}
          </button>
        </div>
      </div>

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-60 bg-black/90 flex items-center justify-center p-8"
          onClick={() => setLightboxUrl(null)}
        >
          <img
            src={lightboxUrl}
            alt="Reference preview"
            className="max-w-full max-h-full rounded-xl shadow-2xl border border-zinc-800"
          />
        </div>
      )}
    </div>
  );
};
