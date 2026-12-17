import type { AstIndex, AstNode } from '../emit/ast';
import { getChild, getChildren, indexProgram, isNode } from '../emit/ast';
import type { Binding, OwnershipResult, Range, Reference, ScopeResult } from '../ir';
import { PURE_FUNCTIONS, PURE_MEMBERS, READ_METHODS } from '../ownership/methods';
import type { ParseResult } from '../parse';
import { PRESETS } from '../parse/presets';

export const HOOK_NAME = /^use(?:$|[A-Z0-9])/;

// Calls that change their receiver. A cached block must not contain one.
export const MUTATORS = new Set([
  'push',
  'pop',
  'shift',
  'unshift',
  'splice',
  'sort',
  'reverse',
  'fill',
  'copyWithin',
  'set',
  'add',
  'delete',
  'clear',
  'assign',
  'defineProperty',
  'defineProperties',
  'setPrototypeOf',
]);

// Globals whose value never changes between renders.
export const STABLE_GLOBALS = new Set([
  'Math',
  'Object',
  'Array',
  'JSON',
  'Number',
  'String',
  'Boolean',
  'Symbol',
  'BigInt',
  'Promise',
  'Map',
  'Set',
  'WeakMap',
  'WeakSet',
  'Error',
  'Intl',
  'undefined',
  'NaN',
  'Infinity',
  'isNaN',
  'isFinite',
  'parseInt',
  'parseFloat',
  'encodeURI',
  'encodeURIComponent',
  'decodeURI',
  'decodeURIComponent',
]);

// Member names that read hidden state: `Math.random()`, `Date.now()`, `ref.current`.
export const IMPURE_MEMBERS = new Set(['random', 'now', 'current']);

/**
 * True when a reference to a global reads a value that never changes between renders: a
 * name in `STABLE_GLOBALS`, or `Date` as the class of `new Date(x)` with an argument, which
 * reads no clock. `Date()`, `new Date()` and `new Date(...xs)` read the clock.
 */
export function isStableGlobal(ctx: Pick<Context, 'index'>, reference: Reference): boolean {
  const node: unknown = reference.node;
  const name = isNode(node) ? getName(node) : undefined;
  if (name === undefined) {
    return false;
  }
  if (STABLE_GLOBALS.has(name)) {
    return true;
  }
  if (name !== 'Date' || !isNode(node)) {
    return false;
  }
  const parent = ctx.index.parents.get(node);
  const args = parent ? getChildren(parent, 'arguments') : [];
  return (
    parent?.type === 'NewExpression' &&
    getChild(parent, 'callee') === node &&
    args.length > 0 &&
    args[0].type !== 'SpreadElement'
  );
}

const HOOK_TYPES = new Map<string, string>();
for (const preset of [PRESETS.react, PRESETS.preact]) {
  for (const hook of preset.imports.hooks) {
    if (hook.kind === 'named') {
      HOOK_TYPES.set(hook.name, hook.type);
    }
  }
}

export interface UnitRef {
  reference: Reference;
  binding: Binding;
}

export interface Context {
  scope: ScopeResult;
  index: AstIndex;
  unitRange: Range;
  /** Bindings that a group changes, or that change during render. */
  unsafe: Set<number>;
  /** Every reference in the unit that resolves to a binding, in source order. */
  refs: UnitRef[];
  /** References in the whole module that resolve to no binding. */
  globals: Reference[];
  names: Set<string>;
  /** Loop counters that keep one value for each pass of their loop body. The loops pass sets them. */
  perIteration?: Set<number>;
}

/**
 * True when the unit declares the binding. The name of a function declaration sits inside
 * the unit's range but belongs to the module.
 */
export function isUnitLocal(ctx: Context, binding: Binding): boolean {
  return (
    isInside(binding.declaration, ctx.unitRange) &&
    ctx.scope.scopes[binding.scope].kind !== 'module'
  );
}

export function getRange(node: AstNode): Range {
  return { start: node.start, end: node.end };
}

export function isInside(inner: Range, outer: Range): boolean {
  return outer.start <= inner.start && inner.end <= outer.end;
}

export function getName(node: AstNode): string | undefined {
  return typeof node.name === 'string' ? node.name : undefined;
}

/** The name a member expression reads: `a.b`, `a["b"]`. Undefined for any other computed key. */
export function getMemberName(member: AstNode): string | undefined {
  const property = getChild(member, 'property');
  if (!property) {
    return undefined;
  }
  if (member.computed !== true) {
    return getName(property);
  }
  return property.type === 'Literal' && typeof property.value === 'string'
    ? property.value
    : undefined;
}

/** The called name of `f()`, `a.f()` and `a["f"]()`. Undefined when the callee has no fixed name. */
export function getCalleeName(call: AstNode): string | undefined {
  const callee = getChild(call, 'callee');
  if (callee?.type === 'Identifier') {
    return getName(callee);
  }
  return callee?.type === 'MemberExpression' ? getMemberName(callee) : undefined;
}

export function pushChildren(node: AstNode, stack: AstNode[]): void {
  for (const key of Object.keys(node)) {
    if (key === 'parent') {
      continue;
    }
    const value = node[key];
    if (isNode(value)) {
      stack.push(value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (isNode(item)) {
          stack.push(item);
        }
      }
    }
  }
}

export function walkNodes(root: AstNode, visit: (node: AstNode) => boolean): boolean {
  const stack: AstNode[] = [root];
  for (let node = stack.pop(); node; node = stack.pop()) {
    if (!visit(node)) {
      return false;
    }
    pushChildren(node, stack);
  }
  return true;
}

const CALLS = new Set(['CallExpression', 'NewExpression', 'TaggedTemplateExpression']);

const FUNCTIONS = new Set(['ArrowFunctionExpression', 'FunctionExpression']);

/**
 * Like `walkNodes`, but it skips the body of a closure that no call in the walked tree can
 * run. A closure written as a call argument may run during render, so it is walked.
 */
export function walkEager(
  root: AstNode,
  visit: (node: AstNode, deferred: boolean) => boolean,
): boolean {
  const stack: { node: AstNode; called: boolean }[] = [{ node: root, called: false }];
  for (let item = stack.pop(); item; item = stack.pop()) {
    const deferred = !item.called && FUNCTIONS.has(item.node.type);
    if (!visit(item.node, deferred)) {
      return false;
    }
    if (deferred) {
      continue;
    }
    const called = item.called || CALLS.has(item.node.type);
    const children: AstNode[] = [];
    pushChildren(item.node, children);
    for (const child of children) {
      stack.push({ node: child, called });
    }
  }
  return true;
}

/** The ranges of the closures inside `root` that render does not run. */
export function findDeferred(root: AstNode): Range[] {
  const ranges: Range[] = [];
  walkEager(root, (node, deferred) => {
    if (deferred) {
      ranges.push(getRange(node));
    }
    return true;
  });
  return ranges;
}

/** The declarator initializer of a binding, when it has one. */
export function findInitializer(ctx: Context, binding: Binding): AstNode | undefined {
  let node: AstNode | undefined;
  walkNodes(ctx.index.root, (item) => {
    if (item.type === 'VariableDeclarator' && isInside(binding.declaration, getRange(item))) {
      const id = getChild(item, 'id');
      if (id && isInside(binding.declaration, getRange(id))) {
        node = getChild(item, 'init');
        return false;
      }
    }
    return true;
  });
  return node;
}

