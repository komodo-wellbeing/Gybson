import { Introspection } from '../../../src/Generator/Introspection/IntrospectionTypes';
import { buildDBSchemas, closeConnection, knex, schemaName } from '../../Setup/build-test-db';
import { TableSchemaBuilder } from '../../../src/Generator/Introspection/TableSchemaBuilder';
import 'jest-extended';
// @ts-ignore - no types for prettier
import { format } from 'prettier';
import { TableTypeBuilder } from '../../../src/Generator/TableClientBuilder/TableTypeBuilder';
import { prettier } from '../../../src/Generator/config';
import { getIntrospection } from '../../Setup/test.env';

describe('TableTypeBuilder', () => {
    let intro: Introspection;
    beforeAll(
        async (): Promise<void> => {
            await buildDBSchemas();
            intro = getIntrospection(knex(), schemaName);
        },
    );
    afterAll(async () => {
        await closeConnection();
    });
    describe('typeNamesForTable', () => {
        it('Generates the type names for table', async (): Promise<void> => {
            const typeNames = TableTypeBuilder.typeNamesForTable({ tableName: 'users' });

            expect(typeNames).toEqual({
                rowTypeName: `usersRow`,
                requiredRowTypeName: `usersRequiredRow`,
                columnMapTypeName: `usersColumnMap`,
                whereTypeName: `usersWhere`,
                orderByTypeName: `usersOrderBy`,
                paginationTypeName: `usersPaginate`,
                relationFilterTypeName: `usersRelationFilter`,
            });
        });
        it('Applies a given suffix to row type', async (): Promise<void> => {
            const typeNames = TableTypeBuilder.typeNamesForTable({ tableName: 'users', rowTypeSuffix: 'DTO' });

            expect(typeNames).toEqual({
                rowTypeName: `usersDTO`,
                requiredRowTypeName: `usersRequiredRow`,
                columnMapTypeName: `usersColumnMap`,
                whereTypeName: `usersWhere`,
                orderByTypeName: `usersOrderBy`,
                paginationTypeName: `usersPaginate`,
                relationFilterTypeName: `usersRelationFilter`,
            });
        });
    });
    describe('buildTypeImports', () => {
        it('Generates the imports for types with relations', async (): Promise<void> => {
            const { relations } = await new TableSchemaBuilder('users', intro).buildTableDefinition();
            const imports = TableTypeBuilder.buildTypeImports({
                tableName: 'users',
                relations,
                gybsonLibPath: 'gybson',
            });
            const formatted = await format(imports, { parser: 'typescript', ...prettier });

            expect(formatted).toEqual(
                `import {
    SQLQueryBuilder,
    Order,
    Enumerable,
    NumberWhere,
    NumberWhereNullable,
    StringWhere,
    StringWhereNullable,
    BooleanWhere,
    BooleanWhereNullable,
    DateWhere,
    DateWhereNullable,
} from 'gybson';

import { postsRelationFilter } from './Posts';
import { team_membersRelationFilter } from './TeamMembers';
`,
            );
        });
    });
    describe('buildEnumTypes', () => {
        it('Generates the enum types for the table', async (): Promise<void> => {
            const enums = await intro.getEnumTypesForTable('users');
            const result = TableTypeBuilder.buildEnumTypes({ enums });
            const formatted = await format(result, { parser: 'typescript', ...prettier });

            expect(formatted).toEqual(
                `export type users_permissions = 'ADMIN' | 'USER';
export type users_subscription_level = 'BRONZE' | 'GOLD' | 'SILVER';
`,
            );
        });
    });
    describe('buildRowType', () => {
        it('Generates the row type for the table', async (): Promise<void> => {
            const enums = await intro.getEnumTypesForTable('users');
            const columns = await intro.getTableTypes('users', enums);
            const result = TableTypeBuilder.buildRowType({ table: columns, rowTypeName: 'usersRow' });
            const formatted = await format(result, { parser: 'typescript', ...prettier });

            expect(formatted).toEqual(
                `export interface usersRow {
    best_friend_id: number | null;
    deleted_at: Date | null;
    email: string;
    first_name: string | null;
    last_name: string | null;
    password: string;
    permissions: users_permissions | null;
    subscription_level: users_subscription_level | null;
    token: string | null;
    user_id: number;
}
`,
            );
        });
    });
    describe('buildColumnMapType', () => {
        it('Generates a boolean map of the columns', async (): Promise<void> => {
            const enums = await intro.getEnumTypesForTable('users');
            const columns = await intro.getTableTypes('users', enums);
            const result = TableTypeBuilder.buildColumnMapType({ columns, columnMapTypeName: 'usersColumnMap' });
            const formatted = await format(result, { parser: 'typescript', ...prettier });

            expect(formatted).toEqual(
                `export interface usersColumnMap {
    best_friend_id: boolean;
    deleted_at: boolean;
    email: boolean;
    first_name: boolean;
    last_name: boolean;
    password: boolean;
    permissions: boolean;
    subscription_level: boolean;
    token: boolean;
    user_id: boolean;
}
`,
            );
        });
    });
    describe('buildRelationFilterType', () => {
        it('Generates a filter for relation queries for the table', async (): Promise<void> => {
            const result = TableTypeBuilder.buildRelationFilterType({
                whereTypeName: 'usersWhere',
                relationFilterTypeName: 'usersRelationFilter',
            });
            const formatted = await format(result, { parser: 'typescript', ...prettier });

            expect(formatted).toEqual(
                `export interface usersRelationFilter {
    existsWhere?: usersWhere;
    notExistsWhere?: usersWhere;
    whereEvery?: usersWhere;
}
`,
            );
        });
    });
    describe('buildWhereType', () => {
        it('Generates filters for every column, relation and combiner ', async (): Promise<void> => {
            const { relations } = await new TableSchemaBuilder('posts', intro).buildTableDefinition();
            const enums = await intro.getEnumTypesForTable('posts');
            const columns = await intro.getTableTypes('posts', enums);
            const result = TableTypeBuilder.buildWhereType({ columns, relations, whereTypeName: 'postsWhere' });
            const formatted = await format(result, { parser: 'typescript', ...prettier });

            expect(formatted).toEqual(
                `export interface postsWhere {
    author?: string | StringWhere;
    author_id?: number | NumberWhere;
    co_author?: number | NumberWhereNullable | null;
    created?: Date | DateWhereNullable | null;
    deleted?: boolean | BooleanWhereNullable | null;
    message?: string | StringWhere;
    post_id?: number | NumberWhere;
    rating_average?: number | NumberWhereNullable | null;

    AND?: Enumerable<postsWhere>;
    OR?: Enumerable<postsWhere>;
    NOT?: Enumerable<postsWhere>;

    author_?: usersRelationFilter | null;
    co_author_?: usersRelationFilter | null;
    team_members?: team_membersRelationFilter | null;
}
`,
            );
        });
    });
    describe('buildOrderType', () => {
        it('Generates an Order clause for every column', async (): Promise<void> => {
            const enums = await intro.getEnumTypesForTable('posts');
            const columns = await intro.getTableTypes('posts', enums);
            const result = TableTypeBuilder.buildOrderType({ orderByTypeName: 'postsOrderBy', columns });
            const formatted = await format(result, { parser: 'typescript', ...prettier });

            expect(formatted).toEqual(
                `export type postsOrderBy = {
    author?: Order;
    author_id?: Order;
    co_author?: Order;
    created?: Order;
    deleted?: Order;
    message?: Order;
    post_id?: Order;
    rating_average?: Order;
};
`,
            );
        });
    });
    describe('buildPaginateType', () => {
        it('Generates a filter for relation queries for the table', async (): Promise<void> => {
            const result = TableTypeBuilder.buildPaginateType({
                paginationTypeName: 'postsPaginate',
                rowTypeName: 'postsDTO',
            });
            const formatted = await format(result, { parser: 'typescript', ...prettier });

            expect(formatted).toEqual(
                `export interface postsPaginate {
    limit?: number;
    afterCursor?: Partial<postsDTO>;
    beforeCursor?: Partial<postsDTO>;
    offset?: number;
}
`,
            );
        });
    });
});
