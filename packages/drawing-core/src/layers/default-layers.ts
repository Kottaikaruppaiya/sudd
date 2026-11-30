import type { DrawingLayerConfig } from '@orvexa/shared-types';

export function createDefaultLayers(): DrawingLayerConfig[] {
  return [
    { id: 'plot-boundary', name: 'Plot Boundary', dxfName: 'A_PLOT_BNDRY', color: '#0ea5e9', visible: true, locked: true },
    { id: 'setbacks', name: 'Setbacks & Envelope', dxfName: 'A_SETBACK', color: '#f59e0b', visible: true, locked: true },
    { id: 'external-walls', name: 'External Walls', dxfName: 'A_WALL_EXT', color: '#f8fafc', visible: true, locked: false },
    { id: 'internal-walls', name: 'Internal Walls', dxfName: 'A_WALL_INT', color: '#cbd5e1', visible: true, locked: false },
    { id: 'doors', name: 'Doors', dxfName: 'A_DOOR', color: '#38bdf8', visible: true, locked: false },
    { id: 'windows', name: 'Windows', dxfName: 'A_WINDOW', color: '#22d3ee', visible: true, locked: false },
    { id: 'dimensions', name: 'Dimensions', dxfName: 'A_DIM', color: '#a3e635', visible: true, locked: false },
    { id: 'room-labels', name: 'Room Labels', dxfName: 'A_ROOM_LBL', color: '#e2e8f0', visible: true, locked: false },
    { id: 'staircases', name: 'Staircases', dxfName: 'A_STAIR', color: '#c084fc', visible: true, locked: false },
    { id: 'lifts', name: 'Lift Shafts', dxfName: 'A_LIFT', color: '#f472b6', visible: true, locked: false },
    { id: 'structural-columns', name: 'Column Grid (Coord.)', dxfName: 'S_COL', color: '#fbbf24', visible: true, locked: false },
    { id: 'furniture', name: 'Furniture', dxfName: 'A_FURN', color: '#94a3b8', visible: true, locked: false },
    { id: 'drainage', name: 'Drainage', dxfName: 'C_DRAIN', color: '#2dd4bf', visible: true, locked: false },
    { id: 'electrical-annotations', name: 'Electrical Annotations', dxfName: 'E_ANNOT', color: '#fb7185', visible: true, locked: false },
    { id: 'site-elements', name: 'Site Elements', dxfName: 'A_SITE', color: '#4ade80', visible: true, locked: false },
  ];
}