/** True for a binding that holds a ref or an effect event, which render must not read. */
export function isHiddenState(ctx: Context, binding: Binding): boolean {
  const init = findInitializer(ctx, binding);
  if (init?.type !== 'CallExpression') {
    return false;
  }
  const type = HOOK_TYPES.get(getCalleeName(init) ?? '');
  return type === 'ref' || type === 'effect-event';
}

// Calls whose result is a component that is created once and never changes.
const COMPONENT_WRAPPERS = new Set(['memo', 'forwardRef']);

// The packages whose `memo` and `forwardRef` are the library ones.
const COMPONENT_SOURCES = /^(?:react|preact(?:\/.+)?)$/;

const LOOP_TYPES = new Set([
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'WhileStatement',
  'DoWhileStatement',
]);

const PLAIN_INITIALIZERS = new Set([
  'Literal',
  'ArrowFunctionExpression',
  'FunctionExpression',
  'ClassExpression',
]);

/**
 * The code a module-level binding runs when it is called or rendered: a function
 * declaration, a `const` function or arrow, a class (its methods, `render` included), or
 * the call `forwardRef(fn)`.
 */
function findFunctionNode(ctx: Context, binding: Binding): AstNode | undefined {
  if (binding.kind === 'function' || binding.kind === 'class') {
    const type = binding.kind === 'function' ? 'FunctionDeclaration' : 'ClassDeclaration';
    let node: AstNode | undefined;
    walkNodes(ctx.index.root, (item) => {
      const id = getChild(item, 'id');
      if (item.type === type && id && id.start === binding.declaration.start) {
        node = item;
        return false;
      }
      return true;
    });
    return node;
  }
  const init = findInitializer(ctx, binding);
  if (
    init?.type === 'ArrowFunctionExpression' ||
    init?.type === 'FunctionExpression' ||
    init?.type === 'ClassExpression'
  ) {
    return init;
  }
  // `forwardRef(fn)` renders `fn` on every render of its element. `memo` is not followed:
  // a skipped `memo` body is the user's choice.
  return init?.type === 'CallExpression' && getWrapperName(ctx, init) === 'forwardRef'
    ? init
    : undefined;
}

const FUNCTION_TYPES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
]);

// `Object` functions that change the members of their first argument.
const OBJECT_WRITERS = new Set(['assign', 'defineProperty', 'defineProperties', 'setPrototypeOf']);

/** True for `Object.assign(target, ...)` and the like, on the global `Object`. */
function isObjectWriteCall(ctx: Context, call: AstNode, target: AstNode): boolean {
  const callee = getChild(call, 'callee');
  const args = getChildren(call, 'arguments');
  if (callee?.type !== 'MemberExpression' || args.length === 0 || args[0] !== target) {
    return false;
  }
  const object = getChild(callee, 'object');
  const name = getMemberName(callee);
  if (object?.type !== 'Identifier' || object.name !== 'Object' || name === undefined) {
    return false;
  }
  // A local named `Object` is not the global.
  for (const reference of ctx.globals) {
    if (reference.range.start === object.start) {
      return OBJECT_WRITERS.has(name);
    }
  }
  return false;
}

/**
 * True when `node`, a reference to a binding, is the object that a member write changes:
 * `x.a = v`, `x.a.b++`, `delete x.a`, `x.list.push(v)`, `Object.assign(x, v)`.
 */
function isMemberWriteTarget(ctx: Context, node: AstNode): boolean {
  let target = node;
  let parent = ctx.index.parents.get(target);
  if (parent?.type === 'CallExpression') {
    return isObjectWriteCall(ctx, parent, target);
  }
  if (parent?.type !== 'MemberExpression' || getChild(parent, 'object') !== target) {
    return false;
  }
  while (parent?.type === 'MemberExpression' && getChild(parent, 'object') === target) {
    target = parent;
    parent = ctx.index.parents.get(target);
  }
  switch (parent?.type) {
    case 'AssignmentExpression':
      return getChild(parent, 'left') === target;
    case 'UpdateExpression':
      return true;
    case 'UnaryExpression':
      return parent.operator === 'delete';
    case 'CallExpression': {
      // `x.push(v)` changes `x`, `x.list.push(v)` and `Object.assign(x.o, v)` change a member.
      const name = getMemberName(target);
      if (getChild(parent, 'callee') !== target) {
        return isObjectWriteCall(ctx, parent, target);
      }
      return name !== undefined && MUTATORS.has(name);
    }
    default:
      return false;
  }
}

// Globals that name a primitive value.
const PRIMITIVE_GLOBALS = new Set(['undefined', 'NaN', 'Infinity']);

const PRIMITIVE_OPERATORS = new Set(['-', '+', '!', '~', 'void']);

/** True for a reference that resolves to no binding of the module. */
function isGlobalReference(ctx: Pick<Context, 'globals'>, node: AstNode): boolean {
  for (const reference of ctx.globals) {
    if (reference.range.start === node.start && reference.range.end === node.end) {
      return true;
    }
  }
  return false;
}

/** True for an expression that always makes the same primitive: `1`, `'a'`, `-1`, `Infinity`. */
function isPrimitiveConstant(ctx: Pick<Context, 'globals'>, node: AstNode | undefined): boolean {
  switch (node?.type) {
    case 'Literal':
      // A regular expression literal makes a new object each time it runs.
      return node.regex === undefined || node.regex === null;
    case 'TemplateLiteral':
      return getChildren(node, 'expressions').length === 0;
    case 'UnaryExpression':
      return (
        typeof node.operator === 'string' &&
        PRIMITIVE_OPERATORS.has(node.operator) &&
        isPrimitiveConstant(ctx, getChild(node, 'argument'))
      );
    case 'Identifier':
      return (
        typeof node.name === 'string' &&
        PRIMITIVE_GLOBALS.has(node.name) &&
        isGlobalReference(ctx, node)
      );
    case 'ParenthesizedExpression':
      return isPrimitiveConstant(ctx, getChild(node, 'expression'));
    default:
      return false;
  }
}

/** The values of an object or array literal, or undefined when an entry is not a plain one. */
function getLiteralValues(node: AstNode): (AstNode | null)[] | undefined {
  const values: (AstNode | null)[] = [];
  if (node.type === 'ArrayExpression') {
    const elements: unknown = node.elements;
    if (!Array.isArray(elements)) {
      return undefined;
    }
    for (const element of elements) {
      if (element === null) {
        values.push(null);
      } else if (isNode(element) && element.type !== 'SpreadElement') {
        values.push(element);
      } else {
        return undefined;
      }
    }
    return values;
  }
  if (node.type !== 'ObjectExpression') {
    return undefined;
  }
  for (const property of getChildren(node, 'properties')) {
    // A getter, a method or a computed key can run code or make a closure.
    const key = getChild(property, 'key');
    const isPlainKey = property.computed !== true || key?.type === 'Literal';
    const value = getChild(property, 'value');
    if (property.type !== 'Property' || property.kind !== 'init' || property.method === true) {
      return undefined;
    }
    if (!isPlainKey || !value) {
      return undefined;
    }
    values.push(value);
  }
  return values;
}

