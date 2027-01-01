import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Crop,
  Eye,
  Loader2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CropRect,
  DEFAULT_CROP,
  DEFAULT_SCANNER_OPTIONS,
  DocumentFilterMode,
  renderDocumentScan,
  ScannerOptions,
} from '../utils/documentScanner';

interface DocumentScannerModalProps {
  sourceDataUrl: string;
  initialMode?: DocumentFilterMode;
  onClose: () => void;
  onApply: (result: { dataUrl: string; mimeType: string; mode: DocumentFilterMode }, runScanNow: boolean) => void;
}

type HandleType = 'nw' | 'ne' | 'sw' | 'se' | 'move';

const FILTER_OPTIONS: Array<{ id: DocumentFilterMode; label: string; hint: string }> = [
  { id: 'magic', label: 'ম্যাজিক কালার', hint: 'সাদা কাগজ, স্পষ্ট লেখা' },
  { id: 'bw', label: 'ডকুমেন্ট B&W', hint: 'OCR ও প্রিন্টের সেরা' },
  { id: 'grayscale', label: 'স্পষ্ট সাদাকালো', hint: 'ছায়ামুক্ত পরিষ্কার' },
  { id: 'original', label: 'মূল ছবি', hint: 'আসল রঙ অপরিবর্তিত' },
];

