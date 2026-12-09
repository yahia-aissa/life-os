/**
 * Architectural boundaries — enforced in CI.
 * See docs/adr/0001-modular-monolith.md
 */
module.exports = {
  forbidden: [
    {
      name: "no-module-to-module",
      comment:
        "A module must never import another module. Communicate through kernel events, links, or kernel-defined interfaces.",
      severity: "error",
      from: { path: "^modules/([^/]+)/" },
      to: { path: "^modules/([^/]+)/", pathNot: "^modules/$1/" },
    },
    {
      name: "kernel-is-independent",
      comment: "The kernel must not depend on modules, ui or apps.",
      severity: "error",
      from: { path: "^packages/kernel/" },
      to: { path: "^(modules|apps|packages/ui)/" },
    },
    {
      name: "ui-is-independent",
      comment: "The design system must not depend on modules or apps.",
      severity: "error",
      from: { path: "^packages/ui/" },
      to: { path: "^(modules|apps)/" },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(node_modules|dist)" },
    tsConfig: { fileName: "tsconfig.base.json" },
    combinedDependencies: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "default"],
    },
  },
};
