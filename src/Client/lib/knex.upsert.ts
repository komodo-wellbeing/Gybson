import { knex, Knex } from 'knex';

declare module 'knex' {
    namespace Knex {
        interface QueryBuilder {
            onDuplicateUpdate(...columnNames: string[]): Knex.QueryBuilder;
            onConflictUpdate(conflictKeys: string[], ...columnNames: string[]): Knex.QueryBuilder;
        }
    }
}

// The insert is inlined into a raw query, so escape its ? for raw's bindings. knex's own toString()
// formats dates in host local time, so pass the connection's timezone as the driver does.
const insertSql = (qb: any): string => {
    if (qb._method !== 'insert') throw new Error('upsert: should be used only with insert query.');
    return qb.toQuery(qb.client.config.connection?.timezone).replace(/\?/g, '\\?');
};

const pairs = (columns: string[]) => {
    if (columns.length === 0) throw new Error('upsert: specify at least one column to update.');
    return columns.flatMap((c) => [c, c]);
};

const extend = (name: string, fn: (this: any, ...args: any[]) => Knex.Raw) => {
    try {
        knex.QueryBuilder.extend(name, fn);
    } catch (e) {
        // knex 3 throws if the method exists, e.g. another copy of the runtime already added it
        if (!(e as Error).message.includes('existing method')) throw e;
    }
};

export function attachUpsertExtensions() {
    extend('onDuplicateUpdate', function (...columns: string[]) {
        return this.client.raw(
            `${insertSql(this)} on duplicate key update ${columns.map(() => '??=Values(??)').join(', ')}`,
            pairs(columns),
        );
    });
    extend('onConflictUpdate', function (conflictKeys: string[], ...columns: string[]) {
        if (conflictKeys.length === 0)
            throw new Error('upsert: specify at least one conflict key.');
        // ?? takes the whole key array, so composite keys render as "a", "b"
        return this.client.raw(
            `${insertSql(this)} on conflict (??) do update set ${columns.map(() => '??=excluded.??').join(', ')} returning ??`,
            [conflictKeys, ...pairs(columns), conflictKeys],
        );
    });
}
