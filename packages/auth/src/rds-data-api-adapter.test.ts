import {
  BeginTransactionCommand,
  CommitTransactionCommand,
  ExecuteStatementCommand,
  type Field,
  RDSDataClient,
  RollbackTransactionCommand,
} from '@aws-sdk/client-rds-data';
import { drizzleAdapter } from '@better-auth/drizzle-adapter/relations-v2';
import { betterAuth } from 'better-auth';
import { drizzle } from 'drizzle-orm/aws-data-api/pg';
import { describe, expect, it } from 'vite-plus/test';
import * as schema from './schema.ts';

type Scalar = string | number | boolean | null;
type Row = Record<string, Scalar>;
type Store = Map<string, Row[]>;

const timestampColumns = new Set([
  'created_at',
  'updated_at',
  'expires_at',
  'access_token_expires_at',
  'refresh_token_expires_at',
]);

const booleanColumns = new Set(['email_verified']);

const formatTimestamp = (date: Date): string =>
  date.toISOString().replace('T', ' ').replace('Z', '');

const fieldValue = (field: Field | undefined): Scalar => {
  if (!field || field.isNull) return null;
  if (field.stringValue !== undefined) return field.stringValue;
  if (field.booleanValue !== undefined) return field.booleanValue;
  if (field.longValue !== undefined) return field.longValue;
  if (field.doubleValue !== undefined) return field.doubleValue;
  throw new Error(`Unsupported Data API field ${JSON.stringify(field)}`);
};

const toField = (column: string, value: Scalar | undefined): Field => {
  if (value === null || value === undefined) return { isNull: true };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return { longValue: value };
  if (typeof value === 'string') return { stringValue: value };
  throw new Error(`Cannot encode ${column}=${JSON.stringify(value)}`);
};

const typeName = (column: string): string => {
  if (timestampColumns.has(column)) return 'timestamp';
  if (booleanColumns.has(column)) return 'bool';
  return 'text';
};

const identifiers = (sql: string): string[] =>
  [...sql.matchAll(/"([^"]+)"/g)].map((match) => match[1] ?? '');

