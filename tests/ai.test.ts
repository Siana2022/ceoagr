import { describe, expect, it } from "vitest";
import { aiSettingsSchema } from "@/lib/modules/ai/schema";
import { buildCaseSummaryPrompt, buildContactSummaryPrompt } from "@/lib/modules/ai/prompts";
import { parseGenerateResponse, parseModelsResponse } from "@/lib/modules/ai/parse";

describe("aiSettingsSchema", () => {
  it("accepts a valid http endpoint", () => {
    const r = aiSettingsSchema.safeParse({ enabled: true, endpoint: "http://192.168.1.50:11434", model: "qwen2.5-coder:7b" });
    expect(r.success).toBe(true);
  });
  it("accepts an empty endpoint (not yet configured)", () => {
    const r = aiSettingsSchema.safeParse({ enabled: false, endpoint: "", model: "" });
    expect(r.success).toBe(true);
  });
  it("rejects a non-http(s) scheme", () => {
    const r = aiSettingsSchema.safeParse({ enabled: true, endpoint: "javascript:alert(1)", model: "x" });
    expect(r.success).toBe(false);
  });
  it("rejects an endpoint with a space", () => {
    const r = aiSettingsSchema.safeParse({ enabled: true, endpoint: "http://evil.test/ x", model: "x" });
    expect(r.success).toBe(false);
  });
});

describe("buildCaseSummaryPrompt", () => {
  it("includes all known fields and omits absent ones without inventing data", () => {
    const p = buildCaseSummaryPrompt({
      title: "Reforma nave 3",
      code: "PRJ-0042",
      typeName: "Proyecto",
      statusLabel: "En curso",
      priorityLabel: "Alta",
      contactName: "ACME S.L.",
      dueDate: "2026-12-01",
      budgetHours: 120,
      loggedHours: 45.5,
      openTaskTitles: ["Revisar planos", "Pedir presupuesto a proveedor"],
    });
    expect(p).toContain("PRJ-0042");
    expect(p).toContain("ACME S.L.");
    expect(p).toContain("45.5");
    expect(p).toContain("Revisar planos");
  });
  it("says there are no pending tasks instead of an empty list", () => {
    const p = buildCaseSummaryPrompt({
      title: "t", code: "c", typeName: "ty", statusLabel: "s", priorityLabel: "p",
      contactName: null, dueDate: null, budgetHours: null, loggedHours: 0, openTaskTitles: [],
    });
    expect(p).toContain("No hay tareas pendientes");
    expect(p).not.toContain("Cliente:");
    expect(p).not.toContain("Fecha límite:");
  });
});

describe("buildContactSummaryPrompt", () => {
  it("includes tags, source and related records when present", () => {
    const p = buildContactSummaryPrompt({
      name: "Juan Pérez", kindLabel: "Persona", tags: ["vip", "proveedor"], source: "Referido",
      openCaseTitles: ["Reforma nave 3"], openOpportunityTitles: ["Mantenimiento anual"],
    });
    expect(p).toContain("vip, proveedor");
    expect(p).toContain("Referido");
    expect(p).toContain("Reforma nave 3");
    expect(p).toContain("Mantenimiento anual");
  });
  it("says there are no active cases instead of an empty list", () => {
    const p = buildContactSummaryPrompt({ name: "A", kindLabel: "Empresa", tags: [], source: null, openCaseTitles: [], openOpportunityTitles: [] });
    expect(p).toContain("Sin expedientes activos");
  });
});

describe("parseModelsResponse", () => {
  it("extracts model names and ignores malformed entries", () => {
    const models = parseModelsResponse({ models: [{ name: "qwen2.5-coder:7b" }, { name: "llama3.1:8b" }, { notAName: true }] });
    expect(models).toEqual(["qwen2.5-coder:7b", "llama3.1:8b"]);
  });
  it("returns an empty list for a malformed or missing payload", () => {
    expect(parseModelsResponse({})).toEqual([]);
    expect(parseModelsResponse(null)).toEqual([]);
    expect(parseModelsResponse({ models: "not-an-array" })).toEqual([]);
  });
});

describe("parseGenerateResponse", () => {
  it("trims the generated text", () => {
    expect(parseGenerateResponse({ response: "  Resumen listo.  " })).toBe("Resumen listo.");
  });
  it("treats a blank or missing response as null rather than an empty summary", () => {
    expect(parseGenerateResponse({ response: "   " })).toBeNull();
    expect(parseGenerateResponse({})).toBeNull();
    expect(parseGenerateResponse(null)).toBeNull();
  });
});
