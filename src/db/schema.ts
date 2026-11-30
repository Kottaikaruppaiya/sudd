import {
  pgTable,
  uuid,
  text,
  boolean,
  integer,
  doublePrecision,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Roles
export const roles = pgTable('roles', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(), // SUPER_ADMIN | ADMIN | CUSTOMER | ARCHITECT | CIVIL_ENGINEER | FIRM
  description: text('description').notNull().default(''),
  isSystem: boolean('is_system').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 2. Permissions
export const permissions = pgTable('permissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description').notNull(),
  category: text('category').notNull(),
});

// 3. Role-Permissions
export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: uuid('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
  },
  (t) => [uniqueIndex('role_perm_unique_idx').on(t.roleId, t.permissionId)]
);

// 4. Users
export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull().unique(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id),
    isActive: boolean('is_active').notNull().default(true),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    resetTokenHash: text('reset_token_hash'),
    resetExpiresAt: timestamp('reset_expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('users_role_idx').on(t.roleId)]
);

// User Sessions (server-side revocable auth sessions)
export const userSessions = pgTable(
  'user_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)]
);

// 5. Projects
export const projects = pgTable(
  'projects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectCode: text('project_code').notNull().unique(),
    name: text('name').notNull(),
    location: text('location').notNull(),
    state: text('state').notNull().default('Tamil Nadu'),
    district: text('district').notNull().default('Chennai'),
    localAuthority: text('local_authority').notNull().default(''),
    buildingType: text('building_type').notNull().default('Residential Independent House'),
    status: text('status').notNull().default('DRAFT'), // DRAFT | IN_PROGRESS | AWAITING_VALIDATION | VALIDATED | COMPLETED | ARCHIVED
    currentStep: integer('current_step').notNull().default(1),
    assignedAdminId: uuid('assigned_admin_id').references(() => users.id, { onDelete: 'set null' }),
    createdById: uuid('created_by_id')
      .notNull()
      .references(() => users.id),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('projects_assigned_admin_idx').on(t.assignedAdminId),
    index('projects_status_idx').on(t.status),
    index('projects_created_at_idx').on(t.createdAt),
  ]
);

// 6. Project Assignments
export const projectAssignments = pgTable(
  'project_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => users.id),
    assignedById: uuid('assigned_by_id')
      .notNull()
      .references(() => users.id),
    active: boolean('active').notNull().default(true),
    notes: text('notes'),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('proj_assign_project_idx').on(t.projectId), index('proj_assign_admin_idx').on(t.adminId)]
);

// 7. Plots (canonical millimeter units)
export const plots = pgTable(
  'plots',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .unique()
      .references(() => projects.id, { onDelete: 'cascade' }),
    shapeType: text('shape_type').notNull().default('RECTANGLE'), // RECTANGLE | SQUARE | TRAPEZOID | IRREGULAR | CUSTOM
    dimensionUnit: text('dimension_unit').notNull().default('ft'), // ft | in | m | cm
    frontWidthMm: doublePrecision('front_width_mm').notNull().default(9144),
    rearWidthMm: doublePrecision('rear_width_mm').notNull().default(9144),
    leftLengthMm: doublePrecision('left_length_mm').notNull().default(12192),
    rightLengthMm: doublePrecision('right_length_mm').notNull().default(12192),
    areaSqMm: doublePrecision('area_sq_mm').notNull().default(0),
    perimeterMm: doublePrecision('perimeter_mm').notNull().default(0),
    northAngleDeg: doublePrecision('north_angle_deg').notNull().default(0),
    rotationDeg: doublePrecision('rotation_deg').notNull().default(0),
    isValid: boolean('is_valid').notNull().default(true),
    validationErrors: jsonb('validation_errors').$type<string[]>().notNull().default([]),
    geoJson: jsonb('geo_json').$type<Record<string, unknown>>(),
    wkt: text('wkt'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('plots_project_idx').on(t.projectId)]
);

