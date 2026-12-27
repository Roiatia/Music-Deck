import type { Action } from "../core/plugin.ts";
import type { KeySettings } from "../core/settings.ts";
import { type Music, positionAt, type Session } from "../music/provider.ts";
import { textLine } from "../renderer/shapes.ts";
import { widget } from "../renderer/widget.ts";

interface Control {
  enabled(music: Music): boolean;
  press(music: Music, settings: KeySettings): void;
  /** Shapes drawn in the current color. Read from the player, never from our own presses. */
  icon(music: Music, settings: KeySettings): string;
  /** Drawn in the accent color. */
  active?(music: Music): boolean;
  /** Small text under the icon. */
  label?(music: Music, settings: KeySettings): string;
}

const fill = (d: string) => `<path d="${d}"/>`;
const lines = (d: string) => `<path d="${d}" fill="none" stroke-width="7"/>`;

const SPEAKER = "M34 58H50L70 40V100L50 82H34Z";
const SEEK_SECONDS = 10;
const VOLUME_STEP = 5;

function session(can: (s: Session) => boolean, command: string): Pick<Control, "enabled" | "press"> {
  return { enabled: (m) => !!m.session && can(m.session), press: (m) => m.sendToSession(command) };
}

function seek(direction: 1 | -1, icon: string): Control {
  const seconds = (own: KeySettings) => own.step ?? SEEK_SECONDS;
  return {
    enabled: (m) => !!m.session?.canSeek && m.session.durationMs !== null,
    press: (m, own) => m.seek(positionAt(m.session!, Date.now()) + direction * seconds(own) * 1000),
    icon: () => fill(icon),
    label: (_, own) => `${direction > 0 ? "+" : "-"}${seconds(own)}s`,
  };
}

const volumeLabel = (m: Music) => (m.volume ? (m.volume.muted ? "Muted" : `${m.volume.level}%`) : "");

function volume(direction: 1 | -1, icon: string): Control {
  return {
    enabled: (m) => !!m.volume,
    press: (m, own) => m.send(`volume:${direction * (own.step ?? VOLUME_STEP)}`),
    icon: () => fill(SPEAKER + icon),
    label: volumeLabel,
  };
}

export const CONTROLS = {
  playpause: {
    ...session((s) => s.canToggle, "toggle"),
    icon: (m) => fill(m.session?.status === "playing" ? "M46 40H64V104H46ZM80 40H98V104H80Z" : "M54 40L108 72L54 104Z"),
    active: () => true,
  },
  previous: { ...session((s) => s.canPrevious, "previous"), icon: () => fill("M102 40L58 72L102 104ZM42 40H54V104H42Z") },
  next: { ...session((s) => s.canNext, "next"), icon: () => fill("M42 40L86 72L42 104ZM90 40H102V104H90Z") },
  stop: { ...session((s) => s.canStop, "stop"), icon: () => fill("M46 46H98V98H46Z") },
  shuffle: {
    ...session((s) => s.canShuffle, "shuffle"),
    icon: () => lines("M34 54H50L86 90H100M34 90H50L86 54H100") + fill("M98 41L114 54L98 67ZM98 77L114 90L98 103Z"),
    active: (m) => !!m.session?.shuffle,
  },
  repeat: {
    ...session((s) => s.canRepeat, "repeat"),
    icon: (m) =>
      lines("M40 70V50H94M104 74V94H50") +
      fill("M92 37L108 50L92 63ZM52 81L36 94L52 107Z") +
      (m.session?.repeat === "track" ? fill("M68 62L76 58H80V86H73V67L68 69Z") : ""),
    active: (m) => (m.session?.repeat ?? "none") !== "none",
  },
  seekback: seek(-1, "M70 40L40 68L70 96ZM102 40L72 68L102 96Z"),
  seekforward: seek(1, "M42 40L72 68L42 96ZM74 40L104 68L74 96Z"),
  volumedown: volume(-1, "M82 66H112V75H82Z"),
  volumeup: volume(1, "M82 66H92.5V55.5H101.5V66H112V75H101.5V85.5H92.5V75H82Z"),
  mute: {
    enabled: (m) => !!m.volume,
    press: (m) => m.send("mute"),
    icon: (m) => fill(SPEAKER) + lines(m.volume?.muted ? "M84 58L108 82M108 58L84 82" : "M82 56Q92 70 82 84M96 46Q114 70 96 94"),
    active: (m) => !!m.volume?.muted,
    label: volumeLabel,
  },
} satisfies Record<string, Control>;

/** A button for one playback command. Grey means the player cannot do it right now. */
export function control(music: Music, name: keyof typeof CONTROLS): Action {
  const c: Control = CONTROLS[name];
  return {
    keyDown: (key) => {
      if (c.enabled(music)) c.press(music, key.settings);
    },
    ...widget(music, false, ({ w, own, theme, base }) => {
      const color = !c.enabled(music) ? theme.disabled : c.active?.(music) ? (own.accent ?? theme.accent) : (own.text ?? theme.text);
      const label = c.label?.(music, own);
      return (
        base() +
        `<g fill="${color}" stroke="${color}" stroke-width="0">${c.icon(music, own)}</g>` +
        (label ? textLine(w / 2, 128, 20, theme.muted, theme.font, label) : "")
      );
    }),
  };
}
