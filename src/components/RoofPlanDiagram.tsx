import { useMemo } from 'react';
import type { LatLng, PanelBox } from '../types/solar';
import { PANEL_COLOUR } from '../engine/solarPhysics';

interface RoofPlanDiagramProps {
  polygon: LatLng[];
  panels: PanelBox[];
  className?: string;
}

const PADDING_M = 4.5;

/**
 * Top-down roof plan: the drawn roof outline with every panel footprint drawn to scale.
 * Longitude is compressed by cos(latitude) so the roof keeps its real shape.
 */
export function RoofPlanDiagram({ polygon, panels, className = '' }: RoofPlanDiagramProps) {
  const plan = useMemo(() => {
    if (polygon.length < 3) return null;

    const lats = polygon.map((point) => point.lat);
    const lngs = polygon.map((point) => point.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const midLat = (minLat + maxLat) / 2;

    const latMetres = 111_132;
    const lngMetres = 111_320 * Math.cos((midLat * Math.PI) / 180);
    const width = Math.max(1, (maxLng - minLng) * lngMetres);
    const height = Math.max(1, (maxLat - minLat) * latMetres);

    const toX = (lng: number) => (lng - minLng) * lngMetres;
    const toY = (lat: number) => (maxLat - lat) * latMetres;

    const outline = polygon.map((point) => `${toX(point.lng).toFixed(2)},${toY(point.lat).toFixed(2)}`).join(' ');
    const panelPaths = panels.map((panel) =>
      panel.ring.map(([lat, lng]) => `${toX(lng).toFixed(2)},${toY(lat).toFixed(2)}`).join(' '),
    );

    return { width, height, outline, panelPaths };
  }, [polygon, panels]);

  if (!plan) return null;

  const viewBox = `${-PADDING_M} ${-PADDING_M} ${plan.width + PADDING_M * 2} ${plan.height + PADDING_M * 2}`;
  const scaleBarM = plan.width > 30 ? 10 : 5;

  return (
    <div className={`relative ${className}`}>
      <svg
        viewBox={viewBox}
        className="h-full w-full"
        role="img"
        aria-label={`Roof plan with ${panels.length} panels`}
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <pattern id="roof-grid" width="1" height="1" patternUnits="userSpaceOnUse">
            <rect width="1" height="1" fill="rgba(212,180,106,0.04)" />
          </pattern>
        </defs>

        <polygon points={plan.outline} fill="url(#roof-grid)" stroke={PANEL_COLOUR} strokeWidth={1.6} strokeOpacity={0.85} vectorEffect="non-scaling-stroke" />

        {plan.panelPaths.map((points, index) => (
          <polygon
            key={index}
            points={points}
            fill={PANEL_COLOUR}
            fillOpacity={0.78}
            stroke="#0E1713"
            strokeWidth={0.5}
            strokeOpacity={0.55}
            vectorEffect="non-scaling-stroke"
          />
        ))}

        <g transform={`translate(${plan.width + 2.5} 9)`}>
          <path d="M 0 7 L 0 1" stroke="#8FA197" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <path d="M -2 -0.6 L 0 -3.4 L 2 -0.6" fill="none" stroke="#8FA197" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <text x={0} y={-4.4} textAnchor="middle" fontSize={3} fill="#8FA197">
            N
          </text>
        </g>

        <g transform={`translate(0 ${plan.height + 2.6})`}>
          <path d={`M 0 0 H ${scaleBarM}`} stroke="#8FA197" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <text x={scaleBarM + 1.4} y={1.1} fontSize={3} fill="#8FA197">
            {scaleBarM} m
          </text>
        </g>
      </svg>
    </div>
  );
}

export default RoofPlanDiagram;
