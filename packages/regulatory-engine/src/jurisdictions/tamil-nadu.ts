import type { RegulatoryRuleRecord } from '@orvexa/shared-types';

export interface JurisdictionDefinition {
  id: string;
  state: string;
  localAuthority: string;
  jurisdiction: string;
  districts: string[];
  notes: string;
}

export const TAMIL_NADU_JURISDICTIONS: JurisdictionDefinition[] = [
  {
    id: 'tn-cmda',
    state: 'Tamil Nadu',
    localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
    jurisdiction: 'Chennai Metropolitan Area',
    districts: ['Chennai', 'Thiruvallur', 'Chengalpattu', 'Kancheepuram'],
    notes:
      'Rules must reference TNCDBR 2019 (Tamil Nadu Combined Development and Building Rules) and be verified by Super Admin before compliance evaluation.',
  },
  {
    id: 'tn-dtcp-corp',
    state: 'Tamil Nadu',
    localAuthority: 'DTCP — Municipal Corporation',
    jurisdiction: 'Tamil Nadu Municipal Corporations (Non-CMDA)',
    districts: ['Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem', 'Tirunelveli', 'Erode', 'Vellore', 'Thanjavur'],
    notes:
      'Requires verified TNCDBR 2019 / local corporation setback & FSI parameters configured by Super Admin.',
  },
  {
    id: 'tn-dtcp-panchayat',
    state: 'Tamil Nadu',
    localAuthority: 'DTCP — Town / Village Panchayat',
    jurisdiction: 'Tamil Nadu Panchayat & Rural Planning',
    districts: ['All Other TN Districts'],
    notes:
      'Requires verified local authority setback, plot-width, and road-width rules before certifying compliance checks.',
  },
];

/**
 * Initial starter rule templates for Tamil Nadu jurisdictions.
 * IMPORTANT: All seeded rules start with verificationStatus = 'UNVERIFIED' and numericValue = 0
 * so no unverified regulatory values are ever fabricated or treated as legal compliance.
 * Super Admin must enter/verify official source-backed values in the Regulatory Rules module.
 */
