import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

// jsdom kent scrollTo niet.
window.scrollTo = () => {};

beforeEach(() => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("nl-NL");
  // Standaard: geen server. Tests voor de bankkoppeling vervangen dit.
  vi.stubGlobal("fetch", vi.fn(async () => {
    throw new TypeError("Failed to fetch");
  }));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
