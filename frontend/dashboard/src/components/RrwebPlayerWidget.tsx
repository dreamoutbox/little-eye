import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import rrwebPlayer from 'rrweb-player';
import 'rrweb-player/dist/style.css';
import {
  DEFAULT_PLAYBACK_SPEED,
  INACTIVE_PERIOD_THRESHOLD_MS,
  KEYBOARD_SEEK_STEP_MS,
} from '../constants';
import { formatShortDuration } from '../formatters';
import { findInactivePeriods, findSkipTargetMs } from '../replay_activity';
import type { RrwebPlayerHandle } from '../types/rrweb_player_handle';
import type { TimelineEntry } from '../types/timeline_entry';
import { ReplayController } from './ReplayController';

type PlayerEventsProp = ConstructorParameters<typeof rrwebPlayer>[0]['props']['events'];

interface ReplayerLike {
  play: (timeOffset?: number) => void;
  pause: (timeOffset?: number) => void;
  setConfig: (config: { speed?: number; skipInactive?: boolean }) => void;
  getCurrentTime: () => number;
  getMetaData: () => { startTime: number; endTime: number; totalTime: number };
  on: (event: string, listener: () => void) => void;
  off: (event: string, listener: () => void) => void;
}

const DEFAULT_PLAYER_WIDTH = 960;
const MIN_PLAYER_HEIGHT = 380;
const MAX_PLAYER_HEIGHT = 620;
const ASPECT_RATIO_HEIGHT = 9;
const ASPECT_RATIO_WIDTH = 16;
const END_OF_REPLAY_EPSILON_MS = 50;
const SKIP_NOTICE_DURATION_MS = 1_800;

/**
 * Props for `RrwebPlayerWidget`.
 */
export interface RrwebPlayerWidgetProps {
  /** Chronological `rrweb` events for the session to replay. */
  events: unknown[];
  /** Parsed timeline entries displayed as tick markers along the scrubber. */
  timelineEntries?: ReadonlyArray<TimelineEntry>;
  /** Callback invoked with the current playback offset in milliseconds as replay progresses. */
  onTimeUpdate?: (offsetMs: number) => void;
}

/**
 * Imperative wrapper around `rrweb-player` paired with `ReplayController`.
 * Disables `rrweb`'s internal slow-motion `skipInactive` mode so `1x`/`2x`/`4x`/`8x`
 * always control normal replay speed and `skip inactive` immediately jumps past idle gaps.
 *
 * @param props - Session events, optional timeline markers, and playback time listener.
 * @param ref - Forwarded ref exposing `seekToMs(offsetMs)`.
 * @example
 * ```tsx
 * <RrwebPlayerWidget ref={playerRef} events={events} timelineEntries={entries} onTimeUpdate={setOffsetMs} />
 * ```
 */
