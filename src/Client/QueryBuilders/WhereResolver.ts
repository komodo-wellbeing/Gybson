import { Knex } from 'knex';
type QueryBuilder = Knex.QueryBuilder;
import {
    RelationFilters,
    Combiners,
    Operators,
    Comparable,
    RelationDefinition,
    DatabaseSchema,
} from '../../TypeTruth/TypeTruth';

// On a write (strict), a dropped filter widens it to more rows, up to the whole table
const ignored = (strict: boolean, what: string) => {
    if (strict) throw new Error(`${what}, so it would be ignored`);
};

export class WhereResolver {
    /**
     * Resolve a leaf where clause
     * like:
     *  user_id: 2
     * OR
     * user_id: {
     *    not_in: [3, 4],
     *    gte: 1
     * }
     * @param column
     * @param value
     * @param builder
     * @param tableAlias
     * @param strict - throw instead of skipping a value that adds no condition
     */
    private static resolveWhereLeaf(
        column: string,
        value: any,
        builder: QueryBuilder,
        tableAlias: string,
        strict: boolean,
    ) {
        const valueType: string = typeof value;
        const columnAlias = `${tableAlias}.${column}`;
        const skipped = (why: string) => ignored(strict, `Where filter on ${column} ${why}`);
        if (value === null) {
            builder.whereNull(columnAlias);
        } else if (valueType in Comparable || value instanceof Date) {
            // is a primitive so use equals clause
            builder.where(columnAlias, value);
        } else if (valueType === 'object') {
            if (Object.keys(value).length === 0) skipped('has no operators');
            //is an object so need to work out operators for each
            for (let [operator, val] of Object.entries(value)) {
                switch (operator) {
                    case Operators.equals:
                        //@ts-ignore
                        builder.where(columnAlias, val);
                        break;
                    case Operators.not:
                        // @ts-ignore
                        builder.whereNot(columnAlias, val);
                        break;
                    case Operators.in:
                        // @ts-ignore
                        builder.whereIn(columnAlias, val);
                        break;
                    case Operators.notIn:
                        // @ts-ignore
                        builder.whereNotIn(columnAlias, val);
                        break;
                    case Operators.lt:
                        // @ts-ignore
                        builder.where(columnAlias, '<', val);
                        break;
                    case Operators.lte:
                        // @ts-ignore
                        builder.where(columnAlias, '<=', val);
                        break;
                    case Operators.gt:
                        // @ts-ignore
                        builder.where(columnAlias, '>', val);
                        break;
                    case Operators.gte:
                        // @ts-ignore
                        builder.where(columnAlias, '>=', val);
                        break;
                    case Operators.contains:
                        // @ts-ignore
                        builder.where(columnAlias, 'like', `%${val}%`);
                        break;
                    case Operators.startsWith:
                        // @ts-ignore
                        builder.where(columnAlias, 'like', `${val}%`);
                        break;
                    case Operators.endsWith:
                        // @ts-ignore
                        builder.where(columnAlias, 'like', `%${val}`);
                        break;
                    default:
                        skipped(`has an unknown operator "${operator}"`);
                        break;
                }
            }
        } else {
            skipped(`is ${valueType}`);
        }
    }

    /**
     * Get a relation if it exists for a given table and alias
     * @param alias
     * @param relations
     */
    private static getRelationFromAlias(
        alias: string,
        relations: RelationDefinition[],
    ): RelationDefinition | null {
        for (let relation of relations) {
            if (relation.alias === alias) return relation;
        }
        return null;
    }

