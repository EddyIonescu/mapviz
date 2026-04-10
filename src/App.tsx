import { useState } from 'react';
import agenciesData from './agencies.json';
import { AgencyConfig } from './types';
import PlaybackMap from './components/PlaybackMap';

const agencies = agenciesData as Record<string, AgencyConfig>;

function App() {
  const [selectedAgency, setSelectedAgency] = useState<string>('brampton');
  const agencyConfig = agencies[selectedAgency];

  return (
    <div className="app-container">
      <div className="header">
        <h1>MapViz Playback</h1>
        <select
          value={selectedAgency}
          onChange={e => setSelectedAgency(e.target.value)}
        >
          {Object.entries(agencies).map(([id, config]) => (
            <option key={id} value={id}>
              {config.longName} ({config.shortName})
            </option>
          ))}
        </select>
      </div>
      <div className="main-content">
        <PlaybackMap
          key={selectedAgency}
          agencyId={selectedAgency}
          agencyConfig={agencyConfig}
        />
      </div>
    </div>
  );
}

export default App;
