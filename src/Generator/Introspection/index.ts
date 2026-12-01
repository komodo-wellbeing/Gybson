import { knex as Knex } from 'knex';
import { Introspection } from './IntrospectionTypes';
import { MySQLIntrospection } from './MySQLIntrospection';
import { TableSchemaBuilder } from './TableSchemaBuilder';
import { DatabaseSchema } from '../../TypeTruth/TypeTruth';
import { PostgresIntrospection } from './PostgresIntrospection';

export interface Connection {
    client: 'mysql2' | 'pg';
    connection: {
        host: string;
        port: number;
        user: string;
        password: string;
        database: string;
        multipleStatements?: boolean;
    };
    pool?: {
        min: number;
        max: number;
    };
}

/**
 * Build schema from database connection
 * @param params
 */
export const introspectSchema = async (params: { conn: Connection }): Promise<DatabaseSchema> => {
    const { conn } = params;
    console.log(`Introspecting schema: ${conn.connection.database}`);

    if (conn.client !== 'mysql2' && conn.client !== 'pg') {
        throw new Error(`Unsupported client: ${conn.client}. Use 'mysql2' or 'pg'.`);
    }
    const knex = Knex(conn);
    let DB: Introspection;

    if (conn.client === 'mysql2') {
        DB = new MySQLIntrospection(knex, conn.connection.database);
    } else {
        DB = new PostgresIntrospection(knex);
    }

    const schema: DatabaseSchema = {};
    const tables = await DB.getSchemaTables();

    for (const table of tables) {
        schema[table] = await new TableSchemaBuilder(table, DB).buildTableDefinition();
    }
    await knex.destroy();

    return schema;
};
