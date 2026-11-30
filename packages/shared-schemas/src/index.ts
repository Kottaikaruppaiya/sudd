import { z } from 'zod';

export const dimensionUnitSchema = z.enum(['mm', 'cm', 'm', 'ft', 'in']);

export const compassDirectionSchema = z.enum([
  'N',
  'NE',
  'E',
  'SE',
  'S',
  'SW',
  'W',
  'NW',
]);

export const buildingTypeSchema = z.enum([
  'DETACHED_RESIDENTIAL',
  'SEMI_DETACHED',
  'ROW_HOUSE',
  'DUPLEX',
  'APARTMENT_LOW_RISE',
  'VILLA',
]);

export const projectStatusSchema = z.enum([
  'DRAFT',
  'PLOT_CONFIGURED',
  'REQUIREMENTS_SET',
  'SITE_ANALYZED',
  'DESIGN_GENERATED',
  'CAD_IN_PROGRESS',
  'AWAITING_VALIDATION',
  'VALIDATED',
  'COMPLETED',
  'ARCHIVED',
]);

export const loginSchema = z.object({
  email: z.string().email('Valid email address is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email('Valid email address is required'),
});

export const createUserSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).max(120),
  password: z.string().min(8).max(128),
  role: z.enum(['ADMIN']),
});

export const updateUserSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  password: z.string().min(8).max(128).optional(),
});

export const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
});

export const createProjectSchema = z.object({
  name: z.string().min(2, 'Project name must be at least 2 characters').max(160),
  location: z.string().min(2, 'Location is required').max(200),
  state: z.string().min(2).max(100).default('Tamil Nadu'),
  district: z.string().min(2, 'District is required').max(100),
  localAuthority: z.string().max(160).default(''),
  buildingType: buildingTypeSchema.default('DETACHED_RESIDENTIAL'),
  assignedAdminId: z.string().uuid().nullable().optional(),
  clientName: z.string().max(120).optional(),
  clientPhone: z.string().max(40).optional(),
  clientEmail: z.string().email().or(z.literal('')).optional(),
  expectedCompletionDate: z.string().max(40).nullable().optional(),
  internalNotes: z.string().max(2000).optional(),
});

export const updateProjectSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  location: z.string().min(2).max(200).optional(),
  state: z.string().min(2).max(100).optional(),
  district: z.string().min(2).max(100).optional(),
  localAuthority: z.string().max(160).optional(),
  buildingType: buildingTypeSchema.optional(),
  clientName: z.string().max(120).optional(),
  clientPhone: z.string().max(40).optional(),
  clientEmail: z.string().email().or(z.literal('')).optional(),
  expectedCompletionDate: z.string().max(40).nullable().optional(),
  internalNotes: z.string().max(2000).optional(),
  status: projectStatusSchema.optional(),
  isArchived: z.boolean().optional(),
});

export const assignProjectSchema = z.object({
  assignedAdminId: z.string().uuid().nullable(),
});

export const point2DSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

export const roadInfoSchema = z.object({
  widthMm: z.number().positive(),
  displayWidth: z.number().positive(),
  displayUnit: dimensionUnitSchema,
  direction: compassDirectionSchema,
  roadLevelOffsetMm: z.number().finite().default(0),
  hasStormwaterDrain: z.boolean().default(false),
  accessNotes: z.string().max(500).default(''),
});

export const neighborInfoSchema = z.object({
  buildingPresent: z.boolean().default(false),
  estimatedHeightMm: z.number().min(0).default(0),
  distanceFromBoundaryMm: z.number().min(0).default(0),
  obstructionNotes: z.string().max(500).default(''),
  knownWindowFacingBoundary: z.boolean().default(false),
});

export const plotBoundarySideSchema = z.object({
  id: z.string().min(1),
  edgeIndex: z.number().int().min(0),
  label: z.string().min(1).max(80),
  classification: z.enum([
    'PUBLIC_ROAD',
    'PRIVATE_ROAD',
    'NEIGHBOR_BUILDING',
    'VACANT_LAND',
    'OPEN_LAND',
    'WATER_BODY',
    'OTHER',
  ]),
  enteredLengthMm: z.number().positive().nullable().default(null),
  computedLengthMm: z.number().nonnegative(),
  isRoadFacing: z.boolean(),
  road: roadInfoSchema.nullable().optional(),
  neighbor: neighborInfoSchema.nullable().optional(),
});

