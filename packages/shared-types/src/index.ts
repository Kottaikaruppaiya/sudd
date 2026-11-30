export type UserRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'CUSTOMER'
  | 'ARCHITECT'
  | 'CIVIL_ENGINEER'
  | 'FIRM';

export type PermissionKey =
  | 'users:read'
  | 'users:create'
  | 'users:update'
  | 'users:toggle_status'
  | 'projects:create'
  | 'projects:read_all'
  | 'projects:read_assigned'
  | 'projects:update'
  | 'projects:delete'
  | 'projects:assign'
  | 'regulations:read'
  | 'regulations:manage'
  | 'regulations:verify'
  | 'system:configure'
  | 'monitoring:read'
  | 'designs:generate'
  | 'cad:edit'
  | 'exports:run';

export type DimensionUnit = 'mm' | 'cm' | 'm' | 'ft' | 'in';

export type ProjectStatus =
  | 'DRAFT'
  | 'PLOT_CONFIGURED'
  | 'REQUIREMENTS_SET'
  | 'SITE_ANALYZED'
  | 'DESIGN_GENERATED'
  | 'CAD_IN_PROGRESS'
  | 'AWAITING_VALIDATION'
  | 'VALIDATED'
  | 'COMPLETED'
  | 'ARCHIVED';

export type BuildingType =
  | 'DETACHED_RESIDENTIAL'
  | 'SEMI_DETACHED'
  | 'ROW_HOUSE'
  | 'DUPLEX'
  | 'APARTMENT_LOW_RISE'
  | 'VILLA';

export type PlotShapeType =
  | 'RECTANGULAR'
  | 'SQUARE'
  | 'TRAPEZOIDAL'
  | 'IRREGULAR_POLYGON'
  | 'USER_DEFINED';

export type BoundaryClassification =
  | 'PUBLIC_ROAD'
  | 'PRIVATE_ROAD'
  | 'NEIGHBOR_BUILDING'
  | 'VACANT_LAND'
  | 'OPEN_LAND'
  | 'WATER_BODY'
  | 'OTHER';

export type CompassDirection = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export type FloorCapMode = 'FIVE_TOTAL_STOREYS' | 'GROUND_PLUS_FIVE';

export type HonestImplementationStatus =
  | 'FULLY_IMPLEMENTED'
  | 'PARTIALLY_IMPLEMENTED'
  | 'AWAITING_EXTERNAL_INTEGRATION'
  | 'AWAITING_REGULATORY_VERIFICATION'
  | 'NOT_IMPLEMENTED';