// 8. Plot Vertices
export const plotVertices = pgTable(
  'plot_vertices',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    plotId: uuid('plot_id')
      .notNull()
      .references(() => plots.id, { onDelete: 'cascade' }),
    orderIndex: integer('order_index').notNull(),
    xMm: doublePrecision('x_mm').notNull(),
    yMm: doublePrecision('y_mm').notNull(),
  },
  (t) => [index('plot_vertices_plot_idx').on(t.plotId)]
);

// 9. Plot Boundaries
export const plotBoundaries = pgTable(
  'plot_boundaries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    plotId: uuid('plot_id')
      .notNull()
      .references(() => plots.id, { onDelete: 'cascade' }),
    edgeIndex: integer('edge_index').notNull(),
    startVertexIndex: integer('start_vertex_index').notNull(),
    endVertexIndex: integer('end_vertex_index').notNull(),
    lengthMm: doublePrecision('length_mm').notNull(),
    label: text('label').notNull().default('Side'),
    classification: text('classification').notNull().default('NEIGHBORING_BUILDING'), // PUBLIC_ROAD | PRIVATE_ROAD | NEIGHBORING_BUILDING | VACANT_LAND | OPEN_LAND | WATER_BODY | OTHER
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('plot_boundaries_plot_idx').on(t.plotId)]
);

// 10. Site Conditions
export const siteConditions = pgTable('site_conditions', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .unique()
    .references(() => projects.id, { onDelete: 'cascade' }),
  plotLevelMm: doublePrecision('plot_level_mm').notNull().default(0),
  surfaceSlopePct: doublePrecision('surface_slope_pct').notNull().default(1.0),
  slopeDirectionDeg: doublePrecision('slope_direction_deg').notNull().default(180),
  stormwaterDrainAvailable: boolean('stormwater_drain_available').notNull().default(true),
  rainwaterHarvestingPlanned: boolean('rainwater_harvesting_planned').notNull().default(true),
  soilType: text('soil_type').notNull().default('Unknown / Not Tested'),
  waterTableNotes: text('water_table_notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 11. Roads
export const roads = pgTable(
  'roads',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    boundaryId: uuid('boundary_id').references(() => plotBoundaries.id, { onDelete: 'set null' }),
    edgeIndex: integer('edge_index').notNull(),
    roadType: text('road_type').notNull().default('PUBLIC_ROAD'),
    roadWidthMm: doublePrecision('road_width_mm').notNull().default(9144),
    directionDeg: doublePrecision('direction_deg').notNull().default(180),
    roadLevelMm: doublePrecision('road_level_mm').notNull().default(-150),
    drainagePresent: boolean('drainage_present').notNull().default(true),
    accessAllowed: boolean('access_allowed').notNull().default(true),
    notes: text('notes').notNull().default(''),
  },
  (t) => [index('roads_project_idx').on(t.projectId)]
);

// 12. Neighboring Properties
export const neighboringProperties = pgTable(
  'neighboring_properties',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    boundaryId: uuid('boundary_id').references(() => plotBoundaries.id, { onDelete: 'set null' }),
    edgeIndex: integer('edge_index').notNull(),
    propertyType: text('property_type').notNull().default('NEIGHBORING_BUILDING'),
    buildingPresent: boolean('building_present').notNull().default(true),
    estimatedHeightMm: doublePrecision('estimated_height_mm').notNull().default(6500),
    distanceFromBoundaryMm: doublePrecision('distance_from_boundary_mm').notNull().default(1500),
    windowLocations: text('window_locations').notNull().default('Unknown'),
    obstructionsNotes: text('obstructions_notes').notNull().default(''),
  },
  (t) => [index('neighbors_project_idx').on(t.projectId)]
);

