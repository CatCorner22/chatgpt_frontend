import type { File, Function as BabelFunction, JSXElement, Node } from "@babel/types";
import { classIdentifier, requireTrial } from "./source-trial-model";

const pageShape =
  "Use a synchronous, named default page function or a top-level const arrow component exported by name.";
const returnShape =
  "Use one direct JSX return. Multiple or conditional page layouts need developer review.";

const functionKinds = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
  "ObjectMethod",
  "ClassMethod",
  "ClassPrivateMethod",
]);

function isFunction(node: Node): node is BabelFunction {
  return functionKinds.has(node.type);
}

function closestFunction(node: Node, parents: ReadonlyMap<Node, Node | null>): Node | null {
  for (let parent = parents.get(node); parent; parent = parents.get(parent)) {
    if (isFunction(parent)) return parent;
  }
  return null;
}

/** Visit assignment destinations only. Object keys, member accesses and default values are reads. */
function namesBinding(target: Node | null | undefined, name: string): boolean {
  const pending = target ? [target] : [];
  while (pending.length) {
    const node = pending.pop()!;
    switch (node.type) {
      case "Identifier":
        if (node.name === name) return true;
        break;
      case "ArrayPattern":
        for (const item of node.elements) if (item) pending.push(item);
        break;
      case "ObjectPattern":
        for (const item of node.properties)
          pending.push(item.type === "RestElement" ? item.argument : item.value);
        break;
      case "AssignmentPattern":
        pending.push(node.left);
        break;
      case "RestElement":
        pending.push(node.argument);
        break;
      case "TSParameterProperty":
        pending.push(node.parameter);
        break;
      case "ParenthesizedExpression":
      case "TSAsExpression":
      case "TSTypeAssertion":
      case "TSNonNullExpression":
      case "TSSatisfiesExpression":
        pending.push(node.expression);
        break;
    }
  }
  return false;
}

function declarationScope(node: Node, parents: ReadonlyMap<Node, Node | null>, hoisted: boolean) {
  for (let parent = parents.get(node); parent; parent = parents.get(parent)) {
    if (parent.type === "StaticBlock" || parent.type === "TSModuleBlock") return parent;
    if (hoisted) {
      if (isFunction(parent)) return parent.body;
    } else if (
      parent.type === "BlockStatement" ||
      parent.type === "SwitchCase" ||
      parent.type === "ForStatement" ||
      parent.type === "ForOfStatement" ||
      parent.type === "ForInStatement"
    ) {
      return parent.type === "SwitchCase" ? parents.get(parent) : parent;
    }
  }
  return null;
}

function reassignsBinding(
  declaration: Node,
  name: string,
  parents: ReadonlyMap<Node, Node | null>,
) {
  const writes: Node[] = [];
  const shadows = new Set<Node>();
  for (const node of parents.keys()) {
    if (
      node.type === "AssignmentExpression" ||
      node.type === "ForInStatement" ||
      node.type === "ForOfStatement"
    ) {
      if (namesBinding(node.left, name)) writes.push(node.left);
    } else if (node.type === "UpdateExpression") {
      if (namesBinding(node.argument, name)) writes.push(node.argument);
    } else if (
      node.type === "VariableDeclaration" &&
      node.declarations.some((item) => namesBinding(item.id, name))
    ) {
      const scope = declarationScope(node, parents, node.kind === "var");
      if (scope) shadows.add(scope);
    } else if (node.type === "CatchClause" && namesBinding(node.param, name)) {
      shadows.add(node);
    }
    if (isFunction(node) && node.params.some((param) => namesBinding(param, name)))
      shadows.add(node);
    if (
      node !== declaration &&
      (node.type === "ClassDeclaration" || node.type === "FunctionDeclaration") &&
      node.id?.name === name
    ) {
      const scope = declarationScope(node, parents, false);
      if (scope) shadows.add(scope);
    }
    if (
      (node.type === "ClassExpression" || node.type === "FunctionExpression") &&
      node.id?.name === name
    )
      shadows.add(node);
  }
  return writes.some((target) => {
    for (let parent = parents.get(target); parent; parent = parents.get(parent)) {
      // Case-block bindings start after the switch discriminant has been evaluated.
      if (
        shadows.has(parent) &&
        !(parent.type === "SwitchStatement" && parent.discriminant === target)
      )
        return false;
      target = parent;
    }
    return true;
  });
}

/** Resolve only a local component whose identity and single JSX root can be read without running it. */
export function readTrialComponent(
  ast: File,
  parents: ReadonlyMap<Node, Node | null>,
): { name: string; root: JSXElement } {
  const statements = ast.program.body;
  const exported = statements.find((item) => item.type === "ExportDefaultDeclaration")?.declaration;
  const name =
    exported?.type === "FunctionDeclaration"
      ? exported.id?.name
      : exported?.type === "Identifier"
        ? exported.name
        : undefined;
  requireTrial(name && classIdentifier.test(name), pageShape);
  let page: Node | undefined = exported;
  if (exported?.type === "Identifier") {
    page = undefined;
    for (const statement of statements) {
      const declaration =
        statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
      if (declaration?.type === "FunctionDeclaration" && declaration.id?.name === name) {
        page = declaration;
        break;
      }
      if (declaration?.type !== "VariableDeclaration" || declaration.kind !== "const") continue;
      const binding = declaration.declarations.find(
        (item) => item.id.type === "Identifier" && item.id.name === name,
      );
      if (!binding) continue;
      requireTrial(
        binding.init?.type === "ArrowFunctionExpression" &&
          binding.end != null &&
          exported.start != null &&
          binding.end <= exported.start,
        pageShape,
      );
      page = binding.init;
      break;
    }
  }
  requireTrial(
    (page?.type === "FunctionDeclaration" || page?.type === "ArrowFunctionExpression") &&
      !page.async &&
      !page.generator,
    pageShape,
  );
  if (page.type === "FunctionDeclaration")
    requireTrial(!reassignsBinding(page, name, parents), pageShape);
  if (page.body.type !== "BlockStatement") {
    requireTrial(page.body.type === "JSXElement", returnShape);
    return { name, root: page.body };
  }
  const returns = Array.from(parents.keys()).filter(
    (node) => node.type === "ReturnStatement" && closestFunction(node, parents) === page,
  );
  const direct = returns[0];
  requireTrial(
    returns.length === 1 &&
      direct?.type === "ReturnStatement" &&
      page.body.body.includes(direct) &&
      direct.argument?.type === "JSXElement",
    returnShape,
  );
  return { name, root: direct.argument };
}
