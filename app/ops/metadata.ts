// Worker op for the document's metadata (src/pdf/metadata.ts): what "Remove metadata" would remove on export.
import { findMetadata } from '../../src/pdf/metadata.ts';
import type { OpModule } from '../opshost.ts';

export const ops: OpModule['ops'] = {
  /** → MetadataFound */
  metadata: async (ctx) => findMetadata((await ctx.edit()).context),
};
