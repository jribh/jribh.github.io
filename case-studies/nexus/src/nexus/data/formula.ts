// Formula language (data.md §5): parsed, never run as code.
// Tokens: numbers, [Field name], sum avg min max count abs, + - * / ( ) , < > = >= <= !=, and / or.
// Precedence (lowest first): or, and, comparison, + -, * /, unary minus.
// Division by zero and any null operand give null. count() counts records. Aggregates only in measures.
import { fieldByName } from "./fields";

type Node =
  | { t: "num"; v: number }
  | { t: "field"; id: string }
  | { t: "call"; fn: string; args: Node[] }
  | { t: "bin"; op: string; a: Node; b: Node }
  | { t: "neg"; a: Node };

const AGGS = new Set(["sum", "avg", "min", "max", "count"]);

function tokenize(src: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "[") {
      const j = src.indexOf("]", i);
      if (j < 0) throw new Error("unclosed [");
      out.push(src.slice(i, j + 1));
      i = j + 1;
      continue;
    }
    const two = src.slice(i, i + 2);
    if ([">=", "<=", "!="].includes(two)) { out.push(two); i += 2; continue; }
    if ("+-*/(),<>=".includes(c)) { out.push(c); i++; continue; }
    const m = /^(\d+(\.\d+)?|[A-Za-z_]+)/.exec(src.slice(i));
    if (!m) throw new Error(`bad token at ${i}`);
    out.push(m[0]);
    i += m[0].length;
  }
  return out;
}

export function parse(src: string): Node {
  const tk = tokenize(src);
  let p = 0;
  const peek = () => tk[p];
  const eat = (s?: string) => {
    const v = tk[p++];
    if (s !== undefined && v?.toLowerCase() !== s) throw new Error(`expected ${s}`);
    return v;
  };
  const bin = (next: () => Node, ops: string[]) => () => {
    let a = next();
    while (peek() !== undefined && ops.includes(peek().toLowerCase())) {
      const op = eat().toLowerCase();
      a = { t: "bin", op, a, b: next() };
    }
    return a;
  };
  const primary = (): Node => {
    const s = eat();
    if (s === undefined) throw new Error("unexpected end");
    if (s === "(") { const e = or(); eat(")"); return e; }
    if (s === "-") return { t: "neg", a: primary() };
    if (/^\d/.test(s)) return { t: "num", v: Number(s) };
    if (s.startsWith("[")) {
      const f = fieldByName(s.slice(1, -1));
      if (!f) throw new Error(`unknown field ${s}`);
      return { t: "field", id: f.id };
    }
    const fn = s.toLowerCase();
    eat("(");
    const args: Node[] = [];
    if (peek() !== ")") {
      args.push(or());
      while (peek() === ",") { eat(); args.push(or()); }
    }
    eat(")");
    return { t: "call", fn, args };
  };
  const unary = (): Node => primary();
  const mul = bin(unary, ["*", "/"]);
  const add = bin(mul, ["+", "-"]);
  const cmp = bin(add, ["<", ">", "=", ">=", "<=", "!="]);
  const and = bin(cmp, ["and"]);
  const or = bin(and, ["or"]);
  const e = or();
  if (p !== tk.length) throw new Error("trailing tokens");
  return e;
}

type V = number | boolean | null;
function binop(op: string, a: V, b: V): V {
  if (op === "and") return a === null || b === null ? null : Boolean(a) && Boolean(b);
  if (op === "or") return a === null || b === null ? null : Boolean(a) || Boolean(b);
  if (a === null || b === null) return null;
  const x = Number(a), y = Number(b);
  switch (op) {
    case "+": return x + y;
    case "-": return x - y;
    case "*": return x * y;
    case "/": return y === 0 ? null : x / y;
    case "<": return x < y;
    case ">": return x > y;
    case "=": return x === y;
    case ">=": return x >= y;
    case "<=": return x <= y;
    case "!=": return x !== y;
  }
  return null;
}

/** Row formula (filters): no aggregates. */
export function evalRow(n: Node, row: any): V {
  switch (n.t) {
    case "num": return n.v;
    case "field": return row[n.id] ?? null;
    case "neg": { const v = evalRow(n.a, row); return v === null ? null : -Number(v); }
    case "bin": return binop(n.op, evalRow(n.a, row), evalRow(n.b, row));
    case "call":
      if (n.fn === "abs") { const v = evalRow(n.args[0], row); return v === null ? null : Math.abs(Number(v)); }
      throw new Error("aggregates are only allowed in measures");
  }
}

/** Measure formula over a group of records. */
export function evalGroup(n: Node, rows: any[]): V {
  switch (n.t) {
    case "num": return n.v;
    case "field": return null;
    case "neg": { const v = evalGroup(n.a, rows); return v === null ? null : -Number(v); }
    case "bin": return binop(n.op, evalGroup(n.a, rows), evalGroup(n.b, rows));
    case "call": {
      if (n.fn === "abs") { const v = evalGroup(n.args[0], rows); return v === null ? null : Math.abs(Number(v)); }
      if (!AGGS.has(n.fn)) throw new Error(`unknown function ${n.fn}`);
      if (n.fn === "count") return rows.length;
      if (!rows.length) return null;
      const vals = rows.map((r) => evalRow(n.args[0], r)).filter((v): v is number => v !== null).map(Number);
      if (!vals.length) return null;
      if (n.fn === "sum") return vals.reduce((a, b) => a + b, 0);
      if (n.fn === "avg") return vals.reduce((a, b) => a + b, 0) / vals.length;
      if (n.fn === "min") return Math.min(...vals);
      return Math.max(...vals);
    }
  }
}

const cache = new Map<string, Node>();
export const compiled = (src: string) => cache.get(src) ?? (cache.set(src, parse(src)), cache.get(src)!);