// 13. Building Requirements
export const buildingRequirements = pgTable('building_requirements', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .unique()
    .references(() => projects.id, { onDelete: 'cascade' }),
  buildingType: text('building_type').notNull().default('Residential Independent House'),
  totalFloors: integer('total_floors').notNull().default(2),
  floorInterpretationMode: text('floor_interpretation_mode').notNull().default('TOTAL_STOREYS'), // TOTAL_STOREYS (max 5) | GROUND_PLUS_UPPER (G+5)
  floorHeightMm: doublePrecision('floor_height_mm').notNull().default(3000),
  parkingType: text('parking_type').notNull().default('Covered Car Porch'),
  liftRequired: boolean('lift_required').notNull().default(false),
  courtyardRequired: boolean('courtyard_required').notNull().default(false),
  lightWellRequired: boolean('light_well_required').notNull().default(false),
  roomSpecs: jsonb('room_specs').$type<Array<Record<string, unknown>>>().notNull().default([]),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 14. Vastu Profiles
export const vastuProfiles = pgTable('vastu_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .notNull()
    .unique()
    .references(() => projects.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(true),
  preferences: jsonb('preferences').$type<Record<string, unknown>>().notNull().default({}),
  evaluationSummary: jsonb('evaluation_summary').$type<Record<string, unknown>>(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 15. Regulatory Jurisdictions
export const regulatoryJurisdictions = pgTable('regulatory_jurisdictions', {
  id: uuid('id').defaultRandom().primaryKey(),
  state: text('state').notNull(),
  district: text('district').notNull(),
  localAuthority: text('local_authority').notNull(),
  code: text('code').notNull().unique(),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 16. Regulatory Rules
export const regulatoryRules = pgTable(
  'regulatory_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    jurisdictionId: uuid('jurisdiction_id')
      .notNull()
      .references(() => regulatoryJurisdictions.id, { onDelete: 'cascade' }),
    ruleCode: text('rule_code').notNull().unique(),
    category: text('category').notNull(), // FRONT_SETBACK | REAR_SETBACK | SIDE_SETBACK | GROUND_COVERAGE | FSI | BUILDING_HEIGHT | PERMITTED_FLOORS | PARKING | ACCESS
    title: text('title').notNull(),
    buildingCategory: text('building_category').notNull().default('Residential'),
    plotCategory: text('plot_category').notNull().default('All Residential Plots'),
    activeVersionId: uuid('active_version_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('reg_rules_jurisdiction_idx').on(t.jurisdictionId)]
);

// 17. Regulatory Rule Versions
export const regulatoryRuleVersions = pgTable(
  'regulatory_rule_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => regulatoryRules.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    applicabilityConditions: jsonb('applicability_conditions').$type<Record<string, unknown>>().notNull().default({}),
    calculationType: text('calculation_type').notNull().default('FIXED_MM'), // FIXED_MM | FORMULA | PERCENTAGE | RATIO
    valueMm: doublePrecision('value_mm'),
    percentage: doublePrecision('percentage'),
    fsiValue: doublePrecision('fsi_value'),
    formulaJson: jsonb('formula_json').$type<Record<string, unknown>>(),
    effectiveDate: text('effective_date').notNull(),
    sourceDocument: text('source_document').notNull(),
    verificationStatus: text('verification_status').notNull().default('UNVERIFIED'), // VERIFIED | UNVERIFIED | DEPRECATED
    reviewerName: text('reviewer_name').notNull().default(''),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('reg_rule_ver_rule_idx').on(t.ruleId)]
);

// 18. Design Alternatives
export const designAlternatives = pgTable(
  'design_alternatives',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    indexNum: integer('index_num').notNull(),
    name: text('name').notNull(),
    strategy: text('strategy').notNull(),
    aiGenerated: boolean('ai_generated').notNull().default(false),
    explanation: text('explanation').notNull(),
    totalBuiltUpAreaSqMm: doublePrecision('total_built_up_area_sq_mm').notNull(),
    groundCoveragePct: doublePrecision('ground_coverage_pct').notNull(),
    fsiAchieved: doublePrecision('fsi_achieved').notNull(),
    spaceUtilizationPct: doublePrecision('space_utilization_pct').notNull(),
    vastuScore: doublePrecision('vastu_score').notNull(),
    daylightScore: doublePrecision('daylight_score').notNull(),
    ventilationScore: doublePrecision('ventilation_score').notNull(),
    regulatoryStatus: text('regulatory_status').notNull(), // PASS | WARNING | UNVERIFIED_RULES | VIOLATION
    isSelected: boolean('is_selected').notNull().default(false),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('designs_project_idx').on(t.projectId)]
);

// 19. Floors
export const floors = pgTable(
  'floors',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    designAlternativeId: uuid('design_alternative_id')
      .notNull()
      .references(() => designAlternatives.id, { onDelete: 'cascade' }),
    levelIndex: integer('level_index').notNull(), // 0 = Ground, 1 = First Floor, etc.
    name: text('name').notNull(),
    elevationMm: doublePrecision('elevation_mm').notNull().default(0),
    heightMm: doublePrecision('height_mm').notNull().default(3000),
    areaSqMm: doublePrecision('area_sq_mm').notNull().default(0),
    isTerrace: boolean('is_terrace').notNull().default(false),
  },
  (t) => [index('floors_design_idx').on(t.designAlternativeId)]
);

// 20. Drawing Objects (Structured Versionable CAD Geometry Model)
export const drawingObjects = pgTable(
  'drawing_objects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    designAlternativeId: uuid('design_alternative_id').references(() => designAlternatives.id, {
      onDelete: 'cascade',
    }),
    floorId: uuid('floor_id').references(() => floors.id, { onDelete: 'cascade' }),
    drawingVersion: integer('drawing_version').notNull().default(1),
    unit: text('unit').notNull().default('mm'),
    scale: text('scale').notNull().default('1:100'),
    coordinateSystem: text('coordinate_system').notNull().default('CARTESIAN_MM_2D'),
    objectsJson: jsonb('objects_json').$type<Array<Record<string, unknown>>>().notNull().default([]),
    layersJson: jsonb('layers_json').$type<Array<Record<string, unknown>>>().notNull().default([]),
    dimensionsJson: jsonb('dimensions_json').$type<Array<Record<string, unknown>>>().notNull().default([]),
    updatedById: uuid('updated_by_id').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('drawings_project_idx').on(t.projectId), index('drawings_floor_idx').on(t.floorId)]
);

// 21. Rooms
export const rooms = pgTable(
  'rooms',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    floorId: uuid('floor_id')
      .notNull()
      .references(() => floors.id, { onDelete: 'cascade' }),
    designAlternativeId: uuid('design_alternative_id')
      .notNull()
      .references(() => designAlternatives.id, { onDelete: 'cascade' }),
    roomType: text('room_type').notNull(),
    name: text('name').notNull(),
    polygonMm: jsonb('polygon_mm').$type<Array<{ x: number; y: number }>>().notNull(),
    areaSqMm: doublePrecision('area_sq_mm').notNull(),
    preferredWidthMm: doublePrecision('preferred_width_mm').notNull(),
    preferredLengthMm: doublePrecision('preferred_length_mm').notNull(),
    actualWidthMm: doublePrecision('actual_width_mm').notNull(),
    actualLengthMm: doublePrecision('actual_length_mm').notNull(),
    orientation: text('orientation').notNull().default('N'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index('rooms_floor_idx').on(t.floorId)]
);

// 22. Walls
export const walls = pgTable(
  'walls',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    floorId: uuid('floor_id')
      .notNull()
      .references(() => floors.id, { onDelete: 'cascade' }),
    drawingId: uuid('drawing_id').references(() => drawingObjects.id, { onDelete: 'cascade' }),
    layer: text('layer').notNull().default('external-walls'),
    startXMm: doublePrecision('start_x_mm').notNull(),
    startYMm: doublePrecision('start_y_mm').notNull(),
    endXMm: doublePrecision('end_x_mm').notNull(),
    endYMm: doublePrecision('end_y_mm').notNull(),
    thicknessMm: doublePrecision('thickness_mm').notNull().default(230),
    isExternal: boolean('is_external').notNull().default(true),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index('walls_floor_idx').on(t.floorId)]
);

