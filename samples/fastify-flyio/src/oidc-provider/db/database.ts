export type SqlValue = string | number | null;

export interface SqlStatement {
  sql: string;
  params: SqlValue[];
}

export interface SqlDatabase {
  all<Row>(statement: SqlStatement): Promise<Row[]>;
  run(statement: SqlStatement): Promise<{ changes: number }>;
}
