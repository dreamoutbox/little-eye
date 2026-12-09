import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import rrwebPlayer from 'rrweb-player';
import 'rrweb-player/dist/style.css';
import type { RrwebPlayerHandle } from '../types/rrweb_player_handle';

type PlayerEventsProp = ConstructorParameters<typeof rrwebPlayer>[0]['props']['events'];

const PLAYER_TIME_UPDATE_EVENT = 'ui-update-current-time';
const DEFAULT_PLAYER_WIDTH = 900;
const DEFAULT_PLAYER_HEIGHT = 560;

/**
 * Props for `RrwebPlayerWidget`.
 */
export interface RrwebPlayerWidgetProps {
  /** Chronological `rrweb` events for the session to replay. */
  events: unknown[];
  /** Callback invoked with the current playback offset in milliseconds as replay progresses. */
  onTimeUpdate?: (offsetMs: number) => void;
}

/**
 * Imperative wrapper around `rrweb-player` managing lifecycle, playback time events,
 * and programmatic seeking via `RrwebPlayerHandle`.
 *
 * @param props - Session events array and optional playback time listener.
 * @param ref - Forwarded ref exposing `seekToMs(offsetMs)`.
 * @example
 * ```tsx
 * <RrwebPlayerWidget ref={playerRef} events={events} onTimeUpdate={setOffsetMs} />
 * ```
 */
export const RrwebPlayerWidget = forwardRef<RrwebPlayerHandle, RrwebPlayerWidgetProps>(
  function RrwebPlayerWidget({ events, onTimeUpdate }, ref) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const playerRef = useRef<rrwebPlayer | null>(null);
    const onTimeUpdateRef = useRef(onTimeUpdate);
    onTimeUpdateRef.current = onTimeUpdate;

    useImperativeHandle(
      ref,
      () => ({
        seekToMs(offsetMs: number) {
          const player = playerRef.current;
          if (!player) {
            return;
          }
          player.goto(Math.max(0, offsetMs));
          onTimeUpdateRef.current?.(Math.max(0, offsetMs));
        },
      }),
      [],
    );

    useEffect(() => {
      const target = containerRef.current;
      if (!target || events.length === 0) {
        return;
      }

      target.innerHTML = '';
      const player = new rrwebPlayer({
        target,
        props: {
          events: events as PlayerEventsProp,
          width: DEFAULT_PLAYER_WIDTH,
          height: DEFAULT_PLAYER_HEIGHT,
          autoPlay: false,
          showController: true,
        },
      });
      playerRef.current = player;

      player.addEventListener(PLAYER_TIME_UPDATE_EVENT, (detail: unknown) => {
        const offsetMs = extractTimeOffsetMs(detail);
        if (offsetMs !== null) {
          onTimeUpdateRef.current?.(offsetMs);
        }
      });

      return () => {
        destroyPlayer(player, target);
        playerRef.current = null;
      };
    }, [events]);

    if (events.length === 0) {
      return (
        <div className="empty-state player-empty">
          No replayable DOM events were recorded for this session.
        </div>
      );
    }

    return <div className="player-host" ref={containerRef} data-testid="rrweb-player-host" />;
  },
);

function extractTimeOffsetMs(detail: unknown): number | null {
  if (typeof detail === 'number' && Number.isFinite(detail)) {
    return Math.max(0, detail);
  }
  if (typeof detail === 'object' && detail !== null && 'payload' in detail) {
    const payload = (detail as { payload: unknown }).payload;
    if (typeof payload === 'number' && Number.isFinite(payload)) {
      return Math.max(0, payload);
    }
  }
  return null;
}

function destroyPlayer(player: rrwebPlayer, container: HTMLDivElement): void {
  const destroyable = player as unknown as { $destroy?: () => void };
  destroyable.$destroy?.();
  container.innerHTML = '';
}