// 23. Doors
export const doors = pgTable(
  'doors',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    floorId: uuid('floor_id')
      .notNull()
      .references(() => floors.id, { onDelete: 'cascade' }),
    wallId: uuid('wall_id').references(() => walls.id, { onDelete: 'set null' }),
    drawingId: uuid('drawing_id').references(() => drawingObjects.id, { onDelete: 'cascade' }),
    positionRatio: doublePrecision('position_ratio').notNull().default(0.5),
    widthMm: doublePrecision('width_mm').notNull().default(900),
    heightMm: doublePrecision('height_mm').notNull().default(2100),
    swingDirection: text('swing_direction').notNull().default('INWARD_LEFT'),
    doorType: text('door_type').notNull().default('SINGLE'),
  },
  (t) => [index('doors_floor_idx').on(t.floorId)]
);

// 24. Windows
export const windows = pgTable(
  'windows',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    floorId: uuid('floor_id')
      .notNull()
      .references(() => floors.id, { onDelete: 'cascade' }),
    wallId: uuid('wall_id').references(() => walls.id, { onDelete: 'set null' }),
    drawingId: uuid('drawing_id').references(() => drawingObjects.id, { onDelete: 'cascade' }),
    positionRatio: doublePrecision('position_ratio').notNull().default(0.5),
    widthMm: doublePrecision('width_mm').notNull().default(1500),
    heightMm: doublePrecision('height_mm').notNull().default(1200),
    sillHeightMm: doublePrecision('sill_height_mm').notNull().default(900),
    orientation: text('orientation').notNull().default('N'),
  },
  (t) => [index('windows_floor_idx').on(t.floorId)]
);

