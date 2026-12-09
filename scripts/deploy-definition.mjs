#!/usr/bin/env node
// Checks and renders deploy/mike-backend.service.json, the Cloud Run service
// definition for mike-backend (see docs/deployment.md, "Cloud Run definition").
//
// This repository is public, so the definition holds no literal plain env
// value: each plain value is the placeholder ${NAME}, filled in from the
// environment at deploy time, and every secret is a Secret Manager reference.
// The live drift check (the Soapbox hub compares the serving service with
// main's copy of this file) reads the same rules.
//
//   node scripts/deploy-definition.mjs check [file]
//       exits 1 naming each problem; needs no credentials.
//   node scripts/deploy-definition.mjs render [file] > service.json
//       prints the definition with every ${NAME} taken from the environment
//       (IMAGE and each plain env value); exits 1 naming any that is unset.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const DEFINITION = "deploy/mike-backend.service.json";
const PLACEHOLDER = /^\$\{([A-Z][A-Z0-9_]*)\}$/;
// A name that reads as a credential must come from Secret Manager.
const SECRET_NAME = /(KEY|SECRET|TOKEN|PASSWORD)/;

function get(obj, path) {
    return path.reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export function checkDefinition(def) {
    const problems = [];
    if (def?.apiVersion !== "serving.knative.dev/v1" || def?.kind !== "Service")
        problems.push("not a serving.knative.dev/v1 Service");
    if (get(def, ["metadata", "name"]) !== "mike-backend")
        problems.push("metadata.name is not mike-backend");
    const tmpl = get(def, ["spec", "template"]);
    if (!get(tmpl, ["metadata", "annotations", "autoscaling.knative.dev/maxScale"]))
        problems.push("template has no autoscaling.knative.dev/maxScale");
    const spec = get(tmpl, ["spec"]) ?? {};
    if (!spec.serviceAccountName) problems.push("template has no serviceAccountName");
    const containers = spec.containers ?? [];
    if (containers.length !== 1) {
        problems.push(`template has ${containers.length} containers, not 1`);
        return problems;
    }
    const c = containers[0];
    if (c.image !== "${IMAGE}") problems.push("image is not the ${IMAGE} placeholder");
    if (!get(c, ["resources", "limits", "cpu"]) || !get(c, ["resources", "limits", "memory"]))
        problems.push("container has no cpu and memory limits");
    if (!c.startupProbe) problems.push("container has no startupProbe");
    const seen = new Set();
    for (const e of c.env ?? []) {
        const name = e?.name;
        if (!name) {
            problems.push("an env entry has no name");
            continue;
        }
        if (seen.has(name)) problems.push(`env ${name} appears more than once`);
        seen.add(name);
        const ref = get(e, ["valueFrom", "secretKeyRef"]);
        if (ref) {
            if (!ref.name || !ref.key) problems.push(`env ${name} secretKeyRef lacks name or key`);
            if ("value" in e) problems.push(`env ${name} has both a value and a secretKeyRef`);
            continue;
        }
        if (SECRET_NAME.test(name)) {
            problems.push(`env ${name} reads as a secret but is not a secretKeyRef`);
            continue;
        }
        const m = PLACEHOLDER.exec(String(e.value ?? ""));
        if (!m || m[1] !== name)
            problems.push(`env ${name} holds a literal value; write it as \${${name}}`);
    }
    return problems;
}

export function placeholders(def) {
    const names = new Set();
    JSON.stringify(def, (_k, v) => {
        const m = typeof v === "string" ? PLACEHOLDER.exec(v) : null;
        if (m) names.add(m[1]);
        return v;
    });
    return [...names].sort();
}

export function renderDefinition(def, env) {
    const missing = placeholders(def).filter((n) => !env[n]);
    if (missing.length) throw new Error(`unset: ${missing.join(", ")}`);
    return JSON.parse(
        JSON.stringify(def, (_k, v) => {
            const m = typeof v === "string" ? PLACEHOLDER.exec(v) : null;
            return m ? env[m[1]] : v;
        }),
    );
}

function main(argv) {
    const [cmd, file = DEFINITION] = argv;
    const def = JSON.parse(readFileSync(file, "utf8"));
    if (cmd === "check") {
        const problems = checkDefinition(def);
        for (const p of problems) console.error(`${file}: ${p}`);
        if (!problems.length) console.log(`${file}: ok`);
        return problems.length ? 1 : 0;
    }
    if (cmd === "render") {
        const problems = checkDefinition(def);
        if (problems.length) {
            for (const p of problems) console.error(`${file}: ${p}`);
            return 1;
        }
        try {
            console.log(JSON.stringify(renderDefinition(def, process.env), null, 2));
        } catch (err) {
            console.error(`${file}: ${err.message}`);
            return 1;
        }
        return 0;
    }
    console.error("usage: deploy-definition.mjs check|render [file]");
    return 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    process.exitCode = main(process.argv.slice(2));
}
