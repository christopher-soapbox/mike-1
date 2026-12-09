// node --test scripts/deploy-definition.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
    DEFINITION,
    checkDefinition,
    placeholders,
    renderDefinition,
} from "./deploy-definition.mjs";

const committed = () => JSON.parse(readFileSync(DEFINITION, "utf8"));
const env = (def) => def.spec.template.spec.containers[0].env;

test("the committed definition passes the check", () => {
    assert.deepEqual(checkDefinition(committed()), []);
});

test("the committed definition carries all 18 env names, 12 by secret reference", () => {
    const entries = env(committed());
    assert.equal(entries.length, 18);
    assert.equal(entries.filter((e) => e.valueFrom?.secretKeyRef).length, 12);
    assert.ok(entries.some((e) => e.name === "MCP_CONNECTORS_ENCRYPTION_SECRET"));
});

// MUST_FAIL: a literal plain value would publish it from this public repo.
test("a literal plain env value is refused", () => {
    const def = committed();
    env(def).find((e) => e.name === "FRONTEND_URL").value = "https://example.test";
    assert.deepEqual(checkDefinition(def), [
        "env FRONTEND_URL holds a literal value; write it as ${FRONTEND_URL}",
    ]);
});

// MUST_FAIL: a secret written as a plain value, even as a placeholder.
test("a secret name without a secretKeyRef is refused", () => {
    const def = committed();
    const i = env(def).findIndex((e) => e.name === "GEMINI_API_KEY");
    env(def)[i] = { name: "GEMINI_API_KEY", value: "${GEMINI_API_KEY}" };
    assert.deepEqual(checkDefinition(def), [
        "env GEMINI_API_KEY reads as a secret but is not a secretKeyRef",
    ]);
});

test("a duplicated env name and a pinned image are refused", () => {
    const def = committed();
    env(def).push({ name: "SENTRY_DISABLED", value: "${SENTRY_DISABLED}" });
    def.spec.template.spec.containers[0].image = "registry.test/mike-backend:1";
    assert.deepEqual(checkDefinition(def), [
        "image is not the ${IMAGE} placeholder",
        "env SENTRY_DISABLED appears more than once",
    ]);
});

test("render fills every placeholder and refuses an unset one", () => {
    const def = committed();
    const names = placeholders(def);
    assert.deepEqual(names, [
        "API_PUBLIC_URL",
        "FRONTEND_URL",
        "IMAGE",
        "R2_BUCKET_NAME",
        "R2_ENDPOINT_URL",
        "SENTRY_DISABLED",
        "SUPABASE_URL",
    ]);
    const values = Object.fromEntries(names.map((n) => [n, `v-${n}`]));
    const out = renderDefinition(def, values);
    assert.equal(out.spec.template.spec.containers[0].image, "v-IMAGE");
    assert.equal(env(out).find((e) => e.name === "SUPABASE_URL").value, "v-SUPABASE_URL");
    delete values.SUPABASE_URL;
    assert.throws(() => renderDefinition(def, values), /unset: SUPABASE_URL/);
});
