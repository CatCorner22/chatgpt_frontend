import type { File, JSXElement, Node } from "@babel/types";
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

function closestFunction(node: Node, parents: ReadonlyMap<Node, Node | null>): Node | null {
  for (let parent = parents.get(node); parent; parent = parents.get(parent)) {
    if (functionKinds.has(parent.type)) return parent;
  }
  return null;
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
        // A function binding can be reassigned. Only accept an unambiguous declaration/export pair.
        const binding = declaration.id;
        requireTrial(
          !Array.from(parents.keys()).some(
            (node) =>
              node.type === "Identifier" &&
              node.name === name &&
              node !== binding &&
              node !== exported,
          ),
          pageShape,
        );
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
