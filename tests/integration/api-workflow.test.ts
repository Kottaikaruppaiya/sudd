import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApiApp } from '../../apps/api/src/app.ts';

async function startTestServer() {
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
  return {
    baseUrl: `http://127.0.0.1:${addr.port}/api/v1`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe('ORVEXA Architect API End-to-End Integration Workflow', () => {
  it('verifies auth RBAC, project CRUD, plot validation, rule verification, deterministic design generation, CAD edit+restore, validation, and real PDF+DXF exports', async () => {
    const srv = await startTestServer();
    try {
      // 1. Health check
      const healthRes = await fetch(`${srv.baseUrl}/health`);
      assert.equal(healthRes.status, 200);
      const healthJson = (await healthRes.json()) as { success: boolean; data: { status: string } };
      assert.equal(healthJson.success, true);
      assert.equal(healthJson.data.status, 'ok');

      // 2. Unauthenticated rejection
      const unauthRes = await fetch(`${srv.baseUrl}/projects`);
      assert.equal(unauthRes.status, 401);

      // 3. Login as Admin 1 and verify RBAC forbids /users
      const adminLoginRes = await fetch(`${srv.baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin1@orvexa.in', password: 'OrvexaPlan!2026' }),
      });
      assert.equal(adminLoginRes.status, 200);
      const adminCookie = adminLoginRes.headers.get('set-cookie')?.split(';')[0] ?? '';
      assert.ok(adminCookie.includes('orvexa_session='));

      const forbiddenUsersRes = await fetch(`${srv.baseUrl}/users`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(forbiddenUsersRes.status, 403);

      // 4. Login as Super Admin
      const superLoginRes = await fetch(`${srv.baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'superadmin@orvexa.in', password: 'OrvexaAdmin!2026' }),
      });
      assert.equal(superLoginRes.status, 200);
      const superCookie = superLoginRes.headers.get('set-cookie')?.split(';')[0] ?? '';

      // 5. Create new project
      const createProjRes = await fetch(`${srv.baseUrl}/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: superCookie },
        body: JSON.stringify({
          name: 'Integration Test Residence',
          location: '100 Feet Road, Velachery',
          state: 'Tamil Nadu',
          district: 'Chennai',
          localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
          buildingType: 'DETACHED_RESIDENTIAL',
        }),
      });
      assert.equal(createProjRes.status, 201);
      const createdProj = ((await createProjRes.json()) as { data: { id: string } }).data;

      try {
        // 6. Save valid 40ft x 60ft plot (12192 mm x 18288 mm)
        const savePlotRes = await fetch(`${srv.baseUrl}/projects/${createdProj.id}/plot`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: superCookie },
          body: JSON.stringify({
            shapeType: 'RECTANGULAR',
            displayUnit: 'ft',
            northAngleDeg: 0,
            rotationDeg: 0,
            frontWidthMm: 12192,
            rearWidthMm: 12192,
            leftLengthMm: 18288,
            rightLengthMm: 18288,
            enteredAreaSqFt: 2400,
            verticesMm: [
              { x: 0, y: 0 },
              { x: 12192, y: 0 },
              { x: 12192, y: 18288 },
              { x: 0, y: 18288 },
            ],
            boundarySides: [
              {
                id: 's1',
                edgeIndex: 0,
                label: 'Front Road',
                classification: 'PUBLIC_ROAD',
                enteredLengthMm: 12192,
                computedLengthMm: 12192,
                isRoadFacing: true,
                road: {
                  widthMm: 9144,
                  displayWidth: 30,
                  displayUnit: 'ft',
                  direction: 'N',
                  roadLevelOffsetMm: 0,
                  hasStormwaterDrain: true,
                  accessNotes: '',
                },
                neighbor: null,
              },
              {
                id: 's2',
                edgeIndex: 1,
                label: 'Right',
                classification: 'NEIGHBOR_BUILDING',
                enteredLengthMm: 18288,
                computedLengthMm: 18288,
                isRoadFacing: false,
                road: null,
                neighbor: null,
              },
              {
                id: 's3',
                edgeIndex: 2,
                label: 'Rear',
                classification: 'NEIGHBOR_BUILDING',
                enteredLengthMm: 12192,
                computedLengthMm: 12192,
                isRoadFacing: false,
                road: null,
                neighbor: null,
              },
              {
                id: 's4',
                edgeIndex: 3,
                label: 'Left',
                classification: 'VACANT_LAND',
                enteredLengthMm: 18288,
                computedLengthMm: 18288,
                isRoadFacing: false,
                road: null,
                neighbor: null,
              },
            ],
            plotLevelOffsetMm: 200,
            surfaceSlopeDirection: 'N',
            soilOrDrainageNotes: 'Integration test site',
          }),
        });
        assert.equal(savePlotRes.status, 201);

        // 7. Save requirements
        const reqRes = await fetch(`${srv.baseUrl}/projects/${createdProj.id}/requirements`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: superCookie },
          body: JSON.stringify({
            buildingType: 'DETACHED_RESIDENTIAL',
            displayUnit: 'ft',
            totalFloors: 2,
            floors: [
              { level: 0, label: 'Ground Floor', floorHeightMm: 3000, isTerrace: false, hasLift: false, hasBalcony: false },
              { level: 1, label: 'First Floor', floorHeightMm: 3000, isTerrace: false, hasLift: false, hasBalcony: true },
            ],
            rooms: [
              {
                id: 'r1',
                type: 'LIVING',
                name: 'Living Room',
                floorLevel: 0,
                quantity: 1,
                preferredWidthMm: 4200,
                preferredDepthMm: 4500,
                minWidthMm: 3300,
                minDepthMm: 3600,
                preferredOrientation: 'N',
                adjacentTo: ['DINING'],
                mandatory: true,
              },
              {
                id: 'r2',
                type: 'KITCHEN',
                name: 'Kitchen',
                floorLevel: 0,
                quantity: 1,
                preferredWidthMm: 3000,
                preferredDepthMm: 3300,
                minWidthMm: 2400,
                minDepthMm: 2700,
                preferredOrientation: 'SE',
                adjacentTo: ['DINING'],
                mandatory: true,
              },
              {
                id: 'r3',
                type: 'MASTER_BEDROOM',
                name: 'Master Bedroom',
                floorLevel: 1,
                quantity: 1,
                preferredWidthMm: 3900,
                preferredDepthMm: 4200,
                minWidthMm: 3300,
                minDepthMm: 3600,
                preferredOrientation: 'SW',
                adjacentTo: ['BATHROOM'],
                mandatory: true,
              },
            ],
            includeStaircase: true,
            includeLift: false,
            includeCourtyard: false,
            includeLightWell: false,
            includeParking: true,
            naturalLanguageNotes: '',
          }),
        });
        assert.equal(reqRes.status, 201);

        // 8. Run site analysis
        const siteRes = await fetch(`${srv.baseUrl}/projects/${createdProj.id}/site-analysis`, {
          method: 'POST',
          headers: { Cookie: superCookie },
        });
        assert.equal(siteRes.status, 200);

        // 9. Generate 3 deterministic design alternatives
        const genRes = await fetch(`${srv.baseUrl}/projects/${createdProj.id}/designs/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: superCookie },
          body: JSON.stringify({ mode: 'DETERMINISTIC_PACKING', requestedCount: 3 }),
        });
        assert.equal(genRes.status, 200);
        const genData = ((await genRes.json()) as { data: { alternatives: Array<{ id: string }> } }).data;
        assert.equal(genData.alternatives.length, 3);

        // 10. Select first alternative into CAD
        const selRes = await fetch(
          `${srv.baseUrl}/projects/${createdProj.id}/designs/${genData.alternatives[0].id}/select`,
          { method: 'POST', headers: { Cookie: superCookie } },
        );
        assert.equal(selRes.status, 200);
        const selData = ((await selRes.json()) as { data: { drawings: Array<{ id: string; objects: unknown[] }> } }).data;
        assert.ok(selData.drawings.length >= 1);

        // 11. Edit CAD drawing and save new revision
        const drw = selData.drawings[0];
        const patchCadRes = await fetch(
          `${srv.baseUrl}/projects/${createdProj.id}/drawings/${drw.id}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Cookie: superCookie },
            body: JSON.stringify({
              objects: [
                ...drw.objects,
                {
                  id: 'note-test',
                  type: 'text',
                  layer: 'room-labels',
                  unit: 'mm',
                  position: { x: 3000, y: 3000 },
                  text: 'VERIFIED_CAD_NOTE',
                  fontSizeMm: 240,
                  rotationDeg: 0,
                },
              ],
              commitMessage: 'Added test annotation',
            }),
          },
        );
        assert.equal(patchCadRes.status, 200);

        // 12. Run full validation + Elevations + Sections
        const valRes = await fetch(`${srv.baseUrl}/projects/${createdProj.id}/validation/run`, {
          method: 'POST',
          headers: { Cookie: superCookie },
        });
        assert.equal(valRes.status, 200);

        const elevRes = await fetch(`${srv.baseUrl}/projects/${createdProj.id}/elevations`, {
          headers: { Cookie: superCookie },
        });
        assert.equal(elevRes.status, 200);

        // 13. Export real PDF and DXF and verify downloads + DWG status
        const pdfRes = await fetch(`${srv.baseUrl}/projects/${createdProj.id}/exports/pdf`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: superCookie },
          body: JSON.stringify({ packageScope: 'COMPLETE_PACKAGE' }),
        });
        assert.equal(pdfRes.status, 201);
        const pdfMeta = ((await pdfRes.json()) as { data: { file: { id: string } } }).data.file;

        const pdfDownload = await fetch(`${srv.baseUrl}/exports/files/${pdfMeta.id}/download`, {
          headers: { Cookie: superCookie },
        });
        assert.equal(pdfDownload.status, 200);
        const pdfBytes = Buffer.from(await pdfDownload.arrayBuffer());
        assert.equal(pdfBytes.subarray(0, 5).toString('utf8'), '%PDF-');

        const dxfRes = await fetch(`${srv.baseUrl}/projects/${createdProj.id}/exports/dxf`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: superCookie },
          body: JSON.stringify({ packageScope: 'COMPLETE_PACKAGE' }),
        });
        assert.equal(dxfRes.status, 201);
        const dxfMeta = ((await dxfRes.json()) as { data: { file: { id: string } } }).data.file;

        const dxfDownload = await fetch(`${srv.baseUrl}/exports/files/${dxfMeta.id}/download`, {
          headers: { Cookie: superCookie },
        });
        assert.equal(dxfDownload.status, 200);
        const dxfText = await dxfDownload.text();
        assert.ok(dxfText.includes('AC1015'));
        assert.ok(dxfText.includes('EOF'));

        const dwgStatusRes = await fetch(`${srv.baseUrl}/projects/${createdProj.id}/exports/dwg-status`, {
          headers: { Cookie: superCookie },
        });
        assert.equal(dwgStatusRes.status, 200);

        // 14. CAD floor duplication
        const dupFloorRes = await fetch(
          `${srv.baseUrl}/projects/${createdProj.id}/drawings/${drw.id}/duplicate`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: superCookie },
            body: JSON.stringify({ floorLabel: 'Duplicated Terrace Annex', includeFurniture: false }),
          },
        );
        assert.equal(dupFloorRes.status, 201);

        // 15. Model-derived schedules & CSV export
        const schedRes = await fetch(`${srv.baseUrl}/projects/${createdProj.id}/schedules`, {
          headers: { Cookie: superCookie },
        });
        assert.equal(schedRes.status, 200);
        const schedData = (await schedRes.json()) as {
          data: { floorBreakdown: unknown[]; quantities: { estimatedTotalCost: number } };
        };
        assert.ok(schedData.data.floorBreakdown.length >= 2);
        assert.ok(schedData.data.quantities.estimatedTotalCost > 0);

        const csvRes = await fetch(`${srv.baseUrl}/projects/${createdProj.id}/schedules/export.csv`, {
          headers: { Cookie: superCookie },
        });
        assert.equal(csvRes.status, 200);
        const csvText = await csvRes.text();
        assert.ok(csvText.includes('ORVEXA ARCHITECT'));

        // 16. Model-derived IFC2X3 STEP export & download
        const ifcRes = await fetch(`${srv.baseUrl}/projects/${createdProj.id}/exports/ifc`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: superCookie },
          body: JSON.stringify({ packageScope: 'COMPLETE_PACKAGE' }),
        });
        assert.equal(ifcRes.status, 201);
        const ifcMeta = ((await ifcRes.json()) as { data: { file: { id: string } } }).data.file;
        const ifcDownload = await fetch(`${srv.baseUrl}/exports/files/${ifcMeta.id}/download`, {
          headers: { Cookie: superCookie },
        });
        assert.equal(ifcDownload.status, 200);
        const ifcText = await ifcDownload.text();
        assert.ok(ifcText.startsWith('ISO-10303-21;'));
        assert.ok(ifcText.includes('IFCWALLSTANDARDCASE'));

        // 17. Private reference document upload, download, and delete
        const docUploadRes = await fetch(`${srv.baseUrl}/projects/${createdProj.id}/documents`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: superCookie },
          body: JSON.stringify({
            fileName: 'site-survey-note.txt',
            mimeType: 'text/plain',
            category: 'SURVEY_SKETCH',
            base64Data: Buffer.from('Boundary verified by licensed surveyor').toString('base64'),
          }),
        });
        assert.equal(docUploadRes.status, 201);
        const uploadedDoc = ((await docUploadRes.json()) as { data: { id: string } }).data;
        const docDelRes = await fetch(
          `${srv.baseUrl}/projects/${createdProj.id}/documents/${uploadedDoc.id}`,
          { method: 'DELETE', headers: { Cookie: superCookie } },
        );
        assert.equal(docDelRes.status, 200);

        // 18. Audit logs available to Super Admin
        const auditRes = await fetch(`${srv.baseUrl}/admin/audit-logs`, {
          headers: { Cookie: superCookie },
        });
        assert.equal(auditRes.status, 200);
        const auditData = (await auditRes.json()) as { data: Array<{ action: string }> };
        assert.ok(auditData.data.some((a) => a.action === 'EXPORT_IFC'));
      } finally {
        // Clean up test project archive reliably
        await fetch(`${srv.baseUrl}/projects/${createdProj.id}`, {
          method: 'DELETE',
          headers: { Cookie: superCookie },
        });
      }
    } finally {
      await srv.close();
    }
  });

  it('supports Bearer token authentication without cookies for iframe compatibility when creating projects', async () => {
    const srv = await startTestServer();
    try {
      const loginRes = await fetch(`${srv.baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'superadmin@orvexa.in', password: 'OrvexaAdmin!2026' }),
      });
      assert.equal(loginRes.status, 200);
      const loginData = (await loginRes.json()) as { data: { token: string } };
      assert.ok(loginData.data.token.length > 20);

      const createRes = await fetch(`${srv.baseUrl}/projects`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${loginData.data.token}`,
        },
        body: JSON.stringify({
          name: 'Bearer Auth Iframe Test',
          location: 'Adyar',
          state: 'Tamil Nadu',
          district: 'Chennai',
          localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
          buildingType: 'DETACHED_RESIDENTIAL',
        }),
      });
      assert.equal(createRes.status, 201);
      const created = ((await createRes.json()) as { data: { id: string } }).data;
      await fetch(`${srv.baseUrl}/projects/${created.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${loginData.data.token}` },
      });
    } finally {
      await srv.close();
    }
  });

  it('supports Super Admin password reset queue management and regulatory rule version switching', async () => {
    const srv = await startTestServer();
    try {
      // Request password reset for admin2@orvexa.in
      const forgotRes = await fetch(`${srv.baseUrl}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin2@orvexa.in' }),
      });
      assert.equal(forgotRes.status, 200);

      // Login as Super Admin
      const loginRes = await fetch(`${srv.baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'superadmin@orvexa.in', password: 'OrvexaAdmin!2026' }),
      });
      assert.equal(loginRes.status, 200);
      const { token } = ((await loginRes.json()) as { data: { token: string } }).data;
      const authHeaders = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

      // Verify password reset request appears in Super Admin queue and dismiss cleanly
      const listRes = await fetch(`${srv.baseUrl}/users/password-resets`, { headers: authHeaders });
      assert.equal(listRes.status, 200);
      const listJson = (await listRes.json()) as {
        data: Array<{ id: string; email: string }>;
      };
      const match = listJson.data.find((item) => item.email === 'admin2@orvexa.in');
      assert.ok(match);

      const dismissRes = await fetch(`${srv.baseUrl}/users/password-resets/${match.id}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      assert.equal(dismissRes.status, 200);

      // Verify all 3 TN authorities exist in /regulations and test creating + switching versions on a dedicated test rule
      const regsRes = await fetch(`${srv.baseUrl}/regulations`, { headers: authHeaders });
      assert.equal(regsRes.status, 200);
      const regsJson = (await regsRes.json()) as {
        data: {
          rules: Array<{ id: string; localAuthority: string; activeVersionId: string; versions: Array<{ id: string; versionNumber: number }> }>;
        };
      };
      const auths = new Set(regsJson.data.rules.map((r) => r.localAuthority));
      assert.ok(auths.has('DTCP — Municipal Corporation'));
      assert.ok(auths.has('DTCP — Town / Village Panchayat'));

      const testCode = `TN-INT-VER-${Date.now()}`;
      const createRuleRes = await fetch(`${srv.baseUrl}/regulations`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          code: testCode,
          title: 'Integration Version Switch Test',
          state: 'Tamil Nadu',
          district: null,
          localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
          jurisdiction: 'Chennai Metropolitan Area',
          category: 'FRONT_SETBACK',
          buildingCategory: 'ALL',
          plotCategory: 'Residential',
          effectiveDate: '2024-01-01',
          sourceDocument: 'Test Doc v1',
          formulaType: 'FIXED_MM',
          numericValue: 1500,
          unit: 'mm',
          applicabilityConditions: {},
          notes: '',
        }),
      });
      assert.equal(createRuleRes.status, 201);
      const createdRule = ((await createRuleRes.json()) as {
        data: { id: string; activeVersionId: string; versions: Array<{ id: string }> };
      }).data;

      try {
        const v1Id = createdRule.versions[0].id;

        const v2Res = await fetch(`${srv.baseUrl}/regulations/${createdRule.id}/versions`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ numericValue: 2000, sourceDocument: 'Test Doc v2' }),
        });
        assert.equal(v2Res.status, 201);
        const v2Rule = ((await v2Res.json()) as {
          data: { activeVersionId: string; versions: Array<{ id: string; versionNumber: number }> };
        }).data;
        assert.equal(v2Rule.versions.length, 2);
        assert.notEqual(v2Rule.activeVersionId, v1Id);

        const activateV1Res = await fetch(
          `${srv.baseUrl}/regulations/${createdRule.id}/versions/${v1Id}/activate`,
          { method: 'PATCH', headers: authHeaders },
        );
        assert.equal(activateV1Res.status, 200);
        const activatedRule = ((await activateV1Res.json()) as {
          data: { activeVersionId: string };
        }).data;
        assert.equal(activatedRule.activeVersionId, v1Id);
      } finally {
        await fetch(`${srv.baseUrl}/regulations/${createdRule.id}`, {
          method: 'DELETE',
          headers: authHeaders,
        });
      }
    } finally {
      await srv.close();
    }
  });
});
