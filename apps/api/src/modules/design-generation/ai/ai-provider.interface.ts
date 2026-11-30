import type { AiDesignProposal } from '@orvexa/design-contracts';
import type { BuildingRequirementsData, PlotData, VastuProfileData } from '@orvexa/shared-types';

export interface AiGenerationInput {
  plot: PlotData;
  requirements: BuildingRequirementsData;
  vastu: VastuProfileData;
  envelopeWidthMm: number;
  envelopeHeightMm: number;
  requestedCount: number;
  promptInstructions?: string;
}

export interface AiProviderMetadata {
  provider: string;
  model: string;
  latencyMs: number;
}

export interface AiDesignProvider {
  readonly providerName: string;
  generateLayoutProposals(input: AiGenerationInput): Promise<{
    proposals: AiDesignProposal[];
    metadata: AiProviderMetadata;
  }>;
}