export const RrwebPlayerWidget = forwardRef<RrwebPlayerHandle, RrwebPlayerWidgetProps>(
  function RrwebPlayerWidget({ events, timelineEntries = [], onTimeUpdate }, ref) {
    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const playerRef = useRef<rrwebPlayer | null>(null);
    const replayerRef = useRef<ReplayerLike | null>(null);
    const onTimeUpdateRef = useRef(onTimeUpdate);
    onTimeUpdateRef.current = onTimeUpdate;

    const [isPlaying, setIsPlaying] = useState<boolean>(false);
    const [currentOffsetMs, setCurrentOffsetMs] = useState<number>(0);
    const [totalDurationMs, setTotalDurationMs] = useState<number>(0);
    const [sessionStartMs, setSessionStartMs] = useState<number | null>(null);
    const [speed, setSpeed] = useState<number>(DEFAULT_PLAYBACK_SPEED);
    const [skipInactive, setSkipInactive] = useState<boolean>(true);
    const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
    const [skipNotice, setSkipNotice] = useState<string | null>(null);

    const isPlayingRef = useRef<boolean>(isPlaying);
    isPlayingRef.current = isPlaying;
    const currentOffsetRef = useRef<number>(currentOffsetMs);
    currentOffsetRef.current = currentOffsetMs;
    const speedRef = useRef<number>(speed);
    speedRef.current = speed;
    const skipInactiveRef = useRef<boolean>(skipInactive);
    skipInactiveRef.current = skipInactive;
    const totalDurationRef = useRef<number>(totalDurationMs);
    totalDurationRef.current = totalDurationMs;
    const skipNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const inactivePeriods = useMemo(
      () => findInactivePeriods(events, INACTIVE_PERIOD_THRESHOLD_MS),
      [events],
    );
    const inactivePeriodsRef = useRef(inactivePeriods);
    inactivePeriodsRef.current = inactivePeriods;

    const showSkipNotice = useCallback((skippedMs: number) => {
      if (skipNoticeTimerRef.current !== null) {
        clearTimeout(skipNoticeTimerRef.current);
      }
      setSkipNotice(`Skipped ${formatShortDuration(skippedMs)} idle`);
      skipNoticeTimerRef.current = setTimeout(() => {
        setSkipNotice(null);
        skipNoticeTimerRef.current = null;
      }, SKIP_NOTICE_DURATION_MS);
    }, []);

    const publishOffset = useCallback((offsetMs: number) => {
      const clamped = Math.max(0, Math.min(offsetMs, totalDurationRef.current || offsetMs));
      currentOffsetRef.current = clamped;
      setCurrentOffsetMs(clamped);
      onTimeUpdateRef.current?.(clamped);
    }, []);

    const seekToMs = useCallback(
      (offsetMs: number) => {
        const replayer = replayerRef.current;
        const clamped = Math.max(0, Math.min(offsetMs, totalDurationRef.current || offsetMs));
        if (!replayer) {
          return;
        }

        replayer.setConfig({ speed: speedRef.current, skipInactive: false });
        if (isPlayingRef.current) {
          replayer.play(clamped);
        } else {
          replayer.pause(clamped);
        }
        publishOffset(clamped);
      },
      [publishOffset],
    );

    useImperativeHandle(
      ref,
      () => ({
        seekToMs,
      }),
      [seekToMs],
    );

    useEffect(() => {
      const handleFullscreenChange = () => {
        setIsFullscreen(document.fullscreenElement === wrapperRef.current);
      };
      document.addEventListener('fullscreenchange', handleFullscreenChange);
      return () => {
        document.removeEventListener('fullscreenchange', handleFullscreenChange);
      };
    }, []);

    useEffect(() => {
      return () => {
        if (skipNoticeTimerRef.current !== null) {
          clearTimeout(skipNoticeTimerRef.current);
        }
      };
    }, []);

    useEffect(() => {
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.ctrlKey || event.metaKey || event.altKey) {
          return;
        }
        if (isEditableTarget(event.target)) {
          return;
        }
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
          return;
        }
        const replayer = replayerRef.current;
        if (!replayer) {
          return;
        }
        event.preventDefault();
        const delta = event.key === 'ArrowRight' ? KEYBOARD_SEEK_STEP_MS : -KEYBOARD_SEEK_STEP_MS;
        seekToMs(currentOffsetRef.current + delta);
      };

      window.addEventListener('keydown', handleKeyDown);
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
      };
    }, [seekToMs]);

    useEffect(() => {
      const target = containerRef.current;
      if (!target || events.length === 0) {
        setTotalDurationMs(0);
        setSessionStartMs(null);
        setCurrentOffsetMs(0);
        setIsPlaying(false);
        return;
      }

      target.innerHTML = '';
      const initialSize = computePlayerDimensions(target.clientWidth);
      const player = new rrwebPlayer({
        target,
        props: {
          events: events as PlayerEventsProp,
          width: initialSize.width,
          height: initialSize.height,
          autoPlay: false,
          showController: false,
          skipInactive: false,
          speed: speedRef.current,
        },
      });
      playerRef.current = player;

      const replayer = player.getReplayer() as unknown as ReplayerLike;
      replayerRef.current = replayer;
      replayer.setConfig({ speed: speedRef.current, skipInactive: false });

      const meta = replayer.getMetaData();
      const duration = Math.max(0, meta.totalTime);
      totalDurationRef.current = duration;
      setSessionStartMs(Number.isFinite(meta.startTime) ? meta.startTime : null);
      setTotalDurationMs(duration);
      currentOffsetRef.current = 0;
      setCurrentOffsetMs(0);
      setIsPlaying(false);

      const handleFinish = () => {
        setIsPlaying(false);
        publishOffset(totalDurationRef.current);
      };
      replayer.on('finish', handleFinish);

      const resizeObserver = observeContainerResize(target, player);

      return () => {
        resizeObserver?.disconnect();
        replayer.off('finish', handleFinish);
        destroyPlayer(player, target);
        playerRef.current = null;
        replayerRef.current = null;
      };
    }, [events, publishOffset]);

    useEffect(() => {
      if (!isPlaying) {
        return;
      }

      let rafId = 0;
      const tick = () => {
        const replayer = replayerRef.current;
        if (!replayer) {
          return;
        }

        const totalMs = totalDurationRef.current;
        const offsetMs = Math.max(0, replayer.getCurrentTime());

        if (skipInactiveRef.current && totalMs > 0) {
          const jump = findSkipTargetMs(offsetMs, totalMs, inactivePeriodsRef.current);
          if (jump) {
            showSkipNotice(jump.skippedMs);
            if (jump.reachedEnd) {
              replayer.pause(totalMs);
              setIsPlaying(false);
              publishOffset(totalMs);
              return;
            }
            replayer.setConfig({ speed: speedRef.current, skipInactive: false });
            replayer.play(jump.targetMs);
            publishOffset(jump.targetMs);
            rafId = requestAnimationFrame(tick);
            return;
          }
        }

        if (totalMs > 0 && offsetMs >= totalMs) {
          setIsPlaying(false);
          publishOffset(totalMs);
          return;
        }

        publishOffset(offsetMs);
        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
      return () => {
        cancelAnimationFrame(rafId);
      };
    }, [isPlaying, publishOffset, showSkipNotice]);

    const handleTogglePlay = useCallback(() => {
      const replayer = replayerRef.current;
      if (!replayer) {
        return;
      }

      if (isPlayingRef.current) {
        const current = Math.max(0, replayer.getCurrentTime());
        replayer.pause(current);
        setIsPlaying(false);
        publishOffset(current);
        return;
      }

      const totalMs = totalDurationRef.current;
      let startOffset = Math.max(0, currentOffsetMs);
      if (totalMs > 0 && startOffset >= totalMs - END_OF_REPLAY_EPSILON_MS) {
        startOffset = 0;
      }

      replayer.setConfig({ speed: speedRef.current, skipInactive: false });
      replayer.play(startOffset);
      publishOffset(startOffset);
      setIsPlaying(true);
    }, [currentOffsetMs, publishOffset]);

    const handleSpeedChange = useCallback((nextSpeed: number) => {
      speedRef.current = nextSpeed;
      setSpeed(nextSpeed);
      const replayer = replayerRef.current;
      if (!replayer) {
        return;
      }
      // Updating speed via setConfig updates the active timer immediately without re-rendering frames.
      replayer.setConfig({ speed: nextSpeed, skipInactive: false });
    }, []);

    const handleToggleSkipInactive = useCallback(() => {
      setSkipInactive((prev) => !prev);
    }, []);

    const handleToggleFullscreen = useCallback(() => {
      const wrapper = wrapperRef.current;
      if (!wrapper) {
        return;
      }
      if (document.fullscreenElement === wrapper) {
        void document.exitFullscreen?.();
      } else {
        void wrapper.requestFullscreen?.();
      }
    }, []);

    if (events.length === 0) {
      return (
        <div className="empty-state player-empty">
          No replayable DOM events were recorded for this session.
        </div>
      );
    }

    return (
      <div
        ref={wrapperRef}
        className={`player-shell ${isFullscreen ? 'is-fullscreen' : ''}`}
      >
        <div className="player-viewport">
          <div className="player-host" ref={containerRef} data-testid="rrweb-player-host" />
          <button
            type="button"
            className="player-click-overlay"
            aria-label={isPlaying ? 'Pause replay' : 'Play replay'}
            title={isPlaying ? 'Click to pause' : 'Click to play'}
            onClick={handleTogglePlay}
          />
        </div>
        <ReplayController
          isPlaying={isPlaying}
          currentOffsetMs={currentOffsetMs}
          totalDurationMs={totalDurationMs}
          sessionStartMs={sessionStartMs}
          speed={speed}
          skipInactive={skipInactive}
          isFullscreen={isFullscreen}
          inactivePeriods={inactivePeriods}
          timelineEntries={timelineEntries}
          skipNotice={skipNotice}
          onTogglePlay={handleTogglePlay}
          onSeek={seekToMs}
          onSpeedChange={handleSpeedChange}
          onToggleSkipInactive={handleToggleSkipInactive}
          onToggleFullscreen={handleToggleFullscreen}
        />
      </div>
    );
  },
);

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tagName = target.tagName;
  if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
    return true;
  }
  return target.isContentEditable;
}

