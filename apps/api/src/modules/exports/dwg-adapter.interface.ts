export interface DwgConversionResult {
  supported: false;
  status: 'AWAITING_EXTERNAL_INTEGRATION';
  recommendedAdapters: string[];
  message: string;
}

export interface DwgInteroperabilityAdapter {
  convertDxfToDwg(dxfContent: string): Promise<DwgConversionResult>;
}

export class PendingDwgInteroperabilityAdapter implements DwgInteroperabilityAdapter {
  async convertDxfToDwg(_dxfContent: string): Promise<DwgConversionResult> {
    return {
      supported: false,
      status: 'AWAITING_EXTERNAL_INTEGRATION',
      recommendedAdapters: [
        'Open Design Alliance (ODA) Drawings SDK / File Converter',
        'AutoCAD Platform Services (APS) Design Automation API',
        'LibreDWG CLI (GPLv3 — requires isolated worker process on Linux VPS)',
      ],
      message:
        'Native .dwg export is not enabled in this runtime. Export standards-compliant .dxf (AC1015) or attach a licensed ODA/LibreDWG converter on VPS.',
    };
  }
}

export const dwgAdapter = new PendingDwgInteroperabilityAdapter();
