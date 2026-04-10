import React from 'react';
import { VehicleSnapshot } from '../types';
import { getDelayDisplay } from '../vehicleProcessor';

interface Props {
  snapshot: VehicleSnapshot;
}

function formatReportTime(serverTime: number, secsSinceReport: number): string {
  const reportedTime = new Date(serverTime - secsSinceReport * 1000);
  const month = String(reportedTime.getMonth() + 1).padStart(2, '0');
  const day = String(reportedTime.getDate()).padStart(2, '0');
  const hours = String(reportedTime.getHours()).padStart(2, '0');
  const mins = String(reportedTime.getMinutes()).padStart(2, '0');
  const secs = String(reportedTime.getSeconds()).padStart(2, '0');
  return `${month}/${day} ${hours}:${mins}:${secs}`;
}

function formatUpdatedAgo(secsSinceReport: number): string {
  if (secsSinceReport > 2 * 60 * 60) {
    return formatReportTime(Date.now(), 0); // fallback
  } else if (secsSinceReport > 60 * 60) {
    return `${Math.round(secsSinceReport / 3600)} hours ago`;
  } else if (secsSinceReport > 5 * 60) {
    return `${Math.round(secsSinceReport / 60)} minutes ago`;
  } else {
    return `${secsSinceReport} seconds ago`;
  }
}

const BusDetailsPopup: React.FC<Props> = ({ snapshot }) => {
  const delay = getDelayDisplay(snapshot.delaySecs);
  const isScheduled = snapshot.source === 'scheduled';

  return (
    <div className="vehicle-popup">
      <div className="popup-title">
        {snapshot.rid !== snapshot.vid ? snapshot.rid : 'Unknown Route'}
      </div>

      {!isScheduled && (
        <p style={{ color: delay.color, fontWeight: 600, margin: '4px 0' }}>
          {delay.text}
        </p>
      )}
      {isScheduled && (
        <p style={{ color: '#1d2164', fontStyle: 'italic', margin: '4px 0' }}>
          Scheduled Position
        </p>
      )}

      <p><b>Vehicle ID: </b>{snapshot.vid}</p>
      <p><b>Trip: </b>{snapshot.tripId || 'N/A'}</p>
      <p><b>Heading: </b>{Math.round(snapshot.heading)}&deg;</p>

      {snapshot.scheduledDistanceAlongRoute > 0 && (
        <p>
          <b>Distance: </b>
          {Math.round(snapshot.actualDistanceAlongRoute)}m actual,{' '}
          {Math.round(snapshot.scheduledDistanceAlongRoute)}m scheduled
        </p>
      )}

      {!isScheduled && snapshot.secsSinceReport != null && (
        <p>
          <b>Updated </b>
          {formatUpdatedAgo(snapshot.secsSinceReport)}
        </p>
      )}
    </div>
  );
};

export default React.memo(BusDetailsPopup);