export const upsertPlotSchema = z.object({
  shapeType: z.enum([
    'RECTANGULAR',
    'SQUARE',
    'TRAPEZOIDAL',
    'IRREGULAR_POLYGON',
    'USER_DEFINED',
  ]),
  displayUnit: dimensionUnitSchema,
  northAngleDeg: z.number().min(0).max(360),
  rotationDeg: z.number().min(-360).max(360).default(0),
  frontWidthMm: z.number().positive().nullable().default(null),
  rearWidthMm: z.number().positive().nullable().default(null),
  leftLengthMm: z.number().positive().nullable().default(null),
  rightLengthMm: z.number().positive().nullable().default(null),
  enteredAreaSqFt: z.number().positive().nullable().default(null),
  verticesMm: z.array(point2DSchema).min(3, 'A plot polygon requires at least 3 vertices'),
  boundarySides: z.array(plotBoundarySideSchema).min(3),
  plotLevelOffsetMm: z.number().finite().default(0),
  surfaceSlopeDirection: compassDirectionSchema.nullable().default(null),
  soilOrDrainageNotes: z.string().max(1000).default(''),
});

export const roomTypeSchema = z.enum([
  'LIVING',
  'DINING',
  'KITCHEN',
  'MASTER_BEDROOM',
  'BEDROOM',
  'BATHROOM',
  'POOJA',
  'STUDY',
  'HOME_OFFICE',
  'STORE',
  'UTILITY',
  'BALCONY',
  'TERRACE',
  'PARKING',
  'STAIRCASE',
  'LIFT',
  'COURTYARD',
  'LIGHT_WELL',
  'LAUNDRY',
]);

export const roomRequirementSchema = z.object({
  id: z.string().min(1),
  type: roomTypeSchema,
  name: z.string().min(1).max(80),
  floorLevel: z.number().int().min(0).max(5),
  quantity: z.number().int().min(1).max(12),
  preferredWidthMm: z.number().min(900).max(30000),
  preferredDepthMm: z.number().min(900).max(30000),
  minWidthMm: z.number().min(600).max(30000),
  minDepthMm: z.number().min(600).max(30000),
  preferredOrientation: z.union([compassDirectionSchema, z.literal('ANY')]),
  adjacentTo: z.array(roomTypeSchema).default([]),
  mandatory: z.boolean().default(true),
});

export const floorKindSchema = z.enum([
  'STILT',
  'GROUND',
  'TYPICAL',
  'UPPER',
  'TERRACE',
  'HEAD_ROOM',
  'MACHINE_ROOM',
]);

export const floorConfigSchema = z.object({
  level: z.number().int().min(0).max(5),
  label: z.string().min(1).max(60),
  floorKind: floorKindSchema.optional(),
  floorHeightMm: z.number().min(2400).max(5000).default(3000),
  isTerrace: z.boolean().default(false),
  hasLift: z.boolean().default(false),
  hasBalcony: z.boolean().default(false),
});

export const upsertRequirementsSchema = z.object({
  buildingType: buildingTypeSchema,
  displayUnit: dimensionUnitSchema,
  totalFloors: z.number().int().min(1).max(6),
  floors: z.array(floorConfigSchema).min(1),
  rooms: z.array(roomRequirementSchema).min(1),
  includeStaircase: z.boolean().default(true),
  includeLift: z.boolean().default(false),
  includeCourtyard: z.boolean().default(false),
  includeLightWell: z.boolean().default(false),
  includeParking: z.boolean().default(true),
  naturalLanguageNotes: z.string().max(2000).default(''),
});

export const upsertVastuSchema = z.object({
  enabled: z.boolean(),
  preferences: z.array(
    z.object({
      key: z.enum([
        'MAIN_ENTRANCE',
        'KITCHEN',
        'MASTER_BEDROOM',
        'POOJA_ROOM',
        'LIVING_ROOM',
        'STAIRCASE',
        'BATHROOM',
        'WATER_SOURCE',
        'NE_OPEN_ZONE',
        'SW_HEAVY_ZONE',
      ]),
      label: z.string().min(1),
      enabled: z.boolean(),
      preferredZones: z.array(compassDirectionSchema),
      avoidZones: z.array(compassDirectionSchema),
      weight: z.number().min(0).max(10),
    }),
  ),
});

