import React from 'react';
import BusGreen from '../assets/cursor-green.png';
import BusYellow from '../assets/cursor-yellow.png';
import BusRed from '../assets/cursor-red.png';
import BusGray from '../assets/cursor-gray-1.png';
import BusDashedGray from '../assets/cursor-dashed-gray.png';

function IconEntry({ element, text }: { element: string; text: string }) {
  return (
    <div className="legend-entry">
      <img src={element} alt={text} width={18} height={18} />
      <span>{text}</span>
    </div>
  );
}

function DotEntry({ color, text }: { color: string; text: string }) {
  return (
    <div className="legend-entry">
      <svg width={18} height={18}><circle cx={9} cy={9} r={6} fill={color} stroke={color} strokeOpacity={0.8} strokeWidth={1} /></svg>
      <span>{text}</span>
    </div>
  );
}

const BusLegend: React.FC = () => {
  return (
    <div className="legend-card">
      <h3>Bus Legend</h3>
      <IconEntry element={BusRed} text="Early" />
      <IconEntry element={BusGreen} text="On Time" />
      <IconEntry element={BusYellow} text="Late" />
      <IconEntry element={BusGray} text="Unscheduled / Deadheading" />
      <IconEntry element={BusDashedGray} text="Scheduled position (has vehicle)" />
      <DotEntry color="rgb(50,140,255)" text="Missing (no GTFS-RT vehicle)" />
    </div>
  );
};

export default React.memo(BusLegend);
