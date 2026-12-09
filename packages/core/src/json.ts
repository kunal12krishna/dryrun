/**
 * Inputs and outputs move between languages as LeetCode-format JSON:
 * arrays as arrays, `ListNode` as `[1,2,3]`, `TreeNode` as level order with `null` gaps.
 */
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
