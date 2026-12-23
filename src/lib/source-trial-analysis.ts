import { parse } from "@babel/parser";
import { readTrialComponent } from "./source-trial-component";
import type { File, ImportDeclaration, JSXAttribute, JSXElement, Node } from "@babel/types";
import parseCss from "postcss/lib/parse";
import type { Root, Rule } from "postcss";
import {
  classIdentifier,
  hasHiddenSourceText,
  readSourcePair,
  requireSourcePath,
  requireTrial,
  SourceTrialError,
  type SourceTrialFile,
  type SourceTrialInspection,
} from "./source-trial-model";

const NATIVE_TAGS = new Set(
  "main section div article header footer nav aside h1 h2 h3 h4 h5 h6 p small strong em b i span br hr form label fieldset legend input textarea select option button a ul ol li figure figcaption img".split(
    " ",
  ),
);
const WRAPPER_TAGS = ["main", "section", "div"];
const compositing = new Set([
  "opacity",
  "filter",
  "backdrop-filter",
  "mix-blend-mode",
  "-webkit-text-fill-color",
]);
const stateSelector =
  /^\.([A-Za-z_][A-Za-z0-9_]{0,63})(?::(hover|active|focus|focus-visible|focus-within|disabled|visited))?$/;
const sixDigitHex = /^#[a-f0-9]{6}$/i;
const simpleBackground = /^(?:#[a-f0-9]{3}|#[a-f0-9]{6}|transparent|none)$/i;
const trialMarkerInSource = /\bfocusTrial_[a-f0-9]{12}\b/;

function parseComponent(source: string): File {
  try {
    return parse(source, {
      sourceType: "module",
      plugins: ["typescript", "jsx"],
      attachComment: false,
      errorRecovery: false,
    });
  } catch {
    throw new SourceTrialError(
      "The selected TSX page could not be parsed as supported React source.",
    );
  }
}

function parseStylesheet(source: string): Root {
  requireTrial(
    !/(?:sourceMappingURL|sourceURL)\s*=/i.test(source),
    "Choose a CSS module without source-map or source-URL directives.",
  );
  try {
    const root = parseCss(source, { map: false });
    requireTrial(root.type === "root", "The selected CSS module could not be parsed.");
    return root;
  } catch {
    throw new SourceTrialError("The selected CSS module could not be parsed.");
  }
}

/** Babel nodes can be nested in arbitrary handler code. Avoid recursive traversal of that input. */
function indexNodes(root: Node): Map<Node, Node | null> {
  const parents = new Map<Node, Node | null>();
  const pending: [Node, Node | null][] = [[root, null]];
  while (pending.length) {
    const [node, parent] = pending.pop()!;
    if (parents.has(node)) continue;
    requireTrial(parents.size < 20_000, "The TSX page is too complex for this source trial.");
    parents.set(node, parent);
    for (const field of Object.values(node)) {
      for (const child of Array.isArray(field) ? field : [field]) {
        if (child && typeof child === "object" && typeof child.type === "string")
          pending.push([child as Node, node]);
      }
    }
  }
  return parents;
}

function readCssImport(ast: File): ImportDeclaration {
  const cssImports = ast.program.body.filter(
    (node): node is ImportDeclaration =>
      node.type === "ImportDeclaration" && /\.css(?:[?#]|$)/i.test(node.source.value),
  );
  requireTrial(
    cssImports.length === 1 && cssImports[0]!.source.value.startsWith("./"),
    "The page must import one relative CSS module directly.",
  );
  return cssImports[0]!;
}

type NativeElement = {
  node: JSXElement;
  tag: string;
  className: string | null;
  feedbackClasses: string[];
  end: number | null;
  inlineStyle: boolean;
  hidden: boolean;
  excludedFromAccessibility: boolean;
  disabled: boolean;
  ancestors: readonly NativeElement[];
  primary: boolean;
};

function literalAttribute(attribute: JSXAttribute["value"] | undefined) {
  if (attribute === null) return true; // A bare JSX attribute is the boolean true.
  const node = attribute?.type === "JSXExpressionContainer" ? attribute.expression : attribute;
  if (
    node?.type === "StringLiteral" ||
    node?.type === "BooleanLiteral" ||
    node?.type === "NumericLiteral"
  )
    return node.value;
  if (node?.type === "NullLiteral") return null;
  return undefined;
}

// React omits nullish and boolean href values. An anchor without a
// destination cannot stand in for the visitor's primary keyboard action.
function hasLinkDestination(attribute: JSXAttribute["value"] | undefined) {
  if (attribute === undefined) return false;
  const value = literalAttribute(attribute);
  if (typeof value === "string") return value.trim().length > 0;
  if (value === null || typeof value === "boolean") return false;
  if (attribute?.type !== "JSXExpressionContainer") return true;
  const node = attribute.expression;
  if (node.type === "Identifier" && node.name === "undefined") return false;
  if (node.type === "UnaryExpression" && node.operator === "void") return false;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0)
    return Boolean(node.quasis[0]?.value.cooked?.trim());
  return true;
}

function moduleClass(node: Node | undefined, alias: string, allowedAliases: Set<Node>): string {
  requireTrial(
    node?.type === "MemberExpression" &&
      node.object.type === "Identifier" &&
      node.object.name === alias,
    'Use a direct CSS module class such as styles.title or styles["title"].',
  );
  const key =
    !node.computed && node.property.type === "Identifier"
      ? node.property.name
      : node.computed && node.property.type === "StringLiteral"
        ? node.property.value
        : null;
  requireTrial(
    key && classIdentifier.test(key),
    "The CSS module key must be a supported literal class name.",
  );
  allowedAliases.add(node.object);
  return key;
}

function simpleFeedbackTest(test: Node) {
  return (
    test.type === "Identifier" ||
    (test.type === "BinaryExpression" &&
      (test.operator === "===" || test.operator === "!==") &&
      test.left.type === "Identifier" &&
      test.right.type === "StringLiteral")
  );
}

function readElements(root: JSXElement, alias: string, allowedAliases: Set<Node>): NativeElement[] {
  const elements: NativeElement[] = [];
  const pending: { node: JSXElement; ancestors: NativeElement[] }[] = [
    { node: root, ancestors: [] },
  ];
  while (pending.length) {
    const { node, ancestors } = pending.pop()!;
    requireTrial(
      ancestors.length <= 64,
      "The page JSX is nested too deeply for this source trial.",
    );
    const { name, attributes } = node.openingElement;
    requireTrial(
      name.type === "JSXIdentifier" && NATIVE_TAGS.has(name.name),
      "Use native HTML elements in the selected page. Custom components need developer review.",
    );
    const attrs = new Map<string, JSXAttribute["value"]>();
    for (const attribute of attributes) {
      requireTrial(
        attribute.type === "JSXAttribute" &&
          attribute.name.type === "JSXIdentifier" &&
          !attrs.has(attribute.name.name) &&
          attribute.name.name !== "dangerouslySetInnerHTML",
        "The selected page uses JSX attributes outside the supported source shape.",
      );
      attrs.set(attribute.name.name, attribute.value);
    }
    const classAttribute = attrs.get("className");
    let className: string | null = null;
    let feedbackClasses: string[] = [];
    let end: number | null = null;
    if (attrs.has("className")) {
      const expression =
        classAttribute?.type === "JSXExpressionContainer" ? classAttribute.expression : undefined;
      if (expression?.type === "ConditionalExpression") {
        const role = attrs.get("role");
        requireTrial(
          ["div", "span", "small"].includes(name.name) &&
            role?.type === "StringLiteral" &&
            ["status", "alert"].includes(role.value) &&
            !node.children.some((child) => child.type === "JSXElement") &&
            simpleFeedbackTest(expression.test),
          "A conditional CSS class is supported only on a leaf status or alert with a flag or a literal state comparison. Keep the page roles static.",
        );
        // Preserve the condition itself. The recipient's React runtime owns its value.
        feedbackClasses = [
          moduleClass(expression.consequent, alias, allowedAliases),
          moduleClass(expression.alternate, alias, allowedAliases),
        ];
      } else {
        className = moduleClass(expression, alias, allowedAliases);
        requireTrial(typeof expression?.end === "number", "The page class has no source range.");
        end = expression.end;
      }
    }
    const buttonType = attrs.get("type");
    const hidden = literalAttribute(attrs.get("hidden"));
    const ariaHidden = literalAttribute(attrs.get("aria-hidden"));
    const primary =
      (name.name === "a" && hasLinkDestination(attrs.get("href"))) ||
      (name.name === "button" &&
        buttonType?.type === "StringLiteral" &&
        buttonType.value === "submit");
    const element = {
      node,
      tag: name.name,
      className,
      feedbackClasses,
      end,
      inlineStyle: attrs.has("style"),
      hidden: hidden === undefined ? attrs.has("hidden") : Boolean(hidden),
      excludedFromAccessibility:
        Boolean(literalAttribute(attrs.get("inert"))) ||
        ariaHidden === true ||
        (typeof ariaHidden === "string" && ariaHidden.toLowerCase() === "true"),
      disabled: Boolean(literalAttribute(attrs.get("disabled"))),
      ancestors,
      primary,
    };
    elements.push(element);
    for (const child of node.children) {
      if (child.type === "JSXElement")
        pending.push({ node: child, ancestors: [...ancestors, element] });
    }
  }
  const staticElements = new Set(elements.map((element) => element.node));
  for (const node of indexNodes(root).keys()) {
    requireTrial(
      node.type !== "JSXFragment" && (node.type !== "JSXElement" || staticElements.has(node)),
      "Keep the page roles in the native JSX tree. Conditional or repeated JSX needs developer review.",
    );
  }
  return elements;
}

function isDisabledSubmit(action: NativeElement): boolean {
  if (action.tag !== "button") return false;
  return (
    action.disabled ||
    action.ancestors.some((ancestor, index) => {
      if (ancestor.tag !== "fieldset" || !ancestor.disabled) return false;
      const firstLegend = ancestor.node.children.find(
        (child) =>
          child.type === "JSXElement" &&
          child.openingElement.name.type === "JSXIdentifier" &&
          child.openingElement.name.name === "legend",
      );
      return (action.ancestors[index + 1] ?? action).node !== firstLegend;
    })
  );
}

function labelFor(element: NativeElement): string {
  const parts: string[] = [];
  for (const child of element.node.children) {
    if (child.type === "JSXText") parts.push(child.value);
    else if (child.type === "JSXExpressionContainer" && child.expression.type === "StringLiteral")
      parts.push(child.expression.value);
    else if (
      child.type !== "JSXExpressionContainer" ||
      child.expression.type !== "JSXEmptyExpression"
    )
      throw new SourceTrialError("Give the heading, text and action a direct, readable label.");
  }
  const decoded = parts.join("");
  requireTrial(!hasHiddenSourceText(decoded), "A page role label contains hidden or invalid text.");
  const label = decoded.replace(/\s+/g, " ").trim();
  requireTrial(
    label.length > 0 && label.length <= 400,
    "Give the heading, text and action a direct, readable label.",
  );
  return label;
}

function oneRole(elements: NativeElement[], role: string): NativeElement & { className: string } {
  requireTrial(
    elements.length === 1 && elements[0]!.className,
    `The selected page must identify one styled native ${role}.`,
  );
  return elements[0] as NativeElement & { className: string };
}

type Style = { state: boolean; property: string; value: string };

const trialLength = /^(?:0|(?:\d*\.\d+|\d+)(?:px|em|rem))$/i;
const widthCondition = /^\(\s*(?:min|max)-width\s*:\s*([^\s()]+)\s*\)$/i;
const spacingSide = /^(?:margin|padding)-(?:top|right|bottom|left|(?:block|inline)-(?:start|end))$/;

function isResponsiveSpacing(property: string, value: string): boolean {
  let maxValues: number;
  if (property === "margin" || property === "padding") maxValues = 4;
  else if (/^(?:gap|(?:margin|padding)-(?:block|inline))$/.test(property)) maxValues = 2;
  else if (property === "row-gap" || property === "column-gap" || spacingSide.test(property))
    maxValues = 1;
  else return false;
  const values = value.split(/\s+/);
  return values.length <= maxValues && values.every((part) => trialLength.test(part));
}

function readStyles(css: string): Map<string, Style[]> {
  const styles = new Map<string, Style[]>();
  let rules = 0;
  let declarations = 0;
  const countRule = () =>
    requireTrial(++rules <= 500, "The CSS module has too many rules for a source trial.");
  function readRule(rule: Rule, responsive: boolean) {
    countRule();
    const match = stateSelector.exec(rule.selector);
    requireTrial(
      match,
      "Use local class selectors and supported interaction states in the CSS module.",
    );
    requireTrial(
      !responsive || !match[2],
      "Use ordinary local class selectors inside a width media query.",
    );
    const className = match[1]!;
    const entries = styles.get(className) ?? [];
    // Breakpoint-only declarations cannot establish the base styles used for a trial.
    if (!responsive) styles.set(className, entries);
    for (const declaration of rule.nodes) {
      if (declaration.type === "comment") continue;
      requireTrial(
        declaration.type === "decl" && !declaration.important,
        "Nested rules and important CSS declarations need developer review.",
      );
      requireTrial(++declarations <= 2000, "The CSS module has too many style declarations.");
      const property = declaration.prop.toLowerCase();
      requireTrial(
        /^[a-z-][a-z0-9-]*$/.test(property) &&
          !["composes", "compose-with", "all"].includes(property) &&
          !declaration.raws.important,
        "CSS composition or unrecognized declarations need developer review.",
      );
      const value = declaration.value.trim();
      if (responsive) {
        requireTrial(
          isResponsiveSpacing(property, value),
          "Width media queries may change only margin, padding or gap with nonnegative px, em, rem or zero values.",
        );
      } else {
        entries.push({ state: !!match[2], property, value });
      }
    }
  }
  for (const node of parseStylesheet(css).nodes) {
    if (node.type === "comment") continue;
    if (node.type === "rule") {
      readRule(node, false);
      continue;
    }
    requireTrial(
      node.type === "atrule" && node.name.toLowerCase() === "media" && node.nodes,
      "Use a flat CSS module with only simple width media queries. Other at-rules or imports need developer review.",
    );
    countRule();
    const condition = widthCondition.exec(node.params);
    requireTrial(
      condition && trialLength.test(condition[1]!),
      "Use a single min-width or max-width condition with a nonnegative px, em, rem or zero value.",
    );
    for (const child of node.nodes) {
      if (child.type === "comment") continue;
      requireTrial(
        child.type === "rule",
        "Use local class rules directly inside a width media query.",
      );
      readRule(child, true);
    }
  }
  return styles;
}

function affectsGround(property: string): boolean {
  return (
    property === "background" || property.startsWith("background-") || compositing.has(property)
  );
}

function affectsColorOrFamily(property: string): boolean {
  return property === "color" || property === "font" || property === "font-family";
}

function hidesRole({ property, value }: Style): boolean {
  const normalized = value.toLowerCase();
  return (
    (property === "display" && normalized === "none") ||
    (property === "visibility" && ["hidden", "collapse"].includes(normalized)) ||
    (property === "content-visibility" && normalized === "hidden")
  );
}

function supportsRoleGround({ property, value }: Style, action: boolean): boolean {
  if (compositing.has(property)) return false;
  if (!affectsGround(property)) return true;
  const isColor = property === "background" || property === "background-color";
  return action
    ? (isColor && simpleBackground.test(value)) ||
        (property === "background-image" && value.toLowerCase() === "none")
    : isColor && value.toLowerCase() === "transparent";
}

function validateRoleStyles(
  roles: [
    NativeElement & { className: string },
    NativeElement & { className: string },
    NativeElement & { className: string },
  ],
  wrapper: NativeElement & { className: string },
  styles: Map<string, Style[]>,
): string {
  const wrapperStyles = styles.get(wrapper.className) ?? [];
  const backgrounds = wrapperStyles.filter(({ property }) => affectsGround(property));
  requireTrial(
    backgrounds.length === 1 &&
      !backgrounds[0]!.state &&
      !wrapperStyles.some(
        ({ property, value }) => property === "display" && value.toLowerCase() === "contents",
      ) &&
      ["background", "background-color"].includes(backgrounds[0]!.property) &&
      sixDigitHex.test(backgrounds[0]!.value),
    "The page wrapper needs one explicit, opaque six-digit hex background in its CSS module.",
  );
  roles.forEach((element, index) => {
    const roleStyles = styles.get(element.className) ?? [];
    requireTrial(
      roleStyles.some(({ state }) => !state),
      "Each selected role needs its own ordinary class rule in the CSS module.",
    );
    requireTrial(
      !element.inlineStyle && element.ancestors.every((ancestor) => !ancestor.inlineStyle),
      "An inline style on the page or a selected role needs developer review.",
    );
    requireTrial(
      [element, ...element.ancestors].every(
        (node) => !node.hidden && !(styles.get(node.className ?? "") ?? []).some(hidesRole),
      ),
      "Choose a page with each selected role visible in the supported markup and style states.",
    );
    const action = index === 2;
    const conflictingState = roleStyles.some(
      ({ state, property }) =>
        state &&
        (affectsColorOrFamily(property) ||
          (action && property.startsWith("border-") && property.endsWith("radius")) ||
          (action && affectsGround(property))),
    );
    requireTrial(
      !conflictingState &&
        element.ancestors.every((ancestor) =>
          (styles.get(ancestor.className ?? "") ?? []).every(
            ({ state, property }) => !state || !affectsColorOrFamily(property),
          ),
        ),
      "A selected interaction state changes a property used by this trial. Keep that state for developer review.",
    );
    requireTrial(
      roleStyles.every((style) => supportsRoleGround(style, action)) &&
        element.ancestors
          .filter((ancestor) => ancestor !== wrapper)
          .every((ancestor) =>
            (styles.get(ancestor.className ?? "") ?? []).every(
              ({ property }) => !affectsGround(property),
            ),
          ),
      "A selected role has another background or visual effect that prevents a reliable color pair.",
    );
  });
  return backgrounds[0]!.value.toLowerCase();
}

export function analyzeSourceTrial(files: readonly SourceTrialFile[]) {
  const [component, stylesheet] = readSourcePair(files);
  requireTrial(
    !trialMarkerInSource.test(component.content) && !trialMarkerInSource.test(stylesheet.content),
    "One of the selected files already contains a Focus trial. Review or reverse it before preparing another.",
  );
  const ast = parseComponent(component.content);
  const module = readCssImport(ast);
  const importPath = module.source.value.slice(2);
  requireSourcePath(importPath);
  const folder = component.path.slice(0, component.path.lastIndexOf("/") + 1);
  const binding = module.specifiers[0];
  requireTrial(
    stylesheet.path === folder + importPath &&
      module.importKind !== "type" &&
      module.specifiers.length === 1 &&
      binding?.type === "ImportDefaultSpecifier",
    "The selected stylesheet must match the page’s default CSS-module import, including its repository path.",
  );
  const alias = binding.local.name;
  requireTrial(
    classIdentifier.test(alias),
    "Use an ordinary identifier for the CSS module import.",
  );
  const parents = indexNodes(ast);
  const page = readTrialComponent(ast, parents);
  const allowedAliases = new Set<Node>([binding.local]);
  const elements = readElements(page.root, alias, allowedAliases);
  for (const node of parents.keys()) {
    requireTrial(
      node.type !== "Identifier" || node.name !== alias || allowedAliases.has(node),
      "The CSS module binding is shadowed, changed or used outside direct page classes.",
    );
  }
  const wrapper = elements[0]!;
  requireTrial(
    WRAPPER_TAGS.includes(wrapper.tag) && wrapper.className && wrapper.end !== null,
    "Use one styled native main, section or div wrapper for the page.",
  );
  const heading = oneRole(
    elements.filter(({ tag }) => tag === "h1"),
    "heading",
  );
  const body = oneRole(
    elements.filter(({ tag, className }) => tag === "p" && className),
    "supporting paragraph",
  );
  const action = oneRole(
    elements.filter(({ primary, className }) => primary && className),
    "primary link or submit button",
  );
  const selected = [wrapper, heading, body, action];
  requireTrial(
    [heading, body, action].every(
      (role) => ![role, ...role.ancestors].some((node) => node.excludedFromAccessibility),
    ),
    "A selected role or its ancestor is inert or hidden from assistive technology. Choose an accessible page state for this trial.",
  );
  requireTrial(
    !isDisabledSubmit(action),
    "The selected submit button is disabled. Choose a page state with an available primary action.",
  );
  for (const selectedElement of selected) {
    requireTrial(
      !elements.some(
        (other) =>
          other !== selectedElement &&
          (other.className === selectedElement.className ||
            other.feedbackClasses.includes(selectedElement.className!)),
      ),
      "The wrapper and each selected role need a class used by that element alone.",
    );
  }
  const styles = readStyles(stylesheet.content);
  for (const element of elements) {
    requireTrial(
      element.feedbackClasses.every((name) => styles.get(name)?.some(({ state }) => !state)),
      "Both conditional feedback classes must have ordinary local rules in the selected CSS module.",
    );
  }
  const ground = validateRoleStyles(
    [heading, body, action],
    wrapper as NativeElement & { className: string },
    styles,
  );
  const inspection: SourceTrialInspection = {
    componentName: page.name,
    componentPath: component.path,
    stylesheetPath: stylesheet.path,
    ground,
    roles: {
      heading: { className: heading.className, label: labelFor(heading) },
      body: { className: body.className, label: labelFor(body) },
      action: {
        className: action.className,
        label: labelFor(action),
        element: action.tag === "a" ? "a" : "button",
      },
    },
  };
  return { component, stylesheet, inspection, alias, wrapperClassEnd: wrapper.end, styles };
}

export function validateEditedSyntax(component: string, stylesheet: string) {
  indexNodes(parseComponent(component));
  parseStylesheet(stylesheet);
}