/**
 * True for an object or array literal whose entries are all primitive constants: `{}`,
 * `[]`, `{ a: 1, b: Infinity }`. A member read of such a value gives a primitive, or a
 * prototype member that uncompiled code shares too, so no read can hand out a part of it.
 */
export function isShallowLiteral(ctx: Pick<Context, 'globals'>, node: AstNode): boolean {
  const values = getLiteralValues(node);
  if (!values) {
    return false;
  }
  for (const value of values) {
    if (value !== null && !isPrimitiveConstant(ctx, value)) {
      return false;
    }
  }
  return true;
}

/**
 * True for an object or array literal built from primitive constants and nested literals of
 * the same kind. It reads no name, so it makes an equal value wherever it runs.
 */
export function isConstantLiteral(ctx: Pick<Context, 'globals'>, node: AstNode): boolean {
  const values = getLiteralValues(node);
  if (!values) {
    return false;
  }
  for (const value of values) {
    if (value !== null && !isPrimitiveConstant(ctx, value) && !isConstantLiteral(ctx, value)) {
      return false;
    }
  }
  return true;
}

/**
 * What the escape check knows about a value besides its uses.
 * - `shallow`: the value is a shallow literal, so a member read or a spread of it hands out
 *   nothing that can change.
 * - `fresh`: uncompiled code makes the value new on every render (a kept default). Imports
 *   and React itself are not trusted with it: a `ref` attribute, a hook such as `useRef`,
 *   or any imported function may keep it and change it later.
 */
export interface EscapeMode {
  shallow: boolean;
  fresh: boolean;
}

/** True for a `const` that holds a shallow literal and whose members no code writes. */
function isShallowBinding(ctx: Context, binding: Binding): boolean {
  if (binding.kind !== 'const') {
    return false;
  }
  const init = findInitializer(ctx, binding);
  if (!init || !isShallowLiteral(ctx, init)) {
    return false;
  }
  for (const reference of binding.references) {
    const node: unknown = reference.node;
    if (reference.write || !isNode(node) || isMemberWriteTarget(ctx, node)) {
      return false;
    }
  }
  return true;
}

/**
 * True when a module binding can hold another value or another member after load: some code
 * assigns it, or a function body writes one of its members. A member write at the top level
 * of the module runs once, at load, so it leaves the binding stable.
 * This is the one identity rule for module bindings; render purity and stable inputs use it.
 * `mode` says what else is known about the value (see `EscapeMode`).
 */
export function isChangingBinding(
  ctx: Context,
  binding: Binding,
  visited: Set<number> = new Set([binding.id]),
  mode: EscapeMode = { shallow: isShallowBinding(ctx, binding), fresh: false },
): boolean {
  for (const reference of binding.references) {
    if (reference.write) {
      return true;
    }
    const node: unknown = reference.node;
    if (!isNode(node)) {
      continue;
    }
    if (isMemberWriteTarget(ctx, node)) {
      if (isInFunction(ctx, node)) {
        return true;
      }
      continue;
    }
    // A value that escapes, such as `const a = X` or `f(X)`, may be written through
    // the copy. Imports are assumed pure, so their uses are not followed.
    if (binding.kind !== 'import' && isEscapingUse(ctx, node, visited, mode)) {
      return true;
    }
  }
  return false;
}

function isInFunction(ctx: Context, node: AstNode): boolean {
  for (let up = ctx.index.parents.get(node); up; up = ctx.index.parents.get(up)) {
    if (FUNCTION_TYPES.has(up.type)) {
      return true;
    }
  }
  return false;
}

/** True when `node` is a statement of the module body, which runs once at load. */
function isTopLevelStatement(ctx: Context, node: AstNode): boolean {
  return ctx.index.parents.get(node)?.type === 'Program';
}

/** The binding a name reference resolves to, if any. */
function findBindingAt(ctx: Context, node: AstNode): Binding | undefined {
  for (const binding of ctx.scope.bindings) {
    for (const reference of binding.references) {
      if (reference.range.start === node.start && reference.range.end === node.end) {
        return binding;
      }
    }
  }
  return undefined;
}

/** True for a call of a global function or method that only reads its arguments. */
function isPureGlobalCall(ctx: Context, call: AstNode): boolean {
  const callee = getChild(call, 'callee');
  let root = callee;
  if (root?.type === 'MemberExpression') {
    root = getChild(root, 'object');
  }
  if (root?.type !== 'Identifier' || typeof root.name !== 'string') {
    return false;
  }
  let isGlobal = false;
  for (const reference of ctx.globals) {
    isGlobal ||= reference.range.start === root.start;
  }
  if (!isGlobal) {
    return false;
  }
  if (callee === root) {
    return PURE_FUNCTIONS.has(root.name);
  }
  const members = PURE_MEMBERS.get(root.name);
  const name = callee ? getMemberName(callee) : undefined;
  return members === null || (members !== undefined && name !== undefined && members.has(name));
}

/**
 * True when handing `node` as an argument to `call` may let the callee change it: the
 * callee is not an import, not a known pure global, and not a same-module function whose
 * parameter stays unchanged by the same rules.
 */
function isEscapingArgument(
  ctx: Context,
  call: AstNode,
  node: AstNode,
  visited: Set<number>,
  mode: EscapeMode,
): boolean {
  if (isPureGlobalCall(ctx, call)) {
    // A fresh value is not trusted to a callback the pure global hands it to.
    return mode.fresh && hasCallbackArgument(ctx, call, node);
  }
  const callee = getChild(call, 'callee');
  const target = callee?.type === 'Identifier' ? findBindingAt(ctx, callee) : undefined;
  if (target?.kind === 'import') {
    // An import may keep a fresh value, as `useRef(x)` does, and change it later.
    return mode.fresh;
  }
  const fn = target && !isChangingTarget(ctx, target) ? findFunctionNode(ctx, target) : undefined;
  if (!fn || !FUNCTION_TYPES.has(fn.type)) {
    return true;
  }

  // The argument binds the parameter at its position. A spread before it, a pattern or a
  // rest parameter may hand it on unseen.
  const args = getChildren(call, 'arguments');
  const index = args.indexOf(node);
  const params = getChildren(fn, 'params');
  for (const arg of args.slice(0, index)) {
    if (arg.type === 'SpreadElement') {
      return true;
    }
  }
  const param = index < params.length ? params[index] : undefined;
  if (param?.type !== 'Identifier') {
    return true;
  }
  let paramBinding: Binding | undefined;
  for (const binding of ctx.scope.bindings) {
    if (binding.declaration.start === param.start && binding.kind === 'param') {
      paramBinding = binding;
    }
  }
  if (!paramBinding) {
    return true;
  }
  if (visited.has(paramBinding.id)) {
    return false;
  }
  visited.add(paramBinding.id);
  // The parameter holds the same value as the argument, so the same mode applies.
  return isChangingBinding(ctx, paramBinding, visited, mode);
}

/** True for a callee binding that something reassigns, so its function is not known. */
function isChangingTarget(ctx: Context, binding: Binding): boolean {
  for (const reference of binding.references) {
    if (reference.write) {
      return true;
    }
  }
  return ctx.scope.scopes[binding.scope].kind !== 'module';
}

