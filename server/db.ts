import 'dotenv/config';
import mysql, { type PoolOptions, type RowDataPacket } from 'mysql2/promise';

export type QueryResult<T = RowDataPacket> = { rows: T[]; rowCount: number };
export interface DbClient {
  query<T = RowDataPacket>(sql: string, values?: unknown[]): Promise<QueryResult<T>>;
  release(): void;
}
export interface Database extends DbClient {
  connect(): Promise<DbClient>;
  end(): Promise<void>;
}

class Client implements DbClient {
  constructor(private readonly client: mysql.PoolConnection) {}
  async query<T = RowDataPacket>(sql: string, values: unknown[] = []): Promise<QueryResult<T>> {
    const [rows] = await this.client.query(sql, values);
    return { rows: Array.isArray(rows) ? rows as T[] : [], rowCount: Array.isArray(rows) ? rows.length : rows.affectedRows };
  }
  release() { this.client.release(); }
}

class MySqlDatabase implements Database {
  private readonly connection: mysql.Pool;
  constructor(options: PoolOptions) { this.connection = mysql.createPool(options); }
  async query<T = RowDataPacket>(sql: string, values: unknown[] = []): Promise<QueryResult<T>> {
    const [rows] = await this.connection.query(sql, values);
    return { rows: Array.isArray(rows) ? rows as T[] : [], rowCount: Array.isArray(rows) ? rows.length : rows.affectedRows };
  }
  async connect() { return new Client(await this.connection.getConnection()); }
  async end() { await this.connection.end(); }
  release() { /* Pools are not released per request. */ }
}

export const createDatabase = (uri: string): Database => new MySqlDatabase({ uri, timezone: 'Z', dateStrings: false });
export const pool = createDatabase(process.env.DATABASE_URL ?? '');
