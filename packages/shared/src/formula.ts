/**
 * A small, safe calculator for custom-field formulas and conditions (docs/PLAN.md 9d).
 * It understands numbers, field names, + − × ÷, comparisons, and/or/not, parentheses and a few
 * functions (min, max, round, ceil, floor, abs, if). It never runs code.
 *
 *   declared_value * 0.002
 *   max(50, round(declared_value * 0.002, 2))
 *   if(packages > 10, packages * 5, 50)
 */

type Token =
  | { t: 'num'; v: number }
  | { t: 'id'; v: string }
  | { t: 'op'; v: string }
  | { t: 'str'; v: string }
  | { t: '('; v: '(' }
  | { t: ')'; v: ')' }
  | { t: ','; v: ',' };

export type FormulaValue = number | string | boolean | null;
export type FormulaScope = Record<string, FormulaValue | undefined>;

export class FormulaError extends Error {}

const FUNCTIONS: Record<string, (args: FormulaValue[]) => FormulaValue> = {
  min: (a) => Math.min(...a.map(num)),
  max: (a) => Math.max(...a.map(num)),
  abs: ([x]) => Math.abs(num(x ?? null)),
  ceil: ([x]) => Math.ceil(num(x ?? null)),
  floor: ([x]) => Math.floor(num(x ?? null)),
  round: ([x, d]) => {
    const p = 10 ** num(d ?? 0);
    return Math.round(num(x ?? null) * p) / p;
  },
};

function num(v: FormulaValue | undefined): number {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function truthy(v: FormulaValue): boolean {
  return typeof v === 'number' ? v !== 0 : Boolean(v);
}

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i] as string;
    if (/\s/.test(c)) {
      i++;
    } else if (/[0-9.]/.test(c)) {
      const m = /^[0-9]*\.?[0-9]+|^[0-9]+/.exec(src.slice(i));
      if (!m) throw new FormulaError(`Unexpected "${c}"`);
      tokens.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
    } else if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i)) as RegExpExecArray;
      const word = m[0].toLowerCase();
      if (word === 'and' || word === 'or' || word === 'not') tokens.push({ t: 'op', v: word });
      else if (word === 'true' || word === 'false')
        tokens.push({ t: 'num', v: word === 'true' ? 1 : 0 });
      else tokens.push({ t: 'id', v: m[0] });
      i += m[0].length;
    } else if (c === '"' || c === "'") {
      const end = src.indexOf(c, i + 1);
      if (end === -1) throw new FormulaError('A text value is missing its closing quote');
      tokens.push({ t: 'str', v: src.slice(i + 1, end) });
      i = end + 1;
    } else if (c === '(' || c === ')' || c === ',') {
      tokens.push({ t: c, v: c } as Token);
      i++;
    } else {
      const two = src.slice(i, i + 2);
      if (['>=', '<=', '==', '!=', '&&', '||'].includes(two)) {
        tokens.push({ t: 'op', v: two === '&&' ? 'and' : two === '||' ? 'or' : two });
        i += 2;
      } else if ('+-*/%<>=!'.includes(c)) {
        tokens.push({ t: 'op', v: c === '=' ? '==' : c === '!' ? 'not' : c });
        i++;
      } else {
        throw new FormulaError(`"${c}" can't be used in a formula`);
      }
    }
  }
  return tokens;
}

type Node =
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'id'; v: string }
  | { k: 'un'; op: string; x: Node }
  | { k: 'bin'; op: string; a: Node; b: Node }
  | { k: 'call'; fn: string; args: Node[] };

const PRECEDENCE: Record<string, number> = {
  or: 1,
  and: 2,
  '==': 3,
  '!=': 3,
  '<': 4,
  '<=': 4,
  '>': 4,
  '>=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
  '%': 6,
};