const tableName = (sql: string): string => {
  const match = /(?:into|update|from|delete from)\s+(?:"[^"]+"\.)?"([^"]+)"/i.exec(sql);
  if (!match?.[1]) throw new Error(`No table in ${sql}`);
  return match[1];
};

const comparisons = (sql: string): { column: string; operator: string; parameter: string }[] =>
  [...sql.matchAll(/"([a-z0-9_]+)"\s*(=|>=|<=|>|<)\s*:(\d+)::/gi)].map((match) => ({
    column: match[1] ?? '',
    operator: match[2] ?? '=',
    parameter: match[3] ?? '',
  }));

const parameter = (
  parameters: { name?: string; value?: Field }[] | undefined,
  name: string,
): Scalar => {
  const found = parameters?.find((entry) => entry.name === name);
  return fieldValue(found?.value);
};

const whereClause = (sql: string): string =>
  /where\s+([\s\S]+?)(?:\s+returning|\s+limit|$)/i.exec(sql)?.[1] ?? '';

const matches = (
  row: Row,
  sql: string,
  parameters: { name?: string; value?: Field }[] | undefined,
): boolean =>
  comparisons(whereClause(sql)).every((comparison) => {
    const left = row[comparison.column];
    const right = parameter(parameters, comparison.parameter);
    if (left === null || right === null) return left === right;
    if (comparison.operator === '=') return String(left) === String(right);
    if (comparison.operator === '>') return String(left) > String(right);
    if (comparison.operator === '>=') return String(left) >= String(right);
    if (comparison.operator === '<') return String(left) < String(right);
    return String(left) <= String(right);
  });

const valueTokens = (sql: string): string[] => {
  const values = /values\s*\((.*)\)/i.exec(sql)?.[1];
  if (!values) return [];
  return values.split(',').map((token) => token.trim());
};

const tokenValue = (
  token: string,
  parameters: { name?: string; value?: Field }[] | undefined,
  now: string,
): Scalar => {
  if (/^now\(\)$/i.test(token)) return now;
  if (/^default$/i.test(token)) return null;
  const parameterName = /:(\d+)::/.exec(token)?.[1];
  if (!parameterName) throw new Error(`Unhandled SQL value ${token}`);
  return parameter(parameters, parameterName);
};

const recordsFor = (rows: Row[], columns: string[]) => ({
  columnMetadata: columns.map((name) => ({ name, typeName: typeName(name) })),
  numberOfRecordsUpdated: rows.length,
  records: rows.map((row) => columns.map((column) => toField(column, row[column]))),
});

class DataApiDatabase extends RDSDataClient {
  readonly events: string[] = [];
  private readonly committed: Store = new Map();
  private readonly transactions = new Map<string, Store>();
  private nextId = 0;

  constructor() {
    super({ region: 'us-east-2' });
  }

  override send(command: {
    constructor: { name: string };
    input?: {
      parameters?: { name?: string; value?: Field }[];
      sql?: string;
      transactionId?: string;
    };
  }): Promise<{
    columnMetadata?: { name?: string; typeName?: string }[];
    numberOfRecordsUpdated?: number;
    records?: Field[][];
    transactionId?: string;
  }> {
    if (command instanceof BeginTransactionCommand) {
      const transactionId = `tx-${(this.nextId += 1).toString()}`;
      this.transactions.set(transactionId, cloneStore(this.committed));
      this.events.push('begin');
      return Promise.resolve({ transactionId });
    }
    if (command instanceof CommitTransactionCommand) {
      const transactionId = command.input?.transactionId;
      const store = transactionId ? this.transactions.get(transactionId) : undefined;
      if (!transactionId || !store) throw new Error('Commit without a transaction');
      this.committed.clear();
      for (const [table, rows] of store) this.committed.set(table, rows);
      this.transactions.delete(transactionId);
      this.events.push('commit');
      return Promise.resolve({});
    }
    if (command instanceof RollbackTransactionCommand) {
      const transactionId = command.input?.transactionId;
      if (!transactionId || !this.transactions.has(transactionId)) {
        throw new Error('Rollback without a transaction');
      }
      this.transactions.delete(transactionId);
      this.events.push('rollback');
      return Promise.resolve({});
    }
    if (!(command instanceof ExecuteStatementCommand)) {
      throw new Error(`Unexpected Data API command ${command.constructor.name}`);
    }

    const sql = command.input?.sql ?? '';
    this.events.push(sql);
    const store = command.input?.transactionId
      ? this.transactions.get(command.input.transactionId)
      : this.committed;
    if (!store) throw new Error(`Statement is outside its transaction: ${sql}`);
    return Promise.resolve(this.execute(store, sql, command.input?.parameters));
  }

  private execute(
    store: Store,
    sql: string,
    parameters: { name?: string; value?: Field }[] | undefined,
  ) {
    const now = formatTimestamp(new Date());
    const table = tableName(sql);
    const rows = store.get(table) ?? [];
    if (/^insert into/i.test(sql)) {
      const columnSql = /\(([^)]*)\)\s*values/i.exec(sql)?.[1];
      if (!columnSql) throw new Error(`No insert columns in ${sql}`);
      const columns = identifiers(columnSql);
      const tokens = valueTokens(sql);
      if (columns.length !== tokens.length) {
        throw new Error(`Column/value mismatch in ${sql}`);
      }
      const row: Row = {};
      columns.forEach((column, index) => {
        row[column] = tokenValue(tokens[index] ?? '', parameters, now);
      });
      rows.push(row);
      store.set(table, rows);
      const returning = /returning\s+(.+)$/i.exec(sql)?.[1];
      if (!returning) return { numberOfRecordsUpdated: 1, records: [] };
      return recordsFor([row], identifiers(returning));
    }

    if (/^update/i.test(sql)) {
      const assignments = [
        ...sql.matchAll(/"([a-z0-9_]+)"\s*=\s*(:\d+::[a-z0-9_]+|now\(\)|default)/gi),
      ];
      const selected = rows.filter((row) => matches(row, sql, parameters));
      for (const row of selected) {
        for (const assignment of assignments) {
          const column = assignment[1];
          const token = assignment[2];
          if (!column || !token) continue;
          row[column] = tokenValue(token, parameters, now);
        }
      }
      store.set(table, rows);
      const returning = /returning\s+(.+)$/i.exec(sql)?.[1];
      if (!returning) return { numberOfRecordsUpdated: selected.length, records: [] };
      return recordsFor(selected, identifiers(returning));
    }

    if (/^delete/i.test(sql)) {
      const kept = rows.filter((row) => !matches(row, sql, parameters));
      const removed = rows.length - kept.length;
      store.set(table, kept);
      return { numberOfRecordsUpdated: removed, records: [] };
    }

    if (/^select/i.test(sql)) {
      const selected = rows.filter((row) => matches(row, sql, parameters));
      const limit = Number(/limit\s+:?(\d+)/i.exec(sql)?.[1] ?? selected.length);
      const columns = identifiers(sql.slice(0, sql.toLowerCase().indexOf(' from')));
      return recordsFor(selected.slice(0, limit), columns);
    }

    throw new Error(`Unhandled Data API SQL: ${sql}`);
  }
}

const cloneStore = (store: Store): Store =>
  new Map([...store].map(([table, rows]) => [table, rows.map((row) => ({ ...row }))]));

describe('Better Auth drizzle adapter on the RDS Data API driver', () => {
  it('writes a user and session in one transaction and reads the same timestamps back', async () => {
    const client = new DataApiDatabase();
    const db = drizzle({
      client,
      database: 'stage',
      relations: schema.authRelations,
      resourceArn: 'arn:aws:rds:us-east-2:123456789012:cluster:stage',
      secretArn: 'arn:aws:secretsmanager:us-east-2:123456789012:secret:stage',
    });
    const auth = betterAuth({
      baseURL: 'https://admin.example.com',
      database: drizzleAdapter(db, {
        provider: 'pg',
        schema,
        schemaName: 'auth',
        transaction: true,
      }),
      emailAndPassword: { enabled: true },
      secret: 'test-secret-that-is-at-least-32-chars',
      telemetry: { enabled: false },
    });

    const before = Date.now();
    const signedUp = await auth.api.signUpEmail({
      body: { email: 'ada@example.com', name: 'Ada Lovelace', password: 'correct-horse' },
    });
    const after = Date.now();

    expect(client.events).toContain('begin');
    expect(client.events).toContain('commit');
    expect(client.events.indexOf('commit')).toBeGreaterThan(client.events.indexOf('begin'));
    expect(client.events).not.toContain('rollback');

    const createdAt = new Date(signedUp.user.createdAt);
    expect(Number.isNaN(createdAt.getTime())).toBe(false);
    expect(createdAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(createdAt.getTime()).toBeLessThanOrEqual(after + 1000);

    const response = await auth.api.signInEmail({
      asResponse: true,
      body: { email: 'ada@example.com', password: 'correct-horse' },
    });
    expect(response.status).toBe(200);
    const cookie = response.headers.get('set-cookie');
    expect(cookie).toBeTruthy();

    const session = await auth.api.getSession({
      headers: new Headers({ cookie: cookie ?? '' }),
      query: { disableCookieCache: true },
    });
    expect(session?.user.email).toBe('ada@example.com');
    const sessionCreatedAt = session?.user.createdAt;
    expect(sessionCreatedAt).toBeInstanceOf(Date);
    if (!(sessionCreatedAt instanceof Date)) {
      throw new Error('Session user createdAt was not a Date');
    }
    expect(sessionCreatedAt.toISOString()).toBe(createdAt.toISOString());
  });
});