export const createRegulationRuleSchema = z.object({
  code: z.string().min(2).max(60),
  title: z.string().min(3).max(160),
  state: z.string().min(2).max(100),
  district: z.string().max(100).nullable().default(null),
  localAuthority: z.string().min(2).max(160),
  jurisdiction: z.string().min(2).max(160),
  category: z.enum([
    'FRONT_SETBACK',
    'REAR_SETBACK',
    'SIDE_SETBACK',
    'ROAD_WIDTH',
    'PLOT_AREA',
    'GROUND_COVERAGE',
    'FSI_FAR',
    'BUILDING_HEIGHT',
    'PERMITTED_FLOORS',
    'PARKING',
    'ACCESS',
  ]),
  buildingCategory: z.union([buildingTypeSchema, z.literal('ALL')]),
  plotCategory: z.string().min(2).max(100),
  effectiveDate: z.string().min(4),
  sourceDocument: z.string().min(2).max(300),
  formulaType: z.enum(['FIXED_MM', 'PERCENTAGE', 'RATIO', 'INTEGER']),
  numericValue: z.number().nonnegative(),
  unit: z.string().min(1).max(30),
  applicabilityConditions: z.object({
    minPlotAreaSqM: z.number().nonnegative().optional(),
    maxPlotAreaSqM: z.number().nonnegative().optional(),
    minRoadWidthMm: z.number().nonnegative().optional(),
    maxRoadWidthMm: z.number().nonnegative().optional(),
    maxFloors: z.number().int().positive().optional(),
  }),
  notes: z.string().max(1000).default(''),
});

export const verifyRegulationVersionSchema = z.object({
  verificationStatus: z.enum(['VERIFIED', 'UNVERIFIED', 'DEPRECATED']),
  notes: z.string().max(1000).optional(),
});

export const generateDesignsSchema = z.object({
  mode: z.enum(['AI_WITH_VALIDATION', 'DETERMINISTIC_PACKING']).default('AI_WITH_VALIDATION'),
  requestedCount: z.number().int().min(1).max(5).default(5),
  promptInstructions: z.string().max(1500).optional(),
});

export const saveDrawingSchema = z.object({
  objects: z.array(z.record(z.string(), z.unknown())),
  layers: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        dxfName: z.string(),
        color: z.string(),
        visible: z.boolean(),
        locked: z.boolean(),
      }),
    )
    .optional(),
  floorHeightMm: z.number().min(2400).max(5000).optional(),
  commitMessage: z.string().min(1).max(200).optional(),
});

export const createVersionSchema = z.object({
  commitMessage: z.string().min(2).max(200),
});

export const exportRequestSchema = z.object({
  packageScope: z
    .enum([
      'FLOOR_PLAN_ONLY',
      'COMPLETE_PACKAGE',
      'SITE_PLAN',
      'ELEVATIONS_SECTIONS',
      'VALIDATION_REPORT',
    ])
    .default('COMPLETE_PACKAGE'),
  floorLevel: z.number().int().min(0).max(5).optional(),
});

export const updateSystemConfigSchema = z.object({
  floorCapMode: z.enum(['FIVE_TOTAL_STOREYS', 'GROUND_PLUS_FIVE']).optional(),
  aiModel: z.string().min(2).max(80).optional(),
  defaultState: z.string().min(2).max(100).optional(),
  estimationRates: z
    .object({
      masonryRatePerSqM: z.number().positive(),
      rccSlabRatePerSqM: z.number().positive(),
      doorUnitRate: z.number().positive(),
      windowUnitRate: z.number().positive(),
      staircasePerFloorRate: z.number().positive(),
      finishingAndServicesMultiplier: z.number().min(1).max(5),
    })
    .optional(),
});

export const duplicateFloorSchema = z.object({
  floorLabel: z.string().min(1).max(60).optional(),
  includeFurniture: z.boolean().default(false),
});

export const uploadProjectDocumentSchema = z.object({
  fileName: z.string().min(1).max(200),
  mimeType: z.string().min(3).max(120),
  category: z
    .enum(['SURVEY_SKETCH', 'SITE_PHOTO', 'SOIL_REPORT', 'REFERENCE_DRAWING', 'OTHER'])
    .default('OTHER'),
  base64Data: z.string().min(4).max(6_000_000),
});

