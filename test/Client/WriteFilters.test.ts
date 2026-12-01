import { knex } from 'knex';
import { WhereResolver } from '../../src/Client/QueryBuilders/WhereResolver';

// No database needed: compiles a delete the way SQLQueryBuilder.delete does
describe('where filters on writes', () => {
    const db = knex({ client: 'mysql2' });
    const schema: any = {
        users: {
            relations: [
                {
                    alias: 'posts',
                    toTable: 'posts',
                    joins: [{ fromColumn: 'user_id', toColumn: 'author_id' }],
                },
            ],
        },
        posts: { relations: [] },
    };
    const deleteSql = (where: any, strict: boolean) => {
        const queryBuilder = db('users').del();
        WhereResolver.resolveWhereClause({
            where,
            queryBuilder,
            schema,
            tableName: 'users',
            tableAlias: 'users',
            strict,
        });
        return queryBuilder.toString();
    };

    // each of these used to compile to a delete with a filter missing, up to no WHERE at all
    it.each([
        ['an empty object', { user_id: {} }, /user_id has no operators/],
        ['undefined', { user_id: undefined }, /user_id is undefined/],
        ['an unknown operator', { user_id: { equal: 1 } }, /unknown operator "equal"/],
        ['an unknown operator next to a known one', { user_id: { equal: 1, gt: 0 } }, /"equal"/],
        ['an empty AND', { AND: [] }, /AND has no clauses/],
        ['an OR of an empty object', { OR: [{}] }, /OR has an empty clause/],
        ['an empty OR next to a filter', { org_id: 5, OR: [] }, /OR has no clauses/],
        [
            'a NOT of an empty object next to a filter',
            { id: 1, NOT: [{}] },
            /NOT has an empty clause/,
        ],
        ['a nested empty group', { id: 1, OR: [{ AND: [] }] }, /AND has no clauses/],
        [
            'an unknown relation filter',
            { org_id: 5, posts: { existWhere: { id: 2 } } },
            /unknown relation filter "existWhere"/,
        ],
        ['an empty relation filter', { org_id: 5, posts: {} }, /posts has no relation filters/],
        ['a null relation filter', { org_id: 5, posts: null }, /posts has no relation filters/],
        ['an empty where', {}, /at least one where condition/],
    ])('refuses %s', (_name, where, error) => {
        expect(() => deleteSql(where, true)).toThrow(error);
    });

    it('still builds a normal filter', () => {
        expect(deleteSql({ user_id: 1, email: { contains: 'a' } }, true)).toBe(
            "delete from `users` where `users`.`user_id` = 1 and `users`.`email` like '%a%'",
        );
    });

    // reads and writes both: a plain Date used to be dropped, null used to throw a TypeError
    it.each([true, false])('filters by a plain Date and by null (strict: %s)', (strict) => {
        // local time, as knex formats dates in local time
        expect(deleteSql({ created: new Date(2026, 5, 1, 12) }, strict)).toBe(
            "delete from `users` where `users`.`created` = '2026-06-01 12:00:00.000'",
        );
        expect(deleteSql({ deleted: null }, strict)).toBe(
            'delete from `users` where `users`.`deleted` is null',
        );
    });

    it('leaves reads as they were: a skipped filter is ignored', () => {
        expect(
            deleteSql({ user_id: {}, email: 'a', OR: [], posts: { existWhere: {} } }, false),
        ).toBe("delete from `users` where `users`.`email` = 'a'");
    });
});
