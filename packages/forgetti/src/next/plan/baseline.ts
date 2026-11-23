import type { AstIndex, AstNode } from '../emit/ast';
import { getChild, getChildren, indexProgram, isNode } from '../emit/ast';
import type { Binding, OwnershipResult, Range, Reference, ScopeResult } from '../ir';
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
      // `x.push(v)` changes `x`, `x.list.push(v)` changes a member of it.
      const name = getMemberName(target);
      return getChild(parent, 'callee') === target && name !== undefined && MUTATORS.has(name);
    }
    default:
      return false;
  }
}

/**
 * True when a module binding can hold another value or another member after load: some code
 * assigns it, or a function body writes one of its members. A member write at the top level
 * of the module runs once, at load, so it leaves the binding stable.
 * This is the one identity rule for module bindings; render purity and stable inputs use it.
 */
export function isChangingBinding(ctx: Context, binding: Binding): boolean {
  for (const reference of binding.references) {
    if (reference.write) {
      return true;
    }
    const node: unknown = reference.node;
    if (!isNode(node) || !isMemberWriteTarget(ctx, node)) {
      continue;
    }
    for (let up = ctx.index.parents.get(node); up; up = ctx.index.parents.get(up)) {
      if (FUNCTION_TYPES.has(up.type)) {
        return true;
      }
    }
  }
  return false;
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
    if (isInside(reference.range, range)) {
      const node: unknown = reference.node;
      const name = isNode(node) ? getName(node) : undefined;
      if (name === undefined || !STABLE_GLOBALS.has(name)) {
        return true;
      }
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
 * `View` is only ever read as a whole, such as a JSX tag. Its identity is fixed at module load.
 */
function isComponentWrapper(ctx: Context, binding: Binding, init: AstNode): boolean {
  if (binding.kind !== 'const' || !isWrapperCall(ctx, init)) {
    return false;
  }
  // A property write such as `View.defaultProps = ...` would change what an element reads.
  for (const reference of binding.references) {
    const node: unknown = reference.node;
    const parent = isNode(node) ? ctx.index.parents.get(node) : undefined;
    if (reference.write || parent?.type === 'MemberExpression') {
      return false;
    }
  }
  return true;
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
