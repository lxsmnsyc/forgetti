import type { AstNode } from '../emit/ast';
import { getChild, getChildren } from '../emit/ast';
import type { Binding, Range } from '../ir';
import type { Context } from './baseline';
import { isChangingBinding, isConstantLiteral, isInside, isShallowLiteral } from './baseline';

/** A parameter name whose default literal keeps one identity across renders. */
export interface KeptDefault {
  binding: Binding;
  /** The default value, an object or array literal. */
  literal: AstNode;
}

/** Collects the `name = value` defaults of a parameter pattern, outside any default value. */
function collectDefaults(pattern: AstNode | undefined, found: AstNode[]): void {
  switch (pattern?.type) {
    case 'AssignmentPattern':
      found.push(pattern);
      collectDefaults(getChild(pattern, 'left'), found);
      break;
    case 'ObjectPattern':
      for (const property of getChildren(pattern, 'properties')) {
        collectDefaults(
          getChild(property, property.type === 'RestElement' ? 'argument' : 'value'),
          found,
        );
      }
      break;
    case 'ArrayPattern':
      for (const element of getChildren(pattern, 'elements')) {
        collectDefaults(element, found);
      }
      break;
    case 'RestElement':
      collectDefaults(getChild(pattern, 'argument'), found);
      break;
    case 'TSParameterProperty':
      collectDefaults(getChild(pattern, 'parameter'), found);
      break;
    default:
      break;
  }
}

/**
 * Rule D. The defaults of a unit's parameters that may keep one value across renders: a
 * constant object or array literal given to a plain name, as in `x = {}` or `{ x = [] }`.
 * Uncompiled code makes a new value each render, so the kept value must never change: the
 * name is never assigned, no code writes a member of it, and it does not escape to code that
 * may (the identity rule of `isChangingBinding`, followed into same-module callees). No other
 * part of the parameter list may read the name, since the default moves into the body.
 */
export function findKeptDefaults(ctx: Context, fn: AstNode): KeptDefault[] {
  const params = getChildren(fn, 'params');
  const kept: KeptDefault[] = [];
  if (params.length === 0) {
    return kept;
  }
  const paramRange: Range = { start: params[0].start, end: params[params.length - 1].end };
  const patterns: AstNode[] = [];
  for (const param of params) {
    collectDefaults(param, patterns);
  }

  for (const pattern of patterns) {
    const left = getChild(pattern, 'left');
    const literal = getChild(pattern, 'right');
    if (left?.type !== 'Identifier' || !literal || !isConstantLiteral(ctx, literal)) {
      continue;
    }
    let binding: Binding | undefined;
    for (const item of ctx.scope.bindings) {
      if (item.kind === 'param' && item.declaration.start === left.start) {
        binding = item;
      }
    }
    if (!binding) {
      continue;
    }
    // A later default that reads the name would see it before the body fills it in.
    let isReadInParams = false;
    for (const reference of binding.references) {
      isReadInParams ||= isInside(reference.range, paramRange);
    }
    const shallow = isShallowLiteral(ctx, literal);
    // The default is new on every render in plain code, so imports are not trusted with it.
    const mode = { shallow, fresh: true };
    if (isReadInParams || isChangingBinding(ctx, binding, new Set([binding.id]), mode)) {
      continue;
    }
    kept.push({ binding, literal });
  }
  return kept;
}
