import React, { useMemo, useState, useCallback } from 'react';
import { VehicleSnapshot } from '../types';

interface Props {
  allSnapshots: VehicleSnapshot[];
  selectedVehicleIDs: string[];
  setSelectedVehicleIDs: (ids: string[]) => void;
}

const VehicleFilter: React.FC<Props> = ({ allSnapshots, selectedVehicleIDs, setSelectedVehicleIDs }) => {
  const [inputValue, setInputValue] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);

  // Get unique vehicle IDs from live snapshots
  const vehicleOptions = useMemo(() => {
    const vids = new Set<string>();
    for (const s of allSnapshots) {
      if (s.source === 'live' && s.vid) vids.add(s.vid);
    }
    return [...vids].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [allSnapshots]);

  // Filter options by input
  const filteredOptions = useMemo(() => {
    if (!inputValue) return vehicleOptions.slice(0, 20);
    return vehicleOptions.filter(v => v.includes(inputValue)).slice(0, 20);
  }, [vehicleOptions, inputValue]);

  const addVehicle = useCallback((vid: string) => {
    if (!selectedVehicleIDs.includes(vid)) {
      setSelectedVehicleIDs([...selectedVehicleIDs, vid]);
    }
    setInputValue('');
    setShowDropdown(false);
  }, [selectedVehicleIDs, setSelectedVehicleIDs]);

  const removeVehicle = useCallback((vid: string) => {
    setSelectedVehicleIDs(selectedVehicleIDs.filter(v => v !== vid));
  }, [selectedVehicleIDs, setSelectedVehicleIDs]);

  return (
    <div className="vehicle-filter">
      {/* Selected vehicle tags */}
      {selectedVehicleIDs.length > 0 && (
        <div className="vehicle-tags">
          {selectedVehicleIDs.map(vid => (
            <span key={vid} className="vehicle-tag">
              {vid}
              <button onClick={() => removeVehicle(vid)}>&times;</button>
            </span>
          ))}
          <button className="clear-all-btn" onClick={() => setSelectedVehicleIDs([])}>
            Clear all
          </button>
        </div>
      )}

      {/* Search input */}
      <div className="vehicle-search" style={{ position: 'relative' }}>
        <input
          type="text"
          placeholder="Filter by vehicle ID..."
          value={inputValue}
          onChange={e => { setInputValue(e.target.value); setShowDropdown(true); }}
          onFocus={() => setShowDropdown(true)}
          onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
          style={{
            width: '100%', padding: '6px 10px', borderRadius: 4,
            border: '1px solid #ccc', fontSize: 13,
          }}
        />
        {showDropdown && filteredOptions.length > 0 && (
          <div className="vehicle-dropdown">
            {filteredOptions.map(vid => (
              <div
                key={vid}
                className={`vehicle-option ${selectedVehicleIDs.includes(vid) ? 'selected' : ''}`}
                onMouseDown={() => addVehicle(vid)}
              >
                {vid}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default React.memo(VehicleFilter);
