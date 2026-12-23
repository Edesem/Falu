import { useEffect, useId, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { AudioChannel } from '../audio/engine';
import { useAudio } from './audio';

const CHANNELS: { id: AudioChannel; label: string; hint: string }[] = [
  { id: 'music', label: 'Music', hint: 'Gentle folk tunes while you play.' },
  { id: 'sfx', label: 'Sound effects', hint: 'Clicks, work in the village, special moments and alerts.' },
  { id: 'ambience', label: 'Nature and ambience', hint: 'Wind, rustling grass and birdsong.' },
];

/** Keys that move a slider, so a sample plays for them and not for Tab. */
const SLIDER_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];

/**
 * The audio settings window: a master switch and one volume for each kind of sound.
 * Every change is heard and saved at once, so there is nothing to confirm or cancel.
 */
export function AudioDialog({ onClose }: { onClose: () => void }) {
  const sound = useAudio();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const master = useRef<HTMLButtonElement>(null);
  // Focus moves in on opening and back to whatever opened the window on closing.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    master.current?.focus();
    // A card arriving behind the window (an event, a season's end) may focus itself: take the keyboard back,
    // so that Enter never answers something the player cannot see.
    const keep = (e: FocusEvent) => {
      if (!box.current?.contains(e.target as Node)) master.current?.focus();
    };
    document.addEventListener('focusin', keep);
    return () => {
      document.removeEventListener('focusin', keep);
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  if (!sound) return null;
  const { settings, change, audio } = sound;

  const onKeyDown = (e: KeyboardEvent) => {
    // The window has the keyboard: the game behind it hears nothing.
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'Tab') {
      const stops = [...box.current!.querySelectorAll<HTMLElement>('button, input')];
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
      if (e.target === edge || e.target === box.current) {
        e.preventDefault();
        stops[e.shiftKey ? stops.length - 1 : 0].focus();
      }
    }
  };
  // Effects are silent until something happens, so letting go of their slider plays one.
  const sample = () => {
    audio.unlock();
    audio.play('placed');
  };

  return createPortal(
    <div
      className="modal-backdrop audio-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="audio-dialog px-panel" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} tabIndex={-1} ref={box} onKeyDown={onKeyDown}>
        <div className="stitch" aria-hidden />
        <h2 id={`${id}-title`}>Audio</h2>
        <button
          ref={master}
          className="audio-master"
          role="switch"
          aria-checked={settings.on}
          aria-labelledby={`${id}-master`}
          aria-describedby={`${id}-master-hint`}
          onClick={() => change({ ...settings, on: !settings.on })}
        >
          <span>
            <b id={`${id}-master`}>Sound</b>
            <small id={`${id}-master-hint`}>{settings.on ? 'Everything the village plays.' : 'Sound is off. Your volumes are kept.'}</small>
          </span>
          <span className="audio-switch" aria-hidden />
        </button>
        <div className={settings.on ? 'audio-volumes' : 'audio-volumes muted'}>
          {CHANNELS.map((c) => {
            const percent = Math.round(settings[c.id] * 100);
            return (
              <div className="audio-row" key={c.id}>
                <label htmlFor={`${id}-${c.id}`}>{c.label}</label>
                <output aria-hidden>{percent}%</output>
                <small id={`${id}-${c.id}-hint`}>{c.hint}</small>
                <input
                  id={`${id}-${c.id}`}
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={percent}
                  aria-valuetext={`${percent}%`}
                  aria-describedby={`${id}-${c.id}-hint`}
                  style={{ '--level': percent / 100 } as CSSProperties}
                  onChange={(e) => change({ ...settings, [c.id]: Number(e.target.value) / 100 })}
                  onPointerUp={c.id === 'sfx' ? sample : undefined}
                  onKeyUp={c.id === 'sfx' ? (e) => SLIDER_KEYS.includes(e.key) && sample() : undefined}
                />
              </div>
            );
          })}
        </div>
        <button className="audio-done" onClick={onClose}>
          Done
        </button>
      </div>
    </div>,
    document.body,
  );
}
