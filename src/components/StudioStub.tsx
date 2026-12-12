import React from 'react';
import { Sun, Music, Layout, Sparkles } from 'lucide-react';

export type StudioTab = 'levels' | 'lighting' | 'daw' | 'ui';

interface StudioStubProps {
  studio: Exclude<StudioTab, 'levels'>;
}

const STUDIO_INFO: Record<
  Exclude<StudioTab, 'levels'>,
  {
    title: string;
    subtitle: string;
    folder: string;
    icon: React.FC<{ className?: string }>;
    accent: string;
    bullets: string[];
  }
> = {
  lighting: {
    title: 'Light Studio',
    subtitle:
      'Design environment lighting moods and export reusable Light Artifacts that plug directly into any level.',
    folder: 'lighting/',
    icon: Sun,
    accent: 'text-amber-300 bg-amber-500/10 border-amber-500/20',
    bullets: [
      'Configure sky dome, directional sun angle/color, ambient bounce, and volumetric fog.',
      'Save named Light Artifacts (*.light.json) inside your pseudo-project.',
      'Attach any Light Artifact to a level to preview it live in the 3D Walkthrough.',
    ],
  },
  daw: {
    title: 'Light DAW',
    subtitle:
      'Load sampler instruments onto a digital MIDI keyboard, noodle until you catch a vibe, and stack Lines.',
    folder: 'audio/',
    icon: Music,
    accent: 'text-fuchsia-300 bg-fuchsia-500/10 border-fuchsia-500/20',
    bullets: [
      'Drop sampler instrument files onto the built-in digital MIDI keyboard.',
      'Capture riffs as FL-style "Lines" and layer them together into full level sketches.',
      'Store structured note & instrument references in audio/ for downstream production.',
    ],
  },
  ui: {
    title: 'UI Design Studio',
    subtitle:
      'Wireframe HUDs, menus, dialogue boxes, and inventory screens with agent-readable layout specs.',
    folder: 'ui/',
    icon: Layout,
    accent: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20',
    bullets: [
      'Sketch HUD overlays and screen flows right alongside your levels.',
      'Attach visual references and Markdown interaction notes to UI elements.',
      'Export clean layout specs into ui/ for implementation.',
    ],
  },
};

export const StudioStub: React.FC<StudioStubProps> = ({ studio }) => {
  const info = STUDIO_INFO[studio];
  const Icon = info.icon;

  return (
    <div className="flex-1 flex items-center justify-center p-8 bg-zinc-950">
      <div className="max-w-lg w-full bg-zinc-900/60 border border-zinc-800 rounded-2xl p-8">
        <div
          className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-medium mb-4 ${info.accent}`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Planned Studio
        </div>
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-zinc-800/80 border border-zinc-700/80 flex items-center justify-center">
            <Icon className="w-5 h-5 text-zinc-200" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">{info.title}</h2>
            <p className="text-xs font-mono text-zinc-500">
              Saves to project/{info.folder}
            </p>
          </div>
        </div>
        <p className="mt-4 text-sm text-zinc-400 leading-relaxed">
          {info.subtitle}
        </p>
        <ul className="mt-5 space-y-2.5">
          {info.bullets.map((b) => (
            <li
              key={b}
              className="flex items-start gap-2.5 text-xs text-zinc-300 leading-relaxed"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 mt-1.5 shrink-0" />
              <span>{b}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