function parse(tokens: Token[]): Node {
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  const primary = (): Node => {
    const tok = next();
    if (!tok) throw new FormulaError('The formula ends too early');
    if (tok.t === 'num') return { k: 'num', v: tok.v };
    if (tok.t === 'str') return { k: 'str', v: tok.v };
    if (tok.t === 'op' && (tok.v === '-' || tok.v === 'not'))
      return { k: 'un', op: tok.v, x: expr(7) };
    if (tok.t === '(') {
      const inner = expr(0);
      if (next()?.t !== ')') throw new FormulaError('A bracket is not closed');
      return inner;
    }
    if (tok.t === 'id') {
      if (peek()?.t === '(') {
        next();
        const args: Node[] = [];
        if (peek()?.t !== ')') {
          for (;;) {
            args.push(expr(0));
            if (peek()?.t === ',') next();
            else break;
          }
        }
        if (next()?.t !== ')') throw new FormulaError(`"${tok.v}(" is not closed`);
        const fn = tok.v.toLowerCase();
        if (fn !== 'if' && !FUNCTIONS[fn]) throw new FormulaError(`Unknown function "${tok.v}"`);
        if (fn === 'if' && args.length !== 3)
          throw new FormulaError('if needs three parts: if(condition, then, else)');
        return { k: 'call', fn, args };
      }
      return { k: 'id', v: tok.v };
    }
    throw new FormulaError(`Unexpected "${tok.v}"`);
  };

  const expr = (min: number): Node => {
    let left = primary();
    for (;;) {
      const tok = peek();
      if (tok?.t !== 'op') break;
      const prec = PRECEDENCE[tok.v];
      if (prec === undefined || prec < min) break;
      next();
      left = { k: 'bin', op: tok.v, a: left, b: expr(prec + 1) };
    }
    return left;
  };

  const tree = expr(0);
  if (pos < tokens.length) throw new FormulaError(`Unexpected "${tokens[pos]?.v}"`);
  return tree;
}

function evaluate(node: Node, scope: FormulaScope): FormulaValue {
  switch (node.k) {
    case 'num':
      return node.v;
    case 'str':
      return node.v;
    case 'id':
      return scope[node.v] ?? scope[node.v.toLowerCase()] ?? null;
    case 'un': {
      const x = evaluate(node.x, scope);
      return node.op === '-' ? -num(x) : !truthy(x);
    }
    case 'call': {
      if (node.fn === 'if') {
        const [c, a, b] = node.args as [Node, Node, Node];
        return truthy(evaluate(c, scope)) ? evaluate(a, scope) : evaluate(b, scope);
      }
      return (FUNCTIONS[node.fn] as (a: FormulaValue[]) => FormulaValue)(
        node.args.map((a) => evaluate(a, scope)),
      );
    }
    case 'bin': {
      if (node.op === 'and')
        return truthy(evaluate(node.a, scope)) && truthy(evaluate(node.b, scope));
      if (node.op === 'or')
        return truthy(evaluate(node.a, scope)) || truthy(evaluate(node.b, scope));
      const a = evaluate(node.a, scope);
      const b = evaluate(node.b, scope);
      switch (node.op) {
        case '+':
          return num(a) + num(b);
        case '-':
          return num(a) - num(b);
        case '*':
          return num(a) * num(b);
        case '/':
          return num(b) === 0 ? 0 : num(a) / num(b);
        case '%':
          return num(b) === 0 ? 0 : num(a) % num(b);
        case '==':
          return typeof a === 'string' || typeof b === 'string'
            ? String(a ?? '') === String(b ?? '')
            : num(a) === num(b);
        case '!=':
          return typeof a === 'string' || typeof b === 'string'
            ? String(a ?? '') !== String(b ?? '')
            : num(a) !== num(b);
        case '<':
          return num(a) < num(b);
        case '<=':
          return num(a) <= num(b);
        case '>':
          return num(a) > num(b);
        case '>=':
          return num(a) >= num(b);
      }
    }
  }
  return null;
}

/** Checks a formula and returns the names it uses, or throws FormulaError with a plain message. */
export function compileFormula(src: string): {
  names: string[];
  run: (scope: FormulaScope) => FormulaValue;
} {
  if (src.length > 500) throw new FormulaError('Keep formulas under 500 characters');
  const tree = parse(tokenize(src));
  const names = new Set<string>();
  const walk = (n: Node) => {
    if (n.k === 'id') names.add(n.v);
    else if (n.k === 'un') walk(n.x);
    else if (n.k === 'bin') {
      walk(n.a);
      walk(n.b);
    } else if (n.k === 'call') n.args.forEach(walk);
  };
  walk(tree);
  return { names: [...names], run: (scope) => evaluate(tree, scope) };
}

/** Runs a formula; problems give null rather than an error, so one bad field never blocks a save. */
export function runFormula(src: string, scope: FormulaScope): FormulaValue {
  try {
    return compileFormula(src).run(scope);
  } catch {
    return null;
  }
}
