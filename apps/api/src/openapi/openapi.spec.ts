export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'ORVEXA Architect API',
    version: '1.0.0',
    description:
      'REST API for AI-Powered Architectural Planning, Deterministic Geometry & Setback Validation, CAD Editing, and PDF/DXF Export.',
  },
  servers: [{ url: '/api/v1' }],
  paths: {
    '/health': { get: { summary: 'Health check endpoint', responses: { '200': { description: 'OK' } } } },
    '/auth/login': { post: { summary: 'Authenticate user and issue session cookie/token', responses: { '200': { description: 'Authenticated' } } } },
    '/auth/logout': { post: { summary: 'Clear session cookie', responses: { '200': { description: 'Logged out' } } } },
    '/auth/me': { get: { summary: 'Get authenticated user profile', responses: { '200': { description: 'User profile' } } } },
    '/auth/forgot-password': { post: { summary: 'Request password reset token', responses: { '200': { description: 'Accepted' } } } },
    '/users': {
      get: { summary: 'List users (Super Admin)', responses: { '200': { description: 'User list' } } },
      post: { summary: 'Create Admin account (Super Admin)', responses: { '201': { description: 'Created' } } },
    },
    '/projects': {
      get: { summary: 'List accessible projects with search/filter/sort', responses: { '200': { description: 'Projects' } } },
      post: { summary: 'Create project', responses: { '201': { description: 'Created' } } },
    },
    '/projects/{id}': {
      get: { summary: 'Get project overview and workflow status', responses: { '200': { description: 'Project details' } } },
      patch: { summary: 'Update project metadata/status', responses: { '200': { description: 'Updated' } } },
      delete: { summary: 'Archive project', responses: { '200': { description: 'Archived' } } },
    },
    '/projects/{id}/assign': { post: { summary: 'Assign Admin to project (Super Admin)', responses: { '200': { description: 'Assigned' } } } },
    '/projects/{id}/plot': {
      get: { summary: 'Get project plot geometry and boundaries', responses: { '200': { description: 'Plot' } } },
      post: { summary: 'Save plot geometry', responses: { '201': { description: 'Saved' } } },
      patch: { summary: 'Update plot geometry', responses: { '200': { description: 'Updated' } } },
    },
    '/projects/{id}/plot/validate': { post: { summary: 'Validate plot polygon deterministically', responses: { '200': { description: 'Validation result' } } } },
    '/projects/{id}/requirements': {
      get: { summary: 'Get building requirements and Vastu profile', responses: { '200': { description: 'Requirements' } } },
      post: { summary: 'Save building requirements', responses: { '201': { description: 'Saved' } } },
      patch: { summary: 'Update building requirements', responses: { '200': { description: 'Updated' } } },
    },
    '/projects/{id}/requirements/vastu': { put: { summary: 'Update Vastu preferences', responses: { '200': { description: 'Updated' } } } },
    '/projects/{id}/site-analysis': {
      get: { summary: 'Get latest site analysis', responses: { '200': { description: 'Site analysis' } } },
      post: { summary: 'Run daylight, ventilation, drainage & open-to-sky analysis', responses: { '200': { description: 'Computed' } } },
    },
    '/projects/{id}/designs/generate': { post: { summary: 'Generate up to 5 validated floor plan alternatives', responses: { '200': { description: 'Generated' } } } },
    '/projects/{id}/designs': { get: { summary: 'List generated alternatives', responses: { '200': { description: 'List' } } } },
    '/projects/{id}/designs/{designId}/select': { post: { summary: 'Select design alternative into CAD workspace', responses: { '200': { description: 'Selected' } } } },
    '/projects/{id}/validation/run': { post: { summary: 'Run full regulatory + geometry validation', responses: { '200': { description: 'Validation result' } } } },
    '/projects/{id}/drawings': { get: { summary: 'Get CAD floor drawings', responses: { '200': { description: 'Drawings' } } } },
    '/projects/{id}/drawings/{drawingId}': { patch: { summary: 'Save CAD edits and revalidate', responses: { '200': { description: 'Saved' } } } },
    '/projects/{id}/drawings/{drawingId}/versions': {
      get: { summary: 'List drawing version history', responses: { '200': { description: 'Versions' } } },
      post: { summary: 'Create named drawing snapshot', responses: { '201': { description: 'Created' } } },
    },
    '/projects/{id}/drawings/{drawingId}/restore/{versionId}': { post: { summary: 'Restore previous drawing version', responses: { '200': { description: 'Restored' } } } },
    '/projects/{id}/elevations': { get: { summary: 'Compute elevations from CAD model', responses: { '200': { description: 'Elevations' } } } },
    '/projects/{id}/sections': { get: { summary: 'Compute cross-section from CAD model', responses: { '200': { description: 'Section' } } } },
    '/projects/{id}/exports/pdf': { post: { summary: 'Export architectural PDF package', responses: { '201': { description: 'PDF file created' } } } },
    '/projects/{id}/exports/dxf': { post: { summary: 'Export AutoCAD R2000 DXF file', responses: { '201': { description: 'DXF file created' } } } },
    '/regulations': {
      get: { summary: 'List regulatory rules & jurisdictions', responses: { '200': { description: 'Rules' } } },
      post: { summary: 'Create regulatory rule (Super Admin)', responses: { '201': { description: 'Created' } } },
    },
    '/admin/dashboard': { get: { summary: 'Dashboard KPIs and workload', responses: { '200': { description: 'Dashboard' } } } },
    '/admin/monitoring': { get: { summary: 'System metrics and honest module status (Super Admin)', responses: { '200': { description: 'Monitoring' } } } },
    '/admin/jobs': { get: { summary: 'Background jobs queue status', responses: { '200': { description: 'Jobs' } } } },
  },
};
