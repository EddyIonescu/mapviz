import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';

interface Props {
  minTime: number;
  maxTime: number;
  currentTime: number;
  timezone: string;
  onTimeChange: (time: number) => void;
}

function getLocalParts(ms: number, tz: string): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(ms));

  const get = (type: string) => Number(parts.find(p => p.type === type)?.value ?? 0);
  return {
    year: get('year'), month: get('month'), day: get('day'),
    hour: get('hour') === 24 ? 0 : get('hour'), minute: get('minute'), second: get('second'),
  };
}

function formatTimeDisplay(ms: number, tz: string): string {
  const p = getLocalParts(ms, tz);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}:${String(p.second).padStart(2, '0')}`;
}

function formatDateDisplay(ms: number, tz: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz, month: 'short', day: 'numeric', year: 'numeric',
  }).format(new Date(ms));
}

const TimeSlider: React.FC<Props> = ({ minTime, maxTime, currentTime, timezone, onTimeChange }) => {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(10);
  const [expanded, setExpanded] = useState(true);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Local date/time state for the picker inputs
  const localParts = useMemo(() => getLocalParts(currentTime, timezone), [currentTime, timezone]);

  const [dateStr, setDateStr] = useState('');
  const [timeStr, setTimeStr] = useState('');

  // Sync input fields when currentTime changes (from slider/playback)
  useEffect(() => {
    const p = getLocalParts(currentTime, timezone);
    setDateStr(`${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`);
    setTimeStr(`${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}:${String(p.second).padStart(2, '0')}`);
  }, [currentTime, timezone]);

  // Convert local date + time inputs back to epoch ms
  const applyDateTime = useCallback((date: string, time: string) => {
    // Parse as a date in the target timezone using Intl
    const [y, mo, d] = date.split('-').map(Number);
    const [h, mi, s] = time.split(':').map(Number);
    if ([y, mo, d, h, mi].some(isNaN)) return;

    // Create a date string and parse in the timezone
    const isoStr = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(s || 0).padStart(2, '0')}`;

    // Use a trick: format the target timezone offset to get the right epoch
    const testDate = new Date(isoStr + 'Z');
    const utcParts = getLocalParts(testDate.getTime(), timezone);
    const offsetMs = testDate.getTime() - new Date(
      `${utcParts.year}-${String(utcParts.month).padStart(2, '0')}-${String(utcParts.day).padStart(2, '0')}T${String(utcParts.hour).padStart(2, '0')}:${String(utcParts.minute).padStart(2, '0')}:${String(utcParts.second).padStart(2, '0')}Z`
    ).getTime();

    const targetEpoch = new Date(isoStr + 'Z').getTime() + offsetMs;
    onTimeChange(targetEpoch);
  }, [timezone, onTimeChange]);

  const step = useCallback(() => {
    onTimeChange(Math.min(currentTime + speed * 1000, maxTime));
  }, [currentTime, speed, maxTime, onTimeChange]);

  useEffect(() => {
    if (playing) {
      intervalRef.current = setInterval(step, 1000);
    } else if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [playing, step]);

  useEffect(() => {
    if (currentTime >= maxTime) setPlaying(false);
  }, [currentTime, maxTime]);

  // Slider range: ±30 min around current time, clamped to data range
  const [scale, setScale] = useState(0);
  const halfWindow = useMemo(() => {
    const base = 30 * 60 * 1000; // 30 min
    if (scale > 0) return base + scale * 30 * 60 * 1000;
    if (scale < 0) return base + scale * 60 * 1000;
    return base;
  }, [scale]);

  const sliderMin = Math.max(minTime, currentTime - halfWindow);
  const sliderMax = Math.min(maxTime, currentTime + halfWindow);

  return (
    <div className="time-slider-container">
      <div className="playback-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3>Historical Playback</h3>
        <button
          onClick={() => setExpanded(!expanded)}
          style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 16 }}
        >
          {expanded ? '\u25B2' : '\u25BC'}
        </button>
      </div>

      {expanded && (
        <>
          {/* Date & Time Pickers */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <input
              type="date"
              value={dateStr}
              onChange={e => {
                setDateStr(e.target.value);
                applyDateTime(e.target.value, timeStr);
              }}
              style={{ flex: 1, padding: '4px 6px', borderRadius: 4, border: '1px solid #ccc', fontSize: 13 }}
            />
            <input
              type="time"
              step="1"
              value={timeStr}
              onChange={e => {
                setTimeStr(e.target.value);
                applyDateTime(dateStr, e.target.value);
              }}
              style={{ flex: 1, padding: '4px 6px', borderRadius: 4, border: '1px solid #ccc', fontSize: 13 }}
            />
          </div>

          {/* Nudge buttons */}
          <div style={{ display: 'flex', gap: 4, marginBottom: 8, justifyContent: 'center' }}>
            <button className="nudge-btn" onClick={() => onTimeChange(Math.max(currentTime - 60000, minTime))}>-1m</button>
            <button className="nudge-btn" onClick={() => onTimeChange(Math.max(currentTime - 30000, minTime))}>-30s</button>
            <button className="nudge-btn" onClick={() => onTimeChange(Math.min(currentTime + 30000, maxTime))}>+30s</button>
            <button className="nudge-btn" onClick={() => onTimeChange(Math.min(currentTime + 60000, maxTime))}>+1m</button>
          </div>

          {/* Current time display */}
          <div className="time-display">
            {formatDateDisplay(currentTime, timezone)} — {formatTimeDisplay(currentTime, timezone)}
          </div>

          {/* Time slider */}
          <input
            type="range"
            min={sliderMin}
            max={sliderMax}
            value={Math.max(sliderMin, Math.min(sliderMax, currentTime))}
            step={1000}
            onChange={e => onTimeChange(Number(e.target.value))}
          />

          {/* Scale control */}
          <div className="speed-control">
            <label style={{ fontSize: 12 }}>Scale:</label>
            <input
              type="range"
              min={-29}
              max={30}
              value={scale}
              onChange={e => setScale(Number(e.target.value))}
            />
          </div>

          {/* Animation Playback */}
          <div style={{ marginTop: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Animation Playback:</div>
            <div className="playback-controls">
              <button onClick={() => { setPlaying(false); onTimeChange(Math.max(currentTime - speed * 2000, minTime)); }} title="Step back">
                &#9664;&#9664;
              </button>
              <button onClick={() => setPlaying(p => !p)} className={playing ? 'active' : ''}>
                {playing ? '| |' : '\u25B6'}
              </button>
              <button onClick={() => { setPlaying(false); onTimeChange(Math.min(currentTime + speed * 2000, maxTime)); }} title="Step forward">
                &#9654;&#9654;
              </button>
            </div>

            <div className="speed-control">
              <label>Speed: {speed}x</label>
              <input
                type="range"
                min={1}
                max={120}
                value={speed}
                onChange={e => setSpeed(Number(e.target.value))}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default React.memo(TimeSlider);
