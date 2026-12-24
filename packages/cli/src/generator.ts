import { extractableFrameworks, generateProvider } from './generate.js';
import { DEFAULT_FEATURES } from './registry.js';
import type { OidcFeatureConfig } from './registry.js';
import type { GeneratedFile } from './generated-file.js';
import type { DbKind } from './db.js';
import type { StepChanges } from './steps/config.js';

export interface GenerateOptions {
  /** Target framework name */
  framework: string;
  /** Output directory path */
  outputDir: string;
  /** Feature toggles for the generated provider (default: every feature enabled) */
  features?: OidcFeatureConfig;
  /**
   * Custom scopes the generated provider accepts (default: none declared, so no
   * scope policy is generated and the provider keeps accepting any scope value).
   */
  scopes?: string[];
  /** Generate db/ and keep the provider's data in SQL tables or a key-value store (default: none). */
  db?: DbKind;
  /** `--flow`: rearranged steps per endpoint (default: the catalog's steps everywhere). */
  steps?: Record<string, string[]>;
  /** `--flow`: endpoint mount order (default: the catalog order). */
  endpointOrder?: string[];
  /** The steps.config.ts the user edited (default: none, and an empty one is generated). */
  stepsConfig?: string;
}

export interface GenerateResult {
  files: GeneratedFile[];
  framework: string;
  /** The lines of stepsConfig that no longer match the steps of this generation. */
  stepChanges: StepChanges;
}

/**
 * Generate OIDC provider code for the specified framework.
 */
export function generate(options: GenerateOptions): GenerateResult {
  const {
    framework,
    outputDir,
    features = { ...DEFAULT_FEATURES },
    scopes = [],
    db,
    steps = {},
    endpointOrder,
    stepsConfig,
  } = options;

  if (extractableFrameworks().includes(framework)) {
    const { files, stepChanges } = generateProvider({
      framework,
      features,
      scopes,
      steps,
      ...(db === undefined ? {} : { db }),
      ...(stepsConfig === undefined ? {} : { stepsConfig }),
    });
    void outputDir;
    void endpointOrder;
    return { files, framework, stepChanges };
  }

  const available = getAvailableFrameworks().join(', ');
  throw new Error(`Unknown framework: "${framework}". Available frameworks: ${available}`);
}

/** The frameworks generate accepts: the ones extract.json describes. */
export function getAvailableFrameworks(): string[] {
  return extractableFrameworks();
}