// Nodes that hold a spread of the values they copy, as opposed to a rest target.
const SPREAD_HOLDERS = new Set([
  'ObjectExpression',
  'ArrayExpression',
  'CallExpression',
  'NewExpression',
]);

// Wrappers that pass their expression's value on unchanged.
const VALUE_WRAPPERS = new Set([
  'ChainExpression',
  'ParenthesizedExpression',
  'TSNonNullExpression',
  'TSAsExpression',
  'TSSatisfiesExpression',
]);

// Parents that only read the value of the expression they hold.
const READING_PARENTS = new Set([
  'ArrayExpression',
  'ArrowFunctionExpression',
  'AwaitExpression',
  'BinaryExpression',
  'CallExpression',
  'ConditionalExpression',
  'DoWhileStatement',
  'ExpressionStatement',
  'ForStatement',
  'IfStatement',
  'JSXExpressionContainer',
  'JSXSpreadAttribute',
  'JSXSpreadChild',
  'LogicalExpression',
  'MemberExpression',
  'NewExpression',
  'ReturnStatement',
  'SequenceExpression',
  'SwitchCase',
  'SwitchStatement',
  'TaggedTemplateExpression',
  'TemplateLiteral',
  'ThrowStatement',
  'WhileStatement',
  'YieldExpression',
]);

/**
 * True when a member chain on a shallow value (`x.a`, `x[k].b`) is only read. Any other
 * position, such as a destructuring target (`({ n: x.n } = v)`) or a `for-in`/`for-of`
 * head (`for (x.k in o)`), may write it.
 */
function isMemberRead(ctx: Context, member: AstNode): boolean {
  // Climb to the whole chain: `x.a.b` is read or written as one target.
  let top = member;
  for (let up = ctx.index.parents.get(top); up; up = ctx.index.parents.get(top)) {
    const isChain = up.type === 'MemberExpression' && getChild(up, 'object') === top;
    if (!isChain && !VALUE_WRAPPERS.has(up.type)) {
      break;
    }
    top = up;
  }
  const parent = ctx.index.parents.get(top);
  if (!parent) {
    return false;
  }
  switch (parent.type) {
    case 'AssignmentExpression':
    case 'AssignmentPattern':
      return getChild(parent, 'right') === top;
    case 'VariableDeclarator':
      return getChild(parent, 'init') === top;
    case 'ForInStatement':
    case 'ForOfStatement':
      return getChild(parent, 'right') === top;
    case 'Property':
      return ctx.index.parents.get(parent)?.type === 'ObjectExpression';
    case 'SpreadElement': {
      const holder = ctx.index.parents.get(parent);
      return holder !== undefined && SPREAD_HOLDERS.has(holder.type);
    }
    case 'UnaryExpression':
      return parent.operator !== 'delete';
    default:
      return READING_PARENTS.has(parent.type);
  }
}

/** True when `node`, after wrappers, is the value of a `ref` attribute. */
function isRefValue(ctx: Context, node: AstNode): boolean {
  let top = node;
  for (let up = ctx.index.parents.get(top); up && VALUE_WRAPPERS.has(up.type);) {
    top = up;
    up = ctx.index.parents.get(top);
  }
  const container = ctx.index.parents.get(top);
  const attribute = container && ctx.index.parents.get(container);
  const name = attribute && getChild(attribute, 'name');
  return (
    container?.type === 'JSXExpressionContainer' &&
    attribute?.type === 'JSXAttribute' &&
    name?.type === 'JSXIdentifier' &&
    name.name === 'ref'
  );
}

/** True for a function that takes a third parameter or a rest parameter. */
function takesReceiver(fn: AstNode): boolean {
  const params = getChildren(fn, 'params');
  for (const param of params) {
    if (param.type === 'RestElement') {
      return true;
    }
  }
  return params.length >= 3;
}

// Built-in reading methods whose first argument is a callback that gets the receiver.
const CALLBACK_METHODS = new Set([
  'every',
  'filter',
  'find',
  'findIndex',
  'findLast',
  'findLastIndex',
  'flatMap',
  'forEach',
  'map',
  'reduce',
  'reduceRight',
  'some',
]);

/** The function a callback argument names, or undefined when the check cannot see it. */
function findCallback(ctx: Context, arg: AstNode): AstNode | undefined {
  if (FUNCTION_TYPES.has(arg.type)) {
    return arg;
  }
  const binding = arg.type === 'Identifier' ? findBindingAt(ctx, arg) : undefined;
  if (!binding || binding.kind === 'import') {
    return undefined;
  }
  // A module function, or a local `const` that holds a function literal.
  let fn: AstNode | undefined;
  if (ctx.scope.scopes[binding.scope].kind === 'module') {
    fn = isChangingTarget(ctx, binding) ? undefined : findFunctionNode(ctx, binding);
  } else if (binding.kind === 'const') {
    fn = findInitializer(ctx, binding);
  }
  return fn && FUNCTION_TYPES.has(fn.type) ? fn : undefined;
}

/**
 * True when a built-in method call may hand its receiver to a callback: array callbacks
 * get the array as their third argument (`xs.forEach((v, i, a) => a.push(1))`). A callback
 * the check cannot see, such as an import, a member or a `.bind` result, counts as one that
 * takes it. A known pure global such as `String` does not.
 */
function passesReceiver(ctx: Context, call: AstNode, name: string): boolean {
  const arg = getChildren(call, 'arguments').at(0);
  if (!CALLBACK_METHODS.has(name) || !arg) {
    return false;
  }
  const fn = findCallback(ctx, arg);
  if (fn) {
    return takesReceiver(fn);
  }
  return !(
    arg.type === 'Identifier' &&
    typeof arg.name === 'string' &&
    PURE_FUNCTIONS.has(arg.name) &&
    isGlobalReference(ctx, arg)
  );
}

// Argument shapes that may hold a function the check cannot see.
const CALLBACK_SHAPES = new Set(['Identifier', 'MemberExpression', 'CallExpression']);

/**
 * True when a pure global call gets a function besides the value, such as the replacer of
 * `JSON.stringify(x, replacer)`, which receives the value and may change it.
 */
function hasCallbackArgument(ctx: Context, call: AstNode, node: AstNode): boolean {
  for (const arg of getChildren(call, 'arguments')) {
    if (arg === node || isPrimitiveConstant(ctx, arg)) {
      continue;
    }
    if (FUNCTION_TYPES.has(arg.type) || CALLBACK_SHAPES.has(arg.type)) {
      return true;
    }
  }
  return false;
}

/**
 * True when a use of a binding may hand its value to code that changes it later: an
 * alias, a return, a store into a literal, or an argument of an unknown call. Kept uses
 * are tags, calls of the binding, read-only uses, member reads whose value is only read,
 * non-mutating method calls, exports, and a store into a member by a top-level statement.
 * With `shallow`, a member read and a spread are kept too: they copy primitives only.
 */
