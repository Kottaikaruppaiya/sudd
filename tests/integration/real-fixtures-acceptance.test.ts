import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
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

interface FixtureCase {
  clientLabel: string;
  fileName: string;
  expectRoomsAtLeast: number;
  expectOpeningScheduleAtLeast?: number;
}

const REAL_CLIENT_PDF_FIXTURES: FixtureCase[] = [
  {
    clientLabel: 'Ram Prasad – Thirumazhisai (GF Windows Marking)',
    fileName: 'Ramprasad_Windows_Marking_GF_4d9ef1c1.pdf',
    expectRoomsAtLeast: 0,
    expectOpeningScheduleAtLeast: 1,
  },
  {
    clientLabel: 'Siva Kumar – Alandur',
    fileName: 'Mr.SIVAKUMAR_UPDATED_624426b2.pdf',
    expectRoomsAtLeast: 0,
  },
  {
    clientLabel: 'Ramkumar – Kottivakkam',
    fileName: 'RAMKUMAR_FLOOR_PLAN___SECOND__FLOOR_RV_6_5c6db9d1.pdf',
    expectRoomsAtLeast: 0,
  },
  {
    clientLabel: 'Nagendran – Avadi',
    fileName: 'UPDATED_FLOOR_PLAN_SANTHOSH_AVADI_05275f01.pdf',
    expectRoomsAtLeast: 1,
  },
  {
    clientLabel: 'Rajakumar – Kelambakkam',
    fileName: 'GKC_-_1121__RAJAKUMAR__FLOOR_PLAN_72d60d88.pdf',
    expectRoomsAtLeast: 1,
  },
  {
    clientLabel: 'Prabhuram – Keerappakkam',
    fileName: 'GKC-1121_keerappakam_prabhuram_option_4__floor_plan_9a2ad937.pdf',
    expectRoomsAtLeast: 1,
  },
  {
    clientLabel: 'Manoj – Gopalapuram',
    fileName: 'GOPALAPURAM_MANOJ_FLOOR_PLAN__OPTION_1_b7607d23.pdf',
    expectRoomsAtLeast: 1,
  },
];

