export type EmptyObject = Record<string, never>;

export type PropertyOfType<ObjectType, PropType> = {
    [K in keyof ObjectType]: ObjectType[K] extends PropType ? K : never;
}[keyof ObjectType] & string

export type AnyStringIndex = {
    [K: string]: unknown;
}

export type AnyStringIndexOpt = Partial<AnyStringIndex>

export type PublicOnly<T> = { [key in keyof T]: T[key] }

/**
 * Enforces that a record from K to V has a readonly field called Y such that for any KeyedRecord R,
 * `R[K].Y === K`.
 */
export type KeyedRecord<KeyType extends string, ValueType, KeyFieldName extends string> = {
    [P in KeyType]: ValueType & { readonly [FieldName in KeyFieldName]: P };
};

export type TypeEqual<Left, Right> =
    (<Value>() => Value extends Left ? 1 : 2) extends (<Value>() => Value extends Right ? 1 : 2)
        ? true
        : false;
export type Assert<Condition extends true> = Condition;