function isEscapingUse(
  ctx: Context,
  node: AstNode,
  visited: Set<number>,
  mode: EscapeMode,
): boolean {
  if (node.type === 'JSXIdentifier') {
    return false;
  }
  const parent = ctx.index.parents.get(node);
  if (!parent) {
    return true;
  }
  // React writes `current` of an object given as a `ref`. Functions are only called.
  if ((mode.fresh || mode.shallow) && isRefValue(ctx, node)) {
    return true;
  }
  switch (parent.type) {
    case 'ExportSpecifier':
    case 'ExportDefaultDeclaration':
      // Other modules are trusted as imports are.
      return false;
    case 'MemberExpression': {
      if (getChild(parent, 'object') !== node) {
        return true;
      }
      // `X.m()` runs with `X` as `this`, so only built-in reading methods are kept. Their
      // callbacks get `X` as an argument too, so one that takes it must only read it.
      const call = ctx.index.parents.get(parent);
      if (call?.type === 'CallExpression' && getChild(call, 'callee') === parent) {
        const name = getMemberName(parent);
        return name === undefined || !READ_METHODS.has(name) || passesReceiver(ctx, call, name);
      }
      return !(mode.shallow ? isMemberRead(ctx, parent) : isReadOnlyUse(ctx, parent));
    }
    case 'SpreadElement': {
      // `{ ...X }`, `[...X]` and `f(...X)` copy the members, not `X`. A rest target writes.
      const holder = ctx.index.parents.get(parent);
      return !(mode.shallow && holder !== undefined && SPREAD_HOLDERS.has(holder.type));
    }
    case 'CallExpression':
    case 'NewExpression':
      if (getChild(parent, 'callee') === node) {
        return false;
      }
      return isEscapingArgument(ctx, parent, node, visited, mode);
    case 'AssignmentExpression': {
      // `Y.m = X;` as a top-level statement stores `X` once, at load.
      const left = getChild(parent, 'left');
      const statement = ctx.index.parents.get(parent);
      return !(
        getChild(parent, 'right') === node &&
        left?.type === 'MemberExpression' &&
        statement?.type === 'ExpressionStatement' &&
        isTopLevelStatement(ctx, statement)
      );
    }
    default:
      return !isReadOnlyUse(ctx, node);
  }
}

/** True when a reference is the object of a method call: `x.m()`. */
function isMethodReceiver(ctx: Context, reference: Reference): boolean {
  const node: unknown = reference.node;
  const parent = isNode(node) ? ctx.index.parents.get(node) : undefined;
  if (parent?.type !== 'MemberExpression' || getChild(parent, 'object') !== node) {
    return false;
  }
  const call = ctx.index.parents.get(parent);
  return call?.type === 'CallExpression' && getChild(call, 'callee') === parent;
}

// Initializers whose methods are the built-in ones of arrays and strings.
const BUILT_IN_RECEIVERS = new Set(['ArrayExpression', 'Literal', 'TemplateLiteral']);

/**
 * True when a module binding holds methods this module or a call made: a class (its static
 * methods), a function with members set on it (`o.read = () => g`), an object literal, a
 * `new` value or a call result. Such a method may read anything, so calling it is impure.
 * Imports are assumed pure, and array and string literals have only built-in methods.
 */
function hasOwnMethods(ctx: Context, binding: Binding): boolean {
  if (binding.kind === 'class') {
    return true;
  }
  const fn = findFunctionNode(ctx, binding);
  if (fn?.type === 'ClassExpression') {
    return true;
  }
  if (fn) {
    for (const reference of binding.references) {
      const node: unknown = reference.node;
      if (isNode(node) && isMemberWriteTarget(ctx, node)) {
        return true;
      }
    }
    return false;
  }
  if (binding.kind !== 'const' && binding.kind !== 'let' && binding.kind !== 'var') {
    return false;
  }
  const init = findInitializer(ctx, binding);
  return init === undefined || !BUILT_IN_RECEIVERS.has(init.type);
}

/** True when some code calls a method on the binding: `x.m()`. */
function isMethodCalled(ctx: Context, binding: Binding): boolean {
  for (const reference of binding.references) {
    if (isMethodReceiver(ctx, reference)) {
      return true;
    }
  }
  return false;
}

/**
 * True for a binding made by a call to an imported function: `memo(...)`,
 * `createContext()`, `styled.div(...)`. Imports are assumed pure, as their results are,
 * and `memo` skipping is the user's choice.
 */
function isImportCallResult(ctx: Context, binding: Binding): boolean {
  const init = findInitializer(ctx, binding);
  let root = init?.type === 'CallExpression' ? getChild(init, 'callee') : undefined;
  while (root?.type === 'MemberExpression') {
    root = getChild(root, 'object');
  }
  if (root?.type !== 'Identifier') {
    return false;
  }
  for (const item of ctx.scope.bindings) {
    for (const reference of item.references) {
      if (reference.range.start === root.start) {
        return item.kind === 'import';
      }
    }
  }
  return false;
}

/** True when a binding is used as a JSX tag, so its function is a component's render. */
function isTagBinding(binding: Binding): boolean {
  for (const reference of binding.references) {
    if (reference.node.type === 'JSXIdentifier') {
      return true;
    }
  }
  return false;
}

/**
 * True when a member of `binding` used as a tag, such as `<View.Item />`, may render
 * changing state. Only references inside `range` count, when it is given. Imports are
 * assumed pure.
 */
function readsImpureMemberTag(
  ctx: Context,
  binding: Binding,
  visited: Set<number>,
  range?: Range,
): boolean {
  if (binding.kind === 'import') {
    return false;
  }
  for (const reference of binding.references) {
    if (range && !isInside(reference.range, range)) {
      continue;
    }
    const node: unknown = reference.node;
    const parent = isNode(node) ? ctx.index.parents.get(node) : undefined;
    if (parent?.type !== 'JSXMemberExpression' || getChild(parent, 'object') !== node) {
      continue;
    }
    // `<X.m.n />` reads a member of a member, which is not followed.
    const property = getChild(parent, 'property');
    const name = property ? getName(property) : undefined;
    if (ctx.index.parents.get(parent)?.type === 'JSXMemberExpression' || name === undefined) {
      return true;
    }
    if (isImpureMember(ctx, binding, name, visited)) {
      return true;
    }
  }
  return false;
}

/**
 * True when the member `name` of a module binding may render changing state as a tag.
 * The member resolves through its one write `X.name = C` outside any function, and `C`
 * goes through the same purity walk. `Object.assign(X, ...)` may set any member, so it
 * leaves the member unknown. A member nobody writes belongs to the library only on the
 * result of an imported call, such as `Ctx.Provider`.
 */