export function buildUnverifiedTamilNaduRuleTemplates(nowIso: string): RegulatoryRuleRecord[] {
  const templates: Array<{
    id: string;
    code: string;
    title: string;
    localAuthority: string;
    jurisdiction: string;
    category: RegulatoryRuleRecord['category'];
    formulaType: 'FIXED_MM' | 'PERCENTAGE' | 'RATIO' | 'INTEGER';
    unit: string;
    sourceDocument: string;
  }> = [
    {
      id: 'rule-tn-cmda-front-setback',
      code: 'TN-CMDA-FSB-01',
      title: 'CMDA Front Setback (Non-High Rise Residential)',
      localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
      jurisdiction: 'Chennai Metropolitan Area',
      category: 'FRONT_SETBACK',
      formulaType: 'FIXED_MM',
      unit: 'mm',
      sourceDocument: 'TNCDBR 2019 — Pending Super Admin verification',
    },
    {
      id: 'rule-tn-cmda-rear-setback',
      code: 'TN-CMDA-RSB-01',
      title: 'CMDA Rear Setback (Non-High Rise Residential)',
      localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
      jurisdiction: 'Chennai Metropolitan Area',
      category: 'REAR_SETBACK',
      formulaType: 'FIXED_MM',
      unit: 'mm',
      sourceDocument: 'TNCDBR 2019 — Pending Super Admin verification',
    },
    {
      id: 'rule-tn-cmda-side-setback',
      code: 'TN-CMDA-SSB-01',
      title: 'CMDA Side Setback (Non-High Rise Residential)',
      localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
      jurisdiction: 'Chennai Metropolitan Area',
      category: 'SIDE_SETBACK',
      formulaType: 'FIXED_MM',
      unit: 'mm',
      sourceDocument: 'TNCDBR 2019 — Pending Super Admin verification',
    },
    {
      id: 'rule-tn-cmda-fsi',
      code: 'TN-CMDA-FSI-01',
      title: 'CMDA Permissible Floor Space Index (FSI)',
      localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
      jurisdiction: 'Chennai Metropolitan Area',
      category: 'FSI_FAR',
      formulaType: 'RATIO',
      unit: 'ratio',
      sourceDocument: 'TNCDBR 2019 — Pending Super Admin verification',
    },
    {
      id: 'rule-tn-cmda-coverage',
      code: 'TN-CMDA-GC-01',
      title: 'CMDA Maximum Ground Coverage',
      localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
      jurisdiction: 'Chennai Metropolitan Area',
      category: 'GROUND_COVERAGE',
      formulaType: 'PERCENTAGE',
      unit: '%',
      sourceDocument: 'TNCDBR 2019 — Pending Super Admin verification',
    },
    {
      id: 'rule-tn-dtcp-corp-front-setback',
      code: 'TN-DTCP-CORP-FSB-01',
      title: 'DTCP Corporation Front Setback (Non-High Rise Residential)',
      localAuthority: 'DTCP — Municipal Corporation',
      jurisdiction: 'Tamil Nadu Municipal Corporations (Non-CMDA)',
      category: 'FRONT_SETBACK',
      formulaType: 'FIXED_MM',
      unit: 'mm',
      sourceDocument: 'TNCDBR 2019 — Pending Super Admin verification',
    },
    {
      id: 'rule-tn-dtcp-corp-rear-setback',
      code: 'TN-DTCP-CORP-RSB-01',
      title: 'DTCP Corporation Rear Setback (Non-High Rise Residential)',
      localAuthority: 'DTCP — Municipal Corporation',
      jurisdiction: 'Tamil Nadu Municipal Corporations (Non-CMDA)',
      category: 'REAR_SETBACK',
      formulaType: 'FIXED_MM',
      unit: 'mm',
      sourceDocument: 'TNCDBR 2019 — Pending Super Admin verification',
    },
    {
      id: 'rule-tn-dtcp-corp-side-setback',
      code: 'TN-DTCP-CORP-SSB-01',
      title: 'DTCP Corporation Side Setback (Non-High Rise Residential)',
      localAuthority: 'DTCP — Municipal Corporation',
      jurisdiction: 'Tamil Nadu Municipal Corporations (Non-CMDA)',
      category: 'SIDE_SETBACK',
      formulaType: 'FIXED_MM',
      unit: 'mm',
      sourceDocument: 'TNCDBR 2019 — Pending Super Admin verification',
    },
    {
      id: 'rule-tn-dtcp-corp-fsi',
      code: 'TN-DTCP-CORP-FSI-01',
      title: 'DTCP Corporation Permissible Floor Space Index (FSI)',
      localAuthority: 'DTCP — Municipal Corporation',
      jurisdiction: 'Tamil Nadu Municipal Corporations (Non-CMDA)',
      category: 'FSI_FAR',
      formulaType: 'RATIO',
      unit: 'ratio',
      sourceDocument: 'TNCDBR 2019 — Pending Super Admin verification',
    },
    {
      id: 'rule-tn-dtcp-pan-front-setback',
      code: 'TN-DTCP-PAN-FSB-01',
      title: 'DTCP Panchayat Front Setback (Non-High Rise Residential)',
      localAuthority: 'DTCP — Town / Village Panchayat',
      jurisdiction: 'Tamil Nadu Panchayat & Rural Planning',
      category: 'FRONT_SETBACK',
      formulaType: 'FIXED_MM',
      unit: 'mm',
      sourceDocument: 'TNCDBR 2019 — Pending Super Admin verification',
    },
    {
      id: 'rule-tn-dtcp-pan-rear-setback',
      code: 'TN-DTCP-PAN-RSB-01',
      title: 'DTCP Panchayat Rear Setback (Non-High Rise Residential)',
      localAuthority: 'DTCP — Town / Village Panchayat',
      jurisdiction: 'Tamil Nadu Panchayat & Rural Planning',
      category: 'REAR_SETBACK',
      formulaType: 'FIXED_MM',
      unit: 'mm',
      sourceDocument: 'TNCDBR 2019 — Pending Super Admin verification',
    },
    {
      id: 'rule-tn-dtcp-pan-side-setback',
      code: 'TN-DTCP-PAN-SSB-01',
      title: 'DTCP Panchayat Side Setback (Non-High Rise Residential)',
      localAuthority: 'DTCP — Town / Village Panchayat',
      jurisdiction: 'Tamil Nadu Panchayat & Rural Planning',
      category: 'SIDE_SETBACK',
      formulaType: 'FIXED_MM',
      unit: 'mm',
      sourceDocument: 'TNCDBR 2019 — Pending Super Admin verification',
    },
    {
      id: 'rule-tn-dtcp-pan-fsi',
      code: 'TN-DTCP-PAN-FSI-01',
      title: 'DTCP Panchayat Permissible Floor Space Index (FSI)',
      localAuthority: 'DTCP — Town / Village Panchayat',
      jurisdiction: 'Tamil Nadu Panchayat & Rural Planning',
      category: 'FSI_FAR',
      formulaType: 'RATIO',
      unit: 'ratio',
      sourceDocument: 'TNCDBR 2019 — Pending Super Admin verification',
    },
  ];

  return templates.map((t) => {
    const versionId = `${t.id}-v1`;
    return {
      id: t.id,
      code: t.code,
      title: t.title,
      state: 'Tamil Nadu',
      district: null,
      localAuthority: t.localAuthority,
      jurisdiction: t.jurisdiction,
      category: t.category,
      buildingCategory: 'ALL',
      plotCategory: 'Residential',
      activeVersionId: versionId,
      versions: [
        {
          id: versionId,
          ruleId: t.id,
          versionNumber: 1,
          effectiveDate: '2019-02-04',
          sourceDocument: t.sourceDocument,
          applicabilityConditions: {},
          formulaType: t.formulaType,
          numericValue: 0,
          unit: t.unit,
          verificationStatus: 'UNVERIFIED',
          reviewerName: null,
          reviewedAt: null,
          notes:
            'Awaiting official value entry and verification by Super Admin against Tamil Nadu Combined Development and Building Rules.',
          createdAt: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  });
}
