import crypto from 'node:crypto';
import { Router } from 'express';
import { createRegulationRuleSchema, verifyRegulationVersionSchema } from '@orvexa/shared-schemas';
import { TAMIL_NADU_JURISDICTIONS } from '@orvexa/regulatory-engine';
import type { RegulatoryRuleRecord, RegulatoryRuleVersionRecord } from '@orvexa/shared-types';
import { db } from '../../infrastructure/database/local-store.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requirePermission,
} from '../../common/middleware/auth.middleware.ts';
import { AppError, validateBody } from '../../common/middleware/error.middleware.ts';

export const regulationsRouter = Router();
regulationsRouter.use(requireAuth);

regulationsRouter.get('/', (req, res) => {
  const stateFilter = String(req.query.state || '').trim().toLowerCase();
  let rules = db.read().regulatoryRules;
  if (stateFilter) {
    rules = rules.filter((r) => r.state.toLowerCase() === stateFilter);
  }
  return res.json({
    success: true,
    data: {
      rules,
      jurisdictions: TAMIL_NADU_JURISDICTIONS,
    },
  });
});

regulationsRouter.post(
  '/',
  requirePermission('regulations:manage'),
  validateBody(createRegulationRuleSchema),
  (req: AuthenticatedRequest, res) => {
    const body = req.body as {
      code: string;
      title: string;
      state: string;
      district: string | null;
      localAuthority: string;
      jurisdiction: string;
      category: RegulatoryRuleRecord['category'];
      buildingCategory: RegulatoryRuleRecord['buildingCategory'];
      plotCategory: string;
      effectiveDate: string;
      sourceDocument: string;
      formulaType: RegulatoryRuleVersionRecord['formulaType'];
      numericValue: number;
      unit: string;
      applicabilityConditions: RegulatoryRuleVersionRecord['applicabilityConditions'];
      notes: string;
    };

    if (db.read().regulatoryRules.some((r) => r.code.toLowerCase() === body.code.toLowerCase())) {
      throw new AppError(409, 'RULE_CODE_EXISTS', `Rule code ${body.code} already exists.`);
    }

    const now = new Date().toISOString();
    const ruleId = crypto.randomUUID();
    const versionId = crypto.randomUUID();

    const created = db.mutate((draft) => {
      const rule: RegulatoryRuleRecord = {
        id: ruleId,
        code: body.code,
        title: body.title,
        state: body.state,
        district: body.district,
        localAuthority: body.localAuthority,
        jurisdiction: body.jurisdiction,
        category: body.category,
        buildingCategory: body.buildingCategory,
        plotCategory: body.plotCategory,
        activeVersionId: versionId,
        versions: [
          {
            id: versionId,
            ruleId,
            versionNumber: 1,
            effectiveDate: body.effectiveDate,
            sourceDocument: body.sourceDocument,
            applicabilityConditions: body.applicabilityConditions,
            formulaType: body.formulaType,
            numericValue: body.numericValue,
            unit: body.unit,
            verificationStatus: 'UNVERIFIED',
            reviewerName: null,
            reviewedAt: null,
            notes: body.notes,
            createdAt: now,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };
      draft.regulatoryRules.unshift(rule);
      return rule;
    });

    return res.status(201).json({ success: true, data: created });
  },
);

regulationsRouter.post(
  '/:id/versions',
  requirePermission('regulations:manage'),
  validateBody(createRegulationRuleSchema.partial()),
  (req: AuthenticatedRequest, res) => {
    const rule = db.read().regulatoryRules.find((r) => r.id === req.params.id);
    if (!rule) throw new AppError(404, 'RULE_NOT_FOUND', 'Regulatory rule not found.');

    const body = req.body as Partial<RegulatoryRuleVersionRecord>;
    const prev = rule.versions[rule.versions.length - 1];
    const now = new Date().toISOString();
    const versionId = crypto.randomUUID();

    const updated = db.mutate((draft) => {
      const target = draft.regulatoryRules.find((r) => r.id === rule.id)!;
      const newVersion: RegulatoryRuleVersionRecord = {
        id: versionId,
        ruleId: rule.id,
        versionNumber: (prev?.versionNumber ?? 0) + 1,
        effectiveDate: body.effectiveDate ?? prev?.effectiveDate ?? now.slice(0, 10),
        sourceDocument: body.sourceDocument ?? prev?.sourceDocument ?? 'Pending source document',
        applicabilityConditions: body.applicabilityConditions ?? prev?.applicabilityConditions ?? {},
        formulaType: body.formulaType ?? prev?.formulaType ?? 'FIXED_MM',
        numericValue: body.numericValue ?? prev?.numericValue ?? 0,
        unit: body.unit ?? prev?.unit ?? 'mm',
        verificationStatus: 'UNVERIFIED',
        reviewerName: null,
        reviewedAt: null,
        notes: body.notes ?? prev?.notes ?? '',
        createdAt: now,
      };
      target.versions.push(newVersion);
      target.activeVersionId = versionId;
      target.updatedAt = now;
      return target;
    });

    return res.status(201).json({ success: true, data: updated });
  },
);

regulationsRouter.patch(
  '/:id/verify',
  requirePermission('regulations:verify'),
  validateBody(verifyRegulationVersionSchema),
  (req: AuthenticatedRequest, res) => {
    const rule = db.read().regulatoryRules.find((r) => r.id === req.params.id);
    if (!rule) throw new AppError(404, 'RULE_NOT_FOUND', 'Regulatory rule not found.');

    const { verificationStatus, notes } = req.body as {
      verificationStatus: 'VERIFIED' | 'UNVERIFIED' | 'DEPRECATED';
      notes?: string;
    };

    const now = new Date().toISOString();
    const updated = db.mutate((draft) => {
      const target = draft.regulatoryRules.find((r) => r.id === rule.id)!;
      const activeVer = target.versions.find((v) => v.id === target.activeVersionId);
      if (!activeVer) throw new AppError(404, 'RULE_VERSION_NOT_FOUND', 'Active rule version missing.');
      if (verificationStatus === 'VERIFIED' && activeVer.numericValue <= 0) {
        throw new AppError(
          400,
          'INVALID_RULE_VALUE',
          'Cannot verify a rule whose numeric value is 0. Create a new rule version with an authoritative value first.',
        );
      }
      activeVer.verificationStatus = verificationStatus;
      activeVer.reviewerName = req.authUser!.fullName;
      activeVer.reviewedAt = now;
      if (notes !== undefined) activeVer.notes = notes;
      target.updatedAt = now;
      return target;
    });

    return res.json({ success: true, data: updated });
  },
);

regulationsRouter.patch(
  '/:id/versions/:versionId/activate',
  requirePermission('regulations:manage'),
  (req: AuthenticatedRequest, res) => {
    const rule = db.read().regulatoryRules.find((r) => r.id === req.params.id);
    if (!rule) throw new AppError(404, 'RULE_NOT_FOUND', 'Regulatory rule not found.');

    const version = rule.versions.find((v) => v.id === req.params.versionId);
    if (!version) throw new AppError(404, 'RULE_VERSION_NOT_FOUND', 'Rule version not found.');

    const now = new Date().toISOString();
    const updated = db.mutate((draft) => {
      const target = draft.regulatoryRules.find((r) => r.id === rule.id)!;
      target.activeVersionId = version.id;
      target.updatedAt = now;
      return target;
    });

    return res.json({ success: true, data: updated });
  },
);

regulationsRouter.delete(
  '/:id',
  requirePermission('regulations:manage'),
  (req: AuthenticatedRequest, res) => {
    const idx = db.read().regulatoryRules.findIndex((r) => r.id === req.params.id);
    if (idx === -1) throw new AppError(404, 'RULE_NOT_FOUND', 'Regulatory rule not found.');
    db.mutate((draft) => {
      draft.regulatoryRules.splice(idx, 1);
    });
    return res.json({ success: true, data: { deleted: true } });
  },
);