export interface UserPublic {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  permissions: PermissionKey[];
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface AuthSessionResponse {
  user: UserPublic;
  expiresAt: string;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface RoadInfo {
  widthMm: number;
  displayWidth: number;
  displayUnit: DimensionUnit;
  direction: CompassDirection;
  roadLevelOffsetMm: number;
  hasStormwaterDrain: boolean;
  accessNotes: string;
}

export interface NeighborInfo {
  buildingPresent: boolean;
  estimatedHeightMm: number;
  distanceFromBoundaryMm: number;
  obstructionNotes: string;
  knownWindowFacingBoundary: boolean;
}

export interface PlotBoundarySide {
  id: string;
  edgeIndex: number;
  label: string;
  classification: BoundaryClassification;
  enteredLengthMm: number | null;
  computedLengthMm: number;
  isRoadFacing: boolean;
  road?: RoadInfo | null;
  neighbor?: NeighborInfo | null;
}

export interface PlotGeometryValidation {
  isValid: boolean;
  isSelfIntersecting: boolean;
  hasImpossibleDimensions: boolean;
  hasInconsistentLengths: boolean;
  areaMm2: number;
  areaSqM: number;
  areaSqFt: number;
  perimeterMm: number;
  errors: string[];
  warnings: string[];
}

export interface PlotData {
  id: string;
  projectId: string;
  shapeType: PlotShapeType;
  displayUnit: DimensionUnit;
  northAngleDeg: number;
  rotationDeg: number;
  frontWidthMm: number | null;
  rearWidthMm: number | null;
  leftLengthMm: number | null;
  rightLengthMm: number | null;
  enteredAreaSqFt: number | null;
  verticesMm: Point2D[];
  boundarySides: PlotBoundarySide[];
  plotLevelOffsetMm: number;
  surfaceSlopeDirection: CompassDirection | null;
  soilOrDrainageNotes: string;
  validation: PlotGeometryValidation;
  updatedAt: string;
}

export type RoomType =
  | 'LIVING'
  | 'DINING'
  | 'KITCHEN'
  | 'MASTER_BEDROOM'
  | 'BEDROOM'
  | 'BATHROOM'
  | 'POOJA'
  | 'STUDY'
  | 'HOME_OFFICE'
  | 'STORE'
  | 'UTILITY'
  | 'BALCONY'
  | 'TERRACE'
  | 'PARKING'
  | 'STAIRCASE'
  | 'LIFT'
  | 'COURTYARD'
  | 'LIGHT_WELL'
  | 'LAUNDRY';

export interface RoomRequirement {
  id: string;
  type: RoomType;
  name: string;
  floorLevel: number;
  quantity: number;
  preferredWidthMm: number;
  preferredDepthMm: number;
  minWidthMm: number;
  minDepthMm: number;
  preferredOrientation: CompassDirection | 'ANY';
  adjacentTo: RoomType[];
  mandatory: boolean;
}

export type FloorKind =
  | 'STILT'
  | 'GROUND'
  | 'TYPICAL'
  | 'UPPER'
  | 'TERRACE'
  | 'HEAD_ROOM'
  | 'MACHINE_ROOM';

export interface FloorConfig {
  level: number;
  label: string;
  floorKind?: FloorKind;
  floorHeightMm: number;
  isTerrace: boolean;
  hasLift: boolean;
  hasBalcony: boolean;
}

export interface BuildingRequirementsData {
  id: string;
  projectId: string;
  buildingType: BuildingType;
  displayUnit: DimensionUnit;
  totalFloors: number;
  floorCapMode: FloorCapMode;
  floors: FloorConfig[];
  rooms: RoomRequirement[];
  includeStaircase: boolean;
  includeLift: boolean;
  includeCourtyard: boolean;
  includeLightWell: boolean;
  includeParking: boolean;
  naturalLanguageNotes: string;
  updatedAt: string;
}

export interface VastuPreferenceItem {
  key:
    | 'MAIN_ENTRANCE'
    | 'KITCHEN'
    | 'MASTER_BEDROOM'
    | 'POOJA_ROOM'
    | 'LIVING_ROOM'
    | 'STAIRCASE'
    | 'BATHROOM'
    | 'WATER_SOURCE'
    | 'NE_OPEN_ZONE'
    | 'SW_HEAVY_ZONE';
  label: string;
  enabled: boolean;
  preferredZones: CompassDirection[];
  avoidZones: CompassDirection[];
  weight: number;
}

export interface VastuProfileData {
  id: string;
  projectId: string;
  enabled: boolean;
  preferences: VastuPreferenceItem[];
  updatedAt: string;
}

export interface VastuEvaluationItem {
  key: string;
  label: string;
  status: 'SATISFIED' | 'UNSATISFIED' | 'CONFLICT' | 'DISABLED';
  actualZone: CompassDirection | null;
  expectedZones: CompassDirection[];
  detail: string;
  suggestion: string | null;
}

export interface VastuEvaluationResult {
  advisoryNotice: string;
  satisfiedCount: number;
  unsatisfiedCount: number;
  conflictCount: number;
  scorePercent: number;
  items: VastuEvaluationItem[];
}

export type RegulatoryVerificationStatus =
  | 'VERIFIED'
  | 'UNVERIFIED'
  | 'DRAFT'
  | 'DEPRECATED';

export type RegulatoryRuleCategory =
  | 'FRONT_SETBACK'
  | 'REAR_SETBACK'
  | 'SIDE_SETBACK'
  | 'ROAD_WIDTH'
  | 'PLOT_AREA'
  | 'GROUND_COVERAGE'
  | 'FSI_FAR'
  | 'BUILDING_HEIGHT'
  | 'PERMITTED_FLOORS'
  | 'PARKING'
  | 'ACCESS';

export interface RegulatoryRuleVersionRecord {
  id: string;
  ruleId: string;
  versionNumber: number;
  effectiveDate: string;
  sourceDocument: string;
  applicabilityConditions: {
    minPlotAreaSqM?: number;
    maxPlotAreaSqM?: number;
    minRoadWidthMm?: number;
    maxRoadWidthMm?: number;
    buildingCategories?: BuildingType[];
    maxFloors?: number;
  };
  formulaType: 'FIXED_MM' | 'PERCENTAGE' | 'RATIO' | 'INTEGER';
  numericValue: number;
  unit: string;
  verificationStatus: RegulatoryVerificationStatus;
  reviewerName: string | null;
  reviewedAt: string | null;
  notes: string;
  createdAt: string;
}

export interface RegulatoryRuleRecord {
  id: string;
  code: string;
  title: string;
  state: string;
  district: string | null;
  localAuthority: string;
  jurisdiction: string;
  category: RegulatoryRuleCategory;
  buildingCategory: BuildingType | 'ALL';
  plotCategory: string;
  activeVersionId: string;
  versions: RegulatoryRuleVersionRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface SetbackValuesMm {
  frontMm: number;
  rearMm: number;
  leftMm: number;
  rightMm: number;
  source: 'VERIFIED_RULES' | 'UNVERIFIED_MISSING_FALLBACK';
  appliedRuleSnapshots: {
    ruleId: string;
    code: string;
    versionNumber: number;
    category: RegulatoryRuleCategory;
    valueMmOrRatio: number;
    sourceDocument: string;
    verificationStatus: RegulatoryVerificationStatus;
  }[];
}

export interface ValidationIssue {
  id: string;
  code: string;
  severity: 'ERROR' | 'WARNING' | 'INFO';
  category:
    | 'GEOMETRY'
    | 'SETBACK'
    | 'COVERAGE_FSI'
    | 'HEIGHT_FLOORS'
    | 'WALL_CONNECTIVITY'
    | 'ROOM_OVERLAP'
    | 'REGULATORY_CONFIG'
    | 'INCONSISTENCY'
    | 'VERTICAL_COORDINATION';
  status: 'FAIL' | 'MISSING_INFO' | 'UNVERIFIED_RULE' | 'REQUIRES_PROFESSIONAL_REVIEW';
  message: string;
  details: string;
  affectedObjectIds?: string[];
}

export interface ValidationResultData {
  id: string;
  projectId: string;
  designAlternativeId: string | null;
  drawingVersionId: string | null;
  overallStatus: 'PASS' | 'FAIL' | 'UNVERIFIED_RULES' | 'INCOMPLETE_DATA';
  certificationDisclaimer: string;
  hasVerifiedRules: boolean;
  missingRulesNotice: string | null;
  plotAreaMm2: number;
  buildableEnvelopeMm: Point2D[];
  buildingFootprintMm: Point2D[];
  groundCoveragePercent: number;
  totalBuiltUpAreaMm2: number;
  achievedFsi: number;
  setbacksEvaluated: SetbackValuesMm;
  issues: ValidationIssue[];
  ruleSnapshotsUsed: SetbackValuesMm['appliedRuleSnapshots'];
  evaluatedAt: string;
}

export interface SiteAnalysisResultData {
  id: string;
  projectId: string;
  isEstimated: true;
  methodologyDisclaimer: string;
  missingInputs: string[];
  assumptions: string[];
  daylight: {
    scorePercent: number;
    status: 'GOOD' | 'MODERATE' | 'POOR';
    roomIndicators: {
      roomName: string;
      orientation: CompassDirection;
      windowCount: number;
      obstructedByNeighbor: boolean;
      rating: 'ADEQUATE' | 'LIMITED' | 'POOR';
      note: string;
    }[];
    recommendations: string[];
  };
  ventilation: {
    scorePercent: number;
    status: 'GOOD' | 'MODERATE' | 'POOR';
    crossVentilationPairs: number;
    courtyardOrLightWellActive: boolean;
    recommendations: string[];
  };
  drainageAndRainwater: {
    plotVsRoadLevelDiffMm: number | null;
    drainageRisk: 'LOW' | 'MODERATE' | 'HIGH' | 'UNKNOWN';
    roadsideDrainAvailable: boolean | null;
    estimatedRoofCatchmentSqM: number;
    recommendations: string[];
  };
  openToSky: {
    sideAndRearOpenAreaSqM: number;
    courtyardAreaSqM: number;
    openToSkyPercentOfPlot: number;
    recommendations: string[];
  };
  evaluatedAt: string;
}

export type CadLayerId =
  | 'plot-boundary'
  | 'setbacks'
  | 'external-walls'
  | 'internal-walls'
  | 'doors'
  | 'windows'
  | 'dimensions'
  | 'room-labels'
  | 'staircases'
  | 'lifts'
  | 'structural-columns'
  | 'furniture'
  | 'drainage'
  | 'electrical-annotations'
  | 'site-elements';

export interface DrawingLayerConfig {
  id: CadLayerId;
  name: string;
  dxfName: string;
  color: string;
  visible: boolean;
  locked: boolean;
}

export type DrawingObjectType =
  | 'wall'
  | 'door'
  | 'window'
  | 'room'
  | 'staircase'
  | 'lift'
  | 'column'
  | 'dimension'
  | 'text'
  | 'line'
  | 'rect'
  | 'polygon'
  | 'polyline'
  | 'circle'
  | 'arc';

export interface BaseDrawingObject {
  id: string;
  type: DrawingObjectType;
  layer: CadLayerId;
  unit: 'mm';
  meta?: Record<string, string | number | boolean>;
}

export interface WallDrawingObject extends BaseDrawingObject {
  type: 'wall';
  start: Point2D;
  end: Point2D;
  thicknessMm: number;
  isExternal: boolean;
}

export interface DoorDrawingObject extends BaseDrawingObject {
  type: 'door';
  hostWallId: string | null;
  position: Point2D;
  angleDeg: number;
  widthMm: number;
  heightMm?: number;
  mark?: string;
  swingDirection: 'LEFT_IN' | 'RIGHT_IN' | 'LEFT_OUT' | 'RIGHT_OUT' | 'SLIDING';
}

export interface WindowDrawingObject extends BaseDrawingObject {
  type: 'window';
  hostWallId: string | null;
  position: Point2D;
  angleDeg: number;
  widthMm: number;
  sillHeightMm: number;
  lintelHeightMm: number;
  mark?: string;
}

export interface RoomDrawingObject extends BaseDrawingObject {
  type: 'room';
  name: string;
  roomType: RoomType;
  floorLevel: number;
  polygon: Point2D[];
  areaMm2: number;
  widthMm: number;
  depthMm: number;
}

export interface StaircaseDrawingObject extends BaseDrawingObject {
  type: 'staircase';
  origin: Point2D;
  widthMm: number;
  lengthMm: number;
  rotationDeg: number;
  flightCount: 1 | 2;
  riserCount: number;
}

export interface DimensionDrawingObject extends BaseDrawingObject {
  type: 'dimension';
  start: Point2D;
  end: Point2D;
  offsetMm: number;
  labelOverride?: string;
}

export interface TextDrawingObject extends BaseDrawingObject {
  type: 'text';
  position: Point2D;
  text: string;
  fontSizeMm: number;
  rotationDeg: number;
}

export interface LineDrawingObject extends BaseDrawingObject {
  type: 'line';
  start: Point2D;
  end: Point2D;
}

export interface RectDrawingObject extends BaseDrawingObject {
  type: 'rect';
  x: number;
  y: number;
  widthMm: number;
  heightMm: number;
}

export interface PolygonDrawingObject extends BaseDrawingObject {
  type: 'polygon';
  points: Point2D[];
  closed: boolean;
}

export interface PolylineDrawingObject extends BaseDrawingObject {
  type: 'polyline';
  points: Point2D[];
}

export interface CircleDrawingObject extends BaseDrawingObject {
  type: 'circle';
  center: Point2D;
  radiusMm: number;
}

export interface ArcDrawingObject extends BaseDrawingObject {
  type: 'arc';
  center: Point2D;
  radiusMm: number;
  startAngleDeg: number;
  endAngleDeg: number;
}

export interface LiftShaftDrawingObject extends BaseDrawingObject {
  type: 'lift';
  origin: Point2D;
  widthMm: number;
  lengthMm: number;
  rotationDeg: number;
  mark?: string;
  label?: string;
}

export interface ColumnDrawingObject extends BaseDrawingObject {
  type: 'column';
  position: Point2D;
  widthMm: number;
  depthMm: number;
  rotationDeg: number;
  mark: string;
  isStructural: boolean;
}

export type DrawingObject =
  | WallDrawingObject
  | DoorDrawingObject
  | WindowDrawingObject
  | RoomDrawingObject
  | StaircaseDrawingObject
  | LiftShaftDrawingObject
  | ColumnDrawingObject
  | DimensionDrawingObject
  | TextDrawingObject
  | LineDrawingObject
  | RectDrawingObject
  | PolygonDrawingObject
  | PolylineDrawingObject
  | CircleDrawingObject
  | ArcDrawingObject;

export interface DrawingDocument {
  id: string;
  projectId: string;
  designAlternativeId: string | null;
  floorLevel: number;
  floorLabel: string;
  floorKind?: FloorKind;
  floorHeightMm: number;
  versionNumber: number;
  units: 'mm';
  displayUnit: DimensionUnit;
  scale: string;
  coordinateSystem: 'CARTESIAN_MM_ORIGIN_BOTTOM_LEFT';
  layers: DrawingLayerConfig[];
  objects: DrawingObject[];
  statedBuiltUpSqFt?: number | null;
  updatedAt: string;
}

export interface DrawingVersionRecord {
  id: string;
  drawingId: string;
  projectId: string;
  versionNumber: number;
  commitMessage: string;
  createdByUserId: string;
  createdByName: string;
  createdAt: string;
  snapshot: DrawingDocument;
}

export interface DesignAlternativeRecord {
  id: string;
  projectId: string;
  title: string;
  strategyLabel: string;
  generationSource: 'GEMINI_AI' | 'DETERMINISTIC_SOLVER';
  aiModel: string | null;
  isSelected: boolean;
  floorDrawings: DrawingDocument[];
  totalBuiltUpAreaMm2: number;
  footprintAreaMm2: number;
  spaceUtilizationPercent: number;
  circulationRatioPercent: number;
  staircaseZone: CompassDirection | null;
  vastuEvaluation: VastuEvaluationResult;
  validationSummary: ValidationResultData;
  explanation: string;
  createdAt: string;
}

export interface ElevationViewData {
  view: 'FRONT' | 'REAR' | 'LEFT' | 'RIGHT';
  totalWidthMm: number;
  totalHeightMm: number;
  levels: {
    floorLevel: number;
    label: string;
    baseElevationMm: number;
    topElevationMm: number;
    wallSegments: { x1: number; x2: number }[];
    openings: {
      kind: 'DOOR' | 'WINDOW';
      x: number;
      width: number;
      sillOffsetMm: number;
      heightMm: number;
    }[];
  }[];
  parapetHeightMm: number;
}

export interface SectionViewData {
  label: string;
  cutAxis: 'X' | 'Y';
  cutCoordinateMm: number;
  totalWidthMm: number;
  totalHeightMm: number;
  groundLevelMm: number;
  floors: {
    floorLevel: number;
    label: string;
    slabBottomMm: number;
    floorTopMm: number;
    clearHeightMm: number;
    cutWalls: { positionMm: number; thicknessMm: number }[];
    hasStaircaseCut: boolean;
  }[];
  roofSlabTopMm: number;
  parapetTopMm: number;
}

export type JobStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';

export type JobType =
  | 'AI_DESIGN_GENERATION'
  | 'GEOMETRY_VALIDATION'
  | 'EXPORT_PDF'
  | 'EXPORT_DXF'
  | 'EXPORT_IFC'
  | 'BATCH_REVALIDATION';

export interface BackgroundJobRecord {
  id: string;
  projectId: string | null;
  jobType: JobType;
  status: JobStatus;
  progress: number;
  attempts: number;
  maxAttempts: number;
  startedAt: string | null;
  completedAt: string | null;
  errorDetails: string | null;
  resultRefId: string | null;
  createdAt: string;
}

export interface GeneratedFileRecord {
  id: string;
  projectId: string;
  format: 'PDF' | 'DXF' | 'IFC' | 'CSV' | 'DWG_ADAPTER';
  packageScope: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  drawingVersionNumber: number;
  createdByUserId: string;
  createdAt: string;
}

export interface ProjectDocumentRecord {
  id: string;
  projectId: string;
  fileName: string;
  mimeType: string;
  category: 'SURVEY_SKETCH' | 'SITE_PHOTO' | 'SOIL_REPORT' | 'REFERENCE_DRAWING' | 'OTHER';
  sizeBytes: number;
  sha256: string;
  uploadedByUserId: string;
  uploadedByName: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string | null;
  actorEmail: string;
  actorRole: UserRole | 'SYSTEM';
  action: string;
  targetType: string;
  targetId: string | null;
  details: string;
  createdAt: string;
}

export interface ProjectRevisionRecord {
  id: string;
  projectId: string;
  summary: string;
  actorUserId: string;
  actorName: string;
  createdAt: string;
}

export interface ProjectRecord {
  id: string;
  code: string;
  name: string;
  location: string;
  state: string;
  district: string;
  localAuthority: string;
  jurisdictionId: string | null;
  buildingType: BuildingType;
  clientName?: string;
  clientPhone?: string;
  clientEmail?: string;
  expectedCompletionDate?: string | null;
  internalNotes?: string;
  status: ProjectStatus;
  assignedAdminId: string | null;
  assignedAdminName: string | null;
  createdByUserId: string;
  selectedDesignId: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EstimationRatesConfig {
  currency: 'INR';
  masonryRatePerSqM: number;
  rccSlabRatePerSqM: number;
  doorUnitRate: number;
  windowUnitRate: number;
  staircasePerFloorRate: number;
  finishingAndServicesMultiplier: number;
}

export interface SystemConfigRecord {
  floorCapMode: FloorCapMode;
  aiProvider: 'gemini';
  aiModel: string;
  defaultState: string;
  storageDriver: 'PRIVATE_FILESYSTEM';
  queueDriver: 'IN_PROCESS_DB_QUEUE' | 'BULLMQ_REDIS';
  databaseDriver: 'LOCAL_FILE_STORE' | 'POSTGRES_PRISMA';
  dwgAdapterStatus: HonestImplementationStatus;
  estimationRates?: EstimationRatesConfig;
  updatedAt: string;
}

export interface FloorAreaBreakdown {
  floorLevel: number;
  floorLabel: string;
  floorHeightMm: number;
  roomCount: number;
  netCarpetAreaMm2: number;
  netCarpetAreaSqM: number;
  netCarpetAreaSqFt: number;
  grossBuiltUpAreaMm2: number;
  grossBuiltUpAreaSqM: number;
  grossBuiltUpAreaSqFt: number;
}

export interface RoomScheduleRow {
  id: string;
  floorLevel: number;
  floorLabel: string;
  name: string;
  roomType: RoomType;
  widthMm: number;
  depthMm: number;
  areaMm2: number;
  areaSqM: number;
  areaSqFt: number;
}

export interface DoorScheduleRow {
  tag: string;
  floorLevel: number;
  floorLabel: string;
  widthMm: number;
  heightMm: number;
  swingDirection: DoorDrawingObject['swingDirection'];
  count: number;
}

export interface WindowScheduleRow {
  tag: string;
  floorLevel: number;
  floorLabel: string;
  widthMm: number;
  sillHeightMm: number;
  lintelHeightMm: number;
  heightMm: number;
  count: number;
}

export interface QuantityCostLineItem {
  item: string;
  quantity: number;
  unit: string;
  unitRate: number;
  estimatedCost: number;
  basis: string;
}

export interface ModelSchedulesResult {
  generatedAt: string;
  methodologyDisclaimer: string;
  plotAreaMm2: number;
  plotAreaSqM: number;
  plotAreaSqFt: number;
  footprintAreaMm2: number;
  footprintAreaSqM: number;
  footprintAreaSqFt: number;
  groundCoveragePercent: number;
  totalNetCarpetAreaSqM: number;
  totalNetCarpetAreaSqFt: number;
  totalBuiltUpAreaMm2: number;
  totalBuiltUpAreaSqM: number;
  totalBuiltUpAreaSqFt: number;
  achievedFsi: number;
  openToSkyAreaSqM: number;
  openToSkyAreaSqFt: number;
  floorBreakdown: FloorAreaBreakdown[];
  roomSchedule: RoomScheduleRow[];
  doorSchedule: DoorScheduleRow[];
  windowSchedule: WindowScheduleRow[];
  quantities: {
    externalWallLengthM: number;
    internalWallLengthM: number;
    netWallSurfaceAreaSqM: number;
    totalSlabAreaSqM: number;
    totalDoorsCount: number;
    totalWindowsCount: number;
    staircaseCount: number;
    currency: string;
    ratesUsed: EstimationRatesConfig;
    lineItems: QuantityCostLineItem[];
    subtotalCivilCost: number;
    estimatedTotalCost: number;
  };
}

export interface AdminDashboardStats {
  totalProjects: number;
  projectsThisMonth: number;
  inProgressProjects: number;
  awaitingValidationProjects: number;
  completedProjects: number;
  recentProjects: ProjectRecord[];
  adminWorkload: {
    userId: string;
    fullName: string;
    email: string;
    activeProjects: number;
    completedProjects: number;
  }[];
  recentJobs: BackgroundJobRecord[];
  storageUsedBytes: number;
  systemHealth: {
    status: 'HEALTHY' | 'DEGRADED';
    uptimeSeconds: number;
    memoryRssMb: number;
    databaseMode: string;
    queueMode: string;
    aiConfigured: boolean;
    postgisActive: boolean;
  };
}

export interface MonitoringMetricsSnapshot {
  projectCount: number;
  projectsCreatedThisMonth: number;
  designGenerationRequests: number;
  avgAiProcessingMs: number;
  avgGeometryProcessingMs: number;
  avgExportProcessingMs: number;
  databaseFileBytes: number;
  privateStorageBytes: number;
  cpuLoadAvg1m: number;
  memoryHeapUsedMb: number;
  memoryRssMb: number;
  backgroundJobFailures: number;
  apiErrorsCount: number;
  moduleStatuses: {
    module: string;
    status: HonestImplementationStatus;
    notes: string;
  }[];
}

export type ImportFileFormat = 'PDF' | 'DXF' | 'DWG' | 'IMAGE';

export interface ExtractionInconsistency {
  id: string;
  severity: 'ERROR' | 'WARNING' | 'INFO';
  code: string;
  message: string;
  details: string;
}

export interface ExtractedFloorProposal {
  level: number;
  label: string;
  floorKind: FloorKind;
  floorHeightMm: number;
  statedBuiltUpSqFt: number | null;
  hasLift: boolean;
  hasStaircase: boolean;
}

export interface ExtractedRoomProposal {
  id: string;
  name: string;
  roomType: RoomType;
  floorLevel: number;
  floorLabel: string;
  rawDimensionText: string;
  widthMm: number;
  depthMm: number;
  statedAreaSqFt: number | null;
  computedAreaSqFt: number;
}

export interface ExtractedOpeningScheduleItem {
  id: string;
  mark: string;
  kind: 'DOOR' | 'WINDOW' | 'VENTILATOR';
  rawSizeText: string;
  widthMm: number;
  heightMm: number;
  sillHeightMm: number;
  count: number;
}

export interface ExtractedProjectProposal {
  metadata: {
    clientName: string;
    siteLocation: string;
    projectCode: string;
    companyName: string;
    companyAddress: string;
    drawingTitle: string;
    drawingNumber: string;
    revisionCode: string;
    issueDate: string;
    drawnBy: string;
    scale: string;
    northDirection: CompassDirection | null;
    roadSideDescription: string;
    statedSiteAreaSqFt: number | null;
    statedTotalBuiltUpSqFt: number | null;
    plotWidthMm: number | null;
    plotDepthMm: number | null;
    rawDimensionTokens: string[];
    rawAnnotations: string[];
  };
  floors: ExtractedFloorProposal[];
  rooms: ExtractedRoomProposal[];
  openingSchedule: ExtractedOpeningScheduleItem[];
  liftWidthMm: number | null;
  liftLengthMm: number | null;
  columnMarks: string[];
  notes: string[];
}

export interface ImportedSourceFileRecord {
  id: string;
  projectId: string;
  originalFileName: string;
  fileFormat: ImportFileFormat;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  isImmutable: true;
  uploadedByUserId: string;
  uploadedByName: string;
  uploadedAt: string;
}

export interface ProjectImportRecord {
  id: string;
  projectId: string;
  sourceFileId: string;
  sourceFileName: string;
  fileFormat: ImportFileFormat;
  status:
    | 'EXTRACTED_PENDING_VERIFICATION'
    | 'VERIFIED'
    | 'CONVERTED_TO_MODEL'
    | 'DWG_AWAITING_CONVERTER';
  extractionMethod: 'DXF_VECTOR_PARSER' | 'PDF_TEXT_STREAM' | 'GEMINI_MULTIMODAL' | 'MANUAL_ENTRY';
  dimensionalAccuracyStatus: 'UNVERIFIED_IMPORT' | 'DESIGNER_VERIFIED';
  extractedData: ExtractedProjectProposal;
  verifiedData: ExtractedProjectProposal | null;
  inconsistencies: ExtractionInconsistency[];
  verifiedByUserId: string | null;
  verifiedByName: string | null;
  verifiedAt: string | null;
  verificationNotes: string;
  convertedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DrawingSheetRevisionEntry {
  revisionCode: string;
  date: string;
  summary: string;
  authorName: string;
}

export interface DrawingSheetRecord {
  id: string;
  projectId: string;
  drawingNumber: string;
  drawingTitle: string;
  sheetType:
    | 'SITE_PLAN'
    | 'FLOOR_PLAN'
    | 'ELEVATION'
    | 'SECTION'
    | 'COMPLETE_PACKAGE'
    | 'STRUCTURAL_REF';
  sheetSize: 'A0' | 'A1' | 'A2' | 'A3' | 'A4';
  scale: string;
  revisionCode: string;
  issueDate: string;
  companyName: string;
  companyAddress: string;
  clientName: string;
  projectCode: string;
  drawnBy: string;
  checkedBy: string;
  approvedBy: string;
  floorLevelsIncluded: number[];
  notes: string[];
  revisionHistory: DrawingSheetRevisionEntry[];
  updatedAt: string;
}

export interface FloorAreaSummary {
  drawingId: string;
  floorLevel: number;
  floorLabel: string;
  floorKind: FloorKind;
  roomCount: number;
  roomSumAreaMm2: number;
  roomSumAreaSqFt: number;
  footprintEnvelopeMm2: number;
  footprintEnvelopeSqFt: number;
  statedBuiltUpSqFt: number | null;
  areaDeltaSqFt: number | null;
}

export interface OpeningScheduleRow {
  mark: string;
  kind: 'DOOR' | 'WINDOW';
  widthMm: number;
  heightMm: number;
  sillHeightMm: number;
  count: number;
  floors: string[];
}

export interface ColumnScheduleRow {
  mark: string;
  widthMm: number;
  depthMm: number;
  count: number;
  floors: string[];
}

export interface DrawingAnalysisReport {
  projectId: string;
  plotAreaSqFt: number;
  totalRoomSumSqFt: number;
  totalBuiltUpSqFt: number;
  siteCoveragePercent: number;
  achievedFsi: number;
  floors: FloorAreaSummary[];
  openingSchedule: OpeningScheduleRow[];
  columnSchedule: ColumnScheduleRow[];
  inconsistencies: ExtractionInconsistency[];
  structuralEngineeringNotice: string;
}