export const verifyImportProposalSchema = z.object({
  confirmDimensionalAccuracy: z.literal(true),
  verificationNotes: z.string().max(2000).default(''),
  verifiedData: z.object({
    metadata: z.object({
      clientName: z.string().max(200).default(''),
      siteLocation: z.string().max(200).default(''),
      projectCode: z.string().max(100).default(''),
      companyName: z.string().max(200).default(''),
      companyAddress: z.string().max(300).default(''),
      drawingTitle: z.string().max(200).default(''),
      drawingNumber: z.string().max(60).default('1 OF 1'),
      revisionCode: z.string().max(40).default('R0'),
      issueDate: z.string().max(40).default(''),
      drawnBy: z.string().max(120).default(''),
      scale: z.string().max(40).default('N.T.S'),
      northDirection: compassDirectionSchema.nullable().default(null),
      roadSideDescription: z.string().max(200).default(''),
      statedSiteAreaSqFt: z.number().positive().nullable().default(null),
      statedTotalBuiltUpSqFt: z.number().positive().nullable().default(null),
      plotWidthMm: z.number().positive().nullable().default(null),
      plotDepthMm: z.number().positive().nullable().default(null),
      rawDimensionTokens: z.array(z.string()).default([]),
      rawAnnotations: z.array(z.string()).default([]),
    }),
    floors: z
      .array(
        z.object({
          level: z.number().int().min(0).max(12),
          label: z.string().min(1).max(80),
          floorKind: floorKindSchema.default('GROUND'),
          floorHeightMm: z.number().min(2000).max(6000).default(3000),
          statedBuiltUpSqFt: z.number().positive().nullable().default(null),
          hasLift: z.boolean().default(false),
          hasStaircase: z.boolean().default(true),
        }),
      )
      .min(1),
    rooms: z
      .array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1).max(120),
          roomType: roomTypeSchema,
          floorLevel: z.number().int().min(0).max(12),
          floorLabel: z.string().min(1).max(80),
          rawDimensionText: z.string().max(120).default(''),
          widthMm: z.number().min(300).max(50000),
          depthMm: z.number().min(300).max(50000),
          statedAreaSqFt: z.number().positive().nullable().default(null),
          computedAreaSqFt: z.number().nonnegative(),
        }),
      )
      .default([]),
    openingSchedule: z
      .array(
        z.object({
          id: z.string().min(1),
          mark: z.string().min(1).max(40),
          kind: z.enum(['DOOR', 'WINDOW', 'VENTILATOR']),
          rawSizeText: z.string().max(80).default(''),
          widthMm: z.number().min(200).max(10000),
          heightMm: z.number().min(200).max(10000),
          sillHeightMm: z.number().min(0).max(3000).default(0),
          count: z.number().int().min(1).default(1),
        }),
      )
      .default([]),
    liftWidthMm: z.number().positive().nullable().default(null),
    liftLengthMm: z.number().positive().nullable().default(null),
    columnMarks: z.array(z.string()).default([]),
    notes: z.array(z.string()).default([]),
  }),
});

export const createDrawingSheetSchema = z.object({
  drawingNumber: z.string().min(1).max(40),
  drawingTitle: z.string().min(2).max(200),
  sheetType: z.enum([
    'SITE_PLAN',
    'FLOOR_PLAN',
    'ELEVATION',
    'SECTION',
    'COMPLETE_PACKAGE',
    'STRUCTURAL_REF',
  ]),
  sheetSize: z.enum(['A0', 'A1', 'A2', 'A3', 'A4']).default('A3'),
  scale: z.string().min(1).max(40).default('1:100'),
  revisionCode: z.string().min(1).max(30).default('R0'),
  issueDate: z.string().min(4).max(40),
  companyName: z.string().max(200).default('ORVEXA Architectural Practice'),
  companyAddress: z.string().max(300).default(''),
  clientName: z.string().max(200).default(''),
  projectCode: z.string().max(100).default(''),
  drawnBy: z.string().max(120).default(''),
  checkedBy: z.string().max(120).default(''),
  approvedBy: z.string().max(120).default(''),
  floorLevelsIncluded: z.array(z.number().int()).default([0]),
  notes: z.array(z.string()).default([]),
});

export const updateDrawingSheetSchema = createDrawingSheetSchema.partial();

export const bumpSheetRevisionSchema = z.object({
  revisionCode: z.string().min(1).max(30).optional(),
  summary: z.string().min(2).max(400),
  issueDate: z.string().max(40).optional(),
});