export const DocumentScannerModal: React.FC<DocumentScannerModalProps> = ({
  sourceDataUrl,
  initialMode = 'magic',
  onClose,
  onApply,
}) => {
  const [tab, setTab] = useState<'enhance' | 'crop'>('crop');
  const [mode, setMode] = useState<DocumentFilterMode>(initialMode);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [brightness, setBrightness] = useState(DEFAULT_SCANNER_OPTIONS.brightness);
  const [contrast, setContrast] = useState(DEFAULT_SCANNER_OPTIONS.contrast);
  const [sharpness, setSharpness] = useState(DEFAULT_SCANNER_OPTIONS.sharpness);
  const [crop, setCrop] = useState<CropRect>({ ...DEFAULT_CROP });

  const [rotatedSourceUrl, setRotatedSourceUrl] = useState(sourceDataUrl);
  const [previewUrl, setPreviewUrl] = useState(sourceDataUrl);
  const [showOriginal, setShowOriginal] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [isApplying, setIsApplying] = useState(false);

  const imgContainerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    type: HandleType;
    startX: number;
    startY: number;
    startCrop: CropRect;
  } | null>(null);

  // Render rotated uncropped image for the Crop tab
  useEffect(() => {
    let cancelled = false;
    const buildRotated = async () => {
      if (rotation === 0) {
        if (!cancelled) setRotatedSourceUrl(sourceDataUrl);
        return;
      }
      try {
        const res = await renderDocumentScan(sourceDataUrl, {
          mode: 'original',
          rotation,
          brightness: 0,
          contrast: 0,
          sharpness: 0,
          crop: { ...DEFAULT_CROP },
          maxDim: 1100,
          quality: 0.85,
        });
        if (!cancelled) setRotatedSourceUrl(res.dataUrl);
      } catch {
        // ignore preview failure
      }
    };
    buildRotated();
    return () => {
      cancelled = true;
    };
  }, [sourceDataUrl, rotation]);

  // Render fast enhanced preview when on Enhance tab or options change
  useEffect(() => {
    if (tab !== 'enhance') return;
    let cancelled = false;
    setIsRendering(true);
    const timer = window.setTimeout(async () => {
      try {
        const opts: ScannerOptions = {
          mode,
          rotation,
          brightness,
          contrast,
          sharpness,
          crop,
          maxDim: 950,
          quality: 0.84,
        };
        const res = await renderDocumentScan(sourceDataUrl, opts);
        if (!cancelled) setPreviewUrl(res.dataUrl);
      } catch {
        // ignore preview failure
      } finally {
        if (!cancelled) setIsRendering(false);
      }
    }, 90);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [tab, sourceDataUrl, mode, rotation, brightness, contrast, sharpness, crop]);

  const handleRotate = (delta: 90 | -90) => {
    setRotation((prev) => {
      const next = (prev + delta + 360) % 360;
      return next as 0 | 90 | 180 | 270;
    });
    // Reset crop on rotation to avoid inverted bounds
    setCrop({ ...DEFAULT_CROP });
  };

  const handlePointerDown = (type: HandleType, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      type,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
    };
  };

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    const drag = dragRef.current;
    const container = imgContainerRef.current;
    if (!drag || !container) return;

    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;
    const sc = drag.startCrop;
    const minSize = 0.14;

    let nx = sc.x;
    let ny = sc.y;
    let nw = sc.w;
    let nh = sc.h;

    if (drag.type === 'move') {
      nx = Math.max(0, Math.min(1 - sc.w, sc.x + dx));
      ny = Math.max(0, Math.min(1 - sc.h, sc.y + dy));
    } else if (drag.type === 'nw') {
      const right = sc.x + sc.w;
      const bottom = sc.y + sc.h;
      nx = Math.max(0, Math.min(right - minSize, sc.x + dx));
      ny = Math.max(0, Math.min(bottom - minSize, sc.y + dy));
      nw = right - nx;
      nh = bottom - ny;
    } else if (drag.type === 'ne') {
      const bottom = sc.y + sc.h;
      ny = Math.max(0, Math.min(bottom - minSize, sc.y + dy));
      nw = Math.max(minSize, Math.min(1 - sc.x, sc.w + dx));
      nh = bottom - ny;
    } else if (drag.type === 'sw') {
      const right = sc.x + sc.w;
      nx = Math.max(0, Math.min(right - minSize, sc.x + dx));
      nw = right - nx;
      nh = Math.max(minSize, Math.min(1 - sc.y, sc.h + dy));
    } else if (drag.type === 'se') {
      nw = Math.max(minSize, Math.min(1 - sc.x, sc.w + dx));
      nh = Math.max(minSize, Math.min(1 - sc.y, sc.h + dy));
    }

    setCrop({ x: nx, y: ny, w: nw, h: nh });
  }, []);

  const handlePointerUp = useCallback(() => {
    dragRef.current = null;
  }, []);

  const handleApply = async (runScanNow: boolean) => {
    setIsApplying(true);
    try {
      const finalRes = await renderDocumentScan(sourceDataUrl, {
        mode,
        rotation,
        brightness,
        contrast,
        sharpness,
        crop,
        maxDim: 1800,
        quality: 0.9,
      });
      onApply({ dataUrl: finalRes.dataUrl, mimeType: finalRes.mimeType, mode }, runScanNow);
    } finally {
      setIsApplying(false);
    }
  };

  const resetAdjustments = () => {
    setBrightness(DEFAULT_SCANNER_OPTIONS.brightness);
    setContrast(DEFAULT_SCANNER_OPTIONS.contrast);
    setSharpness(DEFAULT_SCANNER_OPTIONS.sharpness);
    setMode('magic');
  };

  const isCropped = crop.x > 0.01 || crop.y > 0.01 || crop.w < 0.98 || crop.h < 0.98;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/95 px-4 py-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="h-5 w-5 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold truncate">ক্যাম স্ক্যানার এডিটর</h2>
            <p className="text-[11px] text-slate-400 truncate">
              ক্রপ, সোজা ও স্পষ্ট করে স্ক্যান করুন
            </p>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-1 rounded-xl bg-slate-800 p-1 shrink-0">
          <button
            type="button"
            onClick={() => setTab('crop')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              tab === 'crop'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Crop className="h-3.5 w-3.5" />
            <span>ক্রপ</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('enhance')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              tab === 'enhance'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>ফিল্টার</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition shrink-0"
          aria-label="বন্ধ করুন"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Main Canvas Area */}
      <div className="relative flex-1 flex items-center justify-center overflow-hidden p-3 sm:p-5 select-none">
        {tab === 'crop' ? (
          <div
            ref={imgContainerRef}
            className="relative inline-block max-h-full max-w-full touch-none"
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <img
              src={rotatedSourceUrl}
              alt="বিল ক্রপ করুন"
              draggable={false}
              className="block max-h-[58vh] sm:max-h-[62vh] max-w-full w-auto h-auto rounded object-contain pointer-events-none"
            />

            {/* Darkened outside overlay */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background: 'rgba(2, 6, 23, 0.55)',
                clipPath: `polygon(
                  0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%,
                  ${crop.x * 100}% ${crop.y * 100}%,
                  ${crop.x * 100}% ${(crop.y + crop.h) * 100}%,
                  ${(crop.x + crop.w) * 100}% ${(crop.y + crop.h) * 100}%,
                  ${(crop.x + crop.w) * 100}% ${crop.y * 100}%,
                  ${crop.x * 100}% ${crop.y * 100}%
                )`,
              }}
            />

            {/* Draggable Crop Box */}
            <div
              onPointerDown={(e) => handlePointerDown('move', e)}
              className="absolute border-2 border-emerald-400 cursor-move"
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.w * 100}%`,
                height: `${crop.h * 100}%`,
              }}
            >
              {/* Rule-of-thirds guides */}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-45">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div key={idx} className="border border-white/40" />
                ))}
              </div>

              {/* 4 Corner Drag Handles (large touch targets) */}
              {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
                const posClass =
                  corner === 'nw'
                    ? '-top-3 -left-3 cursor-nwse-resize'
                    : corner === 'ne'
                    ? '-top-3 -right-3 cursor-nesw-resize'
                    : corner === 'sw'
                    ? '-bottom-3 -left-3 cursor-nesw-resize'
                    : '-bottom-3 -right-3 cursor-nwse-resize';
                return (
                  <button
                    key={corner}
                    type="button"
                    aria-label="ক্রপ কোণা"
                    onPointerDown={(e) => handlePointerDown(corner, e)}
                    className={`absolute ${posClass} flex h-7 w-7 items-center justify-center rounded-full bg-emerald-400 text-slate-950 shadow-lg ring-2 ring-white`}
                  >
                    <span className="h-2 w-2 rounded-full bg-slate-950" />
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="relative max-h-full max-w-full flex items-center justify-center">
            <img
              src={showOriginal ? rotatedSourceUrl : previewUrl}
              alt="স্ক্যান প্রিভিউ"
              className="max-h-[54vh] sm:max-h-[58vh] max-w-full rounded-lg bg-white shadow-2xl object-contain"
            />
            {isRendering && (
              <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-slate-900/85 px-3 py-1 text-xs font-semibold text-emerald-300 backdrop-blur">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>স্পষ্ট করা হচ্ছে...</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowOriginal((v) => !v)}
              className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-slate-900/85 px-3.5 py-1.5 text-xs font-semibold text-white shadow hover:bg-slate-900 backdrop-blur transition"
            >
              <Eye className="h-3.5 w-3.5 text-emerald-400" />
              <span>{showOriginal ? 'স্ক্যান দেখুন' : 'আসল ছবি দেখুন'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Controls Dock */}
      <div className="border-t border-slate-800 bg-slate-900 px-4 py-3.5 space-y-3.5 shrink-0">
        {tab === 'crop' ? (
          <div className="mx-auto flex max-w-xl flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => handleRotate(-90)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold hover:bg-slate-700 transition"
            >
              <RotateCcw className="h-4 w-4 text-emerald-400" />
              <span>বামে ৯০°</span>
            </button>
            <button
              type="button"
              onClick={() => handleRotate(90)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold hover:bg-slate-700 transition"
            >
              <RotateCw className="h-4 w-4 text-emerald-400" />
              <span>ডানে ৯০°</span>
            </button>
            {isCropped && (
              <button
                type="button"
                onClick={() => setCrop({ ...DEFAULT_CROP })}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700 transition"
              >
                <span>পুরো ছবি</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab('enhance')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 transition"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>পরবর্তী: ফিল্টার ও স্পষ্টতা</span>
            </button>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-3">
            {/* 4 CamScanner Filter Presets */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {FILTER_OPTIONS.map((f) => {
                const active = mode === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMode(f.id)}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      active
                        ? 'border-emerald-400 bg-emerald-950/60 text-white'
                        : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="text-xs font-bold">{f.label}</div>
                    <div className="text-[10px] text-slate-400">{f.hint}</div>
                  </button>
                );
              })}
            </div>

            {/* Fine-tune Sliders */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block space-y-1 text-[11px] font-semibold text-slate-300">
                <div className="flex justify-between">
                  <span>উজ্জ্বলতা</span>
                  <span className="tabular-nums text-emerald-400">{brightness > 0 ? `+${brightness}` : brightness}</span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>

              <label className="block space-y-1 text-[11px] font-semibold text-slate-300">
                <div className="flex justify-between">
                  <span>কনট্রাস্ট</span>
                  <span className="tabular-nums text-emerald-400">{contrast > 0 ? `+${contrast}` : contrast}</span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={60}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>

              <label className="block space-y-1 text-[11px] font-semibold text-slate-300">
                <div className="flex justify-between">
                  <span>তীক্ষ্ণতা (Sharpness)</span>
                  <span className="tabular-nums text-emerald-400">{sharpness}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sharpness}
                  onChange={(e) => setSharpness(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={resetAdjustments}
                className="text-[11px] font-semibold text-slate-400 hover:text-emerald-300 transition"
              >
                ডিফল্ট ফিল্টারে ফিরুন
              </button>
            </div>
          </div>
        )}

        {/* Bottom Action Row */}
        <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-end gap-2.5 border-t border-slate-800 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-xl border border-slate-700 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-300 hover:bg-slate-800 transition"
          >
            বাতিল
          </button>
          <button
            type="button"
            disabled={isApplying}
            onClick={() => handleApply(false)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-emerald-500/60 bg-emerald-950/60 px-4 py-2 text-xs sm:text-sm font-bold text-emerald-300 hover:bg-emerald-900/60 disabled:opacity-50 transition"
          >
            <Check className="h-4 w-4" />
            <span>শুধু ছবি স্পষ্ট করুন</span>
          </button>
          <button
            type="button"
            disabled={isApplying}
            onClick={() => handleApply(true)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-50 transition"
          >
            {isApplying ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>প্রয়োগ করে স্ক্যান করুন</span>
          </button>
        </div>
      </div>
    </div>
  );
};