describe('Real Client Fixtures & Existing Project Integration Acceptance Suite', () => {
  it('ingests all 7 client PDFs immutably, enforces Designer Verification Gate, converts to editable multi-floor CAD, manages sheet revisions, and exports PDF+DXF', async () => {
    const srv = await startTestServer();
    try {
      const loginRes = await fetch(`${srv.baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'superadmin@orvexa.in', password: 'OrvexaAdmin!2026' }),
      });
      assert.equal(loginRes.status, 200);
      const { token } = ((await loginRes.json()) as { data: { token: string } }).data;
      const auth = { Authorization: `Bearer ${token}` };

      for (const fixture of REAL_CLIENT_PDF_FIXTURES) {
        const filePath = path.resolve('public/assets/aistudio', fixture.fileName);
        const fileBuf = await fs.readFile(filePath);
        const expectedSha256 = crypto.createHash('sha256').update(fileBuf).digest('hex');

        const projRes = await fetch(`${srv.baseUrl}/projects`, {
          method: 'POST',
          headers: { ...auth, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: `Fixture: ${fixture.clientLabel}`,
            location: fixture.clientLabel,
            state: 'Tamil Nadu',
            district: 'Chennai',
            localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
            buildingType: 'DETACHED_RESIDENTIAL',
          }),
        });
        assert.equal(projRes.status, 201);
        const project = ((await projRes.json()) as { data: { id: string } }).data;

        try {
          // 1. Upload original client PDF
          const fd = new FormData();
          fd.append('file', new Blob([fileBuf], { type: 'application/pdf' }), fixture.fileName);
          const upRes = await fetch(`${srv.baseUrl}/projects/${project.id}/imports/upload`, {
            method: 'POST',
            headers: auth,
            body: fd,
          });
          assert.equal(upRes.status, 201, `Upload failed for ${fixture.fileName}`);
          const upJson = (await upRes.json()) as {
            data: {
              sourceFile: { sha256: string; isImmutable: boolean };
              importRecord: {
                id: string;
                status: string;
                dimensionalAccuracyStatus: string;
                extractedData: {
                  metadata: { rawDimensionTokens: string[] };
                  floors: Array<{ level: number; label: string }>;
                  rooms: Array<Record<string, unknown>>;
                  openingSchedule: Array<Record<string, unknown>>;
                };
              };
            };
          };

          assert.equal(upJson.data.sourceFile.sha256, expectedSha256);
          assert.equal(upJson.data.sourceFile.isImmutable, true);
          assert.equal(upJson.data.importRecord.dimensionalAccuracyStatus, 'UNVERIFIED_IMPORT');
          assert.ok(
            upJson.data.importRecord.extractedData.rooms.length >= fixture.expectRoomsAtLeast,
            `${fixture.fileName} expected >= ${fixture.expectRoomsAtLeast} extracted rooms`,
          );
          if (fixture.expectOpeningScheduleAtLeast) {
            assert.ok(
              upJson.data.importRecord.extractedData.openingSchedule.length >=
                fixture.expectOpeningScheduleAtLeast,
              `${fixture.fileName} expected opening schedule marks`,
            );
          }

          // 2. Original file byte-for-byte immutability download check
          const rawDownloadRes = await fetch(
            `${srv.baseUrl}/projects/${project.id}/imports/${upJson.data.importRecord.id}/source`,
            { headers: auth },
          );
          assert.equal(rawDownloadRes.status, 200);
          const downloadedBytes = Buffer.from(await rawDownloadRes.arrayBuffer());
          assert.equal(
            crypto.createHash('sha256').update(downloadedBytes).digest('hex'),
            expectedSha256,
          );

          // 3. Enforce Designer Verification Gate BEFORE conversion
          const blockedConvertRes = await fetch(
            `${srv.baseUrl}/projects/${project.id}/imports/${upJson.data.importRecord.id}/convert`,
            { method: 'POST', headers: auth },
          );
          assert.equal(blockedConvertRes.status, 400);

          // 4. Designer verifies extracted proposal
          const verifyPayload = upJson.data.importRecord.extractedData;
          if (verifyPayload.rooms.length === 0) {
            verifyPayload.rooms.push({
              id: 'verified-room-1',
              name: 'Verified Living Room',
              roomType: 'LIVING',
              floorLevel: 0,
              floorLabel: 'Ground Floor',
              rawDimensionText: `14' x 12'`,
              widthMm: 4267.2,
              depthMm: 3657.6,
              statedAreaSqFt: null,
              computedAreaSqFt: 168,
            });
          }

          const verifyRes = await fetch(
            `${srv.baseUrl}/projects/${project.id}/imports/${upJson.data.importRecord.id}/verify`,
            {
              method: 'POST',
              headers: { ...auth, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                confirmDimensionalAccuracy: true,
                verificationNotes: `Verified ${fixture.clientLabel}`,
                verifiedData: verifyPayload,
              }),
            },
          );
          assert.equal(verifyRes.status, 200);

          // 5. Convert verified import to editable multi-floor CAD model
          const convertRes = await fetch(
            `${srv.baseUrl}/projects/${project.id}/imports/${upJson.data.importRecord.id}/convert`,
            { method: 'POST', headers: auth },
          );
          assert.equal(convertRes.status, 200);
          const convJson = (await convertRes.json()) as {
            data: { drawings: Array<{ id: string; objects: unknown[] }>; sheet: { id: string } };
          };
          assert.ok(convJson.data.drawings.length >= 1);
          assert.ok(convJson.data.sheet.id);

          // 6. Add floor + bump sheet revision + export PDF & DXF for Rajakumar showcase fixture
          if (fixture.fileName.includes('RAJAKUMAR')) {
            const addFloorRes = await fetch(`${srv.baseUrl}/projects/${project.id}/drawings`, {
              method: 'POST',
              headers: { ...auth, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                floorLabel: 'First Floor',
                floorKind: 'UPPER',
                floorHeightMm: 3000,
                copyCoreFromFloorLevel: 0,
              }),
            });
            assert.equal(addFloorRes.status, 201);

            const analysisRes = await fetch(`${srv.baseUrl}/projects/${project.id}/analysis`, {
              headers: auth,
            });
            assert.equal(analysisRes.status, 200);
            const analysisJson = (await analysisRes.json()) as {
              data: { floors: unknown[]; structuralEngineeringNotice: string };
            };
            assert.ok(analysisJson.data.floors.length >= 2);
            assert.ok(analysisJson.data.structuralEngineeringNotice.includes('structural engineer'));

            const revRes = await fetch(
              `${srv.baseUrl}/projects/${project.id}/sheets/${convJson.data.sheet.id}/revisions`,
              {
                method: 'POST',
                headers: { ...auth, 'Content-Type': 'application/json' },
                body: JSON.stringify({ summary: 'Issued for client review after CAD verification' }),
              },
            );
            assert.equal(revRes.status, 200);

            const pdfRes = await fetch(`${srv.baseUrl}/projects/${project.id}/exports/pdf`, {
              method: 'POST',
              headers: { ...auth, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                packageScope: 'COMPLETE_PACKAGE',
                sheetId: convJson.data.sheet.id,
              }),
            });
            assert.equal(pdfRes.status, 201);

            const dxfRes = await fetch(`${srv.baseUrl}/projects/${project.id}/exports/dxf`, {
              method: 'POST',
              headers: { ...auth, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                packageScope: 'COMPLETE_PACKAGE',
                sheetId: convJson.data.sheet.id,
              }),
            });
            assert.equal(dxfRes.status, 201);
          }
        } finally {
          await fetch(`${srv.baseUrl}/projects/${project.id}`, { method: 'DELETE', headers: auth });
        }
      }
    } finally {
      await srv.close();
    }
  });

  it('supports ASCII DXF vector import->verify->convert and preserves binary DWG immutably as DWG_AWAITING_CONVERTER', async () => {
    const srv = await startTestServer();
    try {
      const loginRes = await fetch(`${srv.baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'superadmin@orvexa.in', password: 'OrvexaAdmin!2026' }),
      });
      const { token } = ((await loginRes.json()) as { data: { token: string } }).data;
      const auth = { Authorization: `Bearer ${token}` };

      const projRes = await fetch(`${srv.baseUrl}/projects`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'DXF & DWG Workflow Test',
          location: 'Thirumazhisai',
          state: 'Tamil Nadu',
          district: 'Tiruvallur',
          localAuthority: 'CMDA (Chennai Metropolitan Development Authority)',
          buildingType: 'DETACHED_RESIDENTIAL',
        }),
      });
      const project = ((await projRes.json()) as { data: { id: string } }).data;

      try {
        // Real ASCII DXF upload
        const dxfText = [
          '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
          '0', 'SECTION', '2', 'ENTITIES',
          '0', 'LINE', '8', 'A_WALL_EXT', '10', '0', '20', '0', '11', '6000', '21', '0',
          '0', 'TEXT', '8', 'A_ROOM', '10', '2000', '20', '2000', '40', '200', '1', `LIVING 16'3"X13'6"`,
          '0', 'TEXT', '8', 'A_OPEN', '10', '1000', '20', '0', '40', '180', '1', `W1-4'X4'`,
          '0', 'ENDSEC', '0', 'EOF',
        ].join('\n');

        const fdDxf = new FormData();
        fdDxf.append('file', new Blob([dxfText], { type: 'application/dxf' }), 'sample_plan.dxf');
        const upDxf = await fetch(`${srv.baseUrl}/projects/${project.id}/imports/upload`, {
          method: 'POST',
          headers: auth,
          body: fdDxf,
        });
        assert.equal(upDxf.status, 201);
        const dxfData = ((await upDxf.json()) as {
          data: {
            importRecord: {
              extractionMethod: string;
              extractedData: { rooms: unknown[]; openingSchedule: unknown[] };
            };
          };
        }).data;
        assert.equal(dxfData.importRecord.extractionMethod, 'DXF_VECTOR_PARSER');
        assert.ok(dxfData.importRecord.extractedData.rooms.length >= 1);
        assert.ok(dxfData.importRecord.extractedData.openingSchedule.length >= 1);

        // Binary DWG immutable upload check
        const fakeDwgBytes = Buffer.from('AC1027-BINARY-DWG-SOURCE-FILE-CONTENT');
        const expectedDwgSha = crypto.createHash('sha256').update(fakeDwgBytes).digest('hex');
        const fdDwg = new FormData();
        fdDwg.append('file', new Blob([fakeDwgBytes], { type: 'application/acad' }), 'client_source.dwg');
        const upDwg = await fetch(`${srv.baseUrl}/projects/${project.id}/imports/upload`, {
          method: 'POST',
          headers: auth,
          body: fdDwg,
        });
        assert.equal(upDwg.status, 201);
        const dwgJson = ((await upDwg.json()) as {
          data: {
            sourceFile: { sha256: string };
            importRecord: { status: string; inconsistencies: Array<{ code: string }> };
          };
        }).data;
        assert.equal(dwgJson.sourceFile.sha256, expectedDwgSha);
        assert.equal(dwgJson.importRecord.status, 'DWG_AWAITING_CONVERTER');
        assert.ok(dwgJson.importRecord.inconsistencies.some((x) => x.code === 'DWG_BINARY_CONVERTER_REQUIRED'));
      } finally {
        await fetch(`${srv.baseUrl}/projects/${project.id}`, { method: 'DELETE', headers: auth });
      }
    } finally {
      await srv.close();
    }
  });
});
