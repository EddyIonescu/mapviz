import React from 'react';
import { VehicleSnapshot, VehicleStatus } from '../types';
import { getVehicleStatus } from '../vehicleProcessor';

interface Props {
  snapshots: VehicleSnapshot[];
}

const STATUS_COLORS: Record<VehicleStatus, string> = {
  early: '#dc3545',
  late: '#ffc107',
  onTime: '#198754',
  missing: '#0dcaf0',
  unscheduled: '#6c757d',
};

const VehicleStatusDistribution: React.FC<Props> = ({ snapshots }) => {
  const counts = { early: 0, late: 0, onTime: 0, missing: 0, unscheduled: 0 };

  for (const snap of snapshots) {
    const status = getVehicleStatus(snap);
    // Count live vehicles for early/late/onTime, scheduled missing (dashed-blue) for missing
    if (snap.source === 'live' && (status === 'early' || status === 'late' || status === 'onTime')) {
      counts[status]++;
    } else if (snap.source === 'scheduled' && snap.iconType === 'cursor-dashed-blue') {
      counts.missing++;
    } else if (snap.source === 'live' && status === 'unscheduled') {
      counts.unscheduled++;
    }
  }

  const classified = counts.early + counts.late + counts.onTime + counts.missing;
  if (classified === 0) return null;

  const pct = (n: number) => classified > 0 ? Math.round((n / classified) * 100) : 0;

  return (
    <div className="status-distribution">
      <h3>OTP Status</h3>
      <div className="status-percentages">
        <span>Early: <strong style={{ color: STATUS_COLORS.early }}>{pct(counts.early)}%</strong></span>
        <span>Late: <strong style={{ color: STATUS_COLORS.late }}>{pct(counts.late)}%</strong></span>
        <span>On-Time: <strong style={{ color: STATUS_COLORS.onTime }}>{pct(counts.onTime)}%</strong></span>
        <span>Missing: <strong style={{ color: STATUS_COLORS.missing }}>{pct(counts.missing)}%</strong></span>
      </div>
      <div className="distribution-bar">
        {pct(counts.early) > 0 && (
          <div style={{ width: `${pct(counts.early)}%`, backgroundColor: STATUS_COLORS.early, height: '100%' }}
            title={`Early: ${counts.early}`} />
        )}
        {pct(counts.late) > 0 && (
          <div style={{ width: `${pct(counts.late)}%`, backgroundColor: STATUS_COLORS.late, height: '100%' }}
            title={`Late: ${counts.late}`} />
        )}
        {pct(counts.onTime) > 0 && (
          <div style={{ width: `${pct(counts.onTime)}%`, backgroundColor: STATUS_COLORS.onTime, height: '100%' }}
            title={`On-Time: ${counts.onTime}`} />
        )}
        {pct(counts.missing) > 0 && (
          <div style={{ width: `${pct(counts.missing)}%`, backgroundColor: STATUS_COLORS.missing, height: '100%' }}
            title={`Missing: ${counts.missing}`} />
        )}
      </div>
      <div className="status-total">
        Total: {classified} classified, {counts.unscheduled} unscheduled
      </div>
    </div>
  );
};

export default React.memo(VehicleStatusDistribution);
