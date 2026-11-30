import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  buildRectangularPlotVertices,
  buildTrapezoidalPlotVertices,
  toMm,
  validatePlotGeometry,
} from '@orvexa/geometry-engine';
import { buildUnverifiedTamilNaduRuleTemplates } from '@orvexa/regulatory-engine';
import { createDefaultVastuProfile } from '@orvexa/design-contracts';
import { DEFAULT_ESTIMATION_RATES } from '@orvexa/drawing-core';
import type {
  AuditLogRecord,
  BackgroundJobRecord,
  BuildingRequirementsData,
  DesignAlternativeRecord,
  DrawingDocument,
  DrawingSheetRecord,
  DrawingVersionRecord,
  GeneratedFileRecord,
  ImportedSourceFileRecord,
  PlotData,
  ProjectDocumentRecord,
  ProjectImportRecord,
  ProjectRecord,
  ProjectRevisionRecord,
  RegulatoryRuleRecord,
  SiteAnalysisResultData,
  SystemConfigRecord,
  UserRole,
  ValidationResultData,
  VastuProfileData,
} from '@orvexa/shared-types';
import { env } from '../../config/env.ts';
import { hashPassword } from '../../modules/auth/auth.crypto.ts';

export interface StoredUserRecord {
  id: string;
  email: string;
  fullName: string;
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface StoredFileEntry extends GeneratedFileRecord {
  storagePath: string;
}

export interface StoredProjectDocument extends ProjectDocumentRecord {
  storagePath: string;
}

export interface PasswordResetRequestRecord {
  id: string;
  userId: string;
  email: string;
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
}

export interface StoredImportedSourceFile extends ImportedSourceFileRecord {
  storagePath: string;
}

export interface RuntimeDatabaseState {
  users: StoredUserRecord[];
  passwordResets: PasswordResetRequestRecord[];
  auditLogs: AuditLogRecord[];
  projects: ProjectRecord[];
  projectRevisions: ProjectRevisionRecord[];
  projectDocuments: Record<string, StoredProjectDocument[]>;
  importedFiles: StoredImportedSourceFile[];
  projectImports: ProjectImportRecord[];
  drawingSheets: Record<string, DrawingSheetRecord[]>;
  plots: Record<string, PlotData>;
  requirements: Record<string, BuildingRequirementsData>;
  vastuProfiles: Record<string, VastuProfileData>;
  siteAnalyses: Record<string, SiteAnalysisResultData>;
  regulatoryRules: RegulatoryRuleRecord[];
  designs: Record<string, DesignAlternativeRecord[]>;
  drawings: Record<string, DrawingDocument[]>;
  drawingVersions: Record<string, DrawingVersionRecord[]>;
  validations: Record<string, ValidationResultData[]>;
  backgroundJobs: BackgroundJobRecord[];
  files: StoredFileEntry[];
  systemConfig: SystemConfigRecord;
  metrics: {
    designGenerationRequests: number;
    aiTimingsMs: number[];
    geometryTimingsMs: number[];
    exportTimingsMs: number[];
    apiErrorsCount: number;
  };
}

function createSeededState(): RuntimeDatabaseState {
  const now = new Date().toISOString();

  const superAdminId = '10000000-0000-4000-8000-000000000001';
  const admin1Id = '10000000-0000-4000-8000-000000000002';
  const admin2Id = '10000000-0000-4000-8000-000000000003';
  const admin3Id = '10000000-0000-4000-8000-000000000004';
  const admin4Id = '10000000-0000-4000-8000-000000000005';
  const admin5Id = '10000000-0000-4000-8000-000000000006';

  const users: StoredUserRecord[] = [
    {
      id: superAdminId,
      email: 'superadmin@orvexa.in',
      fullName: 'Karthik Subramanian (Principal Architect)',
      passwordHash: hashPassword('OrvexaAdmin!2026'),
      role: 'SUPER_ADMIN',
      isActive: true,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: null,
    },
    {
      id: admin1Id,
      email: 'admin1@orvexa.in',
      fullName: 'Priya Venkatesh',
      passwordHash: hashPassword('OrvexaPlan!2026'),
      role: 'ADMIN',
      isActive: true,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: null,
    },
    {
      id: admin2Id,
      email: 'admin2@orvexa.in',
      fullName: 'Aravind Natarajan',
      passwordHash: hashPassword('OrvexaPlan!2026'),
      role: 'ADMIN',
      isActive: true,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: null,
    },
    {
      id: admin3Id,
      email: 'admin3@orvexa.in',
      fullName: 'Divya Chandrasekhar',
      passwordHash: hashPassword('OrvexaPlan!2026'),
      role: 'ADMIN',
      isActive: true,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: null,
    },
    {
      id: admin4Id,
      email: 'admin4@orvexa.in',
      fullName: 'Senthil Murugan',
      passwordHash: hashPassword('OrvexaPlan!2026'),
      role: 'ADMIN',
      isActive: true,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: null,
    },
    {
      id: admin5Id,
      email: 'admin5@orvexa.in',
      fullName: 'Meenakshi Sundaram',
      passwordHash: hashPassword('OrvexaPlan!2026'),
      role: 'ADMIN',
      isActive: true,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: null,
    },
  ];

  // Sample Project 1: 30ft x 40ft Chennai Residential Villa
  const proj1Id = '20000000-0000-4000-8000-000000000001';
  const p1Width = toMm(30, 'ft');
  const p1Depth = toMm(40, 'ft');
  const p1Verts = buildRectangularPlotVertices(p1Width, p1Depth);
  const p1Sides: PlotData['boundarySides'] = [
    {
      id: 'p1-s0',
      edgeIndex: 0,
      label: 'Front (South Road)',
      classification: 'PUBLIC_ROAD',
      enteredLengthMm: p1Width,
      computedLengthMm: p1Width,
      isRoadFacing: true,
      road: {
        widthMm: toMm(30, 'ft'),
        displayWidth: 30,
        displayUnit: 'ft',
        direction: 'S',
        roadLevelOffsetMm: -300,
        hasStormwaterDrain: true,
        accessNotes: '30 ft bituminous corporation street with side SWD.',
      },
      neighbor: null,
    },
    {
      id: 'p1-s1',
      edgeIndex: 1,
      label: 'East Side',
      classification: 'NEIGHBOR_BUILDING',
      enteredLengthMm: p1Depth,
      computedLengthMm: p1Depth,
      isRoadFacing: false,
      road: null,
      neighbor: {
        buildingPresent: true,
        estimatedHeightMm: 6400,
        distanceFromBoundaryMm: 1500,
        obstructionNotes: 'G+1 residential neighbor with east compound.',
        knownWindowFacingBoundary: true,
      },
    },
    {
      id: 'p1-s2',
      edgeIndex: 2,
      label: 'Rear (North)',
      classification: 'VACANT_LAND',
      enteredLengthMm: p1Width,
      computedLengthMm: p1Width,
      isRoadFacing: false,
      road: null,
      neighbor: null,
    },
    {
      id: 'p1-s3',
      edgeIndex: 3,
      label: 'West Side',
      classification: 'NEIGHBOR_BUILDING',
      enteredLengthMm: p1Depth,
      computedLengthMm: p1Depth,
      isRoadFacing: false,
      road: null,
      neighbor: {
        buildingPresent: true,
        estimatedHeightMm: 3400,
        distanceFromBoundaryMm: 1200,
        obstructionNotes: 'Single-storey structure.',
        knownWindowFacingBoundary: false,
      },
    },
  ];

  // Sample Project 2: Irregular Trapezoidal Plot in Coimbatore
  const proj2Id = '20000000-0000-4000-8000-000000000002';
  const p2Trap = buildTrapezoidalPlotVertices(12500, 10800, 16500, 16500);
  const p2Sides: PlotData['boundarySides'] = [
    {
      id: 'p2-s0',
      edgeIndex: 0,
      label: 'Front (East Road)',
      classification: 'PUBLIC_ROAD',
      enteredLengthMm: 12500,
      computedLengthMm: 12500,
      isRoadFacing: true,
      road: {
        widthMm: 12000,
        displayWidth: 12,
        displayUnit: 'm',
        direction: 'E',
        roadLevelOffsetMm: -150,
        hasStormwaterDrain: true,
        accessNotes: '12m DTCP approved layout road.',
      },
      neighbor: null,
    },
    {
      id: 'p2-s1',
      edgeIndex: 1,
      label: 'North Side',
      classification: 'PUBLIC_ROAD',
      enteredLengthMm: 16500,
      computedLengthMm: 16500,
      isRoadFacing: true,
      road: {
        widthMm: 9000,
        displayWidth: 9,
        displayUnit: 'm',
        direction: 'N',
        roadLevelOffsetMm: -150,
        hasStormwaterDrain: false,
        accessNotes: 'Corner plot secondary 9m street.',
      },
      neighbor: null,
    },
    {
      id: 'p2-s2',
      edgeIndex: 2,
      label: 'Rear (West)',
      classification: 'NEIGHBOR_BUILDING',
      enteredLengthMm: 10800,
      computedLengthMm: 10800,
      isRoadFacing: false,
      road: null,
      neighbor: {
        buildingPresent: true,
        estimatedHeightMm: 6200,
        distanceFromBoundaryMm: 1800,
        obstructionNotes: '',
        knownWindowFacingBoundary: false,
      },
    },
    {
      id: 'p2-s3',
      edgeIndex: 3,
      label: 'South Side',
      classification: 'OPEN_LAND',
      enteredLengthMm: 16500,
      computedLengthMm: 16500,
      isRoadFacing: false,
      road: null,
      neighbor: null,
    },
  ];

  const projects: ProjectRecord[] = [
    {
      id: proj1Id,
      code: 'ORV-TN-0001',
      name: 'Velachery Residence (30x40)',
      location: 'Velachery Main Road, Ward 178',
      state: 'Tamil Nadu',
      district: 'Chennai',
      localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
      jurisdictionId: 'tn-cmda',
      buildingType: 'DUPLEX',
      status: 'REQUIREMENTS_SET',
      assignedAdminId: admin1Id,
      assignedAdminName: 'Priya Venkatesh',
      createdByUserId: superAdminId,
      selectedDesignId: null,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: proj2Id,
      code: 'ORV-TN-0002',
      name: 'RS Puram Corner Villa',
      location: 'DB Road Extension, RS Puram',
      state: 'Tamil Nadu',
      district: 'Coimbatore',
      localAuthority: 'DTCP — Municipal Corporation',
      jurisdictionId: 'tn-dtcp-corp',
      buildingType: 'VILLA',
      status: 'PLOT_CONFIGURED',
      assignedAdminId: admin2Id,
      assignedAdminName: 'Aravind Natarajan',
      createdByUserId: superAdminId,
      selectedDesignId: null,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const req1: BuildingRequirementsData = {
    id: `req-${proj1Id}`,
    projectId: proj1Id,
    buildingType: 'DUPLEX',
    displayUnit: 'ft',
    totalFloors: 2,
    floorCapMode: env.defaultFloorCapMode,
    floors: [
      { level: 0, label: 'Ground Floor', floorHeightMm: 3000, isTerrace: false, hasLift: false, hasBalcony: false },
      { level: 1, label: 'First Floor', floorHeightMm: 3000, isTerrace: false, hasLift: false, hasBalcony: true },
    ],
    rooms: [
      { id: 'r1', type: 'LIVING', name: 'Living Hall', floorLevel: 0, quantity: 1, preferredWidthMm: 3600, preferredDepthMm: 4500, minWidthMm: 3000, minDepthMm: 3600, preferredOrientation: 'N', adjacentTo: ['DINING'], mandatory: true },
      { id: 'r2', type: 'KITCHEN', name: 'Kitchen', floorLevel: 0, quantity: 1, preferredWidthMm: 2700, preferredDepthMm: 3200, minWidthMm: 2200, minDepthMm: 2400, preferredOrientation: 'SE', adjacentTo: ['DINING', 'UTILITY'], mandatory: true },
      { id: 'r3', type: 'MASTER_BEDROOM', name: 'Master Bedroom', floorLevel: 0, quantity: 1, preferredWidthMm: 3600, preferredDepthMm: 4000, minWidthMm: 3000, minDepthMm: 3300, preferredOrientation: 'SW', adjacentTo: ['BATHROOM'], mandatory: true },
      { id: 'r4', type: 'STAIRCASE', name: 'Internal Staircase', floorLevel: 0, quantity: 1, preferredWidthMm: 2100, preferredDepthMm: 3600, minWidthMm: 1800, minDepthMm: 3000, preferredOrientation: 'S', adjacentTo: ['LIVING'], mandatory: true },
      { id: 'r5', type: 'BEDROOM', name: 'Bedroom 2', floorLevel: 1, quantity: 1, preferredWidthMm: 3300, preferredDepthMm: 3600, minWidthMm: 2800, minDepthMm: 3000, preferredOrientation: 'NW', adjacentTo: ['BATHROOM'], mandatory: true },
    ],
    includeStaircase: true,
    includeLift: false,
    includeCourtyard: true,
    includeLightWell: false,
    includeParking: true,
    naturalLanguageNotes: 'G+1 duplex residence with covered car parking, pooja niche, and good cross ventilation.',
    updatedAt: now,
  };

  return {
    users,
    passwordResets: [],
    auditLogs: [],
    projects,
    projectRevisions: [
      {
        id: crypto.randomUUID(),
        projectId: proj1Id,
        summary: 'Initial project seeded with 30x40 ft plot and G+1 duplex requirements.',
        actorUserId: superAdminId,
        actorName: 'Karthik Subramanian (Principal Architect)',
        createdAt: now,
      },
      {
        id: crypto.randomUUID(),
        projectId: proj2Id,
        summary: 'Initial corner plot seeded in Coimbatore.',
        actorUserId: superAdminId,
        actorName: 'Karthik Subramanian (Principal Architect)',
        createdAt: now,
      },
    ],
    plots: {
      [proj1Id]: {
        id: `plot-${proj1Id}`,
        projectId: proj1Id,
        shapeType: 'RECTANGULAR',
        displayUnit: 'ft',
        northAngleDeg: 0,
        rotationDeg: 0,
        frontWidthMm: p1Width,
        rearWidthMm: p1Width,
        leftLengthMm: p1Depth,
        rightLengthMm: p1Depth,
        enteredAreaSqFt: 1200,
        verticesMm: p1Verts,
        boundarySides: p1Sides,
        plotLevelOffsetMm: 150,
        surfaceSlopeDirection: 'S',
        soilOrDrainageNotes: 'Sandy clay; slight natural fall toward South road.',
        validation: validatePlotGeometry(p1Verts, p1Sides),
        updatedAt: now,
      },
      [proj2Id]: {
        id: `plot-${proj2Id}`,
        projectId: proj2Id,
        shapeType: 'TRAPEZOIDAL',
        displayUnit: 'm',
        northAngleDeg: 270,
        rotationDeg: 0,
        frontWidthMm: 12500,
        rearWidthMm: 10800,
        leftLengthMm: 16500,
        rightLengthMm: 16500,
        enteredAreaSqFt: null,
        verticesMm: p2Trap.vertices,
        boundarySides: p2Sides,
        plotLevelOffsetMm: 200,
        surfaceSlopeDirection: 'E',
        soilOrDrainageNotes: 'Red gravelly soil.',
        validation: validatePlotGeometry(p2Trap.vertices, p2Sides),
        updatedAt: now,
      },
    },
    requirements: {
      [proj1Id]: req1,
    },
    vastuProfiles: {
      [proj1Id]: createDefaultVastuProfile(proj1Id),
      [proj2Id]: createDefaultVastuProfile(proj2Id),
    },
    siteAnalyses: {},
    regulatoryRules: buildUnverifiedTamilNaduRuleTemplates(now),
    designs: {},
    drawings: {},
    drawingVersions: {},
    validations: {},
    projectDocuments: {},
    importedFiles: [],
    projectImports: [],
    drawingSheets: {},
    backgroundJobs: [],
    files: [],
    systemConfig: {
      floorCapMode: env.defaultFloorCapMode,
      aiProvider: env.aiProvider,
      aiModel: env.aiModel,
      defaultState: 'Tamil Nadu',
      storageDriver: 'PRIVATE_FILESYSTEM',
      queueDriver: env.redisUrl ? 'BULLMQ_REDIS' : 'IN_PROCESS_DB_QUEUE',
      databaseDriver: env.databaseUrl ? 'POSTGRES_PRISMA' : 'LOCAL_FILE_STORE',
      dwgAdapterStatus: 'AWAITING_EXTERNAL_INTEGRATION',
      estimationRates: DEFAULT_ESTIMATION_RATES,
      updatedAt: now,
    },
    metrics: {
      designGenerationRequests: 0,
      aiTimingsMs: [],
      geometryTimingsMs: [],
      exportTimingsMs: [],
      apiErrorsCount: 0,
    },
  };
}

class LocalFileDatabase {
  private readonly dbFilePath: string;
  private state: RuntimeDatabaseState;

  constructor() {
    this.dbFilePath = path.join(env.privateStorageDir, 'runtime', 'orvexa-db.json');
    fs.mkdirSync(path.dirname(this.dbFilePath), { recursive: true });
    this.state = this.loadOrSeed();
  }

  private loadOrSeed(): RuntimeDatabaseState {
    if (fs.existsSync(this.dbFilePath)) {
      try {
        const raw = fs.readFileSync(this.dbFilePath, 'utf8');
        const parsed = JSON.parse(raw) as RuntimeDatabaseState;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.projects)) {
          if (!Array.isArray(parsed.passwordResets)) parsed.passwordResets = [];
          if (!Array.isArray(parsed.auditLogs)) parsed.auditLogs = [];
          if (!parsed.projectDocuments) parsed.projectDocuments = {};
          if (!Array.isArray(parsed.importedFiles)) parsed.importedFiles = [];
          if (!Array.isArray(parsed.projectImports)) parsed.projectImports = [];
          if (!parsed.drawingSheets) parsed.drawingSheets = {};
          if (!parsed.systemConfig.estimationRates) {
            parsed.systemConfig.estimationRates = DEFAULT_ESTIMATION_RATES;
          }
          if (!Array.isArray(parsed.regulatoryRules)) parsed.regulatoryRules = [];
          const existingIds = new Set(parsed.regulatoryRules.map((r) => r.id));
          const existingCodes = new Set(parsed.regulatoryRules.map((r) => r.code));
          const missingTemplates = buildUnverifiedTamilNaduRuleTemplates(new Date().toISOString()).filter(
            (t) => !existingIds.has(t.id) && !existingCodes.has(t.code),
          );
          if (missingTemplates.length > 0) {
            parsed.regulatoryRules.push(...missingTemplates);
            this.persistSync(parsed);
          }
          return parsed;
        }
      } catch {
        // Re-seed if file is corrupted
      }
    }
    const seeded = createSeededState();
    this.persistSync(seeded);
    return seeded;
  }

  private persistSync(snapshot: RuntimeDatabaseState): void {
    const tmpPath = `${this.dbFilePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.dbFilePath);
  }

  read(): RuntimeDatabaseState {
    return this.state;
  }

  mutate<T>(fn: (draft: RuntimeDatabaseState) => T): T {
    const result = fn(this.state);
    this.persistSync(this.state);
    return result;
  }

  getDbFileSizeBytes(): number {
    if (!fs.existsSync(this.dbFilePath)) return 0;
    return fs.statSync(this.dbFilePath).size;
  }
}

export const db = new LocalFileDatabase();

export function appendAuditLog(
  draft: RuntimeDatabaseState,
  entry: Omit<AuditLogRecord, 'id' | 'createdAt'>,
): void {
  if (!Array.isArray(draft.auditLogs)) draft.auditLogs = [];
  draft.auditLogs.unshift({
    id: crypto.randomUUID(),
    ...entry,
    createdAt: new Date().toISOString(),
  });
  if (draft.auditLogs.length > 500) {
    draft.auditLogs.length = 500;
  }
}