    /**
     * Resolve a where clause
     * @param params
     */
    public static resolveWhereClause<TblWhere>(params: {
        queryBuilder: QueryBuilder;
        where: TblWhere;
        schema: DatabaseSchema;
        tableName: string;
        tableAlias: string;
        // writes: refuse any filter that would be skipped, and a where that adds no condition
        strict?: boolean;
    }): QueryBuilder {
        const { queryBuilder, where, schema, tableName, tableAlias, strict = false } = params;
        const sqlBefore = strict ? queryBuilder.toSQL().sql : '';

        // Resolve each sub-clause recursively
        // Clause can be either a where-leaf, a combiner or a relation
        // Depth is used to create unique table alias'
        const resolveWhere = (params: {
            subQuery: any;
            builder: QueryBuilder;
            depth: number;
            table: string;
            tableAlias: string;
        }) => {
            const { subQuery, builder, depth, table, tableAlias } = params;
            for (let [field, value] of Object.entries(subQuery)) {
                const possibleRelation = this.getRelationFromAlias(field, schema[table].relations);
                // @ts-ignore - not a combiner or a relation
                if (!Combiners[field] && !possibleRelation) {
                    WhereResolver.resolveWhereLeaf(field, value, builder, tableAlias, strict);
                    continue;
                }
                // @ts-ignore - index enum
                if (Combiners[field]) {
                    // knex drops an empty group, which turns OR: [] (no rows) and NOT: [{}] (no rows) into
                    // no condition. In strict mode every other key adds a condition or throws.
                    if (!Array.isArray(value) || value.length === 0) {
                        ignored(strict, `${field} has no clauses`);
                    } else if (
                        value.some((clause) => !clause || Object.keys(clause).length === 0)
                    ) {
                        ignored(strict, `${field} has an empty clause`);
                    }
                    switch (field) {
                        case Combiners.AND:
                            builder.where(function () {
                                // @ts-ignore
                                for (let clause of value) {
                                    resolveWhere({
                                        subQuery: clause,
                                        builder: this,
                                        depth: depth + 1,
                                        table,
                                        tableAlias,
                                    });
                                }
                            });
                            break;
                        case Combiners.OR:
                            builder.where(function () {
                                // @ts-ignore
                                for (let clause of value) {
                                    this.orWhere(function () {
                                        resolveWhere({
                                            subQuery: clause,
                                            builder: this,
                                            depth: depth + 1,
                                            table,
                                            tableAlias,
                                        });
                                    });
                                }
                            });
                            break;
                        case Combiners.NOT:
                            builder.where(function () {
                                // @ts-ignore
                                for (let clause of value) {
                                    this.andWhereNot(function () {
                                        resolveWhere({
                                            subQuery: clause,
                                            builder: this,
                                            depth: depth + 1,
                                            table,
                                            tableAlias,
                                        });
                                    });
                                }
                            });
                            break;
                        default:
                            break;
                    }
                }
                // TODO:- multiple relations at same query level breaks query - maybe just need a good error message?
                //  TODO:- filter soft delete on relations?
                if (possibleRelation) {
                    if (!value || typeof value !== 'object' || Object.keys(value).length === 0) {
                        ignored(strict, `Where filter on ${field} has no relation filters`);
                        continue;
                    }
                    const childTable = possibleRelation.toTable;
                    const childTableAlias = childTable + depth;
                    const aliasClause = `${childTable} as ${childTableAlias}`;
                    const joins = possibleRelation.joins;
                    // @ts-ignore - this probably should not allow more than one clause
                    for (let [relationFilter, clause] of Object.entries(value)) {
                        switch (relationFilter) {
                            case RelationFilters.existsWhere:
                                builder.whereExists(function () {
                                    // join the child table in a correlated sub-query for exists
                                    this.select(`${childTableAlias}.*`).from(aliasClause);
                                    for (let { toColumn, fromColumn } of joins) {
                                        this.whereRaw(
                                            `${childTableAlias}.${toColumn} = ${tableAlias}.${fromColumn}`,
                                        );
                                    }
                                    // resolve for child table
                                    resolveWhere({
                                        subQuery: clause,
                                        builder: this,
                                        depth: depth + 1,
                                        table: childTable,
                                        tableAlias: childTableAlias,
                                    });
                                });
                                break;
                            case RelationFilters.notExistsWhere:
                                builder.whereNotExists(function () {
                                    // join the child table in a correlated sub-query for exists
                                    this.select(`${childTableAlias}.*`).from(aliasClause);
                                    for (let { toColumn, fromColumn } of joins) {
                                        this.whereRaw(
                                            `${childTableAlias}.${toColumn} = ${tableAlias}.${fromColumn}`,
                                        );
                                    }
                                    // resolve for child table
                                    resolveWhere({
                                        subQuery: clause,
                                        builder: this,
                                        depth: depth + 1,
                                        table: childTable,
                                        tableAlias: childTableAlias,
                                    });
                                });
                                break;
                            case RelationFilters.whereEvery:
                                // Use double negation
                                // WHERE NOT EXISTS ( SELECT where NOT ...)
                                builder.whereNotExists(function () {
                                    // join the child table in a correlated sub-query for exists
                                    this.select(`${childTableAlias}.*`).from(aliasClause);
                                    for (let { toColumn, fromColumn } of joins) {
                                        this.whereRaw(
                                            `${childTableAlias}.${toColumn} = ${tableAlias}.${fromColumn}`,
                                        );
                                    }
                                    const negation = {
                                        NOT: [clause],
                                    };
                                    // resolve for child table
                                    resolveWhere({
                                        subQuery: negation,
                                        builder: this,
                                        depth: depth + 1,
                                        table: childTable,
                                        tableAlias: childTableAlias,
                                    });
                                });
                                break;
                            default:
                                ignored(
                                    strict,
                                    `Where filter on ${field} has an unknown relation filter "${relationFilter}"`,
                                );
                                break;
                        }
                    }
                }
            }
        };
        resolveWhere({
            subQuery: where,
            builder: queryBuilder,
            depth: 1,
            table: tableName,
            tableAlias: tableAlias,
        });
        // an empty where adds nothing. toSQL also runs the group callbacks, which knex defers, so their checks throw here
        if (strict && queryBuilder.toSQL().sql === sqlBefore) {
            throw new Error('Must have at least one where condition');
        }
        return queryBuilder;
    }
}
