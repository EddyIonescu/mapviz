import React, { useState } from 'react';
import { VehicleSnapshot, VehicleStatus } from '../types';
import { getVehicleStatus, formatDelay } from '../vehicleProcessor';

interface Props {
  title: string;
  status: VehicleStatus;
  snapshots: VehicleSnapshot[];
  onVehicleClick?: (vid: string) => void;
}

const BusBox: React.FC<Props> = ({ title, status, snapshots, onVehicleClick }) => {
  const [expanded, setExpanded] = useState(false);

  // Only count live vehicles for status boxes (scheduled ghosts shouldn't appear in lists)
  const filtered = snapshots.filter(s => {
    if (status === 'missing') {
      // Missing = scheduled trips with no live vehicle (dashed-blue)
      return s.source === 'scheduled' && s.iconType === 'cursor-dashed-blue';
    }
    // All other statuses come from live vehicles only
    return s.source === 'live' && getVehicleStatus(s) === status;
  });

  // Sort: early by most early first, late by most late first
  filtered.sort((a, b) => {
    const delayA = a.delaySecs ?? 0;
    const delayB = b.delaySecs ?? 0;
    if (status === 'early') return delayA - delayB; // most negative first
    return delayB - delayA; // most positive first
  });

  return (
    <div className={`bus-box ${status === 'onTime' ? 'on-time' : status}`}>
      <div className="bus-box-header" onClick={() => setExpanded(!expanded)}>
        <h3>{title}</h3>
        <span className="bus-box-count">{filtered.length}</span>
      </div>
      {expanded && filtered.length > 0 && (
        <div className="bus-box-list">
          <table>
            <thead>
              <tr>
                {status !== 'missing' && status !== 'unscheduled' && <th>Delay</th>}
                <th>Bus #</th>
                <th>Route</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 50).map(snap => (
                <tr key={snap.vid} onClick={() => onVehicleClick?.(snap.vid)}>
                  {status !== 'missing' && status !== 'unscheduled' && (
                    <td>{formatDelay(snap)}</td>
                  )}
                  <td>{snap.vid}</td>
                  <td>{snap.rid}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default React.memo(BusBox);