function isImpureMember(
  ctx: Context,
  binding: Binding,
  name: string,
  visited: Set<number>,
): boolean {
  // Collect the values written to the member.
  const values: AstNode[] = [];
  for (const reference of binding.references) {
    const node: unknown = reference.node;
    const parent = isNode(node) ? ctx.index.parents.get(node) : undefined;
    if (!isNode(node) || !parent) {
      continue;
    }
    if (parent.type === 'CallExpression' && isObjectWriteCall(ctx, parent, node)) {
      return true;
    }
    if (
      parent.type !== 'MemberExpression' ||
      getChild(parent, 'object') !== node ||
      getMemberName(parent) !== name
    ) {
      continue;
    }
    const assignment = ctx.index.parents.get(parent);
    const value = assignment ? getChild(assignment, 'right') : undefined;
    if (assignment?.type === 'AssignmentExpression' && getChild(assignment, 'left') === parent) {
      if (!value) {
        return true;
      }
      values.push(value);
    }
  }
  if (values.length === 0) {
    return !isImportCallResult(ctx, binding);
  }
  if (values.length > 1) {
    return true;
  }

  // The one value: an inline function, or a name that resolves to a component.
  const value = values[0];
  if (FUNCTIONS.has(value.type)) {
    return readsChangingState(ctx, value, visited, true);
  }
  const target = value.type === 'Identifier' ? findBindingAt(ctx, value) : undefined;
  if (!target) {
    return true;
  }
  if (target.kind === 'import') {
    return false;
  }
  if (isChangingBinding(ctx, target) || readsImpureMemberTag(ctx, target, visited)) {
    return true;
  }
  const fn = findFunctionNode(ctx, target);
  if (!fn) {
    return !isImportCallResult(ctx, target);
  }
  if (visited.has(target.id)) {
    return false;
  }
  visited.add(target.id);
  return readsChangingState(ctx, fn, visited, true);
}

/**
 * True when a render calls a function it got from its props during render: `fn()` on a
 * parameter, or `props.fn()` on a plain first parameter. Closures that render does not run,
 * such as event handlers, are skipped.
 */
function callsPropFunction(ctx: Context, fn: AstNode): boolean {
  // A `forwardRef(render)` call: look at the render function.
  let render: AstNode | undefined = fn;
  if (fn.type === 'CallExpression') {
    const args = getChildren(fn, 'arguments');
    render = args.length > 0 && FUNCTIONS.has(args[0].type) ? args[0] : undefined;
  }
  if (!render) {
    return false;
  }
  const params = getChildren(render, 'params');
  const body = getChild(render, 'body');
  if (params.length === 0 || !body) {
    return false;
  }
  const props = params[0].type === 'Identifier' ? params[0] : undefined;

  return !walkEager(body, (node, deferred) => {
    if (deferred || node.type !== 'CallExpression') {
      return true;
    }
    // `fn()` where `fn` is declared in the parameter list.
    let callee = getChild(node, 'callee');
    if (callee?.type === 'MemberExpression' && props) {
      const object = getChild(callee, 'object');
      callee = object?.type === 'Identifier' && object.name === props.name ? object : undefined;
    }
    if (callee?.type !== 'Identifier') {
      return true;
    }
    for (const binding of ctx.scope.bindings) {
      for (const reference of binding.references) {
        if (reference.range.start !== callee.start) {
          continue;
        }
        for (const param of params) {
          if (isInside(binding.declaration, getRange(param))) {
            return false;
          }
        }
        return true;
      }
    }
    return true;
  });
}

/**
 * True when the function can return another result for the same arguments: it reads a
 * changing global, hidden state (`Date.now()`, `ref.current`), a module binding that can
 * change, calls a method of a module object, or reaches such a read through a same-module
 * function or component. With `isRender` set, the function is a component's render, and
 * calling a function from its props counts too: its element would be skipped while the
 * function's result changes.
 */
function readsChangingState(
  ctx: Context,
  fn: AstNode,
  visited: Set<number>,
  isRender = false,
): boolean {
  const range = getRange(fn);

  // A global that can change, or a member that reads hidden state, makes the function impure.
  for (const reference of ctx.globals) {
    if (isInside(reference.range, range) && !isStableGlobal(ctx, reference)) {
      return true;
    }
  }
  const readsHiddenMember = !walkNodes(fn, (node) => {
    if (node.type !== 'MemberExpression') {
      return true;
    }
    const name = getMemberName(node);
    return name === undefined || !IMPURE_MEMBERS.has(name);
  });
  if (readsHiddenMember || (isRender && callsPropFunction(ctx, fn))) {
    return true;
  }
  for (const binding of ctx.scope.bindings) {
    const isModule = ctx.scope.scopes[binding.scope].kind === 'module';
    // A function declaration's own name sits inside it, and it is still a module binding.
    if (isInside(binding.declaration, range) && !isModule) {
      continue;
    }
    let isRead = false;
    let isReceiver = false;
    let isTag = false;
    for (const reference of binding.references) {
      if (isInside(reference.range, range)) {
        isRead = true;
        isReceiver ||= isMethodReceiver(ctx, reference);
        isTag ||= reference.node.type === 'JSXIdentifier';
      }
    }
    if (!isRead) {
      continue;
    }
    if (isChangingBinding(ctx, binding)) {
      return true;
    }
    if (!isModule || binding.kind === 'import') {
      continue;
    }
    if (readsImpureMemberTag(ctx, binding, visited, range)) {
      return true;
    }
    if (isReceiver && hasOwnMethods(ctx, binding)) {
      return true;
    }
    // A same-module tag whose render cannot be found, such as `<UI.Item />` or the result
    // of a same-module HOC, may render anything. Results of imported calls (`memo`,
    // `createContext`) are exempt.
    const next = findFunctionNode(ctx, binding);
    if (isTag && !next && !isImportCallResult(ctx, binding)) {
      return true;
    }
    // Follow calls into other functions and components of the module.
    if (next && !visited.has(binding.id)) {
      visited.add(binding.id);
      if (readsChangingState(ctx, next, visited, isTagBinding(binding))) {
        return true;
      }
    }
  }
  return false;
}

/** True when an outer binding keeps one value for the whole module's life. */
export function isStableOuter(ctx: Context, binding: Binding): boolean {
  if (ctx.scope.scopes[binding.scope].kind !== 'module') {
    return false;
  }
  // A module `let` that any code assigns, or a binding whose members a function changes,
  // keeps no single value.
  if (isChangingBinding(ctx, binding)) {
    return false;
  }
  // A member used as a tag, such as `<View.Item />`, renders whatever the member holds.
  if (readsImpureMemberTag(ctx, binding, new Set([binding.id]))) {
    return false;
  }
  // Imported functions are assumed pure. A same-module function or class must not read
  // changing state, and a method this module wrote may read anything.
  if (binding.kind === 'import') {
    return true;
  }
  if (isMethodCalled(ctx, binding) && hasOwnMethods(ctx, binding)) {
    return false;
  }
  const fn = findFunctionNode(ctx, binding);
  if (fn?.type === 'CallExpression') {
    return isComponentWrapper(ctx, binding, fn);
  }
  if (fn) {
    return !readsChangingState(ctx, fn, new Set([binding.id]), isTagBinding(binding));
  }
  const init = findInitializer(ctx, binding);
  if (init?.type === 'CallExpression') {
    return isComponentWrapper(ctx, binding, init);
  }
  return init !== undefined && PLAIN_INITIALIZERS.has(init.type);
}

/**
 * True for `const View = memo(...)` or `forwardRef(...)` when the wrapper is an import and
 * `View` keeps its members from module load on. Its identity is fixed at load.
 */