// 25. Staircases
export const staircases = pgTable(
  'staircases',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    floorId: uuid('floor_id')
      .notNull()
      .references(() => floors.id, { onDelete: 'cascade' }),
    drawingId: uuid('drawing_id').references(() => drawingObjects.id, { onDelete: 'cascade' }),
    xMm: doublePrecision('x_mm').notNull(),
    yMm: doublePrecision('y_mm').notNull(),
    widthMm: doublePrecision('width_mm').notNull().default(1000),
    lengthMm: doublePrecision('length_mm').notNull().default(3000),
    riserCount: integer('riser_count').notNull().default(18),
    treadMm: doublePrecision('tread_mm').notNull().default(250),
    riserMm: doublePrecision('riser_mm').notNull().default(167),
    directionDeg: doublePrecision('direction_deg').notNull().default(0),
    stairType: text('stair_type').notNull().default('DOG_LEGGED'),
  },
  (t) => [index('staircases_floor_idx').on(t.floorId)]
);

// 26. Design Versions (Revision History)
export const designVersions = pgTable(
  'design_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    drawingId: uuid('drawing_id')
      .notNull()
      .references(() => drawingObjects.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    floorId: uuid('floor_id').references(() => floors.id, { onDelete: 'set null' }),
    versionNumber: integer('version_number').notNull(),
    label: text('label').notNull(),
    snapshotJson: jsonb('snapshot_json').$type<Record<string, unknown>>().notNull(),
    changeSummary: text('change_summary').notNull().default(''),
    createdById: uuid('created_by_id').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('design_ver_drawing_idx').on(t.drawingId), index('design_ver_project_idx').on(t.projectId)]
);

