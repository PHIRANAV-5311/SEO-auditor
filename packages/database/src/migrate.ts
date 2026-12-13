import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUBRIC_VERSIONS, SCORING_RULES } from '@seo-auditor/shared';
import type { DatabaseConnection } from './client.js';
import { rubricVersions, scoringRules } from './schema/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export async function runMigrations(conn: DatabaseConnection): Promise<void> {
  const sqlPath = join(__dirname, '..', 'drizzle', '0001_initial.sql');
  const sql = await readFile(sqlPath, 'utf8');
  // PGlite supports multi-statement exec; pg also supports multi-statement query
  // Remove pgcrypto extension statement in pglite if unsupported and rely on gen_random_uuid() built-in in PG13+
  const normalizedSql = conn.driver === 'pglite'
    ? sql.replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', '')
    : sql;
  await conn.executeSql(normalizedSql);
  await conn.executeSql(`ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';`);

  await seedRubricAndRules(conn);
}

export async function seedRubricAndRules(conn: DatabaseConnection): Promise<void> {
  for (const rubric of Object.values(RUBRIC_VERSIONS)) {
    await conn.db
      .insert(rubricVersions)
      .values({
        version: rubric.version,
        weightsJson: rubric.weights,
        minimumReliabilityCoverage: rubric.minimumReliabilityCoverage,
        description: rubric.description,
      })
      .onConflictDoNothing();
  }

  for (const rule of Object.values(SCORING_RULES)) {
    await conn.db
      .insert(scoringRules)
      .values({
        ruleId: rule.ruleId,
        ruleVersion: rule.ruleVersion,
        issueFamily: rule.issueFamily,
        category: rule.category,
        severity: rule.severity,
        baseDeduction: rule.baseDeduction,
        deductionCap: rule.deductionCap,
        definitionJson: rule as unknown as Record<string, unknown>,
      })
      .onConflictDoUpdate({
        target: scoringRules.ruleId,
        set: {
          ruleVersion: rule.ruleVersion,
          baseDeduction: rule.baseDeduction,
          deductionCap: rule.deductionCap,
          definitionJson: rule as unknown as Record<string, unknown>,
        },
      });
  }
}