function isComponentWrapper(ctx: Context, binding: Binding, init: AstNode): boolean {
  if (binding.kind !== 'const' || !isWrapperCall(ctx, init)) {
    return false;
  }
  // A member is either written once by an unconditional top-level statement, such as
  // `View.displayName = 'View';`, or only read. Any other member use may change what an
  // element of `View` renders.
  for (const reference of binding.references) {
    const node: unknown = reference.node;
    if (reference.write || !isNode(node)) {
      return false;
    }
    const parent = ctx.index.parents.get(node);
    if (parent?.type !== 'MemberExpression' || getChild(parent, 'object') !== node) {
      continue;
    }
    if (!isTopLevelMemberWrite(ctx, parent) && !isReadOnlyUse(ctx, node)) {
      return false;
    }
  }
  return true;
}

/** True for `X.p = v;` as a statement of the module body, which runs once at load. */
function isTopLevelMemberWrite(ctx: Context, member: AstNode): boolean {
  const assignment = ctx.index.parents.get(member);
  if (
    assignment?.type !== 'AssignmentExpression' ||
    assignment.operator !== '=' ||
    getChild(assignment, 'left') !== member
  ) {
    return false;
  }
  const statement = ctx.index.parents.get(assignment);
  return (
    statement?.type === 'ExpressionStatement' &&
    ctx.index.parents.get(statement)?.type === 'Program'
  );
}

/**
 * `memo(x)` skips a render on equal props, as an unchanged element does, so what it wraps
 * does not matter. A comparator, or `forwardRef(fn)`, can render again on equal props, so
 * `fn` must read no state that changes.
 */
function isWrapperCall(ctx: Context, call: AstNode): boolean {
  const name = getWrapperName(ctx, call);
  if (name === 'memo') {
    return true;
  }
  const fn = getChildren(call, 'arguments')[0];
  return (
    name === 'forwardRef' && FUNCTIONS.has(fn.type) && !readsChangingState(ctx, fn, new Set(), true)
  );
}

/**
 * `memo` or `forwardRef` when `call` is one of them with one argument, imported from `react`
 * or `preact`. Undefined for any other call.
 */
function getWrapperName(ctx: Context, call: AstNode): string | undefined {
  const callee = getChild(call, 'callee');
  let root = callee;
  while (root?.type === 'MemberExpression') {
    root = getChild(root, 'object');
  }
  const rootStart = root?.type === 'Identifier' ? root.start : -1;
  let imported: Binding['imported'];
  for (const item of ctx.scope.bindings) {
    for (const reference of item.references) {
      if (item.kind === 'import' && reference.range.start === rootStart) {
        imported = item.imported;
      }
    }
  }
  if (!imported || !COMPONENT_SOURCES.test(imported.source)) {
    return undefined;
  }
  // `memo(x)` and `memo as m` name the export. `React.memo(x)` reads it from a default or
  // namespace import. The local alias says nothing.
  const isNamed = callee?.type === 'Identifier';
  const name = isNamed ? imported.name : getCalleeName(call);
  const isRight = isNamed || imported.name === 'default' || imported.name === '*';
  const args = getChildren(call, 'arguments');
  if (!isRight || name === undefined || !COMPONENT_WRAPPERS.has(name) || args.length !== 1) {
    return undefined;
  }
  return name;
}

/**
 * True when every write of a local happens before `statementStart`, outside any closure and
 * outside any loop that also holds the statement. The value read there is then its final one.
 */
function isSettledLocal(ctx: Context, binding: Binding, statementStart: number): boolean {
  for (const reference of binding.references) {
    if (!reference.write) {
      continue;
    }
    const node: unknown = reference.node;
    if (reference.closure !== undefined || reference.range.end > statementStart || !isNode(node)) {
      return false;
    }
    // A loop that holds the write and the statement runs the write again after the block.
    for (let up = ctx.index.parents.get(node); up; up = ctx.index.parents.get(up)) {
      if (LOOP_TYPES.has(up.type) && up.start <= statementStart && statementStart <= up.end) {
        return false;
      }
    }
  }
  return true;
}

/**
 * True when a binding may be read by a cached block placed before `statementStart`. With
 * `atBlock` set, a local assigned only before the block counts, since the block compares
 * the value it holds there. Code that ran earlier, such as a group's creation, needs
 * `atBlock` off: the value may have changed since.
 */
export function isPlainInput(
  ctx: Context,
  binding: Binding,
  statementStart: number,
  atBlock = true,
): boolean {
  // A mutated value, or a binding that is ever assigned, can change under a cached block.
  if (ctx.unsafe.has(binding.id)) {
    return false;
  }
  // A loop counter is written by its loop header only, so each pass of the body sees one value.
  if (ctx.perIteration?.has(binding.id)) {
    return binding.declaration.end <= statementStart;
  }
  if (!isUnitLocal(ctx, binding)) {
    for (const reference of binding.references) {
      if (reference.write) {
        return false;
      }
    }
    return isStableOuter(ctx, binding);
  }
  // A local assigned only before the block, as in a loop that sums, holds its final value.
  if (!atBlock) {
    for (const reference of binding.references) {
      if (reference.write) {
        return false;
      }
    }
  } else if (!isSettledLocal(ctx, binding, statementStart)) {
    return false;
  }
  // A binding declared after the statement may not exist yet when the block runs.
  return binding.declaration.end <= statementStart && !isHiddenState(ctx, binding);
}

/** True for `Object.keys(x)` on the global `Object`. It reads `x` and returns new strings. */
function isObjectKeysCall(ctx: Context, call: AstNode): boolean {
  const callee = getChild(call, 'callee');
  if (callee?.type !== 'MemberExpression' || getMemberName(callee) !== 'keys') {
    return false;
  }
  const object = getChild(callee, 'object');
  return (
    object?.type === 'Identifier' &&
    object.name === 'Object' &&
    !ctx.refs.some((item) => item.reference.range.start === object.start)
  );
}

/** True when the node is only read by whatever holds it, never changed or handed to a call. */
export function isReadOnlyUse(ctx: Context, node: AstNode): boolean {
  const parent = ctx.index.parents.get(node);
  if (!parent) {
    return false;
  }
  switch (parent.type) {
    case 'JSXExpressionContainer':
    case 'JSXSpreadAttribute':
    case 'JSXSpreadChild':
    case 'BinaryExpression':
    case 'TemplateLiteral':
      return true;
    case 'UnaryExpression':
      return parent.operator !== 'delete';
    case 'MemberExpression':
      // `x.a` reads. `x.f()` may change `x`, and `x[i] = v` does.
      return getChild(parent, 'object') === node ? isReadOnlyUse(ctx, parent) : true;
    case 'ConditionalExpression':
      return getChild(parent, 'test') === node || isReadOnlyUse(ctx, parent);
    case 'ChainExpression':
    case 'LogicalExpression':
    case 'TSNonNullExpression':
    case 'TSAsExpression':
      return isReadOnlyUse(ctx, parent);
    case 'CallExpression':
      return isObjectKeysCall(ctx, parent) && getChild(parent, 'callee') !== node;
    default:
      return false;
  }
}

/** True when every use of the call result `binding` only reads it. */
export function isResultReadOnly(ctx: Context, binding: Binding): boolean {
  for (const reference of binding.references) {
    const node: unknown = reference.node;
    if (reference.write || !isNode(node) || !isReadOnlyUse(ctx, node)) {
      return false;
    }
  }
  return true;
}

/**
 * True for `list.push(value)` or `list.unshift(value)` on a local `list` that is itself only
 * read, filled the same way, or rendered. The value is stored and never changed.
 */
