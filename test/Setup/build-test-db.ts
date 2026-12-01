import { knex as createKnex, Knex } from 'knex';
import { migrateDb } from './migrate-db';
import { Connection } from '../../src/Generator/Introspection';
import { DB } from './test.env';

export const schemaName = 'gybson_test';
export const mysqlConnection: Connection = {
    client: 'mysql2',
    connection: {
        host: 'localhost',
        port: Number(process.env.MYSQL_PORT) || 3306,
        user: 'root',
        password: '',
        database: schemaName,
        multipleStatements: true,
    },
};

export const pgConnection: Connection = {
    client: 'pg',
    connection: {
        host: 'localhost',
        port: 5432,
        user: 'postgres',
        password: '',
        database: schemaName,
    },
    pool: {
        min: 2,
        max: 50,
    },
};

const state: any = {
    knex: undefined,
};

// helpers for testing manual connection handling
export const getPoolConnection = async () => state.knex.client.acquireConnection();
export const closePoolConnection = async (connection: unknown) =>
    state.knex.client.releaseConnection(connection);

export const knex = (): Knex => state.knex;
export const closeConnection = async () => state.knex.destroy();

export const buildDBSchemas = async (): Promise<Connection> => {
    if (DB() === 'pg') {
        state.knex = createKnex(pgConnection);
        await migrateDb(state.knex, true);
        return pgConnection;
    }
    if (DB() === 'mysql') {
        state.knex = createKnex(mysqlConnection);
        await migrateDb(state.knex, false);
        return mysqlConnection;
    }
    throw new Error('No db specified');
};
