import { knex } from 'knex';
import { attachUpsertExtensions } from '../../src/Client/lib/knex.upsert';

// No database needed: a knex instance without a connection only compiles SQL
describe('upsert extensions', () => {
    const mysql = knex({ client: 'mysql' });
    const pg = knex({ client: 'pg' });
    beforeAll(() => attachUpsertExtensions());

    it('builds the same MySQL upsert SQL as v0.7.5 (knex 0.21)', () => {
        const sql = mysql('users')
            .insert({ id: 1, name: 'a?b' })
            .onDuplicateUpdate('name')
            .toString();
        expect(sql).toBe(
            "insert into `users` (`id`, `name`) values (1, 'a?b') on duplicate key update `name`=Values(`name`)",
        );
    });
    it('builds Postgres upsert SQL, including composite keys', () => {
        const single = pg('users').insert({ id: 1, name: 'a' }).onConflictUpdate(['id'], 'name');
        expect(single.toString()).toBe(
            `insert into "users" ("id", "name") values (1, 'a') on conflict ("id") do update set "name"=excluded."name" returning "id"`,
        );
        const composite = pg('members')
            .insert({ a: 1, b: 2, role: 'x' })
            .onConflictUpdate(['a', 'b'], 'role');
        expect(composite.toString()).toBe(
            `insert into "members" ("a", "b", "role") values (1, 2, 'x') on conflict ("a", "b") do update set "role"=excluded."role" returning "a", "b"`,
        );
    });
    it('can be attached more than once', () => {
        expect(() => {
            attachUpsertExtensions();
            attachUpsertExtensions();
        }).not.toThrow();
    });
    it('returns a query that can run on a passed-in connection', () => {
        const query = mysql('users').insert({ id: 1 }).onDuplicateUpdate('id');
        expect(query.connection({} as any)).toBe(query);
    });
    it("formats dates in the connection's timezone, not the host's", async () => {
        // connection config is never used to connect here, only for its timezone
        const tzDb = knex({ client: 'mysql2', connection: { timezone: '+05:00' } });
        const created = new Date('2026-12-01T03:04:05.000Z');
        const sql = tzDb('posts')
            .insert({ post_id: 1, created })
            .onDuplicateUpdate('created')
            .toString();
        await tzDb.destroy();
        expect(sql).toContain("'2026-12-01 08:04:05.000'");
    });
});