function computePlayerDimensions(containerWidth: number): { width: number; height: number } {
  const width = containerWidth > 0 ? Math.floor(containerWidth) : DEFAULT_PLAYER_WIDTH;
  const proportionalHeight = Math.round((width * ASPECT_RATIO_HEIGHT) / ASPECT_RATIO_WIDTH);
  const height = Math.min(MAX_PLAYER_HEIGHT, Math.max(MIN_PLAYER_HEIGHT, proportionalHeight));
  return { width, height };
}

function observeContainerResize(
  target: HTMLDivElement,
  player: rrwebPlayer,
): ResizeObserver | null {
  if (typeof ResizeObserver === 'undefined') {
    return null;
  }

  let lastWidth = Math.floor(target.clientWidth);
  const observer = new ResizeObserver((entries) => {
    const entry = entries[0];
    const measuredWidth = entry
      ? Math.floor(entry.contentRect.width)
      : Math.floor(target.clientWidth);
    if (measuredWidth <= 0 || measuredWidth === lastWidth) {
      return;
    }

    lastWidth = measuredWidth;
    const nextSize = computePlayerDimensions(measuredWidth);
    const configurable = player as unknown as {
      $set?: (props: { width: number; height: number }) => void;
    };
    configurable.$set?.(nextSize);
    player.triggerResize();
  });

  observer.observe(target);
  return observer;
}

function destroyPlayer(player: rrwebPlayer, container: HTMLDivElement): void {
  const destroyable = player as unknown as { $destroy?: () => void };
  destroyable.$destroy?.();
  container.innerHTML = '';
}