function isStoredInList(ctx: Context, call: AstNode, value: AstNode): boolean {
  const callee = getChild(call, 'callee');
  const name = callee?.type === 'MemberExpression' ? getMemberName(callee) : undefined;
  const list = callee ? getChild(callee, 'object') : undefined;
  if ((name !== 'push' && name !== 'unshift') || list?.type !== 'Identifier') {
    return false;
  }
  if (!getChildren(call, 'arguments').includes(value)) {
    return false;
  }
  for (const binding of ctx.scope.bindings) {
    let isList = false;
    for (const reference of binding.references) {
      isList ||= reference.range.start === list.start;
    }
    if (!isList) {
      continue;
    }
    if (!isUnitLocal(ctx, binding)) {
      return false;
    }
    for (const reference of binding.references) {
      const node: unknown = reference.node;
      if (reference.write || !isNode(node)) {
        return false;
      }
      const member = ctx.index.parents.get(node);
      const isFill =
        member?.type === 'MemberExpression' &&
        getChild(member, 'object') === node &&
        (getMemberName(member) === 'push' || getMemberName(member) === 'unshift') &&
        ctx.index.parents.get(member)?.type === 'CallExpression';
      if (!isFill && !isReadOnlyUse(ctx, node) && member?.type !== 'ReturnStatement') {
        return false;
      }
    }
    return true;
  }
  return false;
}

/**
 * True when a use of an array leaves it as it is: a read, a non-mutating method call such
 * as `a.join()`, or a return from the unit.
 */
function isArrayKeptUse(ctx: Context, node: AstNode): boolean {
  if (isReadOnlyUse(ctx, node)) {
    return true;
  }
  const parent = ctx.index.parents.get(node);
  if (parent?.type === 'ReturnStatement') {
    return true;
  }
  if (parent?.type === 'ArrowFunctionExpression') {
    return getChild(parent, 'body') === node;
  }
  if (parent?.type === 'CallExpression') {
    return isStoredInList(ctx, parent, node);
  }
  if (parent?.type !== 'MemberExpression' || getChild(parent, 'object') !== node) {
    return false;
  }
  const name = getMemberName(parent);
  const call = ctx.index.parents.get(parent);
  return (
    name !== undefined &&
    !MUTATORS.has(name) &&
    call?.type === 'CallExpression' &&
    getChild(call, 'callee') === parent
  );
}

/**
 * True when code after `call` may change the array it returns: a member write, a mutating
 * method, a pass to a call, or any use not known to leave it as it is. A cache that hands
 * back the previous array would then carry the change into the next render.
 */
export function isResultChanged(ctx: Context, call: AstNode): boolean {
  const parent = ctx.index.parents.get(call);
  if (parent?.type !== 'VariableDeclarator' || getChild(parent, 'init') !== call) {
    return !isArrayKeptUse(ctx, call);
  }
  const id = getChild(parent, 'id');
  // Destructuring reads the elements and drops the array.
  if (id?.type === 'ArrayPattern' || id?.type === 'ObjectPattern') {
    return false;
  }
  if (id?.type !== 'Identifier') {
    return true;
  }
  for (const binding of ctx.scope.bindings) {
    if (binding.declaration.start !== id.start) {
      continue;
    }
    for (const reference of binding.references) {
      const node: unknown = reference.node;
      if (reference.write || !isNode(node) || !isArrayKeptUse(ctx, node)) {
        return true;
      }
    }
    return false;
  }
  return true;
}

/**
 * True when every write of `binding` is a plain `name = value` and every read only reads it.
 * A call result stored in such a name is never changed after the call.
 */
export function isAssignedReadOnly(ctx: Context, binding: Binding): boolean {
  for (const reference of binding.references) {
    const node: unknown = reference.node;
    if (!isNode(node)) {
      return false;
    }
    if (reference.write) {
      const parent = ctx.index.parents.get(node);
      const isPlain =
        parent?.type === 'AssignmentExpression' &&
        parent.operator === '=' &&
        getChild(parent, 'left') === node;
      if (!isPlain) {
        return false;
      }
    } else if (!isReadOnlyUse(ctx, node)) {
      return false;
    }
  }
  return true;
}

/** Checks the syntax of a candidate. Returns false when any part may change or read hidden state. */
export function isPureSyntax(ctx: Context, expr: AstNode): boolean {
  const range = getRange(expr);
  return walkEager(expr, (node) => {
    switch (node.type) {
      case 'ThisExpression':
      case 'Super':
      case 'MetaProperty':
      case 'AwaitExpression':
      case 'YieldExpression':
      case 'ImportExpression':
        return false;
      case 'UnaryExpression':
        return node.operator !== 'delete';
      case 'AssignmentExpression':
      case 'UpdateExpression': {
        // Only a name declared inside the candidate may change.
        const target = getChild(node, node.type === 'UpdateExpression' ? 'argument' : 'left');
        const binding =
          target?.type === 'Identifier'
            ? ctx.refs.find((item) => item.reference.range.start === target.start)?.binding
            : undefined;
        return binding !== undefined && isInside(binding.declaration, range);
      }
      case 'CallExpression': {
        // A callee with no fixed name could be a hook or a mutator.
        const name = getCalleeName(node);
        return name !== undefined && !HOOK_NAME.test(name) && !MUTATORS.has(name);
      }
      case 'MemberExpression': {
        const name = getMemberName(node);
        if (name !== undefined) {
          return !IMPURE_MEMBERS.has(name);
        }
        // `Math[key]` can reach `random`. Other objects may be indexed by a name.
        const object = getChild(node, 'object');
        return !(
          object?.type === 'Identifier' &&
          !ctx.refs.some((item) => item.reference.range.start === object.start)
        );
      }
      default:
        return true;
    }
  });
}

export function isElement(
  node: AstNode | undefined,
): node is AstNode & { type: 'JSXElement' | 'JSXFragment' } {
  return node?.type === 'JSXElement' || node?.type === 'JSXFragment';
}

export function createLocal(ctx: Context, index: number): string {
  let name = `_t${index}`;
  while (ctx.names.has(name)) {
    name = `_${name}`;
  }
  ctx.names.add(name);
  return name;
}

export function createContext(
  scope: ScopeResult,
  ownership: OwnershipResult,
  unitRange: Range,
): Context | undefined {
  // Parse results carry the unresolved references. Without them no global can be checked.
  const unresolved = (scope as Partial<ParseResult>).globals;
  if (!unresolved) {
    return undefined;
  }

  const refs: UnitRef[] = [];
  const names = new Set<string>();
  for (const binding of scope.bindings) {
    names.add(binding.name);
    for (const reference of binding.references) {
      if (isInside(reference.range, unitRange)) {
        refs.push({ reference, binding });
      }
    }
  }
  refs.sort((a, b) => a.reference.range.start - b.reference.range.start);

  const unsafe = new Set<number>(ownership.opaque);
  for (const group of ownership.groups) {
    if (group.mutations.length > 0) {
      for (const member of group.members) {
        unsafe.add(member);
      }
    }
  }
  return {
    scope,
    index: indexProgram(scope.program),
    unitRange,
    unsafe,
    refs,
    globals: unresolved,
    names,
  };
}