// 27. Validation Results
export const validationResults = pgTable(
  'validation_results',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    designAlternativeId: uuid('design_alternative_id').references(() => designAlternatives.id, {
      onDelete: 'set null',
    }),
    drawingId: uuid('drawing_id').references(() => drawingObjects.id, { onDelete: 'set null' }),
    ruleVersionIds: jsonb('rule_version_ids').$type<string[]>().notNull().default([]),
    isValid: boolean('is_valid').notNull(),
    setbackViolations: jsonb('setback_violations').$type<Array<Record<string, unknown>>>().notNull().default([]),
    geometryErrors: jsonb('geometry_errors').$type<string[]>().notNull().default([]),
    ruleEvaluations: jsonb('rule_evaluations').$type<Array<Record<string, unknown>>>().notNull().default([]),
    buildableEnvelopeMm: jsonb('buildable_envelope_mm').$type<Array<{ x: number; y: number }>>().notNull().default([]),
    footprintMm: jsonb('footprint_mm').$type<Array<{ x: number; y: number }>>().notNull().default([]),
    validatedAt: timestamp('validated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('validation_project_idx').on(t.projectId)]
);

// 28. Site Analysis Results
export const siteAnalysisResults = pgTable(
  'site_analysis_results',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    designAlternativeId: uuid('design_alternative_id').references(() => designAlternatives.id, {
      onDelete: 'set null',
    }),
    daylightAnalysis: jsonb('daylight_analysis').$type<Record<string, unknown>>().notNull(),
    ventilationAnalysis: jsonb('ventilation_analysis').$type<Record<string, unknown>>().notNull(),
    drainageAnalysis: jsonb('drainage_analysis').$type<Record<string, unknown>>().notNull(),
    openToSkyAnalysis: jsonb('open_to_sky_analysis').$type<Record<string, unknown>>().notNull(),
    assumptions: jsonb('assumptions').$type<string[]>().notNull().default([]),
    missingInputs: jsonb('missing_inputs').$type<string[]>().notNull().default([]),
    analyzedAt: timestamp('analyzed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('site_analysis_project_idx').on(t.projectId)]
);

// 29. Background Jobs
export const backgroundJobs = pgTable(
  'background_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
    jobType: text('job_type').notNull(), // AI_DESIGN_GENERATION | GEOMETRY_VALIDATION | PDF_EXPORT | DXF_EXPORT | BATCH_REVALIDATION
    status: text('status').notNull().default('QUEUED'), // QUEUED | RUNNING | COMPLETED | FAILED
    progress: integer('progress').notNull().default(0),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    result: jsonb('result').$type<Record<string, unknown>>(),
    errorDetails: text('error_details'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('bg_jobs_status_idx').on(t.status), index('bg_jobs_project_idx').on(t.projectId)]
);

// 30. Generated Files (Private Storage Metadata)
export const generatedFiles = pgTable(
  'generated_files',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    storageKey: text('storage_key').notNull().unique(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256: text('sha256').notNull(),
    version: integer('version').notNull().default(1),
    uploadedById: uuid('uploaded_by_id').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('gen_files_project_idx').on(t.projectId)]
);

// 31. Export Jobs
export const exportJobs = pgTable(
  'export_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    drawingId: uuid('drawing_id').references(() => drawingObjects.id, { onDelete: 'set null' }),
    format: text('format').notNull(), // PDF | DXF | DWG
    packageScope: text('package_scope').notNull().default('COMPLETE_PACKAGE'),
    status: text('status').notNull().default('PENDING'), // PENDING | PROCESSING | COMPLETED | FAILED
    backgroundJobId: uuid('background_job_id').references(() => backgroundJobs.id, { onDelete: 'set null' }),
    generatedFileId: uuid('generated_file_id').references(() => generatedFiles.id, { onDelete: 'set null' }),
    validationPassed: boolean('validation_passed').notNull().default(false),
    validationNotes: text('validation_notes').notNull().default(''),
    createdById: uuid('created_by_id').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [index('export_jobs_project_idx').on(t.projectId)]
);

// 32. Usage Metrics
export const usageMetrics = pgTable(
  'usage_metrics',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    metricType: text('metric_type').notNull(), // AI_DESIGN_GEN | GEOMETRY_CALC | EXPORT_GEN | API_ERROR | PROJECT_CREATED
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    durationMs: integer('duration_ms').notNull().default(0),
    valueNumeric: doublePrecision('value_numeric').notNull().default(1),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('usage_metrics_type_idx').on(t.metricType), index('usage_metrics_time_idx').on(t.recordedAt)]
);

// 33. System Configurations
export const systemConfigurations = pgTable('system_configurations', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull().unique(),
  valueJson: jsonb('value_json').$type<Record<string, unknown>>().notNull(),
  description: text('description').notNull().default(''),
  updatedById: uuid('updated_by_id').references(() => users.id),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
